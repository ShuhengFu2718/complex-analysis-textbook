/* qa-content-yaml-spec.mjs —— YAML 工程规范（round-02 · C-09）
 *
 * 目标（本轮 C-09）：「YAML 工程规范 | 无 BOM、无重复键、类型一致、必填齐全」
 *   期望：全部元数据 YAML 合规；缺失项逐条可定位。
 *
 * 规范来源：《章节任务清单规范》§1.1 字段表、《逻辑练习登记规范》、
 *   《可视化登记规范》§1、《教材单元模板》；编码红线（.yaml 必须无 BOM UTF-8）。
 *
 * 与 round-01 的 qa-content-yaml-hygiene.mjs 的分工：
 *   round-01 覆盖 proof-ir 章级 schema 漂移（→ 本轮 C-03 复验）；
 *   本脚本聚焦**工程规范四要件 + 缺失项可定位性**，proof-ir 章级字段单列一条断言，
 *   避免同一缺陷被两条断言重复计数。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import {
  IR_DIR, QB_DIR, CT_DIR, LB_DIR, UNITS_DIR, VIZ_DIR,
  listYaml, listAllFiles, readYamlFile, readText, hasBom
} from './qa-content-lib.mjs';

const A = makeAsserter();

const CONTENT_REL = () => path.dirname(path.dirname(path.dirname(IR_DIR)));
const rel = f => path.relative(CONTENT_REL(), f).replace(/\\/g, '/');

const yamlFiles = [
  ...listAllFiles(IR_DIR, ['.yaml']), ...listAllFiles(QB_DIR, ['.yaml']),
  ...listAllFiles(CT_DIR, ['.yaml']), ...listAllFiles(LB_DIR, ['.yaml']),
  ...listAllFiles(UNITS_DIR, ['.yaml']), ...listAllFiles(VIZ_DIR, ['.yaml'])
];

/* ---------------- 1. BOM + 可解析（重复键） ---------------- */
const bomFiles = [], parseErrors = [], docs = new Map();
for (const f of yamlFiles) {
  if (hasBom(f)) bomFiles.push(rel(f));
  try { docs.set(f, readYamlFile(f)); }
  catch (e) { parseErrors.push({ file: rel(f), where: '（整文件）', msg: e.message }); }
}

/* ---------------- 2. 行级重复键扫描（带自检） ---------------- */
function scanDuplicateKeys(text) {
  const lines = text.split(/\r?\n/);
  const stack = [], seen = new Map(), seqCounters = new Map(), dups = [];
  let blockIndent = null;
  lines.forEach((line, i) => {
    if (blockIndent !== null) {
      if (!line.trim()) return;
      const ind = line.length - line.replace(/^\s*/, '').length;
      if (ind > blockIndent) return;
      blockIndent = null;
    }
    if (/^\s*#/.test(line) || !line.trim()) return;
    const m = /^(\s*)(-\s+)?(?:(['"])((?:\\.|(?!\3).)*)\3|([A-Za-z0-9_.\-/]+))(\s*):[ \t]*(.*)$/.exec(line);
    if (!m) return;
    const dashIndent = m[1].length, isSeq = !!m[2];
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
const scannerSelfTest = scanDuplicateKeys(['a: 1', 'b:', '  c: 2', '  c: 3', 'd: |', '  e: 1', '  e: 2'].join('\n'));
const dupKeyHits = [];
for (const f of yamlFiles) {
  for (const h of scanDuplicateKeys(readText(f))) dupKeyHits.push({ file: rel(f), line: h.line, path: h.path, msg: '重复映射键' });
}

/* ---------------- 3. 类型一致 + 必填齐全 ---------------- */
const typeViolations = [], missingViolations = [], enumViolations = [];
const T = (file, where, expected, got) => typeViolations.push({ file: rel(file), where, msg: `期望 ${expected}，实得 ${JSON.stringify(got)}` });
const M = (file, where) => missingViolations.push({ file: rel(file), where, msg: '缺失必填字段' });
const E = (file, where, allowed, got) => enumViolations.push({ file: rel(file), where, msg: `取值 ${JSON.stringify(got)} 不在 ${allowed.join('/')} 内` });

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const isArr = v => Array.isArray(v);
const isStr = v => typeof v === 'string';
const isInt = v => typeof v === 'number' && Number.isInteger(v);
const isBool = v => typeof v === 'boolean';
const isStrArr = v => Array.isArray(v) && v.every(x => typeof x === 'string');

/* --- quiz-bank --- */
for (const f of listYaml(QB_DIR)) {
  const p = path.join(QB_DIR, f); const d = docs.get(p); if (!d) continue;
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
      if (h.match === 'candidates' && !isArr(h.candidates)) T(p, ah + '.candidates', '数组', h.candidates);
    });
    if (s.blanks !== undefined && !isArr(s.blanks)) T(p, at + '.blanks', '数组', s.blanks);
    if (s.l2check !== undefined && !isObj(s.l2check)) T(p, at + '.l2check', '对象', s.l2check);
    if (s.reference !== undefined && !isObj(s.reference)) T(p, at + '.reference', '对象', s.reference);
  });
}

/* --- chapter-tasks（《章节任务清单规范》§1.1） --- */
const ALLOWED_LAYERS = ['L1', 'L2', 'L3'];
for (const f of listYaml(CT_DIR)) {
  const p = path.join(CT_DIR, f); const d = docs.get(p); if (!d) continue;
  if (!isStr(d.chapterKey)) M(p, 'chapterKey');
  if (!isStr(d.title)) M(p, 'title');
  if (!isObj(d.studyTask)) M(p, 'studyTask');
  else {
    const st = d.studyTask;
    if (!isStr(st.taskId)) M(p, 'studyTask.taskId');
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
    if (t.noQuiz !== undefined && !isBool(t.noQuiz)) T(p, at + '.noQuiz', '布尔', t.noQuiz);
  });
}

/* --- logic-bank（《逻辑练习登记规范》） --- */
const LOGIC_TYPES = ['choice', 'judge', 'fill', 'match', 'order', 'truth-table'];
const LOGIC_MATCH = ['set-equal', 'seq-equal', 'grid-equal', 'normalized-equal', 'in-closed-set'];
for (const f of listYaml(LB_DIR)) {
  const p = path.join(LB_DIR, f); const d = docs.get(p); if (!d) continue;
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
    if (e.gradable === false) return;
    if (e.answer === undefined || e.answer === null) M(p, at + '.answer');
    if (!isStr(e.match)) M(p, at + '.match');
    else if (!LOGIC_MATCH.includes(e.match)) E(p, at + '.match', LOGIC_MATCH, e.match);
  });
}

/* --- 教材单元索引 --- */
for (const name of fs.readdirSync(UNITS_DIR).sort()) {
  const dir = path.join(UNITS_DIR, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  const p = path.join(dir, 'index.yaml'); if (!docs.has(p)) continue;
  const d = docs.get(p);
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
const vizFile = path.join(VIZ_DIR, 'index.yaml');
const vizDoc = docs.get(vizFile);
const vizList = vizDoc ? (Array.isArray(vizDoc) ? vizDoc : (vizDoc.items || [])) : [];
vizList.forEach((v, vi) => {
  const at = `items[${vi}]`;
  if (!isStr(v.vizId)) M(vizFile, at + '.vizId');
  if (!isStr(v.title)) M(vizFile, at + '.title');
  if (!isObj(v.serves)) M(vizFile, at + '.serves');
  else if (!isStrArr(v.serves.units) || !v.serves.units.length) M(vizFile, at + '.serves.units');
  if (!isStr(v.asset)) M(vizFile, at + '.asset');
  if (!isStr(v.caption)) M(vizFile, at + '.caption');
  if (!isStr(v.altText)) M(vizFile, at + '.altText');
  if (!isStrArr(v.elementLabels) || !v.elementLabels.length) M(vizFile, at + '.elementLabels');
  if (!isObj(v.gate)) M(vizFile, at + '.gate');
  else for (const g of ['mathCorrect', 'labeled', 'readable', 'gainful']) {
    if (typeof v.gate[g] !== 'boolean') T(vizFile, `${at}.gate.${g}`, '布尔', v.gate[g]);
  }
});

/* --- proof-ir 章级字段（单列，详见 C-03 / QA-02-content-00X） --- */
const irChapterFieldMissing = [];
for (const f of listYaml(IR_DIR)) {
  const p = path.join(IR_DIR, f); const d = docs.get(p); if (!d) continue;
  if (!isStr(d.chapter_key)) M(p, 'chapter_key');
  if (!isStr(d.title)) M(p, 'title');
  if (!isArr(d.theorems)) { M(p, 'theorems'); continue; }
  d.theorems.forEach((t, ti) => {
    const at = `theorems[${ti}]`;
    if (!isStr(t.id)) M(p, at + '.id');
    if (!isStr(t.name)) M(p, at + '.name');
    if (!isStr(t.statement)) M(p, at + '.statement');
    if (t.difficulty !== undefined && !isInt(t.difficulty)) T(p, at + '.difficulty', '整数', t.difficulty);
    if (t.steps !== undefined && !isArr(t.steps)) T(p, at + '.steps', '数组', t.steps);
    if (t.steps) t.steps.forEach((s, si) => {
      const as = `${at}.steps[${si}]`;
      if (!isStr(s.id)) M(p, as + '.id');
      if (s.kind !== undefined && !isStr(s.kind)) T(p, as + '.kind', '字符串', s.kind);
      if (s.intent !== undefined && !isStr(s.intent)) T(p, as + '.intent', '字符串', s.intent);
      if (s.difficulty !== undefined && !isInt(s.difficulty)) T(p, as + '.difficulty', '整数', s.difficulty);
      if (s.hints !== undefined && !isStrArr(s.hints)) T(p, as + '.hints', '字符串数组', s.hints);
      if (s.distractors !== undefined && !isStrArr(s.distractors)) T(p, as + '.distractors', '字符串数组', s.distractors);
      if (s.depends !== undefined && s.deps !== undefined) E(p, as, ['depends 或 deps（单一）'], 'depends+deps 并存');
    });
  });
  /* 章级 schema 两套：缺 entry_layer / source / layers 的文件单列 */
  const hasB = d.layers_legend !== undefined;
  if (!hasB) {
    for (const k of ['entry_layer', 'source', 'layers']) if (d[k] === undefined) irChapterFieldMissing.push({ file: rel(p), where: k, msg: '章级字段缺失（A 套 schema 要求）' });
  }
}

/* ---------------- 4. 缺失项可定位性 ---------------- */
const allViolations = [
  ...parseErrors.map(x => ({ ...x })),
  ...dupKeyHits,
  ...typeViolations, ...missingViolations, ...enumViolations
];
const notLocatable = allViolations.filter(v => !v.file || !v.where);

dumpEvidence('yaml-spec.json', {
  files: yamlFiles.length, bomFiles, parseErrors, dupKeyHits,
  scannerSelfTestHits: scannerSelfTest,
  typeViolations, missingViolations, enumViolations, irChapterFieldMissing,
  locatable: { total: allViolations.length, notLocatable }
});

/* ---------------- 断言 ---------------- */
A.ok('内容 YAML 全部无 UTF-8 BOM', bomFiles.length === 0, bomFiles.slice(0, 8).join('; '));
A.ok('内容 YAML 全部可解析（js-yaml 对重复映射键直接报错）', parseErrors.length === 0,
  parseErrors.slice(0, 5).map(e => `${e.file} ${e.msg}`).join('; '));
A.ok('重复键扫描器自检有效（能检出人工构造的重复键，且不误报块标量内容）',
  scannerSelfTest.length === 1 && scannerSelfTest[0].path === 'b/c',
  `自检命中 ${JSON.stringify(scannerSelfTest)}`);
A.ok('内容 YAML 无重复映射键（行级扫描复核）', dupKeyHits.length === 0,
  dupKeyHits.slice(0, 5).map(h => `${h.file}:${h.line} ${h.path}`).join('; '));
A.ok('内容 YAML 字段类型一致', typeViolations.length === 0,
  typeViolations.slice(0, 5).map(t => `${t.file} ${t.where} ${t.msg}`).join('; '));
A.ok('内容 YAML 枚举字段取值合法', enumViolations.length === 0,
  enumViolations.slice(0, 5).map(t => `${t.file} ${t.where} ${t.msg}`).join('; '));
A.ok('内容 YAML 必填字段齐全（proof-ir 章级 schema 单列，见下一条）', missingViolations.length === 0,
  missingViolations.slice(0, 8).map(m => `${m.file} ${m.where}`).join('; '));
A.ok('proof-ir 章级字段在 A 套 schema 下齐全（两套 schema 的兼容读详见 C-03）',
  irChapterFieldMissing.length === 0,
  irChapterFieldMissing.map(m => `${m.file} ${m.where}`).join('; '));
A.ok('每条不达标项都可定位（文件 + 字段路径/行号）', notLocatable.length === 0,
  `不可定位 ${notLocatable.length} 条`);

console.log(`[yaml-spec] 受检 YAML ${yamlFiles.length} 个；BOM ${bomFiles.length}，解析失败 ${parseErrors.length}，重复键 ${dupKeyHits.length}`);
console.log(`[yaml-spec] 类型问题 ${typeViolations.length}，缺字段 ${missingViolations.length}，枚举问题 ${enumViolations.length}，proof-ir 章级缺字段 ${irChapterFieldMissing.length}`);
console.log(`[yaml-spec] 证据：${path.join(EVIDENCE_DIR, 'yaml-spec.json')}`);
A.finish();
