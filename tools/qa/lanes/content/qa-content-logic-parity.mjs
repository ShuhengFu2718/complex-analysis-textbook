/* qa-content-logic-parity.mjs —— logic 题库 ↔ server/logic.js / server/logic-engine.js 口径一致
 *
 * 目标（ideas.md「内容」段第 5 条）：
 *   「logic-bank 与 logic.js/logic-engine.js 口径一致 | 自评题不进入准确率分母」
 *
 * 被测代码 = 泳道工位内的 server 副本（即 :5213 上实际运行的实例）：
 *   server/logic.js        —— 逻辑内容与题库加载器（gradableExerciseIds 等）
 *   server/logic-engine.js —— 六题型纯规则判定引擎（judgeExercise）
 *   server/path.js         —— 逻辑段完成判据（summarizeLogicAnswers / isLogicSegmentDone）
 *
 * 规范来源：《逻辑练习登记规范》§2（六题型与判定口径）、§3（自评题排除出正确率计算）。
 */
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter, BASE } from '../_ctx.mjs';
import { LB_DIR, UNITS_DIR, listYaml, readYamlFile, REGISTRY, SERVER_DIR } from './qa-content-lib.mjs';
import fs from 'node:fs';

const A = makeAsserter();

/* ---------------- 载入被测服务端模块（与运行实例同源） ---------------- */
const { judgeExercise } = await import(new URL('file://' + path.join(SERVER_DIR, 'logic-engine.js').split(path.sep).join('/')));
const logic = await import(new URL('file://' + path.join(SERVER_DIR, 'logic.js').split(path.sep).join('/')));
const pathMod = await import(new URL('file://' + path.join(SERVER_DIR, 'path.js').split(path.sep).join('/')));

/* ---------------- 题库与单元索引 ---------------- */
const bankFiles = listYaml(LB_DIR);
const bankExercises = [];
for (const f of bankFiles) {
  const d = readYamlFile(path.join(LB_DIR, f));
  for (const e of d.exercises || []) bankExercises.push({ file: f, unitId: d.unitId, ex: e });
}
const logicIndexFile = path.join(UNITS_DIR, 'logic', 'index.yaml');
const logicIndex = fs.existsSync(logicIndexFile) ? readYamlFile(logicIndexFile) : null;
const indexUnitIds = (logicIndex?.units || []).map(u => u.unitId);
const bankUnitIds = [...new Set(bankExercises.map(b => b.unitId))];

/* 1) 单元 ↔ 题库文件一一对应 */
const unitSetMismatch = [];
for (const id of indexUnitIds) if (!bankUnitIds.includes(id)) unitSetMismatch.push(`单元索引有 ${id} 但无题库文件`);
for (const id of bankUnitIds) if (!indexUnitIds.includes(id)) unitSetMismatch.push(`题库有 ${id} 但单元索引无`);

/* 2) 题量与题型登记下限 */
const minEx = REGISTRY.logicBank?.minExercisesPerUnit ?? 0;
const needTypes = REGISTRY.logicBank?.requiredTypes || [];
const perUnit = [];
for (const unitId of indexUnitIds) {
  const exs = bankExercises.filter(b => b.unitId === unitId).map(b => b.ex);
  const types = new Set(exs.map(e => e.type));
  perUnit.push({ unitId, count: exs.length, types: [...types] });
}
const belowMin = perUnit.filter(u => u.count < minEx).map(u => `${u.unitId}: ${u.count} < ${minEx}`);
const missingTypes = perUnit.filter(u => needTypes.some(t => !u.types.includes(t)))
  .map(u => `${u.unitId}: 缺 ${needTypes.filter(t => !u.types.includes(t)).join('、')}`);

/* 3) 引擎口径覆盖：题库中出现的 match 必须在引擎判定分支内有实现 */
const ENGINE_MATCH = ['set-equal', 'seq-equal', 'grid-equal', 'normalized-equal', 'in-closed-set'];
const engineSrc = fs.readFileSync(path.join(SERVER_DIR, 'logic-engine.js'), 'utf8');
const engineMissing = [...new Set(bankExercises.map(b => b.ex.match).filter(Boolean))]
  .filter(m => !ENGINE_MATCH.includes(m));
const engineNotImplemented = ENGINE_MATCH.filter(m => !engineSrc.includes(`case '${m}'`));

/* 4) 正向对拍：以题库答案为作答，引擎必须判「正确」 */
const selfJudgeFails = [];
for (const b of bankExercises) {
  const r = judgeExercise(b.ex, b.ex.answer);
  if (r.gradable !== true || r.correct !== true) {
    selfJudgeFails.push(`${b.file} ${b.ex.id}（match=${b.ex.match}）：gradable=${r.gradable} correct=${r.correct}`);
  }
}
/* 5) 反向对拍：构造必然错误的作答，引擎必须判「错误」（排除「恒真」实现） */
function wrongAnswer(ex) {
  const a = ex.answer;
  switch (ex.match) {
    case 'set-equal':
      if (Array.isArray(a)) return a.map((_, i) => `__no_such_option_${i}__`);
      if (typeof a === 'boolean') return !a;            // 判断题：取反即为错误作答
      if (typeof a === 'string') return `${a}__`;
      return '__definitely_wrong__';
    case 'seq-equal': return [...a].reverse().map(x => `${x}__`);
    case 'grid-equal': return a.map((row, i) => row.map((v, j) => (i === 0 && j === 0 ? !v : v)));
    case 'normalized-equal': return '__definitely_wrong__';
    case 'in-closed-set': return '__definitely_wrong__';
    default: return '__definitely_wrong__';
  }
}
const negativeJudgeFails = [];
for (const b of bankExercises) {
  const r = judgeExercise(b.ex, wrongAnswer(b.ex));
  if (r.gradable !== true || r.correct !== false) {
    negativeJudgeFails.push(`${b.file} ${b.ex.id}（match=${b.ex.match}，answer=${JSON.stringify(b.ex.answer)}）：gradable=${r.gradable} correct=${r.correct}`);
  }
}

/* 5b) 布尔答案的判断题：答「对/错」必须随作答内容而变（引擎不得把布尔答案当成空集恒判正确） */
const booleanAnswerEx = bankExercises.filter(b => typeof b.ex.answer === 'boolean');
const booleanAnswerFails = [];
for (const b of booleanAnswerEx) {
  const wrong = judgeExercise(b.ex, !b.ex.answer);
  const right = judgeExercise(b.ex, b.ex.answer);
  if (wrong.correct !== false || right.correct !== true) {
    booleanAnswerFails.push(`${b.ex.id}（answer=${b.ex.answer}）：答反判 correct=${wrong.correct}（期望 false），答对判 correct=${right.correct}（期望 true）`);
  }
}

/* 6) 自评题（gradable=false）排除出准确率分母 */
const gradableIds = logic.gradableExerciseIds();
const allIds = logic.allExerciseIds();
const selfEvalEx = bankExercises.filter(b => b.ex.gradable === false);
const selfEvalLeak = selfEvalEx.filter(b => gradableIds.has(`${b.unitId}::${b.ex.id}`)).map(b => b.ex.id);
/* allExerciseIds 返回「裸练习 id」，gradableExerciseIds 返回「unitId::练习id」——两者键空间不同；
   可判题集的完备性须按复合键比对。 */
const allComposite = new Set(bankExercises.map(b => `${b.unitId}::${b.ex.id}`));
const gradableMissing = [...allComposite].filter(id => !gradableIds.has(id));
const allIdNamespaceMismatch = [...allIds].filter(id => !allComposite.has(id) && !gradableIds.has(id));
/* 6a) 合成一条自评题作答，验证分母与准确率不受影响 */
const SYNTH = '__synthetic_self_eval__';
const baseAnswers = {};
for (const b of bankExercises.slice(0, 5)) baseAnswers[`${b.unitId}::${b.ex.id}`] = { correct: true, attempts: 1 };
const ctx = logic.logicPathContext(baseAnswers);
const sumBefore = pathMod.summarizeLogicAnswers(baseAnswers, null, ctx.gradableIds);
const answersWithSelf = { ...baseAnswers, [`logic-u01::${SYNTH}`]: { correct: false, attempts: 1 } };
const sumAfter = pathMod.summarizeLogicAnswers(answersWithSelf, null, ctx.gradableIds);
const selfExcluded = sumBefore.total === sumAfter.total && sumBefore.correct === sumAfter.correct;
const segBefore = pathMod.isLogicSegmentDone(baseAnswers, ctx.unitIds, ctx.gradableIds);
const segAfter = pathMod.isLogicSegmentDone(answersWithSelf, ctx.unitIds, ctx.gradableIds);
const segSame = segBefore.done === segAfter.done && JSON.stringify(segBefore.progress) === JSON.stringify(segAfter.progress);

/* 7) API 对拍：正确答案 → 对；错误答案 → 错；未知题 → 404 */
const apiJudge = [];
{
  const sample = bankExercises.filter(b => b.ex.gradable !== false).slice(0, 12);
  for (const b of sample) {
    const r = await fetch(`${BASE}/api/view/logic/judge`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ unitId: b.unitId, exerciseId: b.ex.id, submitted: b.ex.answer })
    });
    const j = await r.json();
    if (r.status !== 200 || j.correct !== true || j.gradable !== true) {
      apiJudge.push(`${b.ex.id}: 正确答案判定异常 status=${r.status} correct=${j.correct}`);
    }
    const r2 = await fetch(`${BASE}/api/view/logic/judge`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ unitId: b.unitId, exerciseId: b.ex.id, submitted: wrongAnswer(b.ex) })
    });
    const j2 = await r2.json();
    if (r2.status !== 200 || j2.correct !== false) {
      apiJudge.push(`${b.ex.id}: 错误答案判定异常 status=${r2.status} correct=${j2.correct}`);
    }
  }
  const r3 = await fetch(`${BASE}/api/view/logic/judge`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ unitId: 'logic-u01', exerciseId: '__no_such_exercise__', submitted: 'x' })
  });
  if (r3.status !== 404) apiJudge.push(`未知练习：期望 404，实得 ${r3.status}`);
}

/* 8) 练习列表接口不下发答案与口径 */
const leakApi = [];
{
  for (const unitId of indexUnitIds) {
    const r = await fetch(`${BASE}/api/view/logic/units/${unitId}/exercises`);
    const body = await r.text();
    const j = JSON.parse(body);
    for (const e of (j.exercises || [])) {
      for (const k of ['answer', 'match', 'knowledgePoint', 'commonError']) {
        if (Object.prototype.hasOwnProperty.call(e, k)) leakApi.push(`${unitId}/${e.id} 含字段 ${k}`);
      }
    }
  }
}

dumpEvidence('logic-parity.json', {
  bankFiles, indexUnitIds, bankUnitIds, unitSetMismatch, perUnit, belowMin, missingTypes,
  engineMissing, engineNotImplemented,
  selfJudgeFails, negativeJudgeFails, booleanAnswerFails,
  selfEvalCount: selfEvalEx.length, selfEvalLeak, gradableMissing, allIdNamespaceMismatch,
  sumBefore, sumAfter, selfExcluded, segBefore, segAfter, segSame,
  apiJudge, leakApi
});

/* ---------------- 断言 ---------------- */
A.ok('逻辑单元索引与 logic-bank 文件一一对应', unitSetMismatch.length === 0, unitSetMismatch.join('; '));
A.ok('每个逻辑单元题量不低于登记下限', belowMin.length === 0, belowMin.join('; '));
A.ok('每个逻辑单元覆盖登记要求的题型', missingTypes.length === 0, missingTypes.join('; '));
A.ok('题库使用的判定口径均在引擎中实现', engineMissing.length === 0, engineMissing.join('; '));
A.ok('引擎声明的五种判定口径均有实现分支', engineNotImplemented.length === 0, engineNotImplemented.join('; '));
A.ok('以题库答案为作答，引擎逐题判「正确」', selfJudgeFails.length === 0, selfJudgeFails.slice(0, 6).join('; '));
A.ok('以构造错误答案为作答，引擎逐题判「错误」', negativeJudgeFails.length === 0, negativeJudgeFails.slice(0, 6).join('; '));
A.ok('布尔答案的判断题按作答内容判定（答反必须判错）', booleanAnswerFails.length === 0,
  `布尔答案题 ${booleanAnswerEx.length} 道，异常 ${booleanAnswerFails.length} 道：${booleanAnswerFails.slice(0, 4).join(' | ')}`);
A.ok('自评题（gradable=false）不进入可判题集', selfEvalLeak.length === 0, selfEvalLeak.join('; '));
A.ok('可判题集覆盖全部逻辑题（无遗漏）', gradableMissing.length === 0, gradableMissing.slice(0, 6).join('; '));
A.ok('自评题作答不计入准确率分母（分子分母均不变）', selfExcluded,
  `注入前 total=${sumBefore.total} correct=${sumBefore.correct}；注入后 total=${sumAfter.total} correct=${sumAfter.correct}`);
A.ok('自评题作答不影响逻辑入门段完成判据', segSame,
  `注入前 ${JSON.stringify(segBefore)}；注入后 ${JSON.stringify(segAfter)}`);
A.ok('API 判定与引擎口径一致（正/负/未知三态）', apiJudge.length === 0, apiJudge.slice(0, 6).join('; '));
A.ok('逻辑练习列表接口不下发 answer/match/knowledgePoint/commonError', leakApi.length === 0, leakApi.slice(0, 6).join('; '));

console.log(`[logic-parity] 逻辑题 ${bankExercises.length} 道（${bankUnitIds.join(', ')}）；自评题 ${selfEvalEx.length} 道`);
console.log(`[logic-parity] 单元题量 ${perUnit.map(u => `${u.unitId}(${u.count})`).join(' ')}`);
console.log(`[logic-parity] 证据：${path.join(EVIDENCE_DIR, 'logic-parity.json')}`);
A.finish();
