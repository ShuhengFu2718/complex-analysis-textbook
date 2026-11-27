/* qa-release-selfcheck-diagnosis.mjs —— 自检失败诊断留存（★R-01）＋ 自检四步故障注入矩阵（○R-10）
 *
 * 对应任务书测试点：
 *   ★R-01 自检失败时的诊断留存 —— 自检失败后仍能读到**失败步骤**的 stdout/stderr 与退出码
 *   ○R-10 自检四步的故障注入矩阵 —— 净化/内容/能力/回归 四步各自失败时都能定位到具体步骤
 *                                    并触发回退且数据零变化
 *   （★R-02 带自检的更新链路整体可用性由 qa-release-update-selfcheck-ok.mjs 覆盖）
 *
 * 机制说明：
 *   · 故障注入打在**发布包内部**（server/verify-*.mjs、tools/verify-*.mjs），
 *     打包后重新计算 checksums.sha256 ⇒ 包校验仍然通过，
 *     确保测的是「自检失败 → 回退」而不是「包校验失败」。
 *   · 自检是「前序失败即停止」，因此注入第 k 步故障时，必须把第 1..k-1 步的脚本
 *     替换成恒成功的桩，否则永远到不了目标步（这是 round-01 误判的直接成因）。
 *   · 每一步回退之后，重新读取 .update-state/logs 下的**本次运行**日志目录，
 *     断言「失败步骤的日志文件仍在、含退出码、含 stdout/stderr 正文、能看出失败原因」。
 *
 * 用法：node qa-release-selfcheck-diagnosis.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { dirFingerprint, diffFingerprints, runPs } from './_relutil.mjs';
import {
  WS, SELFCHECK, BUILD_DIR, WORK_DIR,
  bumpVersion, nextUnreleasedVersion, packRelease, makeFaultPackage, cloneInstall,
  applyUpdate, readSelfCheckState, lastUpdateRecord, listSelfCheckLogDirs,
  ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();

const WORK = path.join(WORK_DIR, 'selfcheck-diagnosis');
const PKGDIR = path.join(WORK, 'pkg');

/** 自检四步 → 故障注入目标（相对包根）+ 前序步骤需要打桩的脚本 */
const STEPS = [
  { step: '1-purity', rel: 'tools/verify-purity.mjs' },
  { step: '2-content', rel: 'tools/verify-content.mjs' },
  { step: '3-capability', rel: 'server/verify-api.mjs' },
  { step: '4-regression', rel: 'server/verify-local.mjs' },
];
const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.step, i]));

const marker = (rel) => `QA injected fault in ${rel}`;

console.log('⓪ 准备工位夹具');
rmrf(WORK);
ensureDir(WORK);
ensureDir(PKGDIR);

const target = nextUnreleasedVersion();
console.log(`   目标版本 ${target}`);
const bump = bumpVersion(target);
let pkgZip = null;
let pkgManifest = null;
try {
  console.log('① 打包目标版本（输出到工位 build/，同时产出 build/stage）');
  ensureDir(path.join(WORK, 'empty-source-data'));
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-300).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
  pkgManifest = path.join(BUILD_DIR, 'checksums.sha256');
  A.ok('发布包存在', fs.existsSync(pkgZip), pkgZip);
  A.ok('校验值清单存在', fs.existsSync(pkgManifest), pkgManifest);
} finally {
  bump.restore();
}
if (!fs.existsSync(pkgZip)) { console.error('发布包缺失，后续用例无法执行'); A.finish(); }

/* ---------- 阶段 ①：独立自检基线（不经过更新链路，日志不会被回退覆盖） ---------- */
console.log('② 自检四步基线（直接对发行目录跑 selfcheck.ps1）');
const baseline = { steps: [], exitCode: null, logDir: null, purityLeakCount: null };
{
  const stageDir = path.join(BUILD_DIR, 'stage');
  const r = runPs(SELFCHECK, ['-InstallDir', stageDir], {
    cwd: WS, env: { C5_TIMEOUT_MS: '120000' }, timeoutMs: 1200000,
  });
  baseline.exitCode = r.code;
  const sc = readSelfCheckState(stageDir);
  baseline.logDir = sc.logDir;
  baseline.steps = sc.steps.map(s => ({ name: s.name, exitCode: s.exitCode, timedOut: s.timedOut }));
  // 净化门禁的泄漏条数（根因证据）
  const pur = sc.steps.find(s => s.name === '1-purity');
  if (pur) {
    const m = /检出\s*(\d+)\s*处/.exec(pur.logText);
    if (m) baseline.purityLeakCount = Number(m[1]);
    const m2 = /\[EXIT\]\s*(-?\d+)/.exec(pur.logText);
    baseline.purityExitCode = m2 ? Number(m2[1]) : null;
  }
  console.log(`   自检退出码 ${r.code}；产出步骤日志 ${sc.steps.length} 份`);
  for (const s of sc.steps) console.log(`   ${s.name}: exit=${s.exitCode}${s.timedOut ? ' (TIMEOUT)' : ''}`);
  console.log(`   净化门禁泄漏条数=${baseline.purityLeakCount}`);

  A.ok('基线自检留下 summary.json（每一步的 state/exitCode 可机读）',
    !!sc.summary && Array.isArray(sc.summary.required) && sc.summary.required.length > 0,
    sc.summary ? `required=${sc.summary.required.length}` : 'summary 缺失');

  /* ★R-02 的前置条件：自检四步必须全绿，否则带自检的更新链路必然回退。
     这条断言用于把「净化门禁在当前内容下失败」这一根因钉在证据面上。 */
  A.ok('★R-10 前置：自检第 1 步（净化门禁）在当前内容下通过',
    baseline.exitCode === 0,
    baseline.exitCode !== 0
      ? `自检退出码 ${baseline.exitCode}；1-purity exit=${baseline.purityExitCode}；检出 ${baseline.purityLeakCount} 处内部术语泄漏（内容层）`
      : '');
  A.ok('★R-10 前置：自检四步全部执行到（基线产出 4 份步骤日志）',
    baseline.steps.length >= 4,
    `基线只产出 ${baseline.steps.length} 份步骤日志（自检「前序失败即停止」）`);
}

/* ---------- 阶段 ②：故障注入矩阵（★R-01 + ○R-10） ---------- */
console.log('③ 故障注入矩阵：净化 / 内容 / 能力 / 回归 四步各自失败');
const matrix = [];
for (const spec of STEPS) {
  const tag = spec.step.replace(/[^0-9a-z]/gi, '-');
  const inst = cloneInstall(`sc-diag-${tag}`, { baseDir: WORK });
  const before = dirFingerprint(inst.dataDir);
  const logsBefore = listSelfCheckLogDirs(inst.dir);

  /* 注入：目标步骤注入故障；前序步骤替换为恒成功桩 */
  const injects = [];
  for (let i = 0; i < STEP_INDEX[spec.step]; i++) {
    injects.push({ relPath: STEPS[i].rel, mode: 'pass' });
  }
  injects.push({ relPath: spec.rel, mode: 'exit1' });

  const fw = path.join(WORK, `fault-${tag}`);
  let fault = null;
  try {
    fault = makeFaultPackage(pkgZip, fw, injects);
  } catch (e) {
    A.ok(`${spec.step} 故障包构造成功`, false, String(e.message).slice(0, 200));
    matrix.push({ step: spec.step, error: String(e.message) });
    continue;
  }
  const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 90000 });
  const after = dirFingerprint(inst.dataDir);
  const diff = diffFingerprints(before, after);
  const logsAfter = listSelfCheckLogDirs(inst.dir);
  const newLogDirs = logsAfter.filter(d => !logsBefore.includes(d));
  const curLogDir = newLogDirs.length ? newLogDirs[newLogDirs.length - 1] : null;
  const curLogPath = curLogDir ? path.join(inst.dir, '.update-state', 'logs', curLogDir) : null;

  const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const rec = lastUpdateRecord(inst.dir);
  const stepLogPath = curLogPath ? path.join(curLogPath, spec.step + '.log') : null;
  const stepLog = stepLogPath && fs.existsSync(stepLogPath) ? fs.readFileSync(stepLogPath, 'utf8') : null;
  const summaryPath = curLogPath ? path.join(curLogPath, 'summary.json') : null;
  const summary = summaryPath && fs.existsSync(summaryPath) ? readJsonSafe(summaryPath) : null;
  const summaryStep = summary && Array.isArray(summary.required)
    ? summary.required.find(x => x.Name === spec.step) : null;

  const logExists = !!stepLog;
  const hasExit = logExists && /^\[EXIT\]\s*-?\d+/m.test(stepLog);
  const body = logExists ? stepLog.replace(/^\[EXIT\]\s*-?\d+\s*\n?/, '').replace(/^\[TIMEOUT\].*$/m, '') : '';
  const bodyNonEmpty = body.trim().length > 0;
  const hasMarker = logExists && stepLog.includes(marker(spec.rel));

  const row = {
    step: spec.step, injected: spec.rel, stubs: injects.filter(x => x.mode === 'pass').map(x => x.relPath),
    applyExitCode: r.code, journalPhase: journal?.phase ?? null, updateLogResult: rec?.result ?? null,
    updateLogSelfCheck: rec?.selfCheck ?? null,
    logDirsBefore: logsBefore, logDirsAfter: logsAfter, currentLogDir: curLogDir,
    logExists, hasExit, bodyNonEmpty, hasMarker,
    summaryStepState: summaryStep?.State ?? null, summaryStepExitCode: summaryStep?.ExitCode ?? null,
    dataDiff: diff,
  };
  matrix.push(row);

  console.log(`   ${spec.step}：apply exit=${r.code} journal=${row.journalPhase} result=${row.updateLogResult} ` +
    `本次日志目录=${curLogDir} 日志存在=${logExists} 含退出码=${hasExit} 含正文=${bodyNonEmpty} 含故障标记=${hasMarker}`);

  A.ok(`${spec.step} 故障时 apply-update 以非零码退出`, r.code !== 0, `code=${r.code}`);
  A.ok(`${spec.step} 故障时触发回退（journal=rolled-back）`, journal?.phase === 'rolled-back', `phase=${journal?.phase}`);
  A.ok(`${spec.step} 故障时 update-log 记录 result=rolled-back`, rec?.result === 'rolled-back', `result=${rec?.result}`);
  A.ok(`${spec.step} 故障时 update-log 的 selfCheck 记录该步为 fail`,
    rec?.selfCheck?.[spec.step.replace(/^\d-/, '')] === 'fail',
    JSON.stringify(rec?.selfCheck));
  A.ok(`${spec.step} 故障时回退后学习记录逐文件零变化`, diff.length === 0,
    diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);
  A.ok(`★R-01 ${spec.step} 回退后本次运行的日志目录仍存在（诊断未被回退抹掉）`, !!curLogDir,
    `新目录=${JSON.stringify(newLogDirs)}`);
  A.ok(`★R-01 ${spec.step} 回退后失败步骤的日志文件仍在`, logExists,
    `本次日志目录=${curLogDir}；目录内文件=${curLogPath ? fs.readdirSync(curLogPath).join(',') : '(无)'}`);
  A.ok(`★R-01 ${spec.step} 失败步骤日志含退出码`, hasExit,
    logExists ? stepLog.slice(0, 120).replace(/\s+/g, ' ') : '日志缺失');
  A.ok(`★R-01 ${spec.step} 失败步骤日志含 stdout/stderr 正文`, bodyNonEmpty,
    logExists ? `正文长度=${body.trim().length}` : '日志缺失');
  A.ok(`★R-01 ${spec.step} 失败步骤日志能看出具体失败原因（注入故障标记）`, hasMarker,
    logExists ? (hasMarker ? marker(spec.rel) : stepLog.slice(-200).replace(/\s+/g, ' ')) : '日志缺失');
  A.ok(`★R-01 ${spec.step} summary.json 能定位失败步骤（state=fail 且退出码非零）`,
    !!summaryStep && String(summaryStep.State).toLowerCase() === 'fail' && Number(summaryStep.ExitCode) !== 0,
    summaryStep ? `state=${summaryStep.State} exit=${summaryStep.ExitCode}` : 'summary 缺失或无该步');
  A.ok(`${spec.step} 数据目录未被删除或改名`, after.exists && path.basename(inst.dataDir) === 'data');
  A.ok(`★R-01 ${spec.step} 本次运行的日志目录可与历史目录区分（历史目录已清理）`,
    logsAfter.length === 1,
    `更新前=${JSON.stringify(logsBefore)} 更新后=${JSON.stringify(logsAfter)}`);
}

/* ---------- 阶段 ③：失败诊断的「可读性」总检 ---------- */
console.log('④ 诊断留存总检');
const diagOk = matrix.filter(m => !m.error).every(m => m.logExists && m.hasExit && m.bodyNonEmpty && m.hasMarker);
A.ok('★R-01 四步故障全部可在回退后读到失败步骤的 stdout/stderr 与退出码', diagOk,
  matrix.map(m => `${m.step}:${m.logExists ? 'log✓' : 'log✗'}${m.hasExit ? '/exit✓' : '/exit✗'}${m.bodyNonEmpty ? '/body✓' : '/body✗'}${m.hasMarker ? '/mark✓' : '/mark✗'}`).join(' '));

const evidence = {
  round: '02', lane: 'release', test: 'selfcheck-diagnosis',
  target, baseline, matrix,
};
const ev = dumpEvidence('selfcheck-diagnosis.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
