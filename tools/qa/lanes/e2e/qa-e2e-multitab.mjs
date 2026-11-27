/* qa-e2e-multitab.mjs —— e2e：多标签页/多设备同身份并发（○ E-08）
 *
 * 场景：同一学习者在两个「标签页/设备」上同时操作（同一 cookie ⇒ 同一学习者分桶）。
 * 判据（ideas.md E-05）：
 *   · 后写覆盖前写，或给出冲突提示 —— 终态必须是「某个合法值」，不能是两者的混合/畸形；
 *   · 不得出现半写：落盘文件始终是合法 JSON，且内容与接口回读一致。
 * 覆盖的写入口：progress（done 翻转）、notes（追加）、bookmarks（切换）、answers（覆写）、
 *   gates（写入/删除）、learnmode（覆写）—— 逐入口验证「并发写不产生畸形终态」。
 *
 * 只测不改。
 * 运行：node qa-e2e-multitab.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, isStr, uuid, makeRecorder, readLearnerFile, learnerFile } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-multitab.json');
console.log(`[qa-e2e-multitab] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

/* 同一学习者 ⇒ 两个「标签页」客户端（同一 cookie） */
const learnerId = uuid();
const tabA = newClient(learnerId);
const tabB = newClient(learnerId);
console.log(`学习者 = ${learnerId}（两个标签页共用）`);

async function call(c, method, p, body, tab) {
  const r = await c.req(method, p, body);
  rec.add({ tab, method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 200) });
  return r;
}
const get = async (c, p, tab) => (await call(c, 'GET', p, undefined, tab)).json;
const post = async (c, p, b, tab) => await call(c, 'POST', p, b, tab);
const del = async (c, p, tab) => await call(c, 'DELETE', p, undefined, tab);

/* ---------------- 素材 ---------------- */
const plan = await get(tabA, '/api/view/chapters/ch01/plan', 'A');
const tasks = (plan?.proofTasks || []).map(t => t.taskKey);
const outline = await get(tabA, '/api/view/outline', 'A');
const entryKeys = (outline?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey);
const units = await get(tabA, '/api/view/units/ch01', 'A');
const unitKey = units?.units?.[0]?.unitKey || null;

let blank = null, answerTaskKey = tasks[0];
for (const tk of tasks) {
  const q = await get(tabA, `/api/view/quiz/${tk}`, 'A');
  const b = (q?.blanks || [])[0];
  if (b && b.slotKey) { blank = b; answerTaskKey = tk; break; }
}
A.ok('素材齐备（任务键/知识点键/单元键/槽位）',
  tasks.length > 0 && entryKeys.length > 0 && !!unitKey && !!blank?.slotKey,
  `tasks=${tasks.length} unitKey=${unitKey} blank=${JSON.stringify(blank)}`);

/* ---------------- ① progress：并发翻转同一键 ---------------- */
console.log('\n① progress：两个标签页并发翻转同一键');
{
  const tk = tasks[0];
  const res = await Promise.all([
    post(tabA, '/api/view/progress', { taskKey: tk, done: true }, 'A'),
    post(tabB, '/api/view/progress', { taskKey: tk, done: false }, 'B')
  ]);
  A.ok('并发 progress 写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  A.ok('并发 progress 写入无 5xx', res.every(r => r.status < 500));
  const back = await get(tabA, '/api/view/progress', 'A');
  const v = back?.[tk];
  A.ok('终态是「某个合法值」而非混合/畸形（done 为布尔或键不存在）',
    v === undefined || (isObj(v) && typeof v.done === 'boolean'), JSON.stringify(v));
  const disk = readLearnerFile(learnerId);
  const dv = disk?.progress?.[Object.keys(disk?.progress || {}).find(() => false)];
  A.ok('落盘侧终态同样自洽（无畸形）', !disk || disk.__corrupt !== true || typeof disk.progress === 'object',
    disk?.__corrupt ? String(disk.raw).slice(0, 120) : 'ok');
}

/* ---------------- ② notes：并发追加 ---------------- */
console.log('\n② notes：两个标签页并发追加');
{
  const N = 20;
  const jobs = [];
  for (let i = 0; i < N; i++) {
    jobs.push(post(tabA, '/api/view/notes', { taskKey: tasks[0], text: `A页-${i}` }, 'A'));
    jobs.push(post(tabB, '/api/view/notes', { taskKey: tasks[0], text: `B页-${i}` }, 'B'));
  }
  const res = await Promise.all(jobs);
  A.ok('并发笔记写入全部 201', res.every(r => r.status === 201), res.map(r => r.status).join(','));
  const back = await get(tabA, '/api/view/notes', 'A');
  const a = (back || []).filter(n => String(n.text).startsWith('A页-')).length;
  const b = (back || []).filter(n => String(n.text).startsWith('B页-')).length;
  A.ok('两页的笔记都在（无丢帖）', a === N && b === N, `A=${a} B=${b}（各期望 ${N}）`);
  A.ok('笔记内容互不重复（无覆盖）',
    new Set((back || []).map(n => n.text)).size === (back || []).length,
    `唯一=${new Set((back || []).map(n => n.text)).size} 总=${(back || []).length}`);
}

/* ---------------- ③ bookmarks：并发切换同一知识点 ---------------- */
console.log('\n③ bookmarks：两个标签页并发切换同一知识点');
{
  const ek = entryKeys[0];
  const res = await Promise.all([
    post(tabA, '/api/view/bookmarks', { entryKey: ek }, 'A'),
    post(tabB, '/api/view/bookmarks', { entryKey: ek }, 'B')
  ]);
  A.ok('并发收藏切换全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  const back = await get(tabA, '/api/view/bookmarks', 'A');
  A.ok('收藏终态自洽（是数组且元素唯一）',
    isArr(back) && new Set(back).size === back.length, JSON.stringify(back));
}

/* ---------------- ④ answers：并发覆写同一槽位 ---------------- */
console.log('\n④ answers：两个标签页并发覆写同一槽位');
{
  const res = await Promise.all([
    post(tabA, '/api/view/answers', { taskKey: answerTaskKey, layer: blank.layer, slotKey: blank.slotKey, text: 'A页作答' }, 'A'),
    post(tabB, '/api/view/answers', { taskKey: answerTaskKey, layer: blank.layer, slotKey: blank.slotKey, text: 'B页作答' }, 'B')
  ]);
  A.ok('并发作答写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  const back = await get(tabA, '/api/view/answers', 'A');
  const key = Object.keys(back || {}).find(k => k.startsWith(`${answerTaskKey}::`));
  const v = key ? back[key] : null;
  A.ok('作答终态是「某一方完整写入的值」而非混合',
    !!v && isStr(v.text) && ['A页作答', 'B页作答'].includes(v.text), JSON.stringify(v));
}

/* ---------------- ⑤ gates / learnmode：并发写删 ---------------- */
console.log('\n⑤ gates / learnmode：并发写删');
{
  const res = await Promise.all([
    post(tabA, '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true }, 'A'),
    post(tabB, '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: false }, 'B')
  ]);
  A.ok('并发关卡写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  const back = await get(tabA, '/api/view/gates', 'A');
  const v = back?.[`${unitKey}::read`];
  A.ok('关卡终态自洽（存在则为对象，不存在则已删除）',
    v === undefined || isObj(v), JSON.stringify(v));

  const res2 = await Promise.all([
    post(tabA, '/api/learnmode', { learnMode: 'L1' }, 'A'),
    post(tabB, '/api/learnmode', { learnMode: 'L3' }, 'B')
  ]);
  A.ok('并发学习模式写入全部 2xx', res2.every(r => r.status >= 200 && r.status < 300), res2.map(r => r.status).join(','));
  const lm = await get(tabA, '/api/learnmode', 'A');
  A.ok('学习模式终态是某个合法枚举值', ['L1', 'L2', 'L3', 'L4'].includes(lm?.learnMode), String(lm?.learnMode));
}

/* ---------------- ⑥ 落盘无半写 + 与接口回读一致 ---------------- */
console.log('\n⑥ 落盘完整性（两页并发写后）');
{
  const f = learnerFile(learnerId);
  A.ok('学习者数据文件存在', fs.existsSync(f), f);
  const disk = readLearnerFile(learnerId);
  A.ok('落盘文件为合法 JSON（并发写未造成半写）', !!disk && !disk.__corrupt,
    disk?.__corrupt ? String(disk.raw).slice(0, 160) : '');
  const apiNotes = await get(tabA, '/api/view/notes', 'A');
  const apiProgress = await get(tabA, '/api/view/progress', 'A');
  A.ok('落盘笔记数与接口回读一致', (disk?.notes || []).length === (apiNotes || []).length,
    `落盘=${(disk?.notes || []).length} 接口=${(apiNotes || []).length}`);
  A.ok('落盘进度条数与接口回读一致', Object.keys(disk?.progress || {}).length === Object.keys(apiProgress || {}).length,
    `落盘=${Object.keys(disk?.progress || {}).length} 接口=${Object.keys(apiProgress || {}).length}`);
  const dir = path.dirname(f);
  const tmps = fs.existsSync(dir) ? fs.readdirSync(dir).filter(x => x.endsWith('.tmp')) : [];
  A.ok('无残留 .tmp 临时文件', tmps.length === 0, tmps.join(','));
}

/* ---------------- ⑦ 两页看到的是同一份数据（同身份） ---------------- */
console.log('\n⑦ 两页读到的是同一份数据');
{
  const na = await get(tabA, '/api/view/notes', 'A');
  const nb = await get(tabB, '/api/view/notes', 'B');
  A.ok('两页读到的笔记集合一致（同身份同分桶）',
    JSON.stringify((na || []).map(n => n.text).sort()) === JSON.stringify((nb || []).map(n => n.text).sort()),
    `A=${(na || []).length} B=${(nb || []).length}`);
  const ma = await get(tabA, '/api/me', 'A');
  const mb = await get(tabB, '/api/me', 'B');
  A.ok('两页的学习者身份相同', ma?.learnerId === mb?.learnerId && ma?.learnerId === learnerId,
    `${ma?.learnerId} vs ${mb?.learnerId}`);
}

const evidence = rec.flush({ learnerId, tabs: ['A', 'B'] });
console.log(`\n证据：${evidence}`);
A.finish();
