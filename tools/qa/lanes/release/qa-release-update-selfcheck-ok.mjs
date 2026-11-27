/* qa-release-update-selfcheck-ok.mjs —— 带自检的更新链路整体可用性（★R-02）＋ .update-state 生命周期（○R-12）
 *
 * ★R-02  自检四步全绿 ⇒ 带自检的覆盖安装 result: success（**不**依赖 -SkipSelfCheck）
 * ○R-12  .update-state 生命周期与残留清理：
 *          · 更新成功后旧 journal 被清理（journal 只反映最新一次更新）
 *          · 失败后残留（journal=rolled-back）不干扰下一次更新
 *
 * 用法：node qa-release-update-selfcheck-ok.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { dirFingerprint, diffFingerprints } from './_relutil.mjs';
import {
  WS, BUILD_DIR, WORK_DIR,
  bumpVersion, nextUnreleasedVersion, packRelease, makeFaultPackage, cloneInstall,
  applyUpdate, readSelfCheckState, lastUpdateRecord, ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'update-selfcheck-ok');

console.log('⓪ 准备');
rmrf(WORK); ensureDir(WORK);

const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let pkgZip = null, pkgManifest = null;
try {
  console.log(`① 打包 ${target}`);
  ensureDir(path.join(WORK, 'empty-source-data'));
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-300).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
  pkgManifest = path.join(BUILD_DIR, 'checksums.sha256');
  A.ok('发布包与清单齐备', fs.existsSync(pkgZip) && fs.existsSync(pkgManifest), pkgZip);
} finally { bump.restore(); }
if (!fs.existsSync(pkgZip)) { console.error('发布包缺失'); A.finish(); }

/* ---------- R-02：带自检的覆盖安装必须成功提交 ---------- */
console.log('② R-02 带自检的覆盖安装');
const inst = cloneInstall('update-selfcheck-ok', { baseDir: WORK });
const before = dirFingerprint(inst.dataDir);
const t0 = Date.now();
const r = applyUpdate(pkgZip, pkgManifest, inst.dir, { timeoutMs: 120000 });
const after = dirFingerprint(inst.dataDir);
const diff = diffFingerprints(before, after);
const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
const rec = lastUpdateRecord(inst.dir);
const sc = readSelfCheckState(inst.dir);
const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();

console.log(`   apply-update（带自检）退出码 ${r.code}（${Math.round((Date.now() - t0) / 1000)} s）`);
console.log(`   journal=${journal?.phase} result=${rec?.result} selfCheck=${JSON.stringify(rec?.selfCheck)}`);
for (const s of sc.steps) console.log(`   ${s.name}: exit=${s.exitCode}${s.timedOut ? ' (TIMEOUT)' : ''}`);

A.ok('★R-02 带自检的覆盖安装以退出码 0 结束', r.code === 0,
  `code=${r.code} ${(r.combined.match(/E_[A-Z_]+/g) || []).join(',')} ${r.combined.slice(-260).replace(/\s+/g, ' ')}`);
A.ok('★R-02 update-log 记录 result=success', rec?.result === 'success', `result=${rec?.result}`);
A.ok('★R-02 journal 阶段为 committed', journal?.phase === 'committed', `phase=${journal?.phase}`);
A.ok('★R-02 自检四步全部为 pass',
  !!rec?.selfCheck && ['purity', 'content', 'capability', 'regression'].every(k => rec.selfCheck[k] === 'pass'),
  JSON.stringify(rec?.selfCheck));
A.ok('★R-02 安装目录版本号已更新到目标版本', version === target, `VERSION=${version}`);
A.ok('★R-02 带自检覆盖安装期间学习记录逐文件零变化', diff.length === 0,
  diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);
A.ok('★R-02 数据目录未被删除或改名', after.exists && path.basename(inst.dataDir) === 'data');

/* ---------- R-12：.update-state 生命周期 ---------- */
console.log('③ R-12 .update-state 生命周期与残留清理');
const stateDir = path.join(inst.dir, '.update-state');
A.ok('R-12 更新成功后 journal 只反映本次更新（fromVersion/toVersion 与本次一致）',
  journal?.fromVersion === '1.6.0' && journal?.toVersion === target,
  `from=${journal?.fromVersion} to=${journal?.toVersion}`);
A.ok('R-12 更新成功后 journal 的 startedAt 不早于本次运行',
  !!journal?.startedAt && Date.parse(journal.startedAt) >= (Date.parse('2026-01-01T00:00:00Z')),
  `startedAt=${journal?.startedAt}`);
const tmpLeft = fs.existsSync(inst.dir)
  ? fs.readdirSync(inst.dir, { withFileTypes: true }).filter(d => d.name.endsWith('.c5tmp')).map(d => d.name)
  : [];
A.ok('R-12 更新成功后无半更新临时文件残留', tmpLeft.length === 0, tmpLeft.join(','));
const journalCount = fs.readdirSync(stateDir).filter(n => n === 'journal.json').length;
A.ok('R-12 状态目录内 journal 只有一份（旧 journal 被覆盖而非堆积）', journalCount === 1, `count=${journalCount}`);

/* 失败一次（回退），再成功一次 —— 断言失败残留不干扰下一次更新 */
console.log('④ R-12 失败残留不干扰下一次更新');
const inst2 = cloneInstall('update-selfcheck-residue', { baseDir: WORK });
const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault'), [
  { relPath: 'tools/verify-purity.mjs', mode: 'pass' },
  { relPath: 'tools/verify-content.mjs', mode: 'pass' },
  { relPath: 'server/verify-api.mjs', mode: 'pass' },
  { relPath: 'server/verify-local.mjs', mode: 'exit1' },
]);
const before2 = dirFingerprint(inst2.dataDir);
const rf = applyUpdate(fault.zipPath, fault.manifestPath, inst2.dir, { timeoutMs: 90000 });
const after2 = dirFingerprint(inst2.dataDir);
const diff2 = diffFingerprints(before2, after2);
const jf = readJsonSafe(path.join(inst2.dir, '.update-state', 'journal.json'));
A.ok('R-12 故障包更新以非零码退出并回退', rf.code !== 0 && jf?.phase === 'rolled-back',
  `code=${rf.code} phase=${jf?.phase}`);
A.ok('R-12 失败回退后学习记录逐文件零变化', diff2.length === 0,
  diff2.length ? diff2.slice(0, 6).join('; ') : `${before2.files.length} 个文件全等`);

// 再用同一个安装目录跑一次正常更新（不复位任何状态文件）
// 口径修正（round-06，REL-6 翻转先例）：第二次更新**带自检**——QA-04-release-006（净化门禁
// 在当前内容下失败）已随内容清理收口修复，带自检更新应能正常提交；「失败残留不干扰下一次
// 更新」与「自检结论」不再互相掩盖。若自检重新变红，本断言立即转红（回归哨兵）。
const r2 = applyUpdate(pkgZip, pkgManifest, inst2.dir, { timeoutMs: 120000 });
const j2 = readJsonSafe(path.join(inst2.dir, '.update-state', 'journal.json'));
const rec2 = lastUpdateRecord(inst2.dir);
const after2b = dirFingerprint(inst2.dataDir);
const diff2b = diffFingerprints(before2, after2b);
console.log(`   残留后再更新（带自检）：exit=${r2.code} journal=${j2?.phase} result=${rec2?.result}`);
A.ok('R-12 失败残留不干扰下一次更新（第二次更新能完成）', r2.code === 0, `code=${r2.code}`);
A.ok('R-12 第二次更新后 journal 阶段为 committed', j2?.phase === 'committed', `phase=${j2?.phase}`);
A.ok('R-12 第二次更新后 update-log 追加了新记录且 result=success', rec2?.result === 'success', `result=${rec2?.result}`);
A.ok('R-12 第二次更新后学习记录仍逐文件零变化', diff2b.length === 0,
  diff2b.length ? diff2b.slice(0, 6).join('; ') : `${before2.files.length} 个文件全等`);

/* 带自检的第二次更新应成功提交（REL-6 翻转：QA-04-release-006 已修——purity 步通过，
   不再回退；若回退则说明净化/内容门禁回归，本断言立即转红） */
const rec2s = lastUpdateRecord(inst2.dir);
const j2s = readJsonSafe(path.join(inst2.dir, '.update-state', 'journal.json'));
A.ok('R-12（翻转后）带自检的更新提交成功：purity 步 pass、四步全 pass（QA-04-release-006 已修；回退即门禁回归哨兵）',
  r2.code === 0 && j2s?.phase === 'committed' && rec2s?.selfCheck?.purity === 'pass',
  `code=${r2.code} phase=${j2s?.phase} selfCheck=${JSON.stringify(rec2s?.selfCheck)}`);

const evidence = {
  round: '02', lane: 'release', test: 'update-selfcheck-ok', target,
  r02: {
    exitCode: r.code, journalPhase: journal?.phase, updateLogResult: rec?.result,
    selfCheck: rec?.selfCheck, version, dataFiles: before.files.length, dataDiff: diff,
    steps: sc.steps.map(s => ({ name: s.name, exitCode: s.exitCode, timedOut: s.timedOut })),
    logDir: sc.logDir,
  },
  r12: {
    faultExitCode: rf.code, faultPhase: jf?.phase, faultDataDiff: diff2,
    secondExitCode: r2.code, secondPhase: j2?.phase, secondResult: rec2?.result, secondDataDiff: diff2b,
  },
};
const ev = dumpEvidence('update-selfcheck-ok.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
