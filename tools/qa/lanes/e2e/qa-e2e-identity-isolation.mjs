/* qa-e2e-identity-isolation.mjs —— e2e：多身份并行（A/B 互不串档）（★ E-06）
 *
 * 与 round-01 的 qa-e2e-multi-identity 的差异（本轮加强点）：
 *   ① 覆盖面从「progress/notes/bookmarks」扩到**全部 8 类**学习数据
 *      （含 answers / learnMode / learningEntry / gates / logicAnswers）；
 *   ② 新增「**A 的写入不让 B 的数据变空**」的**反向**判据：先给 B 造数据，
 *      再让 A 写一遍，逐类核对 B 的每类数据条数与内容**完全不变**（不只是「非空」）；
 *   ③ 新增「**跨身份越权写**」：A 携带 B 的学习者标识发请求时，服务端仍按 cookie 身份落库，
 *      不得写到 B 头上（身份只由 cookie 决定，请求体里的标识一律无效）；
 *   ④ 落盘层面：两个学习者各自一个文件，文件内容互不含对方数据。
 *
 * 只测不改。
 * 运行：node qa-e2e-identity-isolation.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, isStr, uuid, makeRecorder, readLearnerFile, learnerFile } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-identity-isolation.json');
console.log(`[qa-e2e-identity-isolation] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const A_ = newClient(uuid());
const B_ = newClient(uuid());
const ida = A_.id, idb = B_.id;
console.log(`学习者 A = ${ida}\n学习者 B = ${idb}`);

async function call(c, method, p, body, tag) {
  const r = await c.req(method, p, body);
  rec.add({ who: tag, method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 300) });
  return r;
}
const get = async (c, p, tag) => (await call(c, 'GET', p, undefined, tag)).json;
const post = async (c, p, b, tag) => await call(c, 'POST', p, b, tag);

/* ---------------- 素材 ---------------- */
const plan = await get(A_, '/api/view/chapters/ch01/plan', 'A');
const taskKeys = (plan?.proofTasks || []).map(t => t.taskKey);
const outline = await get(A_, '/api/view/outline', 'A');
const entryKeys = (outline?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey);
const units = await get(A_, '/api/view/units/ch01', 'A');
const unitKey = units?.units?.[0]?.unitKey || null;
const logicUnits = await get(A_, '/api/view/logic/units', 'A');
const logicUnitId = logicUnits?.units?.[0]?.unitId || null;
const logicEx = logicUnitId ? await get(A_, `/api/view/logic/units/${logicUnitId}/exercises`, 'A') : null;
const logicExId = logicEx?.exercises?.find(e => e.gradable !== false)?.id || null;
const quiz = taskKeys[0] ? await get(A_, `/api/view/quiz/${taskKeys[0]}`, 'A') : null;
/* 取**带题库且声明了槽位**的任务：作答写入口按 taskKey::layer::slotKey 组键，
   没有槽位的任务无法作为 answers 的写入素材。 */
let blank = (quiz?.blanks || [])[0] || null;
let answerTaskKey = taskKeys[0];
if (!blank) {
  for (const tk of taskKeys) {
    const q = await get(A_, `/api/view/quiz/${tk}`, 'A');
    const b = (q?.blanks || [])[0];
    if (b && b.slotKey) { blank = b; answerTaskKey = tk; break; }
  }
}

A.ok('素材齐备（任务键/知识点键/单元键/逻辑练习/槽位）',
  taskKeys.length > 0 && entryKeys.length > 0 && !!unitKey && !!logicExId && !!blank?.slotKey,
  `taskKeys=${taskKeys.length} unitKey=${unitKey} logicExId=${logicExId}`);

const NOTE_A = '甲学习者专属笔记';
const NOTE_B = '乙学习者专属笔记';

/* ---------------- ① A 写入 8 类 → B 不可见 ---------------- */
console.log('\n① A 写入全部 8 类 → B 逐类不可见');
{
  await post(A_, '/api/view/progress', { taskKey: taskKeys[0], done: true }, 'A');
  await post(A_, '/api/view/notes', { taskKey: taskKeys[0], text: NOTE_A }, 'A');
  await post(A_, '/api/view/bookmarks', { entryKey: entryKeys[0] }, 'A');
  await post(A_, '/api/view/answers', { taskKey: answerTaskKey, layer: blank.layer, slotKey: blank.slotKey, text: '甲的作答' }, 'A');
  await post(A_, '/api/learnmode', { learnMode: 'L1' }, 'A');
  await post(A_, '/api/view/learnentry', { learningEntry: 'logic' }, 'A');
  await post(A_, '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true }, 'A');
  await post(A_, '/api/view/logic/judge', { unitId: logicUnitId, exerciseId: logicExId, submitted: [0] }, 'A');

  const bp = await get(B_, '/api/view/progress', 'B');
  A.ok('B 的 progress 为空', Object.keys(bp || {}).length === 0, JSON.stringify(bp));
  const bn = await get(B_, '/api/view/notes', 'B');
  A.ok('B 的 notes 为空', (bn || []).length === 0, JSON.stringify(bn));
  const bb = await get(B_, '/api/view/bookmarks', 'B');
  A.ok('B 的 bookmarks 为空', (bb || []).length === 0, JSON.stringify(bb));
  const ba = await get(B_, '/api/view/answers', 'B');
  A.ok('B 的 answers 为空', Object.keys(ba || {}).length === 0, JSON.stringify(ba));
  const bl = await get(B_, '/api/learnmode', 'B');
  A.ok('B 的 learnMode 未被 A 覆盖', bl?.learnMode === null, String(bl?.learnMode));
  const ble = await get(B_, '/api/view/learnentry', 'B');
  A.ok('B 的 learningEntry 未被 A 覆盖', ble?.learningEntry === null, String(ble?.learningEntry));
  const bg = await get(B_, '/api/view/gates', 'B');
  A.ok('B 的 gates 为空', Object.keys(bg || {}).length === 0, JSON.stringify(bg));
  const blp = await get(B_, '/api/view/logic/progress', 'B');
  A.ok('B 的 logicAnswers 为空（correct/total 均为 0）',
    (blp?.correct ?? 0) === 0 && (blp?.total ?? 0) === 0, JSON.stringify(blp));
}

/* ---------------- ② B 先造数据 → A 再写 → B 的数据**不变**（反向判据） ---------------- */
console.log('\n② B 造数据 → A 写入 → B 的每类数据条数与内容完全不变');
{
  /* B 先造 8 类 */
  await post(B_, '/api/view/progress', { taskKey: taskKeys[1], done: true }, 'B');
  await post(B_, '/api/view/notes', { taskKey: taskKeys[1], text: NOTE_B }, 'B');
  await post(B_, '/api/view/bookmarks', { entryKey: entryKeys[1] }, 'B');
  await post(B_, '/api/view/answers', { taskKey: answerTaskKey, layer: blank.layer, slotKey: blank.slotKey, text: '乙的作答' }, 'B');
  await post(B_, '/api/learnmode', { learnMode: 'L3' }, 'B');
  await post(B_, '/api/view/learnentry', { learningEntry: 'direct' }, 'B');
  await post(B_, '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true }, 'B');
  await post(B_, '/api/view/logic/judge', { unitId: logicUnitId, exerciseId: logicExId, submitted: [0] }, 'B');

  const before = {
    progress: await get(B_, '/api/view/progress', 'B'),
    notes: await get(B_, '/api/view/notes', 'B'),
    bookmarks: await get(B_, '/api/view/bookmarks', 'B'),
    answers: await get(B_, '/api/view/answers', 'B'),
    learnMode: await get(B_, '/api/learnmode', 'B'),
    learningEntry: await get(B_, '/api/view/learnentry', 'B'),
    gates: await get(B_, '/api/view/gates', 'B'),
    logicProgress: await get(B_, '/api/view/logic/progress', 'B')
  };

  /* A 写一轮（覆盖同一批键，考验「A 写不影响 B」） */
  await post(A_, '/api/view/progress', { taskKey: taskKeys[1], done: true }, 'A');
  await post(A_, '/api/view/notes', { taskKey: taskKeys[1], text: '甲追加笔记' }, 'A');
  await post(A_, '/api/view/bookmarks', { entryKey: entryKeys[1] }, 'A');
  await post(A_, '/api/view/answers', { taskKey: answerTaskKey, layer: blank.layer, slotKey: blank.slotKey, text: '甲的追加作答' }, 'A');
  await post(A_, '/api/learnmode', { learnMode: 'L4' }, 'A');
  await post(A_, '/api/view/learnentry', { learningEntry: 'lean' }, 'A');
  await post(A_, '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true }, 'A');
  await post(A_, '/api/view/logic/judge', { unitId: logicUnitId, exerciseId: logicExId, submitted: [0] }, 'A');

  const after = {
    progress: await get(B_, '/api/view/progress', 'B'),
    notes: await get(B_, '/api/view/notes', 'B'),
    bookmarks: await get(B_, '/api/view/bookmarks', 'B'),
    answers: await get(B_, '/api/view/answers', 'B'),
    learnMode: await get(B_, '/api/learnmode', 'B'),
    learningEntry: await get(B_, '/api/view/learnentry', 'B'),
    gates: await get(B_, '/api/view/gates', 'B'),
    logicProgress: await get(B_, '/api/view/logic/progress', 'B')
  };

  for (const key of Object.keys(before)) {
    const b = JSON.stringify(before[key]);
    const a = JSON.stringify(after[key]);
    A.ok(`A 写入后 B 的 ${key} 完全不变`, b === a, `before=${b.slice(0, 120)} after=${a.slice(0, 120)}`);
  }
  A.ok('B 的数据未被「变空」（反向判据）',
    Object.keys(after.progress || {}).length > 0 && (after.notes || []).length > 0
    && (after.bookmarks || []).length > 0 && Object.keys(after.answers || {}).length > 0
    && after.learnMode !== null && after.learningEntry !== null && Object.keys(after.gates || {}).length > 0,
    `progress=${Object.keys(after.progress || {}).length} notes=${(after.notes || []).length} `
    + `bookmarks=${(after.bookmarks || []).length} answers=${Object.keys(after.answers || {}).length} `
    + `learnMode=${after.learnMode} entry=${after.learningEntry} gates=${Object.keys(after.gates || {}).length}`);
  A.ok('B 的 notes 仍含自己的专属笔记', (after.notes || []).some(n => n.text === NOTE_B));
  A.ok('B 的 notes 不含 A 的任何笔记', !(after.notes || []).some(n => String(n.text).startsWith('甲')),
    JSON.stringify((after.notes || []).map(n => n.text)));
}

/* ---------------- ③ 跨身份越权写：请求体里的标识无效 ---------------- */
console.log('\n③ 跨身份越权写：请求体里的 learnerId 一律无效');
{
  const beforeB = await get(B_, '/api/view/progress', 'B');
  /* A 携带 B 的 learnerId 发请求 */
  const r = await post(A_, '/api/view/progress', { taskKey: taskKeys[2], done: true, learnerId: idb }, 'A');
  A.ok('越权写请求返回 200（不报错，但不越权）', r.status === 200, `status=${r.status}`);
  const afterB = await get(B_, '/api/view/progress', 'B');
  A.ok('B 的 progress 未被 A 的越权写改变', JSON.stringify(beforeB) === JSON.stringify(afterB),
    `before=${JSON.stringify(beforeB)} after=${JSON.stringify(afterB)}`);
  const afterA = await get(A_, '/api/view/progress', 'A');
  A.ok('A 的越权写落在 A 自己名下', !!afterA?.[taskKeys[2]],
    `A.progress[${taskKeys[2]}]=${JSON.stringify(afterA?.[taskKeys[2]])}`);
}

/* ---------------- ④ A/B 并发写入互不串档 ---------------- */
console.log('\n④ A/B 并发写入');
{
  const n = 8;
  const jobs = [];
  for (let i = 0; i < n; i++) {
    jobs.push(post(A_, '/api/view/notes', { taskKey: taskKeys[0], text: `A并发-${i}` }, 'A'));
    jobs.push(post(B_, '/api/view/notes', { taskKey: taskKeys[0], text: `B并发-${i}` }, 'B'));
    jobs.push(post(A_, '/api/view/progress', { taskKey: taskKeys[i % taskKeys.length], done: true }, 'A'));
    jobs.push(post(B_, '/api/view/progress', { taskKey: taskKeys[i % taskKeys.length], done: true }, 'B'));
  }
  const results = await Promise.all(jobs);
  const bad = results.filter(r => r.status >= 400);
  A.ok('并发写入全部成功（无 4xx/5xx）', bad.length === 0, bad.map(r => `status=${r.status}`).join(','));

  const an = await get(A_, '/api/view/notes', 'A');
  const bn = await get(B_, '/api/view/notes', 'B');
  A.ok('A 收到自己全部并发笔记', (an || []).filter(x => String(x.text).startsWith('A并发-')).length === n,
    `实得 ${(an || []).filter(x => String(x.text).startsWith('A并发-')).length}/${n}`);
  A.ok('B 收到自己全部并发笔记', (bn || []).filter(x => String(x.text).startsWith('B并发-')).length === n,
    `实得 ${(bn || []).filter(x => String(x.text).startsWith('B并发-')).length}/${n}`);
  A.ok('A 的笔记不含 B 的笔记', !(an || []).some(x => String(x.text).startsWith('B并发-') || x.text === NOTE_B));
  A.ok('B 的笔记不含 A 的笔记', !(bn || []).some(x => String(x.text).startsWith('A并发-') || x.text === NOTE_A));
}

/* ---------------- ⑤ 落盘隔离 ---------------- */
console.log('\n⑤ 落盘文件隔离');
{
  const fa = readLearnerFile(ida);
  const fb = readLearnerFile(idb);
  A.ok('A 的数据文件存在', !!fa, learnerFile(ida));
  A.ok('B 的数据文件存在', !!fb, learnerFile(idb));
  A.ok('A 与 B 是两个不同的文件', learnerFile(ida) !== learnerFile(idb));
  if (fa && fb) {
    const sa = JSON.stringify(fa), sb = JSON.stringify(fb);
    A.ok('A 文件中不含 B 的笔记文本', !sb.includes('A并发-') ? !sa.includes('B并发-') : false, '交叉污染');
    A.ok('B 文件中不含 A 的笔记文本', !sb.includes('A并发-'), '交叉污染');
    A.ok('A 文件含自己的专属笔记', sa.includes(NOTE_A));
    A.ok('B 文件含自己的专属笔记', sb.includes(NOTE_B));
    A.ok('两文件均为合法 JSON', !fa.__corrupt && !fb.__corrupt);
    A.ok('两学习者的 learnMode 各自独立', fa.learnMode !== fb.learnMode, `A=${fa.learnMode} B=${fb.learnMode}`);
    A.ok('两学习者的 learningEntry 各自独立', fa.learningEntry !== fb.learningEntry, `A=${fa.learningEntry} B=${fb.learningEntry}`);
  }
  const dir = path.dirname(learnerFile(ida));
  const tmps = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.tmp')) : [];
  A.ok('无残留 .tmp 临时文件', tmps.length === 0, tmps.join(','));
}

/* ---------------- ⑥ 身份可分辨 ---------------- */
console.log('\n⑥ 身份可分辨');
{
  const ma = await get(A_, '/api/me', 'A');
  const mb = await get(B_, '/api/me', 'B');
  A.ok('A 的 /api/me 返回 A 的身份', ma?.learnerId === ida, String(ma?.learnerId));
  A.ok('B 的 /api/me 返回 B 的身份', mb?.learnerId === idb, String(mb?.learnerId));
  A.ok('两个身份互不相同', ma?.learnerId !== mb?.learnerId);
}

const evidence = rec.flush({ learnerA: ida, learnerB: idb });
console.log(`\n证据：${evidence}`);
A.finish();
