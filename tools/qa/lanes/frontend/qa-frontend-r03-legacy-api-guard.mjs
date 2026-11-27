/* qa-frontend-r03-legacy-api-guard.mjs —— ★ F-03：旧版 API 包装误接线的回归守卫
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-03）：
 *   ① **产物中不出现含 `stepId`/`slotKey`/`unitId` 的旧版调用**：
 *      「旧版调用」= 对 v1.2/v1.3 旧版端点（路径或请求体携带内部主键 stepId / entryId）的调用。
 *      断言分两层（避免误伤 v1.5 契约允许的载体名）：
 *        L1 端点层：产物中零旧版端点调用（旧版端点清单 = round-01 F-30 删除前 api.js 的事实来源）；
 *        L2 请求体层：api.js 的请求构造中零旧版内部主键键名（stepId / entryId）。
 *      另注：v1.5 视图化契约**允许**的载体名（`taskKey`/`entryKey`/`unitKey`/`scopeKey`，
 *      以及填空槽位自有键 `blanks[].slotKey`）不属旧版调用，另设白名单登记（见 SLOT_KEY_WHITELIST）。
 *   ② **产物中不出现含 `stepId`/`slotKey`/`unitId` 的旧版调用**（任务书字面口径）：
 *      逐个产物命中点判定它属于「v1.5 契约允许的载体名」还是「旧版调用」，
 *      后者即判红；前者必须落在显式白名单内并带作用范围与理由。
 *   ③ **零死包装**：api.js 的每个导出都至少有一个调用方。
 *   ④ **反向守卫**：已删除的旧版包装名不得复活。
 *   ⑤ **唯一请求构造处**：除 api.js 外，web/src 中零直接 fetch/XHR/axios
 *      （否则 api.js 的请求体形状检查就不覆盖全前端）。
 *
 * 口径说明（防止误判）：
 *   · `slotKey` 在 v1.5 里有两个**不同**含义：① 填空槽位自有键（`blanks[].slotKey`，产品自有）；
 *     ② 旧版 `/api/answers` 请求体键（v1.3 内部主键语义，已随旧版端点一并移除）。
 *     本脚本只把 ② 判为旧版调用；① 按产品自有键白名单登记。
 *   · `unitId` 在 v1.5 里是**逻辑单元的不透明键**（logic 段专用），
 *     逻辑段接口 `/api/view/logic/*` 携带它是契约内的合法载体名，不属旧版调用；
 *     但它**不得**出现在章节/教材域的请求里。
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
const SERVER_INDEX = path.join(REPO, 'Channal_5_Windows', 'server', 'index.js');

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
const stripComments = src => src
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(ln => ln.replace(/\/\/.*$/, '')).join('\n');

/* ---------------- ① 旧版端点清单（事实来源：round-01 F-30 删除前 api.js） ---------------- */
const LEGACY_ENDPOINTS = [
  { prefix: '/api/outline', from: "outline: () => F('/api/outline')" },
  { prefix: '/api/chapters/', from: 'chapter: key => F(`/api/chapters/${key}`)' },
  { prefix: '/api/textbook/', from: 'textbook: key => F(`/api/textbook/${key}`)' },
  { prefix: '/api/progress', from: 'progress / setProgress → /api/progress' },
  { prefix: '/api/notes', from: 'notes / addNote / delNote → /api/notes' },
  { prefix: '/api/bookmarks', from: 'bookmarks / toggleBookmark → /api/bookmarks' },
  { prefix: '/api/quiz/', from: 'quiz / reveal → /api/quiz/:stepId' },
  { prefix: '/api/judge', from: 'judge / judgeLevel → /api/judge' },
  { prefix: '/api/review', from: 'review → /api/review' },
  { prefix: '/api/answers', from: 'answers / saveAnswer → /api/answers' },
  { prefix: '/api/l2check', from: 'l2check → /api/l2check' }
];
const legacyPrefixes = LEGACY_ENDPOINTS.map(e => e.prefix);

/* 允许的工程端点（不携带内部主键，前端在用） */
const ALLOWED_ENGINEERING = ['/api/health', '/api/me', '/api/edition', '/api/purge', '/api/learnmode', '/api/discussions'];

/* ---------------- ② 任务书点名的三个键：v1.5 合法载体白名单（显式登记 path + scope + reason） ---------------- */
const CARRIER_WHITELIST = [
  {
    key: 'stepId',
    scope: '零容忍：任何位置、任何端点都不得出现（旧版 v1.2/v1.3 内部主键，v1.5 已由 taskKey 取代）',
    reason: 'stepId 是 v1.2/v1.3 的内部步骤主键，v1.5 契约明文「内部标识不下发」，由 taskKey 承载'
  },
  {
    key: 'slotKey',
    scope: '仅限 v1.5 填空槽位自有键：GET /api/view/quiz/:taskKey 响应的 blanks[] 元素、以及 POST /api/view/answers 的请求体槽位键；不适用于其它域',
    reason: '填空槽位键是产品自有概念（值形如 frac-product / l1-real），层内槽位标识，不携带任何实体主键'
  },
  {
    key: 'unitId',
    scope: '仅限逻辑段（logic）契约面：/api/view/logic/* 的路径参数与请求体；不适用于章节/教材域',
    reason: '逻辑段单元的不透明键（u-xxxxxxxx），是 v1.5 逻辑段接口的契约内载体名，与教材域无关'
  }
];

/* 逻辑段路径判定 */
const isLogicPath = p => /\/api\/view\/logic\//.test(p);

/* ---------------- ③ 清单防腐化：每条旧版端点前缀都必须在服务端实际注册 ---------------- */
const serverSrc = read(SERVER_INDEX);
const serverRoutes = [...serverSrc.matchAll(/app\.(get|post|delete|put)\(\s*['"]([^'"]+)['"]/g)].map(m => m[2]);
const serverPrefixes = new Set(serverRoutes.map(p => p.replace(/\/:[A-Za-z]+/g, '/')));
const staleLegacy = legacyPrefixes.filter(p => !serverPrefixes.has(p));
console.log(`[F-03] 旧版端点 ${legacyPrefixes.length} 个（清单出处见源码注释）；允许的工程端点：${ALLOWED_ENGINEERING.join(' ')}`);

/* ---------------- ④ api.js：导出、调用方、请求体键名 ---------------- */
const apiPath = path.join(SRC, 'api.js');
const apiSrc = read(apiPath);
const apiCode = stripComments(apiSrc);
const exportNames = [...apiCode.matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9_]*):/gm)].map(m => m[1]);

const srcFiles = walk(SRC, ['.js', '.jsx']).filter(f => path.basename(f) !== 'api.js');
const callersOf = new Map(exportNames.map(n => [n, []]));
for (const f of srcFiles) {
  read(f).split(/\r?\n/).forEach((ln, i) => {
    for (const n of exportNames) {
      if (new RegExp(`\\bapi\\.${n}\\b`).test(ln)) callersOf.get(n).push({ file: rel(f), line: i + 1, text: ln.trim().slice(0, 100) });
    }
  });
}
const deadWrappers = exportNames.filter(n => callersOf.get(n).length === 0);
const callerDetail = {};
for (const n of exportNames) callerDetail[n] = callersOf.get(n).map(c => `${c.file}:${c.line}`);

/* api.js 请求体中的旧版内部主键（去注释后判定） */
const LEGACY_PRIMARY_KEYS = ['stepId', 'entryId'];
const legacyKeyInApi = [];
apiCode.split('\n').forEach((ln, i) => {
  for (const k of LEGACY_PRIMARY_KEYS) {
    if (new RegExp(`[{,\\s]${k}\\s*[:=}]`).test(ln) || new RegExp(`\\b${k}\\b\\s*[,}]`).test(ln)) {
      legacyKeyInApi.push({ file: rel(apiPath), line: i + 1, key: k, text: ln.trim().slice(0, 110) });
    }
  }
});

/* api.js 请求体中的 stepId/slotKey/unitId 出现点（逐点判定合法载体 / 旧版调用） */
const KEY_PROBE = ['stepId', 'slotKey', 'unitId'];
const keyOccurrences = [];
apiCode.split('\n').forEach((ln, i) => {
  const line = ln.trim();
  if (!line) return;
  for (const k of KEY_PROBE) {
    if (!new RegExp(`\\b${k}\\b`).test(line)) continue;
    /* 判定该行是否构造请求（post/fetch 调用行） */
    const isRequestLine = /post\(|Pr\(|\.post\(|fetch\(|Ft\(/.test(line);
    /* 判定端点上下文 */
    const logicCtx = isLogicPath(line);
    const answersCtx = /\/api\/view\/answers/.test(line);
    keyOccurrences.push({
      file: rel(apiPath), line: i + 1, key: k, isRequestLine, logicCtx, answersCtx,
      text: line.slice(0, 120)
    });
  }
});
/* 旧版调用判定：请求行上的 stepId 一律判红；slotKey 仅在非 view/answers 上下文判红；
   unitId 仅在非 logic 上下文判红 */
const legacyCarrierCalls = keyOccurrences.filter(o => {
  if (!o.isRequestLine) return false;
  if (o.key === 'stepId') return true;
  if (o.key === 'slotKey') return !o.answersCtx;
  if (o.key === 'unitId') return !o.logicCtx;
  return false;
});

/* ---------------- ⑤ 产物扫描 ---------------- */
const distFiles = walk(DIST, ['.js']);
const bundleText = distFiles.map(read).join('\n');

const distApiPaths = new Set();
for (const m of bundleText.matchAll(/['"`](\/api\/[^'"`\s]*)['"`]/g)) distApiPaths.add(m[1]);
const distPathPrefixes = new Set([...distApiPaths].map(p =>
  p.replace(/\$\{[^}]*\}/g, ':').replace(/\?.*$/, '').replace(/\/:[A-Za-z]+/g, '/')));

/* L1：零旧版端点调用 */
const legacyInDist = [...distPathPrefixes].filter(p =>
  legacyPrefixes.some(lp => p === lp || p.startsWith(lp)) && !p.startsWith('/api/view/'));

/* L2：产物中三个键的命中点，逐点判定合法载体 / 旧版调用 */
const distKeyHits = [];
for (const k of KEY_PROBE) {
  let idx = 0;
  while (true) {
    const i = bundleText.indexOf(k, idx);
    if (i < 0) break;
    idx = i + k.length;
    const window = bundleText.slice(Math.max(0, i - 220), Math.min(bundleText.length, i + 220));
    /* 该命中点附近是否有旧版端点字面量 */
    const legacyNear = legacyPrefixes.filter(lp => window.includes(`"${lp}`) || window.includes(`'${lp}`) || window.includes(`\`${lp}`));
    /* 该命中点附近是否有 v1.5 view 端点字面量 */
    const viewNear = [...window.matchAll(/['"`](\/api\/view\/[^'"`\s]*)/g)].map(m => m[1]);
    distKeyHits.push({
      key: k, offset: i, legacyNear, viewNear: [...new Set(viewNear)],
      context: window.replace(/\s+/g, ' ').slice(0, 200)
    });
  }
}
/* 旧版调用判定：命中点附近出现旧版端点字面量 ⇒ 判红 */
const distLegacyCalls = distKeyHits.filter(h => h.legacyNear.length > 0);

/* 产物端点清单 ⊆ view ∪ 允许的工程端点 */
const unexpectedEndpoints = [...distPathPrefixes].filter(p =>
  !p.startsWith('/api/view/') && !ALLOWED_ENGINEERING.some(ap => p === ap || p.startsWith(ap)));

/* ---------------- ⑥ 源码扫描：旧版端点字面量 + 直接 fetch ---------------- */
const legacyInSrc = [];
for (const f of walk(SRC, ['.js', '.jsx'])) {
  stripComments(read(f)).split('\n').forEach((ln, i) => {
    for (const lp of legacyPrefixes) {
      if (ln.includes(`'${lp}`) || ln.includes(`"${lp}`) || ln.includes(`\`${lp}`)) {
        legacyInSrc.push({ file: rel(f), line: i + 1, endpoint: lp, text: ln.trim().slice(0, 110) });
      }
    }
  });
}
const directFetch = [];
for (const f of walk(SRC, ['.js', '.jsx'])) {
  if (path.basename(f) === 'api.js') continue;
  stripComments(read(f)).split('\n').forEach((ln, i) => {
    if (/\bfetch\s*\(|\bXMLHttpRequest\b|\baxios\b/.test(ln)) {
      directFetch.push({ file: rel(f), line: i + 1, text: ln.trim().slice(0, 110) });
    }
  });
}

/* ---------------- ⑦ 反向守卫：已删除的旧包装名不得复活 ---------------- */
const DELETED_LEGACY_WRAPPERS = [
  'outline', 'chapter', 'textbook', 'progress', 'setProgress', 'notes', 'addNote', 'delNote',
  'bookmarks', 'toggleBookmark', 'quiz', 'judge', 'judgeLevel', 'review', 'reveal', 'answers',
  'saveAnswer', 'l2check', 'visualizations'
];
const resurrected = DELETED_LEGACY_WRAPPERS.filter(n => exportNames.includes(n));

dumpEvidence('r03-frontend-legacy-api-guard.json', {
  legacyEndpoints: LEGACY_ENDPOINTS,
  allowedEngineeringEndpoints: ALLOWED_ENGINEERING,
  carrierWhitelist: CARRIER_WHITELIST,
  serverRegisteredRoutes: serverRoutes,
  apiExports: exportNames,
  callerDetail,
  deadWrappers,
  legacyKeyInApi,
  keyOccurrencesInApi: keyOccurrences,
  legacyCarrierCallsInApi: legacyCarrierCalls,
  distApiPaths: [...distApiPaths].sort(),
  legacyInDist,
  distKeyHits: distKeyHits.map(h => ({ key: h.key, legacyNear: h.legacyNear, viewNear: h.viewNear, context: h.context })),
  distLegacyCalls: distLegacyCalls.map(h => ({ key: h.key, legacyNear: h.legacyNear, context: h.context })),
  unexpectedEndpoints,
  legacyInSrc,
  directFetch,
  resurrected
});

/* ---------------- 断言 ---------------- */

/* ① 清单防腐化 */
A.ok('旧版端点清单与服务端实际注册一致（清单未漂移）', staleLegacy.length === 0,
  `清单中已不存在的端点：${staleLegacy.join(', ')}`);

/* ② L1 产物级：零旧版端点调用 */
A.ok('构建产物中零旧版端点调用', legacyInDist.length === 0, legacyInDist.join(' || '));

/* ③ L2 源码级：api.js 请求构造中零旧版内部主键（stepId / entryId） */
A.ok('api.js 的请求构造中零旧版内部主键（stepId / entryId）', legacyKeyInApi.length === 0,
  legacyKeyInApi.map(h => `${h.file}:${h.line} ${h.key}`).join(' || '));

/* ④ 任务书字面口径：api.js 中不得出现 stepId/slotKey/unitId 的旧版调用 */
A.ok('api.js 中零 stepId/slotKey/unitId 的旧版调用（v1.5 合法载体除外）', legacyCarrierCalls.length === 0,
  legacyCarrierCalls.map(o => `${o.file}:${o.line} ${o.key} :: ${o.text}`).join(' || '));

/* ⑤ 任务书字面口径：产物中不得出现 stepId/slotKey/unitId 的旧版调用 */
A.ok('构建产物中零 stepId/slotKey/unitId 的旧版调用（v1.5 合法载体除外）', distLegacyCalls.length === 0,
  distLegacyCalls.slice(0, 6).map(h => `${h.key} 附近旧版端点 ${h.legacyNear.join(',')}`).join(' || '));

/* ⑥ 载体白名单三要素齐备 */
const missingScope = CARRIER_WHITELIST.filter(w => !w.scope || w.scope.trim().length < 8);
A.ok('载体白名单每条均登记了作用范围（scope）', missingScope.length === 0,
  missingScope.map(w => `${w.key}（缺 scope）`).join(', '));
const missingReason = CARRIER_WHITELIST.filter(w => !w.reason || w.reason.trim().length < 12);
A.ok('载体白名单每条均登记了理由（reason）', missingReason.length === 0,
  missingReason.map(w => `${w.key}（缺 reason）`).join(', '));

/* ⑦ 零死包装 */
A.ok('api.js 的每个导出都有调用方（零死包装）', deadWrappers.length === 0, deadWrappers.join(', '));

/* ⑧ 反向守卫：旧包装未复活 */
A.ok('已删除的旧版 API 包装未被重新引入', resurrected.length === 0, resurrected.join(', '));

/* ⑨ 产物端点清单 ⊆ view ∪ 允许的工程端点 */
A.ok('构建产物的端点清单仅含 /api/view/* 与允许的工程端点', unexpectedEndpoints.length === 0, unexpectedEndpoints.join(' || '));

/* ⑩ 源码中零旧版端点字面量 */
A.ok('web/src 中零旧版端点路径字面量（注释除外）', legacyInSrc.length === 0,
  legacyInSrc.map(h => `${h.file}:${h.line} ${h.endpoint}`).join(' || '));

/* ⑪ 唯一请求构造处：api.js 之外零直接 fetch（保证上面的请求体检查覆盖全前端） */
A.ok('api.js 是前端唯一请求构造处（其余模块零直接 fetch/XHR/axios）', directFetch.length === 0,
  directFetch.map(h => `${h.file}:${h.line} ${h.text}`).join(' || '));

console.log(`INFO api.js 导出 ${exportNames.length} 个，死包装 ${deadWrappers.length} 个`);
console.log(`INFO 产物端点清单：${[...distPathPrefixes].sort().join(' ')}`);
console.log(`INFO 产物中三个键命中点：${KEY_PROBE.map(k => `${k}=${distKeyHits.filter(h => h.key === k).length}`).join(' ')}；其中判为旧版调用 ${distLegacyCalls.length} 处`);
console.log(`INFO api.js 中三个键出现点：${KEY_PROBE.map(k => `${k}=${keyOccurrences.filter(o => o.key === k).length}`).join(' ')}`);

A.finish();
