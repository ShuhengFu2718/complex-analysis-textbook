/* qa-release-data-preservation.mjs —— 覆盖安装保数据 + 自检失败自动回退
 *
 * 覆盖三组判据（ideas.md「发行」段）：
 *   (A) 覆盖安装保数据：apply-update 全过程 server\data 不得被写、删、改名（逐文件比对大小/摘要/时间戳）
 *   (B) 自检失败自动回退：自检不通过时必须自动恢复到更新前版本，并保留学习记录
 *   (C) 校验失败零副作用：包校验不通过时安装目录零变化
 *
 * 构造方式：
 *   · 安装目录 = 工位内 Channel5-Local 的副本（工位副本在隔离区内，可写）
 *   · 目标包   = 在工位内把根 VERSION 临时抬到 1.6.1 打包得到（打包只读真实仓库）
 *   · 故障包   = 目标包解开后向 server\index.js 注入一条 throw，使服务端无法启动 →
 *                自检必然失败 → 触发回退；随后重算清单，保证包校验仍然通过（否则测的是校验而非回退）
 *
 * 用法：node qa-release-data-preservation.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import {
  runPs, runPsInline, dirFingerprint, diffFingerprints, fileSha256,
  listZipEntries, extractZip, zipDir, copyTree, psq,
} from './_relutil.mjs';

const A = makeAsserter();

const WORK = path.join(LANE_ROOT, 'work', 'data-preservation');
const PACK = path.join(LANE_ROOT, 'tools', 'update', 'pack-release.ps1');
const CHECKSUMS = path.join(LANE_ROOT, 'tools', 'update', 'checksums.ps1');
const APPLY = path.join(LANE_ROOT, 'tools', 'update', 'apply-update.ps1');
const VERSION_FILE = path.join(LANE_ROOT, 'VERSION');
const NOTES_DIR = path.join(LANE_ROOT, 'release', 'notes');
const LOCAL_INSTALL = path.join(LANE_ROOT, 'Channel5-Local');

const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* ignore */ } };
const readJsonSafe = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); } catch { return null; } };

console.log('⓪ 准备');
rmrf(WORK);
fs.mkdirSync(WORK, { recursive: true });

const baseVersion = fs.readFileSync(VERSION_FILE, 'utf8').trim();
const targetVersion = (() => {
  const p = baseVersion.split('.').map(Number);
  return `${p[0]}.${p[1]}.${p[2] + 1}`;
})();
console.log(`   起始版本 ${baseVersion} → 目标版本 ${targetVersion}`);

/* ---------- 构造目标包（临时抬版本号，仅改工位内文件） ---------- */
console.log('① 打包目标版本');
const notePath = path.join(NOTES_DIR, `v${targetVersion}.md`);
let noteCreated = false;
try {
  const baseNote = path.join(NOTES_DIR, `v${baseVersion}.md`);
  const text = fs.readFileSync(baseNote, 'utf8').replace(new RegExp(baseVersion, 'g'), targetVersion);
  fs.writeFileSync(notePath, text, 'utf8');
  noteCreated = true;
  fs.writeFileSync(VERSION_FILE, targetVersion + '\n', 'utf8');

  const pkgOut = path.join(WORK, 'pkg');
  const emptySourceData = path.join(WORK, 'empty-source-data');
  fs.mkdirSync(emptySourceData, { recursive: true });
  const rp = runPs(PACK, ['-OutDir', pkgOut, '-SourceDataDir', emptySourceData], { cwd: LANE_ROOT, timeoutMs: 1800000 });
  A.ok('目标版本打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-200).replace(/\s+/g, ' ')}`);
} finally {
  // 恢复工位事实源（VERSION 与新增说明文件）
  try { fs.writeFileSync(VERSION_FILE, baseVersion + '\n', 'utf8'); } catch { /* ignore */ }
  if (noteCreated) { try { fs.rmSync(notePath, { force: true }); } catch { /* ignore */ } }
}

const pkgDir = path.join(WORK, 'pkg');
const pkgZip = path.join(pkgDir, `Channel5-Local-v${targetVersion}.zip`);
const pkgManifest = path.join(pkgDir, 'checksums.sha256');
A.ok('目标包存在', fs.existsSync(pkgZip), pkgZip);
A.ok('目标包清单存在', fs.existsSync(pkgManifest), pkgManifest);

if (!fs.existsSync(pkgZip)) { console.error('目标包缺失，后续用例无法执行'); A.finish(); }

/* ---------- 构造安装目录 + 合成学习记录 ---------- */
console.log('② 构造安装目录与学习记录');
function makeInstall(tag) {
  const dir = path.join(WORK, tag);
  rmrf(dir);
  copyTree(LOCAL_INSTALL, dir);
  // 用合成数据替换数据区（保持数量小，指纹可读）；目录本身保留原样以便观察"未被改名"
  const dataDir = path.join(dir, 'server', 'data');
  rmrf(dataDir);
  fs.mkdirSync(path.join(dataDir, 'learners'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'judge'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'learners', 'synthetic-learner.json'),
    JSON.stringify({ progress: { 'ch03-goursat-rect-04': true }, notes: { 'ch03-goursat-rect-04': '合成笔记-勿删' } }, null, 2), 'utf8');
  fs.writeFileSync(path.join(dataDir, 'discussions.json'),
    JSON.stringify({ ch03: [{ id: 'synthetic', text: '合成讨论-勿删' }] }, null, 2), 'utf8');
  fs.writeFileSync(path.join(dataDir, 'local-learner.json'), JSON.stringify({ id: 'synthetic' }), 'utf8');
  fs.writeFileSync(path.join(dataDir, 'judge', 'synthetic.lean'), '-- synthetic\n', 'utf8');
  return { dir, dataDir };
}

const instA = makeInstall('install-a');
const instA2 = makeInstall('install-a2');
const instB = makeInstall('install-b');
A.ok('安装目录 A 版本号为起始版本', fs.readFileSync(path.join(instA.dir, 'VERSION'), 'utf8').trim() === baseVersion);
A.ok('安装目录 B 版本号为起始版本', fs.readFileSync(path.join(instB.dir, 'VERSION'), 'utf8').trim() === baseVersion);

/* ---------- (A) 覆盖安装保数据（跳过自检：把"数据保护"与"自检结论"两个变量解耦） ---------- */
console.log('③ (A) 覆盖安装（-SkipSelfCheck）：数据区必须零变化');
const beforeA = dirFingerprint(instA.dataDir);
const applyEnv = { C5_TIMEOUT_MS: '25000' };
const rA = runPs(APPLY, ['-Package', pkgZip, '-Checksums', pkgManifest, '-InstallDir', instA.dir, '-SkipSelfCheck'],
  { cwd: LANE_ROOT, env: applyEnv, timeoutMs: 1800000 });
console.log(`   apply-update 退出码 ${rA.code}`);
const afterA = dirFingerprint(instA.dataDir);
const diffA = diffFingerprints(beforeA, afterA);
A.ok('(A) 覆盖安装成功（退出码 0）', rA.code === 0,
  `code=${rA.code} ${rA.combined.slice(-260).replace(/\s+/g, ' ')}`);
A.ok('(A) 数据目录仍存在（未被删除或改名）', afterA.exists);
A.ok('(A) 数据区逐文件零变化（路径/大小/摘要/时间戳全等）', diffA.length === 0,
  diffA.length ? diffA.slice(0, 8).join('; ') : `${beforeA.files.length} 个文件全等`);
A.ok('(A) 数据目录本身未被改名（父目录条目数不变）',
  fs.existsSync(instA.dataDir) && path.basename(instA.dataDir) === 'data');
const verA = fs.readFileSync(path.join(instA.dir, 'VERSION'), 'utf8').trim();
A.ok('(A) 版本号已更新到目标版本', verA === targetVersion, `VERSION=${verA}`);
const journalA = readJsonSafe(path.join(instA.dir, '.update-state', 'journal.json'));
A.ok('(A) journal 阶段为 committed', journalA?.phase === 'committed', `phase=${journalA?.phase}`);
const logA = fs.existsSync(path.join(instA.dir, '.update-state', 'update-log.jsonl'))
  ? fs.readFileSync(path.join(instA.dir, '.update-state', 'update-log.jsonl'), 'utf8').trim().split(/\r?\n/).pop()
  : '';
A.ok('(A) update-log 记录 result=success', /"result"\s*:\s*"success"/.test(logA), logA.slice(0, 200));

/* ---------- (A2) 覆盖安装（带自检）：当前内容下自检能否通过 ---------- */
console.log('④ (A2) 覆盖安装（带自检）：自检应在当前内容下通过并提交');
const beforeA2 = dirFingerprint(instA2.dataDir);
/* 口径修正（round-06，C 档）：A2 自检的服务端就绪预算对齐套件其余自检调用方
   （port-matrix / r01-selfcheck-diag / update-selfcheck-ok 均 120s）。原 25s 是
   联网克隆时代留下的口径——克隆被修复移除后，真正的冷启延迟（全新安装目录首次
   node 启动：Defender 实时扫描 + 文件系统缓存冷）暴露出来，25s 内首个实例可能
   尚未完成 app.listen（实测：同端口第二个实例热启后立即就绪）⇒ E_SERVER_NOT_READY 假红。 */
const rA2 = runPs(APPLY, ['-Package', pkgZip, '-Checksums', pkgManifest, '-InstallDir', instA2.dir],
  { cwd: LANE_ROOT, env: { C5_TIMEOUT_MS: '120000' }, timeoutMs: 1800000 });
console.log(`   apply-update（带自检）退出码 ${rA2.code}`);
const afterA2 = dirFingerprint(instA2.dataDir);
const diffA2 = diffFingerprints(beforeA2, afterA2);
A.ok('(A2) 带自检的覆盖安装应能提交（不被陈旧断言阻断）', rA2.code === 0,
  `code=${rA2.code} ${(/回退|rolled-back/.test(rA2.combined) ? '自检失败被回退' : rA2.combined.slice(-200).replace(/\s+/g, ' '))}`);
A.ok('(A2) 回退/失败路径下学习记录仍零变化', diffA2.length === 0,
  diffA2.length ? diffA2.slice(0, 8).join('; ') : `${beforeA2.files.length} 个文件全等`);
const selfCheckFailReason = (() => {
  const logsDir = path.join(instA2.dir, '.update-state', 'logs');
  if (!fs.existsSync(logsDir)) return '';
  const dirs = fs.readdirSync(logsDir).map(d => path.join(logsDir, d))
    .filter(p => fs.statSync(p).isDirectory()).sort();
  if (!dirs.length) return '';
  const f = path.join(dirs[dirs.length - 1], '4-regression.log');
  if (!fs.existsSync(f)) return '';
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.split(/\r?\n/).filter(l => l.startsWith('FAIL'));
  return m.length ? m.join(' | ') : '';
})();
console.log(`   自检 4-regression 失败断言：${selfCheckFailReason || '(无)'}`);
A.ok('(A2) 自检的本地版回归断言未因硬编码章节数而失败', !/course intact after purge/.test(selfCheckFailReason),
  selfCheckFailReason || '');

/* ---------- (B) 自检失败 → 自动回退 ---------- */
console.log('⑤ (B) 自检失败 → 自动回退');
const tamperDir = path.join(WORK, 'tamper');
const tamperStage = path.join(tamperDir, 'stage');
rmrf(tamperDir);
fs.mkdirSync(tamperDir, { recursive: true });
const ex = extractZip(pkgZip, tamperStage);
A.ok('目标包可解开', ex.code === 0, ex.combined.slice(-200).replace(/\s+/g, ' '));
const idxPath = path.join(tamperStage, 'server', 'index.js');
const originalIdx = fs.readFileSync(idxPath, 'utf8');
fs.writeFileSync(idxPath,
  "/* QA-01-release 注入故障：故意让服务端无法启动，用于验证自检失败自动回退 */\n" +
  "throw new Error('QA injected fault: server must not start');\n" + originalIdx, 'utf8');
A.ok('故障包已注入服务端启动故障', fs.readFileSync(idxPath, 'utf8') !== originalIdx);
const badZip = path.join(tamperDir, 'bad-package.zip');
const zz = zipDir(tamperStage, badZip);
A.ok('故障包已重新打包', zz.code === 0 && fs.existsSync(badZip), zz.combined.slice(-200).replace(/\s+/g, ' '));
const badManifest = path.join(tamperDir, 'bad-checksums.sha256');
const bg = runPs(CHECKSUMS, ['-Action', 'Generate', '-Target', badZip, '-Manifest', badManifest], { timeoutMs: 900000 });
A.ok('故障包清单重算成功（包校验仍可通过，确保测的是自检失败而非校验失败）', bg.code === 0,
  `code=${bg.code} ${bg.combined.slice(-200).replace(/\s+/g, ' ')}`);

const beforeB = dirFingerprint(instB.dataDir);
const idxBeforeB = fileSha256(path.join(instB.dir, 'server', 'index.js'));
const rB = runPs(APPLY, ['-Package', badZip, '-Checksums', badManifest, '-InstallDir', instB.dir],
  { cwd: LANE_ROOT, env: applyEnv, timeoutMs: 1800000 });
console.log(`   apply-update（故障包）退出码 ${rB.code}`);
A.ok('(B) 自检不通过时 apply-update 以非零码退出', rB.code !== 0, `code=${rB.code}`);
A.ok('(B) 输出含回退过程标记', /回退|rolled-back|rollback/i.test(rB.combined),
  (rB.combined.match(/E_[A-Z_]+/g) || []).join(','));
const journalB = readJsonSafe(path.join(instB.dir, '.update-state', 'journal.json'));
A.ok('(B) journal 阶段为 rolled-back', journalB?.phase === 'rolled-back', `phase=${journalB?.phase}`);
const verB = fs.readFileSync(path.join(instB.dir, 'VERSION'), 'utf8').trim();
A.ok('(B) 版本已恢复到更新前版本', verB === baseVersion, `VERSION=${verB}`);
const afterB = dirFingerprint(instB.dataDir);
const diffB = diffFingerprints(beforeB, afterB);
A.ok('(B) 学习记录在回退后逐文件零变化', diffB.length === 0,
  diffB.length ? diffB.slice(0, 8).join('; ') : `${beforeB.files.length} 个文件全等`);
A.ok('(B) 数据目录未被删除或改名', afterB.exists && path.basename(instB.dataDir) === 'data');
A.ok('(B) 被破坏的服务端已还原为更新前内容',
  fileSha256(path.join(instB.dir, 'server', 'index.js')) === idxBeforeB);
const logB = fs.existsSync(path.join(instB.dir, '.update-state', 'update-log.jsonl'))
  ? fs.readFileSync(path.join(instB.dir, '.update-state', 'update-log.jsonl'), 'utf8').trim().split(/\r?\n/).pop()
  : '';
A.ok('(B) update-log 记录 result=rolled-back', /"result"\s*:\s*"rolled-back"/.test(logB), logB.slice(0, 240));

/* ---------- (C) 校验失败零副作用 ---------- */
console.log('⑥ (C) 包校验失败 → 安装目录零变化');
const corruptZip = path.join(WORK, 'corrupt-package.zip');
fs.copyFileSync(pkgZip, corruptZip);
const fh = fs.openSync(corruptZip, 'r+');
try { fs.writeSync(fh, Buffer.from([0xff]), 0, 1, fs.statSync(corruptZip).size - 1); } finally { fs.closeSync(fh); }
const instC = makeInstall('install-c');
const beforeC = dirFingerprint(instC.dir);
const rC = runPs(APPLY, ['-Package', corruptZip, '-Checksums', pkgManifest, '-InstallDir', instC.dir],
  { cwd: LANE_ROOT, env: applyEnv, timeoutMs: 900000 });
A.ok('(C) 校验失败时以非零码退出', rC.code !== 0, `code=${rC.code}`);
A.ok('(C) 输出含 E_PACKAGE_HASH_MISMATCH', /E_PACKAGE_HASH_MISMATCH/.test(rC.combined),
  (rC.combined.match(/E_[A-Z_]+/g) || []).join(','));
const afterC = dirFingerprint(instC.dir);
const diffC = diffFingerprints(beforeC, afterC);
A.ok('(C) 安装目录零变化（文件集合/大小/摘要/时间戳全等）', diffC.length === 0,
  diffC.length ? diffC.slice(0, 8).join('; ') : `${beforeC.files.length} 个文件全等`);
A.ok('(C) 未生成上一版本副本（未进入覆盖阶段）',
  !fs.existsSync(instC.dir + '.prev'));

const evidence = {
  round: '01', lane: 'release', test: 'data-preservation',
  baseVersion, targetVersion,
  A: { exitCode: rA.code, dataFiles: beforeA.files.length, dataDiff: diffA, version: verA, journal: journalA?.phase, mode: '-SkipSelfCheck' },
  A2: { exitCode: rA2.code, dataFiles: beforeA2.files.length, dataDiff: diffA2, selfCheckFailReason },
  B: { exitCode: rB.code, dataFiles: beforeB.files.length, dataDiff: diffB, version: verB, journal: journalB?.phase },
  C: { exitCode: rC.code, installDiff: diffC },
};
const evPath = dumpEvidence('data-preservation.json', evidence);
console.log(`   证据：${evPath}`);
A.finish();
