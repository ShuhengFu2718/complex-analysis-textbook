/* qa-frontend-purity-leak.mjs —— 前端内部标识泄露 / 答案泄露 / 文案纯度门禁
 *
 * 覆盖方向（round-01 frontend 泳道）：
 *   ① 内部标识泄露：web/src/** 全量扫描 stepId / unitId / entryId / taskKey 等内部术语，
 *      区分「必要 API 参数」与「泄漏到学习者 UI 文案」（后者为缺陷）。
 *   ② API 响应体零内部术语：对实际 /api/view/* 响应做同一口径扫描。
 *   ③ 答案泄露：构建产物 web/dist/assets/index-*.js 内不得内嵌题库答案 / 参考解析 / 期望结论。
 *   ④ 文案纯度：content/copy.js 全部可见文案零禁用词 / 零占位符 / 零内部术语；
 *      并核对词表（purity-lexicon.js）是否覆盖了实际在用的内部术语（词表漏词亦为缺陷）。
 *   ⑤ 构建产物与源码一致性：以 copy.js 全部可见文案为探针，核对入库 dist 是否落后于源码。
 *
 * 纯 Node ESM，无新增依赖；只读源码与运行中的后端，不修改任何既有文件。
 * 用法：node qa-frontend-purity-leak.mjs
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, BASE, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence } from '../_ctx.mjs';

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${extra ? ' :: ' + extra : ''}`); }
};
const section = t => console.log(`\n--- ${t} ---`);

const read = f => fs.readFileSync(f, 'utf8');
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
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');

/* 证据落盘（工位 evidence/） */
const EVID = EVIDENCE_DIR;
fs.mkdirSync(EVID, { recursive: true });
const evidence = [];
const dump = (name, obj) => {
  evidence.push(dumpEvidence(name, obj));
};

/* ---------------- 词表 ---------------- */
const lexiconPath = path.join(SRC, 'content', 'purity-lexicon.js');
const { PURITY_RULES, scanText } = await import(new URL(`file://${lexiconPath.replace(/\\/g, '/')}`).href);

/* 实际在用的内部术语词表 */
const INTERNAL_VOCAB = [
  'stepId', 'unitId', 'entryId', 'taskId', 'taskKey', 'unitKey', 'entryKey',
  'chapterKey', 'scopeKey', 'slotKey', 'proof-ir', 'quiz-bank', 'proofIr', 'exitCheck', 'exit_check'
];

/* ---------------- ① 源码可见文案扫描 ---------------- */
section('① 源码可见文案内部术语扫描');

/* 提取一行源码中「会被渲染到界面」的字符串字面量与 JSX 文本。
   口径比 tools/verify-purity.mjs 更严：verify-purity 只看含中文的候选，
   本脚本不设中文门槛（英文内部标识同样不得出现在面向学习者的文案里）。 */
function extractVisibleText(line) {
  const out = [];
  const strRe = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m;
  while ((m = strRe.exec(line)) !== null) out.push({ kind: 'literal', text: m[2] });
  const jsxRe = />([^<>{}]{2,})</g;
  while ((m = jsxRe.exec(line)) !== null) out.push({ kind: 'jsx', text: m[1] });
  return out;
}

const isApiPath = t => /^\/?api(\/|$)|^\/assets\//.test(t);
const isCodeish = t => /[${}=;()]|\bimport\b|=>|\.jsx|\.js\b|\.css\b/.test(t);

const srcFiles = walk(SRC, ['.js', '.jsx']).filter(f => path.resolve(f) !== path.resolve(lexiconPath));
/* 字段名登记表（purify.js 的 ALLOW 白名单）登记的是「字段名」本身，不是学习者文案，
   单独由「白名单不得含内部字段名」一项断言守护，不计入文案扫描。 */
const isFieldRegistry = f => path.basename(f) === 'purify.js';

const srcHits = [];
const inlineCopy = [];   /* copy.js 单一来源被违反：组件内联中文正文文案 */
const titleStrings = []; /* document.title：浏览器标签页标题，单独归类 */

for (const f of srcFiles) {
  const lines = read(f).split(/\r?\n/);
  const isCopyFile = path.basename(f) === 'copy.js';
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('import ')) return;
    const commentOnly = trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*');
    for (const cand of extractVisibleText(line)) {
      const t = cand.text;
      if (!t || t.length < 2) continue;
      if (isApiPath(t) || isCodeish(t)) continue;

      if (!isFieldRegistry) {
        for (const h of scanText(t)) {
          srcHits.push({ file: rel(f), line: i + 1, kind: cand.kind, ruleId: h.ruleId, desc: h.desc, match: h.matches[0], text: t.slice(0, 120) });
        }
      }

      /* 内联中文文案（copy.js 之外）—— copy.js 声明为面向学习者文案的单一来源 */
      if (!isCopyFile && !commentOnly && /[\u4e00-\u9fa5]/.test(t) && t.length >= 4 && !isCodeish(t)) {
        if (/document\.title/.test(line)) titleStrings.push({ file: rel(f), line: i + 1, text: t.slice(0, 120) });
        else inlineCopy.push({ file: rel(f), line: i + 1, text: t.slice(0, 120) });
      }
    }
  });
}

dump('frontend-purity-src-hits.json', srcHits);
dump('frontend-purity-inline-copy.json', { inlineCopy, titleStrings });
check('源码可见文案零内部术语（词表口径，不限中文）', srcHits.length === 0,
  srcHits.slice(0, 6).map(h => `${h.file}:${h.line} [${h.ruleId}] ${h.match} | ${h.text}`).join(' || '));

/* 文案单一来源：组件内联学习者文案（copy.js 声明为唯一来源） */
const inlineByFile = {};
for (const h of inlineCopy) inlineByFile[h.file] = (inlineByFile[h.file] || 0) + 1;
check('组件未内联学习者正文文案（copy.js 单一来源）', inlineCopy.length === 0,
  `共 ${inlineCopy.length} 处：` + Object.entries(inlineByFile).map(([f, n]) => `${f}×${n}`).join(', '));

/* purify.js 白名单：不得放行词表判定为「内部元数据字段名」的字段 */
const purifyMod = await import(new URL(`file://${path.join(SRC, 'content', 'purify.js').replace(/\\/g, '/')}`).href);
const registryHits = [];
for (const [domain, fields] of Object.entries(purifyMod.ALLOW)) {
  for (const field of fields) {
    for (const h of scanText(field)) {
      registryHits.push({ domain, field, ruleId: h.ruleId, desc: h.desc });
    }
  }
}
dump('frontend-purity-allowlist-hits.json', registryHits);
check('purify.js 字段白名单不含内部元数据字段名', registryHits.length === 0,
  registryHits.map(h => `${h.domain}.${h.field}[${h.ruleId}]`).join(', '));

/* ---------------- ④ copy.js 可见文案纯度 ---------------- */
section('④ copy.js 文案纯度与键引用完整性');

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

const PLACEHOLDER_RE = /(TODO|FIXME|XXX+|TBD|lorem ipsum|占位|待填|待定|待补|\{\{[^}]+\}\})/i;
const copyHits = [];
const copyPlaceholders = [];
for (const [p, v] of Object.entries(flatCopy)) {
  for (const s of (Array.isArray(v) ? v : [v])) {
    if (typeof s !== 'string') continue;
    for (const h of scanText(s)) copyHits.push({ path: p, ruleId: h.ruleId, desc: h.desc, match: h.matches[0] });
    if (PLACEHOLDER_RE.test(s)) copyPlaceholders.push({ path: p, text: s.slice(0, 100) });
  }
}
dump('frontend-purity-copy-hits.json', { violations: copyHits, placeholders: copyPlaceholders });
check('copy.js 全部可见文案零禁用词', copyHits.length === 0,
  copyHits.slice(0, 6).map(h => `${h.path} [${h.ruleId}] ${h.match}`).join(' || '));
check('copy.js 无占位符 / 未完成文案', copyPlaceholders.length === 0,
  copyPlaceholders.slice(0, 6).map(h => `${h.path}: ${h.text}`).join(' || '));

/* 文案双源：组件内联的文案与 copy.js 已有条目逐字相同 —— 双源必然漂移（最高信号） */
const copyValueSet = new Set(
  Object.values(flatCopy).flatMap(v => (Array.isArray(v) ? v : [v])).filter(v => typeof v === 'string')
);
const duplicateCopy = inlineCopy.filter(h => copyValueSet.has(h.text));
dump('frontend-purity-duplicate-copy.json', duplicateCopy);
check('组件内联文案与 copy.js 已有条目逐字重复（文案双源）', duplicateCopy.length === 0,
  duplicateCopy.slice(0, 10).map(h => `${h.file}:${h.line} "${h.text}"`).join(' || '));

/* COPY 键引用完整性：组件里用到的 COPY.<path> 必须存在，
   否则 copy.js 的 t() 会回退显示键路径本身（界面直接出现 "chapter.studyTab"） */
const JS_METHODS = new Set(['replace', 'map', 'filter', 'join', 'split', 'trim', 'toUpperCase', 'toLowerCase', 'includes', 'length', 'slice', 'replaceAll', 'padStart', 'padEnd']);
const copyRefs = [];
for (const f of srcFiles) {
  if (path.basename(f) === 'copy.js') continue;
  const lines = read(f).split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/\bCOPY\.([A-Za-z0-9_.]+)/g)) copyRefs.push({ file: rel(f), line: i + 1, path: m[1] });
  });
}
const missingCopyKeys = [];
for (const r of copyRefs) {
  /* 动态下标（如 COPY.chapter.layerNames[t.designatedLayer]）不做静态校验 */
  if (r.path.includes('[')) continue;
  const segs = r.path.split('.');
  /* 去掉尾部 JS 方法调用（COPY.x.y.replace(...) → COPY.x.y） */
  while (segs.length > 1 && JS_METHODS.has(segs[segs.length - 1])) segs.pop();
  let cur = COPY, ok = true;
  for (const seg of segs) {
    if (cur == null || typeof cur !== 'object' || !(seg in cur)) { ok = false; break; }
    cur = cur[seg];
  }
  if (!ok) missingCopyKeys.push({ ...r, resolvedPath: segs.join('.') });
}
dump('frontend-purity-missing-copy-keys.json', missingCopyKeys);
check('组件引用的 COPY 键全部存在（无键路径回退）', missingCopyKeys.length === 0,
  missingCopyKeys.slice(0, 8).map(m => `${m.file}:${m.line} COPY.${m.path}`).join(' || '));

/* ---------------- ④ 词表覆盖（漏词检测） ---------------- */
section('④ 词表覆盖：内部术语漏词检测');

const srcAllText = srcFiles.map(f => read(f)).join('\n');
const vocabUsage = {};
for (const term of INTERNAL_VOCAB) {
  const re = new RegExp(`\\b${term.replace(/[-]/g, '\\-')}\\b`, 'g');
  const n = (srcAllText.match(re) || []).length;
  if (n > 0) vocabUsage[term] = n;
}
const lexiconCovered = term => {
  for (const rule of PURITY_RULES) {
    for (const re of rule.patterns) {
      re.lastIndex = 0;
      if (re.test(term)) return rule.id;
    }
  }
  return null;
};
const uncovered = Object.entries(vocabUsage)
  .map(([term, n]) => ({ term, usage: n, coveredBy: lexiconCovered(term) }))
  .filter(x => !x.coveredBy);
dump('frontend-purity-lexicon-gaps.json', { vocabUsage, uncovered });
check('净化词表覆盖全部在用内部术语（无漏词）', uncovered.length === 0,
  uncovered.map(x => `${x.term}(用${x.usage}次)`).join(', '));

/* ---------------- ② API 响应体零内部术语 ---------------- */
section('② API 响应体内部术语扫描');

const viewEndpoints = [
  '/api/view/outline',
  '/api/view/chapters/ch01',
  '/api/view/chapters/ch01/plan',
  '/api/view/progress',
  '/api/view/gates',
  '/api/view/bookmarks',
  '/api/view/answers',
  '/api/view/notes',
  '/api/view/visualizations',
  '/api/view/path',
  '/api/view/learnentry'
];

const apiHits = [];
const apiBodies = {};
for (const ep of viewEndpoints) {
  let body = '';
  try {
    const r = await fetch(BASE + ep);
    body = await r.text();
    apiBodies[ep] = body;
    if (!r.ok) { apiHits.push({ ep, ruleId: 'HTTP', desc: '非 2xx 响应', match: `${r.status}` }); continue; }
  } catch (e) {
    apiHits.push({ ep, ruleId: 'NET', desc: '请求失败', match: String(e.message) });
    continue;
  }
  for (const h of scanText(body)) apiHits.push({ ep, ruleId: h.ruleId, desc: h.desc, match: h.matches[0] });
}
dump('frontend-purity-api-hits.json', apiHits);
dump('frontend-purity-api-bodies.json', apiBodies);
check('章节任务清单响应零内部术语（v1.6 声明须成立）',
  !apiHits.some(h => h.ep === '/api/view/chapters/ch01/plan'),
  apiHits.filter(h => h.ep === '/api/view/chapters/ch01/plan').map(h => `[${h.ruleId}] ${h.match}`).join(', '));
check('全部 view 接口响应零内部术语（词表口径）', apiHits.length === 0,
  apiHits.slice(0, 8).map(h => `${h.ep}[${h.ruleId}] ${h.match}`).join(' || '));

/* ---------------- ③ + ⑤ 构建产物：答案泄露与源码一致性 ---------------- */
section('③⑤ 构建产物：答案泄露扫描与源码一致性');

const distJs = walk(DIST, ['.js']);
if (!distJs.length) {
  check('构建产物存在（dist/assets/index-*.js）', false, '未找到 dist JS 产物');
} else {
  const distText = distJs.map(f => ({ f: rel(f), t: read(f) }));
  const bundle = distText.map(x => x.t).join('\n');

  /* 从内容源提取「答案类」字符串：题库 answer / match / reference / walkthrough / distractors，
     以及逻辑题库 answer / match。构建产物内不得出现这些字面量。 */
  const yamlMod = (await import(new URL(`file://${path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs').replace(/\\/g, '/')}`).href)).default;
  const secrets = [];
  const pushSecret = (kind, val) => {
    const s = String(val ?? '').trim();
    if (s.length >= 12) secrets.push({ kind, value: s });
  };
  const collectFrom = (doc, kind) => {
    if (doc == null) return;
    const walkNode = (node) => {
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
    };
    walkNode(doc);
  };
  for (const f of walk(path.join(CONTENT, '03_步骤元数据', 'quiz-bank'), ['.yaml'])) {
    try { collectFrom(yamlMod.load(read(f)), path.basename(f, '.yaml')); } catch { /* 解析失败跳过 */ }
  }
  for (const f of walk(path.join(CONTENT, '03_步骤元数据', 'logic-bank'), ['.yaml'])) {
    try { collectFrom(yamlMod.load(read(f)), path.basename(f, '.yaml')); } catch { /* 解析失败跳过 */ }
  }
  const uniq = [];
  const seen = new Set();
  for (const s of secrets) { if (!seen.has(s.value)) { seen.add(s.value); uniq.push(s); } }

  const leaks = [];
  for (const s of uniq) if (bundle.includes(s.value)) leaks.push({ kind: s.kind, value: s.value.slice(0, 200) });
  dump('frontend-purity-answer-leaks.json', { checkedSecrets: uniq.length, leaks });

  check('构建产物未内嵌题库答案 / 参考解析 / 期望结论', leaks.length === 0,
    leaks.slice(0, 6).map(l => `${l.kind}: ${l.value}`).join(' || '));
  check(`答案泄露扫描样本量充足（>=50 条答案类串）`, uniq.length >= 50, `实际 ${uniq.length} 条`);

  /* 构建产物零内部术语（沿用 verify-purity 的收紧口径：仅连续中文文案片段） */
  const distTermHits = [];
  for (const { f, t } of distText) {
    const strRe = /(["'`])((?:\\.|(?!\1)[^\\])*?[\u4e00-\u9fa5](?:\\.|(?!\1)[^\\])*?)\1/g;
    let m;
    while ((m = strRe.exec(t)) !== null) {
      const s = m[2];
      if (/[${}=();]/.test(s)) continue;
      for (const h of scanText(s)) distTermHits.push({ file: f, ruleId: h.ruleId, match: h.matches[0] });
    }
  }
  dump('frontend-purity-dist-hits.json', distTermHits);
  check('构建产物可见文案零内部术语', distTermHits.length === 0,
    distTermHits.slice(0, 6).map(h => `${h.file}[${h.ruleId}] ${h.match}`).join(' || '));

  /* ⑤-a 构建产物 vs 源码一致性：以「功能性字符串」为探针。
     这些串是源码里的运行时契约（事件名 / 存储键 / DOM id / 判定文案），
     源码新增或改动后若未出现在入库产物中，说明入库 dist 落后于源码。 */
  const functionalProbes = [
    'c5-backend-down', 'c5-prefs', 'study-scroll', 'unit-reader', 'proof-tasks', 'study-task',
    '填入示例', '填空式证明', '自由练习', '判卷排队中', '本机进行判定', '查看参考答案与解析',
    'layerUnavailable', 'norm_num'
  ];
  const staleProbes = functionalProbes.filter(p => !bundle.includes(p));
  dump('frontend-purity-dist-stale.json', { functionalProbes, missing: staleProbes });
  check('入库 dist 未落后于源码（功能性字符串全部命中产物）', staleProbes.length === 0,
    `产物中缺失：${staleProbes.join(', ')}`);

  /* ⑤-b copy.js 文案「未接线」检测：
     产物里出现不了的 copy.js 文案，说明该文案没有被任何组件引用（esbuild 会 tree-shake 掉），
     即「声明了但界面上永远不会出现」的死文案。 */
  const copyValues = Object.values(flatCopy)
    .flatMap(v => (Array.isArray(v) ? v : [v]))
    .filter(v => typeof v === 'string' && v.length >= 3 && /[\u4e00-\u9fa5]/.test(v));
  const missingInDist = copyValues.filter(v =>
    !bundle.includes(v) && !bundle.includes(v.replace(/"/g, '\\"')));
  dump('frontend-purity-dist-stale.json', { functionalProbes, missing: staleProbes, copyMissingInDist: missingInDist });

  /* 以「组件实际引用的 COPY 路径」为权威，判定 copy.js 中的死文案 */
  const usedPaths = new Set();
  for (const r of copyRefs) {
    if (r.path.includes('[')) continue;
    const segs = r.path.split('.');
    while (segs.length > 1 && JS_METHODS.has(segs[segs.length - 1])) segs.pop();
    usedPaths.add(segs.join('.'));
  }
  const deadCopy = Object.keys(flatCopy).filter(k => {
    if (usedPaths.has(k)) return false;
    /* 动态下标取值：父路径被引用即视为已接线（如 layerNames[t.x]） */
    for (const u of usedPaths) if (u.startsWith(k + '.') || k.startsWith(u + '.')) return false;
    return true;
  });
  dump('frontend-purity-dead-copy.json', { deadCopy, usedPathCount: usedPaths.size });
  check('copy.js 无「声明但从未接线」的死文案', deadCopy.length === 0,
    deadCopy.join(', '));
  check('copy.js 文案全部出现在构建产物中（无未接线的死文案残留）', missingInDist.length === 0,
    `产物中缺失 ${missingInDist.length}/${copyValues.length}：${missingInDist.slice(0, 6).join(' | ')}`);
}

/* ---------------- 输出 ---------------- */
console.log(`\n证据文件：${evidence.join(', ')}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
