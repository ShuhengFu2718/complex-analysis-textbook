/* qa-frontend-multi-identity-gates.mjs —— F-07：多身份并行下的关卡/进度隔离
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「多身份并行下的关卡/进度隔离」）：
 *   两个学习者（A / B，不同 cookie 身份）并行使用同一服务：
 *   ① A 的**关卡完成态**（read / summary 确认）不影响 B：B 的 /api/view/gates 为空，
 *      B 的章任务清单里本章教材「已读单元数」不受 A 影响；
 *   ② A 的**进度**（taskKey done）不影响 B：B 的 /api/view/progress 为空；
 *   ③ **反向**：B 的写入不影响 A 已有数据；
 *   ④ **并发**：A / B 同时写关卡与进度，双方数据互不串写、互不丢失；
 *   ⑤ **落盘隔离**：两个身份各自一个分桶文件，内容互不包含对方数据。
 *
 *   身份机制：服务端按 cookie `learner` 分桶（server/identity.js，网页版默认）。
 *   本脚本用两个固定 UUID cookie 造两个身份，写入落在泳道隔离数据目录内，收尾清理。
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

/* 两个固定身份（UUID 形态，服务端 cookie 校验要求） */
const A_ID = 'a1a1a1a1-1111-4111-8111-a1a1a1a1a1a1';
const B_ID = 'b2b2b2b2-2222-4222-8222-b2b2b2b2b2b2';

const client = id => {
  const cookie = `learner=${id}`;
  const req = async (method, p, body) => {
    const headers = { cookie };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const r = await fetch(BASE + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* 非 JSON */ }
    return { status: r.status, json, text };
  };
  return { id, cookie, get: p => req('GET', p), post: (p, b) => req('POST', p, b), del: p => req('DELETE', p) };
};
const A_ = client(A_ID);
const B_ = client(B_ID);

/* ---------------- 取共享素材（任务键 / 单元键 / 知识点键） ---------------- */
const plan = (await A_.get('/api/view/chapters/ch01/plan')).json || {};
const proofTasks = plan.proofTasks || [];
const taskKey = proofTasks[0]?.taskKey || null;
const unitList = (await A_.get('/api/view/units/ch01')).json || {};
const unitKey = unitList.units?.[0]?.unitKey || null;
const chapter = (await A_.get('/api/view/chapters/ch01')).json || {};
const entryKey = chapter.entries?.[0]?.entryKey || null;
console.log(`[F-07] 素材：taskKey=${taskKey} unitKey=${unitKey} entryKey=${entryKey}`);

if (!taskKey || !unitKey) {
  A.ok('取得共享素材（任务键 / 单元键）', false, '素材缺失，无法执行隔离测试');
  A.finish();
}

/* ---------------- ① A 写关卡与进度，B 不可见 ---------------- */
console.log('\n① A 写关卡 + 进度 → B 不可见');
{
  const g = await A_.post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true });
  A.ok('A 写入 read 关卡成功', g.status === 200 && g.json?.done === true, `status=${g.status} ${g.text.slice(0, 80)}`);
  const p = await A_.post('/api/view/progress', { taskKey, done: true });
  A.ok('A 写入学习进度成功', p.status === 200 && p.json?.done === true, `status=${p.status} ${p.text.slice(0, 80)}`);

  const bGates = (await B_.get('/api/view/gates')).json || {};
  A.ok('B 的关卡状态为空（未串入 A 的关卡完成态）', Object.keys(bGates).length === 0, JSON.stringify(bGates));

  const bProg = (await B_.get('/api/view/progress')).json || {};
  A.ok('B 的学习进度为空（未串入 A 的进度）', Object.keys(bProg).length === 0, JSON.stringify(bProg));

  const bPlan = (await B_.get('/api/view/chapters/ch01/plan')).json || {};
  const bRead = bPlan.studyTask?.readCount;
  const aPlan = (await A_.get('/api/view/chapters/ch01/plan')).json || {};
  const aRead = aPlan.studyTask?.readCount;
  A.ok('B 的章任务清单「已读单元数」不受 A 影响', bRead !== aRead,
    `A readCount=${aRead}，B readCount=${bRead}`);
  A.ok('A 的章任务清单「已读单元数」确实因 A 的确认而增加', aRead >= 1, `A readCount=${aRead}`);
}

/* ---------------- ② 反向：B 的写入不影响 A ---------------- */
console.log('\n② B 写入 → A 既有数据不受影响');
{
  const beforeA = (await A_.get('/api/view/gates')).json || {};
  const beforeProg = (await A_.get('/api/view/progress')).json || {};
  const b2 = await B_.post('/api/view/gates', { scopeKey: unitKey, gate: 'summary', done: true });
  A.ok('B 写入 summary 关卡成功', b2.status === 200, `status=${b2.status}`);
  const b2p = await B_.post('/api/view/progress', { taskKey, done: true });
  A.ok('B 写入学习进度成功', b2p.status === 200, `status=${b2p.status}`);

  const afterA = (await A_.get('/api/view/gates')).json || {};
  const afterProg = (await A_.get('/api/view/progress')).json || {};
  A.ok('A 的关卡状态未被 B 的写入改变',
    Object.keys(beforeA).length === Object.keys(afterA).length && Object.keys(afterA).every(k => k in beforeA),
    `before=${JSON.stringify(Object.keys(beforeA))} after=${JSON.stringify(Object.keys(afterA))}`);
  A.ok('A 的学习进度未被 B 的写入改变',
    Object.keys(beforeProg).length === Object.keys(afterProg).length && Object.keys(afterProg).every(k => k in beforeProg),
    `before=${JSON.stringify(Object.keys(beforeProg))} after=${JSON.stringify(Object.keys(afterProg))}`);
  const bGates = (await B_.get('/api/view/gates')).json || {};
  A.ok('B 只看到自己的关卡（不含 A 的 read）',
    Object.keys(bGates).length === 1 && !Object.keys(bGates).some(k => k.endsWith('::read')),
    JSON.stringify(Object.keys(bGates)));
}

/* ---------------- ③ 并发写入 ---------------- */
console.log('\n③ A / B 并发写入');
{
  const tasks = proofTasks.slice(0, 4).map(t => t.taskKey).filter(Boolean);
  const jobs = [];
  for (const tk of tasks) {
    jobs.push(A_.post('/api/view/progress', { taskKey: tk, done: true }));
    jobs.push(B_.post('/api/view/progress', { taskKey: tk, done: true }));
  }
  const results = await Promise.all(jobs);
  const bad = results.filter(r => r.status >= 400);
  A.ok('并发写入全部成功（无 4xx/5xx）', bad.length === 0,
    bad.map(r => `status=${r.status} ${r.text.slice(0, 60)}`).join(', '));

  const aProg = (await A_.get('/api/view/progress')).json || {};
  const bProg = (await B_.get('/api/view/progress')).json || {};
  A.ok('A 收到自己的全部并发进度', Object.keys(aProg).length === tasks.length,
    `A=${Object.keys(aProg).length}/${tasks.length}`);
  A.ok('B 收到自己的全部并发进度', Object.keys(bProg).length === tasks.length,
    `B=${Object.keys(bProg).length}/${tasks.length}`);
  A.ok('并发后 A / B 的进度集合大小一致（无一方多写）',
    Object.keys(aProg).length === Object.keys(bProg).length,
    `A=${Object.keys(aProg).length} B=${Object.keys(bProg).length}`);
}

/* ---------------- ④ 落盘隔离 ---------------- */
console.log('\n④ 落盘分桶隔离');
{
  const learnersDir = path.join(LANE_ROOT, 'data', 'learners');
  const fa = path.join(learnersDir, `${A_ID}.json`);
  const fb = path.join(learnersDir, `${B_ID}.json`);
  const ra = fs.existsSync(fa) ? JSON.parse(fs.readFileSync(fa, 'utf8')) : null;
  const rb = fs.existsSync(fb) ? JSON.parse(fs.readFileSync(fb, 'utf8')) : null;
  A.ok('A 与 B 各自落盘一个分桶文件', !!ra && !!rb, `A=${fs.existsSync(fa)} B=${fs.existsSync(fb)}`);
  if (ra && rb) {
    A.ok('A 分桶文件不含 B 的关卡键', !Object.keys(ra.gates || {}).some(k => k.endsWith('::summary')),
      JSON.stringify(Object.keys(ra.gates || {})));
    A.ok('B 分桶文件不含 A 的关卡键', !Object.keys(rb.gates || {}).some(k => k.endsWith('::read')),
      JSON.stringify(Object.keys(rb.gates || {})));
    const overlap = Object.keys(ra.progress || {}).filter(k => (ra.progress[k]?.at === rb.progress[k]?.at));
    A.ok('A / B 的进度记录彼此独立（无同一写入痕迹）', overlap.length === 0, overlap.join(','));
  }
}

/* ---------------- ⑤ 清理（隔离目录内的一次性分桶） ---------------- */
try {
  await A_.post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: false });
  await A_.post('/api/view/gates', { scopeKey: unitKey, gate: 'summary', done: false });
  await B_.post('/api/view/gates', { scopeKey: unitKey, gate: 'summary', done: false });
  for (const tk of proofTasks.slice(0, 4).map(t => t.taskKey).filter(Boolean)) {
    await A_.post('/api/view/progress', { taskKey: tk, done: false });
    await B_.post('/api/view/progress', { taskKey: tk, done: false });
  }
} catch { /* 清理失败不影响结论（分桶为一次性） */ }

dumpEvidence('frontend-multi-identity-gates.json', {
  identities: { A: A_ID, B: B_ID },
  materials: { taskKey, unitKey, entryKey },
  finalA: (await A_.get('/api/view/gates')).json,
  finalB: (await B_.get('/api/view/gates')).json
});

A.finish();
