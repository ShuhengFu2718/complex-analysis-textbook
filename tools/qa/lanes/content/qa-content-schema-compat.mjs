/* qa-content-schema-compat.mjs —— proof-ir 两套章级 schema 的兼容读（round-02 · C-03）
 *
 * 目标（ideas.md「Content」段 ★ C-03）：
 *   Ch01/Ch02 与其余 13 章的章级 schema 不一致 → 加载层对两套 schema 都正确解析，字段不缺。
 *
 * 方法：
 *   ① 复刻 server/index.js loadCourse() 的字段映射（该处即加载层的真实口径），
 *      对全部 15 个 proof-ir 文件解析，逐字段记录「原始 YAML 有 / 加载后有」。
 *   ② 用**正在运行的服务**（/api/outline）复核加载结果（端到端）。
 *   ③ 统计一致性：两套 schema 下条目数 / 步骤数不得丢失（字段名兼容只影响可选字段）。
 *
 * 两套 schema（依 round-01 实测）：
 *   A（13 个：appB, Ch03–Ch13 + Ch00）: chapter, chapter_key, entry_layer, layers{L1..L4}, source{...}, theorems, title
 *   B（2 个：Ch01, Ch02）             : chapter, chapter_key, chapters_file, layers_legend{L1..L4}, main_tactics,
 *                                         namespace, statements_file, theorems, title（Ch02 另有 entry_layer）
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { IR_DIR, listYaml, readYamlFile } from './qa-content-lib.mjs';

const A = makeAsserter();

/* 加载层的真实字段映射（server/index.js loadCourse()，逐行对照）。
   v1.6.1 BE-4：加载层已实现两套 schema 的跨名回落（entry_layer ?? entryLayer ?? layers_legend ⇒ 'L3'；
   source ?? statements_file+chapters_file 同构对象）——本复刻与线上加载层逐行同步，
   否则端到端复核会把「修复后的回落值」误报为「口径不一致」。 */
function loadChapter(y) {
  return {
    chapter: y.chapter,
    key: y.chapter_key || y.chapterKey,
    title: y.title,
    entryLayer: y.entry_layer ?? y.entryLayer ?? (y.layers_legend ? 'L3' : null),
    source: y.source ?? (y.statements_file
      ? { textbook: null, statements: y.statements_file, proofs: y.chapters_file ?? null }
      : null),
    entries: (y.theorems || []).map(t => ({
      id: t.id,
      name: t.name || null,
      statement: t.statement || '',
      source: t.source || '',
      difficulty: t.difficulty ?? null,
      textAnchor: t.text_anchor || t.textAnchor || '',
      depends: t.depends || [],
      layers: t.layers || null,
      exitCheck: t.exit_check || t.exitCheck || null,
      steps: (t.steps || []).map(s => ({
        id: s.id, kind: s.kind || null, role: s.role || null, lemma: s.lemma || null,
        intent: s.intent || '', difficulty: s.difficulty ?? null,
        deps: (Array.isArray(s.deps) && s.deps.length) ? s.deps : (Array.isArray(s.depends) ? s.depends : []),
        hints: s.hints || [], distractors: s.distractors || [], layers: s.layers || null
      }))
    }))
  };
}

/* 两套 schema 的识别 */
const SCHEMA_A = ['entry_layer', 'layers', 'source'];
const SCHEMA_B = ['layers_legend', 'namespace', 'statements_file', 'chapters_file', 'main_tactics'];

const files = listYaml(IR_DIR);
const rows = [];
for (const f of files) {
  const y = readYamlFile(path.join(IR_DIR, f));
  const loaded = loadChapter(y);
  const hasA = SCHEMA_A.filter(k => y[k] !== undefined);
  const hasB = SCHEMA_B.filter(k => y[k] !== undefined);
  const schema = hasB.length > hasA.length ? 'B（早期命名）' : 'A（统一命名）';
  /* 章级字段：原始 YAML 是否提供 & 加载层是否取到
     注意：加载层（server/index.js loadCourse）只消费 entry_layer / source / theorems；
     章级 layers（层定义）是**内容侧 authoring 元数据**，不属加载层字段，
     其两套 schema 的等价性单列一条内容侧断言。 */
  const dig = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  const chapterFields = [
    { key: 'entry_layer', raw: y.entry_layer ?? y.entryLayer ?? null, loaded: loaded.entryLayer,
      altPaths: ['layers_legend.L3'], altLabel: 'layers_legend.L3', loaderField: true },
    { key: 'source', raw: y.source ?? null, loaded: loaded.source,
      altPaths: ['statements_file', 'chapters_file'], altLabel: 'statements_file + chapters_file', loaderField: true }
  ].map(c => ({
    ...c,
    rawPresent: c.raw !== null && c.raw !== undefined,
    loadedPresent: c.loaded !== null && c.loaded !== undefined,
    /* 兼容回落物是否存在于原始 YAML（B 套 schema 的等价物） */
    fallbackAvailable: c.altPaths.every(p => dig(y, p) !== undefined && dig(y, p) !== null)
  }));
  /* 内容侧：章级层定义在两套 schema 下都可取得 */
  const layerDefs = y.layers ?? y.layers_legend ?? null;
  const layerDefsOk = !!layerDefs && ['L1', 'L2', 'L3', 'L4'].every(L => layerDefs[L] !== undefined);
  /* 定理级 layers.L3 是 taskText 的来源（两套 schema 都必须有） */
  const theoremLayersMissing = (y.theorems || []).filter(t => !t.layers || t.layers.L3 === undefined)
    .map(t => t.id);
  rows.push({
    file: f, chapterKey: loaded.key, schema,
    schemaAKeys: hasA, schemaBKeys: hasB,
    rawEntries: (y.theorems || []).length, loadedEntries: loaded.entries.length,
    rawSteps: (y.theorems || []).reduce((n, t) => n + ((t.steps || []).length), 0),
    loadedSteps: loaded.entries.reduce((n, e) => n + e.steps.length, 0),
    layerDefsOk, theoremLayersMissing,
    chapterFields
  });
}

/* 统计一致性：条目/步骤不得因 schema 差异而丢失 */
const statMismatch = rows.filter(r => r.rawEntries !== r.loadedEntries || r.rawSteps !== r.loadedSteps);

/* 加载层缺字段的章（逐项定位） */
const missing = [];
for (const r of rows) {
  for (const c of r.chapterFields) {
    /* 该字段在**本套 schema**里应有值（原始有，或 B 套有可回落的等价物） */
    const expected = c.rawPresent || c.fallbackAvailable;
    if (!expected) continue;
    if (!c.loadedPresent) {
      missing.push(`${r.file}（${r.schema}）：章级字段 ${c.key} 原始=${c.rawPresent ? '有' : '无'}、兼容回落物 ${c.altLabel}=${c.fallbackAvailable ? '有' : '无'}，但加载层未取到（${c.loaded === null ? 'null' : '缺'}）`);
    }
  }
}

/* 端到端复核：运行中的服务实际下发的 entryLayer */
let apiChapters = [], apiIssues = [];
try {
  const r = await fetch(`${BASE}/api/outline`);
  const j = await r.json();
  apiChapters = (j.chapters || []).map(c => ({ key: c.key, entryLayer: c.entryLayer ?? null, entries: (c.entries || []).length }));
  for (const r2 of rows) {
    const a = apiChapters.find(x => x.key === r2.chapterKey);
    if (!a) { apiIssues.push(`${r2.file}：/api/outline 无对应章 ${r2.chapterKey}`); continue; }
    const rawEntry = r2.chapterFields.find(c => c.key === 'entry_layer');
    if ((a.entryLayer ?? null) !== (rawEntry.loaded ?? null)) {
      apiIssues.push(`${r2.file}：/api/outline 的 entryLayer=${JSON.stringify(a.entryLayer)} 与加载层口径不一致`);
    }
    if (a.entries !== r2.loadedEntries) {
      apiIssues.push(`${r2.file}：/api/outline 条目数 ${a.entries} ≠ 加载层 ${r2.loadedEntries}`);
    }
  }
} catch (e) {
  apiIssues.push(`/api/outline 取证失败：${e.message}`);
}
const nullEntryLayer = apiChapters.filter(c => c.entryLayer === null).map(c => c.key);

dumpEvidence('schema-compat.json', {
  schemaA: SCHEMA_A, schemaB: SCHEMA_B,
  rows, statMismatch, missing, apiChapters, apiIssues, nullEntryLayer
});

/* ---------------- 断言 ---------------- */
A.ok('两套 schema 的条目数与步骤数统计一致（加载层不丢条目/步骤）',
  statMismatch.length === 0,
  statMismatch.map(r => `${r.file}: 条目 ${r.rawEntries}/${r.loadedEntries}，步骤 ${r.rawSteps}/${r.loadedSteps}`).join('; '));
A.ok('加载层对两套 schema 都正确解析：章级字段不缺失（含兼容回落）',
  missing.length === 0, missing.join(' | '));
A.ok('章级 entry_layer 在全部 15 章可解析（不得为 null）',
  nullEntryLayer.length === 0, `entryLayer 为 null 的章：${nullEntryLayer.join('、')}`);
A.ok('章级 source（教材/陈述/证明/工具链映射）在全部 15 章可解析',
  rows.every(r => r.chapterFields.find(c => c.key === 'source').loadedPresent),
  rows.filter(r => !r.chapterFields.find(c => c.key === 'source').loadedPresent).map(r => r.file).join('、'));
A.ok('章级 layers（L1–L4 层定义）在全部 15 章可取得（内容侧：layers 或 layers_legend 任一）',
  rows.every(r => r.layerDefsOk),
  rows.filter(r => !r.layerDefsOk).map(r => r.file).join('、'));
A.ok('定理级 layers.L3（taskText 的唯一来源）在全部条目可取得',
  rows.every(r => r.theoremLayersMissing.length === 0),
  rows.filter(r => r.theoremLayersMissing.length).map(r => `${r.file}:${r.theoremLayersMissing.join(',')}`).join('；'));
A.ok('运行中服务的加载结果与本地复刻口径一致（/api/outline 端到端复核）',
  apiIssues.length === 0, apiIssues.slice(0, 5).join('; '));

console.log(`[schema-compat] proof-ir ${files.length} 个文件；A 套 ${rows.filter(r => r.schema.startsWith('A')).length} 个 / B 套 ${rows.filter(r => r.schema.startsWith('B')).length} 个`);
console.log(`[schema-compat] 章级字段缺失 ${missing.length} 项；entryLayer=null 的章 ${nullEntryLayer.join('、') || '无'}`);
console.log(`[schema-compat] 证据：${path.join(EVIDENCE_DIR, 'schema-compat.json')}`);
A.finish();
