/* qa-api-view-writes.mjs —— L2 API 契约：/api/view/* 全部写路由的 taskKey ↔ stepId 双向映射
 *
 * 覆盖点：
 *   ① 五个视图化写路由（progress / judge / review / answers / l2check）的任务键双向映射；
 *   ② 非法 taskKey、缺失 taskKey、跨章 taskKey 的处理与 HTTP 码；
 *   ③ 字段类型不符 / 缺字段的处理；
 *   ④ judge / review 路由的参数校验是否在 Lean 编译前短路（不触发真实编译）。
 *
 * 运行：node qa-api-view-writes.mjs
 *   基址：C5_BASE_URL 环境变量，默认 http://localhost:5211
 * 退出码：0 = 全通过；1 = 有失败
 *
 * 说明：每次运行使用随机学习者身份（cookie learner=<uuid>），互不污染，可重复运行。
 */
import crypto from 'node:crypto';
import { BASE } from '../_ctx.mjs';
console.log(`[qa-api-view-writes] 端点：${BASE}`);

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${extra ? ' | ' + extra : ''}`); }
};

/* 本次运行独立身份，避免与其它轮次/泳道数据互相污染 */
const LEARNER = crypto.randomUUID();
const H = { 'Content-Type': 'application/json', Cookie: `learner=${LEARNER}` };
const post = (p, body) => fetch(`${BASE}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) });
const get = (p) => fetch(`${BASE}${p}`, { headers: H });
/** 解析响应体：非 JSON 时保留原文，便于记录「返回 HTML 而非 JSON」的契约问题 */
const j = async r => { const t = await r.text(); try { return JSON.parse(t); } catch { return { __notJson: t.slice(0, 160) }; } };
/** 带耗时与状态码的 POST，用于验证「校验是否在编译前短路」 */
const postTimed = async (p, body) => { const t0 = Date.now(); const r = await post(p, body); return { status: r.status, ms: Date.now() - t0, body: await j(r) }; };

/* taskKey 派生规则（view-projector.js deriveTaskKey：'t-' + sha256(stepId) 前 8 位十六进制） */
const deriveTaskKey = id => 't-' + crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 8);

/* ---------------- 取真实 stepId 集合与视图化目录 ---------------- */

const eng = await (await get('/api/outline')).json();
const vo = await (await get('/api/view/outline')).json();

const allSteps = (eng.chapters || []).flatMap(c =>
  (c.entries || []).flatMap(e => (e.steps || []).map(s => ({ chapter: c.key, id: s.id }))));
const servedTaskKeys = (vo.segments || []).flatMap(s => s.chapters || [])
  .flatMap(c => c.entries || []).flatMap(e => e.tasks || []).map(t => t.taskKey);
const tkToStep = new Map(allSteps.map(s => [deriveTaskKey(s.id), s]));

/* ① 双向映射：视图化目录下发的 taskKey 必须能反推回真实 stepId */
const unknownServed = servedTaskKeys.filter(k => !tkToStep.has(k));
check('视图化目录下发的 taskKey 全部可反推为真实 stepId',
  unknownServed.length === 0, `无法反推 ${unknownServed.length} 个：${unknownServed.slice(0, 3).join(',')}`);
check('视图化 taskKey 与 stepId 数量一致（映射为双射）',
  servedTaskKeys.length === allSteps.length,
  `下发 ${servedTaskKeys.length} 个 taskKey，proof-ir 共 ${allSteps.length} 个 stepId`);
check('视图化 taskKey 无重复',
  new Set(servedTaskKeys).size === servedTaskKeys.length,
  `唯一值 ${new Set(servedTaskKeys).size} / 共 ${servedTaskKeys.length}`);
check('视图化 taskKey 符合 t-<8位十六进制> 格式',
  servedTaskKeys.every(k => /^t-[0-9a-f]{8}$/.test(k)),
  `样例 ${servedTaskKeys.slice(0, 3).join(',')}`);
check('视图化响应不下发内部 stepId',
  !JSON.stringify(vo).includes(allSteps[0]?.id || '@@none@@'),
  `疑似泄露 ${allSteps[0]?.id}`);

/* 选取两个不同章节的步骤（用于跨章场景） */
const stepA = allSteps[0];
const stepOther = allSteps.find(s => s.chapter !== stepA.chapter) || allSteps[1];
const tkA = deriveTaskKey(stepA.id);
const tkOther = deriveTaskKey(stepOther.id);

/* 找一个「已声明填空槽位」的步骤与一个「有 L2 判定口径」的步骤 */
let blankStep = null, l2Step = null;
outer:
for (const s of allSteps.slice(0, 80)) {
  const q = await (await get(`/api/quiz/${s.id}`)).json();
  if (!blankStep && q.blanks?.length) blankStep = { ...s, blanks: q.blanks };
  if (!l2Step && q.hasL2check) l2Step = s;
  if (blankStep && l2Step) break outer;
}

/* ---------------- ① progress：写 → 视图化读 → 工程侧读 ---------------- */

const w1 = await postTimed('/api/view/progress', { taskKey: tkA, done: true });
check('POST /api/view/progress 合法 taskKey 返回 200', w1.status === 200, `实际 ${w1.status} ${JSON.stringify(w1.body)}`);
check('POST /api/view/progress 响应回显 taskKey 且 done=true',
  w1.body?.taskKey === tkA && w1.body?.done === true, JSON.stringify(w1.body));
check('POST /api/view/progress 响应不含内部 stepId',
  !JSON.stringify(w1.body).includes(stepA.id), JSON.stringify(w1.body));

const vp = await j(await get('/api/view/progress'));
check('GET /api/view/progress 以 taskKey 为键回读',
  vp?.[tkA]?.done === true, JSON.stringify(vp));
check('GET /api/view/progress 不以 stepId 为键',
  !(stepA.id in (vp || {})), `键：${Object.keys(vp || {}).join(',')}`);

const ep = await j(await get('/api/progress'));
check('同一份数据在工程侧以 stepId 为键（两套投影互相对应）',
  ep?.[stepA.id]?.done === true, JSON.stringify(ep));

const w2 = await postTimed('/api/view/progress', { taskKey: tkA, done: false });
check('POST /api/view/progress done=false 清除完成态',
  w2.status === 200 && w2.body?.done === false, `实际 ${w2.status} ${JSON.stringify(w2.body)}`);
const vp2 = await j(await get('/api/view/progress'));
check('清除后 GET /api/view/progress 不再含该 taskKey',
  !(tkA in (vp2 || {})), `键：${Object.keys(vp2 || {}).join(',')}`);

/* ---------------- ② 非法 / 缺失 taskKey：五个写路由一致处理 ---------------- */

const VIEW_WRITES = [
  ['/api/view/progress', { done: true }],
  ['/api/view/judge', { code: 'example' }],
  ['/api/view/review', { code: 'example' }],
  ['/api/view/answers', { layer: 'L1', slotKey: 'x', text: 'x' }],
  ['/api/view/l2check', { text: 'x' }]
];

for (const [path, extra] of VIEW_WRITES) {
  const bad = await postTimed(path, { taskKey: 't-deadbeef', ...extra });
  check(`${path} 非法 taskKey → 404 且错误文案为中性`,
    bad.status === 404 && typeof bad.body?.error === 'string' && !/stepId|taskKey/i.test(bad.body.error),
    `实际 ${bad.status} ${JSON.stringify(bad.body)}`);
  const miss = await postTimed(path, extra);
  check(`${path} 缺失 taskKey 与非法 taskKey 处理一致`,
    miss.status === bad.status, `缺失 ${miss.status} / 非法 ${bad.status}`);
}

/* ---------------- ③ 类型不符 / 缺字段 ---------------- */

const t1 = await postTimed('/api/view/progress', { taskKey: tkA, done: 'false' });
check('POST /api/view/progress done 为字符串 "false" → 应拒绝（400）',
  t1.status === 400, `实际 ${t1.status} ${JSON.stringify(t1.body)}（字符串 "false" 为真值，会被当作完成）`);

/* 其余非布尔取值同样应被拒绝（null / 数字 / 数组） */
for (const [label, value] of [['null', null], ['数字 1', 1], ['数组 []', []]]) {
  const r = await postTimed('/api/view/progress', { taskKey: tkA, done: value });
  check(`POST /api/view/progress done 为${label} → 应拒绝（400）`,
    r.status === 400, `实际 ${r.status} ${JSON.stringify(r.body)}`);
}

/* 先把完成态置为 true 建立已知基线，再发「缺 done」请求，随后立刻回读 */
await post('/api/view/progress', { taskKey: tkA, done: true });
const t2 = await postTimed('/api/view/progress', { taskKey: tkA });
check('POST /api/view/progress 缺 done 字段 → 应拒绝（400）',
  t2.status === 400, `实际 ${t2.status} ${JSON.stringify(t2.body)}（缺字段会静默清除既有完成态）`);

const t2v = await j(await get('/api/view/progress'));
check('缺 done 字段时不会误清除既有完成态',
  t2v?.[tkA]?.done === true, `回读进度：${JSON.stringify(t2v)}（完成态被静默清除）`);

/* ---------------- ④ judge / review 的参数校验在编译前短路 ---------------- */

const j1 = await postTimed('/api/view/judge', { taskKey: 't-deadbeef', code: 'example' });
check('POST /api/view/judge 非法 taskKey 在编译前短路（404 且 <3s）',
  j1.status === 404 && j1.ms < 3000, `实际 ${j1.status}，耗时 ${j1.ms}ms`);

const j2 = await postTimed('/api/view/judge', { taskKey: tkA });
check('POST /api/view/judge 合法 taskKey 缺 code → 400 且 <3s（未触发 Lean 编译）',
  j2.status === 400 && j2.ms < 3000, `实际 ${j2.status}，耗时 ${j2.ms}ms`);

const j3 = await postTimed('/api/view/review', { taskKey: tkA });
check('POST /api/view/review 合法 taskKey 缺 code → 400 且 <3s（未触发 Lean 编译）',
  j3.status === 400 && j3.ms < 3000, `实际 ${j3.status}，耗时 ${j3.ms}ms`);

/* ---------------- ⑤ answers：槽位声明 / 跨章 taskKey ---------------- */

if (blankStep) {
  const tkBlank = deriveTaskKey(blankStep.id);
  const slot = blankStep.blanks[0];
  const a1 = await postTimed('/api/view/answers', { taskKey: tkBlank, layer: slot.layer, slotKey: slot.slotKey, text: '契约测试答案' });
  check('POST /api/view/answers 合法槽位 → 201',
    a1.status === 201, `实际 ${a1.status} ${JSON.stringify(a1.body)}`);
  check('POST /api/view/answers 响应回显 slotKey 且不含内部 stepId',
    a1.body?.slotKey === slot.slotKey && !JSON.stringify(a1.body).includes(blankStep.id),
    JSON.stringify(a1.body));

  const a2 = await postTimed('/api/view/answers', { taskKey: tkBlank, layer: 'L3', slotKey: slot.slotKey, text: 'x' });
  check('POST /api/view/answers layer 非法（L3）→ 400',
    a2.status === 400, `实际 ${a2.status} ${JSON.stringify(a2.body)}`);

  const a3 = await postTimed('/api/view/answers', { taskKey: tkBlank, layer: slot.layer, slotKey: 'no-such-slot', text: 'x' });
  check('POST /api/view/answers 未知 slotKey → 400',
    a3.status === 400, `实际 ${a3.status} ${JSON.stringify(a3.body)}`);

  const a4 = await postTimed('/api/view/answers', { taskKey: tkOther, layer: slot.layer, slotKey: slot.slotKey, text: 'x' });
  check('POST /api/view/answers 跨章 taskKey + 他章槽位 → 400',
    a4.status === 400, `实际 ${a4.status} ${JSON.stringify(a4.body)}`);
} else {
  check('扫描到带填空槽位的步骤（前置数据）', false, '未找到带 blanks 的步骤，answers 契约无法验证');
}

/* ---------------- ⑥ l2check：空文本与无口径步骤 ---------------- */

if (l2Step) {
  const l1 = await postTimed('/api/view/l2check', { taskKey: deriveTaskKey(l2Step.id), text: '   ' });
  check('POST /api/view/l2check 有口径步骤空文本 → 400',
    l1.status === 400, `实际 ${l1.status} ${JSON.stringify(l1.body)}`);
} else {
  check('扫描到带 L2 判定口径的步骤（前置数据）', false, '未找到 hasL2check 的步骤');
}

/* 清理本次运行写入的进度，避免污染其它轮次 */
await post('/api/view/progress', { taskKey: tkA, done: false });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
