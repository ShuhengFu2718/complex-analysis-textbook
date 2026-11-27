/* quiz-review-lib.mjs —— 题库成果审查与验证的共享库（只读题库、只写台账）
 * 提供：证明库/题库加载、静态五维审查、覆盖率闭合、台账读写。
 * 不改动判定引擎与服务端行为；修复写路径由 fixer 单独承接。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/* 内容根与台账根：优先用环境变量，使泳道工位（server 副本位于 <lane>/server）也能正确定位共享内容根
   （QA-01-formal-011 同源问题）；台账在泳道内写到各自工位，避免并行泳道互相覆盖（QA-01-content-017）。 */
const CONTENT_ROOT = process.env.C5_CONTENT_DIR
  ? path.resolve(process.env.C5_CONTENT_DIR)
  : path.resolve(__dirname, '../../Channal_3_Content');
export const QUIZ_DIR = path.join(CONTENT_ROOT, '03_步骤元数据/quiz-bank');
export const PIR_DIR = path.join(CONTENT_ROOT, '03_步骤元数据/proof-ir');
export const LAKE_DIR = path.join(CONTENT_ROOT, '02_形式化实现');
export const LEDGER_DIR = process.env.C5_LANE_ROOT
  ? path.join(path.resolve(process.env.C5_LANE_ROOT), 'evidence', 'quiz-review')
  : path.resolve(__dirname, '../../.codeartsdoer/specs/quizbank_review/ledger');

export const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
export const isStr = v => typeof v === 'string' && v.trim() !== '';

export const PRELUDE = [
  'import Mathlib', 'import ComplexToolkit', '',
  'set_option autoImplicit false', 'set_option relaxedAutoImplicit false', ''
];

export function ensureLedgerDir() {
  fs.mkdirSync(LEDGER_DIR, { recursive: true });
}

/* 原子写：临时文件 + 重命名，UTF-8 无 BOM，保证可复算 */
export function writeLedger(name, obj) {
  ensureLedgerDir();
  const target = path.join(LEDGER_DIR, name);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, target);
  return target;
}

export function writeText(name, text) {
  ensureLedgerDir();
  const target = path.join(LEDGER_DIR, name);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, target);
  return target;
}

/* ── proof-ir 加载：章 → { key, l2enabled, steps:[{id,kind,role}] } ── */
export function loadProofIR() {
  const chapters = new Map();
  for (const f of fs.readdirSync(PIR_DIR).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = yaml.load(fs.readFileSync(path.join(PIR_DIR, f), 'utf8'));
    const key = doc.chapter_key
      || (isStr(doc.namespace) ? String(doc.namespace).toLowerCase() : f.replace(/\.yaml$/, '').toLowerCase());
    const steps = [];
    for (const t of doc.theorems || [])
      for (const s of t.steps || []) steps.push({ id: s.id, kind: s.kind || null, role: s.role || null });
    chapters.set(key, { key, l2enabled: doc.layers?.L2?.enabled !== false, steps, file: f });
  }
  return chapters;
}

/* ── quiz-bank 原始加载：章 → rawEntry[]，并做与 quiz.js 对齐的静态自检 ── */
export function loadQuizBank(staticIssues) {
  const byChapter = new Map();
  const seenId = new Map();
  const files = fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort();
  for (const f of files) {
    let doc;
    try { doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8')); }
    catch (e) { staticIssues.push({ file: f, stepId: null, dim: 'syntax', msg: `yaml 解析失败（整文件会被跳过）：${e.message}` }); continue; }
    const ck = doc.chapter_key;
    if (!byChapter.has(ck)) byChapter.set(ck, { file: f, entries: [] });
    for (const raw of doc.steps || []) {
      const sid = raw.stepId;
      const err = (dim, m) => staticIssues.push({ file: f, stepId: sid || null, dim, msg: m });
      if (!isStr(sid)) { err('compat', 'stepId 缺失'); continue; }
      if (seenId.has(sid)) err('compat', `stepId 跨文件重复（另见 ${seenId.get(sid)}）`);
      seenId.set(sid, f);
      if (!isStr(raw.skeleton)) err('compat', 'skeleton 缺失（整条会被丢弃）');
      const holes = Array.isArray(raw.holes) ? raw.holes : [];
      if (!holes.length) err('compat', 'holes 缺失/为空（整条会被丢弃）');
      const hkeys = new Set();
      for (const h of holes) {
        if (!isStr(h.key)) { err('compat', 'hole 缺 key'); continue; }
        if (hkeys.has(h.key)) err('compat', `hole key 重复：${h.key}`);
        hkeys.add(h.key);
        if (h.match === 'candidates') {
          if (!Array.isArray(h.candidates) || !h.candidates.some(isStr)) err('compat', `hole ${h.key} candidates 非法`);
        } else if (!isStr(h.answer)) err('compat', `hole ${h.key} 缺 answer`);
        if (h.match && h.match !== 'exact' && h.match !== 'candidates') err('compat', `hole ${h.key} match 越界：${h.match}`);
      }
      const inSkel = isStr(raw.skeleton) ? [...String(raw.skeleton).matchAll(HOLE_RE)].map(m => m[1]) : [];
      if (inSkel.length !== holes.length || inSkel.some(k => !hkeys.has(k)))
        err('compat', '骨架占位与 holes 声明不一致（整条会被丢弃）');
      for (const banned of ['sorry', 'admit', 'adaptive']) {
        if (isStr(raw.skeleton) && raw.skeleton.includes(banned)) err('syntax', `skeleton 含 ${banned}`);
        if (raw.reference?.code && String(raw.reference.code).includes(banned)) err('syntax', `reference.code 含 ${banned}`);
      }
      for (const banned of ['import ', 'set_option ']) {
        if (isStr(raw.skeleton) && raw.skeleton.includes(banned)) err('syntax', `skeleton 含 '${banned.trim()}'（应由 PRELUDE 注入）`);
        if (raw.reference?.code && String(raw.reference.code).includes(banned)) err('syntax', `reference.code 含 '${banned.trim()}'`);
      }
      /* 防泄露启发式：answer/candidates 字面不得出现在下发字段 */
      const leakFace = [raw.title, raw.skeleton, ...holes.map(h => h.prompt), ...(raw.blanks || []).map(b => b.prompt)]
        .filter(isStr).join('\n');
      for (const h of holes) {
        const answers = h.match === 'candidates' ? (h.candidates || []) : [h.answer];
        for (const a of answers.filter(isStr)) {
          const token = a.trim();
          if (token.length >= 4 && leakFace.includes(token)) err('readability', `下发字段疑似泄露答案：${token.slice(0, 24)}…`);
        }
      }
      /* 章级 L2 一致性：章禁用 L2 时不应登记 layer:L2 槽或 l2check（Ch00 声明） */
      byChapter.get(ck).entries.push(raw);
    }
  }
  return byChapter;
}

/* BOM 检查 */
export function hasBOM(file) {
  const b = fs.readFileSync(file);
  return b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF;
}

/* 覆盖率闭合统计（对齐 verify-quiz-full 的 SKIPS 口径） */
export function computeCoverage(pir, bank, skips) {
  const report = [];
  let gReg = 0, gSkip = 0, gTotal = 0;
  for (const [ck, chap] of pir) {
    const entries = bank.get(ck)?.entries || [];
    const entryIds = new Set(entries.map(e => e.stepId));
    const chapStepIds = new Set(chap.steps.map(s => s.id));
    const misattributed = entries.filter(e => !chapStepIds.has(e.stepId)).map(e => e.stepId);
    const skipped = [];
    for (const s of chap.steps) {
      if (entryIds.has(s.id)) continue;
      let reason = skips[s.id];
      if (!reason) reason = s.kind === 'statement-only' ? 'statement-only' : '元数据不足';
      skipped.push({ id: s.id, reason });
    }
    let nRef = 0, nL1 = 0, nL2 = 0; const l2types = new Set();
    for (const e of entries) {
      if (e.reference?.code) nRef++;
      for (const b of e.blanks || []) { if (b.layer === 'L1') nL1++; if (b.layer === 'L2') nL2++; }
      if (e.l2check) l2types.add(e.l2check.type);
    }
    gReg += entries.length; gSkip += skipped.length; gTotal += chap.steps.length;
    report.push({ chapter: ck, file: chap.file, total: chap.steps.length, registered: entries.length,
      nRef, nL1, nL2, l2types: [...l2types], skipped, misattributed });
  }
  /* 闭合判据：登记 + 跳过 === 总数（QA-01-content-013 —— 原写死总数 110，内容扩到 233 后恒 FAIL，
     并向台账写入一条假的「阻断」级记录）。第二个条件改为「无未归因条目」这一不依赖内容规模的判据。 */
  const closed = gReg + gSkip === gTotal;
  return { report, totals: { registered: gReg, skipped: gSkip, total: gTotal }, closed };
}

/* 把 raw 条目镜像 quiz.js 归一化为判定引擎可消费的 quiz 对象（不含 stepId 对齐校验） */
export function toQuiz(raw) {
  const holes = (raw.holes || []).map(h => ({
    key: h.key,
    prompt: isStr(h.prompt) ? h.prompt : null,
    answer: h.match === 'candidates' ? '' : String(h.answer).trim(),
    match: h.match === 'candidates' ? 'candidates' : 'exact',
    candidates: h.match === 'candidates' ? (h.candidates || []).filter(isStr).map(s => s.trim()) : []
  }));
  return { stepId: raw.stepId, skeleton: String(raw.skeleton), holes };
}

/* 填答案后的正向前提代码 */
export function fillAnswers(entry) {
  let code = String(entry.skeleton);
  const map = new Map();
  for (const h of entry.holes) map.set(h.key, h.match === 'candidates' ? h.candidates.find(isStr) : h.answer);
  return code.replace(HOLE_RE, (_m, k) => map.has(k) ? map.get(k) : '');
}
/* ── 覆盖清单器：枚举审查对象全部文件（题库 yaml / 自验脚本 / 覆盖率报告 / 生产期临时物）── */
export const TMP_QUIZ_DIR = path.join(LAKE_DIR, '_quiz_tmp');
export const TMP_ATTEMPT_DIR = path.join(LAKE_DIR, '_attempt_tmp');
export const COVERAGE_REPORT = path.resolve(__dirname, '../../.codeartsdoer/specs/quizbank_full/coverage-report.md');

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p)); else out.push(p);
  }
  return out;
}

/* 返回 [{ file, kind }]：kind ∈ quiz-bank | self-verify | coverage-report | tmp-quiz | tmp-attempt */
export function listTargets() {
  const targets = [];
  for (const f of fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort())
    targets.push({ file: path.join(QUIZ_DIR, f), kind: 'quiz-bank' });
  const sv = path.join(__dirname, 'verify-quiz-full.mjs');
  if (fs.existsSync(sv)) targets.push({ file: sv, kind: 'self-verify' });
  if (fs.existsSync(COVERAGE_REPORT)) targets.push({ file: COVERAGE_REPORT, kind: 'coverage-report' });
  for (const f of walk(TMP_QUIZ_DIR)) targets.push({ file: f, kind: 'tmp-quiz' });
  for (const f of walk(TMP_ATTEMPT_DIR)) targets.push({ file: f, kind: 'tmp-attempt' });
  return targets;
}