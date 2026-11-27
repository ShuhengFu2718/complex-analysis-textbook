/* qa-frontend-dist-fingerprint-gate.mjs —— F-03：dist 指纹常驻门禁
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「dist 指纹常驻门禁」）：
 *   以 **copy.js + 关键组件内容指纹** 为探针，dist 落后于源码即红。
 *
 *   探针分四类，**均为双向**（既查「src 有而 dist 无」，也查「dist 有而 src 无」）：
 *     P1 copy.js 已接线文案 —— 取「被可达组件真实引用」的 COPY.* 路径对应的值；
 *     P2 组件运行时契约串 —— DOM id / 存储键 / 事件名 / 锚点（打包后逐字保留）；
 *     P3 组件**存活**的唯一中文文案 —— 每个可达组件里「该文件独有」且「其宿主声明
 *        确实存活」的中文字面量（存活判定见下方 liveness 分析）；
 *     P4 产物中文串反向核对 —— dist 里的中文串必须在源码中存在（防「dist 比 src 新」）。
 *
 *   **存活（liveness）判定**（P3 的关键，避免把 tree-shaking 误判为「dist 落后」）：
 *     对一个字面量，取其**最外层顶层声明**（export function/const/let、function、const…）：
 *       · 若是导出：存活 ⟺ 该名字被仓库内某处 import（未被 tree-shake）；
 *       · 若是模块内局部：存活 ⟺ 该名字在本文件内被再次引用；
 *       · 找不到顶层声明（顶层字面量）：存活。
 *     例：gates.js 的 `entryGates` 从未被 import ⇒ 其文案「理解检查/形式化关卡」
 *     合法地不在产物中（属 round-01 QA-01-frontend-002 的「死代码」问题，
 *     **不是** dist 落后 —— 本门禁不越界判它）。
 *
 *   **转义归一**：源码里的 `'\n'` 与产物里的模板串真实换行是同一字符串；
 *   比对前统一把源码字面量解义（\\n/\\t/\\\\/\\' 等），再与产物原文比对。
 *
 *   口径边界（与 round-01 的修正一致）：本门禁只回答「产物是否落后于源码」，
 *   **不**回答「某文案是否被接线」——未接线的 copy.js 文案缺失属另一类问题
 *   （死文案，见 round-01 QA-01-frontend-010），不计入本门禁的红灯。
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
const ENTRY = path.join(SRC, 'main.jsx');

const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');
/** 是否含中日韩统一表意文字（码点判定；避开源码里 CJK 字符类被转义破坏的风险） */
const hasCJK = s => [...String(s)].some(c => { const p = c.codePointAt(0); return p >= 0x4e00 && p <= 0x9fa5; });
const walk = (dir, exts, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some(e => n.endsWith(e))) out.push(p);
  }
  return out;
};

/* ---------------- 导入图可达性（自主入口 main.jsx） ---------------- */
const importOf = (file) => {
  const out = [];
  for (const m of read(file).matchAll(/(?:^|\n)\s*import\s+[^;]*?from\s+['"](\.[^'"]+)['"]/g)) {
    const t = path.resolve(path.dirname(file), m[1]);
    for (const c of [t, t + '.js', t + '.jsx', path.join(t, 'index.js')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) { out.push(c); break; }
    }
  }
  return out;
};
const reachable = new Set([ENTRY]);
{
  const stack = [ENTRY];
  while (stack.length) {
    const f = stack.pop();
    for (const n of importOf(f)) if (!reachable.has(n)) { reachable.add(n); stack.push(n); }
  }
}
const srcFiles = walk(SRC, ['.js', '.jsx']);
const reachableFiles = srcFiles.filter(f => reachable.has(f));
console.log(`[qa-frontend-dist-fingerprint-gate] 可达模块 ${reachableFiles.length} / ${srcFiles.length}`);

/* ---------------- 存活（liveness）分析 ----------------
 * 顶层声明正则：行首（可带 export/default）的 function/const/let/var/class 声明 */
const TOP_DECL_RE = /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/;
/** 取某行所属的最外层顶层声明（向上找最近的顶格声明行） */
function enclosingTopDecl(lines, idx) {
  for (let i = idx; i >= 0; i--) {
    const m = TOP_DECL_RE.exec(lines[i]);
    if (m) return { name: m[1], exported: /^\s*export\b/.test(lines[i]), line: i };
  }
  return null;
}
/* 仓库内某导出名是否被 import 过 */
const importedNames = new Set();
for (const f of srcFiles) {
  for (const m of read(f).matchAll(/import\s+([^;]*?)\s+from\s+['"]/g)) {
    const clause = m[1];
    const braces = /\{([^}]*)\}/.exec(clause);
    if (braces) for (const n of braces[1].split(',')) {
      const name = n.trim().split(/\s+as\s+/)[0].trim();
      if (name) importedNames.add(name);
    }
    const def = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(clause);
    if (def) importedNames.add(def[1]);
  }
}
/** 把源码字面量解义（\n \t \r \\ \' \" \` \0 \xNN \uNNNN） */
function unescapeLiteral(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (m, g) => {
    if (g[0] === 'u' || g[0] === 'x') return String.fromCodePoint(parseInt(g.slice(1), 16));
    if (g[0] === 'n') return '\n';
    if (g[0] === 't') return '\t';
    if (g[0] === 'r') return '\r';
    if (g[0] === '0') return '\0';
    if (g[0] === '\n') return '';
    return g;
  });
}
/* 逐文件计算「存活字面量集合」与「死字面量集合」 */
const litByFile = new Map();
const deadLiterals = new Map();
/* 开发期专属分支：顶层 const X = ... process.env.NODE_ENV !== 'production' ⇒ 生产构建为常量 false，
   esbuild 会把整个分支 DCE 掉 ⇒ 其中的字面量合法地不在产物中（不是「dist 落后」）。
   识别方式：找出这��� dev flag，再按大括号配平求出它守卫的代码块行区间。 */
const devFlags = new Set();
for (const f of srcFiles) {
  for (const ln of read(f).split(/\r?\n/)) {
    const m = /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=.*process\.env\.NODE_ENV\s*!==\s*'production'/.exec(ln);
    if (m) devFlags.add(m[1]);
  }
}
/** 求某文件里被 dev flag 守卫的代码块行区间（1-based 闭区间） */
function devGuardedRanges(lines) {
  const ranges = [];
  for (let i = 0; i < lines.length; i++) {
    const m = new RegExp(`\\bif\\s*\\(\\s*(${[...devFlags].join('|') || '$^'})\\s*\\)`).exec(lines[i]);
    if (!m) continue;
    /* 从本行起做大括号配平，得到守卫块 */
    let depth = 0, started = false, end = -1;
    for (let j = i; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === '{') { depth++; started = true; }
        else if (ch === '}') { depth--; if (started && depth === 0) { end = j; break; } }
      }
      if (end >= 0) break;
    }
    if (end >= 0) ranges.push([i + 1, end + 1]);
  }
  return ranges;
}
for (const f of reachableFiles) {
  const src = read(f);
  const lines = src.split(/\r?\n/);
  const devRanges = devGuardedRanges(lines);
  const live = new Set();
  const dead = new Set();
  for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
    const raw = m[2];
    if (raw.length < 3 || !hasCJK(raw)) continue;
    const value = unescapeLiteral(raw);
    /* 模板串：取静态片段（打包后片段仍逐字保留） */
    const pieces = raw.includes('${')
      ? raw.split(/\$\{[^}]*\}/).map(s => unescapeLiteral(s).trim()).filter(s => s.length >= 4 && hasCJK(s))
      : [value];
    const lineIdx = src.slice(0, m.index).split('\n').length - 1;
    const decl = enclosingTopDecl(lines, lineIdx);
    let alive = true;
    if (decl) {
      if (decl.exported) alive = importedNames.has(decl.name);
      else {
        const uses = lines.filter((ln, i) => i !== decl.line && new RegExp(`\\b${decl.name}\\b`).test(ln));
        alive = uses.length > 0;
      }
    }
    /* 开发期专属分支内的字面量：生产构建被 DCE，属预期缺失 */
    if (alive && devRanges.some(([a, b]) => lineIdx + 1 >= a && lineIdx + 1 <= b)) alive = false;
    for (const p of pieces) (alive ? live : dead).add(p);
  }
  litByFile.set(f, live);
  deadLiterals.set(f, dead);
}

/* ---------------- 载入产物 ---------------- */
const distJs = walk(DIST, ['.js']);
if (!distJs.length) {
  A.ok('入库构建产物存在（dist/assets/index-*.js）', false, '未找到 dist JS 产物');
  A.finish();
}
const bundle = distJs.map(read).join('\n');
const mainBundle = distJs.find(f => /index-.*\.js$/.test(f)) || distJs[0];
console.log(`[qa-frontend-dist-fingerprint-gate] 产物主文件：${rel(mainBundle)}（${read(mainBundle).length} 字节）`);

/* ---------------- P1：copy.js 已接线文案 ---------------- */
const copyMod = await import(new URL(`file://${path.join(SRC, 'content', 'copy.js').replace(/\\/g, '/')}`).href);
const COPY = copyMod.COPY;
const flatCopy = {};
(function walkCopy(node, pre) {
  for (const [k, v] of Object.entries(node)) {
    const p = pre ? `${pre}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) walkCopy(v, p);
    else flatCopy[p] = v;
  }
})(COPY, '');

const JS_METHODS = new Set(['replace', 'map', 'filter', 'join', 'split', 'trim', 'toUpperCase', 'toLowerCase', 'includes', 'length', 'slice', 'replaceAll', 'padStart', 'padEnd']);
const usedCopyPaths = new Set();
const dynamicCopyRefs = [];
for (const f of reachableFiles) {
  read(f).split(/\r?\n/).forEach((ln, i) => {
    for (const m of ln.matchAll(/\bCOPY\.([A-Za-z0-9_.]+)/g)) {
      const segs = m[1].split('.');
      while (segs.length > 1 && JS_METHODS.has(segs[segs.length - 1])) segs.pop();
      usedCopyPaths.add(segs.join('.'));
    }
    for (const m of ln.matchAll(/\bCOPY\.([A-Za-z0-9_.]*\[[^\]]+\][A-Za-z0-9_.]*)/g)) {
      dynamicCopyRefs.push({ file: rel(f), line: i + 1, ref: m[0] });
    }
  });
}
const copyValuesOf = p => {
  const v = flatCopy[p];
  if (v === undefined) return [];
  return (Array.isArray(v) ? v : [v]).filter(x => typeof x === 'string' && x.length >= 3 && hasCJK(x));
};
const wiredCopyValues = [];
for (const p of usedCopyPaths) for (const v of copyValuesOf(p)) wiredCopyValues.push({ path: p, value: v });
for (const d of dynamicCopyRefs) {
  const base = d.ref.replace(/\[.*$/, '');
  for (const v of copyValuesOf(base)) wiredCopyValues.push({ path: base + '[…]', value: v, dynamic: true });
}
const wiredCopyDistinct = [...new Map(wiredCopyValues.map(x => [x.value, x])).values()];
/** 判定函数：给定产物文本，返回缺失的已接线 copy 文案（供灵敏度自证复用） */
const findCopyMissing = bundleText => wiredCopyDistinct.filter(x => !bundleText.includes(x.value));
const copyMissing = findCopyMissing(bundle);

/* ---------------- P2：组件运行时契约串 ---------------- */
const CONTRACT_RES = [
  { name: 'domId', re: /\bid=["']([A-Za-z][\w-]{2,})["']/g },
  { name: 'getElementById', re: /getElementById\(\s*['"]([A-Za-z][\w-]{2,})['"]\s*\)/g },
  { name: 'localStorageKey', re: /localStorage\.(?:getItem|setItem|removeItem)\(\s*['"]([^'"]{2,})['"]/g },
  { name: 'dispatchEvent', re: /dispatchEvent\(\s*new\s+\w+\(\s*['"]([A-Za-z][\w-]{2,})['"]/g },
  { name: 'customEventName', re: /CustomEvent\(\s*['"]([A-Za-z][\w-]{2,})['"]/g }
];
const contractProbes = [];
for (const f of reachableFiles) {
  const src = read(f);
  for (const { name, re } of CONTRACT_RES) {
    for (const m of src.matchAll(re)) contractProbes.push({ file: rel(f), kind: name, value: m[1] });
  }
}
const contractByValue = new Map();
for (const p of contractProbes) {
  if (!contractByValue.has(p.value)) contractByValue.set(p.value, []);
  contractByValue.get(p.value).push(p);
}
const contractMissing = [...contractByValue.entries()]
  .filter(([v]) => !bundle.includes(v))
  .map(([v, ps]) => ({ value: v, kind: ps[0].kind, sites: ps.map(p => p.file) }));

/* ---------------- P3：组件存活的唯一中文文案 ---------------- */
const uniqueLiveMissing = [];
for (const f of reachableFiles) {
  /* copy.js 单独由 P1 覆盖（未接线的死文案属另一类问题，不在本门禁判红范围） */
  if (path.basename(f) === 'copy.js') continue;
  const own = litByFile.get(f);
  const others = srcFiles.filter(x => x !== f);
  for (const v of own) {
    if (others.some(o => (litByFile.get(o) || new Set()).has(v))) continue;  /* 非本文件独有 */
    if (bundle.includes(v)) continue;
    uniqueLiveMissing.push({ file: rel(f), value: v.slice(0, 90) });
  }
}

/* ---------------- P4：产物中文串反向核对 ---------------- */
const allSrcText = srcFiles.map(read).join('\n');
const distCjkStrings = new Set();
for (const m of bundle.matchAll(/[一-龥][一-龥\s，。、；：？！（）「」《》·—…“”‘’]{3,}[一-龥]/g)) {
  const s = m[0].trim();
  if (s.length >= 5) distCjkStrings.add(s);
}
const orphanInDist = [...distCjkStrings].filter(s => !allSrcText.includes(s));

dumpEvidence('frontend-dist-fingerprint.json', {
  bundleFile: rel(mainBundle),
  bundleBytes: read(mainBundle).length,
  reachableModules: reachableFiles.map(rel),
  wiredCopyCount: wiredCopyDistinct.length,
  copyMissing: copyMissing.map(x => ({ path: x.path, value: x.value })),
  dynamicCopyRefs,
  contractProbes: contractProbes.length,
  contractMissing,
  uniqueLiveMissing,
  deadLiteralCount: [...deadLiterals.values()].reduce((n, s) => n + s.size, 0),
  orphanInDist
});

/* ---------------- 断言 ---------------- */

A.ok('入库构建产物存在且非空', read(mainBundle).length > 1000, rel(mainBundle));

const distIdx = read(path.join(DIST, 'index.html'));
const assetRefs = [...distIdx.matchAll(/(?:src|href)="\/?(assets\/[^"]+)"/g)].map(m => m[1]);
const missingAssets = assetRefs.filter(a => !fs.existsSync(path.join(DIST, a)));
A.ok('dist/index.html 引用的静态资源均存在', missingAssets.length === 0, missingAssets.join(', '));

/* P1 */
A.ok('已接线的 copy.js 文案全部出现在入库产物中（产物未落后于源码）', copyMissing.length === 0,
  copyMissing.slice(0, 8).map(x => `${x.path}="${x.value.slice(0, 40)}"`).join(' || '));

/* P2 */
A.ok('可达组件的运行时契约串（DOM id / 存储键 / 事件名）全部出现在产物中', contractMissing.length === 0,
  contractMissing.slice(0, 8).map(x => `${x.kind}:${x.value}@${x.sites.join(',')}`).join(' || '));

/* P3 */
A.ok('可达组件的存活唯一中文文案全部出现在产物中（dist 未落后于源码）', uniqueLiveMissing.length === 0,
  uniqueLiveMissing.slice(0, 8).map(x => `${x.file}:"${x.value}"`).join(' || '));

/* P4 */
A.ok('产物中的中文串全部可在源码中找到（产物未新于源码）', orphanInDist.length === 0,
  orphanInDist.slice(0, 8).map(s => JSON.stringify(s.slice(0, 60))).join(' || '));

/* ⑤ 门禁有效性自证：探针规模不得为 0（否则门禁形同虚设） */
A.ok('dist 指纹探针规模非零（门禁有效）', wiredCopyDistinct.length > 20 && contractByValue.size > 5,
  `copy 探针 ${wiredCopyDistinct.length} 个，契约探针 ${contractByValue.size} 个`);

/* ⑥ 门禁**灵敏度**自证（变异测试）：人为把一个已接线探针从产物里抠掉，
 *   同一套判定函数必须把它报为缺失 —— 否则说明本门禁对「dist 落后」不敏感，形同虚设。 */
{
  const probe = wiredCopyDistinct.find(x => bundle.includes(x.value) && x.value.length >= 6);
  if (!probe) {
    A.ok('门禁灵敏度自证：产物缺失任一已接线探针即报红（变异测试）', false, '无可用探针，自证无法进行');
  } else {
    const mutated = bundle.split(probe.value).join('');       /* 抠掉该探针的全部出现 */
    const missingAfter = findCopyMissing(mutated);
    const detected = missingAfter.some(x => x.value === probe.value);
    A.ok('门禁灵敏度自证：产物缺失任一已接线探针即报红（变异测试）', detected,
      `探针 "${probe.value.slice(0, 30)}" 被人为抠除后未被报为缺失 → 门禁不敏感`);
  }
}

console.log(`INFO copy 探针 ${wiredCopyDistinct.length}（缺 ${copyMissing.length}）｜契约探针 ${contractByValue.size}（缺 ${contractMissing.length}）｜存活唯一中文缺失 ${uniqueLiveMissing.length}｜产物孤儿中文串 ${orphanInDist.length}`);
console.log(`INFO 动态 COPY 引用 ${dynamicCopyRefs.length} 处（父路径已计入接线判定）`);

A.finish();
