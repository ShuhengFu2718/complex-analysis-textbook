/* qa-release-reproducible.mjs —— 字节级可复现的持续守卫（★R-03）
 *
 * ★R-03  连续两次打包 sha256 相同（纳入必跑集，防回退）
 *
 * 判据（比 round-01 更严，round-01 的析取口径「sha256 相同**或**内容等价」已不适用）：
 *   ① 两次打包产出的 zip 的 sha256 **逐字节相同**
 *   ② 两次打包产出的 checksums.sha256 除 generated 时间戳行外**逐行相同**
 *   ③ 两个发行目录（stage）的文件集合与逐文件摘要**完全一致**
 *
 * 用法：node qa-release-reproducible.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { fileSha256, dirFingerprint, diffFingerprints } from './_relutil.mjs';
import {
  WS, BUILD_DIR, WORK_DIR,
  bumpVersion, nextUnreleasedVersion, packRelease, ensureDir, rmrf,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'reproducible');
const P2 = path.join(WORK, 'p2');

console.log('⓪ 准备');
rmrf(WORK); ensureDir(WORK); ensureDir(path.join(WORK, 'empty-source-data'));

const target = nextUnreleasedVersion();
const bump = bumpVersion(target);
let r1 = null, r2 = null;
try {
  console.log(`① 第一次打包（输出到工位 build/，产出 build/stage）`);
  r1 = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('第一次打包成功', r1.code === 0, `code=${r1.code} ${r1.combined.slice(-260).replace(/\s+/g, ' ')}`);

  console.log('② 第二次打包（同一份源码，输出到独立目录）');
  r2 = packRelease(P2, { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('第二次打包成功', r2.code === 0, `code=${r2.code} ${r2.combined.slice(-260).replace(/\s+/g, ' ')}`);
} finally { bump.restore(); }

const zip1 = path.join(BUILD_DIR, `Channel5-Local-v${target}.zip`);
const zip2 = path.join(P2, `Channel5-Local-v${target}.zip`);
const man1 = path.join(BUILD_DIR, 'checksums.sha256');
const man2 = path.join(P2, 'checksums.sha256');

A.ok('两次打包的 zip 均存在', fs.existsSync(zip1) && fs.existsSync(zip2), `${zip1} | ${zip2}`);
A.ok('两次打包的清单均存在', fs.existsSync(man1) && fs.existsSync(man2), `${man1} | ${man2}`);

const sha1 = fileSha256(zip1);
const sha2 = fileSha256(zip2);
console.log(`   zip#1 sha256 = ${sha1}`);
console.log(`   zip#2 sha256 = ${sha2}`);
A.ok('★R-03 连续两次打包产出的 zip 字节级一致（sha256 相同）', !!sha1 && sha1 === sha2,
  sha1 === sha2 ? sha1 : `${sha1} != ${sha2}`);

/* 清单逐行比较（忽略 generated 时间戳行） */
const strip = (p) => fs.readFileSync(p, 'utf8').split(/\r?\n/)
  .filter(l => l && !l.startsWith('# generated:')).join('\n');
let manifestSame = false, manifestDiff = '';
if (fs.existsSync(man1) && fs.existsSync(man2)) {
  const a = strip(man1).split('\n');
  const b = strip(man2).split('\n');
  manifestSame = a.length === b.length && a.every((l, i) => l === b[i]);
  if (!manifestSame) {
    manifestDiff = `行数 ${a.length} vs ${b.length}`;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) { manifestDiff += `；首差 @${i}: ${String(a[i]).slice(0, 60)} vs ${String(b[i]).slice(0, 60)}`; break; }
    }
  }
}
A.ok('★R-03 两次打包的校验值清单逐行一致', manifestSame, manifestSame ? '' : manifestDiff);

/* 发行目录（stage）逐文件比对 */
const stage1 = path.join(BUILD_DIR, 'stage');
const stage2 = path.join(P2, 'stage');
const f1 = dirFingerprint(stage1);
const f2 = dirFingerprint(stage2);
/* 断言口径：stage 是中间产物，其中 4 个文件由 pack-local.ps1 每次重写（VERSION / server\edition.json /
   start.ps1 / runtime\放置说明.txt），mtime 必然刷新 —— 因此 stage 目录按**内容**（路径+大小+摘要）
   比对，mtime 差异单列为证据字段。交付物（zip）的时间戳已在打包时归一化，故 zip 逐字节一致。 */
const byContent = (fp) => new Map(fp.files.map(x => [x.rel, `${x.size}|${x.sha256}`]));
const m1 = byContent(f1), m2 = byContent(f2);
const stageContentDiff = [];
for (const [rel, v] of m1) {
  if (!m2.has(rel)) stageContentDiff.push(`缺失 ${rel}`);
  else if (m2.get(rel) !== v) stageContentDiff.push(`内容变更 ${rel}`);
}
for (const rel of m2.keys()) if (!m1.has(rel)) stageContentDiff.push(`新增 ${rel}`);
const mtimeDiff = diffFingerprints(f1, f2).filter(d => d.startsWith('时间戳变更'));
A.ok('★R-03 两次打包的发行目录文件集合与逐文件**内容**完全一致', stageContentDiff.length === 0,
  stageContentDiff.length ? stageContentDiff.slice(0, 6).join('; ') : `${f1.files.length} 个文件内容全等`);
console.log(`   [观察] 发行目录 mtime 差异 ${mtimeDiff.length} 处（打包时被重写的文件，交付 zip 已归一化）：${mtimeDiff.join('; ')}`);

/* 边界守卫：产物内不得出现数据区 / 缓存 / 运行期状态 */
const bad = f1.files.filter(x => /(^|\/)server\/data(\/|$)/.test(x.rel) || /(^|\/)\.lake(\/|$)/.test(x.rel) || /(^|\/)\.update-state(\/|$)/.test(x.rel));
A.ok('★R-03 发行目录内不含数据区 / 缓存 / 运行期状态路径', bad.length === 0, bad.slice(0, 5).map(x => x.rel).join(','));

const evidence = {
  round: '02', lane: 'release', test: 'reproducible', target,
  zip1, zip2, sha1, sha2, byteIdentical: sha1 === sha2,
  manifestIdentical: manifestSame, manifestDiff,
  stageFileCount: f1.files.length, stageContentDiff, stageMtimeDiff: mtimeDiff,
  firstExit: r1?.code, secondExit: r2?.code,
};
const ev = dumpEvidence('reproducible.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
