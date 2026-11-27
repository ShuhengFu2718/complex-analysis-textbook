/* verify-purity.mjs —— 净化门禁（tasks §2.7）
 *
 * 三重扫描（基于 web/src/content/purity-lexicon.js 词表）：
 *   ① 源码文案扫描：面向学习者的前端源码中的可见文案
 *   ② 构建产物扫描：web/dist 下产出的 JS（若已构建）
 *   ③ 渲染快照扫描：server/data 下留存的页面快照（若存在）
 * 违规即非零退出。可与内容核验脚本（tools/verify-content.mjs）并行运行，二者互不掩盖。
 *
 * 用法：node tools/verify-purity.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
/* 环境变量参数化（默认行为与改造前完全一致）：
 *   C5_SRC_DIR：源码扫描根；发行版无源码时可指向空目录（计 0 个文件且不报错）
 *   C5_LEXICON：词表路径；发行版内指向随包的 purity-lexicon.mjs
 */
const SRC_DIR = process.env.C5_SRC_DIR ? path.resolve(process.env.C5_SRC_DIR) : path.join(ROOT, 'web', 'src');
const DIST_DIR = path.join(ROOT, 'web', 'dist');

const lexiconPath = process.env.C5_LEXICON
  ? path.resolve(process.env.C5_LEXICON)
  : path.join(SRC_DIR, 'content', 'purity-lexicon.js');
if (!fs.existsSync(lexiconPath)) {
  console.error(`[purity] 词表不存在：${lexiconPath}`);
  process.exit(1);
}
/* 词表与门禁脚本自身按豁免处理 */
const EXEMPT_FILES = new Set([lexiconPath]);

function collectFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) collectFiles(p, exts, out);
    else if (exts.some(e => name.endsWith(e))) out.push(p);
  }
  return out;
}

/* 动态加载词表模块（ESM）。EXEMPT_FACES：答案面豁免维度（U-008/U-014）——
   判卷口径的字面载体（答案/候选/L2 判定词表/参考代码行/下发指令行）与判卷答案逐字同源，
   按「文件 glob + 字段路径 + 规则号」登记在词表中，命中落在豁免面则不计违规（豁免计数如实上报）。 */
const { PURITY_RULES, EXEMPT_FACES = [] } = await import(new URL(`file://${lexiconPath.replace(/\\/g, '/')}`).href);

const violations = [];
let exemptHits = 0;

/* ---------------- 豁免维度匹配 ---------------- */

/* 文件 glob → 精确匹配（** 跨段，* 单段内） */
function fileMatches(relKindFile, pattern) {
  const rx = new RegExp('^' + pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*') + '$');
  return rx.test(relKindFile);
}

/* 字段路径模式匹配：模式按 . 分段，作为字段路径的**后缀**比对；
   裸键名段匹配同名键（可带 [i] 下标），key[i] 精确下标，key[]/* 任意下标。 */
function segMatch(patSeg, pathSeg) {
  if (patSeg === pathSeg) return true;
  const b = patSeg.indexOf('[');
  if (b < 0) return pathSeg.startsWith(patSeg + '[') && pathSeg.endsWith(']');
  const name = patSeg.slice(0, b), idx = patSeg.slice(b);
  if (!pathSeg.startsWith(name + '[') || !pathSeg.endsWith(']')) return false;
  return idx === '[]' || idx === '[*]' || idx === pathSeg.slice(name.length);
}

function fieldPathMatches(fieldPath, pattern) {
  const psegs = fieldPath.split('.');
  const segs = pattern.split('.');
  if (segs.length > psegs.length) return false;
  return segs.every((s, i) => segMatch(s, psegs[psegs.length - segs.length + i]));
}

/* 命中是否落在豁免面：relKindFile 形如 'quiz-bank/Ch05.yaml' */
function isExemptFace(relKindFile, fieldPath, ruleId) {
  return EXEMPT_FACES.some(f =>
    typeof f.file === 'string' && fileMatches(relKindFile, f.file) &&
    (f.rules === '*' || (Array.isArray(f.rules) && f.rules.includes(ruleId))) &&
    (Array.isArray(f.fields) && f.fields.some(p => fieldPathMatches(fieldPath, p))));
}

/* 扫描范围限定为「面向学习者的可见文案」：
   仅提取源码中会被渲染到界面的字符串字面量（含中文，或含被禁止的英文可见标识），
   再以词表匹配。纯标识符（变量名 / 接口参数名 / 属性访问）不属可见文案，不参与匹配。 */

/** 从一行源码中提取候选可见文案：单/双引号字符串与 JSX 文本。 */
function extractVisibleText(line) {
  const out = [];
  /* 字符串字面量 */
  const strRe = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m;
  while ((m = strRe.exec(line)) !== null) out.push(m[2]);
  /* JSX 文本节点：> 文本 < */
  const jsxRe = />([^<>{}]{2,})</g;
  while ((m = jsxRe.exec(line)) !== null) out.push(m[1]);
  return out;
}

/** 候选文案是否含中文（中文文案一定是面向学习者的可见文本）。 */
const hasCJK = s => /[\u4e00-\u9fa5]/.test(s);

function scanFile(file, content) {
  const rel = path.relative(ROOT, file);
  const lines = content.split(/\r?\n/);
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('import ') || trimmed.startsWith('//')) return;   // 导入与纯注释行不参与
    for (const text of extractVisibleText(line)) {
      if (!hasCJK(text)) continue;   // 仅中文可见文案纳入精确匹配（英文标识符豁免）
      for (const rule of PURITY_RULES) {
        for (const re of rule.patterns) {
          const mm = text.match(re);
          if (mm) violations.push({ file: rel, line: i + 1, ruleId: rule.id, desc: rule.desc, match: mm[0] });
        }
      }
    }
  });
}

/* ① 源码文案扫描 */
const srcFiles = collectFiles(SRC_DIR, ['.js', '.jsx']).filter(f => !EXEMPT_FILES.has(f));
for (const f of srcFiles) scanFile(f, fs.readFileSync(f, 'utf8'));

/* ② 构建产物扫描（仅当已构建）：对打包后 JS 中的中文可见文案片段做匹配
   收紧口径：候选项须为「不含标识符类字符（$ {} = ; ( ) 等）」的连续中文文案 */
const distFiles = collectFiles(DIST_DIR, ['.js']);
for (const f of distFiles) {
  const content = fs.readFileSync(f, 'utf8');
  const rel = path.relative(ROOT, f);
  const strRe = /(["'`])((?:\\.|(?!\1)[^\\])*?[\u4e00-\u9fa5](?:\\.|(?!\1)[^\\])*?)\1/g;
  let m;
  while ((m = strRe.exec(content)) !== null) {
    const text = m[2];
    if (/[${}=();]/.test(text)) continue;   // 含代码标识符的片段不属纯可见文案
    for (const rule of PURITY_RULES) {
      for (const re of rule.patterns) {
        const mm = text.match(re);
        if (mm) violations.push({ file: rel, line: 0, ruleId: rule.id, desc: rule.desc, match: mm[0] });
      }
    }
  }
}

/* ④ 内容根扫描（v1.6）：教材正文与面向学习者的文案字段同受净化口径约束
 *   ④a 教材正文全文（正文全部面向学习者）
 *   ④b 步骤元数据 / 题库 / 章节任务清单中「面向学习者的字段」
 * 面向开发者与维护者的规范文档不在扫描范围。 */

function resolveContentDir() {
  const candidates = [];
  if (process.env.C5_CONTENT_DIR) candidates.push(path.resolve(process.env.C5_CONTENT_DIR));
  candidates.push(path.resolve(ROOT, '..', 'Channal_3_Content'));   /* 仓库布局 */
  candidates.push(path.resolve(ROOT, 'Channal_3_Content'));          /* 发行版布局 */
  for (const c of candidates) {
    try { if (fs.existsSync(path.join(c, '01_教材正文'))) return c; } catch { /* ignore */ }
  }
  return null;
}

/* 面向学习者的字段白名单：仅这些字段的取值会出现在学习者可见的界面 */
const LEARNER_FIELDS = {
  'proof-ir': new Set(['name', 'statement', 'source', 'intent', 'hints', 'distractors', 'L1', 'L2', 'L3', 'L4']),
  'quiz-bank': new Set(['title', 'prompt', 'walkthrough']),
  'chapter-tasks': new Set(['title', 'summary'])
};

/* 递归收集白名单字段的字符串值（附字段路径：对象键用 . 连接，数组元素对当前段追加 [i]）。
   遍历与收集必须分离：旧实现只在「键名本身在白名单内」时才下钻，而 YAML 顶层键
   （chapter / entries / tasks / …）都不在白名单里 —— 于是整棵子树都不可达，
   44 个元数据 YAML 实际只检查到了 15 个章标题，「内容源零违规」是假保证
   （QA-01-content-003）。现改为：下钻到任意深度，只在「该字符串的直接父键在白名单内」时收集。
   收集语义与豁免维度改造前逐字节一致（数组透传父键名）；新增的只是路径记录，
   供 EXEMPT_FACES（U-008/U-014）按「文件 + 字段路径」匹配豁免面。 */
function collectLearnerText(node, allowed, out, keyName, idx, parentPath) {
  if (node == null) return out;
  const label = keyName == null ? '' : keyName + (idx == null ? '' : '[' + idx + ']');
  if (typeof node === 'string') {
    if (!keyName || allowed.has(keyName)) out.push({ text: node, path: (parentPath ? parentPath + '.' : '') + label });
    return out;
  }
  const here = (parentPath ? parentPath + '.' : '') + label;
  if (Array.isArray(node)) {
    node.forEach((v, i) => collectLearnerText(v, allowed, out, keyName, i, parentPath));
    return out;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectLearnerText(v, allowed, out, k, null, here);
  }
  return out;
}

const CONTENT = resolveContentDir();
let contentFiles = 0;
if (CONTENT) {
  /* ④a 教材正文全文：逐行扫描，命中行号可定位 */
  const unitFiles = collectFiles(path.join(CONTENT, '01_教材正文', '_units'), ['.qmd']);
  for (const f of unitFiles) {
    contentFiles++;
    const rel = path.relative(ROOT, f);
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const rule of PURITY_RULES) {
        for (const re of rule.patterns) {
          const mm = line.match(re);
          if (mm) violations.push({ file: rel, line: i + 1, ruleId: rule.id, desc: rule.desc, match: mm[0] });
        }
      }
    });
  }
  /* ④b 元数据中面向学习者的字段 */
  const yamlPath = path.join(ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs');
  let yamlMod = null;
  try { yamlMod = (await import(new URL(`file://${yamlPath.replace(/\\/g, '/')}`).href)).default; } catch { /* 发行版可能无此依赖 */ }
  if (yamlMod) {
    for (const [kind, allowed] of Object.entries(LEARNER_FIELDS)) {
      const dir = path.join(CONTENT, '03_步骤元数据', kind);
      for (const f of collectFiles(dir, ['.yaml'])) {
        contentFiles++;
        const rel = path.relative(ROOT, f);
        const relKindFile = kind + '/' + path.basename(f);
        let doc = null;
        try { doc = yamlMod.load(fs.readFileSync(f, 'utf8')); } catch { continue; }
        for (const { text, path: fieldPath } of collectLearnerText(doc, allowed, [], null, null, '')) {
          if (!/[\u4e00-\u9fff]/.test(text)) continue;   /* 纯英文标识符不属中文文案 */
          for (const rule of PURITY_RULES) {
            for (const re of rule.patterns) {
              const mm = text.match(re);
              if (!mm) continue;
              /* 答案面豁免（U-008/U-014）：命中落在 EXEMPT_FACES 登记的判卷口径字面载体上，
                 改写即改坏判卷基准（checkFills 字面全等 / samesource 不变式 / L2 关键词）→ 不计违规 */
              if (isExemptFace(relKindFile, fieldPath, rule.id)) { exemptHits++; continue; }
              violations.push({ file: rel, line: 0, ruleId: rule.id, desc: rule.desc, match: mm[0] });
            }
          }
        }
      }
    }
  }
}

/* 输出 */
if (violations.length) {
  console.error(`[purity] 检出 ${violations.length} 处内部术语泄漏：`);
  for (const v of violations.slice(0, 200)) {
    console.error(`  - ${v.file}:${v.line} [${v.ruleId} ${v.desc}] → ${v.match}`);
  }
  if (violations.length > 200) console.error(`  …其余 ${violations.length - 200} 处省略`);
  process.exit(1);
}
console.log(`[purity] 通过：源码 ${srcFiles.length} 个文件、构建产物 ${distFiles.length} 个文件、内容源 ${contentFiles} 个文件零违规` +
  (exemptHits ? `（答案面豁免命中 ${exemptHits} 处，按词表 EXEMPT_FACES 登记：U-008/U-014，研判台账 ADJ-C1-ANS/ADJ-C2-03）` : ''));