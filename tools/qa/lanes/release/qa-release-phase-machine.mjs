/* qa-release-phase-machine.mjs —— 更新阶段机非法跃迁（○R-09）
 *
 * ○R-09  `journal.phase` 的 E_PHASE_REGRESS 分支：阶段回退被拒；中断后重入可完成
 *
 * 两条腿：
 *   ① 白盒：从 tools/update/apply-update.ps1 **原样抽取** `$script:Phases` 与 `Set-Phase` 函数，
 *      在工位内的临时 ps1 里驱动它们，验证阶段单调性：
 *        · 阶段回退 → 必须抛 E_PHASE_REGRESS
 *        · 'rolling-back' 例外（回退本身允许从任意阶段进入）
 *        · 未知阶段 → E_PHASE_INVALID
 *        · 单调前进 → 允许
 *      （抽取的是仓库里正在发布的代码原文，不是重写的等价实现）
 *   ② 黑盒：真的跑一次 apply-update，中途强杀，再重跑同一包 → 必须能完成（journal=committed）
 *
 * 用法：node qa-release-phase-machine.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { runPs, runPsInline, psq } from './_relutil.mjs';
import {
  WS, APPLY, BUILD_DIR, WORK_DIR,
  bumpVersion, nextUnreleasedVersion, packRelease, cloneInstall, ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'phase-machine');

console.log('⓪ 准备');
rmrf(WORK); ensureDir(WORK);

/* ================= ① 白盒：阶段单调性 ================= */
console.log('① 白盒：抽取 apply-update.ps1 的阶段机并驱动');
const srcText = fs.readFileSync(APPLY, 'utf8');

/* 抽取 $script:Phases = @( ... ) 块 */
const phasesStart = srcText.indexOf('$script:Phases = @(');
if (phasesStart < 0) { A.ok('能在 apply-update.ps1 中定位 $script:Phases 定义', false, '未找到'); A.finish(); }
const phasesEnd = srcText.indexOf(')', phasesStart);
const phasesBlock = srcText.slice(phasesStart, phasesEnd + 1);

/* 抽取 function Set-Phase { ... } 块（以行首 "}" 结束） */
const setStart = srcText.indexOf('function Set-Phase {');
let setEnd = -1;
if (setStart >= 0) {
  const tail = srcText.slice(setStart);
  const m = /\n\}\r?\n/.exec(tail);
  setEnd = m ? setStart + m.index + 2 : -1;
}
A.ok('能在 apply-update.ps1 中定位 Set-Phase 函数定义', setStart >= 0 && setEnd > setStart, '');
if (setStart < 0 || setEnd < 0) { A.finish(); }
const setBlock = srcText.slice(setStart, setEnd);

const harnessPath = path.join(WORK, 'phase-harness.ps1');
const harness = [
  '$ErrorActionPreference = \'Continue\'',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$journalPath = Join-Path $PSScriptRoot \'journal.json\'',
  '$backupDir = Join-Path $PSScriptRoot \'prev\'',
  /* Set-Phase 依赖的落盘助手（与 apply-update.ps1 同名同职责的最小实现） */
  'function Write-JsonFile { param([string]$Path, $Data) $json = $Data | ConvertTo-Json -Depth 8; [System.IO.File]::WriteAllText($Path, $json, (New-Object System.Text.UTF8Encoding $false)) }',
  phasesBlock,
  setBlock,
  '$script:Journal = $null',
  'function Try-Seq { param([string[]]$Seq) $script:Journal = $null; $out = @(); foreach ($p in $Seq) { try { Set-Phase -Phase $p; $out += ("OK:" + $p) } catch { $out += ("ERR:" + $_.Exception.Message) } }; return ($out -join \' | \') }',
  '$r = @{}',
  '$r[\'monotonic\']  = Try-Seq @(\'precheck\',\'package-verified\',\'snapshot-done\',\'backup-done\',\'overlay-done\',\'data-recheck-done\',\'selfcheck-done\',\'committed\')',
  '$r[\'regress\']    = Try-Seq @(\'precheck\',\'snapshot-done\',\'package-verified\')',
  '$r[\'rollback\']   = Try-Seq @(\'committed\',\'rolling-back\',\'rolled-back\')',
  '$r[\'invalid\']    = Try-Seq @(\'precheck\',\'no-such-phase\')',
  '$r[\'phases\']     = \'' + phasesBlock.replace(/\r?\n/g, ' ').replace(/'/g, "''") + '\'',
  '$r | ConvertTo-Json -Compress',
  '',
].join('\r\n');
/* 必须写 UTF-8 BOM：抽取出的代码含中文错误串，PS 5.1 在无 BOM 时按 ANSI(GBK) 解码，
   多字节序列被打散会让解析器报「缺少右 }」（同 QA-01-release-007 的机理）。 */
fs.writeFileSync(harnessPath, '﻿' + harness, 'utf8');

const hr = runPs(harnessPath, [], { cwd: WORK, timeoutMs: 120000 });
let h = null;
try { h = JSON.parse(hr.stdout.trim().split(/\r?\n/).filter(Boolean).pop() || '{}'); } catch { /* ignore */ }
A.ok('阶段机白盒驱动脚本可执行并产出结构化结果', !!h && !!h.regress,
  (hr.combined || '').slice(-300).replace(/\s+/g, ' '));

if (h) {
  console.log(`   单调前进：${h.monotonic}`);
  console.log(`   阶段回退：${h.regress}`);
  console.log(`   回退例外：${h.rollback}`);
  console.log(`   未知阶段：${h.invalid}`);
  A.ok('○R-09 阶段单调前进被允许', /OK:committed/.test(h.monotonic || ''), h.monotonic);
  A.ok('○R-09 阶段回退被拒（E_PHASE_REGRESS）', /E_PHASE_REGRESS/.test(h.regress || ''), h.regress);
  A.ok('○R-09 回退阶段（rolling-back）不被阶段单调性拦截', /OK:rolling-back/.test(h.rollback || ''), h.rollback);
  A.ok('○R-09 未知阶段被拒（E_PHASE_INVALID）', /E_PHASE_INVALID/.test(h.invalid || ''), h.invalid);
  A.ok('○R-09 阶段序列包含回退所需的三态（rolling-back / rolled-back / rollback-failed）',
    /rolling-back/.test(h.phases || '') && /rolled-back/.test(h.phases || '') && /rollback-failed/.test(h.phases || ''),
    (h.phases || '').slice(0, 200));
}

/* ================= ② 黑盒：中断后重入可完成 ================= */
console.log('② 黑盒：更新中途强杀 → 重入');
const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let pkgZip = null, pkgManifest = null;
try {
  ensureDir(path.join(WORK, 'empty-source-data'));
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-220).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
  pkgManifest = path.join(BUILD_DIR, 'checksums.sha256');
} finally { bump.restore(); }
if (!fs.existsSync(pkgZip)) { console.error('发布包缺失'); A.finish(); }

const inst = cloneInstall('phase-interrupt', { baseDir: WORK });
/* -ExecutionPolicy Bypass：本机执行策略为 Restricted（round-05 实测），不带则 & 'x.ps1' 抛 UnauthorizedAccess */
const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
  `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & '${psq(APPLY)}' -Package '${psq(pkgZip)}' -Checksums '${psq(pkgManifest)}' -InstallDir '${psq(inst.dir)}' -SkipSelfCheck`];
const child = spawn('powershell', args, { cwd: WS, encoding: 'utf8' });
let out = '';
child.stdout.on('data', d => { out += d.toString(); });
let killed = false;
const killer = setTimeout(() => {
  if (child.exitCode === null) { try { child.kill('SIGKILL'); killed = true; } catch { /* ignore */ } }
}, 6000);
await new Promise(res => child.on('exit', res));
clearTimeout(killer);
console.log(`   第一次运行：${killed ? '已强杀' : '自行结束'}（exit=${child.exitCode}）`);
A.ok('○R-09 第一次更新确实在过程中被强制终止', killed, `exit=${child.exitCode}`);

const jAfterKill = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
console.log(`   中断后 journal.phase=${jAfterKill?.phase}`);
A.ok('○R-09 中断后留下阶段记录（journal.json 存在）', !!jAfterKill, `phase=${jAfterKill?.phase}`);

/* 重入 */
const r2 = runPs(APPLY, ['-Package', pkgZip, '-Checksums', pkgManifest, '-InstallDir', inst.dir, '-SkipSelfCheck'],
  { cwd: WS, timeoutMs: 900000 });
const j2 = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
const ver2 = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();
const tmpLeft = fs.readdirSync(inst.dir).filter(n => n.endsWith('.c5tmp'));
console.log(`   重入：exit=${r2.code} journal=${j2?.phase} VERSION=${ver2}`);
A.ok('○R-09 中断后重入可完成更新（退出码 0）', r2.code === 0,
  `code=${r2.code} ${r2.combined.slice(-240).replace(/\s+/g, ' ')}`);
A.ok('○R-09 重入后 journal 阶段为 committed', j2?.phase === 'committed', `phase=${j2?.phase}`);
A.ok('○R-09 重入后版本号为目标版本', ver2 === target, `VERSION=${ver2}`);
A.ok('○R-09 重入后无半更新临时文件残留', tmpLeft.length === 0, tmpLeft.join(','));

const evidence = {
  round: '02', lane: 'release', test: 'phase-machine', target,
  whitebox: h, blackbox: { killed, firstExit: child.exitCode, phaseAfterKill: jAfterKill?.phase, reentryExit: r2.code, phaseAfterReentry: j2?.phase, version: ver2 },
};
const ev = dumpEvidence('phase-machine.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
