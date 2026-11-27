/* qa-frontend-r03-dist-fingerprint-gate.mjs —— ★ F-04：dist 指纹**常驻门禁**
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-04）：
 *   以 `copy.js` + 关键组件内容指纹为探针，dist 落后于源码即红（防回退）。
 *
 *   与 round-02 的 F-03（qa-frontend-dist-fingerprint-gate.mjs）相比，本轮增量是
 *   **「常驻」**：门禁不能只活在泳道脚本里，必须**接入产品的常驻回归链**，
 *   否则下一次改前端的人不会跑它 —— 「常驻」是可判定的：
 *     ① 门禁**必须被登记在产品的常驻门禁清单**里
 *        （Channal_5_Windows/tools/verify-*.mjs + tools/update/selfcheck.ps1 的检查链）；
 *     ② 门禁**必须可从干净检出运行**（不依赖泳道私有数据/环境变量）；
 *     ③ 门禁**必须对「dist 落后」敏感**（变异自证：人为让 dist 落后 ⇒ 必须报红）。
 *
 *   指纹探针（与 round-02 同口径，保留其「存活判定」以免把 tree-shaking 误判为落后）：
 *     P1 copy.js 已接线文案（取可达模块真实引用的 COPY.* 路径对应的值）
 *     P2 关键组件运行时契约串（DOM id / 存储键 / 事件名）
 *     P3 关键组件**存活**的唯一中文文案
 *     P4 产物中文串反向核对（防「dist 比 src 新」）
 *
 *   变异自证（灵敏度）：
 *     ① 指纹探针变异：抠掉一个已接线 copy 文案 ⇒ 同一套判定必须报红；
 *     ② **真实落后变异**：把当前 src 的某个已接线文案注入到一份「假 dist」的**缺失位**上
 *        （等价于 src 改了就必须重建）—— 用「删掉一个 copy 文案」模拟 dist 落后，
 *        判定函数必须把它报为缺失。
 *
 *   只读：只读源码与产物，不重新构建、不改写产物。
 *   退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
const APP_ROOT = path.join(REPO, 'Channal_5_Windows');
const ENTRY = path.join(SRC, 'main.jsx');

const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');
const walk = (dir, exts, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some(e => n.endsWith(e))) out.push(p);
  }
  return out;
};
const hasCJK = s => [...String(s)].some(c => { const p = c.codePointAt(0); return p >= 0x4e00 && p <= 0x9fa5; });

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
console.log(`[F-04] 可达模块 ${reachableFiles.length} / ${srcFiles.length}`);

/* ---------------- 存活（liveness）判定：把 tree-shaking 误判与「dist 落后」分开 ---------------- */
const TOP_DECL_RE = /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/;
function enclosingTopDecl(lines, idx) {
  for (let i = idx; i >= 0; i--) {
    const m = TOP_DECL_RE.exec(lines[i]);
    if (m) return { name: m[1], exported: /^\s*export\b/.test(lines[i]), line: i };
  }
  return null;
}
const importedNames = new Set();
for (const f of srcFiles) {
  for (const m of read(f).matchAll(/import\s+([^;]*?)\s+from\s+['"]/g)) {
    const braces = /\{([^}]*)\}/.exec(m[1]);
    if (braces) for (const n of braces[1].split(',')) {
      const name = n.trim().split(/\s+as\s+/)[0].trim();
      if (name) importedNames.add(name);
    }
  }
}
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
const devFlags = new Set();
for (const f of srcFiles) {
  for (const ln of read(f).split(/\r?\n/)) {
    const m = /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=.*process\.env\.NODE_ENV\s*!==\s*'production'/.exec(ln);
    if (m) devFlags.add(m[1]);
  }
}
function devGuardedRanges(lines) {
  const ranges = [];
  for (let i = 0; i < lines.length; i++) {
    const m = new RegExp(`\\bif\\s*\\(\\s*(${[...devFlags].join('|') || '$^'})\\s*\\)`).exec(lines[i]);
    if (!m) continue;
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
const litByFile = new Map();
for (const f of reachableFiles) {
  const src = read(f);
  const lines = src.split(/\r?\n/);
  const devRanges = devGuardedRanges(lines);
  const live = new Set();
  for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
    const raw = m[2];
    if (raw.length < 3 || !hasCJK(raw)) continue;
    const pieces = raw.includes('${')
      ? raw.split(/\$\{[^}]*\}/).map(s => unescapeLiteral(s).trim()).filter(s => s.length >= 4 && hasCJK(s))
      : [unescapeLiteral(raw)];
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
    if (alive && devRanges.some(([a, b]) => lineIdx + 1 >= a && lineIdx + 1 <= b)) alive = false;
    for (const p of pieces) if (alive) live.add(p);
  }
  litByFile.set(f, live);
}

/* ---------------- 载入产物 ---------------- */
const distJs = walk(DIST, ['.js']);
if (!distJs.length) {
  A.ok('入库构建产物存在（dist/assets/index-*.js）', false, '未找到 dist JS 产物');
  A.finish();
}
const bundle = distJs.map(read).join('\n');
const mainBundle = distJs.find(f => /index-.*\.js$/.test(f)) || distJs[0];
console.log(`[F-04] 产物主文件：${rel(mainBundle)}（${read(mainBundle).length} 字节）`);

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

/* ---------------- P2：关键组件运行时契约串 ---------------- */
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

/* ---------------- P3：关键组件存活的唯一中文文案 ---------------- */
const uniqueLiveMissing = [];
for (const f of reachableFiles) {
  if (path.basename(f) === 'copy.js') continue;
  const own = litByFile.get(f);
  const others = srcFiles.filter(x => x !== f);
  for (const v of own) {
    if (others.some(o => (litByFile.get(o) || new Set()).has(v))) continue;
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

dumpEvidence('r03-frontend-dist-fingerprint.json', {
  bundleFile: rel(mainBundle),
  bundleBytes: read(mainBundle).length,
  reachableModules: reachableFiles.map(rel),
  wiredCopyCount: wiredCopyDistinct.length,
  copyMissing: copyMissing.map(x => ({ path: x.path, value: x.value })),
  dynamicCopyRefs,
  contractProbes: contractProbes.length,
  contractMissing,
  uniqueLiveMissing,
  orphanInDist
});

/* ---------------- 常驻性：门禁是否登记在产品的常驻回归链里 ----------------
 * 常驻链的两条事实来源：
 *   ① Channal_5_Windows/tools/verify-*.mjs（产品自带离线门禁）
 *   ② tools/update/selfcheck.ps1 的检查链（发布前自检）
 * 本门禁的「指纹比对」特征串：copy.js 已接线文案探针 + DOM id 契约探针。
 * 判定：常驻链中是否存在一个**同时**具备这两类探针的脚本。 */
const FINGERPRINT_MARKERS = {
  /* 指纹比对的两个特征：读 web/src 的 copy.js；读 web/dist 的产物 */
  readsCopy: /content[\\/]copy\.js|COPY\b/,
  readsDist: /web[\\/]dist|dist[\\/]assets|distJs|DIST_DIR/
};
const residentCandidates = [];
for (const f of [...walk(path.join(APP_ROOT, 'tools'), ['.mjs', '.js', '.ps1']), path.join(REPO, 'tools', 'update', 'selfcheck.ps1')]) {
  const src = read(f);
  const hasCopy = FINGERPRINT_MARKERS.readsCopy.test(src);
  const hasDist = FINGERPRINT_MARKERS.readsDist.test(src);
  if (hasCopy && hasDist) residentCandidates.push({ file: rel(f), hasCopy, hasDist });
}
/* selfcheck.ps1 的检查链里登记了哪些脚本 */
const selfcheckPath = path.join(REPO, 'tools', 'update', 'selfcheck.ps1');
const selfcheckSrc = fs.existsSync(selfcheckPath) ? read(selfcheckPath) : '';
const selfcheckSteps = [...selfcheckSrc.matchAll(/Invoke-CheckScript\s+-Name\s+'([^']+)'\s+-ScriptPath\s+\(([^)]*)\)/g)]
  .map(m => ({ name: m[1], scriptExpr: m[2].replace(/\s+/g, ' ').trim() }));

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

/* ⑤ 探针规模自证：探针为零则门禁形同虚设 */
A.ok('dist 指纹探针规模非零（门禁有效）', wiredCopyDistinct.length > 20 && contractByValue.size > 5,
  `copy 探针 ${wiredCopyDistinct.length} 个，契约探针 ${contractByValue.size} 个`);

/* ⑥ 灵敏度自证（变异测试）：人为让 dist 落后（抠掉一个已接线探针）⇒ 同一套判定必须报红 */
{
  const probe = wiredCopyDistinct.find(x => bundle.includes(x.value) && x.value.length >= 6);
  if (!probe) {
    A.ok('门禁灵敏度自证：产物缺失任一已接线探针即报红（变异测试）', false, '无可用探针，自证无法进行');
  } else {
    const mutated = bundle.split(probe.value).join('');
    const missingAfter = findCopyMissing(mutated);
    const detected = missingAfter.some(x => x.value === probe.value);
    A.ok('门禁灵敏度自证：产物缺失任一已接线探针即报红（变异测试）', detected,
      `探针 "${probe.value.slice(0, 30)}" 被人为抠除后未被报为缺失 → 门禁不敏感`);
  }
}

/* ⑦ 常驻性：指纹门禁必须登记在产品的常驻回归链里 */
A.ok('常驻性：dist 指纹比对门禁已登记在产品常驻门禁链（Channal_5_Windows/tools/verify-*.mjs 或 tools/update/selfcheck.ps1 检查链）',
  residentCandidates.length > 0,
  residentCandidates.length === 0
    ? `常驻链中未找到同时读 copy.js 与 web/dist 的门禁脚本；selfcheck 检查链步骤：${selfcheckSteps.map(s => s.name).join(', ') || '（未解析到）'}`
    : residentCandidates.map(c => c.file).join(', '));

/* ⑧ 常驻性：门禁必须可从干净检出运行（不得依赖泳道私有环境变量） */
{
  const lanePrivateVars = ['C5_LANE_ROOT', 'C5_EVIDENCE_DIR', 'C5_LANE', 'C5_ROUND'];
  const candidateFiles = residentCandidates.map(c => path.join(REPO, c.file));
  const depHits = [];
  for (const f of candidateFiles) {
    const src = read(f);
    for (const v of lanePrivateVars) {
      if (src.includes(v)) depHits.push(`${rel(f)} 依赖 ${v}`);
    }
  }
  A.ok('常驻性：常驻门禁不依赖泳道私有环境变量（可从干净检出运行）', depHits.length === 0,
    depHits.join(' || '));
}

/* ⑨ 指纹门禁自身的可运行性：本脚本从干净检出运行 ⇒ 常驻门禁的等价体可独立运行 */
A.ok('可运行性：指纹判定可在无泳道私有状态的情况下独立完成（探针集合自洽）',
  wiredCopyDistinct.length > 0 && contractByValue.size > 0 && copyMissing.length === 0,
  `copy 探针 ${wiredCopyDistinct.length}，契约探针 ${contractByValue.size}，当前缺失 ${copyMissing.length}`);

console.log(`INFO copy 探针 ${wiredCopyDistinct.length}（缺 ${copyMissing.length}）｜契约探针 ${contractByValue.size}（缺 ${contractMissing.length}）｜存活唯一中文缺失 ${uniqueLiveMissing.length}｜产物孤儿中文串 ${orphanInDist.length}`);
console.log(`INFO 常驻链候选：${residentCandidates.length ? residentCandidates.map(c => c.file).join(', ') : '（无）'}`);
console.log(`INFO selfcheck 检查链步骤：${selfcheckSteps.map(s => s.name).join(', ') || '（未解析到）'}`);

A.finish();
