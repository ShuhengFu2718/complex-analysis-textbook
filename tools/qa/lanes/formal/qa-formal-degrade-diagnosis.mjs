/* qa-formal-degrade-diagnosis.mjs —— QA-04-formal-006 哨兵：依赖解析失败时判卷错误必须自暴露
 *
 * 背景（round-03 原始 stderr，round-04 挖出）：
 *   `lake env` 的依赖刷新失败曾被伪装成「failed to read file '…olean.private'」——
 *   真实原因（URL has changed / git 失败）与表面症状完全不对应，排障被带偏（QA-04-formal-001 的初判即被误导）。
 *
 * 场景构造（离线、确定性、零拷贝，实测验证过三版才定型 —— 见文末「构造实验记录」）：
 *   · 内容根是共享只读 ⇒ 沙箱建在本泳道 work/ 下：
 *     - Channal_3_Content 各顶层子目录 → 目录联接（junction，零拷贝）；
 *     - 02_形式化实现 → 真实目录（lakefile/lean-toolchain/lake-manifest.json 等小文件实体复制，
 *       .lake/build 与 .lake/config 联接，packages/* 联接；唯 Cli（0.1MB，round-03 证据里的正是它）实体复制）；
 *   · 「污染」＝删掉沙箱里 Cli 副本的 .git 元数据 ⇒ `lake env` 对该包做 remote 校验时得到
 *     与 round-03 逐字同族的报文：`info: Cli: URL has changed; …` + `fatal: 'origin' does not appear
 *     to be a git repository` + `error: external command 'git' exited with code 128`（本地失败，不联网）；
 *   · 以 C5_LEAN_WORKERS=0 起临时实例（内容根指向沙箱）⇒ 走降级路径（lake env lean，正是缺陷所在路径）。
 *
 * 断言（QA-04-formal-006 口径）：
 *   ① 对照：干净沙箱判卷必须 ok=true（沙箱忠实性 —— 否则后续失败可能是沙箱自身损坏 = 假红）；
 *   ② 场景：污染后判卷必须失败（ok=false，HTTP 200 业务失败，非 5xx）；
 *   ③ 核心：失败输出**含依赖关键字**（URL has changed / git / 依赖 / dependency / cloning / repository）
 *      或至少**不以**「failed to read file …olean」为独占诊断 —— 红即 QA-04-formal-006 复现坐实；
 *   ④ 完整性：真实内容根的 lake-manifest.json / Cli .git 配置等 SHA256 改前=改后（绝不动共享只读原文）。
 *
 * 构造实验记录（2026-10-26，lake 4.34.1 实测；防止后人重走弯路）：
 *   · 改 manifest 里包 URL 为无效值（任务书建议构造）→ **惰性**：`lake env` 直接信任 manifest，
 *     不做 URL 校验，exit=0 无任何输出 ⇒ 构造不出失败；
 *   · 改包副本 .git/config 的 remote URL → 同样惰性（不触发校验）；
 *   · 删包目录（manifest URL 无效）→ lake 联网 clone 失败 exit=1（依赖关键字可见，但**依赖网络可达性**，非确定性）；
 *   · 删包副本 .git（定型方案）→ 确定性本地失败 2s，报文与 round-03 同族（URL has changed + git exit≠0）。
 *
 * 运行：node qa-formal-degrade-diagnosis.mjs（自带临时实例，不需要泳道服务；自选端口=泳道端口+5）
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-degrade-diagnosis] 泳道基址：${BASE}（本脚本自带临时实例，不依赖泳道服务）`);

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- 路径 ---------------- */
const REAL_CONTENT = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).contentDir; }
  catch { return path.join(REPO, 'Channal_3_Content'); }
})();
const REAL_WS = path.join(REAL_CONTENT, '02_形式化实现');
const WORK = path.join(LANE_ROOT, 'work', 'degrade-diagnosis');
const SB_CONTENT = path.join(WORK, 'content');
const SB_WS = path.join(SB_CONTENT, '02_形式化实现');
const DATA = path.join(WORK, 'data');
const SERVER_DIR = path.join(LANE_ROOT, 'server');

let LANE_PORT = 6222;
try { LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port; } catch { }
const PORT = LANE_PORT + 5;   /* 泳道端口+5：+4 已被 degrade-chain / diag-subtypes 的降级实例占用 */
const TEMP_BASE = `http://localhost:${PORT}`;

const PS = (script, timeoutMs = 60000) => spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: timeoutMs });
const sha256 = f => String((PS(`(Get-FileHash -LiteralPath '${f.replace(/'/g, "''")}' -Algorithm SHA256).Hash`) || {}).stdout || '').trim();

/* ---------------- 沙箱清理（联接感知：先摘联接再删实体，绝不穿透到真实内容根） ---------------- */
function junctionAwareRemove(root) {
  if (!fs.existsSync(root)) return;
  /* 1) 枚举全部 reparse point（junction/symlink），只删链接本身 */
  const r = PS(`Get-ChildItem -LiteralPath '${root.replace(/'/g, "''")}' -Recurse -Attributes ReparsePoint -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName`);
  const links = String(r.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  for (const link of links) {
    PS(`if ((Get-Item -LiteralPath '${link.replace(/'/g, "''")}' -Force).PSIsContainer) { [System.IO.Directory]::Delete('${link.replace(/'/g, "''")}') } else { [System.IO.File]::Delete('${link.replace(/'/g, "''")}') }`);
  }
  /* 2) 删剩余实体（此刻已无任何联接，递归删除不可能穿透） */
  fs.rmSync(root, { recursive: true, force: true });
}

/* ---------------- 沙箱构建 ---------------- */
function buildSandbox() {
  junctionAwareRemove(WORK);
  fs.mkdirSync(path.join(SB_WS, '.lake', 'packages'), { recursive: true });
  /* 内容根其余子目录：联接 */
  for (const e of fs.readdirSync(REAL_CONTENT, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === '02_形式化实现') continue;
    fs.symlinkSync(path.join(REAL_CONTENT, e.name), path.join(SB_CONTENT, e.name), 'junction');
  }
  /* 02_形式化实现：小文件实体复制（⚠ lake-manifest.json 必须带上——漏了它 lake env 会尝试
   * 重新物化依赖（联网 clone / 挂到 60s 超时），临时实例会被拖死） */
  for (const f of ['lakefile.lean', 'lean-toolchain', 'lake-manifest.json', '.lake.lock', 'ComplexToolkit.lean', 'Chapters.lean', 'Statements.lean', 'Check.lean']) {
    fs.copyFileSync(path.join(REAL_WS, f), path.join(SB_WS, f));
  }
  /* .lake：build/config 联接；packages 除 Cli 外联接，Cli 实体复制（round-03 证据包，仅 0.1MB） */
  for (const d of ['build', 'config']) {
    const t = path.join(REAL_WS, '.lake', d);
    if (fs.existsSync(t)) fs.symlinkSync(t, path.join(SB_WS, '.lake', d), 'junction');
  }
  for (const e of fs.readdirSync(path.join(REAL_WS, '.lake', 'packages'), { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const link = path.join(SB_WS, '.lake', 'packages', e.name);
    if (e.name === 'Cli') fs.cpSync(path.join(REAL_WS, '.lake', 'packages', 'Cli'), link, { recursive: true });
    else fs.symlinkSync(path.join(REAL_WS, '.lake', 'packages', e.name), link, 'junction');
  }
  fs.mkdirSync(DATA, { recursive: true });
}

/* ---------------- 完整性指纹（改前/改后对拍留证） ---------------- */
const INTEGRITY_FILES = [
  ['root-manifest', path.join(REAL_WS, 'lake-manifest.json')],
  ['cli-manifest', path.join(REAL_WS, '.lake', 'packages', 'Cli', 'lake-manifest.json')],
  ['cli-git-config', path.join(REAL_WS, '.lake', 'packages', 'Cli', '.git', 'config')],
  ['mathlib-lakefile', path.join(REAL_WS, '.lake', 'packages', 'mathlib', 'lakefile.lean')],
];
const fingerprint = () => Object.fromEntries(INTEGRITY_FILES.map(([k, f]) => [k, sha256(f)]));

/* =====================================================================
 * 主流程
 * ===================================================================== */
buildSandbox();
const hashBefore = fingerprint();
console.log(`  沙箱：${SB_CONTENT}（联接零拷贝 + Cli 实体副本）`);
A.ok('前置：沙箱构建成功（Cli 实体副本 + .git 完整存在 + 顶层 manifest 就位）',
  fs.existsSync(path.join(SB_WS, '.lake', 'packages', 'Cli', '.git', 'config')) &&
  fs.existsSync(path.join(SB_WS, 'lake-manifest.json')) &&
  fs.existsSync(path.join(SB_CONTENT, '01_教材正文')),
  `Cli/.git/config=${fs.existsSync(path.join(SB_WS, '.lake', 'packages', 'Cli', '.git', 'config'))}`);

/* 起临时实例（C5_LEAN_WORKERS=0 ⇒ 降级路径 lake env lean，正是 QA-04-formal-006 所在路径） */
const busyPort = PS(`Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess`).stdout?.trim();
A.ok(`前置：临时端口 ${PORT} 必须空闲`, !busyPort, `占用 pid=${busyPort}`);
const env = { ...process.env, PORT: String(PORT), C5_DATA_DIR: DATA, C5_CONTENT_DIR: SB_CONTENT, C5_LEAN_WORKERS: '0' };
const proc = spawn('node', ['index.js'], { cwd: SERVER_DIR, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
const log = [];
proc.stdout.on('data', d => log.push(String(d)));
proc.stderr.on('data', d => log.push(String(d)));

async function judge(code, timeoutMs = 240000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const t0 = Date.now();
    const r = await fetch(`${TEMP_BASE}/api/judge`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }), signal: ac.signal,
    });
    const body = await r.json();
    return { status: r.status, wallMs: Date.now() - t0, body };
  } catch (e) {
    return { status: 0, wallMs: null, error: String(e?.message || e) };
  } finally { clearTimeout(timer); }
}

let up = false;
for (let i = 0; i < 120; i++) {
  await sleep(500);
  try { const h = await fetch(`${TEMP_BASE}/api/health`).then(r => r.json()); if (h?.ok) { up = true; break; } } catch { }
  if (proc.exitCode !== null) break;
}
A.ok('临时实例（降级路径）必须启动成功', up, `日志尾部=${log.slice(-3).join(' | ').slice(0, 240)}`);

let control = null, corrupt = null;
if (up) {
  const hc = (await fetch(`${TEMP_BASE}/api/health`).then(r => r.json()))?.compiler;
  A.ok('临时实例：compiler.mode 必须是 legacy（C5_LEAN_WORKERS=0，走 lake env lean 降级路径）',
    hc?.mode === 'legacy', `实际 mode=${hc?.mode} reason=${hc?.reason}`);

  /* ① 对照：干净沙箱判卷必须通过（沙箱忠实性） */
  console.log('  [对照] 干净沙箱判卷（约 20s，串行路径冷启加载 Mathlib）…');
  control = await judge('example : (1 : ℂ) + 1 = 2 := by norm_num');
  console.log(`  [对照] status=${control.status} ok=${control.body?.ok} ${control.wallMs}ms out=${String(control.body?.output || '').slice(0, 80)}`);
  A.ok('对照 / 干净沙箱判卷必须 ok=true（沙箱忠实性：联接+实体副本构成的判卷环境可用）',
    control.status === 200 && control.body?.ok === true,
    `实际 status=${control.status} ok=${control.body?.ok} out=${String(control.body?.output || '').slice(0, 160)}`);

  /* 污染：删掉沙箱 Cli 副本的 .git ⇒ lake env 依赖校验本地失败（round-03 同族报文） */
  PS(`Remove-Item -LiteralPath '${path.join(SB_WS, '.lake', 'packages', 'Cli', '.git').replace(/'/g, "''")}' -Recurse -Force`);
  A.ok('场景 / 污染必须生效（沙箱 Cli 的 .git 已移除，真实内容根不受影响）',
    !fs.existsSync(path.join(SB_WS, '.lake', 'packages', 'Cli', '.git', 'config')) &&
    fs.existsSync(path.join(REAL_WS, '.lake', 'packages', 'Cli', '.git', 'config')),
    `沙箱 .git 存在=${fs.existsSync(path.join(SB_WS, '.lake', 'packages', 'Cli', '.git', 'config'))}；真实 .git 存在=${fs.existsSync(path.join(REAL_WS, '.lake', 'packages', 'Cli', '.git', 'config'))}`);

  /* ②③ 污染后判卷：必须失败且错误自暴露 */
  console.log('  [污染] 依赖解析失败场景判卷…');
  corrupt = await judge('example : (2 : ℂ) + 2 = 4 := by norm_num');
  const out2 = String(corrupt.body?.output || '');
  const raw2 = String(corrupt.body?.raw || '');
  console.log(`  [污染] status=${corrupt.status} ok=${corrupt.body?.ok} ${corrupt.wallMs}ms`);
  console.log(`  [污染] output=${JSON.stringify(out2.slice(0, 400))}`);

  const DEP_KW = /(URL has changed|git|依赖|dependency|cloning|clone|repository|remote)/i;
  const OLEAN_KW = /(failed to read file|olean)/i;
  A.ok('场景 / 依赖解析失败时判卷必须失败（ok=false）且为业务失败（HTTP 200，非 5xx）',
    corrupt.status === 200 && corrupt.body?.ok === false && corrupt.body?.error === undefined,
    `实际 status=${corrupt.status} ok=${corrupt.body?.ok} error=${corrupt.body?.error}`);

  A.ok('QA-04-formal-006 / 判卷失败输出必须含依赖关键字（URL has changed/git/依赖/…），或至少不得以「failed to read file …olean」为独占诊断 —— 红即 006 复现坐实',
    DEP_KW.test(out2) || !(OLEAN_KW.test(out2) && !DEP_KW.test(out2)),
    `output=${JSON.stringify(out2.slice(0, 400))}`);
}

/* ④ 完整性对拍：真实内容根改前=改后 */
const hashAfter = fingerprint();
const diff = Object.keys(hashBefore).filter(k => hashBefore[k] !== hashAfter[k]);
A.ok('完整性 / 共享只读内容根 SHA256 改前=改后（lake-manifest / Cli .git / mathlib lakefile 全部未被触碰）',
  diff.length === 0 && Object.values(hashBefore).every(Boolean),
  `差异项=${JSON.stringify(diff)}；改前=${JSON.stringify(hashBefore)}`);

/* ---------------- 收尾：停实例 → 清端口 → 清残留进程 → 删沙箱 ---------------- */
try { proc.kill(); } catch { }
await sleep(800);
try { proc.kill('SIGKILL'); } catch { }
await sleep(500);
/* 端口兜底：仍监听则按端口杀 */
const leftPid = String(PS(`Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess`).stdout || '').trim();
if (leftPid) PS(`taskkill /PID ${leftPid} /T /F`);
/* 残留进程兜底：cmdline 含本沙箱路径的 node/lean/lake/git 全部清掉
 * （⚠ 只匹配这四类可执行名——不带名字过滤会把「扫描命令自己的 powershell」也扫进去自杀） */
const strays = String(PS(`Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('node.exe','lean.exe','lake.exe','git.exe') -and $_.CommandLine -like '*qa-harness*05*formal*work*' } | Select-Object ProcessId,Name | ConvertTo-Json -Compress`).stdout || '').trim();
let strayList = [];
try { const j = JSON.parse(strays); strayList = Array.isArray(j) ? j : [j]; } catch { }
for (const s of strayList) PS(`taskkill /PID ${s.ProcessId} /T /F`);
await sleep(500);

junctionAwareRemove(WORK);
const portFreed = !String(PS(`Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess`).stdout || '').trim();
A.ok(`收尾 / 临时端口 ${PORT} 必须释放、无沙箱残留进程、沙箱目录已删除`,
  portFreed && strayList.length === 0 && !fs.existsSync(WORK),
  `端口已释放=${portFreed}；清掉的残留进程=${JSON.stringify(strayList)}；沙箱仍存在=${fs.existsSync(WORK)}`);
A.ok('收尾 / 真实内容根仍完好（核心目录在位）',
  fs.existsSync(path.join(REAL_CONTENT, '01_教材正文')) &&
  fs.existsSync(path.join(REAL_WS, '.lake', 'packages', 'mathlib')),
  undefined);

dumpEvidence('qa-formal-degrade-diagnosis.json', {
  lane: 'formal', script: 'qa-formal-degrade-diagnosis.mjs',
  generatedAt: new Date().toISOString(),
  tempBase: TEMP_BASE, sandbox: SB_CONTENT,
  criterion: 'QA-04-formal-006：依赖解析失败时判卷错误必须自暴露（含依赖关键字），不得伪装成 olean 读失败',
  construction: '沙箱=内容根联接+02_形式化实现实体小文件+packages联接（Cli 实体副本）；污染=删沙箱 Cli 的 .git（本地确定性失败，报文与 round-03 同族：URL has changed + git exit≠0）',
  integrity: { before: hashBefore, after: hashAfter, unchanged: diff.length === 0 },
  control: control && { status: control.status, ok: control.body?.ok, wallMs: control.wallMs, outputHead: String(control.body?.output || '').slice(0, 200) },
  corrupt: corrupt && { status: corrupt.status, ok: corrupt.body?.ok, wallMs: corrupt.wallMs, output: String(corrupt.body?.output || ''), rawHead: String(corrupt.body?.raw || '').slice(0, 600) },
  serverLogTail: log.slice(-8).join('').slice(0, 1500),
});
A.finish();
