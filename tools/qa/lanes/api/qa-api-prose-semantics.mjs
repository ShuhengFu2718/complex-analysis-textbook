/* qa-api-prose-semantics.mjs —— N-02 净化不得损语义 + N-10 脱敏的幂等与确定性
 *
 * 覆盖点：
 *   ① N-02：同一空位按「脱敏后的题面」仍能正确作答
 *      —— 题面非空可读、内容词元不丢、与答案共享的线索词不丢、答案口径（l2check）不变、
 *         空位可写入、level.passed 语义不变（工程侧与视图侧一致，且与本地按原始题库口径的计算一致）；
 *   ② N-02：脱敏不得把学习者可见的陈述整段抹除；
 *   ③ N-10：脱敏函数幂等（learnerProse / learnerText / learnerSkeleton / learnerReference /
 *      stripLibNames 二次应用不改结果）；同一下发响应重复请求逐字一致。
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 运行：node qa-api-prose-semantics.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { projector, engine, get, post, newLearner, normPath } from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-prose-semantics] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const { learnerProse, learnerText, learnerSkeleton, learnerReference, stripLibNames } = projector;
const { checkFills, checkL2 } = engine;
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);

/* ---------------- 内容根只读加载 ---------------- */
const yamlMod = (await import(`file://${path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs').replace(/\\/g, '/')}`)).default;
const topYaml = dir => {
  const d = path.join(CONTENT, ...dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.yaml')).sort().map(f => path.join(d, f));
};
const proofChapters = [];
for (const f of topYaml(['03_步骤元数据', 'proof-ir'])) {
  let y = null;
  try { y = yamlMod.load(fs.readFileSync(f, 'utf8')); } catch { continue; }
  if (!y) continue;
  proofChapters.push({
    key: y.chapter_key || y.chapterKey,
    entries: (y.theorems || []).map(t => ({
      id: t.id, name: t.name || null, statement: t.statement || '', source: t.source || '',
      layers: t.layers || null, exitCheck: t.exit_check || t.exitCheck || null,
      steps: (t.steps || []).map(s => ({ id: s.id }))
    }))
  });
}
const stepMeta = new Map();
for (const c of proofChapters) for (const e of c.entries) for (const s of e.steps) stepMeta.set(s.id, { ...s, entryId: e.id, chapterKey: c.key });

/* 题库：走服务端同一份加载器（答案/candidates 只在服务端内存持有） */
const quizMod = await import(`file://${path.join(LANE_ROOT, 'server', 'quiz.js').replace(/\\/g, '/')}`);
quizMod.initQuiz({ dir: path.join(CONTENT, '03_步骤元数据', 'quiz-bank'), allStepIds: () => new Set(stepMeta.keys()) });

/* ================================================================
 * N-10 辅助：脱敏函数幂等性
 * ================================================================ */
const IDEMPOTENT_SPANS = [
  /[（(]\s*关卡\s*ch\d{2}-[a-z0-9-]+\s*[)）]/g,
  /ComplexToolkit\.\w+/g, /Mathlib\.\w+/g,
  /\bComplexToolkit\b/g, /\bMathlib\b/g,
  /\bch\d{2}-[a-z0-9][a-z0-9-]*\b/g,
  /\bquiz-bank\b/gi, /\bproof-ir\b/gi, /\.lean\b/gi
];
const maskKnown = s => IDEMPOTENT_SPANS.reduce((acc, re) => acc.replace(re, ' '), String(s ?? ''));
const tokenize = s => {
  const out = new Set();
  for (const m of String(s ?? '').matchAll(/\d+(?:\.\d+)?/g)) out.add(m[0]);
  for (const m of String(s ?? '').matchAll(/[一-鿿]{2,}/g)) out.add(m[0]);
  for (const m of String(s ?? '').matchAll(/`[^`]+`/g)) out.add(m[0]);
  for (const m of String(s ?? '').matchAll(/[A-Za-z_][A-Za-z0-9_']*/g)) out.add(m[0]);
  return out;
};
/** 掩掉「已知替换跨度」后的词元集合（用于判断是否有词元被净化吃掉） */
const tokensExcludingKnown = s => tokenize(maskKnown(s));

/* 收集全部原文散文值（题面 / 提示 / 解析 / 陈述） */
const proseSamples = [];
for (const f of topYaml(['03_步骤元数据', 'quiz-bank'])) {
  let doc = null;
  try { doc = yamlMod.load(fs.readFileSync(f, 'utf8')); } catch { continue; }
  for (const st of (doc?.steps || [])) {
    if (st?.title) proseSamples.push({ kind: 'title', v: String(st.title) });
    for (const h of (st?.holes || [])) if (h?.prompt) proseSamples.push({ kind: 'holes.prompt', v: String(h.prompt) });
    for (const b of (st?.blanks || [])) if (b?.prompt) proseSamples.push({ kind: 'blanks.prompt', v: String(b.prompt) });
    for (const w of (st?.reference?.walkthrough || [])) proseSamples.push({ kind: 'walkthrough', v: String(w) });
  }
}
for (const c of proofChapters) for (const e of c.entries) {
  if (e.name) proseSamples.push({ kind: 'entry.name', v: String(e.name) });
  if (e.statement) proseSamples.push({ kind: 'entry.statement', v: String(e.statement) });
}

/* 幂等性 */
const idem = {
  learnerProse: proseSamples.filter(s => learnerProse(learnerProse(s.v)) !== learnerProse(s.v)),
  learnerText: proseSamples.filter(s => learnerText(learnerText(s.v)) !== learnerText(s.v)),
  learnerSkeleton: proseSamples.filter(s => learnerSkeleton(learnerSkeleton(s.v)) !== learnerSkeleton(s.v)),
  stripLibNames: proseSamples.filter(s => stripLibNames(stripLibNames(s.v)) !== stripLibNames(s.v)),
  learnerReference: proseSamples.filter(s => {
    const a = learnerReference({ walkthrough: [s.v] });
    const b = learnerReference(a);
    return JSON.stringify(b) !== JSON.stringify(a);
  })
};
console.log(`[幂等性] 样本 ${proseSamples.length} 条；非幂等计数 ${Object.entries(idem).map(([k, v]) => `${k}=${v.length}`).join(' ')}`);
A.ok('脱敏函数幂等（learnerProse / learnerText / learnerSkeleton / learnerReference / stripLibNames 二次应用不改结果）',
  Object.values(idem).every(v => v.length === 0),
  Object.entries(idem).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.length} 条，例如 ${JSON.stringify(v[0].v).slice(0, 90)}`).join(' || '));

/* ================================================================
 * N-02：题面脱敏后的可答性
 * ================================================================ */
const allQuiz = [];
for (const sid of stepMeta.keys()) {
  const q = quizMod.getQuiz(sid);
  if (q) allQuiz.push({ sid, q });
}
console.log(`[题库] 服务端题库条目 ${allQuiz.length} 条`);

const blankIssues = [];
const holeIssues = [];
const clueIssues = [];
const emptyServed = [];
let blanksChecked = 0, holesChecked = 0, cluesChecked = 0;

for (const { sid, q } of allQuiz) {
  const tk = deriveTaskKey(sid);
  const served = (await get(`/api/view/quiz/${tk}`, opt)).body || {};
  for (const h of (q.holes || [])) {
    if (!h.prompt) continue;
    holesChecked++;
    const s = served.holes?.find(x => x.key === h.key)?.prompt;
    if (s === undefined || s === null || String(s).trim() === '') { emptyServed.push({ sid, kind: 'holes.prompt', key: h.key, raw: h.prompt }); continue; }
    const lost = [...tokensExcludingKnown(h.prompt)].filter(t => !tokenize(s).has(t));
    if (lost.length) holeIssues.push({ sid, key: h.key, lost, raw: h.prompt, served: s });
    /* 线索保全：题面与参考答案共享的词元必须仍在脱敏题面中 */
    const ans = h.match === 'candidates' ? (h.candidates || []).join(' ') : (h.answer || '');
    if (ans && h.match !== 'candidates') {
      const shared = [...tokenize(h.prompt)].filter(t => tokenize(ans).has(t) && t.length > 1);
      const lostClues = shared.filter(t => !tokenize(s).has(t));
      if (lostClues.length) clueIssues.push({ sid, key: h.key, lostClues, raw: h.prompt, served: s });
      cluesChecked++;
    }
  }
  for (const b of (q.blanks || [])) {
    if (!b.prompt) continue;
    blanksChecked++;
    const s = served.blanks?.find(x => x.layer === b.layer && x.slotKey === b.slotKey)?.prompt;
    if (s === undefined || s === null || String(s).trim() === '') { emptyServed.push({ sid, kind: 'blanks.prompt', key: `${b.layer}/${b.slotKey}`, raw: b.prompt }); continue; }
    const lost = [...tokensExcludingKnown(b.prompt)].filter(t => !tokenize(s).has(t));
    if (lost.length) blankIssues.push({ sid, key: `${b.layer}/${b.slotKey}`, lost, raw: b.prompt, served: s });
    const shared = [...tokenize(b.prompt)].filter(t => tokenize(b.answer || '').has(t) && t.length > 1);
    const lostClues = shared.filter(t => !tokenize(s).has(t));
    if (lostClues.length) clueIssues.push({ sid, key: `${b.layer}/${b.slotKey}`, lostClues, raw: b.prompt, served: s });
    cluesChecked++;
  }
}
console.log(`[题面] 挖空提示 ${holesChecked} 条 / 填空题面 ${blanksChecked} 条；题面被清空 ${emptyServed.length}；题面词元丢失 ${holeIssues.length + blankIssues.length}；线索丢失 ${clueIssues.length}`);

A.ok('脱敏后的题面非空可读（原文非空而下发为空即不可答）',
  emptyServed.length === 0,
  `清空 ${emptyServed.length} 条：${emptyServed.slice(0, 3).map(e => `${e.sid} ${e.kind}/${e.key}`).join(' ; ')}`);
A.ok('脱敏未吃掉题面的内容词元（数字/中文词/代码片段/英文标识全部保留）',
  holeIssues.length + blankIssues.length === 0,
  [...holeIssues, ...blankIssues].slice(0, 3).map(i => `${i.sid} ${i.key} 丢失 ${JSON.stringify(i.lost)}`).join(' || '));
A.ok('脱敏未吃掉题面与答案共享的线索词（按脱敏题面仍能推出同一答案）',
  clueIssues.length === 0,
  clueIssues.slice(0, 3).map(i => `${i.sid} ${i.key} 线索丢失 ${JSON.stringify(i.lostClues)}`).join(' || '));

/* ================================================================
 * N-02：答案口径未变（l2check 纯规则判定 + 空位可写入）
 * ================================================================ */
const l2Mismatch = [];
const l2NotPass = [];
let l2Checked = 0;
for (const { sid, q } of allQuiz) {
  if (!q.l2check) continue;
  const l2blank = (q.blanks || []).find(b => b.layer === 'L2');
  const text = l2blank?.answer || (q.blanks || [])[0]?.answer || '';
  if (!text) continue;
  const local = checkL2(q.l2check, text);
  const server = (await post('/api/l2check', { stepId: sid, text }, opt)).body || {};
  l2Checked++;
  if (local.passed !== server.passed) l2Mismatch.push({ sid, local: local.passed, server: server.passed, type: q.l2check.type });
  if (!local.passed) l2NotPass.push({ sid, type: q.l2check.type, missing: local.missing, excluded: local.excluded, failedSegment: local.failedSegment, text: text.slice(0, 80) });
}
console.log(`[L2 口径] 校验 ${l2Checked} 条；服务端与本地口径不一致 ${l2Mismatch.length}；本地口径本身不通过 ${l2NotPass.length}`);
A.ok('脱敏不改变 L2 判定口径（服务端判定 == 本地按原始题库口径计算的结果）',
  l2Mismatch.length === 0,
  l2Mismatch.slice(0, 3).map(x => `${x.sid} 本地=${x.local} 服务端=${x.server}`).join(' || '));

/* 词汇冲突：学习者按「脱敏后的题面」措辞作答，判定口径不得因此多出必含关键词。
   —— 脱敏把 Mathlib 换成「标准数学库」，而 l2check 的 mustInclude 仍要求字面量 "Mathlib"：
   学习者照题面写就被判错。 */
const vocabConflicts = [];
for (const { sid, q } of allQuiz) {
  if (!q.l2check || q.l2check.type !== 'keywords') continue;
  const answer = (q.blanks || []).find(b => b.layer === 'L2')?.answer || (q.blanks || [])[0]?.answer || '';
  if (!answer) continue;
  const sanText = stripLibNames(answer);
  if (sanText === answer) continue;   /* 措辞未变，不构成冲突 */
  const rawR = (await post('/api/l2check', { stepId: sid, text: answer }, opt)).body || {};
  const sanR = (await post('/api/l2check', { stepId: sid, text: sanText }, opt)).body || {};
  const rawMiss = new Set(rawR.missing || []);
  const extra = (sanR.missing || []).filter(m => !rawMiss.has(m));
  if (extra.length) vocabConflicts.push({ sid, extra, rawMissing: rawR.missing, sanMissing: sanR.missing, sanitizedAnswer: sanText });
}
console.log(`[词汇冲突] 脱敏措辞导致判定口径新增必含关键词 ${vocabConflicts.length} 条`);
A.ok('脱敏后的题面词汇与 L2 判定口径的必含关键词一致（照脱敏题面作答不会被判错）',
  vocabConflicts.length === 0,
  vocabConflicts.slice(0, 3).map(v => `${v.sid} 新增 missing ${JSON.stringify(v.extra)}（脱敏措辞「${v.sanitizedAnswer.slice(0, 40)}」）`).join(' || '));

/* 空位可写入：以题库真值答案写入，服务端应接受 */
let answerWrite = { ok: 0, bad: [] };
for (const { sid, q } of allQuiz) {
  for (const b of (q.blanks || [])) {
    const r = await post('/api/answers', { stepId: sid, layer: b.layer, slotKey: b.slotKey, text: b.answer }, opt);
    if (r.status === 201) answerWrite.ok++;
    else answerWrite.bad.push({ sid, key: `${b.layer}/${b.slotKey}`, status: r.status, body: r.body });
  }
}
A.ok('脱敏后同一空位仍可按题库真值写入（答案口径与空位语义未变）',
  answerWrite.bad.length === 0,
  `成功 ${answerWrite.ok}，失败 ${answerWrite.bad.length}：${answerWrite.bad.slice(0, 3).map(x => `${x.sid} ${x.key}=${x.status}`).join(' ; ')}`);

/* ================================================================
 * N-02：level.passed 语义不变（工程侧 vs 视图侧 vs 本地按原始题库计算）
 * ================================================================ */
const levelTargets = allQuiz.filter(x => x.q.holes?.length && x.q.holes.some(h => (h.match === 'candidates' ? h.candidates?.length : !!h.answer))).slice(0, 2);
const levelResults = [];
for (const { sid, q } of levelTargets) {
  const h = q.holes.find(x => (x.match === 'candidates' ? x.candidates?.length : !!x.answer));
  const fill = h.match === 'candidates' ? h.candidates[0] : h.answer;
  const localVerdict = checkFills(q, { [h.key]: fill });
  const eng = await post('/api/judge', { stepId: sid, fills: { [h.key]: fill } }, opt);
  const view = await post('/api/view/judge', { taskKey: deriveTaskKey(sid), fills: { [h.key]: fill } }, opt);
  const wrong = await post('/api/judge', { stepId: sid, fills: { [h.key]: '__qa_wrong_fill__' } }, opt);
  levelResults.push({
    sid, fill, localPassed: localVerdict.passed,
    eng: { status: eng.status, passed: eng.body?.level?.passed, reason: eng.body?.level?.reason, ms: eng.ms },
    view: { status: view.status, passed: view.body?.level?.passed, reason: view.body?.level?.reason, ms: view.ms },
    wrong: { status: wrong.status, passed: wrong.body?.level?.passed, reason: wrong.body?.level?.reason }
  });
}
console.log('[level 语义]', JSON.stringify(levelResults, null, 1));
A.ok('脱敏后同一空位按题面作答的 level.passed 语义不变（正确填法 → passed=true）',
  levelResults.length > 0 && levelResults.every(r => r.eng.passed === true && r.view.passed === true),
  levelResults.map(r => `${r.sid} 本地=${r.localPassed} 工程侧=${r.eng.passed} 视图侧=${r.view.passed}`).join(' || '));
A.ok('level.passed 与本地按原始题库口径的计算一致（工程侧/视图侧/本地三者同值）',
  levelResults.length > 0 && levelResults.every(r => r.eng.passed === r.localPassed && r.view.passed === r.localPassed),
  levelResults.map(r => `${r.sid} 本地=${r.localPassed} 工程侧=${r.eng.passed} 视图侧=${r.view.passed}`).join(' || '));
A.ok('错误填法的 level.passed 为 false（脱敏未放宽判定）',
  levelResults.length > 0 && levelResults.every(r => r.wrong.passed === false),
  levelResults.map(r => `${r.sid} 错误填法 passed=${r.wrong.passed}`).join(' || '));

/* ================================================================
 * N-02：脱敏不得把学习者可见的陈述整段抹除
 * ================================================================ */
const erased = [];
for (const ch of proofChapters) {
  const res = await get(`/api/view/chapters/${ch.key}`, opt);
  for (const e of (res.body?.entries || [])) {
    /* entryKey → 原始条目 */
    const rawE = ch.entries.find(x => 'e-' + key8(x.id) === e.entryKey);
    if (!rawE) continue;
    if (rawE.statement && String(e.statement || '') === '') erased.push({ chapter: ch.key, entry: rawE.id, statement: rawE.statement });
  }
}
console.log(`[整段抹除] 条目陈述原文非空而下发为空 ${erased.length} 条`);
A.ok('脱敏不得把学习者可见的条目陈述整段抹除',
  erased.length === 0,
  `被抹除 ${erased.length} 条：${erased.slice(0, 3).map(e => `${e.chapter}/${e.entry} 「${String(e.statement).slice(0, 60)}」`).join(' ; ')}`);

/* ================================================================
 * N-10：同一下发响应重复请求逐字一致
 * ================================================================ */
const detRoutes = ['/api/view/outline', '/api/view/progress', '/api/view/bookmarks', '/api/view/answers',
  '/api/view/notes', '/api/view/gates', '/api/view/learnentry', '/api/view/path',
  '/api/view/logic/units', '/api/view/logic/progress', '/api/view/visualizations'];
for (const ch of proofChapters.slice(0, 3)) detRoutes.push(`/api/view/chapters/${ch.key}`);
const detIssues = [];
for (const route of detRoutes) {
  const bodies = [];
  for (let i = 0; i < 3; i++) bodies.push(await get(route, opt));
  const texts = bodies.map(b => b.txt);
  if (new Set(texts).size !== 1) detIssues.push({ route, texts: texts.map(t => t.slice(0, 120)) });
}
A.ok('同一下发响应重复请求逐字一致（脱敏结果不因时间/顺序变化）',
  detIssues.length === 0,
  detIssues.map(d => `${d.route} 三次响应不一致`).join(' || '));

/* 证据落盘 */
dumpEvidence('qa-api-prose-semantics.json', {
  generatedAt: new Date().toISOString(),
  base: BASE,
  idempotency: Object.fromEntries(Object.entries(idem).map(([k, v]) => [k, v.map(x => ({ kind: x.kind, v: x.v }))])),
  emptyServed, holeIssues, blankIssues, clueIssues,
  l2: { checked: l2Checked, mismatch: l2Mismatch, localNotPass: l2NotPass, vocabConflicts },
  answerWrite: { ok: answerWrite.ok, bad: answerWrite.bad },
  levelResults,
  erased,
  determinismIssues: detIssues
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-prose-semantics.json')).replace(/\\/g, '/')}`);

A.finish();
