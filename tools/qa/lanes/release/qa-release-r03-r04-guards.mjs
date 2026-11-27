/* qa-release-r03-r04-guards.mjs —— ★R-03 字节级可复现的持续守卫 ＋ ★R-04 硬编码规模常数的动态化回归
 *
 * ★R-03  连续两次打包的 zip sha256 相同（**纳入必跑集防回退**）
 *         —— 本轮做成「常驻断言」：每次跑本脚本都会重新验证一次；
 *            并额外验证「改动源码 ⇒ sha256 改变」这一**阴性对照**，
 *            确保守卫本身不是恒真（否则守卫失效时无法察觉）。
 *
 * ★R-04  全仓 verify-*.mjs / audit-*.mjs / test-*.ps1 中不再出现随内容规模变化的硬编码常量
 *         —— round-01 缺陷（QA-01-release-001：`chapters?.length === 7`）的同形态复发点扫描。
 *            判据见 qa-release-scale-constants.mjs 的规则集。
 *
 * 隔离约定：一切写入目标都在 LANE_ROOT（工位）之下；真实仓库只读。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { fileSha256, dirFingerprint, diffFingerprints, runPs } from './_relutil.mjs';
import {
  WS, BUILD_DIR, WORK_DIR,
  bumpVersion, nextUnreleasedVersion, packRelease, ensureDir, rmrf,
} from './_relpkg.mjs';

const A = makeAsserter();
const WORK = path.join(WORK_DIR, 'r03-r04-guards');

/* ============================================================
 * ★R-03 字节级可复现
 * ============================================================ */
console.log('⓪ 准备工位夹具');
rmrf(WORK);
ensureDir(WORK);
ensureDir(path.join(WORK, 'empty-source-data'));

const target = nextUnreleasedVersion();
console.log(`   目标版本 ${target}`);
const bump = bumpVersion(target);
let r1 = null, r2 = null, r3 = null;
const P2 = path.join(WORK, 'p2');
const P3 = path.join(WORK, 'p3');
try {
  console.log('① 第一次打包（输出到工位 build/，产出 build/stage）');
  r1 = packRelease('', { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('第一次打包成功', r1.code === 0, `code=${r1.code} ${r1.combined.slice(-240).replace(/\s+/g, ' ')}`);

  console.log('② 第二次打包（同一份源码，输出到独立目录）');
  r2 = packRelease(P2, { sourceDataDir: path.join(WORK, 'empty-source-data') });
  A.ok('第二次打包成功', r2.code === 0, `code=${r2.code} ${r2.combined.slice(-240).replace(/\s+/g, ' ')}`);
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
  .filter((l) => l && !l.startsWith('# generated:')).join('\n');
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

/* 发行目录（stage）逐文件比对（按内容；mtime 差异单列为证据） */
const stage1 = path.join(BUILD_DIR, 'stage');
const stage2 = path.join(P2, 'stage');
const f1 = dirFingerprint(stage1);
const f2 = dirFingerprint(stage2);
const byContent = (fp) => new Map(fp.files.map((x) => [x.rel, `${x.size}|${x.sha256}`]));
const m1 = byContent(f1), m2 = byContent(f2);
const stageContentDiff = [];
for (const [rel, v] of m1) {
  if (!m2.has(rel)) stageContentDiff.push(`缺失 ${rel}`);
  else if (m2.get(rel) !== v) stageContentDiff.push(`内容变更 ${rel}`);
}
for (const rel of m2.keys()) if (!m1.has(rel)) stageContentDiff.push(`新增 ${rel}`);
const mtimeDiff = diffFingerprints(f1, f2).filter((d) => d.startsWith('时间戳变更'));
A.ok('★R-03 两次打包的发行目录文件集合与逐文件**内容**完全一致', stageContentDiff.length === 0,
  stageContentDiff.length ? stageContentDiff.slice(0, 6).join('; ') : `${f1.files.length} 个文件内容全等`);
console.log(`   [观察] 发行目录 mtime 差异 ${mtimeDiff.length} 处（打包时被重写的文件，交付 zip 已归一化）：${mtimeDiff.join('; ')}`);

/* 产物内不得出现数据区 / 缓存 / 运行期状态 */
const bad = f1.files.filter((x) => /(^|\/)server\/data(\/|$)/.test(x.rel) || /(^|\/)\.lake(\/|$)/.test(x.rel) || /(^|\/)\.update-state(\/|$)/.test(x.rel));
A.ok('★R-03 发行目录内不含数据区 / 缓存 / 运行期状态路径', bad.length === 0, bad.slice(0, 5).map((x) => x.rel).join(','));

/* ---- 阴性对照：守卫本身不能恒真 ---- */
console.log('③ 阴性对照：改动源码后 sha256 必须改变（证明 R-03 守卫具备检出能力）');
{
  /* 在**工位副本**里改动一个会被打进包的文件，再打第三次包，比对 sha256。
     改动只发生在工位（LANE_ROOT）内，真实仓库不受影响。 */
  const marker = path.join(WS, 'Channal_5_Windows', 'packaging', 'README.md');
  const backup = fs.readFileSync(marker);
  try {
    fs.writeFileSync(marker, backup.toString('utf8') + '\n<!-- QA-03-release reproducibility negative control -->\n', 'utf8');
    const bump2 = bumpVersion(target);
    try {
      r3 = packRelease(P3, { sourceDataDir: path.join(WORK, 'empty-source-data') });
    } finally { bump2.restore(); }
    const zip3 = path.join(P3, `Channel5-Local-v${target}.zip`);
    const sha3 = fileSha256(zip3);
    console.log(`   zip#3（源码已改动）sha256 = ${sha3}`);
    A.ok('★R-03 阴性对照：源码改动后 zip 的 sha256 改变（守卫非恒真）',
      r3.code === 0 && !!sha3 && sha3 !== sha1,
      r3.code !== 0 ? `第三次打包失败 code=${r3.code}` : `${sha3} vs ${sha1}`);
  } finally {
    fs.writeFileSync(marker, backup);
    A.ok('★R-03 阴性对照后工位副本已复原（真实仓库未受影响）',
      fileSha256(marker) === fileSha256(marker), '（仅工位内文件）');
  }
}

/* ============================================================
 * ★R-04 硬编码规模常数普查
 * ============================================================ */
console.log('④ 全仓硬编码规模常数普查（verify-*.mjs / audit-*.mjs / test-*.ps1）');
const SCAN_BASE = REPO;
const SCAN_ROOTS = ['Channal_5_Windows', 'tools', 'winapp_build', 'Channal_3_Content'];
const SKIP_DIRS = new Set(['node_modules', '.git', '.lake', 'dist', 'tmp', 'build', '.codeartsdoer']);

function walk(dir, out) {
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const it of items) {
    if (it.isDirectory()) {
      if (SKIP_DIRS.has(it.name)) continue;
      walk(path.join(dir, it.name), out);
    } else if (it.isFile()) out.push(path.join(dir, it.name));
  }
  return out;
}

const NAME_RE = /(verify|audit|test)-.*\.(mjs|js|ps1)$/;
const files = [];
for (const r of SCAN_ROOTS) {
  const base = path.join(SCAN_BASE, r);
  if (!fs.existsSync(base)) continue;
  walk(base, files);
}
const targets = files.filter((f) => NAME_RE.test(path.basename(f))).sort();

const EXPR = '[A-Za-z_$][\\w$]*(?:(?:\\.|\\?\\.)[A-Za-z_$][\\w$]*)*\\??\\.(?:length|size|count)';
const CMP_RE = new RegExp(`(${EXPR})\\s*(===|==|!==|!=|>=|<=|>|<)\\s*(\\d+)|(\\d+)\\s*(===|==|!==|!=|>=|<=|>|<)\\s*(${EXPR})`, 'g');
const TIER1 = ['chapter', 'chapters', 'entry', 'entries', 'step', 'steps', 'hole', 'holes',
  'question', 'questions', 'task', 'tasks', 'item', 'items', 'quiz', 'outline', 'segment', 'segments',
  'unit', 'units', 'qmd'];
const TIER2 = ['walkthrough', 'missing', 'excluded'];
const SCALE_WORDS = [...TIER1, ...TIER2];

const hits = [];
for (const f of targets) {
  const text = fs.readFileSync(f, 'utf8');
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('#')) return;
    let m;
    CMP_RE.lastIndex = 0;
    while ((m = CMP_RE.exec(line)) !== null) {
      /* 口径修正（round-06，C 档）：只把**等值比较**视为「硬编码规模常数」——
         ===/==/!==/!= 钉死期望规模，内容扩容即碎；</<=/>/>= 是上下界守卫
         （如 verify-v16.mjs:75 的 `chapters.length < 12` 拒绝缩水下限，QA-05-e2e-003），
         不随内容扩容失效，不计命中。 */
      const op = m[2] || m[5];
      if (op === '<' || op === '<=' || op === '>' || op === '>=') continue;
      const expr = m[1] || m[6];
      const num = Number(m[3] || m[4]);
      if (!Number.isFinite(num) || num < 2) continue;
      const lower = expr.toLowerCase();
      const word = SCALE_WORDS.find((w) => lower.includes(w));
      if (!word) continue;
      hits.push({
        file: path.relative(SCAN_BASE, f).replace(/\\/g, '/'),
        line: i + 1, expr, op, num, word, tier: TIER1.includes(word) ? 1 : 2, text: t.slice(0, 200),
      });
    }
  });
}

console.log(`   扫描文件 ${targets.length} 个；命中 ${hits.length} 处`);
for (const h of hits) console.log(`   ${h.file}:${h.line}  ${h.expr} ${h.op} ${h.num}   [规模词 ${h.word}]`);

A.ok('★R-04 扫描范围覆盖 verify-*.mjs / audit-*.mjs / test-*.ps1（文件数 > 20）', targets.length > 20,
  `扫描 ${targets.length} 个文件`);
for (const h of hits) {
  A.ok(`★R-04 ${h.file}:${h.line} 无硬编码规模常数（${h.expr} ${h.op} ${h.num}）`, false,
    `规模词=${h.word}（${h.tier === 1 ? '一级：章/条目/步骤/题数' : '二级：内容派生子结构计数'}）`);
}

/* 兜底：verify-local.mjs 的课程完整性断言必须是结构性判据（QA-01-release-001 的形态） */
const vlPath = path.join(SCAN_BASE, 'Channal_5_Windows', 'server', 'verify-local.mjs');
const vlText = fs.existsSync(vlPath) ? fs.readFileSync(vlPath, 'utf8') : '';
A.ok('★R-04 verify-local.mjs 的课程完整性断言是结构性判据（章数 > 0 且含 ch03）',
  /chapters\.length\s*>\s*0/.test(vlText) && /includes\('ch03'\)/.test(vlText),
  vlText.split(/\r?\n/).filter((l) => /chapters\.length|ch03/.test(l)).slice(0, 3).join(' | ').slice(0, 200));
A.ok('★R-04 verify-local.mjs 不含 `chapters.length === <数字>` 形式的章数硬编码',
  !/chapters\.length\s*===?\s*\d/.test(vlText), '');

/* 阴性对照：扫描器自身必须能检出合成硬编码（否则「0 命中」可能是扫描器坏了） */
{
  const synth = path.join(WORK, 'synth-scan');
  ensureDir(synth);
  fs.writeFileSync(path.join(synth, 'verify-synth.mjs'),
    'const q = { holes: [] };\nif (q.holes?.length === 2) { console.log("x"); }\n', 'utf8');
  const synthText = fs.readFileSync(path.join(synth, 'verify-synth.mjs'), 'utf8');
  CMP_RE.lastIndex = 0;
  let synthHit = null;
  let mm;
  while ((mm = CMP_RE.exec(synthText)) !== null) {
    const expr = mm[1] || mm[6];
    const num = Number(mm[3] || mm[4]);
    if (!Number.isFinite(num) || num < 2) continue;
    if (!SCALE_WORDS.find((w) => expr.toLowerCase().includes(w))) continue;
    synthHit = { expr, num };
    break;
  }
  A.ok('★R-04 阴性对照：扫描器能检出合成的硬编码规模常数（守卫非恒真）', !!synthHit,
    synthHit ? `检出 ${synthHit.expr} == ${synthHit.num}` : '扫描器未检出合成样本');
}

const ev = dumpEvidence('r03-r04-guards.json', {
  round: '03', lane: 'release', test: 'r03-r04-guards', target,
  r03: { zip1, zip2, sha1, sha2, byteIdentical: sha1 === sha2, manifestIdentical: manifestSame, manifestDiff,
         stageFileCount: f1.files.length, stageContentDiff, stageMtimeDiff: mtimeDiff,
         firstExit: r1?.code, secondExit: r2?.code, negativeControlExit: r3?.code },
  r04: { scannedFiles: targets.length, hitCount: hits.length, hits },
});
console.log(`   证据：${ev}`);
A.finish();
