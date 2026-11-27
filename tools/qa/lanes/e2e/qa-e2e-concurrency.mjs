/* qa-e2e-concurrency.mjs —— e2e：并发贯通（同身份并发写不损坏数据、不 500）
 *
 * 覆盖点：
 *   ① 同一学习者并发写 progress（不同键）→ 全部 2xx，回读条数与写入数一致（无丢写）；
 *   ② 同一学习者并发写 notes / answers（不同内容）→ 全部 2xx，回读条数一致；
 *   ③ 同一学习者并发写**同一个** progress 键（done 反复翻转）→ 无 5xx，
 *      终态自洽（要么 done=true，要么该键不存在），不得出现半写/畸形；
 *   ④ 读写并发（读与写同时进行）→ 读请求全部 200 且响应体可解析；
 *   ⑤ 多个身份并发写 → 各自数据完整、互不串档；
 *   ⑥ 并发风暴后落盘文件仍是合法 JSON、内容完整、无残留 .tmp 临时文件。
 *
 * 判据：并发场景下「不损坏数据」= 回读条数与写入条数一致 + 落盘文件可解析且内容完整。
 *
 * 运行：node qa-e2e-concurrency.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import {
  isObj, isArr, uuid, TASK_KEY_RE, makeRecorder, readLearnerFile, learnerFile, dataDir
} from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-concurrency.json');
console.log(`[qa-e2e-concurrency] 端点：${BASE}｜数据根：${dataDir()}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const client = newClient(uuid());
const learnerId = client.id;

async function call(method, p, b, tag = '') {
  const r = await client.req(method, p, b);
  const out = { status: r.status, json: r.json, text: r.text, ct: r.headers.get('content-type') || '' };
  rec.add({ who: tag || learnerId.slice(0, 4), method, path: p, request: b, status: out.status, contentType: out.ct, body: rec.brief(r, 200) });
  return out;
}
const get = (p, tag) => call('GET', p, undefined, tag);
const post = (p, b, tag) => call('POST', p, b, tag);

/* ---------------- 素材 ---------------- */
const plans = [];
for (const ch of ['ch00', 'ch01', 'ch02']) {
  const r = await get(`/api/view/chapters/${ch}/plan`);
  plans.push(r.json);
}
const allTasks = plans.flatMap(p => (p?.proofTasks || [])).filter(t => TASK_KEY_RE.test(t.taskKey || ''));
A.ok('取得足量任务键用于并发写入', allTasks.length >= 20, `n=${allTasks.length}`);

/* 带槽位的关卡（作答并发用） */
const slotOwners = [];
for (const t of allTasks.filter(x => x.hasQuiz)) {
  const q = await get(`/api/view/quiz/${t.taskKey}`);
  const b = (q.json?.blanks || [])[0];
  if (b && b.slotKey) slotOwners.push({ taskKey: t.taskKey, layer: b.layer, slotKey: b.slotKey });
  if (slotOwners.length >= 10) break;
}
A.ok('取得足量作答槽位用于并发写入', slotOwners.length >= 10, `n=${slotOwners.length}`);

/* ---------------- ① 并发写 progress（不同键） ---------------- */
console.log('\n① 并发写 progress（20 个不同键）');
{
  const N = 20;
  const keys = allTasks.slice(0, N).map(t => t.taskKey);
  const res = await Promise.all(keys.map(tk => post('/api/view/progress', { taskKey: tk, done: true })));
  A.ok('并发进度写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300),
    res.map(r => r.status).join(','));
  A.ok('并发进度写入无 5xx', res.every(r => r.status < 500));
  A.ok('并发进度写入无 429', res.every(r => r.status !== 429));

  const back = await get('/api/view/progress');
  const got = Object.keys(back.json || {});
  A.ok('回读条数与写入条数一致（无丢写）', got.length === N, `写入=${N} 回读=${got.length}`);
  A.ok('回读内容全部 done=true', keys.every(tk => back.json?.[tk]?.done === true),
    keys.filter(tk => back.json?.[tk]?.done !== true).join(','));
}

/* ---------------- ② 并发写 notes / answers ---------------- */
console.log('\n② 并发写 notes 与 answers');
{
  const N = 20;
  const res = await Promise.all(Array.from({ length: N }, (_, i) =>
    post('/api/view/notes', { taskKey: allTasks[0].taskKey, text: `并发笔记-${i}` })));
  A.ok('并发笔记写入全部 201', res.every(r => r.status === 201), res.map(r => r.status).join(','));
  const back = await get('/api/view/notes');
  const mine = (back.json || []).filter(n => String(n.text).startsWith('并发笔记-'));
  A.ok('并发笔记回读条数与写入一致（无丢写）', mine.length === N, `写入=${N} 回读=${mine.length}`);
  A.ok('并发笔记内容互不重复', new Set(mine.map(n => n.text)).size === N,
    `去重后=${new Set(mine.map(n => n.text)).size}`);

  const owners = slotOwners.slice(0, 10);
  const res2 = await Promise.all(owners.map(o =>
    post('/api/view/answers', { taskKey: o.taskKey, layer: o.layer, slotKey: o.slotKey, text: `并发作答-${o.slotKey}` })));
  A.ok('并发作答写入全部 2xx', res2.every(r => r.status >= 200 && r.status < 300),
    res2.map(r => r.status).join(','));
  const back2 = await get('/api/view/answers');
  A.ok('并发作答回读条数与写入一致（无丢写）', Object.keys(back2.json || {}).length >= owners.length,
    `写入=${owners.length} 回读=${Object.keys(back2.json || {}).length}`);
}

/* ---------------- ③ 并发写同一个键（反复翻转） ---------------- */
console.log('\n③ 并发翻转同一个进度键');
{
  const tk = allTasks[0].taskKey;
  const N = 12;
  const res = await Promise.all(Array.from({ length: N }, (_, i) =>
    post('/api/view/progress', { taskKey: tk, done: i % 2 === 0 })));
  A.ok('同键并发写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300),
    res.map(r => r.status).join(','));
  A.ok('同键并发写入无 5xx', res.every(r => r.status < 500));
  const back = await get('/api/view/progress');
  const v = back.json?.[tk];
  A.ok('同键终态自洽（done 为布尔或该键不存在）',
    v === undefined || (isObj(v) && typeof v.done === 'boolean'),
    JSON.stringify(v));
}

/* ---------------- ④ 读写并发 ---------------- */
console.log('\n④ 读写并发');
{
  const jobs = [];
  for (let i = 0; i < 10; i++) {
    jobs.push(get('/api/view/progress'));
    jobs.push(get('/api/view/notes'));
    jobs.push(post('/api/view/progress', { taskKey: allTasks[i % allTasks.length].taskKey, done: true }));
  }
  const res = await Promise.all(jobs);
  const reads = res.filter((_, i) => i % 3 !== 2);
  const writes = res.filter((_, i) => i % 3 === 2);
  A.ok('并发读全部 200', reads.every(r => r.status === 200), reads.map(r => r.status).join(','));
  A.ok('并发读响应体均为可解析 JSON', reads.every(r => isObj(r.json) || isArr(r.json)),
    reads.filter(r => !isObj(r.json) && !isArr(r.json)).length + ' 条不可解析');
  A.ok('并发写全部 2xx', writes.every(r => r.status >= 200 && r.status < 300),
    writes.map(r => r.status).join(','));
  A.ok('读写并发期间无 5xx', res.every(r => r.status < 500));
}

/* ---------------- ⑤ 多身份并发写 ---------------- */
console.log('\n⑤ 多身份并发写');
{
  const other = newClient(uuid());
  const jobs = [];
  for (let i = 0; i < 10; i++) {
    jobs.push(post('/api/view/notes', { taskKey: allTasks[0].taskKey, text: `主身份并发-${i}` }, 'main'));
    jobs.push(other.post('/api/view/notes', { taskKey: allTasks[0].taskKey, text: `副身份并发-${i}` }).then(r => ({ status: r.status })));
  }
  const res = await Promise.all(jobs);
  A.ok('多身份并发写全部 2xx', res.every(r => r.status >= 200 && r.status < 300),
    res.map(r => r.status).join(','));
  const mine = (await get('/api/view/notes')).json || [];
  const theirs = (await other.get('/api/view/notes')).json || [];
  A.ok('主身份并发笔记全部在', mine.filter(n => String(n.text).startsWith('主身份并发-')).length === 10,
    `实得 ${mine.filter(n => String(n.text).startsWith('主身份并发-')).length}/10`);
  A.ok('副身份并发笔记全部在', theirs.filter(n => String(n.text).startsWith('副身份并发-')).length === 10,
    `实得 ${theirs.filter(n => String(n.text).startsWith('副身份并发-')).length}/10`);
  A.ok('主身份不含副身份笔记', !mine.some(n => String(n.text).startsWith('副身份并发-')));
  A.ok('副身份不含主身份笔记', !theirs.some(n => String(n.text).startsWith('主身份并发-')));
}

/* ---------------- ⑥ 落盘完整性 ---------------- */
console.log('\n⑥ 落盘完整性');
{
  const disk = readLearnerFile(learnerId);
  A.ok('学习者数据文件存在', !!disk, learnerFile(learnerId));
  A.ok('落盘文件为合法 JSON（并发写未造成半写/截断）', !!disk && !disk.__corrupt,
    disk?.__corrupt ? String(disk.raw).slice(0, 200) : '');
  if (disk && !disk.__corrupt) {
    A.ok('落盘进度条数与并发写入量级一致', Object.keys(disk.progress || {}).length >= 20,
      `n=${Object.keys(disk.progress || {}).length}`);
    A.ok('落盘笔记条数与并发写入量级一致', (disk.notes || []).length >= 30,
      `n=${(disk.notes || []).length}`);
    A.ok('落盘作答条数与并发写入量级一致', Object.keys(disk.answers || {}).length >= 10,
      `n=${Object.keys(disk.answers || {}).length}`);
    A.ok('落盘文件中的并发笔记内容完整（无截断文本）',
      (disk.notes || []).filter(n => String(n.text).startsWith('并发笔记-')).every(n => /^并发笔记-\d+$/.test(n.text)),
      (disk.notes || []).filter(n => String(n.text).startsWith('并发笔记-') && !/^并发笔记-\d+$/.test(n.text)).map(n => n.text).join(','));
  }
  const dir = learnerFile(learnerId).replace(/[^\\/]+$/, '');
  const tmps = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.tmp')) : [];
  A.ok('无残留 .tmp 临时文件（原子写已完成）', tmps.length === 0, tmps.join(','));
}

const evidence = rec.flush({ learnerId, dataDir: dataDir() });
console.log(`\n证据：${evidence}`);
A.finish();
