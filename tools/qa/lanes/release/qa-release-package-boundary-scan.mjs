/* qa-release-package-boundary-scan.mjs —— 成品包禁入清单静态扫描（○R-07）＋ server\data 保护区清单完备性（○R-11）
 *
 * ○R-07  成品 zip 的「禁入清单」静态扫描
 *         成品 zip 内不含 tools/{apply-update,pack-release,publish,verify-notes,verify-release,version-lib}.ps1、
 *         不含 server/data、不含 .lake
 * ○R-11  server\data 保护区清单完备性
 *         数据目录内任一文件都落在保护区判定内；漏登记类型能被用例检出
 *
 * 用法：node qa-release-package-boundary-scan.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { listZipEntries, fileSha256 } from './_relutil.mjs';
import {
  WS, BUILD_DIR, WORK_DIR, LOCAL_INSTALL, REGISTRY_JSON,
  bumpVersion, nextUnreleasedVersion, packRelease, ensureDir, rmrf, readJsonSafe,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'package-boundary-scan');

/* ---------- 准备一个成品包 ---------- */
console.log('⓪ 准备：打包成品');
rmrf(WORK); ensureDir(WORK);
const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let pkgZip = null;
try {
  ensureDir(path.join(WORK, 'empty-source-data'));
  const rp = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('打包成功', rp.code === 0, `code=${rp.code} ${rp.combined.slice(-240).replace(/\s+/g, ' ')}`);
  pkgZip = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
} finally { bump.restore(); }
if (!fs.existsSync(pkgZip)) { console.error('成品包缺失'); A.finish(); }

/* ================= R-07 成品 zip 禁入清单静态扫描 ================= */
console.log('① R-07 成品 zip 禁入清单扫描');
const { entries, error } = listZipEntries(pkgZip);
A.ok('成品 zip 可枚举', !error && entries.length > 0, error ? String(error).slice(0, 200) : `${entries.length} 条目`);

const norm = entries.map(e => e.replace(/\\/g, '/').replace(/^\//, ''));
const FORBIDDEN_TOOLS = [
  'tools/apply-update.ps1', 'tools/pack-release.ps1', 'tools/publish.ps1',
  'tools/verify-notes.mjs', 'tools/verify-release.mjs', 'tools/version-lib.ps1',
];
for (const f of FORBIDDEN_TOOLS) {
  const hit = norm.filter(e => e.toLowerCase() === f.toLowerCase());
  A.ok(`R-07 成品 zip 不含 ${f}`, hit.length === 0, hit.join(','));
}
const dataHits = norm.filter(e => e === 'server/data' || e.startsWith('server/data/'));
A.ok('R-07 成品 zip 不含 server/data（路径数 = 0）', dataHits.length === 0,
  dataHits.length ? `${dataHits.length} 条：${dataHits.slice(0, 3).join(',')}` : '0 条');
const lakeHits = norm.filter(e => /(^|\/)\.lake(\/|$)/.test(e) || e.endsWith('/.lake') || e === '.lake');
A.ok('R-07 成品 zip 不含 .lake 缓存区', lakeHits.length === 0,
  lakeHits.length ? `${lakeHits.length} 条：${lakeHits.slice(0, 3).join(',')}` : '0 条');
const stateHits = norm.filter(e => e === '.update-state' || e.startsWith('.update-state/') || /(^|\/)\.prev(\/|$)/.test(e));
A.ok('R-07 成品 zip 不含运行期状态区（.update-state / .prev）', stateHits.length === 0,
  stateHits.length ? `${stateHits.length} 条：${stateHits.slice(0, 3).join(',')}` : '0 条');
/* 包内**必须**含的只读资产 */
const REQUIRED_IN_PKG = [
  'tools/verify-purity.mjs', 'tools/verify-content.mjs', 'tools/checksums.ps1',
  'tools/selfcheck.ps1', 'tools/purity-lexicon.mjs', 'release/registry.json', 'VERSION',
];
for (const f of REQUIRED_IN_PKG) {
  A.ok(`R-07 成品 zip 含必需只读资产 ${f}`, norm.some(e => e.toLowerCase() === f.toLowerCase()), '');
}

/* ================= R-11 server\data 保护区清单完备性 ================= */
console.log('② R-11 server/data 保护区清单完备性');
const registry = readJsonSafe(REGISTRY_JSON);
const patterns = (registry?.updReg02?.protectedPaths) || [];
A.ok('R-11 登记清单存在且含 updReg02.protectedPaths', Array.isArray(patterns) && patterns.length > 0,
  `patterns=${patterns.join(',')}`);

/** 把登记模式（相对 server/data）套用到某个相对路径上 */
function registered(rel) {
  for (const p of patterns) {
    const pat = String(p).replace(/\\/g, '/').replace(/^\//, '');
    if (pat.endsWith('/')) { if (rel.startsWith(pat)) return true; continue; }
    if (pat.includes('*')) {
      const re = new RegExp('^' + pat.split('*').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
      if (re.test(rel)) return true;
      continue;
    }
    if (rel === pat) return true;
  }
  return false;
}
/** 内置兜底规则（apply-update.ps1 Get-PathClass）：server/data 前缀一律 Protected */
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

const unregistered = dataFiles.filter(f => !registered(f));
A.ok('R-11 数据目录内任一文件都落在登记的保护区判定内', unregistered.length === 0,
  unregistered.length ? `${unregistered.length} 个未登记：${unregistered.slice(0, 8).join(', ')}` : `${dataFiles.length} 个文件全部已登记`);

const notBuiltin = dataFiles.filter(f => !builtinProtected('server/data/' + f));
A.ok('R-11 数据目录内任一文件都落在内置兜底判定（server/data 前缀）内', notBuiltin.length === 0,
  notBuiltin.length ? notBuiltin.slice(0, 8).join(', ') : `${dataFiles.length} 个文件全部被内置规则覆盖`);

/* 用例有效性自检：造一个「未登记的新数据文件类型」，检查完备性判定能把它检出 */
const SYNTH = 'answers-archive-2026.json';
A.ok('R-11 完备性判定具备检出能力（合成未登记类型能被检出）',
  registered(SYNTH) === false,
  `synthetic=${SYNTH} registered=${registered(SYNTH)}`);
A.ok('R-11 合成的新数据类型仍被内置兜底规则保护（不会因漏登记而失去保护）',
  builtinProtected('server/data/' + SYNTH) === true, '');

/* 登记清单里每条模式本身都应能对应到实际数据（避免登记了不存在的类型）
   口径：
     · 目录模式（learners/）—— 对应目录存在即可（目录内可以暂时没有文件）
     · 精确文件名 —— 该文件存在
     · 通配模式（local-learner.json.corrupt-*）—— 或有实例，或其前缀对应的类型存在
       （隔离副本类登记按需产生，不要求当前就有实例） */
const unmatchedPatterns = patterns.filter(p => {
  const pat = String(p).replace(/\\/g, '/').replace(/^\//, '');
  if (pat.endsWith('/')) {
    const dirName = pat.replace(/\/$/, '');
    return !dataDirs.includes(dirName) && !dataFiles.some(f => f.startsWith(pat));
  }
  if (pat.includes('*')) {
    if (dataFiles.some(f => registered(f))) return false;
    const prefix = pat.split('*')[0];
    return !dataFiles.some(f => f === prefix) && !dataDirs.some(d => d === prefix);
  }
  return !dataFiles.includes(pat);
});
A.ok('R-11 登记的每条保护模式都能在真实数据目录里对应到实际类型（无空登记）', unmatchedPatterns.length === 0,
  unmatchedPatterns.join(', '));

const evidence = {
  round: '02', lane: 'release', test: 'package-boundary-scan', target,
  zip: pkgZip, entryCount: entries.length,
  forbiddenTools: FORBIDDEN_TOOLS, dataHits, lakeHits, stateHits,
  registryPatterns: patterns, dataFileCount: dataFiles.length, dataDirCount: dataDirs.length,
  unregistered, unmatchedPatterns,
};
const ev = dumpEvidence('package-boundary-scan.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
