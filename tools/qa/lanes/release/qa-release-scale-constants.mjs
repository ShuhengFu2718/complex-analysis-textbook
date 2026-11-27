/* qa-release-scale-constants.mjs —— 硬编码规模常数的全仓普查（★R-05）
 *
 * ★R-05  全仓 verify-*.mjs / audit-*.mjs / test-*.ps1 中不再出现随内容规模变化的硬编码常量
 *         （章数 / 条目数 / 步骤数 / 题数）
 *
 * 背景：QA-01-release-001（P0）的形态是「断言里写死了随内容变化的规模数」
 *       —— verify-local.mjs 曾写死 `chapters.length === 7`，内容扩到 15 章后自检恒失败、
 *       apply-update 恒回退 ⇒ 发行更新链路对当前内容完全不可用。
 *       本用例把这条形态推广到全仓，并对每个命中点给出「与当前内容实际规模的对照」。
 *
 * 判据（机械、可复算）：
 *   命中 = 「一个 ≥2 的整数常量」 与 「内容规模类集合的 size」 直接比较
 *   内容规模类集合 = 表达式里出现下列标识符之一：
 *     chapter(s) / entry / entries / step(s) / hole(s) / question(s) / task(s) /
 *     item(s) / walkthrough / missing / excluded / outline / segment / qmd / unit(s)
 *   排除：0 与 1（结构性常量）；端口 / 超时 / 字节上限等非规模语义（由标识符白名单排除）。
 *
 * 用法：node qa-release-scale-constants.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

/* ---- 扫描范围：全仓 verify-*.mjs / audit-*.mjs / test-*.ps1（排除工位与依赖目录） ----
   扫描根可用 C5_SCAN_ROOT 覆盖（用于对「某个历史快照」重跑同一扫描器，保留可复现的红证据）。 */
const SCAN_BASE = process.env.C5_SCAN_ROOT ? path.resolve(process.env.C5_SCAN_ROOT) : REPO;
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
const targets = files.filter(f => NAME_RE.test(path.basename(f))).sort();

/* ---- 规模类标识符 ---- */
/* 比较表达式：<集合表达式>.<length|size|count> <比较符> <数字>  或  <数字> <比较符> <集合表达式>.<length|size|count>
   注意：可选链 `?.length` 也要能匹配（集合表达式末尾允许 `?.`） */
const EXPR = '[A-Za-z_$][\\w$]*(?:(?:\\.|\\?\\.)[A-Za-z_$][\\w$]*)*\\??\\.(?:length|size|count)';
const CMP_RE = new RegExp(`(${EXPR})\\s*(===|==|!==|!=|>=|<=|>|<)\\s*(\\d+)|(\\d+)\\s*(===|==|!==|!=|>=|<=|>|<)\\s*(${EXPR})`, 'g');

/* 规模词分级：一级 = 判据原文点名的四类（章数/条目数/步骤数/题数）；二级 = 由内容派生的子结构计数 */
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
    // 注释行不计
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
      const word = SCALE_WORDS.find(w => lower.includes(w));
      if (!word) continue;
      const tier = TIER1.includes(word) ? 1 : 2;
      hits.push({
        file: path.relative(SCAN_BASE, f).replace(/\\/g, '/'),
        line: i + 1,
        expr, op, num, word, tier,
        text: t.slice(0, 200),
      });
    }
  });
}

console.log(`扫描文件 ${targets.length} 个（verify-*.mjs / audit-*.mjs / test-*.ps1）`);
console.log(`命中 ${hits.length} 处`);
for (const h of hits) console.log(`   ${h.file}:${h.line}  ${h.expr} ${h.op} ${h.num}   [规模词 ${h.word}]`);

/* ---- 与当前内容实际规模对照（让每个命中点可判定是「仍有效」还是「已陈旧」） ---- */
const contentRoot = path.join(SCAN_BASE, 'Channal_3_Content');
const planDir = path.join(contentRoot, '03_步骤元数据', 'chapter-tasks');
const chapterKeys = [];
try {
  if (fs.existsSync(planDir)) {
    for (const n of fs.readdirSync(planDir)) {
      if (/\.(ya?ml|json)$/i.test(n)) chapterKeys.push(n.replace(/\.(ya?ml|json)$/i, ''));
    }
  }
} catch { /* 内容登记表不可读则留空 */ }

const liveScale = {
  chapterPlanFiles: chapterKeys.length,
  chapterKeys: chapterKeys.slice(0, 40),
};

console.log(`内容登记表登记章键 ${liveScale.chapterPlanFiles} 个`);

A.ok('★R-05 扫描范围覆盖 verify-*.mjs / audit-*.mjs / test-*.ps1（文件数 > 20）', targets.length > 20,
  `扫描 ${targets.length} 个文件`);

/* 每个命中点单独一条断言：不允许存在硬编码规模常数 */
for (const h of hits) {
  A.ok(`★R-05 ${h.file}:${h.line} 无硬编码规模常数（${h.expr} ${h.op} ${h.num}）`, false,
    `规模词=${h.word}（${h.tier === 1 ? '一级：章/条目/步骤/题数' : '二级：内容派生子结构计数'}）；当前章计划文件 ${liveScale.chapterPlanFiles} 个`);
}

/* 兜底：verify-local.mjs 的「本地版回归」不得再出现章数硬编码（QA-01-release-001 的形态） */
const vlPath = path.join(REPO, 'Channal_5_Windows', 'server', 'verify-local.mjs');
const vlText = fs.existsSync(vlPath) ? fs.readFileSync(vlPath, 'utf8') : '';
A.ok('★R-05 verify-local.mjs 的课程完整性断言仍是结构性判据（章数 > 0 且含 ch03）',
  /chapters\.length\s*>\s*0/.test(vlText) && /chKeys\.includes\('ch03'\)|includes\('ch03'\)/.test(vlText),
  vlText.split(/\r?\n/).filter(l => /chapters\.length|ch03/.test(l)).slice(0, 3).join(' | ').slice(0, 200));
A.ok('★R-05 verify-local.mjs 不含 `chapters.length === <数字>` 形式的章数硬编码',
  !/chapters\.length\s*===?\s*\d/.test(vlText), '');

const evidence = {
  round: '02', lane: 'release', test: 'scale-constants',
  scannedFiles: targets.length, hitCount: hits.length, hits, liveScale,
};
const ev = dumpEvidence('scale-constants.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
