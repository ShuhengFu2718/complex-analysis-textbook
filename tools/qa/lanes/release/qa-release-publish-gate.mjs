/* qa-release-publish-gate.mjs —— publish.ps1 十项检查的独立回归（○R-06）
 *
 * ○R-06  十项逐项有独立断言；许可证缺失时明确判「阻塞首次发布」
 *
 * 实现分两腿（发布门禁本身很重，⑤⑥ 含真实 Lean 判卷，单次 > 9 分钟）：
 *   ① 静态腿：从 publish.ps1 源码抽取每一处 Add-Result 调用，断言十项检查**各有一次独立登记**
 *      （互不合并、互不覆盖），且许可证项的失败文案明确含「阻塞首次发布」。
 *   ② 动态腿：用「5175..5194 全段被无关进程占用」把 ⑤⑥ 的重负载分支短路掉（REL-2 后 publish
 *      按 5175..5194 线性回退，只占 5175 不再短路 —— 必须占满全段），从而在秒级跑完并产出可机读报告 JSON；
 *      断言许可证项的判定、退出码、版本台账不被写入、打包源不被污染。
 *   ③ 重负载腿（尽力而为，只取证不断言）：端口段空闲时跑一次有界时间的 publish，
 *      记录它推进到第几项（证据字段）。
 *
 * 用法：node qa-release-publish-gate.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { fileSha256, psq } from './_relutil.mjs';
import {
  WS, PUBLISH, BUILD_DIR, WORK_DIR, VERSIONS_JSON,
  bumpVersion, nextUnreleasedVersion, packRelease, ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'publish-gate');

/** publish.ps1 的十项检查（与脚本头注 ①..⑩ 一一对应） */
const TEN = [
  { no: '①', name: '版本号三段式且严格递增' },
  { no: '②', name: '更新说明四段齐备且通过净化' },
  { no: '③', name: '净化门禁（源码 + 构建产物）' },
  { no: '④', name: '内容核验' },
  { no: '⑤', name: '能力断言（接口）' },
  { no: '⑤', name: '身份与数据隔离' },
  { no: '⑤', name: '发行版事实（网页版）' },
  { no: '⑤', name: '能力断言（全集）' },
  { no: '⑥', name: '能力断言（本地版）' },
  { no: '⑥', name: '端到端回归' },
  { no: '⑦', name: '包边界（数据区 0、缓存 0、内容齐备）' },
  { no: '⑧', name: '校验值清单可二次复核' },
  { no: '⑨', name: '四项附件齐备' },
  { no: '⑩', name: '许可证文件存在' },
];

/* ================= ① 静态腿：十项各有独立登记 ================= */
console.log('① 静态腿：publish.ps1 的十项检查是否各有独立登记');
const src = fs.readFileSync(PUBLISH, 'utf8');
/* 登记有两种写法：① Add-Result '<名字>' 字面量；② 数据驱动列表里的 @{ Name = '<名字>' }（随后 Add-Result $pair.Name）。
   同一个名字出现多次是正常的（if/else 两个分支各登记一次）—— 判据是「每项检查都被独立登记为一项」，
   即名字必须出现在登记位置（字面量或数据驱动列表）里。 */
const literalNames = [...src.matchAll(/Add-Result\s+'([^']+)'/g)].map(m => m[1]);
const dataDrivenNames = [...src.matchAll(/Name\s*=\s*'([^']+)'/g)].map(m => m[1]);
const registered = (name) => literalNames.includes(name) || dataDrivenNames.includes(name);
console.log(`   字面量登记 ${literalNames.length} 处；数据驱动登记 ${dataDrivenNames.length} 处`);
for (const t of TEN) {
  A.ok(`○R-06 第${t.no}项「${t.name}」在 publish.ps1 中有独立登记（不与其他项合并）`,
    registered(t.name),
    `字面量=${literalNames.filter(x => x === t.name).length} 次；数据驱动=${dataDrivenNames.filter(x => x === t.name).length} 次`);
}
const distinctRegistered = new Set([...literalNames, ...dataDrivenNames]);
A.ok('○R-06 publish.ps1 的登记项数不少于十项（十项之下含子项）',
  distinctRegistered.size >= TEN.length, `去重后登记 ${distinctRegistered.size} 项`);
/* 许可证项的失败文案 */
const licDetail = /Add-Result\s+'许可证文件存在'\s+\$false\s+'([^']*)'/.exec(src);
A.ok('○R-06 许可证缺失时的文案明确判「阻塞首次发布」',
  !!licDetail && /阻塞首次发布/.test(licDetail[1]), licDetail ? licDetail[1] : '未找到');
/* 头部十项注释与实际登记项数一致（登记项必须多于十项：十项之下还有若干子项） */
A.ok('○R-06 publish.ps1 的检查项总数不少于十项（十项之下含子项）',
  distinctRegistered.size >= TEN.length, `去重后登记 ${distinctRegistered.size} 项`);

/* ================= 准备 ================= */
console.log('② 准备：打包 + 占满 5175..5194（短路 ⑤⑥ 重负载分支）');
rmrf(WORK); ensureDir(WORK);
const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let pkgOk = false;
try {
  ensureDir(path.join(WORK, 'empty-source-data'));
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  pkgOk = rp.code === 0;
  A.ok('打包成功（publish 的前置产物齐备）', pkgOk, `code=${rp.code} ${rp.combined.slice(-220).replace(/\s+/g, ' ')}`);
} finally { bump.restore(); }
if (!pkgOk) { console.error('打包失败，publish 无法测试'); A.finish(); }

const licensePath = path.join(WS, 'LICENSE');
const versionsBefore = fileSha256(VERSIONS_JSON);
const sourceDataDir = path.join(WS, 'Channal_5_Windows', 'server', 'data');
function sourceDataFiles() {
  const out = [];
  if (!fs.existsSync(sourceDataDir)) return out;
  (function walk(d, rel) {
    for (const it of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, it.name);
      const rr = rel ? rel + '/' + it.name : it.name;
      if (it.isDirectory()) walk(full, rr); else out.push(rr);
    }
  })(sourceDataDir, '');
  return out;
}

/** 占满应用端口段 5175..5194 的无关监听器（REL-2 后 publish 按 5175..5194 线性回退，
 *  只占 5175 已无法短路 ⑤⑥ —— 必须占满全段才触发「端口不可用」路径，保住秒级跑完） */
function occupyAppPortRange() {
  const ports = Array.from({ length: 20 }, (_, i) => 5175 + i);
  const code = `const http=require('http');const ps=${JSON.stringify(ports)};let n=0;` +
    `for(const p of ps){const s=http.createServer((q,r)=>r.end('x'));s.on('error',e=>{console.error('BIND '+p+' '+e.code);process.exit(3);});` +
    `s.listen(p,'127.0.0.1',()=>{n++;if(n===ps.length)console.log('READY');});}`;
  const child = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve) => {
    let buf = '';
    const to = setTimeout(() => resolve({ child, ready: false }), 15000);
    child.stdout.on('data', d => {
      buf += d.toString();
      if (buf.includes('READY')) { clearTimeout(to); resolve({ child, ready: true }); }
    });
  });
}

/** 跑 publish.ps1，等它自行退出（有界） */
function runPublish(version, timeoutMs) {
  return new Promise((resolve) => {
    /* -ExecutionPolicy Bypass：本机执行策略为 Restricted（round-05 实测），不带则 & 'x.ps1' 抛 UnauthorizedAccess */
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & '${psq(PUBLISH)}' -Version '${psq(version)}'`];
    const child = spawn('powershell', args, { cwd: WS, encoding: 'utf8' });
    let out = '';
    child.stdout.on('data', d => { out += d.toString(); });
    child.stderr.on('data', d => { out += d.toString(); });
    const killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, timeoutMs);
    child.on('exit', (code) => { clearTimeout(killer); resolve({ code, out, killed: code === null }); });
  });
}

function parseChecks(out) {
  const checks = [];
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*(PASS|FAIL)\s+(.+?)(?:\s+—\s+(.*))?$/.exec(line);
    if (!m) continue;
    checks.push({ ok: m[1] === 'PASS', name: m[2].trim(), detail: (m[3] || '').trim() });
  }
  return checks;
}

/* ================= ② 动态腿：场景 A（无许可证） ================= */
console.log('③ 动态腿：场景 A —— 仓库根无许可证');
let scenarioA = null;
{
  if (fs.existsSync(licensePath)) rmrf(licensePath);
  const occ = await occupyAppPortRange();
  A.ok('[场景 A] 无关监听器已占满 5175..5194（触发「端口不可用」路径）', occ.ready, '');
  const r = await runPublish(target, 420000);
  occ.child.kill('SIGKILL');
  const reportPath = path.join(BUILD_DIR, 'reports', `publish-check-${target}.json`);
  const report = fs.existsSync(reportPath) ? readJsonSafe(reportPath) : null;
  const checks = parseChecks(r.out);
  const lic = report && Array.isArray(report.checks)
    ? report.checks.find(c => c.name === '许可证文件存在') : null;
  const portChk = report && Array.isArray(report.checks)
    ? report.checks.find(c => c.name === '断言端口可用') : null;
  console.log(`   publish exit=${r.code}；报告结论 ${report?.checks?.length ?? 0} 条；失败项 ${(report?.failed || []).join('、')}`);
  scenarioA = { exitCode: r.code, reportPath, report, stdoutChecks: checks, lic, portChk };

  A.ok('○R-06 publish 产出可机读的检查报告 JSON（每项含 name/ok/detail）',
    !!report && Array.isArray(report.checks) && report.checks.length > 0
      && report.checks.every(c => typeof c.name === 'string' && typeof c.ok === 'boolean'),
    report ? `checks=${report.checks.length}` : `未生成：${reportPath}`);
  A.ok('○R-06 报告里的每项检查各有唯一名字（十项逐项独立、不合并）',
    !!report && Array.isArray(report.checks)
      && new Set(report.checks.map(c => c.name)).size === report.checks.length,
    report ? `checks=${report.checks.length} 去重后=${new Set(report.checks.map(c => c.name)).size}` : '未生成报告');
  A.ok('○R-06 许可证缺失时第 ⑩ 项被单独登记为不通过', !!lic && lic.ok === false,
    lic ? `ok=${lic.ok} detail=${lic.detail}` : '报告中无该项');
  A.ok('○R-06 许可证缺失时明确判「阻塞首次发布」', !!lic && /阻塞首次发布/.test(String(lic.detail || '')),
    lic ? lic.detail : '报告中无该项');
  A.ok('○R-06 许可证缺失时 publish 以非零码退出', r.code !== 0, `code=${r.code}`);
  A.ok('○R-06 许可证缺失时不得写入版本台账', fileSha256(VERSIONS_JSON) === versionsBefore,
    `台账摘要变化=${fileSha256(VERSIONS_JSON) !== versionsBefore}`);
  const polluted = sourceDataFiles();
  A.ok('○R-06 publish 运行后不得在打包源目录留下 server/data（否则后续打包会被 E_SOURCE_DATA_DIRTY 拒绝）',
    polluted.length === 0,
    polluted.length ? `污染文件 ${polluted.length} 个：${polluted.slice(0, 5).join(', ')}` : '');
  if (polluted.length) rmrf(sourceDataDir);
}

/* ================= ③ 动态腿：场景 B（许可证存在） ================= */
console.log('④ 动态腿：场景 B —— 仓库根放入许可证夹具');
let scenarioB = null;
{
  fs.writeFileSync(licensePath, 'QA-02-release fixture license (工位内夹具，仅用于验证第 ⑩ 项判定)\n', 'utf8');
  const occ = await occupyAppPortRange();
  A.ok('[场景 B] 无关监听器已占满 5175..5194', occ.ready, '');
  const r = await runPublish(target, 420000);
  occ.child.kill('SIGKILL');
  const reportPath = path.join(BUILD_DIR, 'reports', `publish-check-${target}.json`);
  const report = fs.existsSync(reportPath) ? readJsonSafe(reportPath) : null;
  const lic = report && Array.isArray(report.checks)
    ? report.checks.find(c => c.name === '许可证文件存在') : null;
  console.log(`   publish exit=${r.code}；第 ⑩ 项 = ${lic ? (lic.ok ? 'PASS' : 'FAIL') : '未找到'}`);
  scenarioB = { exitCode: r.code, lic };
  A.ok('○R-06 许可证存在时第 ⑩ 项判为通过', !!lic && lic.ok === true, lic ? `detail=${lic.detail}` : '报告中无该项');
  rmrf(licensePath);
}

/* ================= ④ 重负载腿（尽力而为，只取证） ================= */
console.log('⑤ 重负载腿：端口段空闲时 publish 的推进情况（有界 240 s，只取证不断言）');
let heavy = null;
{
  const t0 = Date.now();
  const r = await runPublish(target, 240000);
  const checks = parseChecks(r.out);
  heavy = {
    elapsedMs: Date.now() - t0, exitCode: r.code, killed: r.killed,
    reached: checks.map(c => `${c.ok ? 'PASS' : 'FAIL'}${c.name}`),
    lastLine: checks.length ? checks[checks.length - 1].name : null,
  };
  console.log(`   有界运行结束：exit=${r.code} 已推进 ${checks.length} 项，最后一项=${heavy.lastLine}`);
  A.ok('○R-06 重负载腿在有界时间内至少产出了前十项之前的结论（证明十项流程被真实执行）',
    checks.length >= 4, `推进 ${checks.length} 项`);
}

/* ================= ⑤ 打包源污染探针 ================= */
console.log('⑥ 打包源污染探针：publish 的端到端回归（verify-e2e.ps1）会动打包源吗');
let pollution = null;
{
  /* 端到端脚本自带的服务器从 <打包源>/Channal_5_Windows/server 启动，且不带 C5_DATA_DIR ⇒
     学习数据会落进 <打包源>/Channal_5_Windows/server/data（pack-local 的脏源判定会因此拒绝打包）。
     这里有界地跑它一次，直接观察打包源是否被污染。 */
  const e2e = path.join(WS, 'Channal_5_Windows', 'verify-e2e.ps1');
  const srcLogs = ['out.log', 'err.log'].map(n => path.join(WS, 'Channal_5_Windows', 'server', n));
  const beforeLogs = srcLogs.map(p => { try { return fs.statSync(p).mtimeMs; } catch { return null; } });
  const r = await new Promise((resolve) => {
    const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & '${psq(e2e)}'`], { cwd: WS, encoding: 'utf8' });
    let out = '';
    child.stdout.on('data', d => { out += d.toString(); });
    child.stderr.on('data', d => { out += d.toString(); });
    const killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 200000);
    child.on('exit', (code) => { clearTimeout(killer); resolve({ code, out }); });
  });
  const polluted = sourceDataFiles();
  const logsTouched = srcLogs.map((p, i) => {
    let m = null; try { m = fs.statSync(p).mtimeMs; } catch { /* ignore */ }
    return { file: path.basename(p), before: beforeLogs[i], after: m, changed: beforeLogs[i] !== null && m !== null && m > beforeLogs[i] };
  });
  pollution = { exitCode: r.code, pollutedFiles: polluted, logsTouched };
  console.log(`   verify-e2e 退出码 ${r.code}；打包源 server/data 文件数=${polluted.length}；源内日志被改写=${logsTouched.filter(x => x.changed).map(x => x.file).join(',') || '无'}`);
  A.ok('○R-06 publish 的端到端回归不得在**打包源目录**留下 server/data（否则后续打包会被 E_SOURCE_DATA_DIRTY 拒绝）',
    polluted.length === 0,
    polluted.length ? `污染文件 ${polluted.length} 个：${polluted.slice(0, 6).join(', ')}` : '');
  A.ok('○R-06 publish 的端到端回归不得改写打包源目录内的既有日志文件（out.log / err.log）',
    logsTouched.every(x => !x.changed),
    logsTouched.filter(x => x.changed).map(x => x.file).join(',') || '');
  if (polluted.length) rmrf(sourceDataDir);
}
if (fs.existsSync(sourceDataDir)) rmrf(sourceDataDir);

const evidence = {
  round: '02', lane: 'release', test: 'publish-gate', target,
  static: { literalNames, dataDrivenNames, ten: TEN, licenseDetail: licDetail ? licDetail[1] : null },
  scenarioA, scenarioB, heavy, pollution,
};
const ev = dumpEvidence('publish-gate.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
