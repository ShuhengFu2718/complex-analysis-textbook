/* qa-content-schema-fallback.mjs —— proof-ir 两套章级 schema 的跨名回落（round-03 · C-03）
 *
 * 目标（ideas.md round-03 候选 ★ N-24 / 本轮 C-03）：
 *   ch01 `entryLayer` 恒 null、ch01/ch02 `source` 丢失、Ch02 条目 `ch02-amplitwist-conformal`
 *   缺 `layers.L3` ⇒ **加载层对两套 schema 都正确解析**，缺失项**逐条定位**。
 *
 * 与 round-02 `qa-content-schema-compat.mjs` 的差别（**关键**）：
 *   round-02 的「加载层」是**脚本自己复刻**的映射副本 ⇒ 只能证明「若按此映射则缺字段」，
 *   不能证明**线上真实加载层**（server/index.js loadCourse）缺字段。
 *   本轮改为**直接对线上服务**取证（`/api/outline` 的 entryLayer、`/api/chapters/:key` 的 source），
 *   并给出**期望值**（按跨名回落规则应得的���）⇒ 断言落在「线上实际值 vs 期望值」上。
 *
 * 跨名回落规则（本轮口径，round-02 §3 建议的落地形态）：
 *   entryLayer : y.entry_layer ?? y.entryLayer ?? (y.layers_legend 存在 ? 'L3' : null)
 *   source     : y.source ?? (y.statements_file ? { textbook: null,
 *                 statements: y.statements_file, proofs: y.chapters_file } : null)
 *   theorem 级 : t.layers.L3 缺失 ⇒ 定理级题面不可得（内容侧缺口，逐条定位）
 *
 * 只测不改：只读内容根 + 只读线上接口；不启动/停止服务，不改任何产品文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { IR_DIR, listYaml, readYamlFile } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 1. 线上服务实际下发的加载结果 ---------------- */
let apiChapters = [], apiChapterDetail = {}, apiIssues = [];
try {
  const o = await (await fetch(`${BASE}/api/outline`)).json();
  apiChapters = (o.chapters || []).map(c => ({
    key: c.key, entryLayer: c.entryLayer ?? null, entries: (c.entries || []).length
  }));
  for (const c of apiChapters) {
    try {
      const d = await (await fetch(`${BASE}/api/chapters/${c.key}`)).json();
      apiChapterDetail[c.key] = { source: d.source ?? null, entryLayer: d.entryLayer ?? null };
    } catch (e) { apiIssues.push(`${c.key}: /api/chapters 取证失败 ${e.message}`); }
  }
} catch (e) {
  apiIssues.push(`/api/outline 取证失败：${e.message}`);
}

/* ---------------- 2. 两套 schema 的判别与期望值 ---------------- */
/* A 套（13 个）：chapter, chapter_key, entry_layer, layers{L1..L4}, source{...}, theorems, title
   B 套（ 2 个）：chapter, chapter_key, chapters_file, layers_legend{L1..L4}, main_tactics,
                 namespace, statements_file, theorems, title（Ch02 另有 entry_layer） */
const SCHEMA_A_KEYS = ['entry_layer', 'layers', 'source'];
const SCHEMA_B_KEYS = ['layers_legend', 'namespace', 'statements_file', 'chapters_file', 'main_tactics'];

const rows = [];
for (const f of listYaml(IR_DIR)) {
  const y = readYamlFile(path.join(IR_DIR, f));
  const hasA = SCHEMA_A_KEYS.filter(k => y[k] !== undefined);
  const hasB = SCHEMA_B_KEYS.filter(k => y[k] !== undefined);
  const schema = hasB.length > hasA.length ? 'B（早期命名）' : 'A（统一命名）';

  /* 期望 entryLayer（跨名回落）：entry_layer ?? entryLayer ?? (layers_legend 存在 ⇒ 'L3') */
  const expectedEntryLayer =
    y.entry_layer ?? y.entryLayer ?? (y.layers_legend ? 'L3' : null);
  /* 期望 source（跨名回落）：source ?? (statements_file ⇒ {textbook:null, statements, proofs}） */
  const expectedSource = y.source ?? (y.statements_file
    ? { textbook: null, statements: y.statements_file, proofs: y.chapters_file ?? null }
    : null);
  /* 定理级 layers.L3 缺失项（内容侧缺口） */
  const missingL3 = (y.theorems || [])
    .filter(t => !t.layers || t.layers.L3 === undefined)
    .map(t => ({ entryId: t.id, steps: (t.steps || []).map(s => s.id) }));

  rows.push({
    file: f,
    chapterKey: y.chapter_key || y.chapterKey || null,
    schema,
    schemaAKeys: hasA, schemaBKeys: hasB,
    rawEntries: (y.theorems || []).length,
    rawSteps: (y.theorems || []).reduce((n, t) => n + ((t.steps || []).length), 0),
    rawEntryLayer: y.entry_layer ?? y.entryLayer ?? null,
    expectedEntryLayer,
    rawSource: y.source ?? null,
    expectedSource,
    hasLayersLegend: !!y.layers_legend,
    hasStatementsFile: !!y.statements_file,
    missingL3
  });
}
const byKey = new Map(rows.map(r => [r.chapterKey, r]));

/* ---------------- 3. 逐条比对：线上实际值 vs 期望值 ---------------- */
const entryLayerMismatches = [];
const sourceMismatches = [];
for (const c of apiChapters) {
  const r = byKey.get(c.key);
  if (!r) { apiIssues.push(`内容根无对应章 ${c.key}`); continue; }
  if (c.entryLayer !== r.expectedEntryLayer) {
    entryLayerMismatches.push({
      file: r.file, chapterKey: c.key, schema: r.schema,
      expected: r.expectedEntryLayer, actual: c.entryLayer,
      rawHasEntryLayer: r.rawEntryLayer !== null,
      fallbackSource: r.hasLayersLegend ? 'layers_legend.L3（跨名回落）' : '（无回落物）'
    });
  }
  const det = apiChapterDetail[c.key];
  const actualSource = det ? det.source : null;
  const srcEqual = JSON.stringify(actualSource ?? null) === JSON.stringify(r.expectedSource ?? null);
  if (!srcEqual) {
    sourceMismatches.push({
      file: r.file, chapterKey: c.key, schema: r.schema,
      expected: r.expectedSource, actual: actualSource,
      rawHasSource: r.rawSource !== null,
      fallbackSource: r.hasStatementsFile ? 'statements_file + chapters_file（跨名回落）' : '（无回落物）'
    });
  }
}

/* ---------------- 4. 定理级 layers.L3 缺失项的逐条定位 + 端到端影响 ---------------- */
/* 影响面：该定理的步骤在 /api/quiz/:stepId 下拿不到 taskText（taskText 源自 entry.layers.L3） */
const missingL3Details = [];
for (const r of rows) {
  for (const m of r.missingL3) {
    const stepImpacts = [];
    for (const sid of m.steps) {
      let body = null, err = null;
      try { body = await (await fetch(`${BASE}/api/quiz/${sid}`)).json(); } catch (e) { err = e.message; }
      stepImpacts.push({
        stepId: sid,
        quizMode: body ? body.mode : null,
        taskTextPresent: body ? (body.taskText !== undefined && body.taskText !== null && body.taskText !== '') : null,
        taskText: body ? (body.taskText ?? null) : null,
        error: err
      });
    }
    missingL3Details.push({
      file: r.file, chapterKey: r.chapterKey, entryId: m.entryId,
      hasLayersObject: true, hasL1: true,
      missingField: 'theorems[].layers.L3',
      steps: m.steps, stepImpacts,
      /* 端到端后果：有题库的步骤 ⇒ taskText 缺失；无题库（free 模式）⇒ 暂无影响 */
      learnerImpact: stepImpacts.some(s => s.taskTextPresent === false)
        ? '该步骤的题面（taskText）在 /api/quiz 下不可得'
        : '该步骤当前无题库条目（free 模式），暂无学习者可见影响；但一旦补题库即缺题面'
    });
  }
}

/* ---------------- 5. 统计守恒（两套 schema 下条目/步骤零丢失） ---------------- */
const statMismatch = rows.filter(r => {
  const api = apiChapters.find(c => c.key === r.chapterKey);
  return api && api.entries !== r.rawEntries;
});

dumpEvidence('schema-fallback.json', {
  api: { base: BASE, chapters: apiChapters, chapterDetail: apiChapterDetail, issues: apiIssues },
  rows,
  entryLayerMismatches, sourceMismatches,
  missingL3: missingL3Details,
  statMismatch,
  counts: {
    files: rows.length,
    schemaA: rows.filter(r => r.schema.startsWith('A')).length,
    schemaB: rows.filter(r => r.schema.startsWith('B')).length,
    entryLayerMismatch: entryLayerMismatches.length,
    sourceMismatch: sourceMismatches.length,
    missingL3: missingL3Details.length
  }
});

/* ---------------- 6. 断言 ---------------- */
A.ok('线上服务可达且 15 章的加载结果可取证（entryLayer + source）',
  apiChapters.length === 15 && apiIssues.length === 0,
  `取证 ${apiChapters.length} 章；问题 ${apiIssues.length} 项：${apiIssues.slice(0, 2).join('；')}`);

A.ok('两套 schema 的章级字段全部可解析（entryLayer 跨名回落：entry_layer ?? entryLayer ?? layers_legend）',
  entryLayerMismatches.length === 0,
  entryLayerMismatches.length
    ? entryLayerMismatches.map(m => `${m.chapterKey}(期望 ${JSON.stringify(m.expected)} 实得 ${JSON.stringify(m.actual)}，回落物 ${m.fallbackSource})`).join('；')
    : '全部一致');

A.ok('两套 schema 的章级 source 全部可解析（跨名回落：source ?? statements_file + chapters_file）',
  sourceMismatches.length === 0,
  sourceMismatches.length
    ? sourceMismatches.map(m => `${m.chapterKey}(期望 ${JSON.stringify(m.expected)} 实得 ${JSON.stringify(m.actual)}，回落物 ${m.fallbackSource})`).join('；')
    : '全部一致');

A.ok('定理级 layers.L3 缺失项逐条定位（文件 + 条目 id + 步骤 + 端到端影响）',
  missingL3Details.every(m => m.file && m.entryId && m.missingField && Array.isArray(m.steps) && m.learnerImpact),
  `缺失 ${missingL3Details.length} 条；缺定位信息 ${missingL3Details.filter(m => !(m.file && m.entryId && m.missingField)).length} 条`);

A.ok('两套 schema 下条目数统计一致（跨名回落不得丢条目）',
  statMismatch.length === 0,
  statMismatch.map(r => `${r.chapterKey}: 内容根 ${r.rawEntries} vs 线上 ${apiChapters.find(c => c.key === r.chapterKey)?.entries}`).join('；'));

A.ok('章级层定义在两套 schema 下均可取得（L1–L4：layers 或 layers_legend）',
  rows.every(r => {
    const y = readYamlFile(path.join(IR_DIR, r.file));
    const defs = y.layers ?? y.layers_legend ?? null;
    return !!defs && ['L1', 'L2', 'L3', 'L4'].every(L => defs[L] !== undefined);
  }),
  '缺层定义的文件：' + rows.filter(r => {
    const y = readYamlFile(path.join(IR_DIR, r.file));
    const defs = y.layers ?? y.layers_legend ?? null;
    return !defs || !['L1', 'L2', 'L3', 'L4'].every(L => defs[L] !== undefined);
  }).map(r => r.file).join('、'));

console.log(`[schema-fallback] proof-ir ${rows.length} 个文件（A 套 ${rows.filter(r => r.schema.startsWith('A')).length} / B 套 ${rows.filter(r => r.schema.startsWith('B')).length}）`);
console.log(`[schema-fallback] entryLayer 跨名回落不一致：${entryLayerMismatches.length} 章 ${entryLayerMismatches.map(m => m.chapterKey).join('、') || '（无）'}`);
console.log(`[schema-fallback] source 跨名回落不一致：${sourceMismatches.length} 章 ${sourceMismatches.map(m => m.chapterKey).join('、') || '（无）'}`);
console.log(`[schema-fallback] 定理级 layers.L3 缺失：${missingL3Details.length} 条 ${missingL3Details.map(m => `${m.file}:${m.entryId}`).join('、') || '（无）'}`);
console.log(`[schema-fallback] 证据：${path.join(EVIDENCE_DIR, 'schema-fallback.json')}`);
A.finish();
