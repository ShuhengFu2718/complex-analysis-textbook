/* qa-release-r06-r07-r10-boundary.mjs —— ○R-06 成品 zip 禁入清单 ＋ ○R-07 C# 安装器三态 ＋ ○R-10 保护区清单完备性
 *
 * ○R-06  成品 zip 内不含 tools/{apply-update,pack-release,publish,verify-notes,verify-release,version-lib}.ps1、
 *         不含 server/data、不含 .lake、不含运行期状态区（.update-state / .prev）；
 *         且包内**必需**的只读资产齐备。
 * ○R-07  C# 安装器在 安装 / 升级 / 卸载 三态下对数据目录的处理。
 * ○R-10  `server\data` 保护区清单完备性：数据目录内任一文件都落在保护区判定内；
 *         且「漏登记类型」能被用例检出（用例自身具备检出能力）。
 *
 * 隔离约定：一切写入目标都在 LANE_ROOT（工位）之下；真实仓库只读。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { listZipEntries } from './_relutil.mjs';
import {
  WS, BUILD_DIR, WORK_DIR, LOCAL_INSTALL, REGISTRY_JSON,
  bumpVersion, nextUnreleasedVersion, packRelease, ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'r06-r07-r10-boundary');

/* ============================================================
 * ○R-06 成品 zip 禁入清单
 * ============================================================ */
console.log('⓪ 准备：打包成品');
rmrf(WORK); ensureDir(WORK);
ensureDir(path.join(WORK, 'empty-source-data'));
const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let pkgZip = null;
try {
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-240).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
} finally { bump.restore(); }
if (!fs.existsSync(pkgZip)) { console.error('成品包缺失'); A.finish(); }

console.log('① R-06 成品 zip 禁入清单扫描');
const { entries, error } = listZipEntries(pkgZip);
A.ok('○R-06 成品 zip 可枚举', !error && entries.length > 0, error ? String(error).slice(0, 200) : `${entries.length} 条目`);

const norm = entries.map((e) => e.replace(/\\/g, '/').replace(/^\//, ''));
const FORBIDDEN_TOOLS = [
  'tools/apply-update.ps1', 'tools/pack-release.ps1', 'tools/publish.ps1',
  'tools/verify-notes.mjs', 'tools/verify-release.mjs', 'tools/version-lib.ps1',
];
for (const f of FORBIDDEN_TOOLS) {
  const hit = norm.filter((e) => e.toLowerCase() === f.toLowerCase());
  A.ok(`○R-06 成品 zip 不含 ${f}`, hit.length === 0, hit.join(','));
}
const dataHits = norm.filter((e) => e === 'server/data' || e.startsWith('server/data/'));
A.ok('○R-06 成品 zip 不含 server/data（路径数 = 0）', dataHits.length === 0,
  dataHits.length ? `${dataHits.length} 条：${dataHits.slice(0, 3).join(',')}` : '0 条');
const lakeHits = norm.filter((e) => /(^|\/)\.lake(\/|$)/.test(e) || e.endsWith('/.lake') || e === '.lake');
A.ok('○R-06 成品 zip 不含 .lake 缓存区', lakeHits.length === 0,
  lakeHits.length ? `${lakeHits.length} 条：${lakeHits.slice(0, 3).join(',')}` : '0 条');
const stateHits = norm.filter((e) => e === '.update-state' || e.startsWith('.update-state/') || /(^|\/)\.prev(\/|$)/.test(e));
A.ok('○R-06 成品 zip 不含运行期状态区（.update-state / .prev）', stateHits.length === 0,
  stateHits.length ? `${stateHits.length} 条` : '0 条');
const REQUIRED_IN_PKG = [
  'tools/verify-purity.mjs', 'tools/verify-content.mjs', 'tools/checksums.ps1',
  'tools/selfcheck.ps1', 'tools/purity-lexicon.mjs', 'release/registry.json', 'VERSION',
];
for (const f of REQUIRED_IN_PKG) {
  A.ok(`○R-06 成品 zip 含必需只读资产 ${f}`, norm.some((e) => e.toLowerCase() === f.toLowerCase()), '');
}

/* ============================================================
 * ○R-10 server\data 保护区清单完备性
 * ============================================================ */
console.log('② R-10 server/data 保护区清单完备性');
const registry = readJsonSafe(REGISTRY_JSON);
const patterns = (registry?.updReg02?.protectedPaths) || [];
A.ok('○R-10 登记清单存在且含 updReg02.protectedPaths', Array.isArray(patterns) && patterns.length > 0,
  `patterns=${patterns.join(',')}`);

function registered(rel) {
  for (const p of patterns) {
    const pat = String(p).replace(/\\/g, '/').replace(/^\//, '');
    if (pat.endsWith('/')) { if (rel.startsWith(pat)) return true; continue; }
    if (pat.includes('*')) {
      const re = new RegExp('^' + pat.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
      if (re.test(rel)) return true;
      continue;
    }
    if (rel === pat) return true;
  }
  return false;
}
function builtinProtected(relFromInstallRoot) {
  const rel = relFromInstallRoot.replace(/\\/g, '/');
  return rel === 'server/data' || rel.startsWith('server/data/');
}

const dataRoot = path.join(LOCAL_INSTALL, 'server', 'data');
const dataFiles = [];
const dataDirs = [];
(function walk(d, rel) {
  if (!fs.existsSync(d)) return;
  for (const it of fs.readdirSync(d, { withFileTypes: true })) {
    const full = path.join(d, it.name);
    const r = rel ? rel + '/' + it.name : it.name;
    if (it.isDirectory()) { dataDirs.push(r); walk(full, r); }
    else if (it.isFile()) dataFiles.push(r);
  }
})(dataRoot, '');
console.log(`   数据目录：${dataDirs.length} 个子目录 / ${dataFiles.length} 个文件`);

const unregistered = dataFiles.filter((f) => !registered(f));
A.ok('○R-10 数据目录内任一文件都落在登记的保护区判定内', unregistered.length === 0,
  unregistered.length ? `${unregistered.length} 个未登记：${unregistered.slice(0, 8).join(', ')}` : `${dataFiles.length} 个文件全部已登记`);

const notBuiltin = dataFiles.filter((f) => !builtinProtected('server/data/' + f));
A.ok('○R-10 数据目录内任一文件都落在内置兜底判定（server/data 前缀）内', notBuiltin.length === 0,
  notBuiltin.length ? notBuiltin.slice(0, 8).join(', ') : `${dataFiles.length} 个文件全部被内置规则覆盖`);

/* 用例有效性自检：造一个「未登记的新数据文件类型」，检查完备性判定能把它检出 */
const SYNTH = 'answers-archive-2026.json';
A.ok('○R-10 完备性判定具备检出能力（合成未登记类型能被检出）', registered(SYNTH) === false,
  `synthetic=${SYNTH} registered=${registered(SYNTH)}`);
A.ok('○R-10 合成的新数据类型仍被内置兜底规则保护（不会因漏登记而失去保护）',
  builtinProtected('server/data/' + SYNTH) === true, '');

const unmatchedPatterns = patterns.filter((p) => {
  const pat = String(p).replace(/\\/g, '/').replace(/^\//, '');
  if (pat.endsWith('/')) {
    const dirName = pat.replace(/\/$/, '');
    return !dataDirs.includes(dirName) && !dataFiles.some((f) => f.startsWith(pat));
  }
  if (pat.includes('*')) {
    if (dataFiles.some((f) => registered(f))) return false;
    const prefix = pat.split('*')[0];
    return !dataFiles.some((f) => f === prefix) && !dataDirs.some((d) => d === prefix);
  }
  return !dataFiles.includes(pat);
});
A.ok('○R-10 登记的每条保护模式都能在真实数据目录里对应到实际类型（无空登记）', unmatchedPatterns.length === 0,
  unmatchedPatterns.join(', '));

/* ============================================================
 * ○R-07 C# 安装器三态的数据目录处理
 * ============================================================ */
console.log('③ R-07 C# 安装器三态的数据目录处理（静态判定）');
const read = (rel) => {
  const p = path.join(REPO, rel);
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
};
const cs = read('winapp_build/installer/CourseAppInstaller.cs');
const stageInstaller = read('winapp_build/stage-installer.ps1');
const stagePayload = read('winapp_build/stage-payload-v16.ps1');
const pathsJs = read('winapp_build/main-src/lib/paths.js');
const envBuilder = read('winapp_build/main-src/lib/env-builder.js');
const adaptPayload = read('winapp_build/adapt-payload-manifest.ps1');

A.ok('○R-07 能读到 C# 安装器源码 CourseAppInstaller.cs', cs.length > 1000, `长度 ${cs.length}`);
A.ok('○R-07 能读到 stage-installer.ps1', stageInstaller.length > 200, `长度 ${stageInstaller.length}`);
A.ok('○R-07 能读到 stage-payload-v16.ps1', stagePayload.length > 200, `长度 ${stagePayload.length}`);

/* 桌面形态的学习数据落位 */
A.ok('○R-07 桌面外壳把学习数据落在 payload/user-data（paths.js）',
  /userDataDir\s*=\s*payloadWritable[\s\S]{0,120}join\(payloadRoot,\s*'user-data'\)/.test(pathsJs),
  pathsJs.split(/\r?\n/).filter((l) => /user-data/.test(l)).slice(0, 2).join(' | ').slice(0, 160));
A.ok('○R-07 后端通过 C5_DATA_DIR 指向该目录（env-builder.js）',
  /C5_DATA_DIR\s*=\s*paths\.userDataDir/.test(envBuilder),
  envBuilder.split(/\r?\n/).filter((l) => /C5_DATA_DIR/.test(l)).slice(0, 2).join(' | ').slice(0, 160));
A.ok('○R-07 桌面形态的学习数据落位不是 server/data（两者是不同的产品形态）',
  /C5_DATA_DIR\s*=\s*paths\.userDataDir/.test(envBuilder) && !/C5_DATA_DIR\s*=\s*[^;]*server[\\/]data/.test(envBuilder), '');

/* 安装 / 升级态。勘误（REL-4）：原切片以 UninstallCore 为终点，但源码里 UninstallCore
   声明在 InstallCore **之前** ⇒ 切片恒为空（「含同长度跳过 = false」即此伪影）。
   改以 InstallCore 之后的下一个成员（KillRunningApp）为终点。 */
const installCore = cs.slice(cs.indexOf('internal static void InstallCore'), cs.indexOf('private static void KillRunningApp'));
A.ok('○R-07 发行载荷里的数据目录是空目录（stage-payload-v16.ps1 创建 user-data 空目录）',
  /New-Item\s+-ItemType\s+Directory[^\n]*user-data/i.test(stagePayload),
  stagePayload.split(/\r?\n/).filter((l) => /user-data/.test(l)).slice(0, 2).join(' | ').slice(0, 160));
A.ok('○R-07 载荷清单把 webapp/server/data 登记为「不校验」目录（说明它是运行期数据目录）',
  /webapp\/server\/data/.test(adaptPayload), '');
const hasLengthSkip = /dstInfo\.Length\s*==\s*srcInfo\.Length/.test(installCore);
const hasDataDirExemption = /user-data|server[\\/]data|userData/i.test(installCore);
console.log(`   InstallCore 含同长度跳过 = ${hasLengthSkip}；含数据目录豁免 = ${hasDataDirExemption}`);
A.ok('○R-07 安装 / 升级路径对数据目录有**显式**保护（按数据目录豁免覆盖，而非只靠「源端为空」）',
  hasDataDirExemption,
  hasDataDirExemption ? '' : 'InstallCore 只按「同长度即跳过」判定，不区分数据目录；若发行载荷内出现非空数据目录，升级会覆盖既有学习记录');

/* 卸载态 */
const uninstallCore = cs.slice(cs.indexOf('internal static bool UninstallCore'));
A.ok('○R-07 卸载核心会删除整个安装目录（含数据目录）',
  /Directory\.Delete\(installDir,\s*true\)/.test(uninstallCore), '');
A.ok('○R-07 卸载确认文案明确告知「学习数据将保留至 %APPDATA%」（v1.6.1 起不再「一并删除」）',
  /学习数据/.test(cs) && /保留至/.test(cs) && !/一并删除/.test(cs),
  cs.split(/\r?\n/).filter((l) => /学习数据/.test(l)).slice(0, 2).join(' | ').slice(0, 200));
A.ok('○R-07 安装包交付说明同样告知「学习数据自动保留至 uninstall-kept-<时间戳>」',
  /学习数据/.test(stageInstaller) && /uninstall-kept-/.test(stageInstaller),
  stageInstaller.split(/\r?\n/).filter((l) => /学习数据/.test(l)).slice(0, 2).join(' | ').slice(0, 200));
/* v1.6.1 / REL-4：卸载前把 payload\user-data 迁出至 %APPDATA%\PhysicalMathCourse\uninstall-kept-<ts>；
   迁移失败退化为就地保留（keepInPlace，删除阶段跳过该子树）。 */
A.ok('○R-07 卸载态保留学习记录（迁出保留 + 就地保留双路径，均不误删）',
  /PreserveUserData/.test(uninstallCore) && /uninstall-kept-/.test(cs) && /keepInPlace/.test(cs)
    && /IsUnderUserData/.test(uninstallCore),
  'PreserveUserData=' + /PreserveUserData/.test(uninstallCore)
    + ' uninstall-kept-=' + /uninstall-kept-/.test(cs)
    + ' keepInPlace=' + /keepInPlace/.test(cs)
    + ' IsUnderUserData=' + /IsUnderUserData/.test(uninstallCore));

const ev = dumpEvidence('r06-r07-r10-boundary.json', {
  round: '03', lane: 'release', test: 'r06-r07-r10-boundary', target,
  r06: { zip: pkgZip, entryCount: entries.length, forbiddenTools: FORBIDDEN_TOOLS, dataHits, lakeHits, stateHits, requiredInPkg: REQUIRED_IN_PKG },
  r07: { hasLengthSkip, hasDataDirExemption, uninstallDeletesWholeInstallDir: /Directory\.Delete\(installDir,\s*true\)/.test(uninstallCore) },
  r10: { registryPatterns: patterns, dataFileCount: dataFiles.length, dataDirCount: dataDirs.length, unregistered, unmatchedPatterns },
});
console.log(`   证据：${ev}`);
A.finish();
