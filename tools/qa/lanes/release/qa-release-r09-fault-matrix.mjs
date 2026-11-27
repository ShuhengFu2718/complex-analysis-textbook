/* qa-release-r09-fault-matrix.mjs —— ○R-09 自检四步的故障注入矩阵
 *
 * ○R-09  净化 / 内容 / 能力 / 回归 四步**各自失败**时都能定位到具体步骤，
 *        并触发回退，且学习数据零变化。
 *
 * 取证手法（与 round-02 相同，但本轮增加了**步骤定位的唯一性**判据）：
 *   · 故障打在**发布包内部**（tools/verify-purity.mjs、tools/verify-content.mjs、
 *     server/verify-api.mjs、server/verify-local.mjs），打包后**重算 checksums.sha256**
 *     ⇒ 包校验仍然通过 ⇒ 测的是「自检失败 → 回退」，不是「包校验失败」。
 *   · 自检是「前序失败即停止」⇒ 注入第 k 步故障时，必须把第 1..k-1 步替换为**恒成功桩**，
 *     否则永远到不了目标步（round-01 误判的直接成因）。
 *   · 本轮新增：**失败步骤是唯一被判定为 fail 的步骤**（前面的桩步骤为 pass、
 *     后面的步骤为 not-applicable）—— 这才是「能定位到具体步骤」的严格判据。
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
  applyUpdate, readSelfCheckState, lastUpdateRecord,
  ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'r09-fault-matrix');

/** 四步 → 故障注入目标（相对包根）+ 键名（update-log 的 selfCheck 字段名） */
const STEPS = [
  { step: '1-purity', rel: 'tools/verify-purity.mjs', key: 'purity' },
  { step: '2-content', rel: 'tools/verify-content.mjs', key: 'content' },
  { step: '3-capability', rel: 'server/verify-api.mjs', key: 'capability' },
  { step: '4-regression', rel: 'server/verify-local.mjs', key: 'regression' },
];
const marker = (rel) => `QA injected fault in ${rel}`;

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

console.log('② 故障注入矩阵：四步各自失败');
const matrix = [];
for (let i = 0; i < STEPS.length; i++) {
  const spec = STEPS[i];
  const tag = spec.step.replace(/[^0-9a-z]/gi, '-');
  const inst = cloneInstall('r09-' + tag, { baseDir: WORK });
  const before = dirFingerprint(inst.dataDir);

  /* 前序步骤打桩为恒成功；目标步骤注入 exit1 */
  const injects = [];
  for (let k = 0; k < i; k++) injects.push({ relPath: STEPS[k].rel, mode: 'pass' });
  injects.push({ relPath: spec.rel, mode: 'exit1' });

  let fault = null;
  try {
    fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault-' + tag), injects);
  } catch (e) {
    A.ok(`${spec.step} 故障包构造成功`, false, String(e.message).slice(0, 200));
    matrix.push({ step: spec.step, error: String(e.message) });
    continue;
  }

  const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 180000 });
  const after = dirFingerprint(inst.dataDir);
  const diff = diffFingerprints(before, after);
  const rec = lastUpdateRecord(inst.dir);
  const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const sc = readSelfCheckState(inst.dir);
  const stepLog = sc.steps.find((s) => s.name === spec.step);
  const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();

  const row = {
    step: spec.step, key: spec.key, injected: spec.rel,
    stubs: injects.filter((x) => x.mode === 'pass').map((x) => x.relPath),
    applyExitCode: r.code, journalPhase: journal?.phase, updateLogResult: rec?.result,
    selfCheck: rec?.selfCheck,
    stepExitCode: stepLog?.exitCode ?? null,
    stepLogHasMarker: stepLog ? stepLog.logText.includes(marker(spec.rel)) : false,
    stepLogHasBody: stepLog ? stepLog.logText.replace(/^\[EXIT\][^\n]*\n?/, '').trim().length > 0 : false,
    steps: sc.steps.map((s) => ({ name: s.name, exitCode: s.exitCode })),
    dataDiff: diff, version,
  };
  matrix.push(row);

  console.log(`   ${spec.step}：apply exit=${r.code} journal=${row.journalPhase} result=${row.updateLogResult} selfCheck=${JSON.stringify(rec?.selfCheck)}`);
  console.log(`      步骤日志：${row.steps.map((s) => `${s.name}:exit=${s.exitCode}`).join(' ')}`);

  A.ok(`${spec.step} 故障时更新以非零码退出`, r.code !== 0, `code=${r.code}`);
  A.ok(`${spec.step} 故障时触发回退（journal=rolled-back）`, journal?.phase === 'rolled-back', `phase=${journal?.phase}`);
  A.ok(`${spec.step} 故障时 update-log 记录 result=rolled-back`, rec?.result === 'rolled-back', `result=${rec?.result}`);
  A.ok(`${spec.step} 故障被单独定位（该步记为 fail）`, rec?.selfCheck?.[spec.key] === 'fail',
    JSON.stringify(rec?.selfCheck));
  /* 唯一性：前面的步骤必须是 pass（桩），后面的步骤必须是 not-applicable（未跑到） */
  const before2 = Object.fromEntries(STEPS.slice(0, i).map((s) => [s.key, rec?.selfCheck?.[s.key]]));
  const after2 = Object.fromEntries(STEPS.slice(i + 1).map((s) => [s.key, rec?.selfCheck?.[s.key]]));
  A.ok(`${spec.step} 故障是**唯一**被判定为 fail 的步骤（前序为 pass、后序为 not-applicable）`,
    Object.values(before2).every((v) => v === 'pass') && Object.values(after2).every((v) => v === 'not-applicable'),
    `前序=${JSON.stringify(before2)} 本步=${rec?.selfCheck?.[spec.key]} 后序=${JSON.stringify(after2)}`);
  A.ok(`${spec.step} 失败步骤日志含退出码与 stdout/stderr 正文`,
    !!stepLog && stepLog.exitCode === 1 && stepLog.logText.length > 0,
    stepLog ? `exit=${stepLog.exitCode} 日志长度=${stepLog.logText.length}` : '日志缺失');
  A.ok(`${spec.step} 失败步骤日志能看出具体失败原因（注入故障标记）`,
    row.stepLogHasMarker,
    stepLog ? (row.stepLogHasMarker ? marker(spec.rel) : stepLog.logText.slice(-160).replace(/\s+/g, ' ')) : '日志缺失');
  A.ok(`${spec.step} 故障时学习记录逐文件零变化`, diff.length === 0,
    diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);
  A.ok(`${spec.step} 故障时数据目录未被删除或改名`,
    after.exists && path.basename(inst.dataDir) === 'data');
  A.ok(`${spec.step} 回退后版本号未推进`, version !== target, `VERSION=${version}`);
}

console.log('③ 矩阵总检');
const complete = matrix.filter((m) => !m.error);
A.ok('○R-09 四步故障全部可被单独定位（每步都有 fail 记录与可读日志）',
  complete.length === 4 && complete.every((m) => m.selfCheck?.[m.key] === 'fail' && m.stepExitCode === 1 && m.stepLogHasBody),
  complete.map((m) => `${m.step}:${m.selfCheck?.[m.key]}/exit=${m.stepExitCode}/body=${m.stepLogHasBody}`).join(' '));
A.ok('○R-09 四步故障全部触发回退且学习数据零变化',
  complete.length === 4 && complete.every((m) => m.journalPhase === 'rolled-back' && m.dataDiff.length === 0),
  complete.map((m) => `${m.step}:${m.journalPhase}/diff=${m.dataDiff.length}`).join(' '));

const ev = dumpEvidence('r09-fault-matrix.json', { round: '03', lane: 'release', test: 'r09-fault-matrix', target, matrix });
console.log(`   证据：${ev}`);
A.finish();
