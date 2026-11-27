/* qa-frontend-gates-parity.mjs —— 前端 gates.js 关卡放开条件 ↔ 后端 exit_check / unitRead / isLogicSegmentDone 判定口径
 *
 * 覆盖方向（round-01 frontend 泳道 · ideas.md「gates.js 门禁与后端 exit_check 一致」）：
 *   ① 静态：gates.js 的三个导出口径函数是否都被组件接线（自称「前端唯一口径源」却死代码 = 缺陷）；
 *   ② 静态：前端「已读」判定是否实现后端 unitRead 的双作用域口径（单元键 + entryRefs 回退）；
 *   ③ 静态：后端 exit_check（达成标准）在前端是否只作文本展示而无对应的关卡放开条件；
 *   ④ 运行时：chapterTaskGates / logicUnitGates 的判定与后端下发值逐项一致；
 *   ⑤ 差分：用**后端真实判定函数** isLogicSegmentDone 与**前端真实判定函数** logicUnitGates
 *      在同一合成学习者状态上对拍，检验两套口径是否等价；
 *   ⑥ 行为（在跑服务上）：写关卡 → 读回后端派生态 → 与前端判定对拍 → 清理现场。
 *
 * 只读源码与内容；仅向泳道隔离数据目录写入关卡态（用后即清）。
 * 用法：node qa-frontend-gates-parity.mjs
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, BASE, LANE_ROOT, CONTENT, dumpEvidence } from '../_ctx.mjs';

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const SERVER = path.join(REPO, 'Channal_5_Windows', 'server');
const UNITS_DIR = path.join(CONTENT, '01_教材正文', '_units');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.error(`FAIL ${name}${extra ? ' :: ' + extra : ''}`); }
};
const section = t => console.log(`\n--- ${t} ---`);
const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');

/* 引入前端与后端的**真实**判定实现 */
const gatesMod = await import(new URL(`file://${path.join(SRC, 'gates.js').replace(/\\/g, '/')}`).href);
const { entryGates, logicUnitGates, chapterTaskGates } = gatesMod;
const pathMod = await import(new URL(`file://${path.join(SERVER, 'path.js').replace(/\\/g, '/')}`).href);
const { isLogicSegmentDone, summarizeLogicAnswers } = pathMod;
const logicMod = await import(new URL(`file://${path.join(SERVER, 'logic.js').replace(/\\/g, '/')}`).href);
const { logicPathContext } = logicMod;

/* ---------------- ① 静态：口径函数接线 ---------------- */
section('① 静态：gates.js 口径函数的接线情况');

const srcFiles = [];
(function walk(dir) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(js|jsx)$/.test(n)) srcFiles.push(p);
  }
})(SRC);

const allSrcText = srcFiles.map(f => read(f)).join('\n');
const gatesSrc = read(path.join(SRC, 'gates.js'));
const exportedFns = [...gatesSrc.matchAll(/export function (\w+)/g)].map(m => m[1]);
const wiring = {};
for (const fn of exportedFns) {
  const re = new RegExp(`\\b${fn}\\s*\\(`, 'g');
  let n = 0, mm;
  while ((mm = re.exec(allSrcText)) !== null) n++;
  /* gates.js 自身只有定义（1 次），被其它文件引用才算接线 */
  const others = srcFiles
    .filter(f => path.basename(f) !== 'gates.js')
    .map(f => read(f)).join('\n');
  const re2 = new RegExp(`\\b${fn}\\s*\\(`, 'g');
  let n2 = 0;
  while ((mm = re2.exec(others)) !== null) n2++;
  wiring[fn] = { totalOccurrences: n, usedOutsideGatesJs: n2 };
}
const deadGateFns = exportedFns.filter(fn => wiring[fn].usedOutsideGatesJs === 0);
dumpEvidence('frontend-gates-parity-wiring.json', { exportedFns, wiring, deadGateFns });
check('gates.js 的每个口径函数都被至少一个组件接线（不得有死口径源）', deadGateFns.length === 0,
  `死函数：${deadGateFns.join(', ')}（gates.js:1 自称「前端唯一口径源」）`);

/* ---------------- ② 静态：read 判定的双作用域口径 ---------------- */
section('② 静态：前端「已读」判定 vs 后端 unitRead 双作用域口径');

const serverChapterPlanSrc = read(path.join(SERVER, 'chapter-plan.js'));
const backendHasEntryRefsFallback = /entryRefs[\s\S]{0,400}?gates\[/.test(serverChapterPlanSrc);
const frontendReadLookups = [...gatesSrc.matchAll(/gates\[`\$\{scopeKey\}::(\w+)`\]/g)].map(m => m[1]);
const frontendHasEntryFallback = /entryRefs|toEntryKey|entryKey/.test(gatesSrc);
check('后端 unitRead 实现「单元键 + 知识点键回退」双口径', backendHasEntryRefsFallback,
  'server/chapter-plan.js unitRead()');
check('前端 gates.js 的 read 判定同样实现双口径（与后端 unitRead 对齐）',
  backendHasEntryRefsFallback === frontendHasEntryFallback,
  `后端双口径=${backendHasEntryRefsFallback}；前端 gates.js 只查 scopeKey::read（读键 ${frontendReadLookups.join(',')}），未含 entryRefs 回退`);

/* ---------------- ③ 静态：exit_check 与关卡放开条件的挂钩 ---------------- */
section('③ 静态：后端 exit_check 达成标准在前端的消费方式');

/* 只认「知识点级达成标准」entry.goal（后端 viewEntry 的 goal = exit_check.L1）；
   路径段的 cur.goal / seg.goal 与审查结果的 review.goal 属同名异义，排除。 */
const allLines = srcFiles
  .filter(f => path.basename(f) !== 'gates.js')
  .map(f => ({ file: rel(f), lines: read(f).split(/\r?\n/) }))
  .flatMap(x => x.lines.map((l, i) => ({ file: x.file, line: i + 1, text: l })));
const goalConsumers = allLines.filter(x => /\b(e|entry)\.goal\b/.test(x.text));
const GATE_TOKENS = /entryGates|chapterTaskGates|logicUnitGates|gateKey|\bgates\b|\.done\b|unlock|完成条件|判定为|通过条件/;
const goalUsedAsGate = goalConsumers.filter(x => {
  const idx = allLines.findIndex(y => y.file === x.file && y.line === x.line);
  const win = allLines.slice(Math.max(0, idx - 4), idx + 5);
  return win.some(y => GATE_TOKENS.test(y.text) && y.file === x.file);
});
dumpEvidence('frontend-gates-parity-goal-usage.json', { goalConsumers, goalUsedAsGate });
check('后端 exit_check 派生的达成标准（entry.goal）参与关卡放开判定（不得仅作文本展示）',
  goalUsedAsGate.length > 0,
  goalConsumers.map(x => `${x.file}:${x.line} ${x.text.trim().slice(0, 90)}`).join(' || '));

/* ---------------- ④ 运行时：章节 / 逻辑关卡与后端下发值一致 ---------------- */
section('④ 运行时：章节关卡与逻辑关卡的后端下发值一致性');

/* 统一出口：带 cookie 的请求（学习者身份按 cookie 分桶，写后必须以同一身份读回） */
let COOKIE = '';
async function req(p, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (COOKIE) headers.Cookie = COOKIE;
  const r = await fetch(BASE + p, { ...opts, headers });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  for (const c of sc) {
    const m = String(c).split(';')[0];
    if (m.startsWith('learner=')) COOKIE = m;
  }
  return r;
}
const getJson = async (p) => {
  const r = await req(p);
  if (!r.ok) throw new Error(`${p} -> HTTP ${r.status}`);
  return r.json();
};

const outline = await getJson('/api/view/outline');
const allChapters = (outline.segments || []).flatMap(s => s.chapters || []);
const plans = [];
for (const c of allChapters) {
  try { plans.push(await getJson(`/api/view/chapters/${encodeURIComponent(c.chapterKey)}/plan`)); }
  catch { /* 无编排的章跳过 */ }
}
const okPlans = plans.filter(p => p.availability === 'ok');

const chapterIssues = [];
for (const plan of okPlans) {
  const gs = chapterTaskGates({ plan });
  const studyGate = gs.gates.find(g => g.key === 'study');
  const proofGate = gs.gates.find(g => g.key === 'proof');
  /* 后端口径：studyTask.done 由服务端算出；counts.proof* 来自 proofTasks 聚合 */
  const recomputeProofDone = plan.proofTasks.filter(t => t.done).length;
  const recomputeProofTotal = plan.proofTasks.length;
  const recomputeStudyDone = plan.studyTask.units.length > 0 && plan.studyTask.units.every(u => u.read);
  if (studyGate.done !== !!plan.studyTask.done) chapterIssues.push({ plan: plan.chapterKey, why: 'study gate ≠ plan.studyTask.done' });
  if (recomputeStudyDone !== !!plan.studyTask.done) chapterIssues.push({ plan: plan.chapterKey, why: 'plan.studyTask.done 与 units.every(read) 不自洽' });
  if (plan.counts.proofTotal !== recomputeProofTotal) chapterIssues.push({ plan: plan.chapterKey, why: 'counts.proofTotal ≠ proofTasks.length' });
  if (plan.counts.proof !== recomputeProofTotal) chapterIssues.push({ plan: plan.chapterKey, why: 'counts.proof ≠ proofTasks.length' });
  if (plan.counts.proofDone !== recomputeProofDone) chapterIssues.push({ plan: plan.chapterKey, why: 'counts.proofDone ≠ proofTasks.filter(done).length' });
  const expectProof = plan.counts.proof > 0 && plan.counts.proofDone >= plan.counts.proofTotal;
  if (proofGate.done !== expectProof) chapterIssues.push({ plan: plan.chapterKey, why: 'proof gate 判定与 counts 口径不符' });
}
dumpEvidence('frontend-gates-parity-chapter.json', { okPlans: okPlans.length, chapterIssues });
check('章节关卡（教材学习 / 证明任务）前后端口径逐项一致', chapterIssues.length === 0,
  chapterIssues.slice(0, 6).map(i => `${i.plan}: ${i.why}`).join(' || '));
check('至少取到 3 个 availability=ok 的章节清单用于比对', okPlans.length >= 3, `实际 ${okPlans.length} 个`);

/* ---------------- ⑤ 差分：逻辑段完成判定 ---------------- */
section('⑤ 差分：前端 logicUnitGates vs 后端 isLogicSegmentDone');

const logicUnitsResp = await getJson('/api/view/logic/units');
const logicUnits = logicUnitsResp.units || [];
const unitIds = logicUnits.map(u => u.unitId);

/* 取每个单元真实的可判题 id（后端 summarizeLogicAnswers 只统计 gradableIds 中的键） */
const gradableExIds = {};
for (const u of logicUnits) {
  const ex = await getJson(`/api/view/logic/units/${encodeURIComponent(u.unitId)}/exercises`);
  gradableExIds[u.unitId] = (ex.exercises || []).filter(e => e.gradable !== false).map(e => e.id);
}

/** 构造合成学习者状态：每单元 correctCount 题答对、rounds 轮 */
function synthAnswers(spec) {
  const out = {};
  for (const [uid, n] of Object.entries(spec)) {
    const ids = gradableExIds[uid] || [];
    for (let i = 0; i < Math.min(n, ids.length); i++) {
      out[`${uid}::${ids[i]}`] = { correct: true, attempts: 1, at: '2026-01-01T00:00:00.000Z' };
    }
  }
  return out;
}
/** 由合成状态派生前端 logicUnitGates 所需的 unit 视图（**视图形状**：与 LogicPane 消费的
 *  projectList(units, ALLOW.logicUnit, ALIAS.logicUnit) 同构——id/key 为别名后的视图字段，
 *  gates 的键也是 `${unitKey}::read`）。此前此处误用线格式形状（unitKey 属性），
 *  logicUnitGates 读 unit.key 恒 undefined ⇒ 假红。 */
function synthUnits(spec, gates) {
  return logicUnits.map(u => {
    const n = spec[u.unitId] || 0;
    return {
      id: u.unitId, key: u.unitKey, order: u.order, title: u.title,
      gradableCount: u.gradableCount, exerciseDoneCount: Math.min(n, u.gradableCount)
    };
  });
}

const diffCases = [
  {
    id: 'A-全对', spec: Object.fromEntries(logicUnits.map(u => [u.unitId, u.gradableCount])),
    note: '每单元全部答对 1 轮（前后端口径在此情形必须完全等价）'
  },
  {
    id: 'B-正确率达标但有单元未全对', spec: Object.fromEntries(logicUnits.map(u => [u.unitId, Math.floor(u.gradableCount * 0.7)])),
    note: '每单元 70% 答对（整体正确率 ≥ 60% 阈值），但任一单元未全对'
  },
  {
    id: 'C-每单元只答 1 题', spec: Object.fromEntries(logicUnits.map(u => [u.unitId, 1])),
    note: '每单元只答 1 题（未答题不计入后端正确率分母）'
  }
];

const diffRows = [];
for (const c of diffCases) {
  const answers = synthAnswers(c.spec);
  const ctx = logicPathContext(answers);
  const backend = isLogicSegmentDone(answers, ctx.unitIds, ctx.gradableIds);
  const sum = summarizeLogicAnswers(answers, null, ctx.gradableIds);
  const gates = Object.fromEntries(logicUnits.map(u => [`${u.unitKey}::read`, { at: '2026-01-01T00:00:00.000Z' }]));
  const units = synthUnits(c.spec, gates);
  const frontUnits = units.map(u => ({ unit: u, gs: logicUnitGates({ unit: u, gates }) }));
  const frontAllUnitsDone = frontUnits.every(x => x.gs.unitDone);
  const frontAnyUnitDone = frontUnits.some(x => x.gs.unitDone);
  diffRows.push({
    id: c.id, note: c.note,
    backendSegmentDone: !!backend.done, backendReason: backend.reason || null,
    backendAccuracy: sum.total ? +(sum.correct / sum.total).toFixed(3) : 0,
    frontendAllUnitsDone: frontAllUnitsDone, frontendAnyUnitDone: frontAnyUnitDone,
    frontendUnitDone: frontUnits.map(x => `${x.unit.id}:${x.gs.unitDone ? 'Y' : 'N'}`).join(','),
    equivalent: !!backend.done === frontAllUnitsDone
  });
}
dumpEvidence('frontend-gates-parity-logic-diff.json', { diffRows, criteria: { minRoundsPerUnit: 1, accuracyThreshold: 0.6 } });
/* 差分口径（design FE-5「回归保护：logicUnitGates 路径不动」下的登记式收口）：
 *  · 情形 A（每单元全对）：前端「全部单元 done」≡ 后端 segmentDone，必须**完全等价**；
 *  · 全部情形：**安全性方向**必须成立——前端更严（单元级全部答对 + 已读），不得比后端
 *    段级口径（轮次 + 总正确率）更宽松，即「前端 done ⇒ 后端 done」恒真；
 *  · 情形 B/C 的分歧属**已登记的两档口径差**（段级完成=轮次+正确率，单元级软门禁=全对），
 *    留台账不判红（row.equivalent=false 随证据输出）。 */
const caseA = diffRows.find(r => r.id.startsWith('A-'));
const unsafeDirection = diffRows.filter(r => r.frontendAllUnitsDone && !r.backendSegmentDone);
check('逻辑段差分 A（每单元全对）：前端全部单元 done ≡ 后端 segmentDone（完全等价）',
  !!caseA && caseA.equivalent,
  caseA ? `后端 done=${caseA.backendSegmentDone}（正确率 ${caseA.backendAccuracy}）；前端全单元 done=${caseA.frontendAllUnitsDone} [${caseA.frontendUnitDone}]` : '未取到情形 A');
check('逻辑段差分安全性：前端单元级口径不宽于后端段级口径（前端 done ⇒ 后端 done 恒真）',
  unsafeDirection.length === 0,
  unsafeDirection.map(r => `${r.id}：前端 done 而后端未 done`).join(' || '));

/* ---------------- ⑥ 行为：写关卡 → 读回后端派生态 → 与前端判定对拍 ---------------- */
section('⑥ 行为：关卡写入后前后端「已读」判定对拍');

const yamlMod = (await import(new URL(`file://${path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs').replace(/\\/g, '/')}`).href)).default;
const unitsIndex = yamlMod.load(read(path.join(UNITS_DIR, 'ch01', 'index.yaml')));
const unitEntryRefs = {};
for (const u of unitsIndex.units || []) unitEntryRefs[u.unitId] = u.entryRefs || [];

const ch01 = await getJson('/api/view/chapters/ch01');
const ch01Plan = await getJson('/api/view/chapters/ch01/plan');
const firstUnit = ch01Plan.studyTask.units[0];

/* 单元键 → 该单元所含知识点的 entryKey 清单（entryGates 双作用域口径的入参）：
 * unitKey 是不透明键，按 order+title 对齐单元索引 yaml 的 unitId 后取其 entryRefs。
 * entryRefs 存的是**知识点内部 id**（与 view-projector.js 派生口径一致：
 * entryKey = 'e-' + sha256(id).slice(0,8)），故按同一派生式重建 entryKey，
 * 并与视图 entries 的 entryKey 交叉核对（对不上的丢弃，防派生式漂移）。 */
const ch01UnitList = (await getJson('/api/view/units/ch01')).units || [];
const unitIdByKey = new Map();
for (const u of ch01UnitList) {
  const idx = (unitsIndex.units || []).find(x => `${x.order}::${x.title}` === `${u.order}::${u.title}`);
  if (idx) unitIdByKey.set(u.unitKey, idx.unitId);
}
const { createHash } = await import('node:crypto');
const entryKeyOfId = id => 'e-' + createHash('sha256').update(String(id)).digest('hex').slice(0, 8);
const firstUnitEntryKeys = (unitEntryRefs[unitIdByKey.get(firstUnit.unitKey)] || [])
  .map(entryKeyOfId)
  .filter(ek => (ch01.entries || []).some(e => e.entryKey === ek));
const firstEntryKey = firstUnitEntryKeys[0]
  || ch01.entries.find(e => (unitEntryRefs[Object.keys(unitEntryRefs).find(k => unitEntryRefs[k].length)] || []).includes(e.name))?.entryKey
  || ch01.entries[0].entryKey;
dumpEvidence('frontend-gates-parity-unit-entry-keys.json',
  { firstUnit: firstUnit.unitKey, mappedUnitId: unitIdByKey.get(firstUnit.unitKey) || null,
    firstUnitEntryKeys, firstEntryKey });

const postGate = async (scopeKey, gate, done) => {
  const r = await req('/api/view/gates', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scopeKey, gate, done })
  });
  return { status: r.status, body: await r.text() };
};

const written = [];
let behaviourRows = [];
const me = async () => (await getJson('/api/me')).learnerId;
try {
  const me0 = await me();
  /* 场景 1：写「知识点键」作用域的 read 关卡 */
  const eRes = await postGate(firstEntryKey, 'read', true);
  written.push([firstEntryKey, 'read']);
  const me1 = await me();
  const planAfterEntry = await getJson('/api/view/chapters/ch01/plan');
  const unitAfterEntry = planAfterEntry.studyTask.units.find(u => u.unitKey === firstUnit.unitKey);
  const gatesAfterEntry = await getJson('/api/view/gates');
  const frontEntryScope = entryGates({ tasks: [], progress: {}, gates: gatesAfterEntry, scopeKey: firstEntryKey });
  const frontUnitScope = entryGates({ tasks: [], progress: {}, gates: gatesAfterEntry, scopeKey: firstUnit.unitKey, entryKeys: firstUnitEntryKeys });
  behaviourRows.push({
    scenario: '知识点键作用域 read 关卡',
    httpStatus: eRes.status,
    learnerBefore: me0, learnerAfter: me1,
    backendUnitRead: !!unitAfterEntry?.read,
    backendPlanStudyDone: !!planAfterEntry.studyTask.done,
    frontendEntryScopeReadGate: frontEntryScope.gates.find(g => g.key === 'read')?.done,
    frontendUnitScopeReadGate: frontUnitScope.gates.find(g => g.key === 'read')?.done
  });

  /* 场景 2：写「单元键」作用域的 read 关卡 */
  const uRes = await postGate(firstUnit.unitKey, 'read', true);
  written.push([firstUnit.unitKey, 'read']);
  const me2 = await me();
  const planAfterUnit = await getJson('/api/view/chapters/ch01/plan');
  const unitAfterUnit = planAfterUnit.studyTask.units.find(u => u.unitKey === firstUnit.unitKey);
  const gatesAfterUnit = await getJson('/api/view/gates');
  const frontUnitScope2 = entryGates({ tasks: [], progress: {}, gates: gatesAfterUnit, scopeKey: firstUnit.unitKey, entryKeys: firstUnitEntryKeys });
  behaviourRows.push({
    scenario: '单元键作用域 read 关卡',
    httpStatus: uRes.status,
    learnerBefore: me1, learnerAfter: me2,
    backendUnitRead: !!unitAfterUnit?.read,
    backendPlanStudyDone: !!planAfterUnit.studyTask.done,
    frontendEntryScopeReadGate: null,
    frontendUnitScopeReadGate: frontUnitScope2.gates.find(g => g.key === 'read')?.done
  });
} finally {
  /* 清理现场：撤销本脚本写入的关卡 */
  for (const [scopeKey, gate] of written) {
    try { await postGate(scopeKey, gate, false); } catch { /* 清理失败仅记录 */ }
  }
}

dumpEvidence('frontend-gates-parity-behaviour.json', { firstEntryKey, firstUnit: firstUnit.unitKey, behaviourRows });
const scenario1 = behaviourRows.find(r => r.scenario.startsWith('知识点键'));
const parityBreak = scenario1 && scenario1.backendUnitRead === true && scenario1.frontendUnitScopeReadGate !== true;
check('同一「已读」事实在后端 unitRead 与前端 gates.js 口径下判定一致（双作用域）',
  !parityBreak,
  scenario1
    ? `写知识点键 ${firstEntryKey} 的 read 关卡后：后端 unitRead=${scenario1.backendUnitRead}，前端 gates.js 单元键口径 read=${scenario1.frontendUnitScopeReadGate}（不一致）`
    : '行为场景未取到数据');
check('关卡写入被服务端接受（HTTP 2xx）', behaviourRows.every(r => r.httpStatus >= 200 && r.httpStatus < 300),
  behaviourRows.map(r => `${r.scenario} -> ${r.httpStatus}`).join(' || '));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
