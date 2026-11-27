/* qa-release-desktop-phase-machine.mjs —— 桌面更新链路阶段机 + 降级 + 幂等（round-05 新增）
 *
 * 设计出处：tmp/qa-harness/04/new-test-ideas.md §3(5)
 *
 * 被测：tools/update/desktop-update.ps1 —— 第二套**独立**阶段机（12 阶段，多一个 detect-done）
 *       与独立的 Set-Phase；既有 qa-release-phase-machine.mjs 只从 apply-update.ps1 抽取，
 *       桌面更新链路（用户实际点击的路径）此前零断言。
 *
 * 五条腿：
 *   ① 白盒：从 desktop-update.ps1 **原样抽取** $script:Phases 与 Set-Phase（手法沿用
 *      qa-release-phase-machine.mjs:34-66），在工位临时 ps1 里驱动：
 *        · 单调前进（含 detect-done 的完整序列）→ 允许
 *        · 阶段回退 → E_PHASE_REGRESS
 *        · 未知阶段 → E_PHASE_INVALID
 *        · 'rolling-back' 例外（从 rolled-back 回退进 rolling-back 也允许）
 *   ② 调用点 ↔ 阶段数组一致性（防漂移）：apply-update.ps1 与 desktop-update.ps1 **各自**的
 *      每个 `Set-Phase -Phase 'x'` 调用点，x 必须在该脚本自己的 $script:Phases 里
 *      —— 漏加阶段在运行期才炸 E_PHASE_INVALID 的缺陷，测试期即被拦下。
 *   ③ 必备阶段：apply ⊇ {committed, rolling-back, rolled-back, rollback-failed}；
 *      desktop ⊇ 同上四态 + detect-done。
 *   ④ E_VERSION_CONFLICT 降级（黑盒，沙箱最小 fixture，绝不触碰真实安装目录）：
 *        · 目标版本低于当前且无 -Force → 拒绝且安装目录文件级零变化
 *        · 加 -Force → 允许（journal=committed，版本推进到目标）
 *   ⑤ 幂等：同一目标版本重跑 → 成功、repeat=true、不重建 .prev、无临时残留。
 *
 * 用法：node qa-release-desktop-phase-machine.mjs（needServer=false）
 */
import fs from 'node:fs';
import path from 'node:path';
import { dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { runPs, psq, zipDir, dirFingerprint, diffFingerprints } from './_relutil.mjs';
import {
  WS, TOOLS, CHECKSUMS, WORK_DIR,
  ensureDir, rmrf, readJsonSafe, lastUpdateRecord,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'desktop-phase');
const DESKTOP = path.join(TOOLS, 'desktop-update.ps1');
const APPLY = path.join(TOOLS, 'apply-update.ps1');

const CUR = '1.9.0';   // 沙箱安装目录的当前版本
const TGT = '1.8.0';   // 更新源里的目标版本（低于当前 ⇒ 触发降级判定）

console.log('⓪ 准备（一切写入都在工位 work/ 下的沙箱副本）');
rmrf(WORK);
ensureDir(WORK);

/* ================= ① 白盒：desktop-update.ps1 的阶段机 ================= */
console.log('① 白盒：抽取 desktop-update.ps1 的阶段机并驱动');
const srcText = fs.readFileSync(DESKTOP, 'utf8');

/* 抽取 $script:Phases = @( ... ) 块（阶段名不含 ')'，首个 ')' 即块尾） */
const phasesStart = srcText.indexOf('$script:Phases = @(');
const phasesEnd = phasesStart >= 0 ? srcText.indexOf(')', phasesStart) : -1;
const phasesBlock = phasesStart >= 0 && phasesEnd > phasesStart ? srcText.slice(phasesStart, phasesEnd + 1) : null;
A.ok('能在 desktop-update.ps1 中定位 $script:Phases 定义', !!phasesBlock, phasesBlock ? '' : '未找到');
if (!phasesBlock) { A.finish(); }
const desktopPhases = [...phasesBlock.matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
console.log(`   desktop 阶段数组（${desktopPhases.length} 个）：${desktopPhases.join(' → ')}`);

/* 抽取 function Set-Phase { ... } 块（以行首 "}" 结束；内部大括号均有缩进） */
const setStart = srcText.indexOf('function Set-Phase {');
let setEnd = -1;
if (setStart >= 0) {
  const m = /\n\}\r?\n/.exec(srcText.slice(setStart));
  setEnd = m ? setStart + m.index + 2 : -1;
}
A.ok('能在 desktop-update.ps1 中定位 Set-Phase 函数定义', setStart >= 0 && setEnd > setStart, '');
if (setStart < 0 || setEnd < 0) { A.finish(); }
const setBlock = srcText.slice(setStart, setEnd);

const harnessPath = path.join(WORK, 'desktop-phase-harness.ps1');
const harness = [
  '$ErrorActionPreference = \'Continue\'',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$journalPath = Join-Path $PSScriptRoot \'journal.json\'',
  '$backupDir = Join-Path $PSScriptRoot \'prev\'',
  /* desktop 的 Set-Phase 依赖的落盘助手（同名同职责的最小实现） */
  'function Write-JsonFile { param([string]$Path, $Data) $json = $Data | ConvertTo-Json -Depth 8; [System.IO.File]::WriteAllText($Path, $json, (New-Object System.Text.UTF8Encoding $false)) }',
  phasesBlock,
  setBlock,
  '$script:Journal = $null',
  'function Try-Seq { param([string[]]$Seq) $script:Journal = $null; $out = @(); foreach ($p in $Seq) { try { Set-Phase -Phase $p; $out += ("OK:" + $p) } catch { $out += ("ERR:" + $_.Exception.Message) } }; return ($out -join \' | \') }',
  '$r = @{}',
  /* 单调前进：desktop 的 12 阶段按序全走一遍（含 detect-done） */
  '$r[\'monotonic\']  = Try-Seq @(\'precheck\',\'detect-done\',\'package-verified\',\'snapshot-done\',\'backup-done\',\'overlay-done\',\'data-recheck-done\',\'selfcheck-done\',\'committed\')',
  '$r[\'regress\']    = Try-Seq @(\'precheck\',\'snapshot-done\',\'package-verified\')',
  '$r[\'invalid\']    = Try-Seq @(\'precheck\',\'no-such-phase\')',
  '$r[\'rollback\']   = Try-Seq @(\'committed\',\'rolling-back\',\'rolled-back\')',
  /* rolling-back 例外：从 rolled-back（更靠后）回退进 rolling-back —— 真回退，例外必须放行 */
  '$r[\'rbx\']        = Try-Seq @(\'precheck\',\'committed\',\'rolling-back\',\'rolled-back\',\'rolling-back\')',
  '$r[\'rbfail\']     = Try-Seq @(\'committed\',\'rolling-back\',\'rollback-failed\')',
  '$r[\'phases\']     = \'' + phasesBlock.replace(/\r?\n/g, ' ').replace(/'/g, "''") + '\'',
  '$r | ConvertTo-Json -Compress',
  '',
].join('\r\n');
/* 必须写 UTF-8 BOM：抽取出的代码含中文错误串，PS 5.1 无 BOM 时按 ANSI(GBK) 解码会炸解析 */
fs.writeFileSync(harnessPath, '﻿' + harness, 'utf8');

const hr = runPs(harnessPath, [], { cwd: WORK, timeoutMs: 120000 });
let h = null;
try { h = JSON.parse(hr.stdout.trim().split(/\r?\n/).filter(Boolean).pop() || '{}'); } catch { /* ignore */ }
A.ok('阶段机白盒驱动脚本可执行并产出结构化结果', !!h && !!h.regress,
  (hr.combined || '').slice(-300).replace(/\s+/g, ' '));

if (h) {
  console.log(`   单调前进：${h.monotonic}`);
  console.log(`   阶段回退：${h.regress}`);
  console.log(`   未知阶段：${h.invalid}`);
  console.log(`   回退例外：${h.rbx}`);
  A.ok('○DP 单调前进被允许（desktop 全 12 阶段序列）', /OK:committed/.test(h.monotonic || ''), h.monotonic);
  A.ok('○DP 阶段回退被拒（E_PHASE_REGRESS）', /E_PHASE_REGRESS/.test(h.regress || ''), h.regress);
  A.ok('○DP 未知阶段被拒（E_PHASE_INVALID）', /E_PHASE_INVALID/.test(h.invalid || ''), h.invalid);
  A.ok('○DP 回退链 committed→rolling-back→rolled-back 前向允许', /OK:rolled-back/.test(h.rollback || ''), h.rollback);
  A.ok('○DP rolling-back 例外：从 rolled-back 真回退进 rolling-back 也被放行', /OK:rolling-back$/.test((h.rbx || '').split(' | ').pop() || ''), h.rbx);
  A.ok('○DP rollback-failed 可从 rolling-back 进入', /OK:rollback-failed/.test(h.rbfail || ''), h.rbfail);
}

/* ================= ②③ 调用点一致性 + 必备阶段（两个脚本各自） ================= */
console.log('②③ 调用点 ↔ 阶段数组一致性 + 必备阶段');

/** 从脚本文本抽取 $script:Phases 数组内容 */
function extractPhases(text, label) {
  const i = text.indexOf('$script:Phases = @(');
  if (i < 0) return null;
  const j = text.indexOf(')', i);
  if (j < 0) return null;
  return [...text.slice(i, j + 1).matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
}
function callSites(text) {
  return [...text.matchAll(/Set-Phase\s+-Phase\s+'([a-z-]+)'/g)].map(m => m[1]);
}

const applyText = fs.readFileSync(APPLY, 'utf8');
const applyPhases = extractPhases(applyText, 'apply');
A.ok('apply-update.ps1 的阶段数组可解析', Array.isArray(applyPhases) && applyPhases.length > 0,
  applyPhases ? applyPhases.join(',') : '解析失败');

const deskCalls = callSites(srcText);
const applyCalls = callSites(applyText);
A.ok('两个脚本都存在 Set-Phase 调用点（调用点扫描非空，断言不恒真）',
  deskCalls.length > 0 && applyCalls.length > 0,
  `desktop=${deskCalls.length} 处，apply=${applyCalls.length} 处`);

const deskBad = deskCalls.filter(p => !desktopPhases.includes(p));
const applyBad = applyCalls.filter(p => !(applyPhases || []).includes(p));
A.ok('desktop-update.ps1 每个 Set-Phase 调用点都在自己的 $script:Phases 里（防运行期 E_PHASE_INVALID）',
  deskBad.length === 0, deskBad.length ? `越界调用：${[...new Set(deskBad)].join(',')}` : `${deskCalls.length} 处全部命中`);
A.ok('apply-update.ps1 每个 Set-Phase 调用点都在自己的 $script:Phases 里',
  applyBad.length === 0, applyBad.length ? `越界调用：${[...new Set(applyBad)].join(',')}` : `${applyCalls.length} 处全部命中`);

/* 调用点若用变量（非字面量）则静态校验失效 —— 必须钉住「全部为字面量」这一前提 */
const varFormDesk = [...srcText.matchAll(/Set-Phase\s+-Phase\s+\$/g)].length;
const varFormApply = [...applyText.matchAll(/Set-Phase\s+-Phase\s+\$/g)].length;
A.ok('两个脚本的 Set-Phase 调用点全部为字面量（静态一致性校验不漏变量形式）',
  varFormDesk === 0 && varFormApply === 0, `desktop 变量形式=${varFormDesk}，apply=${varFormApply}`);

const NEED_BOTH = ['committed', 'rolling-back', 'rolled-back', 'rollback-failed'];
const missApply = NEED_BOTH.filter(p => !(applyPhases || []).includes(p));
const missDesk = [...NEED_BOTH, 'detect-done'].filter(p => !desktopPhases.includes(p));
A.ok('apply-update 阶段数组含必备四态（committed/rolling-back/rolled-back/rollback-failed）',
  missApply.length === 0, missApply.length ? `缺失：${missApply.join(',')}` : applyPhases.join(','));
A.ok('desktop-update 阶段数组含必备四态 + detect-done',
  missDesk.length === 0, missDesk.length ? `缺失：${missDesk.join(',')}` : desktopPhases.join(','));

/* 证据面备注：detect-done 只声明未调用（-Detect 模式在任何 Set-Phase 之前 exit）——记录事实，不算缺陷 */
const detectCalled = deskCalls.includes('detect-done');
console.log(`   备注：detect-done 声明于数组、调用点 ${detectCalled ? '存在' : '不存在（-Detect 模式提前 exit 0）'}`);

/* ================= ④⑤ 黑盒：降级与幂等（沙箱最小 fixture） ================= */
console.log('④ 构建沙箱 fixture（更新源 + 安装目录，全部在 work/ 下）');
const SRC = path.join(WORK, 'src');
const INST = path.join(WORK, 'install', 'CourseApp');
const stageDir = path.join(WORK, 'app-stage');

/* 应用层包内容（v1.8.0）：最小但形态合规 —— edition.json 的版本必须与包名一致 */
ensureDir(path.join(stageDir, 'payload', 'webapp', 'server'));
ensureDir(path.join(stageDir, 'payload', 'webapp', 'web', 'dist'));
fs.writeFileSync(path.join(stageDir, 'payload', 'webapp', 'server', 'edition.json'),
  JSON.stringify({ edition: 'local', about: { version: TGT } }, null, 2), 'utf8');
fs.writeFileSync(path.join(stageDir, 'payload', 'webapp', 'server', 'index.js'),
  `// desktop fixture backend ${TGT}\n`, 'utf8');
fs.writeFileSync(path.join(stageDir, 'payload', 'webapp', 'web', 'dist', 'index.html'),
  `<!doctype html><title>fixture ${TGT}</title>`, 'utf8');
fs.writeFileSync(path.join(stageDir, 'CourseApp.exe'), `MZ-desktop-fixture-shell-${TGT}`, 'utf8');

ensureDir(SRC);
const appZip = path.join(SRC, `CourseApp-app-v${TGT}.zip`);
const appCk = path.join(SRC, `CourseApp-app-v${TGT}.checksums.sha256`);
const zz = zipDir(stageDir, appZip);
const mg = runPs(CHECKSUMS, ['-Action', 'Generate', '-Target', appZip, '-Manifest', appCk], { cwd: WS, timeoutMs: 300000 });
fs.writeFileSync(path.join(SRC, `v${TGT}-notes.md`),
  `# v${TGT} 更新说明（QA fixture）\n\n## 新增\n- 沙箱降级用例\n\n## 修复\n- 无\n\n## 判卷准备状态\n- 不适用（QA fixture）\n\n## 更新步骤\n- 桌面更新链路自动执行\n`, 'utf8');

/* 安装目录（当前 v1.9.0）：应用层 + 保护层（user-data / logs）*/
ensureDir(path.join(INST, 'payload', 'webapp', 'server'));
ensureDir(path.join(INST, 'payload', 'webapp', 'web', 'dist'));
ensureDir(path.join(INST, 'payload', 'user-data', 'learners'));
ensureDir(path.join(INST, 'payload', 'logs'));
fs.writeFileSync(path.join(INST, 'payload', 'webapp', 'server', 'edition.json'),
  JSON.stringify({ edition: 'local', about: { version: CUR } }, null, 2), 'utf8');
fs.writeFileSync(path.join(INST, 'payload', 'webapp', 'server', 'index.js'), `// desktop fixture backend ${CUR}\n`, 'utf8');
fs.writeFileSync(path.join(INST, 'payload', 'webapp', 'web', 'dist', 'index.html'), `<!doctype html><title>fixture ${CUR}</title>`, 'utf8');
fs.writeFileSync(path.join(INST, 'CourseApp.exe'), `MZ-desktop-fixture-shell-${CUR}`, 'utf8');
fs.writeFileSync(path.join(INST, 'uninstall.exe'), 'fixture-uninstaller', 'utf8');
fs.writeFileSync(path.join(INST, 'payload', 'user-data', 'learners', 'desktop-learner.json'),
  JSON.stringify({ progress: { 'ch01-u01': true }, notes: { 'ch01-u01': '合成笔记-勿删' } }, null, 2), 'utf8');
fs.writeFileSync(path.join(INST, 'payload', 'user-data', 'local-learner.json'), JSON.stringify({ id: 'desktop-synthetic' }), 'utf8');
fs.writeFileSync(path.join(INST, 'payload', 'logs', 'app.log'), `fixture-log-${CUR}\n`, 'utf8');

A.ok('沙箱 fixture 构建成功（应用层包 + 清单 + 说明 + 安装目录）',
  zz.code === 0 && mg.code === 0 && fs.existsSync(appZip) && fs.existsSync(appCk),
  `zip=${zz.code} manifest=${mg.code} ${((mg.combined || '').match(/条目数 \d+/) || [''])[0]}`);

const userDataDir = path.join(INST, 'payload', 'user-data');
const editionPath = path.join(INST, 'payload', 'webapp', 'server', 'edition.json');
const runDesktop = (extra) => runPs(DESKTOP,
  ['-Source', SRC, '-InstallDir', INST, '-TargetVersion', TGT, '-SkipSelfCheck', ...extra],
  { cwd: WS, timeoutMs: 900000 });

/* ---- ④a -Detect：只读模式，判定文案正确且零变化 ---- */
console.log('④a -Detect 模式（只读）');
const fp0 = dirFingerprint(INST);
const det = runDesktop(['-Detect']);
A.ok('○DP -Detect 对「目标低于当前」给出明确判定（默认拒绝，需 -Force）',
  det.code === 0 && /低于当前/.test(det.combined) && /-Force/.test(det.combined),
  det.combined.split(/\r?\n/).filter(l => l.includes('判定') || l.includes('当前版本') || l.includes('发现版本')).join(' | '));
A.ok('○DP -Detect 模式零改动（检测不给结论前不动任何文件）',
  diffFingerprints(fp0, dirFingerprint(INST)).length === 0,
  diffFingerprints(fp0, dirFingerprint(INST)).slice(0, 4).join('; '));

/* ---- ④b 无 -Force 的降级：必须拒绝 + 安装目录文件级零变化 ---- */
console.log('④b 无 -Force 降级（目标 1.8.0 < 当前 1.9.0）');
const fp1 = dirFingerprint(INST);
const noforce = runDesktop([]);
const d1 = diffFingerprints(fp1, dirFingerprint(INST));
console.log(`   exit=${noforce.code}；安装目录文件差异=${d1.length}`);
A.ok('○DP 目标版本低于当前且无 -Force 时被拒（E_VERSION_CONFLICT）',
  noforce.code !== 0 && /E_VERSION_CONFLICT/.test(noforce.combined),
  `exit=${noforce.code} ${(noforce.combined.match(/E_VERSION_CONFLICT[^\r\n]*/) || [''])[0]}`);
A.ok('○DP 拒绝降级时安装目录文件级零变化',
  d1.length === 0, d1.length ? d1.slice(0, 6).join('; ') : `${fp1.files.length} 个文件全等`);

/* ---- ④c -Force 降级：允许并走完阶段机 ---- */
console.log('④c -Force 降级');
const udBefore = dirFingerprint(userDataDir);
const force = runDesktop(['-Force']);
const jB = readJsonSafe(path.join(INST, '.update-state', 'journal.json'));
const recB = lastUpdateRecord(INST);
const verB = readJsonSafe(editionPath)?.about?.version;
console.log(`   exit=${force.code} journal=${jB?.phase} VERSION=${verB} result=${recB?.result}`);
A.ok('○DP -Force 允许降级（退出码 0）', force.code === 0,
  `exit=${force.code} ${force.combined.slice(-200).replace(/\s+/g, ' ')}`);
A.ok('○DP 降级完成后 journal 阶段为 committed', jB?.phase === 'committed', `phase=${jB?.phase}`);
A.ok('○DP 降级后应用版本推进到目标版本（edition.json）', verB === TGT, `about.version=${verB}`);
A.ok('○DP 降级后 update-log 记录 result=success', recB?.result === 'success',
  `result=${recB?.result} from=${recB?.fromVersion} to=${recB?.toVersion}`);
A.ok('○DP 降级过程学习记录（payload/user-data）逐文件零变化',
  diffFingerprints(udBefore, dirFingerprint(userDataDir)).length === 0,
  diffFingerprints(udBefore, dirFingerprint(userDataDir)).slice(0, 4).join('; '));

/* ---- ⑤ 幂等：同一目标版本重跑 ---- */
console.log('⑤ 同版本重跑（幂等）');
const prevMarkerPath = path.join(INST + '.prev', '.backup-complete');
const markerBefore = readJsonSafe(prevMarkerPath);
const updateLogPath = path.join(INST, '.update-state', 'update-log.jsonl');
const countRecords = () => fs.existsSync(updateLogPath)
  ? fs.readFileSync(updateLogPath, 'utf8').split(/\r?\n/).filter(Boolean).length : 0;
const recCountBefore = countRecords();
const again = runDesktop([]);
const jC = readJsonSafe(path.join(INST, '.update-state', 'journal.json'));
const recC = lastUpdateRecord(INST);
const verC = readJsonSafe(editionPath)?.about?.version;
const recCountAfter = countRecords();
const markerAfter = readJsonSafe(prevMarkerPath);
/* 临时残留：安装目录内 .c5dtmp（desktop 的原子写后缀） */
const tmpLeft = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const full = path.join(d, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name.endsWith('.c5dtmp') || e.name.endsWith('.tmp')) tmpLeft.push(path.relative(INST, full));
  }
})(INST);
console.log(`   exit=${again.code} journal=${jC?.phase} VERSION=${verC} result=${recC?.result} repeat=${recC?.repeat}`);
A.ok('○DP 同一目标版本重跑成功（退出码 0）', again.code === 0,
  `exit=${again.code} ${again.combined.slice(-200).replace(/\s+/g, ' ')}`);
A.ok('○DP 重跑标记为幂等（repeat=true，不触发版本冲突）', recC?.repeat === true,
  `repeat=${recC?.repeat} result=${recC?.result}`);
A.ok('○DP 重跑后 update-log 恰新增一条记录（无重复副本）',
  recCountAfter === recCountBefore + 1, `before=${recCountBefore} after=${recCountAfter}`);
A.ok('○DP 重跑不重建 .prev（保留真正的上一版本 v' + CUR + '）',
  !!markerAfter && markerAfter?.fromVersion === CUR && markerBefore?.at === markerAfter?.at,
  markerAfter ? `marker.fromVersion=${markerAfter.fromVersion}` : '.backup-complete 缺失');
A.ok('○DP 重跑后无原子写临时文件残留（.c5dtmp/.tmp）', tmpLeft.length === 0, tmpLeft.join(','));
A.ok('○DP 重跑后学习记录仍零变化', diffFingerprints(udBefore, dirFingerprint(userDataDir)).length === 0, '');
A.ok('○DP 重跑后 journal 仍为 committed 且版本稳定',
  jC?.phase === 'committed' && verC === TGT, `phase=${jC?.phase} VERSION=${verC}`);

const evidence = {
  round: '05', lane: 'release', test: 'desktop-phase-machine',
  whitebox: h,
  phases: { desktop: desktopPhases, apply: applyPhases },
  callSites: { desktop: deskCalls, apply: applyCalls, detectDoneCalled: detectCalled },
  blackbox: {
    versions: { current: CUR, target: TGT },
    detect: { exit: det.code, saidLower: /低于当前/.test(det.combined) },
    noForce: { exit: noforce.code, conflict: /E_VERSION_CONFLICT/.test(noforce.combined), installDiff: d1 },
    force: { exit: force.code, journal: jB?.phase, version: verB, result: recB?.result },
    idempotent: { exit: again.code, repeat: recC?.repeat, result: recC?.result, journal: jC?.phase, tmpLeft },
  },
};
const ev = dumpEvidence('desktop-phase-machine.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
