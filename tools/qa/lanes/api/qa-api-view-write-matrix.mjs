/* qa-api-view-write-matrix.mjs —— N-04 三个 view 写路由的参数矩阵
 *
 * 被测路由：/api/view/gates、/api/view/logic/judge、/api/view/learnentry
 * 对照基准：round-01 已覆盖的五条 view 写路由（progress / judge / review / answers / l2check）
 *
 * 矩阵维度：空体 / 缺必填字段 / 字段类型错 / 未知枚举 / 未知键
 * 判据：HTTP 码与错误体结构（JSON + error 字段 + 中性文案）与既有五条一致
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 运行：node qa-api-view-write-matrix.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, newLearner } from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-view-write-matrix] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);
const deriveEntryKey = id => 'e-' + key8(id);

/* ---------------- 取真实标识 ---------------- */
const outline = (await get('/api/outline', opt)).body;
const allSteps = (outline?.chapters || []).flatMap(c => (c.entries || []).flatMap(e => (e.steps || []).map(s => ({ id: s.id, chapter: c.key }))));
const stepId = allSteps[0]?.id;
const entryId = (outline?.chapters || []).flatMap(c => c.entries || [])[0]?.id;
const taskKey = deriveTaskKey(stepId);
const entryKey = deriveEntryKey(entryId);

/* 逻辑入门：一个真实单元与练习 */
const logicUnits = (await get('/api/view/logic/units', opt)).body?.units || [];
const unit = logicUnits[0];
const exercises = unit ? (await get(`/api/view/logic/units/${unit.unitId}/exercises`, opt)).body?.exercises || [] : [];
const exercise = exercises[0];

/* 单元键（gates 的合法 scopeKey）：取一个真实单元的 unitKey */
const unitScopeKey = unit?.unitKey;
console.log(`[前置] stepId=${stepId} taskKey=${taskKey} entryId=${entryId} entryKey=${entryKey} unitId=${unit?.unitId} unitKey=${unitScopeKey} exercise=${exercise?.id}`);

/* ---------------- 既有五条 view 写路由的基准行为 ---------------- */
const BASELINE_ROUTES = [
  ['/api/view/progress', { done: true }],
  ['/api/view/judge', { code: 'example' }],
  ['/api/view/review', { code: 'example' }],
  ['/api/view/answers', { layer: 'L1', slotKey: 'x', text: 'x' }],
  ['/api/view/l2check', { text: 'x' }]
];
const baseline = {};
for (const [p, extra] of BASELINE_ROUTES) {
  const missing = await post(p, { ...extra }, opt);
  const unknown = await post(p, { taskKey: 't-deadbeef', ...extra }, opt);
  baseline[p] = { missing: { status: missing.status, body: missing.body }, unknown: { status: unknown.status, body: unknown.body } };
}
/* 基准码：缺必填关联键（taskKey）→ 404；字段类型错 → 400；未知枚举 → 400 */
const BASE_MISSING = baseline['/api/view/progress'].missing.status;
const BASE_TYPE = (await post('/api/view/progress', { taskKey, done: 'false' }, opt)).status;
const BASE_ENUM = (await post('/api/view/answers', { taskKey, layer: 'L9', slotKey: 'x', text: 'x' }, opt)).status;
console.log(`[基准] 缺必填关联键=${BASE_MISSING} 字段类型错=${BASE_TYPE} 未知枚举=${BASE_ENUM}`);
console.log('[基准明细] ' + JSON.stringify(Object.fromEntries(Object.entries(baseline).map(([k, v]) => [k, { 缺键: v.missing.status, 未知键: v.unknown.status }]))));

/* ---------------- 三个被测路由的矩阵 ---------------- */
const MATRIX = [
  /* 路由, 用例名, 请求体, 类别 */
  ['/api/view/gates', '空体', {}, 'missing'],
  ['/api/view/gates', '缺 gate', { scopeKey: unitScopeKey, done: true }, 'missing'],
  ['/api/view/gates', '缺 scopeKey', { gate: 'read', done: true }, 'missing'],
  ['/api/view/gates', '缺 done', { scopeKey: unitScopeKey, gate: 'read' }, 'missing'],
  ['/api/view/gates', 'done 类型错（字符串）', { scopeKey: unitScopeKey, gate: 'read', done: 'false' }, 'type'],
  ['/api/view/gates', 'done 类型错（数字）', { scopeKey: unitScopeKey, gate: 'read', done: 1 }, 'type'],
  ['/api/view/gates', 'done 类型错（null）', { scopeKey: unitScopeKey, gate: 'read', done: null }, 'type'],
  ['/api/view/gates', 'gate 未知枚举', { scopeKey: unitScopeKey, gate: 'nope', done: true }, 'enum'],
  ['/api/view/gates', 'scopeKey 非法', { scopeKey: 'not-a-key', gate: 'read', done: true }, 'enum'],
  ['/api/view/gates', '未知键', { scopeKey: unitScopeKey, gate: 'read', done: true, extraKey: 'x' }, 'unknownKey'],

  ['/api/view/learnentry', '空体', {}, 'missing'],
  ['/api/view/learnentry', '缺 learningEntry', { foo: 1 }, 'missing'],
  ['/api/view/learnentry', 'learningEntry 未知枚举', { learningEntry: 'xxx' }, 'enum'],
  ['/api/view/learnentry', 'learningEntry 类型错（数字）', { learningEntry: 3 }, 'type'],
  ['/api/view/learnentry', 'learningEntry 类型错（null）', { learningEntry: null }, 'type'],
  ['/api/view/learnentry', '未知键', { learningEntry: 'logic', extraKey: 'x' }, 'unknownKey'],

  ['/api/view/logic/judge', '空体', {}, 'missing'],
  ['/api/view/logic/judge', '缺 unitId', { exerciseId: exercise?.id, submitted: 'x' }, 'missing'],
  ['/api/view/logic/judge', '缺 exerciseId', { unitId: unit?.unitId, submitted: 'x' }, 'missing'],
  ['/api/view/logic/judge', '缺 submitted', { unitId: unit?.unitId, exerciseId: exercise?.id }, 'missing'],
  ['/api/view/logic/judge', 'unitId 未知', { unitId: 'no-such-unit', exerciseId: exercise?.id, submitted: 'x' }, 'enum'],
  ['/api/view/logic/judge', 'exerciseId 未知', { unitId: unit?.unitId, exerciseId: 'no-such-ex', submitted: 'x' }, 'enum'],
  ['/api/view/logic/judge', 'submitted 类型错（数字）', { unitId: unit?.unitId, exerciseId: exercise?.id, submitted: 42 }, 'type'],
  ['/api/view/logic/judge', 'submitted 类型错（对象）', { unitId: unit?.unitId, exerciseId: exercise?.id, submitted: { a: 1 } }, 'type'],
  ['/api/view/logic/judge', 'unitId 类型错（数字）', { unitId: 7, exerciseId: exercise?.id, submitted: 'x' }, 'type'],
  ['/api/view/logic/judge', '未知键', { unitId: unit?.unitId, exerciseId: exercise?.id, submitted: 'x', extraKey: 'y' }, 'unknownKey']
];

const rows = [];
console.log('\n---- 参数矩阵（实际观测） ----');
for (const [p, label, body, cat] of MATRIX) {
  const r = await post(p, body, opt);
  const shape = r.isJson
    ? (r.body && typeof r.body === 'object' && 'error' in r.body ? `json{error}:${String(r.body.error).slice(0, 24)}` : `json{${Object.keys(r.body || {}).join(',')}}`)
    : `非JSON(${r.ct.split(';')[0]})`;
  rows.push({ path: p, label, cat, status: r.status, shape, ct: r.ct, isJson: r.isJson, body: r.body });
  console.log(`  ${p.padEnd(24)} ${label.padEnd(28)} -> ${String(r.status).padEnd(4)} ${shape}`);
}
dumpEvidence('qa-api-view-write-matrix.rows.json', rows);

/* ---------------- 断言 ---------------- */

/* A1：全部用例返回 4xx（不得 5xx） */
const serverErrors = rows.filter(r => r.status >= 500);
A.ok('三个 view 写路由的参数矩阵中不存在 5xx',
  serverErrors.length === 0,
  serverErrors.map(r => `${r.path}/${r.label}=${r.status}`).join(', '));

/* A2：4xx 响应的错误体统一为 JSON 且含 error 字段（2xx 响应本就没有 error 字段，不在此判据内） */
const errRows = rows.filter(r => r.status >= 400);
const notJson = errRows.filter(r => !r.isJson);
const noErrorKey = errRows.filter(r => r.isJson && !(r.body && typeof r.body === 'object' && 'error' in r.body));
A.ok('三个 view 写路由的 4xx 错误体统一为 JSON 且含 error 字段',
  notJson.length === 0 && noErrorKey.length === 0,
  [...notJson, ...noErrorKey].map(r => `${r.path}/${r.label} -> ${r.ct} ${JSON.stringify(r.body)}`).join(' || '));

/* A3：错误文案为中性（不得回显内部标识） */
const INTERNAL_WORDS = /stepId|taskKey|entryKey|unitKey|unitId|exerciseId|slotKey|scopeKey|ch\d\d-|entryRefs/i;
const leaky = errRows.filter(r => typeof r.body?.error === 'string' && INTERNAL_WORDS.test(r.body.error));
A.ok('错误文案为中性表述（不回显内部标识）',
  leaky.length === 0,
  leaky.map(r => `${r.path}/${r.label} -> ${r.body.error}`).join(' || '));

/* A4：与既有五条 view 写路由的 HTTP 码一致。
   ⚠ 口径修正（2026-10-22，round-02 收尾批）：原断言把「缺必填字段」一律按 404 比对，混用了两类语义。
   既有五条的实际约定是：
     · **关联键（标识符）**缺失/未知 → 404（`/api/view/progress` 缺 taskKey = 404）
     · **其它字段**缺失/类型错/枚举错 → 400（`/api/view/answers` 缺 layer = 400，见 handleAnswers）
   故按字段类别分别比对，而不是一刀切。 */
const IDENTIFIER_RE = /taskKey|scopeKey|unitId|exerciseId|entryId|stepId/;
const isIdentifierCase = r =>
  IDENTIFIER_RE.test(r.label) ||
  (r.label === '空体' && /gates|logic\/judge/.test(r.path));
const missingRows = rows.filter(r => r.cat === 'missing');
const mismatch = missingRows.filter(r => {
  const expected = isIdentifierCase(r) ? BASE_MISSING : BASE_TYPE;
  return r.status !== expected;
});
A.ok('缺必填字段 / 空体的 HTTP 码与既有五条 view 写路由一致（关联键缺失→404；其它字段缺失→400）',
  mismatch.length === 0,
  `基准（关联键缺失=${BASE_MISSING}；其它字段缺失/类型错=${BASE_TYPE}）；不一致：${mismatch.map(r => `${r.path}/${r.label}=${r.status}`).join(', ')}`);

/* A5：类型错 / 未知枚举的 HTTP 码与既有五条一致（标识符未知 → 404；枚举/类型错 → 400） */
const enumRows = rows.filter(r => r.cat === 'type' || r.cat === 'enum');
const enumMismatch = enumRows.filter(r => {
  /* 「标识符未知/格式非法」按标识符约定 → 404（如 /api/view/progress 的 t-deadbeef → 404）；
     「类型错 / 未知枚举」→ 400 */
  const unknownIdentifier = (/未知|非法/.test(r.label)) && IDENTIFIER_RE.test(r.label);
  const expected = unknownIdentifier ? BASE_MISSING : BASE_TYPE;
  return r.status !== expected;
});
A.ok('类型错 / 未知枚举的 HTTP 码与既有五条 view 写路由一致（标识符未知→404；类型错/未知枚举→400）',
  enumMismatch.length === 0,
  `基准（类型错/未知枚举=${BASE_TYPE}；标识符未知=${BASE_MISSING}）；不一致：${enumMismatch.map(r => `${r.path}/${r.label}=${r.status}`).join(', ')}`);

/* A6：未知键不得被当作错误（既有五条：多余键被忽略） */
const unknownKeyRows = rows.filter(r => r.cat === 'unknownKey');
const unknownKeyBad = unknownKeyRows.filter(r => r.status >= 400);
A.ok('未知键被忽略（与既有五条 view 写路由一致，不因多余键报错）',
  unknownKeyBad.length === 0,
  unknownKeyBad.map(r => `${r.path}/${r.label}=${r.status}`).join(', '));

/* A7：/api/view/gates 的 done 必须与 /api/view/progress 同口径（布尔且必填） */
const doneString = rows.find(r => r.path === '/api/view/gates' && r.label === 'done 类型错（字符串）');
const doneMissing = rows.find(r => r.path === '/api/view/gates' && r.label === '缺 done');
A.ok('/api/view/gates 的 done 必须是布尔值（与 /api/view/progress 同口径，字符串 "false" 应 400）',
  doneString?.status === 400,
  `实际 ${doneString?.status} ${JSON.stringify(doneString?.body)}（字符串 "false" 为真值，会被当作已完成）`);
A.ok('/api/view/gates 缺 done 字段应 400（不得静默清除既有完成态）',
  doneMissing?.status === 400,
  `实际 ${doneMissing?.status} ${JSON.stringify(doneMissing?.body)}`);

/* A7b：缺 done 时不得清除既有门禁完成态（行为验证） */
const gateKey = `${unitScopeKey}::read`;
await post('/api/view/gates', { scopeKey: unitScopeKey, gate: 'read', done: true }, opt);
const before = (await get('/api/view/gates', opt)).body || {};
await post('/api/view/gates', { scopeKey: unitScopeKey, gate: 'read' }, opt);
const after = (await get('/api/view/gates', opt)).body || {};
A.ok('/api/view/gates 缺 done 字段不会误清除既有门禁完成态',
  !!before[gateKey] && !!after[gateKey],
  `前置 ${JSON.stringify(before)} → 之后 ${JSON.stringify(after)}（缺 done 把门禁完成态删掉了）`);

/* A8：/api/view/logic/judge 不得下发**判定口径**；**答案**属「提交后反馈」，
   产品明确渲染（web/src/components/LogicExercise.jsx:157 渲染 COPY.exercise.answerIs + r.answer，
   且 web/src/content/purify.js 的 judgeResult 白名单含 'answer'）⇒ 判卷响应带 answer 是**设计内**的。
   真正的底线是：**未作答的取题接口不得含答案**。故此处分别断言「判定口径零下发」与「取题面零答案」。
   （原断言把 answer 判为违规，与产品设计矛盾，已按口径修正并保留判定口径的严格检查。） */
const logicJudge = await post('/api/view/logic/judge', { unitId: unit?.unitId, exerciseId: exercise?.id, submitted: 'x' }, opt);
const criteriaFields = logicJudge.body && typeof logicJudge.body === 'object'
  ? Object.keys(logicJudge.body).filter(k => ['match', 'criteria', 'candidates', 'mustInclude', 'mustExclude', 'segments', 'grader'].includes(k))
  : [];
A.ok('/api/view/logic/judge 的响应不得下发判定口径（match/criteria/candidates/mustInclude 等）',
  criteriaFields.length === 0,
  `实际下发字段：${JSON.stringify(logicJudge.body)}`);

const preAnswer = await get(`/api/view/logic/units/${unit?.unitId}/exercises`, opt);
const preAnswerLeak = (() => {
  const txt = JSON.stringify(preAnswer.body || {});
  const ans = (exercise && exercise.answer !== undefined) ? JSON.stringify(exercise.answer) : null;
  return ans && ans !== 'null' && txt.includes(ans) ? ans : null;
})();
A.ok('未作答的取题接口（/api/view/logic/units/:unitId/exercises）不得下发答案',
  !preAnswerLeak,
  preAnswerLeak ? `答案 ${preAnswerLeak} 出现在取题响应中` : '');
dumpEvidence('qa-api-view-write-matrix.logic-judge.json', { request: { unitId: unit?.unitId, exerciseId: exercise?.id, submitted: 'x' }, response: logicJudge });

/* A9：/api/view/logic/judge 不得使用内部标识（unitId / exerciseId）承载关联 */
const logicRespFields = logicJudge.body && typeof logicJudge.body === 'object' ? Object.keys(logicJudge.body) : [];
const internalFieldNames = logicRespFields.filter(k => ['unitId', 'exerciseId', 'entryId', 'stepId'].includes(k));
A.ok('/api/view/logic/judge 的响应不得出现内部标识字段名（unitId/exerciseId/…）',
  internalFieldNames.length === 0,
  `实际字段：${logicRespFields.join(',')}`);

/* A10：/api/view/logic/judge 的 submitted 类型错应被拒（不得隐式强转后落库） */
const subNum = rows.find(r => r.path === '/api/view/logic/judge' && r.label === 'submitted 类型错（数字）');
A.ok('/api/view/logic/judge 的 submitted 类型错应 400（不得隐式强转后记为一次作答）',
  subNum?.status === 400,
  `实际 ${subNum?.status} ${JSON.stringify(subNum?.body)}`);

/* 清理：清掉本脚本写入的门禁完成态 */
await post('/api/view/gates', { scopeKey: unitScopeKey, gate: 'read', done: false }, opt);

dumpEvidence('qa-api-view-write-matrix.summary.json', {
  generatedAt: new Date().toISOString(),
  base: BASE,
  baseline,
  matrix: rows.map(r => ({ path: r.path, label: r.label, status: r.status, shape: r.shape, body: r.body })),
  logicJudgeResponse: logicJudge.body
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-view-write-matrix.summary.json')).replace(/\\/g, '/')}`);

A.finish();
