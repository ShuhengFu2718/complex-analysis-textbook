/* qa-release-version-ssot.mjs —— 版本单一事实源（SSOT）逐处比对
 *
 * 唯一事实源：仓库根 VERSION（tools/update/version-lib.ps1 约定：版本号只允许在
 * 仓库根 VERSION 中人工修改）。本用例把下列每一处版本载体与根 VERSION 逐处比对，
 * 任何不一致即缺陷：
 *
 *   ① VERSION                            三段式，SSOT 本体
 *   ② release/versions.json              发布记录必须含根版本条目（tag/date/notes/manifest/package/selfCheck/status 齐备）
 *   ③ release/notes/v*.md                每个说明文件都必须有对应的发布记录（双向一致）
 *   ④ Channal_5_Windows/server/edition.json      about.version
 *   ⑤ Channel5-Local/VERSION             安装目录版本号
 *   ⑥ Channel5-Local/server/edition.json about.version
 *   ⑦ Channal_5_Windows/web/dist         构建产物不得硬编码项目版本号（版本由 /api/edition 运行时下发）
 *   ⑧ winapp_build/main-src/package.json         桌面外壳包版本
 *   ⑨ winapp_build/installer/CourseAppInstaller.cs  安装器版本常量
 *   ⑩ winapp_build/docs-src/README-使用说明.md     使用说明标注版本
 *
 * 用法：node qa-release-version-ssot.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, LANE_ROOT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const readText = (p) => { try { return fs.readFileSync(p, 'utf8').replace(/^﻿/, ''); } catch { return null; } };
const readJson = (p) => { const t = readText(p); if (t === null) return null; try { return JSON.parse(t); } catch { return null; } };

console.log('① 读取事实源');
const versionFile = path.join(REPO, 'VERSION');
const rootVersion = (readText(versionFile) || '').trim();
A.ok('根 VERSION 存在且非空', rootVersion.length > 0, `VERSION=${rootVersion}`);
A.ok('根 VERSION 为三段式（无 v 前缀）', /^\d+\.\d+\.\d+$/.test(rootVersion), rootVersion);

const findings = [];
const note = (loc, expected, actual, detail) => findings.push({ location: loc, expected, actual, detail });

/* ---------------- ② release/versions.json ---------------- */
console.log('② release/versions.json');
const versionsPath = path.join(REPO, 'release', 'versions.json');
const versionsDoc = readJson(versionsPath);
A.ok('release/versions.json 存在且可解析', versionsDoc !== null, versionsPath);
const records = Array.isArray(versionsDoc?.versions) ? versionsDoc.versions : [];
console.log(`   记录条数：${records.length}`);
A.ok('release/versions.json 非空（否则 verify-release.mjs 恒以退出码 2 退出）',
  records.length > 0, `records=${records.length}`);
if (records.length === 0) {
  note('release/versions.json', `含 ${rootVersion} 的发布记录`, 'versions=[]（空）',
    'verify-release.mjs 判 "版本记录为空，无可校验内容" → 退出码 2；' +
    'version-lib.ps1 的 Get-LatestReleasedVersion 返回 null → Assert-VersionGreaterThan 恒通过 → 版本单调递增形同虚设');
}
const rec = records.find(r => String(r.version || '') === rootVersion);
A.ok('发布记录中存在根版本条目', !!rec, rec ? '' : `未找到 ${rootVersion}`);
if (rec) {
  A.ok('发布记录 tag 与版本号一致', rec.tag === 'v' + rootVersion, `tag=${rec.tag}`);
  A.ok('发布记录日期格式合法', /^\d{4}-\d{2}-\d{2}$/.test(String(rec.date || '')), `date=${rec.date}`);
  A.ok('发布记录含说明路径且文件存在',
    !!rec.notes && fs.existsSync(path.join(REPO, rec.notes)), `notes=${rec.notes}`);
  A.ok('发布记录含清单路径', !!rec.manifest, `manifest=${rec.manifest}`);
  A.ok('发布记录含包文件名', !!rec.package, `package=${rec.package}`);
  A.ok('发布记录含自检结论', !!rec.selfCheck, `selfCheck=${rec.selfCheck}`);
  A.ok('发布记录状态取值合法', ['草稿', '已发布', '已撤回'].includes(String(rec.status)), `status=${rec.status}`);
} else {
  note('release/versions.json', `一条 version=${rootVersion} 的记录`, '不存在',
    '根 VERSION 声明的版本在发布台账中没有对应条目');
}

/* ---------------- ③ release/notes 与发布记录双向一致 ---------------- */
console.log('③ release/notes 双向一致');
const notesDir = path.join(REPO, 'release', 'notes');
const noteFiles = fs.existsSync(notesDir)
  ? fs.readdirSync(notesDir).filter(f => /^v\d+\.\d+\.\d+\.md$/.test(f))
  : [];
const recordedVersions = new Set(records.map(r => String(r.version || '')));
const orphanNotes = noteFiles.filter(f => !recordedVersions.has(f.replace(/^v/, '').replace(/\.md$/, '')));
A.ok('每个更新说明文件都有对应发布记录', orphanNotes.length === 0,
  orphanNotes.length ? `孤儿说明：${orphanNotes.join(', ')}` : `${noteFiles.length} 个说明文件均已登记`);
if (orphanNotes.length) {
  note('release/notes', '每个 v*.md 都有 versions.json 记录', `孤儿：${orphanNotes.join(', ')}`,
    '说明文件与发布台账脱节，verify-release.mjs 无法核对附件');
}
const expectedNote = path.join(notesDir, `v${rootVersion}.md`);
A.ok('根版本对应的更新说明存在', fs.existsSync(expectedNote), expectedNote);
if (fs.existsSync(expectedNote)) {
  const head = readText(expectedNote).split(/\r?\n/)[0] || '';
  A.ok('更新说明标题含根版本号', head.includes(rootVersion), head);
}

/* ---------------- ④ Channal_5_Windows/server/edition.json ---------------- */
console.log('④ 服务端 edition.json');
const webEditionPath = path.join(REPO, 'Channal_5_Windows', 'server', 'edition.json');
const webEdition = readJson(webEditionPath);
A.ok('Channal_5_Windows/server/edition.json 可解析', webEdition !== null, webEditionPath);
const webAbout = webEdition?.about?.version;
A.ok('Web 版 about.version 等于根版本', webAbout === rootVersion, `about.version=${webAbout}`);
A.ok('Web 版 about.version 为三段式（无 v 前缀）', /^\d+\.\d+\.\d+$/.test(String(webAbout || '')), String(webAbout));
if (webAbout !== rootVersion) {
  note('Channal_5_Windows/server/edition.json', rootVersion, String(webAbout),
    '仓库内 Web 版服务对外声明的版本落后于事实源；且该值带 v 前缀，' +
    '与 version-lib.ps1 的三段式约定（Test-VersionFormat）冲突。' +
    '注：pack-local.ps1 打包时会覆写该文件，故仅影响仓库内直跑形态与版本比对。');
}

/* ---------------- ⑤⑥ 安装目录 ---------------- */
console.log('⑤⑥ 安装目录 Channel5-Local');
for (const root of [REPO, LANE_ROOT]) {
  const localDir = path.join(root, 'Channel5-Local');
  if (!fs.existsSync(localDir)) continue;
  const tag = root === REPO ? '真实仓库' : '工位副本';
  const v = (readText(path.join(localDir, 'VERSION')) || '').trim();
  A.ok(`Channel5-Local/VERSION（${tag}）等于根版本`, v === rootVersion, `VERSION=${v}`);
  const ed = readJson(path.join(localDir, 'server', 'edition.json'));
  const av = ed?.about?.version;
  A.ok(`Channel5-Local/server/edition.json about.version（${tag}）等于根版本`, av === rootVersion, `about.version=${av}`);
}

/* ---------------- ⑦ web/dist 不得硬编码项目版本 ---------------- */
console.log('⑦ 前端构建产物');
const distDir = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
// 本项目历史版本族：1.4 / 1.5 / 1.6（含 .0 与 v 前缀变体）
const projectFamily = new Set();
for (const base of ['1.4', '1.5', '1.6', rootVersion]) {
  projectFamily.add(base); projectFamily.add('v' + base);
  if (!base.includes('.')) { projectFamily.add(base + '.0'); projectFamily.add('v' + base + '.0'); }
}
const distHits = [];
if (fs.existsSync(distDir)) {
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.isFile() && /\.(js|mjs|html|css|json)$/i.test(e.name)) {
        const txt = readText(f) || '';
        // 只取被引号包住的、完整等于版本形状的字符串，避开 SVG path data 之类的假阳性
        for (const m of txt.matchAll(/["'`](v?\d+\.\d+(?:\.\d+)?)["'`]/g)) {
          if (projectFamily.has(m[1])) distHits.push({ file: path.relative(REPO, f).replace(/\\/g, '/'), token: m[1] });
        }
      }
    }
  };
  walk(distDir);
}
A.ok('前端构建产物未硬编码项目版本号', distHits.length === 0,
  distHits.length ? distHits.map(h => `${h.file}:${h.token}`).join('; ') : 'dist 内无项目版本字面量');
if (distHits.length) {
  note('Channal_5_Windows/web/dist', '不硬编码版本（由 /api/edition 运行时下发）',
    distHits.map(h => h.token).join(', '), '构建产物内出现项目版本字面量，与事实源可能脱节');
}

/* ---------------- ⑧⑨⑩ 桌面外壳 / 安装器 / 使用说明 ---------------- */
console.log('⑧⑨⑩ 桌面外壳与安装器');
const shellPkg = readJson(path.join(REPO, 'winapp_build', 'main-src', 'package.json'));
A.ok('winapp_build/main-src/package.json 的 version 等于根版本',
  shellPkg?.version === rootVersion, `version=${shellPkg?.version}`);

const csPath = path.join(REPO, 'winapp_build', 'installer', 'CourseAppInstaller.cs');
const csText = readText(csPath) || '';
const csVer = /private\s+const\s+string\s+Version\s*=\s*"([^"]+)"/.exec(csText);
A.ok('CourseAppInstaller.cs 的 Version 常量等于根版本', csVer?.[1] === rootVersion, `Version=${csVer?.[1]}`);

const docPath = path.join(REPO, 'winapp_build', 'docs-src', 'README-使用说明.md');
const docText = readText(docPath) || '';
A.ok('桌面使用说明标注的版本等于根版本', docText.includes(rootVersion),
  (docText.split(/\r?\n/).find(l => l.includes('版本')) || '').trim());

/* ---------------- 附：服务端 edition.js 的兜底字面量 ---------------- */
const editionJs = readText(path.join(REPO, 'Channal_5_Windows', 'server', 'edition.js')) || '';
const fallback = /version:\s*about\?\.version\s*\|\|\s*'([^']+)'/.exec(editionJs);
console.log(`   edition.js 兜底版本字面量：${fallback?.[1] ?? '(未识别)'}`);
if (fallback && fallback[1] !== rootVersion) {
  note('Channal_5_Windows/server/edition.js', `兜底值等于 ${rootVersion}`, fallback[1],
    'about.version 缺失时的兜底版本号与事实源不一致，且带 v 前缀（非三段式）');
}

const evidence = {
  round: '01', lane: 'release', test: 'version-ssot',
  rootVersion,
  versionsJsonRecords: records.length,
  notesFiles: noteFiles,
  findings,
};
const evPath = dumpEvidence('version-ssot.json', evidence);
console.log(`   证据：${evPath}`);
if (findings.length) {
  console.error('');
  console.error(`版本不一致 ${findings.length} 处：`);
  for (const f of findings) console.error(`  - ${f.location}：期望 ${f.expected}，实际 ${f.actual}`);
}
A.finish();
