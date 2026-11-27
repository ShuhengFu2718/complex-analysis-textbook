/* qa-content-yaml-hygiene.mjs —— 内容 YAML 工程规范
 *
 * 目标（ideas.md「内容」段第 8 条）：
 *   「YAML 工程规范 | 无 BOM、无重复 key、类型一致、必填齐全」
 *
 * 规范来源：
 *   · 《章节任务清单规范》§1.1 字段表（含类型与取值域）
 *   · 《逻辑练习登记规范》§1/§2/§3
 *   · 《可视化登记规范》§1
 *   · 《教材单元模板》
 *   · 编码红线：.js/.mjs/.json/.yaml 必须无 BOM UTF-8
 *
 * 重复 key：js-yaml 4.x 对重复映射键直接抛错（"duplicated mapping key"），
 *   故「全部文件解析成功」本身即覆盖该红线；本脚本另附行级扫描器，
 *   给出可定位到行号的重复键清单（并跳过块标量内的 Lean 代码，避免误报）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import {
  IR_DIR, QB_DIR, CT_DIR, LB_DIR, UNITS_DIR, VIZ_DIR,
  listYaml, listAllFiles, readYamlFile, readText, hasBom
} from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 0. 解析与 BOM ---------------- */
const yamlFiles = [
  ...listAllFiles(IR_DIR, ['.yaml']), ...listAllFiles(QB_DIR, ['.yaml']),
  ...listAllFiles(CT_DIR, ['.yaml']), ...listAllFiles(LB_DIR, ['.yaml']),
  ...listAllFiles(UNITS_DIR, ['.yaml']), ...listAllFiles(VIZ_DIR, ['.yaml'])
];
const bomFiles = [];
const parseErrors = [];
const docs = new Map();
for (const f of yamlFiles) {
  if (hasBom(f)) bomFiles.push(path.relative(CONTENT_REL(), f));
  try {
    docs.set(f, readYamlFile(f));
  } catch (e) {
    parseErrors.push(`${path.relative(CONTENT_REL(), f)}: ${e.message}`);
  }
}
function CONTENT_REL() {
  return path.dirname(path.dirname(path.dirname(IR_DIR)));
}

/* ---------------- 1. 重复 key 行级扫描 ---------------- */
function scanDuplicateKeys(text) {
  const lines = text.split(/\r?\n/);
  const stack = [];            // { indent, seg }
  const seen = new Map();      // path -> Set(key)
  const seqCounters = new Map();
  const dups = [];
  let blockIndent = null;      // 块标量内容起始缩进（用于跳过 Lean 代码）
  lines.forEach((line, i) => {
    if (blockIndent !== null) {
      if (!line.trim()) return;
      const ind = line.length - line.replace(/^\s*/, '').length;
      if (ind > blockIndent) return;   // 块标量内容
      blockIndent = null;
    }
    if (/^\s*#/.test(line)) return;
    if (!line.trim()) return;
    const m = /^(\s*)(-\s+)?(?:(['"])((?:\\.|(?!\3).)*)\3|([A-Za-z0-9_.\-/]+))(\s*):[ \t]*(.*)$/.exec(line);
    if (!m) return;
    const dashIndent = m[1].length;
    const isSeq = !!m[2];
    const key = m[4] !== undefined ? m[4] : m[5];
    const rest = m[7] !== undefined ? m[7] : '';
    const keyIndent = isSeq ? dashIndent + m[2].length : dashIndent;
    if (isSeq) {
      while (stack.length && stack[stack.length - 1].indent >= dashIndent) stack.pop();
      const parentPath = stack.map(s => s.seg).join('/');
      const ck = `${parentPath}|${dashIndent}`;
      const n = seqCounters.get(ck) || 0;
      seqCounters.set(ck, n + 1);
      stack.push({ indent: dashIndent, seg: `[${n}]` });
    } else {
      while (stack.length && stack[stack.length - 1].indent >= keyIndent) stack.pop();
    }
    const p = stack.map(s => s.seg).join('/');
    const bucket = seen.get(p) || new Set();
    if (bucket.has(key)) dups.push({ line: i + 1, path: `${p}/${key}` });
    bucket.add(key);
    seen.set(p, bucket);
    stack.push({ indent: keyIndent, seg: key });
    if (/^[|>][-+]?$/.test(rest.trim())) blockIndent = keyIndent;
  });
  return dups;
}
/* 扫描器自检：人工构造的重复键必须被检出（避免断言空转） */
const scannerSelfTest = scanDuplicateKeys([
  'a: 1',
  'b:',
  '  c: 2',
  '  c: 3',            // ← 人工重复键
  'd: |',
  '  e: 1',
  '  e: 2'             // ← 块标量内，不是映射键
].join('\n'));
const dupKeyHits = [];
for (const f of yamlFiles) {
  const hits = scanDuplicateKeys(readText(f));
  for (const h of hits) dupKeyHits.push(`${path.relative(CONTENT_REL(), f)}:${h.line} 重复键 ${h.path}`);
}

/* ---------------- 2. 类型与必填字段 ---------------- */
const typeViolations = [];
const missingViolations = [];
const enumViolations = [];
const rangeViolations = [];
const T = (file, where, expected, got) => typeViolations.push(`${path.relative(CONTENT_REL(), file)} ${where}：期望 ${expected}，实得 ${JSON.stringify(got)}`);
const M = (file, where) => missingViolations.push(`${path.relative(CONTENT_REL(), file)} ${where}：缺失必填字段`);
const E = (file, where, allowed, got) => enumViolations.push(`${path.relative(CONTENT_REL(), file)} ${where}：取值 ${JSON.stringify(got)} 不在 ${allowed.join('/')} 内`);
const R = (file, where, range, got) => rangeViolations.push(`${path.relative(CONTENT_REL(), file)} ${where}：取值 ${JSON.stringify(got)} 不在 ${range.join('..')} 内`);

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const isArr = v => Array.isArray(v);
const isStr = v => typeof v === 'string';
const isInt = v => typeof v === 'number' && Number.isInteger(v);
const isBool = v => typeof v === 'boolean';
const isStrArr = v => Array.isArray(v) && v.every(x => typeof x === 'string');

/* --- proof-ir --- */
for (const f of listYaml(IR_DIR)) {
  const p = path.join(IR_DIR, f);
  const d = docs.get(p);
  if (!d) continue;
  if (!isInt(d.chapter)) T(p, 'chapter', '整数', d.chapter);
  if (!isStr(d.chapter_key)) { M(p, 'chapter_key'); } else if (!/^ch\d{2}$|^appB$/.test(d.chapter_key)) E(p, 'chapter_key', ['chNN', 'appB'], d.chapter_key);
  if (!isStr(d.title)) M(p, 'title');
  if (!isStr(d.entry_layer)) M(p, 'entry_layer');
  if (!isObj(d.source)) M(p, 'source');
  if (!isObj(d.layers)) M(p, 'layers');
  else for (const L of ['L1', 'L2', 'L3', 'L4']) {
    if (!isObj(d.layers[L])) { M(p, `layers.${L}`); continue; }
    if (d.layers[L].enabled !== undefined && !isBool(d.layers[L].enabled)) T(p, `layers.${L}.enabled`, '布尔', d.layers[L].enabled);
    for (const fld of ['name', 'audience', 'description', 'answer_form', 'grading']) {
      if (d.layers[L][fld] !== undefined && !isStr(d.layers[L][fld])) T(p, `layers.${L}.${fld}`, '字符串', d.layers[L][fld]);
    }
  }
  if (!isArr(d.theorems)) { M(p, 'theorems'); continue; }
  d.theorems.forEach((t, ti) => {
    const at = `theorems[${ti}]`;
    if (!isStr(t.id)) M(p, at + '.id');
    if (!isStr(t.name)) M(p, at + '.name');
    if (!isStr(t.statement)) M(p, at + '.statement');
    if (t.difficulty !== undefined && !isInt(t.difficulty)) T(p, at + '.difficulty', '整数', t.difficulty);
    if (!isObj(t.layers)) M(p, at + '.layers');
    else for (const L of ['L1', 'L2', 'L3', 'L4']) if (t.layers[L] !== undefined && !isStr(t.layers[L])) T(p, `${at}.layers.${L}`, '字符串', t.layers[L]);
    if (!isObj(t.exit_check)) M(p, at + '.exit_check');
    if (!isArr(t.steps)) { M(p, at + '.steps'); return; }
    t.steps.forEach((s, si) => {
      const as = `${at}.steps[${si}]`;
      if (!isStr(s.id)) M(p, as + '.id');
      if (s.kind !== undefined && !isStr(s.kind)) T(p, as + '.kind', '字符串', s.kind);
      if (s.intent !== undefined && !isStr(s.intent)) T(p, as + '.intent', '字符串', s.intent);
      if (s.difficulty !== undefined && !isInt(s.difficulty)) T(p, as + '.difficulty', '整数', s.difficulty);
      if (s.hints !== undefined && !isStrArr(s.hints)) T(p, as + '.hints', '字符串数组', s.hints);
      if (s.distractors !== undefined && !isStrArr(s.distractors)) T(p, as + '.distractors', '字符串数组', s.distractors);
      /* 依赖字段名统一（depends / deps 不得并存） */
      if (s.depends !== undefined && s.deps !== undefined) E(p, as, ['depends 或 deps（单一）'], 'depends+deps 并存');
    });
  });
}

/* --- quiz-bank --- */
for (const f of listYaml(QB_DIR)) {
  const p = path.join(QB_DIR, f);
  const d = docs.get(p);
  if (!d) continue;
  if (!isStr(d.chapter_key)) M(p, 'chapter_key');
  if (!isArr(d.steps)) { M(p, 'steps'); continue; }
  d.steps.forEach((s, si) => {
    const at = `steps[${si}]`;
    if (!isStr(s.stepId)) M(p, at + '.stepId');
    if (!isStr(s.title)) M(p, at + '.title');
    if (!isStr(s.skeleton)) M(p, at + '.skeleton');
    if (!isArr(s.holes)) { M(p, at + '.holes'); return; }
    s.holes.forEach((h, hi) => {
      const ah = `${at}.holes[${hi}]`;
      if (!isStr(h.key)) M(p, ah + '.key');
      if (h.match !== undefined && !['exact', 'candidates'].includes(h.match)) E(p, ah + '.match', ['exact', 'candidates'], h.match);
    });
    if (s.blanks !== undefined && !isArr(s.blanks)) T(p, at + '.blanks', '数组', s.blanks);
    if (s.l2check !== undefined && !isObj(s.l2check)) T(p, at + '.l2check', '对象', s.l2check);
  });
}

/* --- chapter-tasks（依《章节任务清单规范》§1.1 字段表） --- */
const ALLOWED_LAYERS = ['L1', 'L2', 'L3'];
for (const f of listYaml(CT_DIR)) {
  const p = path.join(CT_DIR, f);
  const d = docs.get(p);
  if (!d) continue;
  if (!isStr(d.chapterKey)) M(p, 'chapterKey');
  if (!isStr(d.title)) M(p, 'title');
  if (!isObj(d.studyTask)) M(p, 'studyTask');
  else {
    const st = d.studyTask;
    if (!isStr(st.taskId)) M(p, 'studyTask.taskId');
    else if (st.taskId !== `${d.chapterKey}-study`) E(p, 'studyTask.taskId', [`${d.chapterKey}-study`], st.taskId);
    if (!isStr(st.title)) M(p, 'studyTask.title');
    if (!isStr(st.summary)) M(p, 'studyTask.summary');
    if (!isStrArr(st.unitIds) || !st.unitIds.length) M(p, 'studyTask.unitIds');
  }
  if (!isArr(d.proofTasks)) { M(p, 'proofTasks'); continue; }
  d.proofTasks.forEach((t, ti) => {
    const at = `proofTasks[${ti}]`;
    if (!isInt(t.order)) M(p, at + '.order');
    if (!isStr(t.stepId)) M(p, at + '.stepId');
    if (!isStr(t.entryId)) M(p, at + '.entryId');
    if (!isStr(t.unitId)) M(p, at + '.unitId');
    if (!isStr(t.layer)) M(p, at + '.layer');
    else if (!ALLOWED_LAYERS.includes(t.layer)) E(p, at + '.layer', ALLOWED_LAYERS, t.layer);
    if (!isStr(t.title)) M(p, at + '.title');
    if (!isInt(t.difficulty)) M(p, at + '.difficulty');
    /* ADJ-MA-01（2026-10-27 口径修正）：difficulty 规范区间 1–3 → 1–5（14 章扩容后分档延伸，
       《章节任务清单规范》§1.1 + verify-content.mjs:197 同口径；注入实验用 6/7）。 */
    else if (t.difficulty < 1 || t.difficulty > 5) R(p, at + '.difficulty', ['1', '5'], t.difficulty);
    if (t.noQuiz !== undefined && !isBool(t.noQuiz)) T(p, at + '.noQuiz', '布尔', t.noQuiz);
  });
}

/* --- logic-bank --- */
const LOGIC_TYPES = ['choice', 'judge', 'fill', 'match', 'order', 'truth-table'];
const LOGIC_MATCH = ['set-equal', 'seq-equal', 'grid-equal', 'normalized-equal', 'in-closed-set'];
for (const f of listYaml(LB_DIR)) {
  const p = path.join(LB_DIR, f);
  const d = docs.get(p);
  if (!d) continue;
  if (!isStr(d.unitId)) M(p, 'unitId');
  if (!isArr(d.exercises)) { M(p, 'exercises'); continue; }
  d.exercises.forEach((e, ei) => {
    const at = `exercises[${ei}]`;
    if (!isStr(e.id)) M(p, at + '.id');
    if (!isStr(e.type)) M(p, at + '.type');
    else if (!LOGIC_TYPES.includes(e.type)) E(p, at + '.type', LOGIC_TYPES, e.type);
    if (!isStr(e.stem)) M(p, at + '.stem');
    if (!isStr(e.knowledgePoint)) M(p, at + '.knowledgePoint');
    if (!isStr(e.commonError)) M(p, at + '.commonError');
    if (e.gradable === false) return;           // 自评题无需 answer / match
    if (e.answer === undefined || e.answer === null) M(p, at + '.answer');
    if (!isStr(e.match)) M(p, at + '.match');
    else if (!LOGIC_MATCH.includes(e.match)) E(p, at + '.match', LOGIC_MATCH, e.match);
  });
}

/* --- 教材单元索引 --- */
for (const name of fs.readdirSync(UNITS_DIR).sort()) {
  const dir = path.join(UNITS_DIR, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  const p = path.join(dir, 'index.yaml');
  if (!fs.existsSync(p)) { M(p, 'index.yaml'); continue; }
  const d = docs.get(p);
  if (!d) continue;
  if (!isStr(d.chapterKey)) M(p, 'chapterKey');
  if (!isStr(d.title)) M(p, 'title');
  if (!isArr(d.units)) { M(p, 'units'); continue; }
  d.units.forEach((u, ui) => {
    const at = `units[${ui}]`;
    if (!isStr(u.unitId)) M(p, at + '.unitId');
    if (!isInt(u.order)) M(p, at + '.order');
    if (!isStr(u.title)) M(p, at + '.title');
    if (!isStrArr(u.objectives) || !u.objectives.length) M(p, at + '.objectives');
    if (u.supportLayers !== undefined && !isStrArr(u.supportLayers)) T(p, at + '.supportLayers', '字符串数组', u.supportLayers);
    if (u.entryRefs !== undefined && !isStrArr(u.entryRefs)) T(p, at + '.entryRefs', '字符串数组', u.entryRefs);
    if (u.conceptual !== undefined && !isBool(u.conceptual)) T(p, at + '.conceptual', '布尔', u.conceptual);
  });
}

/* --- 可视化登记 --- */
const vizDoc = docs.get(path.join(VIZ_DIR, 'index.yaml'));
const vizList = Array.isArray(vizDoc) ? vizDoc : (vizDoc?.items || []);
vizList.forEach((v, vi) => {
  const at = `items[${vi}]`;
  const p = path.join(VIZ_DIR, 'index.yaml');
  if (!isStr(v.vizId)) M(p, at + '.vizId');
  if (!isStr(v.title)) M(p, at + '.title');
  if (!isObj(v.serves)) M(p, at + '.serves');
  else {
    if (!isStrArr(v.serves.units) || !v.serves.units.length) M(p, at + '.serves.units');
    if (v.serves.note !== undefined && !isStr(v.serves.note)) T(p, at + '.serves.note', '字符串', v.serves.note);
  }
  if (!isStr(v.asset)) M(p, at + '.asset');
  if (!isStr(v.caption)) M(p, at + '.caption');
  if (!isStr(v.altText)) M(p, at + '.altText');
  if (!isStrArr(v.elementLabels) || !v.elementLabels.length) M(p, at + '.elementLabels');
  if (!isObj(v.gate)) M(p, at + '.gate');
  else for (const g of ['mathCorrect', 'labeled', 'readable', 'gainful']) {
    if (typeof v.gate[g] !== 'boolean') T(p, `${at}.gate.${g}`, '布尔', v.gate[g]);
  }
  if (v.schematic !== undefined && !isBool(v.schematic)) T(p, at + '.schematic', '布尔', v.schematic);
});

dumpEvidence('yaml-hygiene.json', {
  files: yamlFiles.length,
  bomFiles, parseErrors, dupKeyHits,
  scannerSelfTestHits: scannerSelfTest,
  typeViolations, missingViolations, enumViolations, rangeViolations
});

/* ---------------- 断言 ---------------- */
A.ok('内容 YAML 全部无 UTF-8 BOM', bomFiles.length === 0, bomFiles.slice(0, 8).join('; '));
A.ok('内容 YAML 全部可解析（js-yaml 对重复映射键直接报错）', parseErrors.length === 0, parseErrors.slice(0, 8).join('; '));
A.ok('重复键扫描器自检有效（能检出人工构造的重复键，且不误报块标量内容）',
  scannerSelfTest.length === 1 && scannerSelfTest[0].path === 'b/c',
  `自检命中 ${JSON.stringify(scannerSelfTest)}`);
A.ok('内容 YAML 无重复映射键（行级扫描复核）', dupKeyHits.length === 0, dupKeyHits.slice(0, 8).join('; '));
A.ok('内容 YAML 字段类型一致', typeViolations.length === 0, typeViolations.slice(0, 8).join('; '));
A.ok('内容 YAML 必填字段齐全', missingViolations.length === 0, missingViolations.slice(0, 8).join('; '));
A.ok('内容 YAML 枚举字段取值合法', enumViolations.length === 0, enumViolations.slice(0, 8).join('; '));
A.ok('证明任务 difficulty 取值落在规范区间 1–5（ADJ-MA-01）', rangeViolations.length === 0,
  `越界 ${rangeViolations.length} 条，例：${rangeViolations.slice(0, 3).join(' | ')}`);

console.log(`[yaml-hygiene] 受检 YAML ${yamlFiles.length} 个（proof-ir/quiz-bank/chapter-tasks/logic-bank/单元索引/可视化登记）`);
console.log(`[yaml-hygiene] 类型问题 ${typeViolations.length}，缺字段 ${missingViolations.length}，枚举问题 ${enumViolations.length}，取值域问题 ${rangeViolations.length}`);
console.log(`[yaml-hygiene] 证据：${path.join(EVIDENCE_DIR, 'yaml-hygiene.json')}`);
A.finish();
