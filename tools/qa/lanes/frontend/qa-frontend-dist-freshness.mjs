/* qa-frontend-dist-freshness.mjs —— 入库构建产物 web/dist 与源码 web/src 的一致性
 *
 * 覆盖方向（round-01 frontend 泳道 · ideas.md「dist 与 src 一致性」「构建产物内嵌答案」）：
 *   ① 指纹比对：以 copy.js 的**被接线**文案 + 关键组件的运行时契约串为探针，
 *      核对入库 dist 是否落后于源码；
 *   ② 死文案与「产物缺失」的因果判定：把 copy.js 中「从未接线」的键排除后，
 *      剩余缺失才说明 dist 真的落后（否则是死文案而非产物陈旧）；
 *   ③ 答案泄露的**溯源判定**：题库答案串出现在 dist 中时，区分
 *      「前端源码自带（与题库字面撞车）」与「产物内嵌题库数据（真正的泄露）」——
 *      两者修复方向完全不同：前者改前端模板，后者才需要动构建/分发；
 *   ④ 泄���严重度判定：撞车串若同时包含某道可判题的**挖空答案**，则属真实泄露面。
 *
 * 纯 Node ESM，只读源码与产物，不重新构建、不改写产物。
 * 用法：node qa-frontend-dist-freshness.mjs
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, LANE_ROOT, CONTENT, dumpEvidence } from '../_ctx.mjs';

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.error(`FAIL ${name}${extra ? ' :: ' + extra : ''}`); }
};
const section = t => console.log(`\n--- ${t} ---`);
const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');
const walk = (dir, exts, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, exts, out);
    else if (exts.some(e => n.endsWith(e))) out.push(p);
  }
  return out;
};

/* ---------------- 载入源码素材 ---------------- */
const srcFiles = walk(SRC, ['.js', '.jsx']);
const allSrcText = srcFiles.map(f => read(f)).join('\n');
const copyMod = await import(new URL(`file://${path.join(SRC, 'content', 'copy.js').replace(/\\/g, '/')}`).href);
const COPY = copyMod.COPY;

const flatCopy = {};
(function walkCopy(node, prefix) {
  for (const [k, v] of Object.entries(node)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) walkCopy(v, p);
    else flatCopy[p] = v;
  }
})(COPY, '');

/* 被组件真实引用的 COPY 路径（仅统计**可达模块**中的引用：死组件里的引用不算接线） */
const JS_METHODS = new Set(['replace', 'map', 'filter', 'join', 'split', 'trim', 'toUpperCase', 'toLowerCase', 'includes', 'length', 'slice', 'replaceAll', 'padStart', 'padEnd']);

/* ---- 导入图可达性（自主入口 main.jsx） ---- */
const importOf = (file) => {
  const out = [];
  const s = read(file);
  for (const m of s.matchAll(/(?:^|\n)\s*import\s+[^;]*?from\s+['"](\.[^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(file), m[1]);
    for (const cand of [target, target + '.js', target + '.jsx', path.join(target, 'index.js')]) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) { out.push(cand); break; }
    }
  }
  return out;
};
const entryFile = path.join(SRC, 'main.jsx');
const reachable = new Set([entryFile]);
{
  const stack = [entryFile];
  while (stack.length) {
    const f = stack.pop();
    for (const nxt of importOf(f)) if (!reachable.has(nxt)) { reachable.add(nxt); stack.push(nxt); }
  }
}
const unreachableModules = srcFiles.filter(f => !reachable.has(f)).map(f => rel(f));

/* 工具链专用模块（由产品自带的离线门禁消费，本就不该进产物）。
   注意：只认**产品自带**门禁（Channal_5_Windows/tools 与 verify-*.mjs），
   不认本 QA 泳道的测试脚本 —— 测试脚本读它不代表产品用它。 */
const TOOL_CONSUMERS = ['Channal_5_Windows/tools', 'Channal_5_Windows/verify-v15.mjs', 'Channal_5_Windows/verify-v16.mjs', 'Channal_5_Windows/verify-v15.frozen.mjs'];
const toolDirs = TOOL_CONSUMERS.map(p => path.join(REPO, p)).filter(p => fs.existsSync(p));
const toolText = toolDirs.map(d => {
  if (fs.statSync(d).isFile()) return read(d);
  return walk(d, ['.mjs', '.js', '.ps1']).map(f => read(f)).join('\n');
}).join('\n');
const toolOnlyModules = unreachableModules.filter(m => toolText.includes(path.basename(m)));
const trulyDeadModules = unreachableModules.filter(m => !toolText.includes(path.basename(m)));

const copyRefs = [];
for (const f of srcFiles) {
  if (path.basename(f) === 'copy.js') continue;
  read(f).split(/\r?\n/).forEach((line, i) => {
    for (const m of line.matchAll(/\bCOPY\.([A-Za-z0-9_.]+)/g)) copyRefs.push({ file: rel(f), line: i + 1, path: m[1], reachable: reachable.has(f) });
  });
}
const usedPaths = new Set();
for (const r of copyRefs) {
  if (!r.reachable) continue;                 /* 死模块中的引用不算接线 */
  if (r.path.includes('[')) continue;
  const segs = r.path.split('.');
  while (segs.length > 1 && JS_METHODS.has(segs[segs.length - 1])) segs.pop();
  usedPaths.add(segs.join('.'));
}
const isUsed = key => {
  if (usedPaths.has(key)) return true;
  for (const u of usedPaths) if (u.startsWith(key + '.') || key.startsWith(u + '.')) return true;
  return false;
};
const deadKeys = Object.keys(flatCopy).filter(k => !isUsed(k));

/* 死模块（不可达）中的 copy 引用：引用存在但组件本身进不了产物 */
const copyRefsInDeadModules = copyRefs.filter(r => !r.reachable);

/* ---------------- 载入产物 ---------------- */
section('① 载入入库构建产物');

const distJs = walk(DIST, ['.js']);
if (!distJs.length) {
  check('构建产物存在（dist/assets/index-*.js）', false, '未找到 dist JS 产物');
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
}
const bundle = distJs.map(f => read(f)).join('\n');
const mainBundle = distJs.find(f => /index-.*\.js$/.test(f)) || distJs[0];
check('入库 dist 主产物存在且非空', bundle.length > 1000, `${rel(mainBundle)}（${bundle.length} 字节）`);

/* ---------------- ② 指纹比对：被接线的 copy.js 文案必须出现在产物中 ---------------- */
section('② 指纹比对：被接线文案 vs 入库产物');

const copyValues = Object.values(flatCopy)
  .flatMap(v => (Array.isArray(v) ? v : [v]))
  .filter(v => typeof v === 'string' && v.length >= 3 && /[一-龥]/.test(v));
const missingAll = copyValues.filter(v => !bundle.includes(v) && !bundle.includes(v.replace(/"/g, '\\"')));
const missingLive = missingAll.filter(v => {
  /* 该文案对应的键是否被接线 */
  for (const [k, val] of Object.entries(flatCopy)) {
    const arr = Array.isArray(val) ? val : [val];
    if (arr.includes(v) && isUsed(k)) return true;
  }
  return false;
});
const missingDead = missingAll.filter(v => !missingLive.includes(v));

dumpEvidence('frontend-dist-copy-fingerprint.json', {
  totalCopyValues: copyValues.length,
  missingAll: missingAll.map(v => v.slice(0, 80)),
  missingLive: missingLive.map(v => v.slice(0, 80)),
  missingDead: missingDead.map(v => v.slice(0, 80)),
  deadKeys,
  unreachableModules,
  copyRefsInDeadModules
});
check('被接线的 copy.js 文案全部出现在入库产物中（dist 未落后于源码）', missingLive.length === 0,
  missingLive.slice(0, 8).map(v => `"${v.slice(0, 40)}"`).join(' || '));
check('产物缺失文案可由「死文案 / 死模块」完全解释（缺失 == 未接线）',
  missingDead.length === missingAll.length,
  `产物缺失 ${missingAll.length} 条，其中被接线却缺失 ${missingLive.length} 条（死文案 ${missingDead.length} 条）`);
check('src 下所有模块均可达自主入口 main.jsx（无死组件模块；工具链专用模块除外）', trulyDeadModules.length === 0,
  `真正死模块：${trulyDeadModules.join(', ')}（其引用的 copy 文案 ${copyRefsInDeadModules.filter(r => trulyDeadModules.includes(r.file)).map(r => r.file + ':' + r.line + ' COPY.' + r.path).join(', ')} 一并进不了产物）`);
check('purify.js（前端字段白名单防线）必须被至少一个运行时组件接线', !trulyDeadModules.some(m => /purify\.js$/.test(m)),
  'web/src/content/purify.js 自述为「第二道前端防线」，但 src 内无任何模块 import 它 —— 防线在产物中不存在');
console.log(`INFO 工具链专用模块（不进产物属设计预期）：${toolOnlyModules.join(', ')}`);

/* 关键组件的运行时契约串（DOM id / 事件名 / 判定文案）—— 源码新增即应进产物 */
const functionalProbes = [
  'c5-backend-down', 'c5-prefs', 'study-scroll', 'unit-reader', 'proof-tasks', 'study-task',
  'gate-read', 'gate-exercises', 'gate-formal', 'gate-summary',
  '填入示例', '填空式证明', '自由练习', '判卷排队中', '查看参考答案与解析', '本机进行判定'
];
const missingProbes = functionalProbes.filter(p => !bundle.includes(p));
dumpEvidence('frontend-dist-functional-probes.json', { functionalProbes, missingProbes });
check('关键运行时契约串全部命中入库产物（dist 未落后于源码）', missingProbes.length === 0,
  `缺失：${missingProbes.join(', ')}`);

/* ---------------- ③ 答案泄露溯源判定 ---------------- */
section('③ 构建产物答案泄露的溯源判定');

const yamlMod = (await import(new URL(`file://${path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs').replace(/\\/g, '/')}`).href)).default;

/* 收集题库答案类串 + 挖空答案（用于严重度判定） */
const secrets = [];
const holeAnswers = [];
const seen = new Set();
const pushSecret = (kind, val) => {
  const s = String(val ?? '').trim();
  if (s.length >= 12 && !seen.has(s)) { seen.add(s); secrets.push({ kind, value: s }); }
};
const collectFrom = (doc, kind) => {
  if (doc == null) return;
  /* 挖空答案按 step 归属登记（用于判定撞车串是否覆盖某道可判题的答案） */
  for (const step of (doc.steps || [])) {
    if (!step || typeof step !== 'object') continue;
    for (const h of (step.holes || [])) {
      if (h && typeof h === 'object' && typeof h.answer === 'string' && h.answer.trim()) {
        holeAnswers.push({ stepId: step.stepId || null, key: h.key, answer: h.answer, match: h.match });
      }
    }
  }
  (function walkNode(node) {
    if (node == null) return;
    if (Array.isArray(node)) { node.forEach(walkNode); return; }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (k === 'answer' || k === 'match' || k === 'reference' || k === 'walkthrough' || k === 'distractors') {
          if (typeof v === 'string') pushSecret(`${kind}.${k}`, v);
          else if (v && typeof v === 'object') {
            for (const [k2, v2] of Object.entries(v)) {
              if (typeof v2 === 'string') pushSecret(`${kind}.${k}.${k2}`, v2);
              else if (Array.isArray(v2)) v2.forEach(x => { if (typeof x === 'string') pushSecret(`${kind}.${k}.${k2}`, x); });
            }
          } else if (Array.isArray(v)) v.forEach(x => { if (typeof x === 'string') pushSecret(`${kind}.${k}`, x); });
        }
        walkNode(v);
      }
    }
  })(doc);
};
for (const f of walk(path.join(CONTENT, '03_步骤元数据', 'quiz-bank'), ['.yaml'])) {
  try { collectFrom(yamlMod.load(read(f)), path.basename(f, '.yaml')); } catch { /* 解析失败跳过 */ }
}
for (const f of walk(path.join(CONTENT, '03_步骤元数据', 'logic-bank'), ['.yaml'])) {
  try { collectFrom(yamlMod.load(read(f)), path.basename(f, '.yaml')); } catch { /* 解析失败跳过 */ }
}
check('答案泄露扫描样本量充足（>= 50 条答案类串）', secrets.length >= 50, `实际 ${secrets.length} 条`);

/* 产物命中 → 溯源：是否同时出现在前端源码？ */
const leaks = [];
for (const s of secrets) {
  if (!bundle.includes(s.value)) continue;
  const inSrc = allSrcText.includes(s.value);
  /* 挖空答案是否被该命中串覆盖（真正的可判答案泄露面） */
  const hitHoles = holeAnswers.filter(h => s.value.includes(h.answer) && h.answer.length >= 3);
  leaks.push({
    kind: s.kind,
    value: s.value.slice(0, 200),
    inFrontendSource: inSrc,
    sourceHit: inSrc ? 'web/src（前端自带字面量）' : '未知来源（产物内嵌）',
    coveredHoleAnswers: hitHoles.map(h => `${h.stepId}::${h.key}=${h.answer}`),
    verdict: inSrc ? '源码自带（与题库字面撞车）' : '产物内嵌题库数据（真实泄露）'
  });
}
dumpEvidence('frontend-dist-answer-leak-attribution.json', { checkedSecrets: secrets.length, leaks });

const embeddedLeaks = leaks.filter(l => !l.inFrontendSource);
const collidingLeaks = leaks.filter(l => l.inFrontendSource);
const collidingWithHole = collidingLeaks.filter(l => l.coveredHoleAnswers.length > 0);

check('构建产物未内嵌题库数据（答案 / 参考解析 / 挖空答案不得随产物下发）',
  embeddedLeaks.length === 0,
  embeddedLeaks.map(l => `${l.kind}: ${l.value.slice(0, 80)}`).join(' || '));
check('产物中与题库撞车的字面量不得覆盖任何可判题的挖空答案（否则构成真实答案泄露）',
  collidingWithHole.length === 0,
  collidingWithHole.map(l => `${l.kind}: "${l.value.slice(0, 60)}" 覆盖了 ${l.coveredHoleAnswers.join(', ')}`).join(' || '));

console.log('\n--- 附：产物中与题库撞车的字面量溯源 ---');
for (const l of collidingLeaks) {
  console.log(`  [撞车] ${l.kind} :: ${l.value.slice(0, 90)}`);
  console.log(`         来源=${l.sourceHit}；覆盖挖空答案=${l.coveredHoleAnswers.join(', ') || '无'}`);
}
for (const l of embeddedLeaks) {
  console.log(`  [内嵌] ${l.kind} :: ${l.value.slice(0, 90)}  ← 产物独有，未见于 web/src`);
}

/* ---------------- ④ 产物与源码的规模一致性（粗粒度） ---------------- */
section('④ 产物与源码规模一致性');

const distIdxHtml = read(path.join(DIST, 'index.html'));
const assetRefs = [...distIdxHtml.matchAll(/(?:src|href)="\/?(assets\/[^"]+)"/g)].map(m => m[1]);
const missingAssets = assetRefs.filter(a => !fs.existsSync(path.join(DIST, a)));
check('index.html 引用的静态资源均存在于 dist', missingAssets.length === 0,
  `缺失：${missingAssets.join(', ')}`);

/* 源码中出现的组件级中文短语抽样：任一被接线组件的独特句子都应出现在产物 */
const distinctive = [];
for (const f of srcFiles) {
  const s = read(f);
  for (const m of s.matchAll(/['"`]([^'"`\n]*[一-龥][^'"`\n]{6,})['"`]/g)) {
    const v = m[1];
    if (v.length < 8 || v.length > 60) continue;
    if (/[${}<>=/\\]/.test(v)) continue;
    distinctive.push({ file: rel(f), value: v });
  }
}
const distinctiveMissing = distinctive.filter(d => !bundle.includes(d.value));
/* 只统计「该文案所在文件被引用进产物」的情形：无法直接判定，故按文件聚合报告 */
const byFile = {};
for (const d of distinctiveMissing) byFile[d.file] = (byFile[d.file] || 0) + 1;
dumpEvidence('frontend-dist-distinctive-missing.json', { byFile, sample: distinctiveMissing.slice(0, 40) });
console.log(`INFO 源码中未在产物出现的独特中文字面量：${distinctiveMissing.length} 条（其中死文案 ${missingDead.length} 条已单列）`);
console.log(`INFO 按文件分布：${Object.entries(byFile).map(([f, n]) => `${f}×${n}`).join(', ')}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
