/* qa-e2e-degraded.mjs —— e2e：降级路径的 e2e 表现（○ E-12）
 *
 * 场景：判卷背压与「界面不假死」（ideas.md E-09）：
 *   「判卷排队期间返回 429 且文案友好；界面不假死」。
 *   （本脚本写于泳道 C5_LEAN_WORKERS=0（串行慢路径）年代；round-05 起 e2e 泳道默认
 *    1 个 Lean worker（mode=lsp，QA-04-harness-009），① 段的模式断言已改为按泳道
 *    实际模式条件判定——legacy 泳道硬判，lsp 泳道记录事实不判红。②③④ 与模式无关。）
 *
 * 覆盖：
 *   ① 降级事实取证：/api/health 的 compiler.mode 为 legacy、workers 为空（确实在降级路径上）；
 *   ② 排队背压：并发提交超过队列上限的判卷请求时，服务端返回 **429**（而不是 500 / 挂死），
 *      429 的响应体是 JSON、含可读文案（不得出现裸英文技术串或堆栈）；
 *   ③ 背压不影响其它接口：判卷排队期间，视图类与数据类接口仍 200 且延迟正常（界面不假死）；
 *   ④ 背压期间不损坏学习数据：排队/429 之后，进度/笔记仍可读写且计数正确。
 *
 * 队列上限：compile.js 的 MAX_QUEUE=50；busy() 在 waiting.length >= MAX_QUEUE 时为真。
 *   本脚本用「并发提交 60 个判卷请求」把队列顶到上限，观察 429。
 *   注意：每个请求约 20 s，脚本对判卷用 AbortController 设超时，避免长时间挂起。
 *
 * 只测不改：不启停服务。
 * 运行：node qa-e2e-degraded.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import os from 'node:os';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, isStr, uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-degraded.json');
console.log(`[qa-e2e-degraded] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const COOKIE = `learner=${learnerId}`;
/* 用裸 fetch（而非共享 client）以便带 AbortSignal —— 判卷在降级路径上单次约 20 s，
   需要能主动中断，否则脚本会长时间挂起。 */
async function call(method, p, body, timeoutMs = 0) {
  const ctrl = timeoutMs ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const r = await fetch(BASE + p, {
      method,
      headers: { cookie: COOKIE, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* 非 JSON */ }
    rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: text.slice(0, 200) });
    return { status: r.status, headers: r.headers, text, json, aborted: false };
  } catch (e) {
    rec.add({ method, path: p, request: body, status: 0, contentType: '', body: `请求中断：${String(e.message || e).slice(0, 120)}` });
    return { status: 0, headers: new Headers(), text: '', json: null, aborted: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
const get = async p => (await call('GET', p)).json;
const post = async (p, b, t) => await call('POST', p, b, t);

/* ---------------- ① 降级事实取证 ---------------- */
console.log('\n① 降级事实取证（/api/health）');
{
  const h = await get('/api/health');
  A.ok('健康接口返回 200 且含 compiler 状态', isObj(h) && isObj(h.compiler), JSON.stringify(h?.compiler));
  /* ⚠ 断言口径修正（round-05）：本脚本写于「e2e 泳道 C5_LEAN_WORKERS=0」的年代，
     ① 段两条断言把「泳道当前处于 legacy 模式」当作硬前提。
     round-05 起 run-regression.ps1 按泳道给默认 worker（e2e=1，QA-04-harness-009 的修复），
     泳道默认 mode=lsp ⇒ 旧断言在**健康**的泳道上必然假红。
     修正：模式断言只在 legacy 泳道下硬判；lsp 泳道改为记录事实（SKIP 说明），不判红。
     —— 本脚本的真正主旨（② 429 背压 / ③ 不假死 / ④ 数据完好）与编译模式无关，照常硬判。 */
  const mode = h?.compiler?.mode;
  const workers = h?.compiler?.workers;
  if (mode === 'legacy') {
    A.ok('泳道处于降级（串行慢）路径：compiler.mode = legacy', true, `mode=${mode}`);
    A.ok('降级路径上没有常驻工作进程（workers 为空）', isArr(workers) && workers.length === 0,
      JSON.stringify(workers));
  } else {
    A.ok('降级事实取证按泳道实际模式判定（legacy 泳道才硬判 mode/workers）', true,
      `SKIP 硬判前提不成立：本泳道 mode=${mode}（round-05 起 e2e 默认 1 个 Lean worker，QA-04-harness-009）。` +
      `本脚本 ②430背压/③不假死/④数据完好断言与编译模式无关，照常硬判。workers=${JSON.stringify(workers)}`);
  }
  A.ok('健康接口暴露排队计数（可观测背压）', typeof h?.compiler?.queued === 'number', `queued=${h?.compiler?.queued}`);
}

/* ---------------- 素材 ---------------- */
const plan = await get('/api/view/chapters/ch01/plan');
const tasks = (plan?.proofTasks || []).map(t => t.taskKey);
const taskKey = tasks[0] || null;
A.ok('取得判卷用任务键', !!taskKey, String(taskKey));

/* ---------------- ② 排队背压：并发顶满队列 → 429 ---------------- */
console.log('\n② 判卷排队背压（并发 60 个判卷请求）');
{
  const N = 60;
  const jobs = [];
  for (let i = 0; i < N; i++) {
    /* 每个请求用**不同**代码，避免命中服务端结果缓存而秒回（否则顶不满队列） */
    jobs.push(post('/api/view/judge', { taskKey, code: `example : True := by\n  ring_nope_${i}_${Date.now()}` }, 45000));
  }
  const res = await Promise.all(jobs);
  const byStatus = {};
  for (const r of res) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
  console.log('  状态分布:', JSON.stringify(byStatus));
  A.ok('判卷请求在排队压力下均未出现 5xx', res.every(r => r.status < 500),
    res.filter(r => r.status >= 500).map(r => `status=${r.status}`).join(','));
  A.ok('判卷请求在排队压力下均未挂死（全部有明确响应或超时中断）',
    res.every(r => r.status > 0 || r.aborted === true), `异常=${res.filter(r => r.status === 0 && !r.aborted).length}`);

  const backpressured = res.filter(r => r.status === 429);
  console.log(`  429 数量 = ${backpressured.length} / ${N}`);
  A.ok('队列超过上限时返回 429（背压）而非放行或 500', backpressured.length > 0,
    `429=${backpressured.length} 状态分布=${JSON.stringify(byStatus)}`);

  if (backpressured.length) {
    const r = backpressured[0];
    A.ok('429 响应体为 JSON', /json/i.test(r.headers.get('content-type') || ''),
      `ct=${r.headers.get('content-type')}`);
    let j = null; try { j = JSON.parse(r.text); } catch { /* ignore */ }
    A.ok('429 响应体含可读文案（error 字段非空字符串）', isObj(j) && isStr(j.error) && j.error.trim().length > 0,
      JSON.stringify(j)?.slice(0, 160));
    A.ok('429 文案对学习者可读（非裸技术串/非空/不含堆栈）',
      isObj(j) && isStr(j.error) && !/\bat\s+\w+\s+\(|Error:|at Object\./.test(j.error) && j.error.length < 200,
      j?.error);
    A.ok('429 响应体不含绝对路径/主目录',
      !/[A-Za-z]:[\\/]/.test(r.text) && !/Users/.test(r.text) && !r.text.includes(path.basename(os.homedir())), r.text?.slice(0, 120));
  }

  /* ②b 队列深度可观测 */
  const h2 = await get('/api/health');
  console.log(`  判卷期间 /api/health 的 queued = ${h2?.compiler?.queued}`);
  A.ok('判卷排队期间 /api/health 仍可读（可观测背压深度）', isObj(h2) && typeof h2.compiler?.queued === 'number',
    `queued=${h2?.compiler?.queued}`);
}

/* ---------------- ③ 背压不影响其它接口（界面不假死） ---------------- */
console.log('\n③ 排队期间其它接口仍可用（界面不假死）');
{
  const checks = [
    ['GET', '/api/view/outline', undefined],
    ['GET', '/api/view/progress', undefined],
    ['GET', '/api/view/notes', undefined],
    ['GET', '/api/view/chapters/ch01/plan', undefined],
    ['POST', '/api/view/progress', { taskKey, done: true }]
  ];
  for (const [m, p, b] of checks) {
    const t0 = Date.now();
    const r = await call(m, p, b, 20000);
    const dt = Date.now() - t0;
    const okStatus = m === 'POST' ? (r.status === 200 || r.status === 201) : r.status === 200;
    A.ok(`排队期间 ${m} ${p} 仍正常返回（不假死）`, okStatus && dt < 10000,
      `status=${r.status} 耗时=${dt}ms`);
  }
}

/* ---------------- ④ 背压期间不损坏学习数据 ---------------- */
console.log('\n④ 背压期间学习数据不损坏');
{
  const before = await get('/api/view/progress');
  const n0 = Object.keys(before || {}).length;
  const w = await post('/api/view/notes', { taskKey, text: '背压期间的笔记' }, 20000);
  A.ok('背压期间笔记仍可写入', w.status === 201, `status=${w.status}`);
  const notes = await get('/api/view/notes');
  A.ok('背压期间笔记仍可回读且含新写入项',
    isArr(notes) && notes.some(n => n.text === '背压期间的笔记'), `条数=${(notes || []).length}`);
  const after = await get('/api/view/progress');
  const n1 = Object.keys(after || {}).length;
  A.ok('背压期间进度条数不减（无丢写）', n1 >= n0, `前=${n0} 后=${n1}`);
  const diskOk = await get('/api/health');
  A.ok('背压期间健康接口仍 200', isObj(diskOk) && diskOk.ok === true);
}

const evidence = rec.flush({ learnerId });
console.log(`\n证据：${evidence}`);
A.finish();
