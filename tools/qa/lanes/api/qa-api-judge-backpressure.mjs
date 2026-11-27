/* qa-api-judge-backpressure.mjs —— N-09 判卷 429 背压的 HTTP 语义
 *
 * 覆盖点：
 *   ① 判卷队列打满时返回 429（busy()：waiting.length >= MAX_QUEUE=50）；
 *   ② 429 响应体含明确文案（不得是空对象 / 裸 busy 标志）；
 *   ③ 429 不算「判定失败」：状态码是 4xx（不是 5xx），响应体不含判定结论字段（ok/level/passed）。
 *
 * 隔离：自建临时实例（独立数据目录、独立端口），避免把泳道常驻服务的判卷队列占满；
 *      测完即销毁该临时实例。
 * 运行：node qa-api-judge-backpressure.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pickFreePort, killTree } from './_kit.mjs';

const A = makeAsserter();
const SCRATCH = path.join(LANE_ROOT, 'scratch', 'backpressure');
const DATA_DIR = path.join(SCRATCH, 'data');
const PREFERRED_PORT = Number(process.env.C5_QA_BACKPRESSURE_PORT || 6008);
const PORT = await pickFreePort(PREFERRED_PORT);
const BASE_TMP = `http://localhost:${PORT}`;
const SERVER_DIR = path.join(LANE_ROOT, 'server');
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
console.log(`[qa-api-judge-backpressure] 临时实例：${BASE_TMP}（期望端口 ${PREFERRED_PORT}${PORT !== PREFERRED_PORT ? `，已被占用，改用 ${PORT}` : ''}）`);

if (fs.existsSync(SCRATCH)) fs.rmSync(SCRATCH, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

let child = null;
const logs = [];
const stop = () => killTree(child);
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });

child = spawn('node', ['index.js'], {
  cwd: SERVER_DIR,
  env: { ...process.env, PORT: String(PORT), C5_DATA_DIR: DATA_DIR, C5_CONTENT_DIR: CONTENT, C5_LEAN_WORKERS: '0' },
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
});
child.stdout.on('data', d => logs.push(String(d)));
child.stderr.on('data', d => logs.push(String(d)));

const call = async (method, p, body, timeoutMs = 15000) => {
  const headers = { 'Content-Type': 'application/json', Cookie: `learner=${crypto.randomUUID()}` };
  try {
    const r = await fetch(`${BASE_TMP}${p}`, {
      method, headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const txt = await r.text();
    let parsed = null, isJson = false;
    try { parsed = JSON.parse(txt); isJson = true; } catch { /* 非 JSON */ }
    return { status: r.status, ct: r.headers.get('content-type') || '', txt, body: parsed, isJson, aborted: false };
  } catch (e) {
    /* 排队中的请求在客户端侧超时（服务端仍在编译）：记为未响应，不参与 429 统计 */
    return { status: 0, ct: '', txt: String(e && e.message), body: null, isJson: false, aborted: true };
  }
};

let started = false;
for (let i = 0; i < 120; i++) {
  if (child.exitCode !== null) break;
  try { const h = await call('GET', '/api/health'); if (h.status === 200) { started = true; break; } } catch { /* retry */ }
  await new Promise(r => setTimeout(r, 500));
}
A.ok('背压测试用临时实例可启动（隔离数据目录，不占用泳道常驻服务）',
  started && child.exitCode === null,
  `started=${started} childExit=${child.exitCode} 端口=${PORT}；日志：${logs.slice(-8).join('')}`);
if (!started) { stop(); A.finish(); }

/* 取一个真实 taskKey（view 路由需要） */
const outline = (await call('GET', '/api/outline')).body;
const stepId = outline?.chapters?.[0]?.entries?.[0]?.steps?.[0]?.id;
const taskKey = 't-' + key8(stepId);

/* ---------------- 1. 打满判卷队列 ----------------
   每条请求用**互不相同的代码**（避免命中编译缓存而不入队）。
   客户端侧给 15 s 超时：排队中的请求不会在客户端等到编译完成（服务端仍在编译），
   但**立即返回的 429** 一定在超时前拿到 —— 这正是本用例要观察的。 */
const BURST = 70;
const judgeReqs = [];
for (let i = 0; i < BURST; i++) {
  judgeReqs.push(call('POST', '/api/judge', { code: `-- qa backpressure ${i}\nexample : 1 = 1 := by rfl` }));
}
/* 等队列被填满后再打 review，保证 review 也落在背压窗口内 */
await new Promise(r => setTimeout(r, 1500));
const reviewReqs = [];
for (let i = 0; i < 10; i++) {
  reviewReqs.push(call('POST', '/api/view/review', { taskKey, code: `-- qa backpressure review ${i}\nexample : 1 = 1 := by rfl` }));
}
const [judgeResults, reviewResults] = await Promise.all([Promise.all(judgeReqs), Promise.all(reviewReqs)]);

const j429 = judgeResults.filter(r => r.status === 429);
const vj429 = judgeResults.filter(r => r.status === 429);
const rv429 = reviewResults.filter(r => r.status === 429);
console.log(`[背压] /api/judge ${BURST} 并发 → 状态分布 ${JSON.stringify(judgeResults.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}))}`);
console.log(`[背压] /api/view/review ${reviewReqs.length} 并发 → 状态分布 ${JSON.stringify(reviewResults.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}))}`);
console.log(`[背压] 429 样本：${JSON.stringify(j429[0]?.body)} ｜ review 429 样本：${JSON.stringify(rv429[0]?.body)}`);

/* ---------------- 2. 断言 ---------------- */
A.ok('判卷队列打满时返回 429（背压生效）',
  j429.length > 0,
  `429 计数 ${j429.length}；状态分布 ${JSON.stringify(judgeResults.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}))}`);

const msg429 = j429.filter(r => typeof r.body?.error === 'string' && r.body.error.trim() !== '');
A.ok('429 响应体含明确文案（error 字段非空）',
  msg429.length === j429.length && j429.length > 0,
  `含文案 ${msg429.length}/${j429.length}；样本 ${JSON.stringify(j429[0]?.body)}`);

const verdictLeak = j429.filter(r => r.body && ('ok' in r.body || 'level' in r.body || 'passed' in r.body || 'diagnostics' in r.body));
A.ok('429 不算判定失败（响应体不含判定结论字段，状态码为 4xx）',
  verdictLeak.length === 0 && j429.every(r => r.status >= 400 && r.status < 500),
  `泄漏判定结论的 429：${verdictLeak.length}；状态 ${[...new Set(j429.map(r => r.status))].join(',')}`);

A.ok('/api/view/review 的 429 响应体含明确文案（不得只有裸 busy 标志）',
  rv429.length > 0 && rv429.every(r => typeof r.body?.error === 'string' && r.body.error.trim() !== ''),
  `review 429 计数 ${rv429.length}；样本 ${JSON.stringify(rv429[0]?.body)}`);

A.ok('/api/view/review 的 429 不得被误读为判定结论（无 ok/level/passed）',
  rv429.every(r => !(r.body && ('ok' in r.body || 'level' in r.body || 'passed' in r.body))),
  `样本 ${JSON.stringify(rv429[0]?.body)}`);

dumpEvidence('qa-api-judge-backpressure.json', {
  generatedAt: new Date().toISOString(),
  tempBase: BASE_TMP, preferredPort: PREFERRED_PORT, port: PORT, burst: BURST,
  judgeStatus: judgeResults.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}),
  reviewStatus: reviewResults.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}),
  judge429Sample: j429.slice(0, 3).map(r => r.body),
  review429Sample: rv429.slice(0, 3).map(r => r.body),
  serverLog: logs.join('').slice(-3000)
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-judge-backpressure.json')).replace(/\\/g, '/')}`);

stop();
await new Promise(r => setTimeout(r, 500));
A.finish();
