/* qa-api-validation-matrix.mjs —— L2 API 契约：参数校验矩阵与错误码一致性
 *
 * 覆盖点：
 *   ① 对每个 POST 路由系统性地发：空体 / 缺字段 / 字段类型错 / 超长字符串 / 未知枚举 /
 *      未知 stepId / 未知 slotKey，记录「实际 HTTP 码 + 错误体结构」；
 *   ② 断言同类错误在各路由间的 HTTP 码一致（错误码语义一致性）；
 *   ③ 断言错误响应体统一为 JSON 且含 error 字段（不得回退为 HTML）。
 *
 * 运行：node qa-api-validation-matrix.mjs
 *   基址：C5_BASE_URL 环境变量，默认 http://localhost:5211
 * 退出码：0 = 全通过；1 = 有失败
 *
 * 注意：本脚本只发校验类请求，不触发真实 Lean 编译。
 */
import crypto from 'node:crypto';
import { BASE } from '../_ctx.mjs';
console.log(`[qa-api-validation-matrix] 端点：${BASE}`);

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${extra ? ' | ' + extra : ''}`); }
};

const LEARNER = crypto.randomUUID();
const H = { 'Content-Type': 'application/json', Cookie: `learner=${LEARNER}` };
/** 发请求并返回 { status, ct, body, isJson, ms } */
const call = async (path, body, init = {}) => {
  const opts = { method: 'POST', headers: { ...H, ...(init.headers || {}) }, ...init };
  if (body !== undefined) opts.body = typeof body === 'string' ? body : JSON.stringify(body);
  const t0 = Date.now();
  const r = await fetch(`${BASE}${path}`, opts);
  const ms = Date.now() - t0;
  const ct = r.headers.get('content-type') || '';
  const txt = await r.text();
  let parsed = null, isJson = false;
  try { parsed = JSON.parse(txt); isJson = true; } catch { /* 非 JSON */ }
  return { status: r.status, ct, txt, body: parsed, isJson, ms };
};
const get = async path => {
  const r = await fetch(`${BASE}${path}`, { headers: H });
  const txt = await r.text();
  try { return { status: r.status, body: JSON.parse(txt) }; } catch { return { status: r.status, body: null, txt }; }
};

/* 取一个真实 stepId 与一个真实 entryId */
const outline = await get('/api/outline');
const stepId = outline.body?.chapters?.[0]?.entries?.[0]?.steps?.[0]?.id;
const entryId = outline.body?.chapters?.[0]?.entries?.[0]?.id;
const LONG = 'x'.repeat(5000);
const SUPER_LONG = 'x'.repeat(3 * 1024 * 1024);

/* 找一个「声明了填空槽位」的步骤与一个「有 L2 判定口径」的步骤
   —— 超长文本用例必须打在真实槽位 / 真实口径上，否则会被「未知 slotKey」「无 l2check」提前短路，
   测到的 400/200 与长度上限无关（口径被污染）。 */
let validSlot = null, l2Step = null;
{
  const allSteps = (outline.body?.chapters || []).flatMap(c => (c.entries || []).flatMap(e => (e.steps || []).map(s => s.id)));
  for (const sid of allSteps.slice(0, 60)) {
    const q = await (await fetch(`${BASE}/api/quiz/${sid}`, { headers: H })).json();
    if (!validSlot && q?.blanks?.length) validSlot = { stepId: sid, layer: q.blanks[0].layer, slotKey: q.blanks[0].slotKey };
    if (!l2Step && q?.hasL2check) l2Step = { stepId: sid };
    if (validSlot && l2Step) break;
  }
}
console.log(`[前置] validSlot=${JSON.stringify(validSlot)} l2Step=${JSON.stringify(l2Step)}`);

/* ---------------- 矩阵采样：记录每个用例的实际码与错误体形态 ---------------- */

const MATRIX = [
  /* 路由, 用例名, 请求体 */
  ['/api/progress', '空体', {}],
  ['/api/progress', '缺 stepId', { done: true }],
  ['/api/progress', '未知 stepId', { stepId: 'no-such-step', done: true }],
  ['/api/progress', 'stepId 类型错（数字）', { stepId: 123, done: true }],
  ['/api/progress', 'done 类型错（字符串）', { stepId, done: 'false' }],
  ['/api/progress', 'done 缺失', { stepId }],

  ['/api/notes', '空体', {}],
  ['/api/notes', '缺 text', { stepId }],
  ['/api/notes', 'text 空白', { stepId, text: '   ' }],
  ['/api/notes', 'text 类型错（数字）', { stepId, text: 12345 }],
  ['/api/notes', 'text 超长（5000 字）', { stepId, text: LONG }],
  ['/api/notes', 'stepId 未知', { stepId: 'no-such-step', text: 'x' }],

  ['/api/bookmarks', '空体', {}],
  ['/api/bookmarks', '缺 entryId', {}],
  ['/api/bookmarks', '未知 entryId', { entryId: 'no-such-entry' }],
  ['/api/bookmarks', 'entryId 类型错（数字）', { entryId: 42 }],

  ['/api/discussions', '空体', {}],
  ['/api/discussions', '缺 text', { chapterKey: 'ch03' }],
  ['/api/discussions', 'text 类型错（数字）', { chapterKey: 'ch03', text: 1 }],
  ['/api/discussions', 'chapterKey 类型错（数字）', { chapterKey: 3, text: 'x' }],

  ['/api/answers', '空体', {}],
  ['/api/answers', '未知 stepId', { stepId: 'no-such-step', layer: 'L1', slotKey: 'x', text: 'x' }],
  ['/api/answers', '未知枚举 layer', { stepId, layer: 'L9', slotKey: 'x', text: 'x' }],
  ['/api/answers', '未知 slotKey', { stepId, layer: 'L1', slotKey: 'no-such-slot', text: 'x' }],
  ['/api/answers', 'text 超长（5000 字）', { stepId, layer: 'L1', slotKey: 'x', text: LONG }],

  ['/api/learnmode', '空体', {}],
  ['/api/learnmode', '未知枚举 learnMode', { learnMode: 'L9' }],
  ['/api/learnmode', 'learnMode 类型错（数字）', { learnMode: 3 }],

  ['/api/l2check', '空体', {}],
  ['/api/l2check', '未知 stepId', { stepId: 'no-such-step', text: 'x' }],
  ['/api/l2check', 'text 空白', { stepId, text: '  ' }],
  ['/api/l2check', 'text 超长（5000 字）', { stepId, text: LONG }],

  ['/api/judge', '空体', {}],
  ['/api/judge', '未知 stepId', { stepId: 'no-such-step', code: 'example' }],
  ['/api/judge', 'code 空白', { stepId, code: '   ' }],
  ['/api/judge', 'code 类型错（数字）', { stepId, code: 123 }],

  ['/api/review', '空体', {}],
  ['/api/review', 'code 空白', { stepId, code: '   ' }],
  ['/api/review', 'code 类型错（数字）', { stepId, code: 123 }],

  ['/api/view/learnentry', '空体', {}],
  ['/api/view/learnentry', '未知枚举 learningEntry', { learningEntry: 'xxx' }],
  ['/api/view/gates', '空体', {}],
  ['/api/view/gates', '未知枚举 gate', { scopeKey: 'u-12345678', gate: 'nope', done: true }],
  ['/api/view/gates', 'scopeKey 非法', { scopeKey: 'not-a-key', gate: 'read', done: true }],
  ['/api/view/bookmarks', '空体', {}],
  ['/api/view/bookmarks', '未知 entryKey', { entryKey: 'e-deadbeef' }],
  ['/api/view/notes', '空体', {}],
  ['/api/view/notes', '未知 taskKey', { taskKey: 't-deadbeef', text: 'x' }]
];

console.log('\n---- 参数校验矩阵（实际观测） ----');
const rows = [];
for (const [path, label, body] of MATRIX) {
  const r = await call(path, body);
  const shape = r.isJson ? (r.body && typeof r.body === 'object' && 'error' in r.body ? 'json{error}' : 'json{其它}') : `非JSON(${r.ct.split(';')[0]})`;
  rows.push({ path, label, status: r.status, shape, ct: r.ct, isJson: r.isJson });
  console.log(`  ${path.padEnd(24)} ${label.padEnd(24)} -> ${String(r.status).padEnd(4)} ${shape}`);
}

/* ---------------- 断言 1：全部校验失败用例返回 4xx（不得 5xx） ---------------- */
const serverErrors = rows.filter(r => r.status >= 500);
check('参数校验矩阵中不存在 5xx（校验失败不应冒泡为服务端错误）',
  serverErrors.length === 0,
  serverErrors.map(r => `${r.path}/${r.label}=${r.status}`).join(', '));

/* ---------------- 断言 2：错误响应体统一为 JSON 且含 error 字段 ---------------- */
const notJson = rows.filter(r => !r.isJson);
check('错误响应体统一为 JSON（不得回退为 HTML）',
  notJson.length === 0,
  notJson.map(r => `${r.path}/${r.label} -> ${r.ct}`).join(', '));

/* ---------------- 断言 3：同类错误在各路由间码一致 ---------------- */

/* 3.1 未知 stepId：/api/progress、/api/answers、/api/l2check、/api/judge 应统一为 400 */
const unknownStepRoutes = ['/api/progress', '/api/answers', '/api/l2check', '/api/judge'];
const unknownStepCodes = [];
for (const p of unknownStepRoutes) {
  const body = p === '/api/progress' ? { stepId: 'no-such-step', done: true }
    : p === '/api/answers' ? { stepId: 'no-such-step', layer: 'L1', slotKey: 'x', text: 'x' }
      : p === '/api/l2check' ? { stepId: 'no-such-step', text: 'x' }
        : { stepId: 'no-such-step', code: 'example' };
  const r = await call(p, body);
  unknownStepCodes.push({ p, status: r.status, ms: r.ms });
}
check('未知 stepId 在各路由统一返回 400',
  unknownStepCodes.every(x => x.status === 400),
  unknownStepCodes.map(x => `${x.p}=${x.status}`).join(', '));
/* 未知 stepId 必须在编译前短路：判卷路由不得为一个不存在的步骤真的跑一次 Lean */
const judgeUnknown = unknownStepCodes.find(x => x.p === '/api/judge');
check('未知 stepId 的 /api/judge 在编译前短路（400 且 <3s，未触发 Lean 编译）',
  judgeUnknown?.status === 400 && judgeUnknown?.ms < 3000,
  `实际 ${judgeUnknown?.status}，耗时 ${judgeUnknown?.ms}ms`);

/* 3.1b 未知 stepId：/api/notes 也应校验步骤存在性（否则产生无主笔记，视图层 taskKey 为 null） */
const notesUnknownStep = await call('/api/notes', { stepId: 'no-such-step', text: 'x' });
check('/api/notes 的 stepId 必须是真实步骤（未知 stepId 应 400）',
  notesUnknownStep.status === 400,
  `实际 ${notesUnknownStep.status} ${JSON.stringify(notesUnknownStep.body)}（notes 未校验 stepId，可挂到不存在的步骤上）`);

/* 3.2 未知枚举：learnMode / learningEntry / layer / gate 应统一为 400 */
const enumCodes = [
  ['/api/learnmode', { learnMode: 'L9' }],
  ['/api/view/learnentry', { learningEntry: 'xxx' }],
  ['/api/answers', { stepId, layer: 'L9', slotKey: 'x', text: 'x' }],
  ['/api/view/gates', { scopeKey: 'u-12345678', gate: 'nope', done: true }]
];
const enumResults = [];
for (const [p, b] of enumCodes) enumResults.push({ p, status: (await call(p, b)).status });
check('未知枚举值在各路由统一返回 400',
  enumResults.every(x => x.status === 400),
  enumResults.map(x => `${x.p}=${x.status}`).join(', '));

/* 3.3 空白/缺失必填文本：/api/notes、/api/discussions、/api/answers、/api/l2check 应统一为 400 */
const blankTextCodes = [];
for (const p of ['/api/notes', '/api/discussions']) blankTextCodes.push({ p, status: (await call(p, { stepId, chapterKey: 'ch03' })).status });
check('缺失必填文本（notes/discussions）统一返回 400',
  blankTextCodes.every(x => x.status === 400),
  blankTextCodes.map(x => `${x.p}=${x.status}`).join(', '));

/* 3.3b done 字段：必须是布尔值且必须存在（工程侧 /api/progress 与视图侧 /api/view/progress 共用同一处理函数） */
const doneStr = await call('/api/progress', { stepId, done: 'false' });
check('/api/progress 的 done 必须是布尔值（字符串 "false" 应 400）',
  doneStr.status === 400,
  `实际 ${doneStr.status} ${JSON.stringify(doneStr.body)}（字符串 "false" 为真值，会被当作完成）`);
const doneMissing = await call('/api/progress', { stepId });
check('/api/progress 缺 done 字段应 400（不得静默清除既有完成态）',
  doneMissing.status === 400,
  `实际 ${doneMissing.status} ${JSON.stringify(doneMissing.body)}`);

/* 3.3c 文本字段类型错：不得隐式类型转换（数字被 String() 强转后落库） */
const notesNumText = await call('/api/notes', { stepId, text: 12345 });
check('/api/notes 的 text 必须是字符串（数字应 400，不得隐式强转落库）',
  notesNumText.status === 400,
  `实际 ${notesNumText.status} ${JSON.stringify(notesNumText.body)}`);
const discNumText = await call('/api/discussions', { chapterKey: 'ch03', text: 12345 });
check('/api/discussions 的 text 必须是字符串（数字应 400，不得隐式强转落库）',
  discNumText.status === 400,
  `实际 ${discNumText.status} ${JSON.stringify(discNumText.body)}`);
const discNumChapter = await call('/api/discussions', { chapterKey: 3, text: '类型错章节' });
check('/api/discussions 的 chapterKey 必须是字符串（数字应 400）',
  discNumChapter.status === 400,
  `实际 ${discNumChapter.status} ${JSON.stringify(discNumChapter.body)}`);

/* 3.4 超长文本：notes 与 answers/l2check 的上限应一致（当前 answers/l2check 上限 2000，notes 无上限）
   —— 用例打在真实槽位 / 真实 L2 口径上，避免被「未知 slotKey」「无 l2check」提前短路而掩盖长度口径 */
const notesLong = await call('/api/notes', { stepId, text: LONG });
const answersLong = validSlot
  ? await call('/api/answers', { stepId: validSlot.stepId, layer: validSlot.layer, slotKey: validSlot.slotKey, text: LONG })
  : { status: null, body: null };
const l2Long = l2Step ? await call('/api/l2check', { stepId: l2Step.stepId, text: LONG }) : { status: null, body: null };
check('超长文本上限在各路由一致（notes 应与 answers/l2check 同为 2000 字上限）',
  notesLong.status === answersLong.status,
  `notes=${notesLong.status} answers=${answersLong.status} l2check=${l2Long.status}（notes 未限长，直接落库）`);
check('notes 文本超过 2000 字上限应被拒绝（与 answers/l2check 同口径）',
  notesLong.status === 400,
  `实际 ${notesLong.status}（notes 路由无长度校验，超长文本直接落库）`);

/* ---------------- 断言 4：非法 JSON 体与超大请求体应为 JSON 错误 ---------------- */
const badJson = await call('/api/progress', '{not json');
check('非法 JSON 请求体 → 4xx 且错误体为 JSON',
  badJson.status >= 400 && badJson.status < 500 && badJson.isJson,
  `实际 ${badJson.status}，Content-Type ${badJson.ct}`);
check('非法 JSON 错误体不泄露服务端堆栈/绝对路径',
  !badJson.txt.includes('at ') && !/node_modules|server\\|server\//i.test(badJson.txt),
  badJson.txt.slice(0, 120).replace(/\s+/g, ' '));

const tooBig = await call('/api/notes', { stepId, text: SUPER_LONG });
check('超大请求体（>2MB）→ 4xx 且错误体为 JSON',
  tooBig.status >= 400 && tooBig.status < 500 && tooBig.isJson,
  `实际 ${tooBig.status}，Content-Type ${tooBig.ct}`);

/* ---------------- 断言 5：未注册 /api 路由返回 JSON 404 ---------------- */
const notFound = await call('/api/does-not-exist-at-all', {});
check('未注册 /api 路由 → 404 且错误体为 JSON',
  notFound.status === 404 && notFound.isJson,
  `实际 ${notFound.status}，Content-Type ${notFound.ct}`);

/* 清理本次运行产生的笔记，避免污染其它轮次 */
const notes = await get('/api/notes');
for (const n of notes.body || []) {
  await fetch(`${BASE}/api/notes/${n.id}`, { method: 'DELETE', headers: H });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
