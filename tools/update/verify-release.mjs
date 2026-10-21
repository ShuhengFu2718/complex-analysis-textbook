/* verify-release.mjs —— 版本记录与发布物一致性校验
 *
 * 用法：
 *   node tools/update/verify-release.mjs --local <待上传目录>
 *   node tools/update/verify-release.mjs --online --repo <owner/name>
 *
 * 行为：
 *   - 离线模式：比对 release/versions.json 与本地附件（包 / 清单 / 说明 / 更新器）。
 *   - 在线模式：比对代码托管平台上的 Release 与版本记录；网络不可用时降级为离线并明确提示。
 *   - 只报告，不修改任何记录。
 *
 * 退出码：0 = 一致；1 = 不一致；2 = 参数或文件错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const VERSIONS_PATH = path.join(REPO_ROOT, 'release', 'versions.json');

function parseArgs(argv) {
  const out = { mode: '', local: '', online: false, repo: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--local') { out.local = argv[++i] || ''; out.mode = 'local'; }
    else if (a === '--online') { out.online = true; out.mode = 'online'; }
    else if (a === '--repo') { out.repo = argv[++i] || ''; }
    else if (a === '--help' || a === '-h') { out.mode = 'help'; }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.mode === 'help') {
  console.log('用法：verify-release.mjs --local <目录> | --online --repo <owner/name>');
  process.exit(0);
}
if (!fs.existsSync(VERSIONS_PATH)) {
  console.error(`[release] 版本记录不存在：${VERSIONS_PATH}`);
  process.exit(2);
}

let doc;
try {
  doc = JSON.parse(fs.readFileSync(VERSIONS_PATH, 'utf8'));
} catch (err) {
  console.error(`[release] 版本记录解析失败：${err.message}`);
  process.exit(2);
}

const versions = Array.isArray(doc.versions) ? doc.versions : [];
if (versions.length === 0) {
  console.error('[release] 版本记录为空，无可校验内容');
  process.exit(2);
}

const problems = [];
const notes = [];

function checkRecord(record, index) {
  const label = `versions[${index}] ${record.version || '(无版本号)'}`;
  if (!/^\d+\.\d+\.\d+$/.test(String(record.version || ''))) problems.push(`${label}：版本号不是三段式`);
  if (record.tag !== `v${record.version}`) problems.push(`${label}：标签与版本号不一致（${record.tag}）`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(record.date || ''))) problems.push(`${label}：日期格式非法`);
  if (!record.notes) problems.push(`${label}：缺少说明路径`);
  if (!record.manifest) problems.push(`${label}：缺少清单路径`);
  if (!record.package) problems.push(`${label}：缺少包文件名`);
  if (!['草稿', '已发布', '已撤回'].includes(String(record.status))) problems.push(`${label}：状态取值非法`);
  if (!record.selfCheck) problems.push(`${label}：缺少自检结论`);
}

versions.forEach(checkRecord);

/* ---------------- 离线模式 ---------------- */

function verifyLocal(dir) {
  if (!dir) { console.error('[release] --local 需要目录参数'); process.exit(2); }
  const root = path.resolve(dir);
  if (!fs.existsSync(root)) {
    console.error(`[release] 目录不存在：${root}`);
    process.exit(2);
  }

  const latest = versions[versions.length - 1];
  const label = `最新记录 ${latest.version}`;

  const packagePath = path.join(root, latest.package || '');
  if (!latest.package || !fs.existsSync(packagePath)) {
    problems.push(`${label}：待上传目录缺少发布包（${latest.package}）`);
  }

  const manifestPath = path.join(root, 'checksums.sha256');
  if (!fs.existsSync(manifestPath)) problems.push(`${label}：待上传目录缺少校验值清单`);

  const notesName = `v${latest.version}-notes.md`;
  if (!fs.existsSync(path.join(root, notesName))) problems.push(`${label}：待上传目录缺少更新说明（${notesName}）`);

  if (!fs.existsSync(path.join(root, 'apply-update.ps1'))) problems.push(`${label}：待上传目录缺少更新程序`);

  const notesSource = path.join(REPO_ROOT, latest.notes || '');
  if (latest.notes && !fs.existsSync(notesSource)) problems.push(`${label}：仓库内更新说明缺失（${latest.notes}）`);

  notes.push('离线复核：未联网校验发布页面附件');
}

/* ---------------- 在线模式 ---------------- */

async function verifyOnline(repo) {
  if (!repo) { console.error('[release] --online 需要 --repo <owner/name>'); process.exit(2); }
  const latest = versions[versions.length - 1];
  const tag = `v${latest.version}`;

  let release;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, {
      headers: { 'User-Agent': 'c5-release-verify', Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    release = await res.json();
  } catch (err) {
    notes.push(`在线复核不可用（${err.message}），已降级为离线结论`);
    return false;
  }

  if (release.tag_name !== tag) problems.push(`在线 Release 标签不一致（${release.tag_name}）`);

  const assetNames = new Set((release.assets || []).map(a => a.name));
  for (const expected of [latest.package, 'checksums.sha256', `v${latest.version}-notes.md`, 'apply-update.ps1']) {
    if (expected && !assetNames.has(expected)) problems.push(`在线 Release 缺少附件：${expected}`);
  }
  notes.push('在线复核：已比对标签与附件名');
  return true;
}

/* ---------------- 执行 ---------------- */

let onlineVerified = false;
if (args.online) {
  onlineVerified = await verifyOnline(args.repo);
  if (!onlineVerified && !args.local) {
    // 在线不可用且未给本地目录：降级为仅检查版本记录
    notes.push('仅完成版本记录自检');
  }
}
if (args.local) verifyLocal(args.local);

for (const n of notes) console.log(`  · ${n}`);

if (problems.length > 0) {
  console.error(`[release] 发现 ${problems.length} 项不一致：`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

console.log(`[release] 一致：共 ${versions.length} 条版本记录`);
process.exit(0);