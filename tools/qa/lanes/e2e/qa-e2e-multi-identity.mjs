/* qa-e2e-multi-identity.mjs —— e2e：多身份并行（学习者之间互不串档）
 *
 * 覆盖点：
 *   ① A/B 两个独立学习者（不同 learner cookie）并行使用，A 的写入对 B 不可见；
 *   ② B 初始为空 —— A 的写入**不会**把 B 的数据变空（显式反向校验）；
 *   ③ B 的写入不影响 A 的已有数据（条数与内容都不变）；
 *   ④ A/B 同时并发写入，各自数据互不丢失、互不串写；
 *   ⑤ 落盘层面：两个学习者各自一个文件，文件内容互不包含对方的笔记文本。
 *
 * 运行：node qa-e2e-multi-identity.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import {
  isObj, isArr, isStr, uuid, deriveTaskKey,
  TASK_KEY_RE, ENTRY_KEY_RE, makeRecorder, readLearnerFile, learnerFile
} from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-multi-identity.json');
console.log(`[qa-e2e-multi-identity] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

/* 两个独立学习者 */
const A_ = newClient(uuid());
const B_ = newClient(uuid());
const ida = A_.id, idb = B_.id;
console.log(`学习者 A = ${ida}\n学习者 B = ${idb}`);

async function post(c, p, b, tag) {
  const r = await c.post(p, b);
  rec.add({ who: tag, method: 'POST', path: p, request: b, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r) });
  return { status: r.status, json: r.json, text: r.text };
}
async function get(c, p, tag) {
  const r = await c.get(p);
  rec.add({ who: tag, method: 'GET', path: p, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r) });
  return { status: r.status, json: r.json };
}

/* ---------------- 素材 ---------------- */
const plan = (await get(A_, '/api/view/chapters/ch01/plan', 'A')).json;
const taskKeys = (plan?.proofTasks || []).map(t => t.taskKey).filter(k => TASK_KEY_RE.test(k));
const outline = (await get(A_, '/api/view/outline', 'A')).json;
const entryKeys = (outline?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey).filter(k => ENTRY_KEY_RE.test(k));
A.ok('取得共享素材（任务键/知识点键）', taskKeys.length > 0 && entryKeys.length > 0,
  `taskKeys=${taskKeys.length} entryKeys=${entryKeys.length}`);

const NOTE_A = '甲学习者专属笔记';
const NOTE_B = '乙学习者专属笔记';

/* ---------------- ① A 写入，B 不可见 ---------------- */
console.log('\n① A 写入 → B 不可见');
{
  await post(A_, '/api/view/progress', { taskKey: taskKeys[0], done: true }, 'A');
  await post(A_, '/api/view/progress', { taskKey: taskKeys[1], done: true }, 'A');
  await post(A_, '/api/view/notes', { taskKey: taskKeys[0], text: NOTE_A }, 'A');
  await post(A_, '/api/view/bookmarks', { entryKey: entryKeys[0] }, 'A');
  await post(A_, '/api/learnmode', { learnMode: 'L1' }, 'A');

  const bp = (await get(B_, '/api/view/progress', 'B')).json;
  A.ok('B 的进度为空（未串入 A 的进度）', Object.keys(bp || {}).length === 0, JSON.stringify(bp));
  const bn = (await get(B_, '/api/view/notes', 'B')).json;
  A.ok('B 的笔记不含 A 的笔记', !(bn || []).some(n => n.text === NOTE_A), JSON.stringify(bn));
  const bb = (await get(B_, '/api/view/bookmarks', 'B')).json;
  A.ok('B 的收藏为空', (bb || []).length === 0, JSON.stringify(bb));
  const bl = (await get(B_, '/api/learnmode', 'B')).json;
  A.ok('B 的学习模式未被 A 覆盖', bl?.learnMode === null, String(bl?.learnMode));
  const be = (await get(B_, '/api/view/learnentry', 'B')).json;
  A.ok('B 的学习起点未被 A 覆盖', be?.learningEntry === null, String(be?.learningEntry));
}

/* ---------------- ② A 再写一批，B 的数据不被「变空」 ---------------- */
console.log('\n② A 追加写入 → B 的既有数据不得被清空');
{
  /* 先给 B 造一点数据 */
  await post(B_, '/api/view/progress', { taskKey: taskKeys[2], done: true }, 'B');
  await post(B_, '/api/view/notes', { taskKey: taskKeys[2], text: NOTE_B }, 'B');
  const before = {
    progress: (await get(B_, '/api/view/progress', 'B')).json,
    notes: (await get(B_, '/api/view/notes', 'B')).json
  };
  const beforeCount = (before.notes || []).length;

  await post(A_, '/api/view/progress', { taskKey: taskKeys[3], done: true }, 'A');
  await post(A_, '/api/view/notes', { taskKey: taskKeys[3], text: '甲学习者追加笔记' }, 'A');
  await post(A_, '/api/bookmarks', { entryId: null }, 'A');   /* 故意非法：不得影响 B */

  const after = {
    progress: (await get(B_, '/api/view/progress', 'B')).json,
    notes: (await get(B_, '/api/view/notes', 'B')).json
  };
  A.ok('A 追加写入后 B 的进度条数不变', Object.keys(after.progress || {}).length === Object.keys(before.progress || {}).length,
    `before=${Object.keys(before.progress || {}).length} after=${Object.keys(after.progress || {}).length}`);
  A.ok('A 追加写入后 B 的笔记条数不变', (after.notes || []).length === beforeCount,
    `before=${beforeCount} after=${(after.notes || []).length}`);
  A.ok('B 的笔记内容未被 A 覆盖', (after.notes || []).some(n => n.text === NOTE_B));
  A.ok('B 的进度内容未被 A 覆盖', Object.keys(after.progress || {}).every(k => k === taskKeys[2]),
    Object.keys(after.progress || {}).join(','));
}

/* ---------------- ③ B 写入不影响 A ---------------- */
console.log('\n③ B 写入 → A 的既有数据不受影响');
{
  const before = {
    progress: (await get(A_, '/api/view/progress', 'A')).json,
    notes: (await get(A_, '/api/view/notes', 'A')).json,
    bookmarks: (await get(A_, '/api/view/bookmarks', 'A')).json
  };
  const beforeCounts = {
    progress: Object.keys(before.progress || {}).length,
    notes: (before.notes || []).length,
    bookmarks: (before.bookmarks || []).length
  };
  await post(B_, '/api/view/progress', { taskKey: taskKeys[4], done: true }, 'B');
  await post(B_, '/api/view/notes', { taskKey: taskKeys[4], text: '乙学习者追加笔记' }, 'B');
  await post(B_, '/api/view/bookmarks', { entryKey: entryKeys[1] }, 'B');

  const after = {
    progress: (await get(A_, '/api/view/progress', 'A')).json,
    notes: (await get(A_, '/api/view/notes', 'A')).json,
    bookmarks: (await get(A_, '/api/view/bookmarks', 'A')).json
  };
  A.ok('A 的进度条数不变', Object.keys(after.progress || {}).length === beforeCounts.progress,
    `before=${beforeCounts.progress} after=${Object.keys(after.progress || {}).length}`);
  A.ok('A 的笔记条数不变', (after.notes || []).length === beforeCounts.notes,
    `before=${beforeCounts.notes} after=${(after.notes || []).length}`);
  A.ok('A 的收藏条数不变', (after.bookmarks || []).length === beforeCounts.bookmarks,
    `before=${beforeCounts.bookmarks} after=${(after.bookmarks || []).length}`);
  A.ok('A 的笔记中不含 B 的笔记文本',
    !(after.notes || []).some(n => n.text === NOTE_B || n.text === '乙学习者追加笔记'));
  A.ok('A 的收藏中不含 B 收藏的知识点', !(after.bookmarks || []).includes(entryKeys[1]),
    JSON.stringify(after.bookmarks));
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
  A.ok('并发写入全部成功（无 4xx/5xx）', bad.length === 0,
    bad.map(r => `status=${r.status}`).join(','));
  A.ok('并发写入响应条数与请求数一致', results.length === jobs.length);

  const an = (await get(A_, '/api/view/notes', 'A')).json;
  const bn = (await get(B_, '/api/view/notes', 'B')).json;
  A.ok('A 收到自己全部并发笔记', (an || []).filter(x => String(x.text).startsWith('A并发-')).length === n,
    `实得 ${(an || []).filter(x => String(x.text).startsWith('A并发-')).length}/${n}`);
  A.ok('B 收到自己全部并发笔记', (bn || []).filter(x => String(x.text).startsWith('B并发-')).length === n,
    `实得 ${(bn || []).filter(x => String(x.text).startsWith('B并发-')).length}/${n}`);
  A.ok('A 的笔记中不含 B 的并发笔记', !(an || []).some(x => String(x.text).startsWith('B并发-')));
  A.ok('B 的笔记中不含 A 的并发笔记', !(bn || []).some(x => String(x.text).startsWith('A并发-')));
  A.ok('A 笔记中不含 B 的专属笔记', !(an || []).some(x => x.text === NOTE_B));
  A.ok('B 笔记中不含 A 的专属笔记', !(bn || []).some(x => x.text === NOTE_A));
}

/* ---------------- ⑤ 落盘层面隔离 ---------------- */
console.log('\n⑤ 落盘文件隔离');
{
  const fa = readLearnerFile(ida);
  const fb = readLearnerFile(idb);
  A.ok('A 的数据文件存在', !!fa, learnerFile(ida));
  A.ok('B 的数据文件存在', !!fb, learnerFile(idb));
  A.ok('A 与 B 是两个不同的文件', learnerFile(ida) !== learnerFile(idb));
  if (fa && fb) {
    A.ok('A 文件中不含 B 的笔记文本', !JSON.stringify(fa).includes('B并发-') && !JSON.stringify(fa).includes(NOTE_B));
    A.ok('B 文件中不含 A 的笔记文本', !JSON.stringify(fb).includes('A并发-') && !JSON.stringify(fb).includes(NOTE_A));
    A.ok('A 文件含自己的笔记', JSON.stringify(fa).includes(NOTE_A));
    A.ok('B 文件含自己的笔记', JSON.stringify(fb).includes(NOTE_B));
    A.ok('两文件均为合法 JSON', !fa.__corrupt && !fb.__corrupt);
    const overlap = Object.keys(fa.progress || {}).filter(k => (fa.progress[k]?.at === fb.progress[k]?.at));
    A.ok('两学习者进度记录彼此独立（无同一写入痕迹）', overlap.length === 0, overlap.join(','));
  }
}

/* ---------------- ⑥ 身份可分辨 ---------------- */
console.log('\n⑥ 身份可分辨');
{
  const ma = (await get(A_, '/api/me', 'A')).json;
  const mb = (await get(B_, '/api/me', 'B')).json;
  A.ok('A 的 /api/me 返回 A 的身份', ma?.learnerId === ida, String(ma?.learnerId));
  A.ok('B 的 /api/me 返回 B 的身份', mb?.learnerId === idb, String(mb?.learnerId));
  A.ok('两个身份互不相同', ma?.learnerId !== mb?.learnerId);
}

const evidence = rec.flush({ learnerA: ida, learnerB: idb });
console.log(`\n证据：${evidence}`);
A.finish();
