/* qa-release-r01-selfcheck-diag.mjs —— ★R-01 自检失败时的诊断留存（历史日志不得误导本次排查）
 *
 * ★R-01  自检失败后仍能读到**失败步骤**的 stdout/stderr 与退出码；
 *        且**历史日志目录已清理**（不得让上次运行的日志误导本次排查）。
 *
 * 机制背景（round-02 的 QA-02-release-002 根因 → round-03 的 QA-03-release-001 修复）：
 *   · 旧实现：apply-update 靠「按 mtime 取最新的日志目录」猜本次自检的 summary 位置
 *     ⇒ 历史目录的 mtime 更晚时就读到**上一次**的结论 ⇒ 事后排查被历史日志误导；
 *   · 旧实现：历史日志目录**从不清除** ⇒ 目录越积越多，人工排查要在多个目录里挑花眼。
 *   · 新实现：selfcheck 写显式指针 `.update-state/selfcheck-latest.json`（runId / logDir），
 *     apply-update **优先读该指针**定位本次 summary；selfcheck 成功后清理旧目录（保留最近 2 次）。
 *
 * 本用例的**决定性判据**是「诱饵目录」实验：
 *   在安装目录的 `.update-state/logs/` 下植入一个**名字与 mtime 都比本次运行更晚**的诱饵目录，
 *   其 summary.json 谎报「四步全绿」。若 apply-update 仍按 mtime 猜测，就会读到诱饵的结论
 *   （自检全绿 ⇒ 不该回退）；只有读显式指针才能拿到**本次运行**的真实结论（purity=fail ⇒ 回退）。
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
const WORK = path.join(WORK_DIR, 'r01-selfcheck-diag');

const STEP_NAMES = ['1-purity', '2-content', '3-capability', '4-regression', '5-judge'];

/** 读取某个自检日志目录下的全部步骤日志（[EXIT] 码 + 正文） */
function readStepsIn(dir) {
  const out = [];
  if (!dir || !fs.existsSync(dir)) return out;
  for (const name of STEP_NAMES) {
    const f = path.join(dir, name + '.log');
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    const m = /^\[EXIT\]\s*(-?\d+)/m.exec(text);
    const body = text.replace(/^\[EXIT\][^\n]*\n?/, '').replace(/^\[TIMEOUT\][^\n]*\n?/m, '');
    out.push({
      name,
      exitCode: m ? Number(m[1]) : null,
      timedOut: /^\[TIMEOUT\]/m.test(text),
      hasBody: body.trim().length > 0,
      text,
    });
  }
  return out;
}

/** 读取 selfcheck 写的显式指针 */
function readPointer(installDir) {
  const p = path.join(installDir, '.update-state', 'selfcheck-latest.json');
  if (!fs.existsSync(p)) return null;
  return readJsonSafe(p);
}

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

const evidence = { round: '03', lane: 'release', test: 'r01-selfcheck-diag', target, runs: [] };

/* ---------- 场景：植入诱饵历史目录后跑一次带自检的更新 ---------- */
console.log('② 植入诱饵历史目录（mtime 与名字都比本次更晚，summary 谎报全绿）');
const inst = cloneInstall('r01-diag', { baseDir: WORK });
const logsRoot = path.join(inst.dir, '.update-state', 'logs');
const logsBefore = listSelfCheckLogDirs(inst.dir);
console.log(`   更新前的历史日志目录：${JSON.stringify(logsBefore)}`);

const DECOY = '29991231T235959';
const decoyDir = path.join(logsRoot, DECOY);
ensureDir(decoyDir);
{
  const decoySummary = {
    required: STEP_NAMES.slice(0, 4).map((n) => ({ Name: n, State: 'pass', ExitCode: 0, Ms: 1, Log: path.join(decoyDir, n + '.log') })),
    optional: [{ Name: '5-judge', State: 'not-applicable', Reason: '诱饵', Ms: 0, Log: '' }],
    passed: true,
    port: 5181,
    logDir: decoyDir,
  };
  fs.writeFileSync(path.join(decoyDir, 'summary.json'), JSON.stringify(decoySummary, null, 2), 'utf8');
  for (const n of STEP_NAMES.slice(0, 4)) {
    fs.writeFileSync(path.join(decoyDir, n + '.log'), '[EXIT] 0\nQA decoy log: this run claims all four steps passed\n', 'utf8');
  }
  // 诱饵目录的 mtime 设为「未来一小时」⇒ 旧实现的「按 mtime 取最新」必然选中它
  const future = new Date(Date.now() + 3600 * 1000);
  fs.utimesSync(decoyDir, future, future);
}
const decoyBefore = fs.statSync(decoyDir).mtimeMs;
A.ok('诱饵历史目录已植入（其 summary 谎报四步全绿）',
  fs.existsSync(path.join(decoyDir, 'summary.json')) && decoyBefore > Date.now(),
  `目录=${DECOY} mtime=${new Date(decoyBefore).toISOString()}`);

console.log('③ 带自检的覆盖安装（自检第 1 步必然失败 ⇒ 回退）');
/* 口径修正（round-06，C 档 / REL-6 同模式）：本场景旧版依赖「净化门禁在旧内容下必然自然失败」。
   v1.6.1 内容清理收口后 1-purity 常绿（工位同步后 2-content 同绿），自然失败不复存在；
   场景改为**确定性注入**（1-purity exit1 故障包），保证「自检失败 ⇒ 诊断留存」的被测路径
   在任何内容状态下可复现；若门禁回归红，注入仍在、哨兵方向不变。 */
const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault'), [
  { relPath: 'tools/verify-purity.mjs', mode: 'exit1' },
]);
A.ok('故障包构造成功（1-purity 注入 exit1）', !!fault?.zipPath && fs.existsSync(fault.zipPath), fault?.zipPath || '缺失');
const before = dirFingerprint(inst.dataDir);
const t0 = Date.now();
const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 120000 });
const after = dirFingerprint(inst.dataDir);
const diff = diffFingerprints(before, after);
const rec = lastUpdateRecord(inst.dir);
const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
const pointer = readPointer(inst.dir);
const logsAfter = listSelfCheckLogDirs(inst.dir);
const currentDir = pointer && pointer.logDir ? pointer.logDir : null;
const currentSteps = readStepsIn(currentDir);
const purityStep = currentSteps.find((s) => s.name === '1-purity');
const leakM = purityStep ? /检出\s*(\d+)\s*处/.exec(purityStep.text) : null;
const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();

console.log(`   apply exit=${r.code}（${Math.round((Date.now() - t0) / 1000)} s）journal=${journal?.phase} result=${rec?.result}`);
console.log(`   selfCheck=${JSON.stringify(rec?.selfCheck)}`);
console.log(`   指针：runId=${pointer?.runId} logDir=${pointer?.logDir}`);
console.log(`   更新后日志目录：${JSON.stringify(logsAfter)}`);
console.log(`   本次运行的步骤日志：${currentSteps.map((s) => `${s.name}:exit=${s.exitCode}`).join(' ')}`);

A.ok('★R-01 带自检的更新以非零码退出（自检失败 ⇒ 回退）', r.code !== 0, `code=${r.code}`);
A.ok('★R-01 回退发生（journal=rolled-back）', journal?.phase === 'rolled-back', `phase=${journal?.phase}`);
A.ok('★R-01 update-log 记录 result=rolled-back', rec?.result === 'rolled-back', `result=${rec?.result}`);
A.ok('★R-01 红因是净化门禁（selfCheck.purity=fail）', rec?.selfCheck?.purity === 'fail',
  JSON.stringify(rec?.selfCheck));

/* ---- 决定性判据：历史日志不得误导本次排查 ---- */
A.ok('★R-01 历史日志未误导本次排查：未被诱饵的「全绿」结论冒充（后三步均未判为 pass）',
  !!rec?.selfCheck && ['content', 'capability', 'regression'].every((k) => rec.selfCheck[k] !== 'pass'),
  `selfCheck=${JSON.stringify(rec?.selfCheck)}（诱饵声称四步全绿）`);
A.ok('★R-01 前序失败即停止：后三步记为「未跑到」而非「通过」',
  !!rec?.selfCheck && ['content', 'capability', 'regression'].every((k) => rec.selfCheck[k] === 'not-applicable'),
  JSON.stringify(rec?.selfCheck));

/* ---- 诊断留存 ---- */
A.ok('★R-01 显式指针文件存在（含 runId 与 logDir）',
  !!pointer && !!pointer.runId && !!pointer.logDir,
  pointer ? `runId=${pointer.runId} logDir=${pointer.logDir}` : '指针缺失');
A.ok('★R-01 指针指向本次运行的日志目录（不是诱饵目录）',
  !!currentDir && path.resolve(currentDir) !== path.resolve(decoyDir) && fs.existsSync(currentDir),
  currentDir || '指针缺失');
A.ok('★R-01 失败步骤（1-purity）的日志文件仍存在', !!purityStep,
  currentDir ? `目录内文件=${fs.readdirSync(currentDir).join(',')}` : '无本次运行目录');
A.ok('★R-01 失败步骤日志含退出码', purityStep?.exitCode === 1,
  purityStep ? `exit=${purityStep.exitCode}` : '日志缺失');
A.ok('★R-01 失败步骤日志含 stdout/stderr 正文', purityStep?.hasBody === true,
  purityStep ? `正文长度=${purityStep.text.length}` : '日志缺失');
A.ok('★R-01 失败步骤日志能定位到具体原因（正文含注入故障标记，红因可定位）',
  purityStep?.text.includes('QA injected fault in tools/verify-purity.mjs'),
  purityStep ? `标记命中=${purityStep.text.includes('QA injected fault in tools/verify-purity.mjs')}` : '日志缺失');

/* ---- 历史日志目录已清理 ---- */
/* removedBefore = 更新前存在、但更新后已消失的目录（即「被清理掉的历史目录」）。 */
const removedBefore = logsBefore.filter((d) => !logsAfter.includes(d));
const keptBefore = logsBefore.filter((d) => logsAfter.includes(d));
A.ok('★R-01 历史日志目录已清理（更新前的历史目录全部消失）',
  logsBefore.length > 0 && removedBefore.length === logsBefore.length && keptBefore.length === 0,
  `更新前=${JSON.stringify(logsBefore)} 更新后=${JSON.stringify(logsAfter)} 已清理=${JSON.stringify(removedBefore)} 仍残留=${JSON.stringify(keptBefore)}`);
A.ok('★R-01 自检日志目录数有界（不随运行次数无限堆积）', logsAfter.length <= 2,
  `更新后目录数=${logsAfter.length} ${JSON.stringify(logsAfter)}`);
/* 非空洞性：诱饵目录的 mtime 必须**比本次运行目录更晚**（否则「历史日志未误导」的结论是空洞的
   —— 旧实现按 mtime 取最新时本就只会取到本次目录，诱饵毫无鉴别力）。 */
const currentMtime = currentDir && fs.existsSync(currentDir) ? fs.statSync(currentDir).mtimeMs : null;
A.ok('★R-01 诱饵确实具备鉴别力（其 mtime 比本次运行目录更晚 ⇒ 旧的「按 mtime 猜」实现会被骗）',
  currentMtime !== null && decoyBefore > currentMtime,
  `诱饵 mtime=${new Date(decoyBefore).toISOString()} 本次目录 mtime=${currentMtime === null ? '(缺失)' : new Date(currentMtime).toISOString()}`);
A.ok('★R-01 诱饵目录本身也被清理（不可能再被任何后续排查读到）',
  !fs.existsSync(decoyDir), fs.existsSync(decoyDir) ? decoyDir : '已删除');
/* 指针完整性：apply-update 记录的 selfCheck 必须与指针所指的那份 summary 一致。
   口径：summary.required 只含**实际执行过**的步骤（自检是「前序失败即停止」）；
   未出现在 summary 里的步骤在 update-log 中应记为 'not-applicable'（「没跑到」），
   而不是 'pass'（「跑过且通过」）—— 两者不可混同。 */
const pointedSummary = currentDir ? readJsonSafe(path.join(currentDir, 'summary.json')) : null;
const pointedStates = pointedSummary && Array.isArray(pointedSummary.required)
  ? Object.fromEntries(pointedSummary.required.map((r) => [String(r.Name).replace(/^\d-/, ''), r.State]))
  : null;
const FOUR = ['purity', 'content', 'capability', 'regression'];
const stateConsistent = !!pointedStates && !!rec?.selfCheck && FOUR.every((k) => {
  if (Object.prototype.hasOwnProperty.call(pointedStates, k)) return pointedStates[k] === rec.selfCheck[k];
  return rec.selfCheck[k] === 'not-applicable';
});
A.ok('★R-01 显式指针所指的那份 summary 与 update-log 记录的 selfCheck 逐项一致（apply-update 定位的是本次运行）',
  stateConsistent,
  `指针 summary=${JSON.stringify(pointedStates)} update-log=${JSON.stringify(rec?.selfCheck)}`);

/* ---- 数据零变化 ---- */
A.ok('★R-01 回退后学习记录逐文件零变化', diff.length === 0,
  diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);
A.ok('★R-01 回退后安装目录版本号未变（仍为原版本）', version !== target, `VERSION=${version}`);

evidence.runs.push({
  label: 'decoy',
  decoyDir, decoyBefore,
  exitCode: r.code, journalPhase: journal?.phase, result: rec?.result, selfCheck: rec?.selfCheck,
  pointer, currentDir, steps: currentSteps.map((s) => ({ name: s.name, exitCode: s.exitCode, hasBody: s.hasBody })),
  leakCount: leakM ? Number(leakM[1]) : null,
  logsBefore, logsAfter, removedBefore, keptBefore, currentMtime, dataDiff: diff, version,
});

/* ---------- 场景二：再跑一次，确认历史目录不堆积、指针随运行推进 ---------- */
console.log('④ 再跑一次（确认历史目录不堆积、指针随运行推进）');
const inst2 = cloneInstall('r01-diag-2', { baseDir: WORK });
const logsBefore2 = listSelfCheckLogDirs(inst2.dir);
const r2 = applyUpdate(fault.zipPath, fault.manifestPath, inst2.dir, { timeoutMs: 120000 });
const pointer2 = readPointer(inst2.dir);
const logsAfter2 = listSelfCheckLogDirs(inst2.dir);
const currentDir2 = pointer2 && pointer2.logDir ? pointer2.logDir : null;
const steps2 = readStepsIn(currentDir2);
const purity2 = steps2.find((s) => s.name === '1-purity');
console.log(`   第二次 exit=${r2.code}；更新前=${JSON.stringify(logsBefore2)} 更新后=${JSON.stringify(logsAfter2)}`);

A.ok('★R-01 第二次自检同样留下可读的失败步骤诊断', !!purity2 && purity2.exitCode === 1 && purity2.hasBody,
  purity2 ? `exit=${purity2.exitCode} hasBody=${purity2.hasBody}` : '日志缺失');
A.ok('★R-01 第二次运行后历史日志目录数仍受控（有界，不堆积）', logsAfter2.length <= 2,
  `更新后目录数=${logsAfter2.length} ${JSON.stringify(logsAfter2)}`);
A.ok('★R-01 第二次运行同样清理了上一次运行留下的日志目录（历史目录不跨运行残留）',
  logsBefore2.length > 0 && logsBefore2.every((d) => !logsAfter2.includes(d)),
  `第二次更新前=${JSON.stringify(logsBefore2)} 更新后=${JSON.stringify(logsAfter2)}`);
A.ok('★R-01 第二次运行的指针指向第二次的日志目录（与第一次不同）',
  !!currentDir2 && fs.existsSync(currentDir2) && currentDir2 !== currentDir,
  `第一次=${currentDir} 第二次=${currentDir2}`);

evidence.runs.push({
  label: 'second',
  exitCode: r2.code, pointer: pointer2, currentDir: currentDir2,
  steps: steps2.map((s) => ({ name: s.name, exitCode: s.exitCode, hasBody: s.hasBody })),
  logsBefore: logsBefore2, logsAfter: logsAfter2,
});

const ev = dumpEvidence('r01-selfcheck-diag.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
