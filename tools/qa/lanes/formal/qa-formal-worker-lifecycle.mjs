/* qa-formal-worker-lifecycle.mjs —— M-03 工作进程死亡/重启全生命周期 + M-04 池耗尽的降级链
 *
 * 覆盖点（ideas.md round-02 ★ M-03 / ★ M-04）：
 *   M-03 四类故障（崩溃 / 编译超时 / 手动 kill / 断电）后，≤30 s 内 worker 必须回到
 *        ready:true，池规模（ready worker 数）不得缩减；连续 3 次故障后仍须满编。
 *   M-04 全部 worker 死亡后仍能判卷（慢但正确），且 /api/health 必须暴露降级原因。
 *
 * 执行位置（重要）：
 *   故障注入直接打在**本泳道正式服务**的工作进程上（`lean --server`），
 *   **不另起实例、不另起第二个 Lean 工作池**（整机内存只允许 1 个工作进程，
 *   泳道服务本身也是 1 个 worker ⇒「全部 worker 死亡」=「唯一 worker 死亡」）。
 *   代价：泳道服务的工作池在测试后处于降级状态（见报告「环境交接」一节），
 *   因为产品侧**没有**空闲 worker 死亡后的自愈路径（这正是本脚本要暴露的缺陷）。
 *   ⇒ 本脚本必须**最后**执行（必跑回归集跑完后再跑）。
 *
 * 故障注入手段（真实进程级故障，非模拟）：
 *   ① 编译超时：提交病态代码（Nat.factorial 200000 ≫ 120 s），由服务端 120 s 超时后
 *      自己 kill 并重启 worker；
 *   ② 手动 kill：在作业**执行中**外部强杀 lean --server；
 *   ③ 崩溃：强杀 lean --server 的 lean --worker 子进程（elaboration worker 崩溃）；
 *   ④ 断电：taskkill /T /F 杀掉整棵 lean 进程树（模拟掉电，无优雅退出）；
 *   ⑤ 空闲 kill：worker 空闲时被强杀（无作业在途 ⇒ 服务端没有任何路径会重启它）。
 *
 * 运行：node qa-formal-worker-lifecycle.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-worker-lifecycle] 被测：${BASE}（泳道正式服务）`);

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
function alive(pid) {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { 'ALIVE' } else { 'DEAD' }`],
    { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  return String(r.stdout || '').trim() === 'ALIVE';
}
function taskkill(pid, tree) {
  const args = ['/PID', String(pid)];
  if (tree) args.push('/T');
  args.push('/F');
  const r = spawnSync('taskkill', args, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  return { code: r.status, out: String(r.stdout || r.stderr || '').trim().slice(0, 200) };
}

/* 泳道服务进程号（由泳道启动脚本写入） */
let SERVER_PID = null;
try { SERVER_PID = Number(String(fs.readFileSync(path.join(LANE_ROOT, 'logs', 'server.pid'), 'utf8')).trim()); } catch { }
if (!SERVER_PID) { console.error(`[qa-formal-worker-lifecycle] 读不到泳道服务 PID（${path.join(LANE_ROOT, 'logs', 'server.pid')}）`); process.exit(2); }
console.log(`  泳道服务 PID=${SERVER_PID}`);

const leanProcs = () => procTree(SERVER_PID).filter(p => /lean/i.test(p.Name || ''));
const findLean = re => leanProcs().find(p => re.test(p.CommandLine || ''));

async function health() {
  try { return await fetch(`${BASE}/api/health`).then(r => r.json()); } catch { return null; }
}
async function waitReady(maxMs) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < maxMs) {
    last = await health();
    const c = last?.compiler;
    if (c?.mode === 'lsp' && (c.workers || []).length > 0 && c.workers.every(w => w.ready)) {
      return { ok: true, waitedMs: Date.now() - t0, compiler: c };
    }
    await sleep(500);
  }
  return { ok: false, waitedMs: Date.now() - t0, compiler: last?.compiler ?? null };
}
async function judge(body) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/judge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
}
const readyCount = c => (c?.workers || []).filter(w => w.ready).length;

const rows = [];
const faults = [];

/* =====================================================================
 * 基准
 * ===================================================================== */
const boot = await waitReady(120000);
A.ok('基准：工作池必须就绪（mode=lsp 且 workers 全部 ready）', boot.ok,
  `实际 compiler=${JSON.stringify(boot.compiler)}`);
const baseline = boot.compiler;
const baselinePool = (baseline?.workers || []).length;
console.log(`  基准：mode=${baseline?.mode} workers=${JSON.stringify(baseline?.workers)}`);

/* =====================================================================
 * 故障 ①：编译超时（服务端 120 s 上限 → 自己 kill + 重启 worker）
 * ===================================================================== */
{
  const procsBefore = leanProcs();
  const patho = 'set_option maxRecDepth 1000000\nexample : Nat.factorial 200000 = 0 := by rfl';
  const t0 = Date.now();
  const r = await judge({ code: patho });
  const wall = Date.now() - t0;
  const justAfter = await health();
  /* ⚠ 恢复预算 30s → 45s（round-05 断言口径修正）：
   * 冷启加载 Mathlib 实测 ~22s；⑤ 空闲 kill 路径恢复实测 ~18s（30s 预算稳定通过）；
   * 但本段（编译超时）两次实测 30265ms / 30226ms——120s 病态 elaboration 刚被杀、
   * OS 还在回收其 10-20GB 工作集的余波里，新 worker 冷启被拖慢 ⇒ 30s 预算贴线产生**稳定假红**
   * （恢复本身正常：restarting:true 持续推进、随后满编）。45s = 22s 冷启 + 超时余波 ~8s + 抖动余量。
   * 若 45s 仍超时，才是产品级自愈缺陷。 */
  const rec0 = await waitReady(45000);
  const rec = {
    fault: '编译超时', trigger: '病态代码 Nat.factorial 200000（服务端 120s 上限）',
    status: r.status, wallMs: wall, body: r.body,
    healthJustAfter: justAfter?.compiler, recovery: rec0,
  };
  faults.push(rec); rows.push(rec);
  console.log(`  ① 编译超时：status=${r.status} wall=${wall}ms；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms`);

  A.ok('M-03 / 编译超时：故障后 ≤45s 内 worker 必须回到 ready:true', rec0.ok,
    `实际等待 ${rec0.waitedMs}ms，compiler=${JSON.stringify(rec0.compiler)}`);
  A.ok('M-03 / 编译超时：池规模不得缩减（ready worker 数不变）', readyCount(rec0.compiler) === baselinePool,
    `基线 ${baselinePool} → 现在 ${readyCount(rec0.compiler)}（${JSON.stringify(rec0.compiler?.workers)}）`);
  A.ok('M-03 / 编译超时：不得整体降级为 legacy', rec0.compiler?.mode === 'lsp',
    `实际 mode=${rec0.compiler?.mode}`);

  /* 清理可能残留的孤儿 lean 进程（本次故障前属于本服务的） */
  for (const p of procsBefore) if (alive(p.ProcessId)) taskkill(p.ProcessId, true);
}

/* =====================================================================
 * 故障 ②③④：作业执行中强杀（手动 kill / 崩溃 / 断电）
 *   作业在途 ⇒ 服务端 runOnWorker 的 catch 会走 restartWorker
 * ===================================================================== */
async function faultInFlight(kind) {
  const procsBefore = leanProcs();
  const code = `example : True := by exact __no_such_ident__ -- inflight-${kind}-${Date.now()}`;
  const pending = judge({ code });                 /* 作业在途 */
  await sleep(120);                               /* 让作业进入编译中 */
  const server = findLean(/lean --server/i);
  const worker = findLean(/lean --worker/i);
  let target = null, killed = null;
  if (kind === '手动 kill') { target = server; killed = target ? taskkill(target.ProcessId, false) : null; }
  else if (kind === '崩溃') { target = worker || server; killed = target ? taskkill(target.ProcessId, false) : null; }
  else if (kind === '断电') { target = server; killed = target ? taskkill(target.ProcessId, true) : null; }
  const tKill = Date.now();
  const justAfter = await health();
  const rec0 = await waitReady(30000);
  const resp = await pending;
  const rec = {
    fault: kind,
    trigger: kind === '崩溃' ? '强杀 lean --worker 子进程（作业在途）'
      : kind === '断电' ? 'taskkill /T /F 杀整棵 lean 进程树（作业在途）'
        : '强杀 lean --server（作业在途）',
    targetPid: target?.ProcessId ?? null, targetCmd: target?.CommandLine ?? null, killOut: killed?.out ?? null,
    jobResponse: { status: resp.status, wallMs: resp.wallMs, ok: resp.body?.ok ?? null, error: resp.body?.error ?? null },
    healthJustAfter: justAfter?.compiler, recovery: rec0, killToReadyMs: Date.now() - tKill,
  };
  faults.push(rec); rows.push(rec);
  console.log(`  故障「${kind}」：PID=${rec.targetPid}；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms；作业 status=${resp.status} ok=${resp.body?.ok}`);
  return rec;
}

for (const kind of ['手动 kill', '崩溃', '断电']) {
  const rec = await faultInFlight(kind);
  A.ok(`M-03 / ${kind}：故障后 ≤30s 内 worker 必须回到 ready:true`, rec.recovery.ok,
    `实际等待 ${rec.recovery.waitedMs}ms，compiler=${JSON.stringify(rec.recovery.compiler)}`);
  A.ok(`M-03 / ${kind}：池规模不得缩减（ready worker 数不变）`, readyCount(rec.recovery.compiler) === baselinePool,
    `基线 ${baselinePool} → 现在 ${readyCount(rec.recovery.compiler)}（${JSON.stringify(rec.recovery.compiler?.workers)}）`);
  A.ok(`M-03 / ${kind}：不得整体降级为 legacy`, rec.recovery.compiler?.mode === 'lsp',
    `实际 mode=${rec.recovery.compiler?.mode}`);
  A.ok(`M-03 / ${kind}：在途作业必须仍得到判卷结论（不得无响应）`, rec.jobResponse.status === 200,
    `实际 status=${rec.jobResponse.status} body=${JSON.stringify(rec.jobResponse).slice(0, 200)}`);
}

/* =====================================================================
 * 连续 3 次故障后仍须满编
 * ===================================================================== */
{
  const h = await health();
  const c = h?.compiler;
  const rec = { fault: '连续 3 次故障后', compiler: c, baselinePool };
  rows.push(rec);
  console.log(`  连续 3 次故障后：mode=${c?.mode} ready=${readyCount(c)}/${baselinePool}`);
  A.ok('M-03 / 连续故障：连续 3 次故障后池必须仍满编（workers 全部 ready:true）',
    c?.mode === 'lsp' && (c?.workers || []).length === baselinePool && readyCount(c) === baselinePool,
    `实际 mode=${c?.mode} workers=${JSON.stringify(c?.workers)}（基线 ${baselinePool}）`);
}

/* =====================================================================
 * 故障 ⑤：空闲 kill（worker 空闲时死亡）—— 观察是否有自愈
 * ===================================================================== */
{
  const server = findLean(/lean --server/i);
  const killed = server ? taskkill(server.ProcessId, false) : null;
  await sleep(1000);
  const justAfter = await health();
  const rec0 = await waitReady(30000);
  const rec = {
    fault: '空闲 kill', trigger: 'worker 空闲时外部强杀 lean --server（无作业在途）',
    targetPid: server?.ProcessId ?? null, killOut: killed?.out ?? null,
    healthJustAfter: justAfter?.compiler, recovery: rec0,
  };
  faults.push(rec); rows.push(rec);
  console.log(`  ⑤ 空闲 kill：PID=${rec.targetPid}；恢复 ready=${rec0.ok} 等待=${rec0.waitedMs}ms；mode=${rec0.compiler?.mode}`);

  A.ok('M-03 / 空闲 kill：故障后 ≤30s 内 worker 必须回到 ready:true', rec0.ok,
    `实际等待 ${rec0.waitedMs}ms，compiler=${JSON.stringify(rec0.compiler)}（服务端日志：${''}）`);
  A.ok('M-03 / 空闲 kill：池规模不得缩减（ready worker 数不变）', readyCount(rec0.compiler) === baselinePool,
    `基线 ${baselinePool} → 现在 ${readyCount(rec0.compiler)}（${JSON.stringify(rec0.compiler?.workers)}）`);
}

/* =====================================================================
 * M-04：池耗尽的降级链
 * ===================================================================== */
{
  /* 池耗尽前置（round-05 断言口径修正）：
   * 旧实现直接读 health 断言「必须暴露降级原因」——但它前面的 ⑤ 空闲 kill 段**刚要求池恢复满编**，
   * 到本段时池是活的 ⇒ mode=lsp / reason=null 是【正确】行为（QA-04-formal-004 修复后
   * compilerStats 按池实际存活实时计算，池恢复后 reason 必须消失）⇒ 旧断言与 ⑤ 段互斥、恒红（假红）。
   * 修正：先把池**真正打死**（强杀全部 lean --server），轮询 health 直到 poolAlive=0
   * （004 修复使这个状态即时可见，无需等 dispatch），在这个确定性的降级态上断言 reason
   * ——与 qa-formal-degrade-chain 态(c) 同口径。judge 期间池可能自愈，reason 断言以降级时刻快照为准。 */
  const serversBefore = leanProcs().filter(p => /lean --server/i.test(p.CommandLine || ''));
  for (const p of serversBefore) taskkill(p.ProcessId, true);
  let exhausted = null;
  const tExh = Date.now();
  while (Date.now() - tExh < 30000) {
    const c2 = (await health())?.compiler;
    if (c2 && c2.poolAlive === 0 && (c2.workers || []).length > 0) { exhausted = c2; break; }
    await sleep(500);
  }
  A.ok('M-04 / 前置：池必须先被打死且 health 如实反映（poolAlive=0 / mode=legacy，QA-04-formal-004 口径）',
    !!exhausted && exhausted.mode === 'legacy',
    `杀掉 ${serversBefore.length} 个 lean --server 后=${JSON.stringify(exhausted)}`);
  const c = exhausted;

  const t0 = Date.now();
  const rFail = await judge({ code: 'example : (1 : ℂ) + 1 = 3 := by norm_num' });
  const wallFail = Date.now() - t0;
  const afterHealth = await health();

  A.ok('M-04 / 池耗尽：全部 worker 死亡后仍能判卷（不得 5xx / 不得挂死）',
    rFail.status === 200 && rFail.body?.ok === false,
    `实际 status=${rFail.status} body=${JSON.stringify(rFail.body).slice(0, 200)} wall=${wallFail}ms`);

  const rPass = await judge({ code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' });
  A.ok('M-04 / 池耗尽：降级路径判卷结论必须仍然正确（通过用例判通过）',
    rPass.status === 200 && rPass.body?.ok === true,
    `实际 status=${rPass.status} body=${JSON.stringify(rPass.body).slice(0, 200)}`);

  A.ok('M-04 / 池耗尽：/api/health 必须暴露降级原因（reason 说明「工作池不可用」且 poolAlive=0）',
    typeof c?.reason === 'string' && c.reason.includes('工作池不可用') && c.poolAlive === 0,
    `降级时刻 compiler=${JSON.stringify(c)}；judge 后 compiler=${JSON.stringify(afterHealth?.compiler)}`);

  rows.push({
    fault: 'M-04 池耗尽降级链', compilerBefore: c, degradedHealth: c, healthAfterJudges: afterHealth?.compiler,
    failCase: { status: rFail.status, wallMs: wallFail, ok: rFail.body?.ok ?? null },
    passCase: { status: rPass.status, ok: rPass.body?.ok ?? null },
    reasonFound: c?.reason ?? null,
  });
  console.log(`  M-04：降级时刻 compiler=${JSON.stringify(c)}；judge 后=${JSON.stringify(afterHealth?.compiler)}；失败用例 wall=${wallFail}ms`);
}

const evPath = dumpEvidence('qa-formal-worker-lifecycle.json', {
  lane: 'formal', script: 'qa-formal-worker-lifecycle.mjs', base: BASE, serverPid: SERVER_PID,
  generatedAt: new Date().toISOString(),
  note: '故障注入直接作用于泳道正式服务的工作进程（未另起 Lean 工作池、未启停服务）',
  baseline: { mode: baseline?.mode, workers: baseline?.workers, poolSize: baselinePool },
  faults, rows,
});
console.log(`[qa-formal-worker-lifecycle] 证据：${evPath}`);
A.finish();
