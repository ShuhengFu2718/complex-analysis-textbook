/* qa-formal-degrade-chain.mjs —— M-04：池耗尽的降级链（reason 三态 + 降级后仍能判卷 + 恢复后 reason 消失）
 *
 * 覆盖点（ideas.md round-03 ★ M-04）：
 *   ① 全员死亡后仍能判卷（慢但正确）；
 *   ② /api/health 的 `reason` 正确说明降级原因（**三态**分别覆盖）；
 *   ③ 池恢复后 `reason` 消失（mode 翻回 lsp）。
 *
 * `compilerStats().reason` 的三态（Channal_5_Windows/server/compile.js）：
 *   a) '按配置未启用常驻工作池（C5_LEAN_WORKERS=0）'   —— C5_LEAN_WORKERS=0
 *   b) '未取得 LEAN_PATH，无法启用常驻工作池'            —— resolveLeanPath() 失败
 *   c) '工作池不可用，已降级为串行编译路径'              —— 池被打残后 dispatch() 降级
 *
 * 执行位置与环境纪律：
 *   · 态 (a) 用**降级对照实例**（C5_LEAN_WORKERS=0 ⇒ **不启动任何 Lean 工作进程**），
 *     端口 = 泳道端口 + 4（沿用 round-02 的约定，6108）。
 *   · 态 (b) 同样在降级对照实例上启动，但把 PATH 里的 lake 摘掉 ⇒ resolveLeanPath 失败。
 *     仍然 0 个 Lean 工作进程。
 *   · 态 (c) 只能在**有工作池的实例**上复现 ⇒ 打在泳道正式服务（6104）上。
 *     本段会**反复杀掉重启中的 lean --server**，把池打残 ⇒ **必须最后执行**。
 *
 * 运行：node qa-formal-degrade-chain.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-degrade-chain] 泳道服务：${BASE}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SERVER_DIR = path.join(LANE_ROOT, 'server');

/* 端口：泳道端口 + 4（降级对照实例，不启 Lean 工作池） */
let LANE_PORT = 6104;
try { LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port; } catch { }
const DEG_PORT = LANE_PORT + 4;
const DEG_BASE = `http://localhost:${DEG_PORT}`;

/* =====================================================================
 * 通用：起一个临时实例（可定制环境），等健康检查通过
 * ===================================================================== */
async function startInstance({ port, dataDir, env: extraEnv, label }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const env = { ...process.env, PORT: String(port), C5_DATA_DIR: dataDir, C5_CONTENT_DIR: CONTENT, ...extraEnv };
  const proc = spawn('node', ['index.js'], { cwd: SERVER_DIR, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = [];
  proc.stdout.on('data', d => log.push(String(d)));
  proc.stderr.on('data', d => log.push(String(d)));
  let up = false;
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    try {
      const h = await fetch(`http://localhost:${port}/api/health`).then(r => r.json());
      if (h && h.ok) { up = true; break; }
    } catch { /* 未就绪 */ }
    if (proc.exitCode !== null) break;
  }
  return { proc, log, up, port, label };
}
async function stopInstance(inst) {
  if (!inst?.proc || inst.proc.exitCode !== null) return;
  try { inst.proc.kill(); } catch { /* ignore */ }
  await sleep(800);
  try { inst.proc.kill('SIGKILL'); } catch { /* ignore */ }
}

const rows = [];
const reasonStates = [];

/* =====================================================================
 * 态 (a)：按配置未启用常驻工作池（C5_LEAN_WORKERS=0）
 * ===================================================================== */
{
  const inst = await startInstance({
    port: DEG_PORT, dataDir: path.join(LANE_ROOT, 'data-degraded-reason-a'),
    env: { C5_LEAN_WORKERS: '0' }, label: 'reason-a: C5_LEAN_WORKERS=0',
  });
  A.ok('降级对照实例(a)：必须启动成功', inst.up, `日志尾部=${inst.log.slice(-2).join(' | ').slice(0, 240)}`);
  if (inst.up) {
    const h = await fetch(`${DEG_BASE}/api/health`).then(r => r.json());
    const c = h?.compiler;
    rows.push({ state: 'a', label: inst.label, compiler: c });
    reasonStates.push({ state: 'a', reason: c?.reason, mode: c?.mode, workers: c?.workers?.length ?? null });
    console.log(`  态(a)：mode=${c?.mode} reason=${c?.reason} workers=${c?.workers?.length}`);
    A.ok('降级对照实例(a)：compiler.mode 必须是 legacy', c?.mode === 'legacy', `实际 mode=${c?.mode}`);
    A.ok('降级对照实例(a)：不得启动任何 Lean 工作进程', (c?.workers || []).length === 0,
      `实际 workers=${JSON.stringify(c?.workers)}`);
    A.ok('降级对照实例(a)：reason 必须说明「按配置未启用」',
      typeof c?.reason === 'string' && c.reason.includes('按配置未启用'),
      `实际 reason=${JSON.stringify(c?.reason)}`);

    /* 降级后仍能判卷（慢但正确）：失败用例 + 通过用例 */
    const t0 = Date.now();
    const rFail = await fetch(`${DEG_BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'example : (1 : ℂ) + 1 = 3 := by norm_num' }),
    }).then(r => r.json());
    const wallFail = Date.now() - t0;
    const t1 = Date.now();
    const rPass = await fetch(`${DEG_BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' }),
    }).then(r => r.json());
    const wallPass = Date.now() - t1;
    console.log(`  态(a) 降级判卷：失败用例 ${wallFail}ms ok=${rFail.ok}；通过用例 ${wallPass}ms ok=${rPass.ok}`);
    A.ok('M-04 / 降级后仍能判卷：失败用例必须判为未通过且不得 5xx',
      rFail.ok === false && typeof rFail.error === 'undefined',
      `实际 ok=${rFail.ok} error=${rFail.error}`);
    A.ok('M-04 / 降级后仍能判卷：通过用例必须判为通过（结论正确）',
      rPass.ok === true,
      `实际 ok=${rPass.ok} out=${String(rPass.output || '').slice(0, 120)}`);
    A.ok('M-04 / 降级后判卷必须明显变慢（串行 lake env lean 路径）',
      wallFail > 1000,
      `实际墙钟 ${wallFail}ms`);
    rows.push({ state: 'a-judge', failWallMs: wallFail, failOk: rFail.ok, passWallMs: wallPass, passOk: rPass.ok });
  }
  await stopInstance(inst);
}

/* =====================================================================
 * 态 (b)：未取得 LEAN_PATH，无法启用常驻工作池
 *   手法：把 PATH 里的 lake 所在目录摘掉 ⇒ resolveLeanPath() 的 spawnSync 失败
 * ===================================================================== */
{
  const pathDirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const lakeDirs = pathDirs.filter(d => {
    try { return fs.existsSync(path.join(d, 'lake.exe')) || fs.existsSync(path.join(d, 'lake')); } catch { return false; }
  });
  const stripped = pathDirs.filter(d => !lakeDirs.includes(d));
  A.ok('态(b) 前置：本机 PATH 中必须能找到 lake（否则本段无意义）', lakeDirs.length > 0,
    `PATH 中的 lake 目录=${JSON.stringify(lakeDirs)}`);
  const inst = await startInstance({
    port: DEG_PORT, dataDir: path.join(LANE_ROOT, 'data-degraded-reason-b'),
    /* ⚠ **不要**带 `C5_LEAN_WORKERS: '0'`（QA-04-formal-005）：
     *   `compile.js` 的 `reason` 判定是**顺序敏感**的 ——
     *   先判 `C5_LEAN_WORKERS==='0'`、再判 `!leanPath`。
     *   两个条件同时成立时**必然**报「按配置未启用常驻工作池」，
     *   本段期望的「未取得 LEAN_PATH」**永远不会出现** ⇒ 该断言恒红（假红）。
     *   去掉它即可：`resolveLeanPath()` 因 PATH 里没有 `lake` 而失败 ⇒
     *   服务端自己就会走 legacy（0 worker），正是本段要测的状态。
     *   （`lean` 本身仍在 PATH 里，不影响本段语义 —— 本段测的是「取不到 LEAN_PATH」。） */
    env: { PATH: stripped.join(path.delimiter) },
    label: 'reason-b: PATH 中无 lake',
  });
  A.ok('降级对照实例(b)：必须启动成功', inst.up, `日志尾部=${inst.log.slice(-3).join(' | ').slice(0, 300)}`);
  if (inst.up) {
    const h = await fetch(`${DEG_BASE}/api/health`).then(r => r.json());
    const c = h?.compiler;
    rows.push({ state: 'b', label: inst.label, compiler: c, strippedLakeDirs: lakeDirs });
    reasonStates.push({ state: 'b', reason: c?.reason, mode: c?.mode, workers: c?.workers?.length ?? null });
    console.log(`  态(b)：mode=${c?.mode} reason=${c?.reason} workers=${c?.workers?.length}`);
    A.ok('降级对照实例(b)：compiler.mode 必须是 legacy', c?.mode === 'legacy', `实际 mode=${c?.mode}`);
    A.ok('降级对照实例(b)：不得启动任何 Lean 工作进程', (c?.workers || []).length === 0,
      `实际 workers=${JSON.stringify(c?.workers)}`);
    A.ok('降级对照实例(b)：reason 必须说明「未取得 LEAN_PATH」',
      typeof c?.reason === 'string' && c.reason.includes('LEAN_PATH'),
      `实际 reason=${JSON.stringify(c?.reason)}`);
  }
  await stopInstance(inst);
}

/* =====================================================================
 * 态 (c)：工作池被打残 ⇒ dispatch() 降级为 legacy
 *   手法：反复杀掉**正在重启中的** lean --server，让 scheduleRestart 的 3 次重试全部失败
 *   ⇒ workers[0].dead && !restarting ⇒ dispatch() 把 mode 翻成 legacy。
 *   ⚠ 本段会把泳道正式服务的工作池打残（可能不可自愈）⇒ 必须最后执行。
 * ===================================================================== */
const laneHealth = async () => {
  try { return await fetch(`${BASE}/api/health`).then(r => r.json()); } catch { return null; }
};
const lanePid = (() => {
  try { return Number(String(fs.readFileSync(path.join(LANE_ROOT, 'logs', 'server.pid'), 'utf8')).trim()); } catch { return null; }
})();
function leanTree(rootPid) {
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

if (!lanePid) {
  A.ok('态(c) 前置：必须能读到泳道服务 PID', false, `读不到 ${path.join(LANE_ROOT, 'logs', 'server.pid')}`);
} else {
  const h0 = await laneHealth();
  const basePool = (h0?.compiler?.workers || []).length;
  console.log(`  态(c) 基线：mode=${h0?.compiler?.mode} workers=${JSON.stringify(h0?.compiler?.workers)}`);

  /* 阶段 1：杀掉当前 worker */
  const servers0 = leanTree(lanePid).filter(p => /lean --server/i.test(p.CommandLine || ''));
  for (const p of servers0) { try { spawnSync('taskkill', ['/PID', String(p.ProcessId), '/F'], { encoding: 'utf8', windowsHide: true, timeout: 20000 }); } catch { /* ignore */ } }
  console.log(`  态(c) 已强杀 ${servers0.length} 个 lean --server`);

  /* 阶段 2：持续杀掉新起的 lean --server（让 3 次重启重试全部失败） */
  const killedPids = [];
  const tKillLoop = Date.now();
  let legacyReached = false;
  let healthAtLegacy = null;
  while (Date.now() - tKillLoop < 120000) {
    const h = await laneHealth();
    const c = h?.compiler;
    if (c?.mode === 'legacy') { legacyReached = true; healthAtLegacy = c; break; }
    for (const p of leanTree(lanePid).filter(x => /lean --server/i.test(x.CommandLine || ''))) {
      if (!killedPids.includes(p.ProcessId)) {
        killedPids.push(p.ProcessId);
        try { spawnSync('taskkill', ['/PID', String(p.ProcessId), '/F'], { encoding: 'utf8', windowsHide: true, timeout: 20000 }); } catch { /* ignore */ }
      }
    }
    await sleep(200);
  }
  const hLegacy = healthAtLegacy || (await laneHealth())?.compiler;
  console.log(`  态(c)：累计强杀 ${killedPids.length} 个 lean --server；mode=${hLegacy?.mode} reason=${hLegacy?.reason}`);
  rows.push({ state: 'c', label: '池被打残', killedPids, legacyReached, compiler: hLegacy, basePool });

  A.ok('M-04 / 态(c)：池被打残后 mode 必须降级为 legacy', hLegacy?.mode === 'legacy',
    `实际 mode=${hLegacy?.mode} workers=${JSON.stringify(hLegacy?.workers)}`);
  A.ok('M-04 / 态(c)：reason 必须说明「工作池不可用，已降级为串行编译路径」',
    typeof hLegacy?.reason === 'string' && hLegacy.reason.includes('工作池不可用'),
    `实际 reason=${JSON.stringify(hLegacy?.reason)}`);
  reasonStates.push({ state: 'c', reason: hLegacy?.reason, mode: hLegacy?.mode });

  /* 降级后仍能判卷（慢但正确） */
  {
    const t0 = Date.now();
    const rFail = await fetch(`${BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'example : (1 : ℂ) + 1 = 3 := by norm_num' }),
    }).then(r => r.json());
    const wallFail = Date.now() - t0;
    const t1 = Date.now();
    const rPass = await fetch(`${BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' }),
    }).then(r => r.json());
    const wallPass = Date.now() - t1;
    console.log(`  态(c) 降级判卷：失败用例 ${wallFail}ms ok=${rFail.ok}；通过用例 ${wallPass}ms ok=${rPass.ok}`);
    A.ok('M-04 / 降级后仍能判卷：失败用例必须判为未通过',
      rFail.ok === false && rFail.error === undefined,
      `实际 ok=${rFail.ok} error=${rFail.error} wall=${wallFail}ms`);
    A.ok('M-04 / 降级后仍能判卷：通过用例必须判为通过（结论正确）',
      rPass.ok === true,
      `实际 ok=${rPass.ok} out=${String(rPass.output || '').slice(0, 120)} wall=${wallPass}ms`);
    rows.push({ state: 'c-judge', failWallMs: wallFail, failOk: rFail.ok, passWallMs: wallPass, passOk: rPass.ok });
  }

  /* 池恢复后 reason 必须消失（mode 翻回 lsp）。
     ⚠ 「恢复」必须包含**至少一个 ready 的 worker**（round-04 实测教训）：
     旧断言只看 mode=lsp ∧ reason=null —— 当时 /api/health 按配置谎报 mode，
     断言以 workers=[{dead:true,...}] 空洞通过（观察 0ms 即"恢复"）= 假绿。
     compilerStats 修复后主洞已堵，这里再加 ready 判据封住「冷启挂死」边界：
     worker 存活但永不 ready 时，mode 仍可为 lsp 且 reason=null。 */
  const poolReady = c => (c?.workers || []).some(w => w.ready);
  {
    const t0 = Date.now();
    let back = null;
    let lastC = null;
    while (Date.now() - t0 < 180000) {
      const h = await laneHealth();
      lastC = h?.compiler;
      if (lastC?.mode === 'lsp' && (lastC.reason ?? null) === null && poolReady(lastC)) { back = lastC; break; }
      await sleep(2000);
    }
    console.log(`  态(c) 恢复观察：${back ? '已翻回 lsp' : '未翻回'}（观察 ${Date.now() - t0}ms），mode=${lastC?.mode} reason=${JSON.stringify(lastC?.reason)} workers=${JSON.stringify(lastC?.workers)}`);
    A.ok('M-04 / 池恢复后：mode 必须翻回 lsp、reason 消失且至少一个 worker ready',
      !!back && back.mode === 'lsp' && back.reason === null && poolReady(back),
      `观察 ${Date.now() - t0}ms 后 mode=${lastC?.mode} reason=${JSON.stringify(lastC?.reason)} workers=${JSON.stringify(lastC?.workers)}`);
    rows.push({ state: 'c-recovery', recovered: !!back, compiler: lastC });
  }
}

/* =====================================================================
 * reason 三态覆盖汇总
 * ===================================================================== */
const covered = new Set(reasonStates.map(r => r.state));
A.ok('M-04 / reason 三态：必须全部被覆盖到（按配置未启用 / 未取得 LEAN_PATH / 工作池不可用）',
  covered.size === 3, `实际覆盖=${[...covered].join(',')}；明细=${JSON.stringify(reasonStates)}`);

const evPath = dumpEvidence('qa-formal-degrade-chain.json', {
  lane: 'formal', script: 'qa-formal-degrade-chain.mjs', base: BASE, degradedBase: DEG_BASE,
  generatedAt: new Date().toISOString(),
  criterion: 'M-04：降级后仍能判卷（慢但正确）+ reason 正确说明降级原因（三态）+ 池恢复后 reason 消失',
  reasonStates, rows,
});
console.log(`[qa-formal-degrade-chain] 证据：${evPath}`);
A.finish();
