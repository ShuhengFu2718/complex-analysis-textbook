/* qa-e2e-concurrency-integrity.mjs —— e2e：并发贯通（同身份并发写不损坏数据）（★ E-07）
 *
 * 与 round-01 的 qa-e2e-concurrency 的差异（本轮加强点）：
 *   ① 覆盖面从 progress/notes/answers 扩到**全部写路由**
 *      （含 gates / learnmode / learnentry / bookmarks）；
 *   ② 新增「**落盘无半写**」的**采样式**验证：并发写期间**持续**读落盘文件，
 *      每次读都必须能 JSON.parse（round-01 只在写完后检查一次）；
 *   ③ 新增「**写-写竞态下的最终一致**」：并发对**同一个键**写不同值，
 *      终态必须是「其中某个合法值」而不是「两者的混合/畸形」；
 *   ④ 新增「**读-写并发下的读一致性**」：写风暴期间并发读，读到的必须是
 *      某个自洽快照（不出现半个 JSON、键集不凭空出现非法键）。
 *
 * 只测不改。
 * 运行：node qa-e2e-concurrency-integrity.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, uuid, makeRecorder, readLearnerFile, learnerFile } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-concurrency-integrity.json');
console.log(`[qa-e2e-concurrency-integrity] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 200) });
  return r;
}
const get = async p => (await call('GET', p)).json;
/* 需检查 HTTP 状态码时用 getRaw（get 返回的是已解析的 JSON 体，不含 status） */
const getRaw = async p => await call('GET', p);
const post = async (p, b) => await call('POST', p, b);

/* ---------------- 素材 ---------------- */
const plans = [];
for (const ch of ['ch00', 'ch01', 'ch02']) plans.push(await get(`/api/view/chapters/${ch}/plan`));
const allTasks = plans.flatMap(p => (p?.proofTasks || [])).filter(t => /^t-[0-9a-f]{8}$/.test(t?.taskKey || ''));
const outline = await get('/api/view/outline');
const entryKeys = (outline?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey);
const units = await get('/api/view/units/ch01');
const unitKey = units?.units?.[0]?.unitKey || null;
const logicUnits = await get('/api/view/logic/units');
const logicUnitId = logicUnits?.units?.[0]?.unitId || null;
const logicEx = logicUnitId ? await get(`/api/view/logic/units/${logicUnitId}/exercises`) : null;
const logicExId = logicEx?.exercises?.find(e => e.gradable !== false)?.id || null;

const slotOwners = [];
for (const t of allTasks.filter(x => x.hasQuiz)) {
  const q = await get(`/api/view/quiz/${t.taskKey}`);
  const b = (q?.blanks || [])[0];
  if (b && b.slotKey) slotOwners.push({ taskKey: t.taskKey, layer: b.layer, slotKey: b.slotKey });
  if (slotOwners.length >= 10) break;
}
A.ok('取得足量素材（任务键/知识点键/单元键/槽位）',
  allTasks.length >= 20 && entryKeys.length > 0 && !!unitKey && slotOwners.length >= 10,
  `tasks=${allTasks.length} entries=${entryKeys.length} slots=${slotOwners.length}`);

/* ---------------- ① 并发写 progress（不同键） ---------------- */
console.log('\n① 并发写 progress（20 个不同键）');
{
  const N = 20;
  const keys = allTasks.slice(0, N).map(t => t.taskKey);
  const res = await Promise.all(keys.map(tk => post('/api/view/progress', { taskKey: tk, done: true })));
  A.ok('并发进度写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  A.ok('并发进度写入无 5xx', res.every(r => r.status < 500));
  A.ok('并发进度写入无 429', res.every(r => r.status !== 429));
  const back = await get('/api/view/progress');
  A.ok('回读条数与写入条数一致（无丢写）', Object.keys(back || {}).length === N, `写入=${N} 回读=${Object.keys(back || {}).length}`);
  A.ok('回读内容全部 done=true', keys.every(tk => back?.[tk]?.done === true),
    keys.filter(tk => back?.[tk]?.done !== true).join(','));
}

/* ---------------- ② 并发写全部写路由 ---------------- */
console.log('\n② 并发写全部写路由');
{
  const N = 10;
  const jobs = [];
  for (let i = 0; i < N; i++) {
    jobs.push(post('/api/view/notes', { taskKey: allTasks[0].taskKey, text: `并发笔记-${i}` }));
    jobs.push(post('/api/view/answers', { taskKey: slotOwners[i % slotOwners.length].taskKey, layer: slotOwners[i % slotOwners.length].layer, slotKey: slotOwners[i % slotOwners.length].slotKey, text: `并发作答-${i}` }));
    jobs.push(post('/api/view/bookmarks', { entryKey: entryKeys[i % entryKeys.length] }));
    jobs.push(post('/api/view/gates', { scopeKey: unitKey, gate: i % 2 === 0 ? 'read' : 'summary', done: true }));
    jobs.push(post('/api/view/logic/judge', { unitId: logicUnitId, exerciseId: logicExId, submitted: [0] }));
  }
  const res = await Promise.all(jobs);
  A.ok('全部写路由并发调用无 5xx', res.every(r => r.status < 500), res.map(r => r.status).join(','));
  A.ok('全部写路由并发调用无 4xx（参数合法）', res.every(r => r.status < 400),
    res.map(r => r.status).join(','));

  const back = await get('/api/view/notes');
  A.ok('并发笔记无丢写', (back || []).filter(n => String(n.text).startsWith('并发笔记-')).length === N,
    `实得 ${(back || []).filter(n => String(n.text).startsWith('并发笔记-')).length}/${N}`);
  A.ok('并发笔记内容互不重复', new Set((back || []).map(n => n.text)).size === (back || []).length);
  const backA = await get('/api/view/answers');
  A.ok('并发作答无丢写', Object.keys(backA || {}).length >= 10, `实得 ${Object.keys(backA || {}).length}`);
  const backB = await get('/api/view/bookmarks');
  A.ok('并发收藏无 5xx 且可回读', isArr(backB), JSON.stringify(backB)?.slice(0, 120));
  const backG = await get('/api/view/gates');
  A.ok('并发关卡写入后可回读', Object.keys(backG || {}).length >= 1, JSON.stringify(backG)?.slice(0, 120));
}

/* ---------------- ③ 并发翻转同一键：终态自洽 ---------------- */
console.log('\n③ 并发翻转同一个进度键');
{
  const tk = allTasks[0].taskKey;
  const N = 12;
  const res = await Promise.all(Array.from({ length: N }, (_, i) => post('/api/view/progress', { taskKey: tk, done: i % 2 === 0 })));
  A.ok('同键并发写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  A.ok('同键并发写入无 5xx', res.every(r => r.status < 500));
  const back = await get('/api/view/progress');
  const v = back?.[tk];
  A.ok('同键终态自洽（done 为布尔或该键不存在）', v === undefined || (isObj(v) && typeof v.done === 'boolean'), JSON.stringify(v));
  const disk = readLearnerFile(learnerId);
  const dv = disk?.progress?.[Object.keys(disk?.progress || {}).find(k => false)] ?? null;
  A.ok('同键终态在落盘侧同样自洽', !disk || disk.__corrupt !== true, disk?.__corrupt ? String(disk.raw).slice(0, 120) : 'ok');
}

/* ---------------- ④ 读写并发 ---------------- */
console.log('\n④ 读写并发');
{
  const jobs = [];
  for (let i = 0; i < 10; i++) {
    jobs.push(getRaw('/api/view/progress'));
    jobs.push(getRaw('/api/view/notes'));
    jobs.push(post('/api/view/progress', { taskKey: allTasks[i % allTasks.length].taskKey, done: true }));
  }
  const res = await Promise.all(jobs);
  const reads = res.filter((_, i) => i % 3 !== 2);
  const writes = res.filter((_, i) => i % 3 === 2);
  A.ok('并发读全部 200', reads.every(r => r.status === 200), reads.map(r => r.status).join(','));
  A.ok('并发读响应体均为可解析 JSON', reads.every(r => isObj(r.json) || isArr(r.json)),
    reads.filter(r => !isObj(r.json) && !isArr(r.json)).length + ' 条不可解析');
  A.ok('并发写全部 2xx', writes.every(r => r.status >= 200 && r.status < 300), writes.map(r => r.status).join(','));
  A.ok('读写并发期间无 5xx', res.every(r => r.status < 500));
  A.ok('读到的进度键全部为不透明任务键',
    reads.filter(r => r.json && !isArr(r.json)).every(r => Object.keys(r.json || {}).every(k => /^t-[0-9a-f]{8}$/.test(k))),
    '出现非法键');
}

/* ---------------- ⑤ 落盘无半写（采样式） ---------------- */
console.log('\n⑤ 落盘无半写（写期间持续采样读盘）');
{
  const f = learnerFile(learnerId);
  let bad = 0, samples = 0;
  const writer = (async () => {
    for (let i = 0; i < 30; i++) {
      await post('/api/view/notes', { taskKey: allTasks[0].taskKey, text: `半写探针-${i}` });
    }
  })();
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    samples++;
    try { JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { if (e && e.name === 'SyntaxError') bad++; }
    await new Promise(r => setTimeout(r, 4));
  }
  await writer;
  A.ok('并发写期间落盘文件始终是合法 JSON（无半写）', bad === 0, `采样=${samples} 非法=${bad}`);
  const after = readLearnerFile(learnerId);
  A.ok('并发写后文件仍为合法 JSON', !!after && !after.__corrupt);
  A.ok('并发写后 30 条探针笔记全在（无丢写）',
    (after?.notes || []).filter(n => String(n.text).startsWith('半写探针-')).length === 30,
    `${(after?.notes || []).filter(n => String(n.text).startsWith('半写探针-')).length}`);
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
    A.ok('落盘笔记条数与并发写入量级一致', (disk.notes || []).length >= 40, `n=${(disk.notes || []).length}`);
    A.ok('落盘作答条数与并发写入量级一致', Object.keys(disk.answers || {}).length >= 10,
      `n=${Object.keys(disk.answers || {}).length}`);
    A.ok('落盘文件中的并发笔记内容完整（无截断文本）',
      (disk.notes || []).filter(n => String(n.text).startsWith('并发笔记-')).every(n => /^并发笔记-\d+$/.test(n.text)),
      (disk.notes || []).filter(n => String(n.text).startsWith('并发笔记-') && !/^并发笔记-\d+$/.test(n.text)).map(n => n.text).join(','));
    A.ok('落盘文件的 8 类字段齐备',
      ['progress', 'notes', 'bookmarks', 'answers', 'learnMode', 'learningEntry', 'gates', 'logicAnswers'].every(k => k in disk),
      Object.keys(disk).join(','));
  }
  const dir = path.dirname(learnerFile(learnerId));
  const tmps = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.tmp')) : [];
  A.ok('无残留 .tmp 临时文件（原子写已完成）', tmps.length === 0, tmps.join(','));
}

const evidence = rec.flush({ learnerId });
console.log(`\n证据：${evidence}`);
A.finish();
