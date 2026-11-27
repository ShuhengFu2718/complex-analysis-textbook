/* qa-release-r05-publish-defects.mjs —— ★R-05 publish.ps1 的三处缺陷
 *
 * ★R-05  ① 端到端回归**不得在打包源目录**留 `server/data`、也**不得改写**打包源目录内的
 *           `out.log` / `err.log`（round-02 已证机制成立 —— 本轮复验其是否仍成立）
 *        ② publish.ps1 **不得**把 5175 单端口写死为「断言端口可用」判据
 *           （无关进程占用首选端口不构成「端口不可用」；与 desktop-update.ps1 的 5175..5194 口径对齐）
 *        ③ 许可证缺失时**必须明确判「阻塞首次发布」**（且不得写入版本台账）
 *
 * 口径说明（与 round-02 一致，见 ledger/round-02/release.md 附录 B）：
 *   · ①② 是「**期望的产品行为**」—— 若产品仍存在该缺陷，本用例即为红；
 *     红 = 缺陷仍在（不是用例写错）。这与 R-02 的「预期仍红」是同一类处理。
 *   · ③ 是「期望的产品行为」—— 产品已实现（publish.ps1:267 的文案），故应为绿。
 *
 * 关键取证手法（对 ①，修正 round-02 的探测缺陷）：
 *   端到端脚本 verify-e2e.ps1 把服务端的 $base **写死**为 http://localhost:5175，
 *   而服务端读 PORT 环境变量。round-02 的探测因泳道 harness 导出了 PORT=<泳道端口>
 *   而**端口错配**，写库请求打空 ⇒ `server/data` 的污染被掩盖（round-02 B-06 记录了残留进程）。
 *   本轮：**清掉 PORT 继承**（服务端回落默认 5175，与脚本写死的 base 一致）
 *   ⇒ 写库真正发生 ⇒ 污染可被实测。
 *   端到端脚本在**打包源目录的副本**上运行（与 publish.ps1 调用的相对位置等价），
 *   以免污染工位的 Channal_5_Windows 本体（那会让后续打包报 E_SOURCE_DATA_DIRTY）。
 *
 * 隔离约定：一切写入目标都在 LANE_ROOT（工位）之下；真实仓库只读。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { fileSha256, psq, runPsInline, copyTree } from './_relutil.mjs';
import {
  WS, PUBLISH, BUILD_DIR, WORK_DIR, VERSIONS_JSON,
  bumpVersion, nextUnreleasedVersion, packRelease, ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'r05-publish-defects');

console.log('⓪ 准备工位夹具');
rmrf(WORK);
ensureDir(WORK);
ensureDir(path.join(WORK, 'empty-source-data'));

const target = nextUnreleasedVersion();
console.log(`   目标版本 ${target}`);
const versionsBefore = fileSha256(VERSIONS_JSON);
const bump = bumpVersion(target);
let pkgOk = false;
try {
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  pkgOk = rp.code === 0;
  A.ok('打包成功（publish 的前置产物齐备）', pkgOk, `code=${rp.code} ${rp.combined.slice(-220).replace(/\s+/g, ' ')}`);
} finally { bump.restore(); }
if (!pkgOk) { console.error('打包失败，publish 无法测试'); A.finish(); }

const evidence = { round: '03', lane: 'release', test: 'r05-publish-defects', target, scenarios: {} };

/* ============================================================
 * ① 端到端回归在打包源目录的污染
 * ============================================================ */
console.log('① 端到端回归（verify-e2e.ps1）在打包源目录的写入污染');
{
  /* 打包源目录的**副本**（工位内）：verify-e2e.ps1 写的是「它自己所在目录树」，
     故用一份与打包源同构的副本来观测，避免污染工位的 Channal_5_Windows 本体。 */
  const srcCopy = path.join(WORK, 'publish-src', 'Channal_5_Windows');
  ensureDir(path.join(WORK, 'publish-src'));
  console.log('   复制打包源副本用于观测…');
  copyTree(path.join(WS, 'Channal_5_Windows'), srcCopy);

  const e2e = path.join(srcCopy, 'verify-e2e.ps1');
  const dataDir = path.join(srcCopy, 'server', 'data');
  const logFiles = ['out.log', 'err.log'].map((n) => path.join(srcCopy, 'server', n));
  const before = logFiles.map((p) => { try { return fs.statSync(p).mtimeMs; } catch { return null; } });
  const dataBefore = fs.existsSync(dataDir) ? fs.readdirSync(dataDir, { recursive: true }).length : 0;

  /* 记录运行前的 node 进程集合：端到端脚本用 `Start-Process node index.js` 启动服务端，
     其命令行**不含**目录路径（无法按路径精确定位），故用「运行前后的进程差集」来识别
     本用例自己拉起的那一个 —— 绝不按端口批量结束进程（5175 可能被其它工作负载占用）。 */
  const nodePids = () => {
    const r = runPsInline(
      `Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | ` +
      `ForEach-Object { $_.ProcessId }`,
      { timeoutMs: 60000 });
    return new Set(r.stdout.split(/\r?\n/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).map(Number));
  };
  const pidsBefore = nodePids();

  /* 复现真实发布场景：服务端读 PORT，脚本写死 base=5175 ⇒ 端口必须一致。
     泳道 harness 会导出 PORT（泳道端口），必须清掉，否则端口错配、写库打空。 */
  const env = { ...process.env };
  delete env.PORT;
  delete env.C5_DATA_DIR;
  /* 内容根：副本里的 server/../Channal_3_Content 不存在 ⇒ 显式指向工位的内容联接，
     否则服务端会走「内容缺失」路径，后续接口行为与真实发布场景不一致。 */
  env.C5_CONTENT_DIR = path.join(WS, 'Channal_3_Content');

  const r = await new Promise((resolve) => {
    const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & '${psq(e2e)}'`],
      { cwd: srcCopy, encoding: 'utf8', env });
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { out += d.toString(); });
    const killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 150000);
    child.on('exit', (code) => { clearTimeout(killer); resolve({ code, out, killed: code === null }); });
  });

  const dataAfter = fs.existsSync(dataDir) ? fs.readdirSync(dataDir, { recursive: true }).length : 0;
  const polluted = [];
  if (fs.existsSync(dataDir)) {
    for (const it of fs.readdirSync(dataDir, { recursive: true })) polluted.push(String(it));
  }
  const logsTouched = logFiles.map((p, i) => {
    let m = null; try { m = fs.statSync(p).mtimeMs; } catch { /* ignore */ }
    return {
      file: path.basename(p),
      before: before[i], after: m,
      changed: before[i] !== null && m !== null && m > before[i],
    };
  });
  const e2eHit5175 = /localhost:5175/.test(r.out);
  const progressPosted = /进度含 ch03-goursat-rect-04/.test(r.out);
  console.log(`   verify-e2e 退出码 ${r.code}（${r.killed ? '被超时终止' : '自行结束'}）`);
  console.log(`   打包源 server/data 项数：${dataBefore} → ${dataAfter}`);
  console.log(`   源内日志被改写：${logsTouched.filter((x) => x.changed).map((x) => x.file).join(',') || '无'}`);
  console.log(`   端到端脚本命中写死端口 5175：${e2eHit5175}；进度写入已发生：${progressPosted}`);

  A.ok('★R-05 端到端回归（verify-e2e.ps1）的服务端与脚本使用同一端口（写死 5175）',
    e2eHit5175, e2eHit5175 ? '脚本内 $base=http://localhost:5175' : '未命中');
  A.ok('★R-05 探测有效：端到端回归确实执行到了写库步骤（进度写入已发生）',
    progressPosted || dataAfter > 0,
    `progressPosted=${progressPosted} dataAfter=${dataAfter}`);
  A.ok('★R-05 端到端回归**不得**在打包源目录留下 server/data（否则后续打包报 E_SOURCE_DATA_DIRTY）',
    dataAfter === 0,
    dataAfter ? `打包源残留 ${dataAfter} 项：${polluted.slice(0, 6).join(', ')}` : '无残留');
  A.ok('★R-05 端到端回归**不得**改写打包源目录内的既有日志文件（out.log / err.log）',
    logsTouched.every((x) => !x.changed),
    logsTouched.filter((x) => x.changed).map((x) => x.file).join(',') || '');

  /* 清理：端到端脚本启动的服务端子进程不会自行退出（round-02 的 B-06）。
     **只回收本用例自己拉起的进程**：用「运行前后的 node 进程差集」定位，
     再按端口核对（必须是监听 5175 的那一个），绝不批量结束端口上的其它进程。 */
  const pidsAfter = nodePids();
  const spawned = [...pidsAfter].filter((p) => !pidsBefore.has(p));
  const listener = runPsInline(
    `Get-NetTCPConnection -LocalPort 5175 -State Listen -ErrorAction SilentlyContinue | ` +
    `ForEach-Object { $_.OwningProcess }`,
    { timeoutMs: 60000 });
  const listenerPids = listener.stdout.split(/\r?\n/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).map(Number);
  const toKill = spawned.filter((p) => listenerPids.includes(p));
  let killed = 0;
  for (const pid of toKill) {
    const r = runPsInline(`try { Stop-Process -Id ${pid} -Force -ErrorAction Stop; 'ok' } catch { 'fail' }`, { timeoutMs: 30000 });
    if (r.stdout.includes('ok')) killed++;
  }
  console.log(`   本次拉起的 node 进程=${JSON.stringify(spawned)}；5175 监听者=${JSON.stringify(listenerPids)}；已回收=${killed}`);
  A.ok('★R-05 端到端回归拉起的服务端进程已按「本次拉起者」精确回收（未波及端口上的其它进程）',
    killed === toKill.length,
    `拉起=${spawned.length} 回收=${killed}`);

  evidence.scenarios.e2e = {
    exitCode: r.code, killed: r.killed, dataBefore, dataAfter, polluted: polluted.slice(0, 40),
    logsTouched, e2eHit5175, progressPosted, tail: r.out.slice(-800),
  };
}

/* ============================================================
 * ②③ publish.ps1 的端口判据与许可证判据
 * ============================================================ */
console.log('② 端口判据与许可证判据（publish 静态 + 动态两腿）');
{
  const src = fs.readFileSync(PUBLISH, 'utf8');

  /* --- 静态腿：publish.ps1 是否把 5175 单端口写死为「断言端口可用」判据 --- */
  const hardcodedPort = /^\s*\$port\s*=\s*5175\s*$/m.test(src);
  const portCheckUsesGetNet = /Get-NetTCPConnection\s+-LocalPort\s+\$port/.test(src);
  const hasRangeProbe = /5194|5181|\.\.5194|\.\.5199/.test(src);
  const hasOwnerCheck = /OwningProcess|Get-Process|appPorts|otherPorts|CourseApp/.test(src);
  console.log(`   静态：$port=5175 硬编码=${hardcodedPort}；单端口探测=${portCheckUsesGetNet}；范围探测=${hasRangeProbe}；归属判定=${hasOwnerCheck}`);

  A.ok('★R-05 publish.ps1 的「断言端口可用」**不得**把 5175 单端口写死为判据',
    !(hardcodedPort && portCheckUsesGetNet && !hasRangeProbe),
    hardcodedPort
      ? `publish.ps1 硬编码 $port = 5175 并用 Get-NetTCPConnection -LocalPort $port 判占用（无 5175..5194 范围探测、无占用者归属判定）`
      : '未发现单端口硬编码');

  /* --- 动态腿：无关进程占用 5175 时 publish 不应判「端口不可用」 --- */
  const occupyCode = `const http=require('http');http.createServer((q,s)=>s.end('x')).listen(5175,'127.0.0.1',()=>console.log('READY'));`;
  const occupier = spawn(process.execPath, ['-e', occupyCode], { stdio: ['ignore', 'pipe', 'pipe'] });
  const occReady = await new Promise((resolve) => {
    let buf = '';
    const to = setTimeout(() => resolve(false), 20000);
    occupier.stdout.on('data', (d) => { buf += d.toString(); if (buf.includes('READY')) { clearTimeout(to); resolve(true); } });
  });
  A.ok('★R-05 无关监听器已占用 5175（动态腿前置）', occReady, '');

  /** 跑 publish.ps1（版本号显式给出；缺更新说明等项不作为本用例的判据）。
   *  v1.6.1 / REL-2 端口范围化：5175 被无关占用时 publish 回退下一端口继续跑**完整十项**
   *  （不再短路 ⑤⑥）⇒ 有界超时从 420 s 提到 1500 s（round-05 实测 publish 全程 >9 分钟），
   *  否则 publish 被杀、报告 JSON 不落盘、动态判据全部失据。 */
  async function runPublish() {
    return new Promise((resolve) => {
      const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
        `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & '${psq(PUBLISH)}' -Version '${psq(target)}'`],
        { cwd: WS, encoding: 'utf8' });
      let out = '';
      child.stdout.on('data', (d) => { out += d.toString(); });
      child.stderr.on('data', (d) => { out += d.toString(); });
      const killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 1500000);
      child.on('exit', (code) => { clearTimeout(killer); resolve({ code, out, killed: code === null }); });
    });
  }

  /* 场景 A：仓库根无许可证 */
  const licensePath = path.join(WS, 'LICENSE');
  if (fs.existsSync(licensePath)) rmrf(licensePath);
  const publishA = await runPublish();
  try { occupier.kill('SIGKILL'); } catch { /* ignore */ }

  const reportPath = path.join(BUILD_DIR, 'reports', `publish-check-${target}.json`);
  const reportA = fs.existsSync(reportPath) ? readJsonSafe(reportPath) : null;
  const chk = (rep, name) => (rep && Array.isArray(rep.checks)) ? rep.checks.find((c) => c.name === name) : null;
  const portChkA = chk(reportA, '断言端口可用');
  const licChkA = chk(reportA, '许可证文件存在');
  console.log(`   publish(无许可证) 退出码 ${publishA.code}；报告结论 ${reportA?.checks?.length ?? 0} 条；失败项 ${(reportA?.failed || []).join('、')}`);
  console.log(`   端口判据：${portChkA ? (portChkA.ok ? 'PASS' : 'FAIL') : '未登记'} ${portChkA?.detail || ''}`);
  console.log(`   许可证判据：${licChkA ? (licChkA.ok ? 'PASS' : 'FAIL') : '未登记'} ${licChkA?.detail || ''}`);

  A.ok('★R-05 publish 产出可机读检查报告（每项含 name/ok/detail）',
    !!reportA && Array.isArray(reportA.checks) && reportA.checks.length > 0
      && reportA.checks.every((c) => typeof c.name === 'string' && typeof c.ok === 'boolean'),
    reportA ? `checks=${reportA.checks.length}` : `未生成：${reportPath}`);

  /* ② 动态判据：无关进程占用 5175 时，publish 不应判「端口不可用」 */
  A.ok('★R-05 无关进程占用 5175 时 publish **不**判「断言端口不可用」',
    !!portChkA && portChkA.ok === true,
    portChkA ? `ok=${portChkA.ok} detail=${portChkA.detail}` : '报告中无该项');

  /* ③ 许可证缺失：必须明确判「阻塞首次发布」，且不得写入版本台账 */
  A.ok('★R-05 许可证缺失时第 ⑩ 项被单独登记为不通过', !!licChkA && licChkA.ok === false,
    licChkA ? `ok=${licChkA.ok} detail=${licChkA.detail}` : '报告中无该项');
  A.ok('★R-05 许可证缺失时明确判「阻塞首次发布」',
    !!licChkA && /阻塞首次发布/.test(String(licChkA.detail || '')),
    licChkA ? licChkA.detail : '报告中无该项');
  A.ok('★R-05 许可证缺失时 publish 以非零码退出', publishA.code !== 0, `code=${publishA.code}`);
  A.ok('★R-05 许可证缺失时不得写入版本台账', fileSha256(VERSIONS_JSON) === versionsBefore,
    `台账摘要变化=${fileSha256(VERSIONS_JSON) !== versionsBefore}`);

  evidence.scenarios.publishA = {
    exitCode: publishA.code, reportPath, reportFound: !!reportA,
    portCheck: portChkA, license: licChkA, failed: reportA?.failed || [],
    static: { hardcodedPort, portCheckUsesGetNet, hasRangeProbe, hasOwnerCheck },
  };

  /* 场景 B：仓库根放入许可证夹具 ⇒ 第 ⑩ 项转绿（证明该项是动态判定而非恒红） */
  const occupier2 = spawn(process.execPath, ['-e', occupyCode], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve) => {
    let buf = '';
    const to = setTimeout(() => resolve(false), 20000);
    occupier2.stdout.on('data', (d) => { buf += d.toString(); if (buf.includes('READY')) { clearTimeout(to); resolve(true); } });
  });
  fs.writeFileSync(licensePath, 'QA-03-release fixture license（工位内夹具，仅用于验证第 ⑩ 项的动态判定）\n', 'utf8');
  const publishB = await runPublish();
  try { occupier2.kill('SIGKILL'); } catch { /* ignore */ }
  rmrf(licensePath);
  const reportB = fs.existsSync(reportPath) ? readJsonSafe(reportPath) : null;
  const licChkB = chk(reportB, '许可证文件存在');
  console.log(`   publish(有许可证) 退出码 ${publishB.code}；许可证判据：${licChkB ? (licChkB.ok ? 'PASS' : 'FAIL') : '未登记'}`);

  A.ok('★R-05 许可证存在时第 ⑩ 项判为通过（证明该项是动态判定而非恒红）',
    !!licChkB && licChkB.ok === true, licChkB ? `detail=${licChkB.detail}` : '报告中无该项');
  A.ok('★R-05 许可证夹具已从工位清理（不残留于工位根）', !fs.existsSync(licensePath), '');

  evidence.scenarios.publishB = { exitCode: publishB.code, license: licChkB, failed: reportB?.failed || [] };
}

const ev = dumpEvidence('r05-publish-defects.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
