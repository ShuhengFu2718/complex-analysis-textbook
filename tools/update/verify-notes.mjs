/* verify-notes.mjs —— 更新说明与使用者指引的净化检查
 *
 * 复用既有净化词表（不新建第二套词表）：扫描更新说明、仓库 README、发行版 README，
 * 检出面向使用者的文档中不应出现的内部术语与过程性文字。
 *
 * 用法：node tools/update/verify-notes.mjs <file...>
 *   - 不传参数时，默认扫描 release/notes/*.md 与仓库根 README.md。
 *   - README 类文件额外要求存在"更新"章节（二级标题含"更新"），否则视为缺失。
 *
 * 退出码：0 = 零违规；1 = 检出违规；2 = 参数或文件错误。
 *
 * 说明：本脚本只做文档检查，不扫描业务源码（那是净化门禁的职责）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/* 本脚本位于仓库根 tools/update，向上两级为仓库根 */
const REPO_ROOT = path.resolve(__dirname, '../..');
const APP_ROOT = path.join(REPO_ROOT, 'Channal_5_Windows');

/* D-10 豁免：允许"名为 data 的文件夹"这一操作路径表述，替换为占位符后再扫描 */
const DATA_FOLDER_PHRASE = /名为\s*data\s*的文件夹/g;
const PLACEHOLDER = '\u0000DATA_FOLDER\u0000';

async function loadLexicon() {
  const candidates = [];
  if (process.env.C5_LEXICON) candidates.push(path.resolve(process.env.C5_LEXICON));
  candidates.push(path.join(APP_ROOT, 'web', 'src', 'content', 'purity-lexicon.js'));
  candidates.push(path.join(APP_ROOT, 'tools', 'purity-lexicon.mjs'));

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const mod = await import(pathToFileURL(candidate).href);
      if (Array.isArray(mod.PURITY_RULES)) return { rules: mod.PURITY_RULES, source: candidate };
    } catch (err) {
      console.error(`[notes] 词表加载失败（${candidate}）：${err.message}`);
    }
  }
  return null;
}

/** 提取二级标题为"更新"的章节（到下一个二级标题为止）。 */
function extractUpdateSection(text) {
  const lines = text.split(/\r?\n/);
  const headingRe = /^##\s+(.+?)\s*$/;
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(headingRe);
    if (m && m[1].includes('更新')) { start = i; break; }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (headingRe.test(lines[i])) { end = i; break; }
  }
  return { startLine: start + 1, text: lines.slice(start, end).join('\n') };
}

function scanText(text, rules) {
  const violations = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const safe = lines[i].replace(DATA_FOLDER_PHRASE, PLACEHOLDER);
    for (const rule of rules) {
      for (const re of rule.patterns) {
        const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
        const rx = new RegExp(re.source, flags);
        let m;
        while ((m = rx.exec(safe)) !== null) {
          violations.push({ line: i + 1, ruleId: rule.id, desc: rule.desc, match: m[0] });
          if (m[0] === '') break;
        }
      }
    }
  }
  return violations;
}

function collectDefaultTargets() {
  const targets = [];
  const notesDir = path.join(REPO_ROOT, 'release', 'notes');
  if (fs.existsSync(notesDir)) {
    for (const f of fs.readdirSync(notesDir).sort()) {
      if (f.endsWith('.md') && !f.startsWith('_')) targets.push(path.join(notesDir, f));
    }
  }
  const rootReadme = path.join(REPO_ROOT, 'README.md');
  if (fs.existsSync(rootReadme)) targets.push(rootReadme);
  return targets;
}

const lexicon = await loadLexicon();
if (!lexicon) {
  console.error('[notes] 未找到可加载的净化词表');
  process.exit(2);
}

const args = process.argv.slice(2);
const targets = args.length > 0
  ? args.map(a => (path.isAbsolute(a) ? a : path.resolve(process.cwd(), a)))
  : collectDefaultTargets();

if (targets.length === 0) {
  console.error('[notes] 没有待扫描的文件');
  process.exit(2);
}

let total = 0;
let missingUpdateSection = 0;

for (const file of targets) {
  if (!fs.existsSync(file)) {
    console.error(`[notes] 文件不存在：${file}`);
    process.exit(2);
  }

  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const isReadme = path.basename(file).toLowerCase() === 'readme.md';
  const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/') || file;

  let sectionNote = '';
  if (isReadme) {
    const section = extractUpdateSection(raw);
    if (!section) {
      console.error(`[notes] ${rel}：缺少"更新"章节（需要二级标题，标题含"更新"）`);
      missingUpdateSection++;
      continue;
    }
    sectionNote = `（更新章节自第 ${section.startLine} 行起）`;
  }

  const violations = scanText(raw, lexicon.rules);
  total += violations.length;

  if (violations.length === 0) {
    console.log(`  PASS ${rel}${sectionNote}`);
    continue;
  }

  console.error(`  FAIL ${rel}：${violations.length} 处违规${sectionNote}`);
  for (const v of violations.slice(0, 100)) {
    console.error(`    ${rel}:${v.line} [${v.ruleId} ${v.desc}] → ${v.match}`);
  }
  if (violations.length > 100) {
    console.error(`    …其余 ${violations.length - 100} 处省略`);
  }
}

console.log(`\n[notes] 词表：${path.relative(REPO_ROOT, lexicon.source).replace(/\\/g, '/')}`);
console.log(`[notes] 扫描 ${targets.length} 个文件，违规 ${total} 处，缺失更新章节 ${missingUpdateSection} 处`);
process.exit(total === 0 && missingUpdateSection === 0 ? 0 : 1);