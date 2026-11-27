/* qa-release-encoding-redline.mjs —— 编码红线全仓扫描
 *
 * 红线（round-01 §5「工程红线」第 4 条）：
 *   - 所有 .ps1 必须带且仅带一个 UTF-8 BOM
 *     （PowerShell 5.1 在无 BOM 时按系统 ANSI 代码页解码脚本，含中文的脚本会整段乱码）
 *   - 所有 .js/.mjs/.json/.yaml/.yml 必须无 BOM
 *     （BOM 会污染 JSON.parse / YAML 解析 / ESM import）
 *
 * 扫描范围：git 跟踪文件 ∪ 未被 .gitignore 忽略的未跟踪文件
 *   —— 等价于「会被入库 / 会被交付的全部文本文件」。
 *   .gitignore 已排除 .lake / node_modules / build / tmp / Dist_* / server\data 等目录，
 *   故这些目录天然不在扫描面内（8.6 GB 的 .lake 缓存不会拖慢本用例）。
 *
 * 用法：node qa-release-encoding-redline.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const NEED_BOM = new Set(['.ps1']);
const FORBID_BOM = new Set(['.js', '.mjs', '.json', '.yaml', '.yml']);

/** git 列出文件（-z 输出原始 UTF-8 字节，不受 core.quotepath 转义影响） */
function gitLs(extra = []) {
  const out = execFileSync('git', ['ls-files', '-z', ...extra], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
  });
  return out.split('\0').filter(Boolean);
}

/** 统计文件开头连续出现的 UTF-8 BOM 个数 */
function bomCount(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const buf = Buffer.alloc(9);
    const n = fs.readSync(fd, buf, 0, 9, 0);
    let c = 0, off = 0;
    while (n - off >= 3 && buf[off] === 0xef && buf[off + 1] === 0xbb && buf[off + 2] === 0xbf) {
      c++; off += 3;
    }
    return c;
  } finally { fs.closeSync(fd); }
}

console.log('① 枚举扫描面');
const tracked = gitLs([]);
const untracked = gitLs(['--others', '--exclude-standard']);
const all = [...new Set([...tracked, ...untracked])].sort();
console.log(`   跟踪文件 ${tracked.length} 个；未跟踪且未忽略 ${untracked.length} 个；合计 ${all.length} 个`);

const hist = {};
const ps1Bad = [];
const noBomBad = [];
const missing = [];
let scanned = 0;

for (const rel of all) {
  const ext = path.extname(rel).toLowerCase();
  if (!NEED_BOM.has(ext) && !FORBID_BOM.has(ext)) continue;
  const full = path.join(REPO, rel);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) { missing.push(rel); continue; }
  hist[ext] = (hist[ext] || 0) + 1;
  scanned++;
  const boms = bomCount(full);
  if (boms === null) continue;
  if (NEED_BOM.has(ext)) {
    if (boms !== 1) ps1Bad.push({ file: rel, bomCount: boms, rule: '.ps1 必须恰含 1 个 UTF-8 BOM' });
  } else {
    if (boms !== 0) noBomBad.push({ file: rel, bomCount: boms, rule: `${ext} 不得含 BOM` });
  }
}

console.log('② 判定');
A.ok('扫描面非空（存在纳入红线检查的文件）', scanned > 0, `scanned=${scanned}`);
A.ok('扫描到 .ps1 文件', (hist['.ps1'] || 0) > 0, `ps1=${hist['.ps1'] || 0}`);
A.ok('扫描到 .js/.mjs/.json/.yaml 文件',
  (hist['.js'] || 0) + (hist['.mjs'] || 0) + (hist['.json'] || 0) + (hist['.yaml'] || 0) + (hist['.yml'] || 0) > 0,
  JSON.stringify(hist));
A.ok('扫描面内文件全部可读（无读取失败）', missing.length === 0, missing.slice(0, 5).join(', '));
A.ok('全部 .ps1 恰含 1 个 UTF-8 BOM', ps1Bad.length === 0,
  ps1Bad.length ? ps1Bad.map(v => `${v.file}(BOM×${v.bomCount})`).join('; ') : `${hist['.ps1'] || 0} 个文件合规`);
A.ok('全部 .js/.mjs/.json/.yaml 无 BOM', noBomBad.length === 0,
  noBomBad.length ? noBomBad.map(v => `${v.file}(BOM×${v.bomCount})`).join('; ') : '合规');

const evidence = {
  round: '01', lane: 'release', test: 'encoding-redline',
  scope: 'git 跟踪文件 ∪ 未被 .gitignore 忽略的未跟踪文件',
  counts: { tracked: tracked.length, untrackedNotIgnored: untracked.length, inScope: scanned, byExtension: hist },
  violations: { ps1: ps1Bad, noBom: noBomBad },
  unreadable: missing,
};
const evPath = dumpEvidence('encoding-redline.json', evidence);
console.log(`   证据：${evPath}`);

if (ps1Bad.length || noBomBad.length) {
  console.error('');
  console.error(`违规清单：.ps1 ${ps1Bad.length} 个；无 BOM 类 ${noBomBad.length} 个`);
  for (const v of ps1Bad) console.error(`  - [BOM] ${v.file} —— ${v.rule}（实测 ${v.bomCount}）`);
  for (const v of noBomBad) console.error(`  - [BOM] ${v.file} —— ${v.rule}（实测 ${v.bomCount}）`);
}
A.finish();
