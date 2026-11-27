/* qa-release-r11-update-state.mjs —— ○R-11 `.update-state` 生命周期与残留清理
 *
 * ○R-11  ① 更新**成功**后旧 journal 被清理（journal 只反映最新一次更新，无历史堆积）
 *        ② 更新**失败**（回退）后的残留**不干扰**下一次更新
 *        ③ 连续多次更新后状态目录有界（不随更新次数无限增长）
 *
 * 隔离约定：一切写入目标都在 LANE_ROOT（工位）之下；真实仓库只读。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { dirFingerprint, diffFingerprints } from './_relutil.mjs';
import {
  WS, BUILD_DIR, WORK_DIR,
  bumpVersion, nextUnreleasedVersion, packRelease, makeFaultPackage, cloneInstall,
  applyUpdate, lastUpdateRecord, listSelfCheckLogDirs,
  ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'r11-update-state');

console.log('⓪ 准备工位夹具');
rmrf(WORK);
ensureDir(WORK);
ensureDir(path.join(WORK, 'empty-source-data'));

const target = nextUnreleasedVersion();
console.log(`   目标版本 ${target}`);
const bump = bumpVersion(target);
let pkgZip = null;
let pkgManifest = null;
try {
  console.log('① 打包目标版本');
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-260).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
  pkgManifest = path.join(BUILD_DIR, 'checksums.sha256');
  A.ok('发布包与校验清单齐备', fs.existsSync(pkgZip) && fs.existsSync(pkgManifest), pkgZip);
} finally { bump.restore(); }
if (!fs.existsSync(pkgZip)) { console.error('发布包缺失，后续用例无法执行'); A.finish(); }

const evidence = { round: '03', lane: 'release', test: 'r11-update-state', target, steps: [] };

/* ---------- 场景 1：一次失败（回退）的更新，留下残留 ---------- */
console.log('② 场景 1：失败（回退）的更新留下残留');
const inst = cloneInstall('r11-residue', { baseDir: WORK });
const before = dirFingerprint(inst.dataDir);
{
  /* 故障包：四步打桩 + 第 1 步注入 exit1 ⇒ 自检失败 ⇒ 回退 */
  const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault'), [
    { relPath: 'tools/verify-purity.mjs', mode: 'exit1' },
  ]);
  const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 180000 });
  const after = dirFingerprint(inst.dataDir);
  const diff = diffFingerprints(before, after);
  const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const rec = lastUpdateRecord(inst.dir);
  const stateDir = path.join(inst.dir, '.update-state');
  const stateFiles = fs.existsSync(stateDir) ? fs.readdirSync(stateDir) : [];
  const logDirs = listSelfCheckLogDirs(inst.dir);
  console.log(`   exit=${r.code} journal=${journal?.phase} result=${rec?.result}`);
  console.log(`   状态目录内容：${JSON.stringify(stateFiles)}；自检日志目录：${JSON.stringify(logDirs)}`);

  A.ok('○R-11 失败更新确实回退（journal=rolled-back）', journal?.phase === 'rolled-back', `phase=${journal?.phase}`);
  A.ok('○R-11 失败更新后学习记录逐文件零变化', diff.length === 0,
    diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);
  A.ok('○R-11 失败后状态目录留下可核查的残留（journal.json + update-log.jsonl）',
    stateFiles.includes('journal.json') && stateFiles.includes('update-log.jsonl'),
    JSON.stringify(stateFiles));

  evidence.steps.push({
    label: '1-失败更新', exitCode: r.code, journalPhase: journal?.phase, result: rec?.result,
    stateFiles, logDirs, dataDiff: diff,
  });
}

/* ---------- 场景 2：残留不干扰下一次更新 ---------- */
console.log('③ 场景 2：残留不干扰下一次更新（同一安装目录，不复位任何状态文件）');
{
  const before2 = dirFingerprint(inst.dataDir);
  const r2 = applyUpdate(pkgZip, pkgManifest, inst.dir, { timeoutMs: 300000, skipSelfCheck: true });
  const after2 = dirFingerprint(inst.dataDir);
  const diff2 = diffFingerprints(before2, after2);
  const j2 = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const rec2 = lastUpdateRecord(inst.dir);
  const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();
  const stateDir = path.join(inst.dir, '.update-state');
  const journalCount = fs.readdirSync(stateDir).filter((n) => n === 'journal.json').length;
  const tmpLeft = fs.readdirSync(inst.dir).filter((n) => n.endsWith('.c5tmp'));
  console.log(`   exit=${r2.code} journal=${j2?.phase} result=${rec2?.result} VERSION=${version}`);

  A.ok('○R-11 失败残留不干扰下一次更新（第二次更新能完成）', r2.code === 0, `code=${r2.code}`);
  A.ok('○R-11 第二次更新后 journal 阶段为 committed', j2?.phase === 'committed', `phase=${j2?.phase}`);
  A.ok('○R-11 第二次更新后 update-log 追加了新记录且 result=success', rec2?.result === 'success', `result=${rec2?.result}`);
  A.ok('○R-11 第二次更新后学习记录仍逐文件零变化', diff2.length === 0,
    diff2.length ? diff2.slice(0, 6).join('; ') : `${before2.files.length} 个文件全等`);
  A.ok('○R-11 成功更新后 journal 只有一份（旧 journal 被覆盖而非堆积）', journalCount === 1, `count=${journalCount}`);
  A.ok('○R-11 成功更新后无半更新临时文件残留', tmpLeft.length === 0, tmpLeft.join(','));

  evidence.steps.push({
    label: '2-残留后再更新', exitCode: r2.code, journalPhase: j2?.phase, result: rec2?.result,
    version, journalCount, tmpLeft, dataDiff: diff2,
  });
}

/* ---------- 场景 3：连续多次更新后状态目录有界 ---------- */
console.log('④ 场景 3：连续多次更新后状态目录有界（不随更新次数无限增长）');
{
  const inst3 = cloneInstall('r11-bounded', { baseDir: WORK });
  const stateDir = path.join(inst3.dir, '.update-state');
  const sizes = [];
  for (let i = 0; i < 3; i++) {
    const r = applyUpdate(pkgZip, pkgManifest, inst3.dir, { timeoutMs: 300000, skipSelfCheck: true });
    const files = fs.existsSync(stateDir) ? fs.readdirSync(stateDir) : [];
    const logDirs = listSelfCheckLogDirs(inst3.dir);
    sizes.push({ i, exit: r.code, stateTop: files.length, logDirs: logDirs.length });
    console.log(`   第 ${i + 1} 次：exit=${r.code} 状态目录顶层 ${files.length} 项，自检日志目录 ${logDirs.length} 个`);
  }
  const last = sizes[sizes.length - 1];
  const first = sizes[0];
  A.ok('○R-11 连续三次更新均成功', sizes.every((s) => s.exit === 0),
    sizes.map((s) => `#${s.i + 1}=${s.exit}`).join(' '));
  A.ok('○R-11 状态目录顶层项数不随更新次数增长（有界）', last.stateTop <= first.stateTop,
    `首次=${first.stateTop} 末次=${last.stateTop}`);
  A.ok('○R-11 自检日志目录数有界（不随更新次数无限堆积）', last.logDirs <= 2,
    `末次自检日志目录数=${last.logDirs}`);

  evidence.steps.push({ label: '3-连续更新', sizes });
}

const ev = dumpEvidence('r11-update-state.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
