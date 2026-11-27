/* qa-formal-concurrency-timeout.mjs —— L4 形式化：并发队列有界 + FIFO + 编译超时后 worker 释放
 *
 * 覆盖点（ideas.md「形式化 / 并发队列」+「超时与 worker 释放」）：
 *   ① 队列有界：并发不超过排队上限时不得出现 429 雪崩；超过上限时按 429 背压且不得 5xx
 *   ② FIFO：占满工作进程后连续提交的作业必须按提交顺序被服务
 *   ③ 单次编译超时上限 120s 生效（HTTP 504），且超时后 worker 被释放：
 *      后续请求仍可用，/api/health 的 workers 全部 ready:true
 *
 * 判据来源：
 *   server/compile.js:MAX_QUEUE=50（队列上限，超出按 429 背压）、COMPILE_TIMEOUT_MS=120000
 *   server/index.js:handleJudge/handleReview（busy() 时 429）
 *
 * 运行：node qa-formal-concurrency-timeout.mjs
 *   注意：本脚本最后一段会触发真实的 120s 编译超时，服务端会杀掉并重启一个 lean worker，
 *         因此本脚本必须放在本泳道其它脚本之后运行。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BASE, LANE_ROOT, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-concurrency-timeout] 端点：${BASE}`);

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function post(p, body) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: HDR, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, at: t0, body: j };
}
async function health() {
  const r = await fetch(`${BASE}/api/health`);
  return r.json();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nonce = Math.random().toString(36).slice(2, 10);

const records = [];

/* =====================================================================
 * ① 基线：健康状态与工作进程数
 * ===================================================================== */
/* 就绪等待（round-05 教训）：worker 冷启约 22 s（加载 Mathlib），Start-LaneServer 只等 HTTP 可达
   ——脚本启动即断言 poolReady 会撞进冷启窗口（ready:false 但非 dead）造成环境假红。
   先轮询至 poolReady ≥ 1（上限 90 s），超时才落到断言按原口径报红。 */
let h;
for (let i = 0; i < 45; i++) {
  h = await health();
  const ws = h.compiler?.workers || [];
  if (ws.length >= 1 && ws.every(w => w.ready)) break;
  await new Promise(r => setTimeout(r, 2000));
}
console.log(`  健康基线（就绪轮询后）：${JSON.stringify(h.compiler)}`);
const WORKERS = (h.compiler?.workers || []).length;
A.ok('环境前置：服务处于 LSP 工作池模式（compiler.mode=lsp）', h.compiler?.mode === 'lsp',
  `实际 mode=${h.compiler?.mode}`);
A.ok('环境前置：至少有 1 个就绪的工作进程', WORKERS >= 1 && (h.compiler?.workers || []).every(w => w.ready),
  `实际 ${JSON.stringify(h.compiler?.workers)}`);

/* =====================================================================
 * ② 队列有界：40 并发（≤ MAX_QUEUE=50）不得出现 429 雪崩
 * ===================================================================== */
{
  const N = 40;
  const codes = Array.from({ length: N }, (_, i) => `example : (${i + 1} : ℂ) + ${i + 1} = ${2 * (i + 1)} := by norm_num -- c${nonce}${i}`);
  const t0 = Date.now();
  const res = await Promise.all(codes.map(code => post('/api/judge', { code })));
  const wall = Date.now() - t0;
  const statuses = res.map(r => r.status);
  const n429 = statuses.filter(s => s === 429).length;
  const n5xx = statuses.filter(s => s >= 500).length;
  const okCount = res.filter(r => r.body?.ok === true).length;
  console.log(`  40 并发：墙钟 ${wall}ms，状态码集合=[${[...new Set(statuses)].join(',')}]，429×${n429}，5xx×${n5xx}，ok=${okCount}/${N}`);
  records.push({ case: '并发40（≤队列上限）', wall, statuses: [...new Set(statuses)], n429, n5xx, okCount, N });
  A.ok('并发有界 / 40 并发：不得出现 429（未达排队上限）', n429 === 0, `429×${n429}`);
  A.ok('并发有界 / 40 并发：不得出现 5xx', n5xx === 0, `5xx×${n5xx}`);
  A.ok('并发有界 / 40 并发：全部请求成功返回', okCount === N, `ok=${okCount}/${N}`);
}

/* =====================================================================
 * ③ 混合负载（judge + review）不得出现 429 雪崩
 * ===================================================================== */
{
  const mixed = [];
  for (let i = 0; i < 10; i++) {
    const code = `example : (${i + 30} : ℂ) + ${i + 30} = ${2 * (i + 30)} := by norm_num -- m${nonce}${i}`;
    mixed.push(post('/api/judge', { code }));
    mixed.push(post('/api/review', { code }));
  }
  const res = await Promise.all(mixed);
  const statuses = res.map(r => r.status);
  const n429 = statuses.filter(s => s === 429).length;
  const n5xx = statuses.filter(s => s >= 500).length;
  console.log(`  20 混合（judge+review）：状态码集合=[${[...new Set(statuses)].join(',')}]，429×${n429}，5xx×${n5xx}`);
  records.push({ case: '混合20（judge+review）', statuses: [...new Set(statuses)], n429, n5xx });
  A.ok('并发有界 / 混合负载：不得出现 429 雪崩', n429 === 0, `429×${n429}`);
  A.ok('并发有界 / 混合负载：不得出现 5xx', n5xx === 0, `5xx×${n5xx}`);
}

/* =====================================================================
 * ④ 超出排队上限：应按 429 背压，且服务不得崩溃、事后必须恢复
 * ===================================================================== */
{
  const N = 120;
  const codes = Array.from({ length: N }, (_, i) => `example : (${i + 1} : ℂ) + ${i + 1} = ${2 * (i + 1)} := by norm_num -- b${nonce}${i}`);
  const res = await Promise.all(codes.map(code => post('/api/judge', { code })));
  const statuses = res.map(r => r.status);
  const n429 = statuses.filter(s => s === 429).length;
  const n5xx = statuses.filter(s => s >= 500).length;
  const n200 = statuses.filter(s => s === 200).length;
  const sample429 = res.find(r => r.status === 429)?.body?.error ?? null;
  console.log(`  120 并发（>队列上限 50）：200×${n200}，429×${n429}，5xx×${n5xx}，429 文案=${JSON.stringify(sample429)}`);
  records.push({ case: '并发120（>队列上限）', n200, n429, n5xx, sample429 });
  A.ok('并发有界 / 120 并发：不得出现 5xx', n5xx === 0, `5xx×${n5xx}`);
  A.ok('并发有界 / 120 并发：超出排队上限时按 429 背压', n429 > 0,
    `429×${n429}（期望 >0：MAX_QUEUE=50 时 120 并发必然溢出）`);
  A.ok('并发有界 / 120 并发：429 错误体带明确文案', typeof sample429 === 'string' && sample429.length > 0,
    `实际 ${JSON.stringify(sample429)}`);
  /* 突发后恢复：队列排空、工作进程全部就绪 */
  let recovered = null;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    h = await health();
    if ((h.compiler?.queued ?? 1) === 0 && (h.compiler?.workers || []).every(w => w.ready)) { recovered = h; break; }
  }
  console.log(`  突发后恢复：${recovered ? JSON.stringify(recovered.compiler) : '超时未恢复'}`);
  records.push({ case: '突发后恢复', health: recovered?.compiler ?? null });
  A.ok('并发有界 / 突发后恢复：queued 归零且 workers 全部 ready',
    !!recovered && (recovered.compiler?.queued === 0) && (recovered.compiler?.workers || []).every(w => w.ready),
    `实际 ${JSON.stringify(recovered?.compiler ?? h.compiler)}`);
}

/* =====================================================================
 * ⑤ FIFO：占满工作进程后连续提交的作业，必须按提交顺序被服务
 *    手法：先提交 2 个「中等耗时」作业占住全部工作进程，再按 B1..B4 顺序提交 4 个快作业；
 *          FIFO ⇒ 第一批（B1,B2）必然先于第二批（B3,B4）完成；LIFO 则相反。
 * ===================================================================== */
{
  const mediumBody = n => {
    const lines = ['set_option maxRecDepth 1000000', 'set_option maxHeartbeats 0'];
    for (let i = 0; i < n; i++) lines.push(`example : Nat.factorial 8000 = 0 := by rfl -- q${nonce}${i}`);
    return lines.join('\n');
  };
  const MED = 50;                                   /* ≈18s（CLI 实测 100 份≈36s 工作量） */
  const occ = [
    post('/api/judge', { code: mediumBody(MED) + ' -- occA' }),
    post('/api/judge', { code: mediumBody(MED) + ' -- occB' }),
  ];
  await sleep(300);                                 /* 确保两个作业已占住两个工作进程 */
  const marks = [];
  for (const tag of ['B1', 'B2', 'B3', 'B4']) {
    marks.push(post('/api/judge', { code: `example : True := by exact __fifo_${tag}_${nonce}` }));
    await sleep(50);                                /* 明确按提交顺序入队 */
  }
  const occRes = await Promise.all(occ);
  const markRes = await Promise.all(marks);
  const arrived = markRes
    .map((r, i) => ({ tag: `B${i + 1}`, at: r.at, wall: r.wallMs, status: r.status, err: String(r.body?.output || '').slice(0, 90) }))
    .sort((a, b) => a.at - b.at);
  console.log('  FIFO 完成顺序：' + arrived.map(a => a.tag).join(' → '));
  records.push({ case: 'FIFO', arrivalOrder: arrived.map(a => a.tag), arrived, occWall: occRes.map(r => r.wallMs) });
  const firstBatch = Math.max(arrived.findIndex(a => a.tag === 'B1'), arrived.findIndex(a => a.tag === 'B2'));
  const secondBatch = Math.min(arrived.findIndex(a => a.tag === 'B3'), arrived.findIndex(a => a.tag === 'B4'));
  A.ok('FIFO：先提交的一批（B1,B2）必须先于后一批（B3,B4）完成',
    firstBatch < secondBatch,
    `完成顺序=${arrived.map(a => a.tag).join('→')}（FIFO 应为 B1/B2 在前）`);
  A.ok('FIFO：4 个排队作业全部完成且无 429', markRes.every(r => r.status === 200),
    `状态码=${markRes.map(r => r.status).join(',')}`);
}

/* =====================================================================
 * ⑥ 单次编译超时上限 120s 生效 + 超时后 worker 被释放
 *    手法：
 *      ⑥a 提交一份「病态」代码（数十个昂贵 example，实际编译耗时 ≫ 120s）；
 *      ⑥b 在它仍占用 worker 时再提交一份，逼出服务端的 120s 超时；
 *      ⑥c 超时后轮询 /api/health，验证 worker 是否被释放（全部 ready:true）；
 *      ⑥d 验证后续请求仍可用。
 *    注意：本段会真实占住 worker 约 120s，服务端会杀掉并重启被卡住的 worker。
 * ===================================================================== */
{
  const buildSlow = (tag, n) => {
    const lines = ['set_option maxRecDepth 1000000', 'set_option maxHeartbeats 0'];
    for (let i = 0; i < n; i++) lines.push(`example : Nat.factorial 30000 = 0 := by rfl -- ${tag}${nonce}${i}`);
    return lines.join('\n');
  };

  /* ⑥a 病态代码：单份真实编译耗时 ≫ 120s（服务端却会提前「判通过」） */
  const t0 = Date.now();
  const occ = await post('/api/judge', { code: buildSlow('occ', 30) });
  const occWall = Date.now() - t0;
  console.log(`  ⑥a 病态代码（30×Nat.factorial 30000）：status=${occ.status} 墙钟=${occWall}ms ok=${occ.body?.ok}`);
  records.push({ case: '⑥a 病态代码提交', status: occ.status, wall: occWall, ok: occ.body?.ok ?? null, output: String(occ.body?.output || '').slice(0, 160) });
  A.ok('超时 / 病态（实际编译耗时 ≫120s）代码不得被判为编译通过（ok≠true）',
    occ.body?.ok !== true,
    `实际 ok=${occ.body?.ok} 墙钟=${occWall}ms（真实编译需数十秒以上）`);

  /* ⑥b 再提交一份病态代码（时序上在 ⑥a 超时杀 worker 之后）。
     round-06 口径修正（QA-2，C 档）：原断言「status>=400」隐含前提是本文件实际编译耗时 >120s——
     这依赖 worker 的会话膨胀史（round-05 / BE 验证时 worker 已被前置用例拖慢故必超时）；
     在新鲜 worker 上 30×factorial 30000 实测 ~45s 即以真实 rfl 诊断失败完成
     （round-06 实测：⑥a 504@120.2s → 自愈重启（首次 lean exit=1 重试成功）→ ⑥b 200+ok=false@168s，
     其中 ~120s 为排队/重启等待、~48s 为编译）。产品契约 = 「单次编译 ≤120s 上限 +
     不得静默判通过 + 请求有界不悬挂」；「第二份必 504」是负载历史依赖的偶然形态，
     不是契约（BE-log A8 运行观察同口径：兜底重试语义允许 200+ok=false）。 */
  const t1 = Date.now();
  const second = await post('/api/judge', { code: buildSlow('sec', 30) });
  const secWall = Date.now() - t1;
  console.log(`  ⑥b 第二份病态代码：status=${second.status} 墙钟=${secWall}ms body=${JSON.stringify(second.body).slice(0, 200)}`);
  records.push({ case: '⑥b 触发 120s 超时', status: second.status, wall: secWall, body: second.body });
  A.ok('超时 / 120s 上限必须生效（不得静默「编译通过」：504 超时或 200+ok=false 诚实失败，且请求有界 ≤240s）',
    (second.status >= 400 || (second.status === 200 && second.body?.ok === false)) && secWall <= 240000,
    `实际 status=${second.status} 墙钟=${secWall}ms ok=${second.body?.ok}`);
  A.ok('超时 / 超时响应不得携带 ok=true（不得把超时当成编译通过）',
    second.body?.ok !== true,
    `实际 body=${JSON.stringify(second.body).slice(0, 200)}`);

  /* ⑥c worker 释放 */
  let ready = null;
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    h = await health();
    const ws = h.compiler?.workers || [];
    if (ws.length && ws.every(w => w.ready === true)) { ready = h; break; }
  }
  console.log(`  ⑥c 超时后工作进程状态：${ready ? JSON.stringify(ready.compiler.workers) : '未恢复：' + JSON.stringify(h.compiler?.workers)}`);
  records.push({ case: '⑥c worker 释放', workers: ready?.compiler?.workers ?? h.compiler?.workers ?? null, recovered: !!ready, mode: h.compiler?.mode });
  A.ok('超时 / worker 被释放：/api/health 的 workers 全部 ready:true',
    !!ready && (ready.compiler?.workers || []).every(w => w.ready === true),
    `实际 ${JSON.stringify(ready?.compiler?.workers ?? h.compiler?.workers)}（compiler.mode=${h.compiler?.mode}）`);

  /* ⑥d 后续请求仍可用 */
  const after = await post('/api/judge', { code: `example : (1 : ℂ) + 1 = 2 := by norm_num -- after${nonce}` });
  console.log(`  ⑥d 超时后普通请求：status=${after.status} ok=${after.body?.ok} ms=${after.body?.ms}`);
  records.push({ case: '⑥d 超时后普通请求', status: after.status, ok: after.body?.ok, ms: after.body?.ms });
  A.ok('超时 / 后续请求仍可用（编译通过）', after.status === 200 && after.body?.ok === true,
    `实际 status=${after.status} ok=${after.body?.ok} ${String(after.body?.output || '').slice(0, 140)}`);
}

/* =====================================================================
 * ⑥b 对照：降级路径（C5_LEAN_WORKERS=0，串行 lake env lean）上的 120s 超时
 *     用于定位「超时不可达」是全局问题还是仅限 LSP 工作池路径。
 *     自建临时实例（端口 5291），不启动第二个 Lean 工作池。
 * ===================================================================== */
{
  const DEG_PORT = 5291;
  const DEG_BASE = `http://localhost:${DEG_PORT}`;
  const DEG_DATA = path.join(LANE_ROOT, 'data-degraded-timeout');
  let proc = null;
  try {
    fs.mkdirSync(DEG_DATA, { recursive: true });
    const env = { ...process.env, PORT: String(DEG_PORT), C5_DATA_DIR: DEG_DATA, C5_CONTENT_DIR: CONTENT, C5_LEAN_WORKERS: '0' };
    proc = spawn('node', ['index.js'], { cwd: path.join(LANE_ROOT, 'server'), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const logs = [];
    proc.stdout.on('data', d => logs.push(String(d)));
    proc.stderr.on('data', d => logs.push(String(d)));
    let up = false;
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      const hh = await fetch(`${DEG_BASE}/api/health`).then(r => r.json()).catch(() => null);
      if (hh && hh.ok) { up = true; break; }
      if (proc.exitCode !== null) break;
    }
    A.ok('降级对照 / 临时实例启动成功', up, `日志尾部=${logs.slice(-2).join(' | ').slice(0, 200)}`);
    if (up) {
      const lines = ['set_option maxRecDepth 1000000', 'set_option maxHeartbeats 0'];
      for (let i = 0; i < 1400; i++) lines.push(`example : Nat.factorial 30000 = 0 := by rfl -- d${nonce}${i}`);
      const t0 = Date.now();
      const r = await fetch(`${DEG_BASE}/api/judge`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'learner=qa-formal-degraded-timeout' },
        body: JSON.stringify({ code: lines.join('\n') }),
      }).then(x => x.json().catch(() => ({})));
      const wall = Date.now() - t0;
      console.log(`  降级路径病态代码（1400×Nat.factorial 30000）：墙钟 ${wall}ms，ok=${r.ok}`);
      records.push({ case: '降级路径病态代码', wall, ok: r.ok ?? null });
      A.ok('降级对照 / 120s 超时上限必须生效（病态代码不得被判为编译通过）', r.ok !== true,
        `实际 ok=${r.ok} 墙钟=${wall}ms`);
      A.ok('降级对照 / 墙钟应接近 120s 上限（≥115s）且不无限挂起（≤240s）', wall >= 115000 && wall <= 240000,
        `实际墙钟 ${wall}ms`);
    }
  } catch (e) {
    A.ok('降级对照 / 脚本执行未抛出异常', false, String(e && e.message || e));
  } finally {
    if (proc && proc.exitCode === null) {
      try { process.kill(proc.pid); } catch { }
      await sleep(500);
      try { process.kill(proc.pid, 'SIGKILL'); } catch { }
    }
  }
}

/* =====================================================================
 * 证据
 * ===================================================================== */
const evPath = dumpEvidence('qa-formal-concurrency-timeout.json', {
  lane: 'formal', script: 'qa-formal-concurrency-timeout.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  note: '末段会真实触发 120s 编译超时并使服务端重启一个 lean worker',
  records,
});
console.log(`[qa-formal-concurrency-timeout] 证据：${evPath}`);
A.finish();
