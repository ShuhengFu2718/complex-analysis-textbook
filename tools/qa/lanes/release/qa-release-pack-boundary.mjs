/* qa-release-pack-boundary.mjs —— 打包边界与幂等性
 *
 * 覆盖三组判据（ideas.md「发行」段）：
 *   (a) 源含 server\data 时必须拒绝打包，错误码 E_SOURCE_DATA_DIRTY；且不得产出发布包、不得改版本记录
 *   (b) 源干净时打包成功；产物内 server\data 路径数必须为 0（.lake / .update-state 同理）
 *   (c) 连续两次打包产出一致（清单条目逐条一致 = 内容等价）
 *
 * 全部打包动作在工位（LANE_ROOT）内进行：
 *   - 打包脚本按自身位置解析仓库根（tools/update/.. → ..），工位副本的"仓库根"就是工位根，
 *     因此产物只落在 tmp\qa-harness\01\release\work\ 之下。
 *   - 真实仓库的 Channal_5_Windows\server\data 只读，不参与任何写入。
 *
 * 用法：node qa-release-pack-boundary.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { runPs, runPsInline, listZipEntries, parseManifest, fileSha256, psq, dirFingerprint, diffFingerprints } from './_relutil.mjs';

/** 比较两个 zip 的条目时间戳，定位字节级差异的来源 */
function compareZipTimestamps(a, b) {
  const code =
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; ` +
    `$x=[System.IO.Compression.ZipFile]::OpenRead('${psq(a)}'); ` +
    `$y=[System.IO.Compression.ZipFile]::OpenRead('${psq(b)}'); ` +
    `$m=@{}; foreach($e in $x.Entries){ $m[$e.FullName]=[string]$e.LastWriteTime }; ` +
    `$n=@{}; foreach($e in $y.Entries){ $n[$e.FullName]=[string]$e.LastWriteTime }; ` +
    `$d=0; $s=@(); foreach($k in $m.Keys){ if($m[$k] -ne $n[$k]){ $d++; if($s.Count -lt 6){ $s += ($k + ' [' + $m[$k] + ' vs ' + $n[$k] + ']') } } }; ` +
    `Write-Host ('__TS__' + $d + '/' + $m.Count + ' ' + ($s -join ' ; ')); ` +
    `$x.Dispose(); $y.Dispose();`;
  const r = runPsInline(code, { timeoutMs: 600000 });
  const mm = /__TS__(\d+)\/(\d+)\s*(.*)/.exec(r.stdout || '');
  return {
    diffCount: mm ? Number(mm[1]) : -1,
    total: mm ? Number(mm[2]) : -1,
    samples: mm && mm[3] ? mm[3].split(' ; ') : [],
  };
}

const A = makeAsserter();

const WORK = path.join(LANE_ROOT, 'work', 'pack-boundary');
const PACK = path.join(LANE_ROOT, 'tools', 'update', 'pack-release.ps1');
const CHECKSUMS = path.join(LANE_ROOT, 'tools', 'update', 'checksums.ps1');
const VERSION_FILE = path.join(LANE_ROOT, 'VERSION');
const VERSIONS_JSON = path.join(LANE_ROOT, 'release', 'versions.json');

const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* ignore */ } };

console.log('⓪ 准备');
rmrf(WORK);
fs.mkdirSync(WORK, { recursive: true });
const emptyData = path.join(WORK, 'empty-source-data');
fs.mkdirSync(emptyData, { recursive: true });

/* 被测版本必须**高于台账中最后已发布版本**（QA-01-release-004 修复后版本单调性校验恢复生效：
   再次打包已发布版本会被 E_VERSION_CONFLICT 正确拒绝 —— 那正是我们期望的门禁行为）。
   因此这里把工位内的 VERSION（工位副本，改它不碰真实仓库）抬到「最后已发布版本 +1」，
   用它跑「干净源应成功 / 连续两次应一致」的正向场景；
   脏源场景同样用该版本，否则会先被版本闸门拦下，测不到 E_SOURCE_DATA_DIRTY 这条边界。
   断言本身未放宽：脏源仍必须被拒且报 E_SOURCE_DATA_DIRTY，干净源仍必须成功。 */
const currentVersion = fs.readFileSync(VERSION_FILE, 'utf8').trim();
const bumpVersion = (v, bump) => {
  const p = String(v).split('.').map(n => parseInt(n, 10) || 0);
  while (p.length < 3) p.push(0);
  p[p.length - 1] += bump;
  return p.join('.');
};
let latestReleased = '0.0.0';
try {
  const doc = JSON.parse(fs.readFileSync(VERSIONS_JSON, 'utf8'));
  for (const item of Array.isArray(doc.versions) ? doc.versions : []) {
    if (item && item.status === '已发布' && /^\d+\.\d+\.\d+$/.test(String(item.version))) latestReleased = String(item.version);
  }
} catch { /* 台账不可读时以当前 VERSION 为基线 */ }
const version = /^\d+\.\d+\.\d+$/.test(currentVersion) && currentVersion > latestReleased
  ? currentVersion
  : bumpVersion(latestReleased, 1);
/* 打包还需要该版本的更新说明（pack-release.ps1 的 E_NOTES_MISSING 门禁）：
   用台账最后已发布版本的说明做模板、替换版本号，在**工位内**生成一份（工位的 release/ 是副本，不碰真实仓库）。 */
const NOTES_DIR = path.join(LANE_ROOT, 'release', 'notes');
const notePath = path.join(NOTES_DIR, `v${version}.md`);
let noteCreated = false;
try {
  const baseNote = path.join(NOTES_DIR, `v${latestReleased}.md`);
  const text = fs.readFileSync(baseNote, 'utf8').replace(new RegExp(latestReleased, 'g'), version);
  fs.writeFileSync(notePath, text, 'utf8');
  noteCreated = true;
} catch { /* 说明模板不可用时让打包自己报 E_NOTES_MISSING */ }
fs.writeFileSync(VERSION_FILE, version, 'utf8');
const zipName = `Channel5-Local-v${version}.zip`;
console.log(`   被测版本 ${version}（台账最后已发布 ${latestReleased}；工位内 VERSION 已抬到未被发布的版本）`);
console.log(`   工位 ${LANE_ROOT}`);
/* 收尾恢复工位事实源：VERSION 与临时说明文件（否则后续用例会以被抬高的版本为基线） */
const restoreLaneFacts = () => {
  try { fs.writeFileSync(VERSION_FILE, currentVersion + '\n', 'utf8'); } catch { /* ignore */ }
  if (noteCreated) { try { fs.rmSync(notePath, { force: true }); } catch { /* ignore */ } }
};

// 源数据区指纹：打包全过程（含失败路径）都不得改动它
const sourceDataDir = path.join(LANE_ROOT, 'Channal_5_Windows', 'server', 'data');
const sourceBefore = dirFingerprint(sourceDataDir);

/* ---------------- (a) 脏源必须被拒绝 ---------------- */
console.log('① (a) 源含 server\\data → 必须拒绝');
const dirtyOut = path.join(WORK, 'dirty');
/* 构造「脏」的源数据目录并显式指给打包脚本（-SourceDataDir 覆盖源数据目录，仅用于非空判定）。
   不能依赖 appRoot\server\data 本身 —— 泳道工位的 appRoot 是**副本**且刻意不带学习数据
   （真实仓库里那份是开发者的学习记录，绝不能参与打包测试）。 */
const dirtyData = path.join(WORK, 'dirty-source-data');
fs.mkdirSync(dirtyData, { recursive: true });
fs.writeFileSync(path.join(dirtyData, 'local-learner.json'), JSON.stringify({ id: 'synthetic-dirty' }), 'utf8');
const versionsBefore = fileSha256(VERSIONS_JSON);
const r1 = runPs(PACK, ['-OutDir', dirtyOut, '-SourceDataDir', dirtyData], { cwd: LANE_ROOT, timeoutMs: 900000 });
const dirtyZip = path.join(dirtyOut, zipName);
A.ok('脏源打包被拒绝（退出码非 0）', r1.code !== 0, `code=${r1.code}`);
A.ok('拒绝原因可定位到错误码 E_SOURCE_DATA_DIRTY', /E_SOURCE_DATA_DIRTY/.test(r1.combined),
  (r1.combined.match(/E_[A-Z_]+/g) || []).join(','));
A.ok('pack-release 未用泛化 E_BOUNDARY_VIOLATION 掩盖具体子码',
  !/E_BOUNDARY_VIOLATION: 发行目录生成失败/.test(r1.combined),
  /E_BOUNDARY_VIOLATION: 发行目录生成失败/.test(r1.combined) ? '顶层错误码被泛化' : '');
A.ok('脏源未产出发布包', !fs.existsSync(dirtyZip), dirtyZip);
A.ok('脏源未产出校验值清单', !fs.existsSync(path.join(dirtyOut, 'checksums.sha256')));
A.ok('脏源未改写版本记录 release/versions.json', fileSha256(VERSIONS_JSON) === versionsBefore);
A.ok('脏源失败后未遗留半成品发行目录（pack-release.ps1 头注声明"清理半成品"）',
  !fs.existsSync(path.join(dirtyOut, 'stage')),
  fs.existsSync(path.join(dirtyOut, 'stage')) ? '遗留空 build\\stage 目录' : '');

/* ---------------- (b) 干净源打包成功 + 边界 ---------------- */
console.log('② (b) 源干净 → 打包成功且产物零数据区');
const cleanOut1 = path.join(WORK, 'clean1');
const r2 = runPs(PACK, ['-OutDir', cleanOut1, '-SourceDataDir', emptyData], { cwd: LANE_ROOT, timeoutMs: 900000 });
A.ok('干净源打包成功（退出码 0）', r2.code === 0, `code=${r2.code}`);
const zip1 = path.join(cleanOut1, zipName);
const manifest1 = path.join(cleanOut1, 'checksums.sha256');
A.ok('产出发布包', fs.existsSync(zip1), zip1);
A.ok('产出校验值清单', fs.existsSync(manifest1), manifest1);

if (fs.existsSync(zip1)) {
  const z1 = listZipEntries(zip1);
  const dataPaths = z1.entries.filter(e => /^server\/data(\/|$)/i.test(e));
  const lakePaths = z1.entries.filter(e => /(^|\/)\.lake(\/|$)/i.test(e) || /(^|\/)\.lake\.lock$/i.test(e));
  const statePaths = z1.entries.filter(e => /(^|\/)\.update-state(\/|$)/i.test(e));
  A.ok('产物 zip 内 server/data 路径数为 0', dataPaths.length === 0, `data=${dataPaths.length} ${dataPaths.slice(0, 3).join(',')}`);
  A.ok('产物 zip 内 .lake 缓存路径数为 0', lakePaths.length === 0, `lake=${lakePaths.length} ${lakePaths.slice(0, 3).join(',')}`);
  A.ok('产物 zip 内 .update-state 路径数为 0', statePaths.length === 0, `state=${statePaths.length}`);
  A.ok('产物 zip 条目数 > 100（确有内容）', z1.entries.length > 100, `entries=${z1.entries.length}`);

  // 独立复核：不用打包脚本自带的复核，另起一次 checksums.ps1
  const rv = runPs(CHECKSUMS, ['-Action', 'Verify', '-Target', zip1, '-Manifest', manifest1], { timeoutMs: 600000 });
  A.ok('独立复核：zip 与清单一致', rv.code === 0, `code=${rv.code} ${rv.combined.slice(-160).replace(/\s+/g, ' ')}`);

  // 边界报告
  const reportDir = path.join(cleanOut1, 'reports');
  const reports = fs.existsSync(reportDir) ? fs.readdirSync(reportDir).filter(f => f.startsWith('boundary-')) : [];
  A.ok('产出边界扫描报告', reports.length > 0, reports.join(','));
  if (reports.length) {
    const rep = JSON.parse(fs.readFileSync(path.join(reportDir, reports[0]), 'utf8').replace(/^﻿/, ''));
    A.ok('边界报告 serverDataPaths = 0', rep.serverDataPaths === 0, `serverDataPaths=${rep.serverDataPaths}`);
    A.ok('边界报告 lakePaths = 0', rep.lakePaths === 0, `lakePaths=${rep.lakePaths}`);
    A.ok('边界报告 runtimeStatePaths = 0', rep.runtimeStatePaths === 0, `runtimeStatePaths=${rep.runtimeStatePaths}`);
    A.ok('边界报告六类内容齐备', Array.isArray(rep.missingCategories) && rep.missingCategories.length === 0,
      JSON.stringify(rep.missingCategories));
    A.ok('边界报告离线依赖齐备', Array.isArray(rep.missingDependencies) && rep.missingDependencies.length === 0,
      JSON.stringify(rep.missingDependencies));
  }

  // 发行目录（stage）本体同样零数据区
  const stageDir = path.join(cleanOut1, 'stage');
  const stageAll = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(f, r); else stageAll.push(r);
    }
  };
  if (fs.existsSync(stageDir)) {
    walk(stageDir, '');
    A.ok('发行目录内 server/data 路径数为 0', !stageAll.some(p => /^server\/data(\/|$)/i.test(p)),
      stageAll.filter(p => /^server\/data(\/|$)/i.test(p)).length + '');
  }
}

/* ---------------- (c) 连续两次打包一致 ---------------- */
console.log('③ (c) 连续两次打包 → 产出一致');
const cleanOut2 = path.join(WORK, 'clean2');
const r3 = runPs(PACK, ['-OutDir', cleanOut2, '-SourceDataDir', emptyData], { cwd: LANE_ROOT, timeoutMs: 900000 });
A.ok('第二次打包成功（退出码 0）', r3.code === 0, `code=${r3.code}`);
const zip2 = path.join(cleanOut2, zipName);
const manifest2 = path.join(cleanOut2, 'checksums.sha256');
A.ok('第二次打包产出发布包', fs.existsSync(zip2), zip2);

let contentEqual = false, entrySetEqual = false, zipShaEqual = false, m1 = null, m2 = null, sha1 = null, sha2 = null;
let byteDiffCause = null;
if (fs.existsSync(manifest1) && fs.existsSync(manifest2)) {
  m1 = parseManifest(manifest1);
  m2 = parseManifest(manifest2);
  const keys1 = [...m1.keys()].sort();
  const keys2 = [...m2.keys()].sort();
  entrySetEqual = keys1.length === keys2.length && keys1.every((k, i) => k === keys2[i]);
  contentEqual = entrySetEqual && keys1.every(k => m1.get(k) === m2.get(k));
  A.ok('两次打包的文件集合一致', entrySetEqual, `n1=${m1.size} n2=${m2.size}`);
  A.ok('两次打包逐文件内容一致（清单摘要逐条比对）', contentEqual,
    contentEqual ? `${m1.size} 个条目全等` : '存在差异');
  const diff = entrySetEqual ? keys1.filter(k => m1.get(k) !== m2.get(k)) : [];
  if (diff.length) console.log(`   差异条目（前 10）：${diff.slice(0, 10).join(', ')}`);
}
if (fs.existsSync(zip1) && fs.existsSync(zip2)) {
  sha1 = fileSha256(zip1);
  sha2 = fileSha256(zip2);
  zipShaEqual = sha1 === sha2;
  console.log(`   zip sha256 #1 = ${sha1}`);
  console.log(`   zip sha256 #2 = ${sha2}`);
  /* 判据口径：ideas.md 发行段「连续两次打包产出一致」= sha256 相同 **或** 内容等价。
     .NET ZipFile 会把条目 mtime 写进 zip，而 pack-local.ps1 每次运行都会重写
     VERSION / server\edition.json / runtime\放置说明.txt 等少数文件（mtime 变、内容不变），
     故字节级 sha256 天然会变；正确的一致性判据是清单逐条摘要全等。
     这里按任务给定的析取判据断言，并把字节级差异作为可复现性观察记录在证据中。 */
  A.ok('连续两次打包产出一致（zip sha256 相同或内容等价）', zipShaEqual || contentEqual,
    zipShaEqual ? '字节级一致' : `内容等价（清单 ${m1 ? m1.size : '?'} 条全等；zip 字节因条目 mtime 不同而不同）`);
  if (!zipShaEqual) {
    const ts = compareZipTimestamps(zip1, zip2);
    console.log(`   [观察] 两次打包字节级差异来源：${ts.diffCount}/${ts.total} 个条目时间戳不同 —— ${ts.samples.join('; ')}`);
    byteDiffCause = ts;
  }
}

/* 源数据区在整个打包流程（含失败路径）中必须零变化 */
const sourceAfter = dirFingerprint(sourceDataDir);
const sourceDiff = diffFingerprints(sourceBefore, sourceAfter);
A.ok('打包全过程未改动源数据区 Channal_5_Windows/server/data', sourceDiff.length === 0,
  sourceDiff.length ? sourceDiff.slice(0, 5).join('; ') : `${sourceBefore.files.length} 个文件全等`);

const evidence = {
  round: '01', lane: 'release', test: 'pack-boundary',
  version,
  dirty: { exitCode: r1.code, errorCodes: (r1.combined.match(/E_[A-Z_]+/g) || []), producedZip: fs.existsSync(dirtyZip) },
  clean: { exitCode: r2.code, zip: fs.existsSync(zip1) },
  idempotent: {
    exitCode: r3.code,
    manifestEntries1: m1 ? m1.size : null,
    manifestEntries2: m2 ? m2.size : null,
    entrySetEqual, contentEqual, zipShaEqual, zipSha1: sha1, zipSha2: sha2,
    byteDiffCause,
  },
  sourceDataUntouched: { files: sourceBefore.files.length, diff: sourceDiff },
};
const evPath = dumpEvidence('pack-boundary.json', evidence);
console.log(`   证据：${evPath}`);
/* 恢复工位事实源（VERSION 与临时说明文件），避免影响同泳道后续用例 */
restoreLaneFacts();
A.finish();
