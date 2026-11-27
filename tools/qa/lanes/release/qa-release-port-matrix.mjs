/* qa-release-port-matrix.mjs —— 端口占用矩阵（★R-04）
 *
 * ★R-04  端口占用矩阵：5175 / 5176..5194 / 全占用 三态
 *         × {桌面更新, publish, selfcheck, apply-update 回退探测} 的期望行为钉死
 *
 * 期望行为（来自 winapp_build/main-src/lib/port-probe.js 的 5175..5194 线性回退口径）：
 *   · 「无关进程」占用首选端口 **不构成**「应用正在运行」的证据 ⇒ 桌面更新 / publish 均不失败
 *   · 自检与回退探测的候选范围是 5181..5199 ⇒ 5175..5194 被占时仍能绕开
 *   · 只有当占用者**就是本应用自身**（CourseApp 壳进程 / 本安装目录的 server/index.js 进程）才阻断
 *
 * 用法：node qa-release-port-matrix.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { runPs, runPsInline, psq, dirFingerprint, diffFingerprints } from './_relutil.mjs';
import {
  WS, TOOLS, BUILD_DIR, WORK_DIR, SELFCHECK, PUBLISH,
  bumpVersion, nextUnreleasedVersion, packRelease, makeFaultPackage, cloneInstall,
  applyUpdate, readSelfCheckState, readJsonSafe, ensureDir, rmrf,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'port-matrix');
const DESKTOP_TEST = path.join(TOOLS, 'test-desktop-update.ps1');

/* ---------------- 占用端口的夹具 ---------------- */
function occupy(ports) {
  if (!ports.length) return { stop() {}, ports: [] };
  const code = `const http=require('http');const ps=${JSON.stringify(ports)};let n=0;` +
    `for(const p of ps){const s=http.createServer((q,r)=>r.end('x'));s.on('error',e=>{console.error('BIND '+p+' '+e.code);process.exit(3);});` +
    `s.listen(p,'127.0.0.1',()=>{n++;if(n===ps.length)console.log('READY');});}`;
  const child = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d.toString(); });
  const ready = new Promise((resolve) => {
    let buf = '';
    const to = setTimeout(() => resolve(false), 20000);
    child.stdout.on('data', d => {
      buf += d.toString();
      if (buf.includes('READY')) { clearTimeout(to); resolve(true); }
    });
    child.on('exit', () => { clearTimeout(to); resolve(false); });
  });
  return {
    child, ports, stderr: () => stderr,
    async waitReady() { return ready; },
    stop() { try { child.kill('SIGKILL'); } catch { /* ignore */ } },
  };
}

function listeningPorts(from, to) {
  const r = runPsInline(
    `$c = Get-NetTCPConnection -LocalPort (${from}..${to}) -State Listen -ErrorAction SilentlyContinue; ` +
    `$c | ForEach-Object { [int]$_.LocalPort } | Sort-Object -Unique`,
    { timeoutMs: 60000 });
  return r.stdout.split(/\r?\n/).map(s => s.trim()).filter(s => /^\d+$/.test(s)).map(Number);
}

/* 清理本工位起的后端进程（publish 的端到端回归会启动它们） */
function killWsServers() {
  const marker = path.join(WS, 'Channal_5_Windows', 'server');
  runPsInline(
    `Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | ` +
    `Where-Object { $_.CommandLine -and $_.CommandLine -like '*${psq(marker)}*' } | ` +
    `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    { timeoutMs: 60000 });
}

/* ---------------- 准备：打包一个可更新的发布包 ---------------- */
console.log('⓪ 准备（打包发布包，供 apply-update 回退探测用例使用）');
rmrf(WORK); ensureDir(WORK);
const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let pkgZip = null, pkgManifest = null;
try {
  ensureDir(path.join(WORK, 'empty-source-data'));
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-260).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
  pkgManifest = path.join(BUILD_DIR, 'checksums.sha256');
} finally { bump.restore(); }
if (!fs.existsSync(pkgZip)) { console.error('发布包缺失'); A.finish(); }

/* ---------------- 占用状态定义 ---------------- */
const CELLS = [
  { id: 'M1', name: '5175 被无关进程占用', ports: [5175] },
  { id: 'M2', name: '5176..5194 被无关进程占用（5175 空闲）', ports: Array.from({ length: 19 }, (_, i) => 5176 + i) },
  { id: 'M3', name: '5175..5194 全部被无关进程占用', ports: Array.from({ length: 20 }, (_, i) => 5175 + i) },
  { id: 'M4', name: '5181..5199（自检候选范围）全部被占用', ports: Array.from({ length: 19 }, (_, i) => 5181 + i) },
];

const matrix = [];
const results = {};

/* ================= M1 / M2 / M3：桌面更新 ================= */
for (const cell of CELLS.filter(c => ['M1', 'M2', 'M3'].includes(c.id))) {
  console.log(`① [${cell.id}] ${cell.name} → 桌面更新链路`);
  const occ = occupy(cell.ports);
  const ready = await occ.waitReady();
  A.ok(`[${cell.id}] 无关监听器已就绪（${cell.ports.length} 个端口）`, ready, occ.stderr().slice(0, 200));
  const busy = await listeningPorts(5175, 5199);
  const r = runPs(DESKTOP_TEST, [], { cwd: WS, timeoutMs: 900000 });
  const summary = (r.combined.match(/\[desktop-update-test\] PASS (\d+) \/ FAIL (\d+)/) || []);
  const appRunning = /E_APP_RUNNING/.test(r.combined);
  console.log(`   test-desktop-update exit=${r.code} PASS ${summary[1]}/FAIL ${summary[2]} E_APP_RUNNING=${appRunning}`);
  results[`desktop-${cell.id}`] = { cell: cell.name, exitCode: r.code, pass: summary[1], fail: summary[2], appRunning, busyPorts: busy.length };
  matrix.push({ subject: 'desktop-update', cell: cell.id, exitCode: r.code, pass: summary[1], fail: summary[2], appRunning });

  A.ok(`★R-04 [${cell.id}] 桌面更新在「${cell.name}」下不因无关进程占用而失败`,
    r.code === 0 && !appRunning,
    `exit=${r.code} E_APP_RUNNING=${appRunning} ${summary[1]}/${summary[2]}`);
  occ.stop();
}

/* ================= M1 / M3 / M4：自检端口绕开 ================= */
for (const cell of CELLS.filter(c => ['M1', 'M3', 'M4'].includes(c.id))) {
  console.log(`② [${cell.id}] ${cell.name} → 自检端口选择`);
  const occ = occupy(cell.ports);
  const ready = await occ.waitReady();
  A.ok(`[${cell.id}] 无关监听器已就绪`, ready, occ.stderr().slice(0, 200));
  const stageDir = path.join(BUILD_DIR, 'stage');
  const r = runPs(SELFCHECK, ['-InstallDir', stageDir], { cwd: WS, env: { C5_TIMEOUT_MS: '120000' }, timeoutMs: 1200000 });
  const portBusy = /E_PORT_BUSY/.test(r.combined);
  const sc = readSelfCheckState(stageDir);
  const usedPort = sc.summary?.port ?? null;
  console.log(`   selfcheck exit=${r.code} 选中端口=${usedPort} E_PORT_BUSY=${portBusy}`);
  results[`selfcheck-${cell.id}`] = { cell: cell.name, exitCode: r.code, usedPort, portBusy };
  matrix.push({ subject: 'selfcheck', cell: cell.id, exitCode: r.code, usedPort, portBusy });

  if (cell.id === 'M4') {
    A.ok(`★R-04 [${cell.id}] 自检候选范围全部被占用时明确报 E_PORT_BUSY（不静默挂起）`,
      r.code !== 0 && portBusy, `exit=${r.code} E_PORT_BUSY=${portBusy}`);
  } else {
    /* 断言口径：本单元的被测对象是「自检的端口选择」，不是「自检整体是否通过」。
       v1.6.1 修复后（ADJ 口径修正 + 内容清理收口）：1-purity / 2-content 已通过，
       自检整体**可能全绿**（exit 0）——失败点断言改为条件哨兵（见下）。 */
    A.ok(`★R-04 [${cell.id}] 自检在「${cell.name}」下能绕开并选出候选范围内**未被占用**的端口`,
      usedPort !== null && usedPort >= 5181 && usedPort <= 5199 && !cell.ports.includes(usedPort),
      `exit=${r.code} 选中端口=${usedPort}（占用集 ${cell.ports[0]}..${cell.ports[cell.ports.length - 1]}）`);
    /* 退出码非 0 的原因必须与端口无关：失败点应是四个必需步之一（1-purity/2-content/
       3-capability/4-regression），而不是「端口不可用」。
       v1.6.1 修复后净化门禁（1-purity）已通过 ⇒ 自检可能全绿（exit 0）——
       本断言改为条件哨兵：全绿时空真；非零时失败点必须落在必需步（不锁定具体步骤名）。 */
    const scFail = readSelfCheckState(stageDir);
    const firstFail = (scFail.summary?.required || []).find(x => String(x.State).toLowerCase() !== 'pass');
    A.ok(`★R-04 [${cell.id}] 自检的失败点不是端口（与端口口径解耦；全绿时本断言空真）`,
      r.code === 0 || (!!firstFail && ['1-purity', '2-content', '3-capability', '4-regression'].includes(String(firstFail.Name))),
      `exit=${r.code} 首个失败步=${firstFail?.Name || '(无)'} state=${firstFail?.State}`);
  }
  occ.stop();
}

/* ================= M3：apply-update 回退探测 ================= */
console.log('③ [M3] 5175..5194 全占用 → apply-update 回退探测');
{
  const occ = occupy(CELLS.find(c => c.id === 'M3').ports);
  const ready = await occ.waitReady();
  A.ok('[M3] 无关监听器已就绪', ready, occ.stderr().slice(0, 200));
  const inst = cloneInstall('port-matrix-rollback');
  const before = dirFingerprint(inst.dataDir);
  const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault'), [
    { relPath: 'server/verify-local.mjs', mode: 'exit1' },
  ]);
  const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 90000 });
  const after = dirFingerprint(inst.dataDir);
  const diff = diffFingerprints(before, after);
  const j = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const probeHint = /未能在当前目录启动|诊断日志/.test(r.combined);
  console.log(`   apply exit=${r.code} journal=${j?.phase} dataDiff=${diff.length}`);
  results['rollback-M3'] = { exitCode: r.code, phase: j?.phase, dataDiff: diff.length };
  matrix.push({ subject: 'apply-update-rollback', cell: 'M3', exitCode: r.code, phase: j?.phase });

  A.ok('★R-04 [M3] 回退探测在 5175..5194 被占时仍能完成回退（journal=rolled-back）',
    r.code !== 0 && j?.phase === 'rolled-back', `exit=${r.code} phase=${j?.phase}`);
  A.ok('★R-04 [M3] 回退后学习记录逐文件零变化', diff.length === 0,
    diff.length ? diff.slice(0, 5).join('; ') : `${before.files.length} 个文件全等`);
  occ.stop();
}

/* ================= M1：publish 的端口门禁 ================= */
console.log('④ [M1] 5175 被无关进程占用 → publish 的端口门禁');
{
  const versionsBackup = fs.readFileSync(path.join(WS, 'release', 'versions.json'));
  const bump2 = bumpVersion(target);
  try {
    const occ = occupy([5175]);
    const ready = await occ.waitReady();
    A.ok('[M1] 无关监听器已就绪', ready, occ.stderr().slice(0, 200));
    /* REL-2 端口范围化后：5175 被无关进程占用时 publish **回退下一空闲端口**继续跑完整十项
       （不再短路 ⑤⑥）—— 端口判据本身判 PASS；整个运行变重，有界超时提到 1500 s
       （round-05 实测 publish 全程 >9 分钟）。 */
    const r = runPs(PUBLISH, [], { cwd: WS, timeoutMs: 1500000 });
    const reportPath = path.join(BUILD_DIR, 'reports', `publish-check-${target}.json`);
    const report = fs.existsSync(reportPath) ? readJsonSafe(reportPath) : null;
    const portCheck = report && Array.isArray(report.checks)
      ? report.checks.find(c => c.name === '断言端口可用') : null;
    const failed = report && Array.isArray(report.failed) ? report.failed : [];
    console.log(`   publish exit=${r.code} 端口检查=${portCheck ? (portCheck.ok ? 'ok' : 'fail') : '未执行'} 失败项=${failed.join('、')}`);
    results['publish-M1'] = { exitCode: r.code, portCheck, failed };
    matrix.push({ subject: 'publish', cell: 'M1', exitCode: r.code, portCheck: portCheck ? portCheck.ok : null });

    A.ok('★R-04 publish 在「5175 被无关进程占用」时执行了端口检查', !!portCheck,
      report ? `失败项=${failed.join('、')}` : '未生成检查报告');
    A.ok('★R-04 publish 在「5175 被无关进程占用」时不判「断言端口不可用」（端口口径应与桌面外壳一致）',
      !!portCheck && portCheck.ok === true,
      portCheck ? `ok=${portCheck.ok} detail=${portCheck.detail}` : '未生成检查报告');
    occ.stop();
  } finally {
    killWsServers();
    try { fs.writeFileSync(path.join(WS, 'release', 'versions.json'), versionsBackup); } catch { /* ignore */ }
    bump2.restore();
  }
}

const evidence = { round: '02', lane: 'release', test: 'port-matrix', target, matrix, results };
const ev = dumpEvidence('port-matrix.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
