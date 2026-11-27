/* qa-release-r02-update-chain.mjs —— ★R-02 带自检的更新链路整体可用性
 *
 * ★R-02  自检四步全绿 ⇒ 带自检的覆盖安装 `result: success`（**不**依赖 `-SkipSelfCheck`）
 *
 * v1.6.1（REL-6）起本用例**预期全绿**：C1/C2 内容清理 + purity 词表豁免维度落地后，
 * 净化门禁（第 1 步）不再恒红，场景 A 从「预期红」翻转为「预期绿」。
 * 本脚本的职责因此是：
 *   ① **场景 A（原样包 + 带自检）预期 success**：依赖 C1/C2 落地 —— 若 1-purity 重新变红，
 *      说明内容清理回归或未合入（产品红，不是用例错）。
 *   ② **证明链条其余环节健康**：把第 1 步替换为恒成功桩（桩打在**包内**，
 *      打包后重算 checksums ⇒ 包校验仍通过），让自检真正跑到第 2/3/4 步，
 *      并逐个注入故障，确认 2/3/4 步的失败**都能被单独定位**（故障注入矩阵仍有效）。
 *   ③ **证明四步全打桩时链路可用**（场景 C）与 ② 共同构成「链路本身可用」的证据面。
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
  applyUpdate, readSelfCheckState, lastUpdateRecord, listSelfCheckLogDirs,
  ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'r02-update-chain');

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

const evidence = { round: '03', lane: 'release', test: 'r02-update-chain', target, scenarios: [] };

/* ---------- 场景 A：原样包 + 带自检（purity 修复后 ⇒ 预期绿） ----------
 * v1.6.1 / REL-6 预期翻转：round-05 时本场景「预期红」（净化门禁在旧内容下失败）。
 * C1/C2 内容清理与 purity 词表豁免维度落地后，净化门禁转绿 ⇒ 带自检的覆盖安装应
 * `result: success`、journal=committed、版本推进、学习记录零变化。
 * **依赖注记**：本翻转以 C1/C2（内容 188 处清理 + 答案面豁免）落地为前提；
 * 若 purity 仍未绿（C1/C2 未合入或回归），场景 A 会重新变红 —— 那是产品红，不是本用例错。
 * 最终验证归 Wave 2（round-06 全量回归）。 */
console.log('② 场景 A：原样包 + 带自检（purity 修复后预期绿；依赖 C1/C2 落地）');
{
  const inst = cloneInstall('r02-a', { baseDir: WORK });
  const before = dirFingerprint(inst.dataDir);
  const r = applyUpdate(pkgZip, pkgManifest, inst.dir, { timeoutMs: 180000 });
  const after = dirFingerprint(inst.dataDir);
  const diff = diffFingerprints(before, after);
  const rec = lastUpdateRecord(inst.dir);
  const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const sc = readSelfCheckState(inst.dir);
  const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();
  const purity = sc.steps.find((s) => s.name === '1-purity');
  const leakM = purity ? /检出\s*(\d+)\s*处/.exec(purity.logText) : null;

  console.log(`   exit=${r.code} journal=${journal?.phase} result=${rec?.result} selfCheck=${JSON.stringify(rec?.selfCheck)}`);
  console.log(`   步骤日志：${sc.steps.map((s) => `${s.name}:exit=${s.exitCode}`).join(' ') || '(无)'}`);
  console.log(`   净化门禁泄漏：${leakM ? leakM[1] : '未知'}`);

  /* R-02 的判据（v1.6.1 起预期绿）：自检四步全绿 ⇒ 带自检的覆盖安装 success 提交 */
  A.ok('★R-02 带自检的覆盖安装以退出码 0 成功（依赖 C1/C2 purity 修复落地）', r.code === 0,
    `code=${r.code}（预期 0；若非 0 且红因是 1-purity，说明 C1/C2 未落地或回归）`);
  A.ok('★R-02 更新日志记录 result=success 且 journal=committed',
    rec?.result === 'success' && journal?.phase === 'committed',
    `result=${rec?.result} phase=${journal?.phase}`);
  A.ok('★R-02 自检四步全部执行且通过（不再是「前序失败即停止」）',
    !!rec?.selfCheck && ['purity', 'content', 'capability', 'regression'].every((k) => rec.selfCheck[k] === 'pass'),
    JSON.stringify(rec?.selfCheck));
  A.ok('★R-02 净化门禁通过且无泄漏（泄漏条数 0 或未出现失败日志）',
    rec?.selfCheck?.purity === 'pass' && !(leakM && Number(leakM[1]) > 0),
    leakM ? `检出 ${leakM[1]} 处（应为 0）` : '无泄漏记录（pass 路径正常）');
  A.ok('★R-02 版本号推进到目标版本', version === target, `VERSION=${version}`);
  A.ok('★R-02 覆盖安装后学习记录逐文件零变化', diff.length === 0,
    diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);

  evidence.scenarios.push({
    label: 'A-原样包（预期绿）', exitCode: r.code, journalPhase: journal?.phase, result: rec?.result,
    selfCheck: rec?.selfCheck, steps: sc.steps.map((s) => ({ name: s.name, exitCode: s.exitCode })),
    leakCount: leakM ? Number(leakM[1]) : null, dataDiff: diff, version,
  });
}

/* ---------- 场景 B：只把第 1 步打桩 ⇒ 验证「红因是否只有净化门禁」 ---------- */
console.log('③ 场景 B：只把第 1 步（净化门禁）打桩为恒成功（其余三步用真实脚本）');
{
  const inst = cloneInstall('r02-b', { baseDir: WORK });
  const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault-b'), [
    { relPath: 'tools/verify-purity.mjs', mode: 'pass' },
  ]);
  const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 300000 });
  const rec = lastUpdateRecord(inst.dir);
  const sc = readSelfCheckState(inst.dir);
  const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();
  console.log(`   exit=${r.code} result=${rec?.result} selfCheck=${JSON.stringify(rec?.selfCheck)}`);
  console.log(`   步骤日志：${sc.steps.map((s) => `${s.name}:exit=${s.exitCode}`).join(' ')}`);

  A.ok('★R-02 第 1 步打桩后自检继续执行到第 2/3/4 步（三步都有步骤日志）',
    ['2-content', '3-capability', '4-regression'].every((n) => sc.steps.some((s) => s.name === n)),
    `步骤日志=${sc.steps.map((s) => s.name).join(',') || '(无)'}`);
  A.ok('★R-02 第 1 步记为 pass（打桩生效）', rec?.selfCheck?.purity === 'pass',
    JSON.stringify(rec?.selfCheck));
  /* 关键判据：**只**把净化门禁打桩掉，其余三步用**真实脚本**全部通过 ⇒
     当前内容下带自检更新链路的**唯一红因就是净化门禁**（R-02 的核心问题）。 */
  A.ok('★R-02 红因唯一：只打桩第 1 步后，第 2/3/4 步（真实脚本）全部通过',
    ['content', 'capability', 'regression'].every((k) => rec?.selfCheck?.[k] === 'pass'),
    JSON.stringify(rec?.selfCheck));
  A.ok('★R-02 红因唯一的推论：只打桩第 1 步后，带自检的覆盖安装即可成功提交',
    r.code === 0 && rec?.result === 'success' && journal?.phase === 'committed' && version === target,
    `exit=${r.code} result=${rec?.result} phase=${journal?.phase} VERSION=${version}`);

  evidence.scenarios.push({
    label: 'B-第1步打桩', exitCode: r.code, result: rec?.result, selfCheck: rec?.selfCheck,
    journalPhase: journal?.phase, version,
    steps: sc.steps.map((s) => ({ name: s.name, exitCode: s.exitCode })),
  });
}

/* ---------- 场景 C：四步全打桩 ⇒ 带自检的覆盖安装必须成功 ---------- */
console.log('④ 场景 C：四步全部打桩为恒成功（模拟「自检四步全绿」）');
{
  const inst = cloneInstall('r02-c', { baseDir: WORK });
  const before = dirFingerprint(inst.dataDir);
  const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault-c'), [
    { relPath: 'tools/verify-purity.mjs', mode: 'pass' },
    { relPath: 'tools/verify-content.mjs', mode: 'pass' },
    { relPath: 'server/verify-api.mjs', mode: 'pass' },
    { relPath: 'server/verify-local.mjs', mode: 'pass' },
  ]);
  const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 300000 });
  const after = dirFingerprint(inst.dataDir);
  const diff = diffFingerprints(before, after);
  const rec = lastUpdateRecord(inst.dir);
  const journal = readJsonSafe(path.join(inst.dir, '.update-state', 'journal.json'));
  const version = fs.readFileSync(path.join(inst.dir, 'VERSION'), 'utf8').trim();
  const sc = readSelfCheckState(inst.dir);
  console.log(`   exit=${r.code} journal=${journal?.phase} result=${rec?.result} VERSION=${version}`);
  console.log(`   selfCheck=${JSON.stringify(rec?.selfCheck)}`);
  console.log(`   步骤日志：${sc.steps.map((s) => `${s.name}:exit=${s.exitCode}`).join(' ')}`);

  A.ok('★R-02 自检四步全绿时带自检的覆盖安装以退出码 0 结束', r.code === 0,
    `code=${r.code} ${(r.combined.match(/E_[A-Z_]+/g) || []).join(',')} ${r.combined.slice(-220).replace(/\s+/g, ' ')}`);
  A.ok('★R-02 自检四步全绿时 update-log 记录 result=success', rec?.result === 'success', `result=${rec?.result}`);
  A.ok('★R-02 自检四步全绿时 journal 阶段为 committed', journal?.phase === 'committed', `phase=${journal?.phase}`);
  A.ok('★R-02 自检四步全绿时 selfCheck 四项全部为 pass',
    !!rec?.selfCheck && ['purity', 'content', 'capability', 'regression'].every((k) => rec.selfCheck[k] === 'pass'),
    JSON.stringify(rec?.selfCheck));
  A.ok('★R-02 自检四步全绿时安装目录版本号推进到目标版本', version === target, `VERSION=${version}`);
  A.ok('★R-02 自检四步全绿时学习记录逐文件零变化', diff.length === 0,
    diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);

  evidence.scenarios.push({
    label: 'C-四步全打桩', exitCode: r.code, journalPhase: journal?.phase, result: rec?.result,
    selfCheck: rec?.selfCheck, version, dataDiff: diff,
    steps: sc.steps.map((s) => ({ name: s.name, exitCode: s.exitCode })),
  });
}

/* ---------- 场景 D：第 2/3/4 步逐个注入故障 ⇒ 失败可被单独定位 ---------- */
console.log('⑤ 场景 D：第 2/3/4 步逐个注入故障（失败可被单独定位）');
{
  const MATRIX = [
    { step: '2-content', stubs: ['tools/verify-purity.mjs'], target: 'tools/verify-content.mjs' },
    { step: '3-capability', stubs: ['tools/verify-purity.mjs', 'tools/verify-content.mjs'], target: 'server/verify-api.mjs' },
    { step: '4-regression', stubs: ['tools/verify-purity.mjs', 'tools/verify-content.mjs', 'server/verify-api.mjs'], target: 'server/verify-local.mjs' },
  ];
  for (const m of MATRIX) {
    const tag = m.step.replace(/[^0-9a-z]/gi, '-');
    const inst = cloneInstall('r02-d-' + tag, { baseDir: WORK });
    const before = dirFingerprint(inst.dataDir);
    const injects = m.stubs.map((relPath) => ({ relPath, mode: 'pass' }));
    injects.push({ relPath: m.target, mode: 'exit1' });
    const fault = makeFaultPackage(pkgZip, path.join(WORK, 'fault-d-' + tag), injects);
    const r = applyUpdate(fault.zipPath, fault.manifestPath, inst.dir, { timeoutMs: 300000 });
    const after = dirFingerprint(inst.dataDir);
    const diff = diffFingerprints(before, after);
    const rec = lastUpdateRecord(inst.dir);
    const sc = readSelfCheckState(inst.dir);
    const stepLog = sc.steps.find((s) => s.name === m.step);
    const key = m.step.replace(/^\d-/, '');
    console.log(`   ${m.step}: exit=${r.code} result=${rec?.result} selfCheck=${JSON.stringify(rec?.selfCheck)}`);
    console.log(`      步骤日志：${sc.steps.map((s) => `${s.name}:exit=${s.exitCode}`).join(' ')}`);

    A.ok(`★R-02 ${m.step} 注入故障时更新以非零码退出`, r.code !== 0, `code=${r.code}`);
    A.ok(`★R-02 ${m.step} 的失败被单独定位（该步记为 fail）`, rec?.selfCheck?.[key] === 'fail',
      JSON.stringify(rec?.selfCheck));
    A.ok(`★R-02 ${m.step} 的失败步骤日志含退出码与正文`,
      !!stepLog && stepLog.exitCode === 1 && stepLog.logText.length > 0,
      stepLog ? `exit=${stepLog.exitCode} 日志长度=${stepLog.logText.length}` : '日志缺失');
    A.ok(`★R-02 ${m.step} 故障时学习记录逐文件零变化`, diff.length === 0,
      diff.length ? diff.slice(0, 6).join('; ') : `${before.files.length} 个文件全等`);

    evidence.scenarios.push({
      label: `D-${m.step}`, exitCode: r.code, result: rec?.result, selfCheck: rec?.selfCheck,
      stepExit: stepLog?.exitCode, dataDiff: diff,
    });
  }
}

const ev = dumpEvidence('r02-update-chain.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
