/* qa-content-lib.mjs —— content 泳道测试脚本共享工具
 *
 * 内容泳道（lane=content）只测不改：
 *   · 被测数据 = 共享内容根 Channal_3_Content（只读）
 *   · 被测代码 = 泳道工位内的 server 副本（即 :5213 上实际运行的实例）
 *   · 登记口径 = v15-registry.json（唯一事实源）
 *
 * 本模块只提供「读取 / 索引 / 统计」能力，不做任何写入。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, LANE_ROOT, CONTENT } from '../_ctx.mjs';

/* ---------------- 被测服务端目录（优先用工位副本 = 实际运行实例） ---------------- */
export const SERVER_DIR = fs.existsSync(path.join(LANE_ROOT, 'server', 'index.js'))
  ? path.join(LANE_ROOT, 'server')
  : path.join(REPO, 'Channal_5_Windows', 'server');

/* js-yaml：与被测服务端同一份依赖 */
const yamlMod = await import(new URL('file://' + path.join(SERVER_DIR, 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs').split(path.sep).join('/')));
export const yaml = yamlMod.default;

/* 纯度词表（与服务端 / 前端同源：web/src/content/purity-lexicon.js）；
 * EXEMPT_FACES：答案面豁免维度（U-008/U-014，release_v161 ADJ-C2-03 落地）。 */
const lexUrl = new URL('file://' + path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'purity-lexicon.js').split(path.sep).join('/'));
const lexicon = await import(lexUrl.href);
export const PURITY_RULES = lexicon.PURITY_RULES;
export const EXEMPT_FACES = lexicon.EXEMPT_FACES || [];

/* ---------------- 登记表 ---------------- */
export const REGISTRY = JSON.parse(fs.readFileSync(
  fs.existsSync(path.join(LANE_ROOT, 'v15-registry.json'))
    ? path.join(LANE_ROOT, 'v15-registry.json')
    : path.join(REPO, 'Channal_5_Windows', 'v15-registry.json'),
  'utf8'
));

/* ---------------- 内容根子目录 ---------------- */
export const META_DIR = path.join(CONTENT, '03_步骤元数据');
export const IR_DIR = path.join(META_DIR, 'proof-ir');
export const QB_DIR = path.join(META_DIR, 'quiz-bank');
export const CT_DIR = path.join(META_DIR, 'chapter-tasks');
export const LB_DIR = path.join(META_DIR, 'logic-bank');
export const UNITS_DIR = path.join(CONTENT, '01_教材正文', '_units');
export const VIZ_DIR = path.join(CONTENT, '06_可视化');

/* ---------------- 基础 IO ---------------- */
export function readYamlFile(file) {
  return yaml.load(fs.readFileSync(file, 'utf8'));
}
export function readText(file) {
  return fs.readFileSync(file, 'utf8');
}
export function listYaml(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.yaml')).sort();
}
export function listAllFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) out.push(...listAllFiles(p, exts));
    else if (exts.some(e => name.endsWith(e))) out.push(p);
  }
  return out;
}
export function hasBom(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(3);
    const n = fs.readSync(fd, b, 0, 3, 0);
    return n === 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;
  } finally {
    fs.closeSync(fd);
  }
}

/* ---------------- 三方索引 ----------------
 * 一次构建，供多脚本复用：
 *   irSteps  : stepId -> { file, chapterKey, entryId, step, theorem }
 *   irEntries: entryId -> { file, chapterKey, theorem }
 *   qbSteps  : stepId -> { file, chapterKey, entry }
 *   ctSteps  : stepId -> { file, chapterKey, task }
 *   ctByFile : chapterKey -> { file, doc }
 */
export function buildIndexes() {
  const irSteps = new Map();
  const irEntries = new Map();
  const irFiles = new Map();     // file -> { chapterKey, doc }
  for (const f of listYaml(IR_DIR)) {
    const doc = readYamlFile(path.join(IR_DIR, f));
    const chapterKey = doc.chapter_key || doc.chapterKey || null;
    irFiles.set(f, { chapterKey, doc });
    for (const t of doc.theorems || []) {
      irEntries.set(t.id, { file: f, chapterKey, theorem: t });
      for (const s of t.steps || []) {
        irSteps.set(s.id, { file: f, chapterKey, entryId: t.id, step: s, theorem: t });
      }
    }
  }

  const qbSteps = new Map();
  const qbFiles = new Map();
  for (const f of listYaml(QB_DIR)) {
    const doc = readYamlFile(path.join(QB_DIR, f));
    const chapterKey = doc.chapter_key || doc.chapterKey || null;
    qbFiles.set(f, { chapterKey, doc });
    for (const s of doc.steps || []) {
      qbSteps.set(s.stepId, { file: f, chapterKey, entry: s });
    }
  }

  const ctSteps = new Map();
  const ctFiles = new Map();
  for (const f of listYaml(CT_DIR)) {
    const doc = readYamlFile(path.join(CT_DIR, f));
    const chapterKey = doc.chapterKey || doc.chapter_key || null;
    ctFiles.set(f, { chapterKey, doc });
    for (const t of doc.proofTasks || []) {
      ctSteps.set(t.stepId, { file: f, chapterKey, task: t });
    }
  }

  const unitsByCh = new Map();
  for (const name of fs.existsSync(UNITS_DIR) ? fs.readdirSync(UNITS_DIR).sort() : []) {
    const dir = path.join(UNITS_DIR, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    const f = path.join(dir, 'index.yaml');
    if (!fs.existsSync(f)) continue;
    const doc = readYamlFile(f);
    unitsByCh.set(name, { file: f, doc, units: doc.units || [] });
  }

  return { irSteps, irEntries, irFiles, qbSteps, qbFiles, ctSteps, ctFiles, unitsByCh };
}

/* ---------------- 集合工具 ---------------- */
export function diff(a, b) {
  const sb = b instanceof Set ? b : new Set(b);
  return [...a].filter(x => !sb.has(x));
}
export function inter(a, b) {
  const sb = b instanceof Set ? b : new Set(b);
  return [...a].filter(x => sb.has(x));
}
export function pct(n, d) {
  return d ? Math.round((n / d) * 1000) / 10 : 0;
}

/* ---------------- 覆盖率口径（与 tools/verify-content.mjs 完全一致） ----------------
 * 分母 = 该章「已形式化的正式步骤」：排除 role 非空的折叠子步骤，
 *         排除 generic_formal_status = blocked_declaration_absent 的阻塞条目。
 * 分子 = 该章 chapter-tasks 中带题库的证明任务数。
 */
export function coverageByChapter(idx) {
  const rows = [];
  for (const [file, { chapterKey, doc }] of idx.irFiles) {
    let formal = 0;
    let blocked = 0;
    let substep = 0;
    let total = 0;
    for (const t of doc.theorems || []) {
      const isBlocked = t.generic_formal_status === 'blocked_declaration_absent';
      for (const s of t.steps || []) {
        total++;
        if (isBlocked) blocked++;
        else if (s.role) substep++;
        else formal++;
      }
    }
    const formalIds = new Set();
    for (const t of doc.theorems || []) {
      const isBlocked = t.generic_formal_status === 'blocked_declaration_absent';
      for (const s of t.steps || []) if (!isBlocked && !s.role) formalIds.add(s.id);
    }
    /* 分子：chapter-tasks 中带题库的证明任务（与 verify-content 的 plannedQuizHit 同口径） */
    const hitTaskIds = [...idx.ctSteps.values()]
      .filter(v => v.chapterKey === chapterKey && idx.qbSteps.has(v.task.stepId))
      .map(v => v.task.stepId);
    rows.push({
      chapterKey, file, total, formal, blocked, substep,
      withQuiz: hitTaskIds.length,
      hitInDenominator: hitTaskIds.filter(id => formalIds.has(id)).length,
      hitOutsideDenominator: hitTaskIds.filter(id => !formalIds.has(id)),
      formalIds
    });
  }
  return rows;
}

/* ---------------- 服务端源码读取（用于「服务端实际认哪个字段」的口径） ---------------- */
export function serverSource(file) {
  return fs.readFileSync(path.join(SERVER_DIR, file), 'utf8');
}
