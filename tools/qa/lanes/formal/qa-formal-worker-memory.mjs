/* qa-formal-worker-memory.mjs —— QA-04-formal-002 防回归哨兵：突发并发判卷下 worker 内存有界
 *
 * 背景（round-04，QA-04-formal-002 [P0]）：
 *   常驻 Lean worker 在**突发负载 + 超时重启**下工作集峰值曾到 15–18 GB（单 worker 吃掉
 *   全机 55% 内存），挤爆整机 commit charge ⇒ 连带触发 olean 读失败（QA-04-formal-001 的成因）。
 *   串行平稳负载下 3.3–4.8 GB 不增长 ⇒ 不是泄漏，是「突发 + 重启放大」。
 *
 * 方法（对泳道正式服务 6222，C5_LEAN_WORKERS=1）：
 *   ① 等工作池 ready（1 个 lean --server）；
 *   ② 并发突发：3 波 × 8 路并发 POST /api/judge（每路**互不相同**的平凡证明 ⇒
 *      绕开结果缓存，保证真的触发编译）；
 *   ③ 全程每 2 s 采样：泳道服务进程树内的全部 lean.exe 工作集（Win32_Process）、
 *      空闲物理内存、commit charge；
 *   ④ 突发结束后继续采样 30 s 观察回落。
 *
 * 断言（阈值依据）：
 *   ① 单 worker 峰值 ≤ 6144 MB —— QA-04-formal-002 实测曾到 15 GB；稳态预期 2.3–3.3 GB，
 *      round-04 串行实测 3.3–4.8 GB ⇒ 6 GB 给约 2 倍余量（任务口径）；
 *   ② 突发结束后 30 s 内回落到 ≤ 5120 MB（稳态）；
 *   ③ 不出现 ≥2 个并存 lean --server（配置 1 worker；重启放大=旧 worker 未退新 worker 已起）；
 *   ④ 全部判卷请求 200 且 ok=true（突发用例本身必须正确）。
 *
 * 自保（本泳道是内存大户，优先保机器）：
 *   · 起跑前空闲物理内存 < 3072 MB ⇒ 记 BLOCKED，不发并发；
 *   · 突发中空闲 < 2048 MB ⇒ 立即停止后续波次（在途请求自然收敛），照常采样并出证据。
 *
 * 运行：node qa-formal-worker-memory.mjs（需泳道服务已启动）
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-worker-memory] 泳道服务：${BASE}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- 阈值 ---------------- */
const PEAK_LIMIT_MB = 6144;    /* ① 单 worker 峰值上限（QA-04-formal-002 曾到 15 GB） */
const SETTLE_LIMIT_MB = 5120;  /* ② 突发后 30 s 稳态上限 */
const SETTLE_WINDOW_MS = 30000;
const MAX_SERVERS = 1;         /* ③ C5_LEAN_WORKERS=1 ⇒ 任何时刻至多 1 个 lean --server */
const PRE_FREE_MIN_MB = 3072;  /* 起跑前置：空闲物理内存下限 */
const ABORT_FREE_MB = 2048;    /* 突发中止线 */
const SAMPLE_INTERVAL_MS = 2000;
const WAVES = 3;
const CONCURRENCY = 8;

/* ---------------- 泳道服务 PID（归属判定用） ---------------- */
let LANE_PORT = 6222;
try { LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port; } catch { }
const lanePid = (() => {
  try { return Number(String(fs.readFileSync(path.join(LANE_ROOT, 'logs', 'server.pid'), 'utf8')).trim()); } catch { return null; }
})();

/* ---------------- 采样器：一次 PowerShell 取 全进程表 + 内存 ---------------- */
const SAMPLE_PS = `$ErrorActionPreference='SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$procs = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,@{n='WS';e={[math]::Round($_.WorkingSetSize/1MB,1)}}
[ordered]@{
  freeMB   = [math]::Round($os.FreePhysicalMemory/1024)
  commitLimitMB = [math]::Round($os.TotalVirtualMemorySize/1024)
  commitFreeMB  = [math]::Round($os.FreeVirtualMemory/1024)
  procs    = @($procs)
} | ConvertTo-Json -Depth 3 -Compress`;

function sampleOnce() {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', SAMPLE_PS], { encoding: 'utf8', windowsHide: true, timeout: 45000 });
  let j = null;
  try { j = JSON.parse(String(r.stdout || '')); } catch { }
  if (!j || !Array.isArray(j.procs)) return null;
  const map = new Map();
  for (const p of j.procs) map.set(Number(p.ProcessId), p);
  /* 祖先链：pid 是否是泳道服务的后代 */
  const isDescendant = pid => {
    let cur = map.get(pid); let hops = 0;
    while (cur && hops++ < 16) {
      if (Number(cur.ProcessId) === lanePid) return true;
      cur = map.get(Number(cur.ParentProcessId));
    }
    return false;
  };
  const leans = { server: [], worker: [], other: [] };
  let unattr = [];
  for (const p of j.procs) {
    if (String(p.Name || '').toLowerCase() !== 'lean.exe') continue;
    const cmd = String(p.CommandLine || '');
    const bucket = /--server/i.test(cmd) ? leans.server : /--worker/i.test(cmd) ? leans.worker : leans.other;
    bucket.push({ pid: Number(p.ProcessId), ws: Number(p.WS) || 0, cmd: cmd.slice(0, 120) });
    if (!lanePid || !isDescendant(Number(p.ProcessId))) unattr.push({ pid: Number(p.ProcessId), ws: Number(p.WS) || 0 });
  }
  const all = [...leans.server, ...leans.worker, ...leans.other];
  const sumWS = all.reduce((s, p) => s + p.ws, 0);
  return {
    t: Date.now(),
    freeMB: Number(j.freeMB) || 0,
    commitPct: j.commitLimitMB ? Math.round(100 * (1 - j.commitFreeMB / j.commitLimitMB)) : null,
    sumWS, servers: leans.server.length, workers: leans.worker.length, others: leans.other.length,
    procs: all, unattr,
  };
}

/* ---------------- 前置：服务在、池 ready、内存够 ---------------- */
let health = null;
try { health = await fetch(`${BASE}/api/health`).then(r => r.json()); } catch { }
A.ok('前置：泳道服务必须在线（/api/health 可达）', !!health?.ok, `BASE=${BASE}`);
if (!health?.ok) { dumpEvidence('qa-formal-worker-memory.json', { blocked: 'server-down', at: new Date().toISOString() }); A.finish(); }

{
  const t0 = Date.now(); let c = null;
  while (Date.now() - t0 < 180000) {
    try { c = (await fetch(`${BASE}/api/health`).then(r => r.json()))?.compiler; } catch { }
    if (c && c.poolReady >= 1 && c.mode === 'lsp') break;
    await sleep(3000);
  }
  console.log(`  工作池就绪等待：${Date.now() - t0}ms ⇒ mode=${c?.mode} poolReady=${c?.poolReady} workers=${JSON.stringify(c?.workers)}`);
  A.ok('前置：工作池必须就绪（mode=lsp 且 poolReady≥1，冷启 ≤180s）',
    c?.mode === 'lsp' && Number(c?.poolReady) >= 1,
    `实际 mode=${c?.mode} poolReady=${c?.poolReady} poolAlive=${c?.poolAlive} workers=${JSON.stringify(c?.workers)}`);
}
A.ok(`前置：必须读到泳道服务 PID（归属判定）`, Number.isFinite(lanePid) && lanePid > 0, `server.pid=${lanePid}`);

const pre = sampleOnce();
A.ok(`前置：采样器必须工作（能取到进程表）`, !!pre, pre ? undefined : 'PowerShell 采样失败');
if (pre) console.log(`  基线采样：lean树 ${pre.sumWS}MB（server×${pre.servers} worker×${pre.workers}）空闲 ${pre.freeMB}MB commit ${pre.commitPct}%`);

/* BLOCKED：内存不足自保 */
if (!pre || pre.freeMB < PRE_FREE_MIN_MB) {
  A.ok(`BLOCKED / 起跑前空闲物理内存 ≥ ${PRE_FREE_MIN_MB}MB（自保优先，不发并发突发）`, false,
    `实际空闲 ${pre?.freeMB ?? '?'}MB`);
  dumpEvidence('qa-formal-worker-memory.json', { blocked: 'low-memory', baseline: pre, at: new Date().toISOString() });
  A.finish();
}

/* ---------------- 采样循环（突发期间 + 回落窗口） ---------------- */
const samples = [];
let stopSampling = false;
let abortBurst = false;
const sampler = (async () => {
  while (!stopSampling) {
    const s = sampleOnce();
    if (s) {
      samples.push(s);
      if (s.freeMB < ABORT_FREE_MB) { abortBurst = true; }
      console.log(`    [t+${String(Math.round((s.t - samples[0].t) / 1000)).padStart(3)}s] lean树 ${String(s.sumWS).padStart(5)}MB (srv×${s.servers} wrk×${s.workers}) 空闲 ${s.freeMB}MB commit ${s.commitPct}%`);
    }
    await sleep(SAMPLE_INTERVAL_MS);
  }
})();

/* ---------------- 并发突发：3 波 × 8 路（互不相同的平凡证明 ⇒ 绕开结果缓存） ---------------- */
const codeOf = i => `example : (${i} : ℂ) + ${i} = ${2 * i} := by norm_num`;
async function judge(code, timeoutMs = 300000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(`${BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }), signal: ac.signal,
    });
    const body = await r.json();
    return { code, status: r.status, ok: body?.ok, ms: body?.ms ?? null, error: body?.error };
  } catch (e) {
    return { code, status: 0, ok: null, ms: null, error: String(e?.message || e) };
  } finally { clearTimeout(timer); }
}

const burstResults = [];
let seq = 0;
const burstStart = Date.now();
for (let w = 0; w < WAVES && !abortBurst; w++) {
  const wave = Array.from({ length: CONCURRENCY }, () => judge(codeOf(++seq)));
  const done = await Promise.allSettled(wave);
  for (const d of done) if (d.status === 'fulfilled') burstResults.push(d.value);
  console.log(`  第 ${w + 1}/${WAVES} 波完成（累计 ${burstResults.length} 路）${abortBurst ? '—— 空闲内存触底，中止后续波次' : ''}`);
}
const burstEnd = Date.now();

/* 回落窗口：继续采样 30 s */
await sleep(SETTLE_WINDOW_MS);
stopSampling = true;
await sampler;

/* ---------------- 断言 ---------------- */
const real = samples.filter(s => !abortBurst || s.t <= burstEnd + SETTLE_WINDOW_MS);
const peak = real.reduce((a, b) => (b.sumWS > a.sumWS ? b : a), real[0] || { sumWS: 0 });
const maxServers = Math.max(0, ...real.map(s => s.servers));
const finalS = real[real.length - 1] || { sumWS: 0, freeMB: 0 };
const minFree = Math.min(...real.map(s => s.freeMB));

console.log(`  汇总：峰值 ${peak.sumWS}MB @t+${Math.round((peak.t - burstStart) / 1000)}s（srv×${peak.servers} wrk×${peak.workers}）；突发 ${burstEnd - burstStart}ms；回落末值 ${finalS.sumWS}MB；采样 ${real.length} 点；突发中最低空闲 ${minFree}MB`);

A.ok(`QA-04-formal-002 / 单 worker 峰值 ≤ ${PEAK_LIMIT_MB}MB（含其 --worker 子进程；曾实测 15 GB ⇒ 红即复现）`,
  peak.sumWS <= PEAK_LIMIT_MB, `实际峰值 ${peak.sumWS}MB（server×${peak.servers} worker×${peak.workers}），峰值时刻进程：${JSON.stringify(peak.procs?.map(p => ({ pid: p.pid, ws: p.ws })) ?? [])}`);
A.ok(`QA-04-formal-002 / 突发结束后 ${SETTLE_WINDOW_MS / 1000}s 内回落到 ≤ ${SETTLE_LIMIT_MB}MB`,
  finalS.sumWS <= SETTLE_LIMIT_MB, `实际末值 ${finalS.sumWS}MB（末点空闲 ${finalS.freeMB}MB）`);
A.ok(`QA-04-formal-002 / 不出现 >${MAX_SERVERS} 个并存 lean --server（重启放大 ⇒ 旧 worker 未退出新 worker 已起）`,
  maxServers <= MAX_SERVERS, `实际全程最大 server 数 ${maxServers}（C5_LEAN_WORKERS=1）`);
const bad = burstResults.filter(r => r.status !== 200 || r.ok !== true);
A.ok(`突发判卷全部正确（${WAVES} 波 × ${CONCURRENCY} 路平凡证明 ⇒ 200 且 ok=true；代码互不相同以绕开缓存）`,
  burstResults.length === WAVES * CONCURRENCY && bad.length === 0,
  `完成 ${burstResults.length}/${WAVES * CONCURRENCY}；异常 ${JSON.stringify(bad.slice(0, 3))}`);
if (abortBurst) {
  A.ok(`BLOCKED / 突发中空闲物理内存跌破 ${ABORT_FREE_MB}MB，已提前中止（自保优先）`, false,
    `突发中最低空闲 ${minFree}MB；已完成 ${burstResults.length} 路`);
}
const attr = samples.filter(s => (s.unattr || []).length > 0);
A.ok('采样全程未发现「不隶属泳道服务」的游离 lean 进程（harness 孤儿池红线）',
  attr.length === 0, `出现游离 lean 的采样点 ${attr.length} 个：${JSON.stringify((attr[0]?.unattr || []).slice(0, 3))}`);

dumpEvidence('qa-formal-worker-memory.json', {
  lane: 'formal', script: 'qa-formal-worker-memory.mjs', base: BASE, lanePid,
  generatedAt: new Date().toISOString(),
  thresholds: { PEAK_LIMIT_MB, SETTLE_LIMIT_MB, SETTLE_WINDOW_MS, MAX_SERVERS, PRE_FREE_MIN_MB, ABORT_FREE_MB },
  burst: { waves: WAVES, concurrency: CONCURRENCY, uniqueCodes: seq, startIso: new Date(burstStart).toISOString(), wallMs: burstEnd - burstStart, aborted: abortBurst, results: burstResults },
  summary: {
    peakWS_MB: peak.sumWS, peakAtOffsetMs: peak.t - burstStart, peakProcs: peak.procs,
    maxServers, finalWS_MB: finalS.sumWS, minFreeMB: minFree, samples: real.length,
    burstMs: burstEnd - burstStart,
  },
  /* QA-04-formal-002 现场数据：完整采样曲线 */
  samples: real.map(s => ({ offMs: s.t - burstStart, freeMB: s.freeMB, commitPct: s.commitPct, sumWS_MB: s.sumWS, servers: s.servers, workers: s.workers })),
});
A.finish();
