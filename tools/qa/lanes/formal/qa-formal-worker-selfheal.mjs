/* qa-formal-worker-selfheal.mjs —— M-03：工作进程自愈矩阵（崩溃 / 编译超时 / 手动 kill / 空闲 kill）
 *
 * 覆盖点（ideas.md round-03 ★ M-03）：
 *   四类故障注入后，≤30 s 内 worker 必须回到 ready:true；池规模（ready worker 数）不得缩减；
 *   连续 3 次故障后仍须满编；mode 不得因故障被永久钉在 legacy（若曾翻成 legacy，必须能翻回 lsp）。
 *
 * 与 round-02 的差异（QA-02-formal-003 的防回归）：
 *   round-02 只能在**泳道正式服务**上注入故障，且因产品缺陷（die() 不触发重启）把泳道池打残，
 *   导致「崩溃 / 断电 / 空闲 kill」三类故障**根本没机会注入**（round-02 报告 §4 B2）。
 *   本脚本**实例无关**：目标实例由环境变量指定
 *       C5_FAULT_BASE      —— 目标实例基址（默认：本泳道服务）
 *       C5_FAULT_PID_FILE  —— 目标实例的 server 进程号文件（默认：本泳道 logs/server.pid）
 *   因此既可以在「独立实例」上跑（不污染共享服务），也可以在泳道正式服务上跑。
 *
 * 故障注入手段（真实进程级故障，非模拟）：
 *   ① 崩溃：强杀 `lean --server` 的 **elaboration 子进程**（`lean --worker`）——工作进程内部崩溃；
 *   ② 编译超时：提交病态代码，由服务端 120 s 上限自己 kill + 重启工作进程；
 *   ③ 手动 kill：作业在途时从外部强杀 `lean --server`（运维误操作）；
 *   ④ 空闲 kill：worker 空闲时从外部强杀 `lean --server`（无作业在途 ⇒ 旧实现下永不自愈的那一类）。
 *
 * 判据来源：只用 Lean 编译信号与 /api/health 的 compiler 字段（无 AI 参与）。
 * 运行：node qa-formal-worker-selfheal.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

/* ---------------- 目标实例（实例无关，可用环境变量指向独立实例） ---------------- */
const TARGET_BASE = (process.env.C5_FAULT_BASE || BASE).replace(/\/+$/, '');
const TARGET_PID_FILE = process.env.C5_FAULT_PID_FILE || path.join(LANE_ROOT, 'logs', 'server.pid');
const RECOVER_WINDOW_MS = Number(process.env.C5_FAULT_RECOVER_MS || 30000);

console.log(`[qa-formal-worker-selfheal] 目标实例：${TARGET_BASE}`);
console.log(`  目标进程号文件：${TARGET_PID_FILE}`);
console.log(`  恢复观察窗：${RECOVER_WINDOW_MS}ms`);

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- 进程工具 ---------------- */
function procTree(rootPid) {
  const ps = `$ErrorActionPreference='SilentlyContinue'
$all = Get-CimInstance Win32_Process
$ids = @(${rootPid})
for ($i=0; $i -lt 6; $i++) {
  $kids = @($all | Where-Object { $ids -contains $_.ParentProcessId } | Select-Object -ExpandProperty ProcessId)
  if ($kids.Count -eq 0) { break }
  $ids += $kids
}
$all | Where-Object { $ids -contains $_.ProcessId } | Select-Object ProcessId, ParentProcessId, Name, CommandLine | ConvertTo-Json -Compress`;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  const out = String(r.stdout || '').trim();
  if (!out) return [];
  try { const j = JSON.parse(out); return Array.isArray(j) ? j : [j]; } catch { return []; }
}
function taskkill(pid, tree) {
  const args = ['/PID', String(pid)];
  if (tree) args.push('/T');
  args.push('/F');
  const r = spawnSync('taskkill', args, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  return { code: r.status, out: String(r.stdout || r.stderr || '').trim().slice(0, 200) };
}

let SERVER_PID = null;
try { SERVER_PID = Number(String(fs.readFileSync(TARGET_PID_FILE, 'utf8')).trim()); } catch { }
if (!SERVER_PID) {
  console.error(`[qa-formal-worker-selfheal] 读不到目标实例的 server PID（${TARGET_PID_FILE}）`);
  process.exit(2);
}
console.log(`  目标 server PID=${SERVER_PID}`);

const leanProcs = () => procTree(SERVER_PID).filter(p => /lean/i.test(p.Name || ''));
const findLean = re => leanProcs().find(p => re.test(p.CommandLine || ''));

/* ---------------- HTTP 助手 ---------------- */
async function health() {
  try { return await fetch(`${TARGET_BASE}/api/health`).then(r => r.json()); } catch { return null; }
}
async function judge(body, timeoutMs = 180000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const r = await fetch(`${TARGET_BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: ac.signal,
    });
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt); } catch { }
    return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
  } catch (e) {
    return { status: -1, wallMs: Date.now() - t0, body: null, text: String(e?.message || e) };
  }
}
const readyCount = c => (c?.workers || []).filter(w => w.ready).length;
const poolSize = c => (c?.workers || []).length;

/** 轮询 /api/health，直到「mode=lsp 且所有 worker ready」或超时 */
async function waitReady(maxMs) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < maxMs) {
    last = await health();
    const c = last?.compiler;
    if (c?.mode === 'lsp' && poolSize(c) > 0 && (c.workers || []).every(w => w.ready)) {
      return { ok: true, waitedMs: Date.now() - t0, compiler: c };
    }
    await sleep(500);
  }
  return { ok: false, waitedMs: Date.now() - t0, compiler: last?.compiler ?? null };
}

/** 观察 mode 是否在窗口内从 legacy 翻回 lsp */
async function waitModeBackToLsp(maxMs) {
  const t0 = Date.now();
  let last = null;
  let sawLegacy = false;
  while (Date.now() - t0 < maxMs) {
    last = await health();
    const c = last?.compiler;
    if (c?.mode === 'legacy') sawLegacy = true;
    if (sawLegacy && c?.mode === 'lsp') return { ok: true, waitedMs: Date.now() - t0, compiler: c };
    await sleep(500);
  }
  return { ok: false, waitedMs: Date.now() - t0, compiler: last?.compiler ?? null, sawLegacy };
}

const faults = [];
const modeTimeline = [];
let lastMode = null;
async function trackMode(tag) {
  const h = await health();
  const m = h?.compiler?.mode ?? null;
  if (m !== lastMode) { modeTimeline.push({ at: new Date().toISOString(), tag, mode: m, reason: h?.compiler?.reason ?? null }); lastMode = m; }
  return h?.compiler ?? null;
}

/* =====================================================================
 * 基准
 * ===================================================================== */
const boot = await waitReady(120000);
A.ok('M-03 / 基准：目标实例必须处于 LSP 工作池模式且 worker 全部就绪',
  boot.ok && boot.compiler?.mode === 'lsp',
  `实际 ${JSON.stringify(boot.compiler)}`);
const baselinePool = poolSize(boot.compiler);
const baselineReady = readyCount(boot.compiler);
console.log(`  基准：mode=${boot.compiler?.mode} 池规模=${baselinePool} ready=${baselineReady} workers=${JSON.stringify(boot.compiler?.workers)}`);

if (baselinePool === 0) {
  console.error('[qa-formal-worker-selfheal] 目标实例没有工作进程（池规模=0）——无法做故障注入，记 BLOCKED');
  dumpEvidence('qa-formal-worker-selfheal.json', {
    lane: 'formal', script: 'qa-formal-worker-selfheal.mjs', base: TARGET_BASE,
    generatedAt: new Date().toISOString(), blocked: true, reason: '目标实例池规模=0', health: boot.compiler,
  });
  A.finish();
}

/* =====================================================================
 * 故障 ①：崩溃（强杀 elaboration 子进程 lean --worker）
 * ===================================================================== */
{
  const before = leanProcs();
  const worker = findLean(/--worker/i);
  const server = findLean(/lean --server/i);
  const target = worker || server;
  const killed = target ? taskkill(target.ProcessId, false) : null;
  const tKill = Date.now();
  const rec0 = await waitReady(RECOVER_WINDOW_MS);
  const rec = {
    fault: '崩溃', trigger: target === worker ? '强杀 lean --worker（elaboration 子进程）' : '强杀 lean --server（无 --worker 子进程）',
    targetPid: target?.ProcessId ?? null, targetCmd: target?.CommandLine ?? null, killOut: killed?.out ?? null,
    healthJustAfter: (await health())?.compiler, recovery: rec0, killToReadyMs: Date.now() - tKill,
    leanProcsBefore: before.map(p => p.ProcessId),
  };
  faults.push(rec);
  console.log(`  ① 崩溃：PID=${rec.targetPid}；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms；mode=${rec0.compiler?.mode}`);
  A.ok('M-03 / 崩溃：故障后 ≤30s 内 worker 必须回到 ready:true', rec0.ok,
    `实际等待 ${rec0.waitedMs}ms，compiler=${JSON.stringify(rec0.compiler)}`);
  A.ok('M-03 / 崩溃：池规模不得缩减（worker 数与 ready 数均不变）',
    poolSize(rec0.compiler) === baselinePool && readyCount(rec0.compiler) === baselineReady,
    `基线 ${baselinePool}/${baselineReady} → 现在 ${poolSize(rec0.compiler)}/${readyCount(rec0.compiler)}（${JSON.stringify(rec0.compiler?.workers)}）`);
  A.ok('M-03 / 崩溃：不得整体降级为 legacy（mode 必须回到 lsp）', rec0.compiler?.mode === 'lsp',
    `实际 mode=${rec0.compiler?.mode} reason=${rec0.compiler?.reason ?? null}`);
}

/* =====================================================================
 * 故障 ②：编译超时（服务端 120 s 上限自己 kill + 重启工作进程）
 * ===================================================================== */
{
  const patho = 'set_option maxRecDepth 1000000\nexample : Nat.factorial 200000 = 0 := by rfl';
  const r = await judge({ code: patho }, 200000);
  const rec0 = await waitReady(RECOVER_WINDOW_MS);
  const rec = {
    fault: '编译超时', trigger: '病态代码 Nat.factorial 200000（服务端 120s 上限）',
    status: r.status, wallMs: r.wallMs, body: r.body,
    healthJustAfter: (await health())?.compiler, recovery: rec0,
  };
  faults.push(rec);
  console.log(`  ② 编译超时：status=${r.status} wall=${r.wallMs}ms；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms`);
  A.ok('M-03 / 编译超时：请求必须以错误码返回（不得静默判通过）',
    r.status !== 200 || r.body?.ok !== true,
    `实际 status=${r.status} ok=${r.body?.ok} body=${JSON.stringify(r.body).slice(0, 200)}`);
  A.ok('M-03 / 编译超时：故障后 ≤30s 内 worker 必须回到 ready:true', rec0.ok,
    `实际等待 ${rec0.waitedMs}ms，compiler=${JSON.stringify(rec0.compiler)}`);
  A.ok('M-03 / 编译超时：池规模不得缩减',
    poolSize(rec0.compiler) === baselinePool && readyCount(rec0.compiler) === baselineReady,
    `基线 ${baselinePool}/${baselineReady} → 现在 ${poolSize(rec0.compiler)}/${readyCount(rec0.compiler)}`);
  A.ok('M-03 / 编译超时：不得整体降级为 legacy', rec0.compiler?.mode === 'lsp',
    `实际 mode=${rec0.compiler?.mode} reason=${rec0.compiler?.reason ?? null}`);
}

/* =====================================================================
 * 故障 ③：手动 kill（作业在途时外部强杀 lean --server）
 * ===================================================================== */
{
  const code = `example : Nat.factorial 40000 = 0 := by rfl -- manual-kill-${Date.now()}`;
  const pending = judge({ code }, 200000);
  await sleep(400);                                  /* 让作业进入编译中 */
  const server = findLean(/lean --server/i);
  const killed = server ? taskkill(server.ProcessId, false) : null;
  const tKill = Date.now();
  const rec0 = await waitReady(RECOVER_WINDOW_MS);
  const resp = await pending;
  const rec = {
    fault: '手动 kill', trigger: '作业在途时从外部强杀 lean --server',
    targetPid: server?.ProcessId ?? null, killOut: killed?.out ?? null,
    jobResponse: { status: resp.status, wallMs: resp.wallMs, ok: resp.body?.ok ?? null, error: resp.body?.error ?? null },
    healthJustAfter: (await health())?.compiler, recovery: rec0, killToReadyMs: Date.now() - tKill,
  };
  faults.push(rec);
  console.log(`  ③ 手动 kill：PID=${rec.targetPid}；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms；作业 status=${resp.status} ok=${resp.body?.ok}`);
  A.ok('M-03 / 手动 kill：故障后 ≤30s 内 worker 必须回到 ready:true', rec0.ok,
    `实际等待 ${rec0.waitedMs}ms，compiler=${JSON.stringify(rec0.compiler)}`);
  A.ok('M-03 / 手动 kill：池规模不得缩减',
    poolSize(rec0.compiler) === baselinePool && readyCount(rec0.compiler) === baselineReady,
    `基线 ${baselinePool}/${baselineReady} → 现在 ${poolSize(rec0.compiler)}/${readyCount(rec0.compiler)}`);
  A.ok('M-03 / 手动 kill：不得整体降级为 legacy', rec0.compiler?.mode === 'lsp',
    `实际 mode=${rec0.compiler?.mode} reason=${rec0.compiler?.reason ?? null}`);
  A.ok('M-03 / 手动 kill：在途作业必须仍得到判卷结论（不得无响应）', resp.status === 200,
    `实际 status=${resp.status} wall=${resp.wallMs}ms body=${JSON.stringify(resp.body).slice(0, 200)}`);
}

/* =====================================================================
 * 故障 ④：空闲 kill（worker 空闲时外部强杀 —— 旧实现下永不自愈的那一类）
 * ===================================================================== */
{
  await sleep(1500);                                 /* 确保队列排空、worker 空闲 */
  const h0 = await health();
  const server = findLean(/lean --server/i);
  const killed = server ? taskkill(server.ProcessId, false) : null;
  const tKill = Date.now();
  const rec0 = await waitReady(RECOVER_WINDOW_MS);
  const rec = {
    fault: '空闲 kill', trigger: 'worker 空闲时从外部强杀 lean --server（无作业在途）',
    targetPid: server?.ProcessId ?? null, killOut: killed?.out ?? null,
    healthBefore: h0?.compiler, healthJustAfter: (await health())?.compiler,
    recovery: rec0, killToReadyMs: Date.now() - tKill,
  };
  faults.push(rec);
  console.log(`  ④ 空闲 kill：PID=${rec.targetPid}；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms；mode=${rec0.compiler?.mode}`);
  A.ok('M-03 / 空闲 kill：故障后 ≤30s 内 worker 必须回到 ready:true', rec0.ok,
    `实际等待 ${rec0.waitedMs}ms，compiler=${JSON.stringify(rec0.compiler)}`);
  A.ok('M-03 / 空闲 kill：池规模不得缩减',
    poolSize(rec0.compiler) === baselinePool && readyCount(rec0.compiler) === baselineReady,
    `基线 ${baselinePool}/${baselineReady} → 现在 ${poolSize(rec0.compiler)}/${readyCount(rec0.compiler)}`);
  A.ok('M-03 / 空闲 kill：不得整体降级为 legacy', rec0.compiler?.mode === 'lsp',
    `实际 mode=${rec0.compiler?.mode} reason=${rec0.compiler?.reason ?? null}`);
}

/* =====================================================================
 * 连续 3 次故障后仍须满编
 * ===================================================================== */
{
  for (let i = 0; i < 3; i++) {
    await sleep(800);
    const server = findLean(/lean --server/i);
    if (server) taskkill(server.ProcessId, false);
    const rec0 = await waitReady(RECOVER_WINDOW_MS);
    faults.push({ fault: `连续故障 #${i + 1}`, trigger: '再次强杀 lean --server', recovery: rec0, killToReadyMs: rec0.waitedMs });
    console.log(`  连续故障 #${i + 1}：恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms`);
  }
  const h = await health();
  const c = h?.compiler;
  A.ok('M-03 / 连续 3 次故障：池必须仍满编（worker 数不变且全部 ready:true）',
    c?.mode === 'lsp' && poolSize(c) === baselinePool && readyCount(c) === baselineReady,
    `实际 mode=${c?.mode} 池=${poolSize(c)} ready=${readyCount(c)}/${baselineReady} workers=${JSON.stringify(c?.workers)}`);
  A.ok('M-03 / 连续 3 次故障：mode 不得被永久钉在 legacy（若曾翻成 legacy，必须能翻回 lsp）',
    c?.mode === 'lsp' && (c?.reason ?? null) === null,
    `实际 mode=${c?.mode} reason=${c?.reason ?? null}`);
}

/* =====================================================================
 * 证据
 * ===================================================================== */
const finalHealth = await health();
const evPath = dumpEvidence('qa-formal-worker-selfheal.json', {
  lane: 'formal', script: 'qa-formal-worker-selfheal.mjs',
  targetBase: TARGET_BASE, targetPid: SERVER_PID, targetPidFile: TARGET_PID_FILE,
  generatedAt: new Date().toISOString(),
  criterion: 'M-03：崩溃/编译超时/手动 kill/空闲 kill 四类故障后 ≤30s 内 ready:true、池规模不缩减、连续 3 次故障后仍满编',
  baseline: { mode: boot.compiler?.mode, poolSize: baselinePool, ready: baselineReady },
  faults, modeTimeline, finalHealth: finalHealth?.compiler ?? null,
});
console.log(`[qa-formal-worker-selfheal] 证据：${evPath}`);
A.finish();
