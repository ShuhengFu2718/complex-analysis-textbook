/* qa-frontend-legacy-api-guard.mjs —— F-02：旧版 API 包装误接线的回归守卫
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「旧版 API 包装误接线的回归守卫」）：
 *   ① **旧版端点清单的事实来源** = round-01 F-30 删除前的 api.js（即 git HEAD 版本）中
 *      19 个旧版包装所调用的端点（见 LEGACY_ENDPOINTS 常量的逐条出处注释）。
 *      清单里的每条都必须在服务端**实际注册**（从 server/index.js 路由表核对），
 *      否则清单已漂移 → 判红（防止清单腐化后守卫失效）。
 *   ② **产物级守卫**：入库构建产物（web/dist）中零旧版端点调用；
 *      且产物端点清单 ⊆ /api/view/* ∪ 允许的工程端点。
 *   ③ **源码级守卫**：web/src 中零旧版端点字面量（注释除外）。
 *   ④ **零死包装**：api.js 的每个导出都至少有一个调用方。
 *   ⑤ **反向守卫**：19 个旧版包装名未被重新导出。
 *
 * 口径说明：
 *   · 「旧版调用」= 对 LEGACY_ENDPOINTS 中端点的调用。**view 化端点携带 slotKey /
 *     unitId 是 v1.5 契约允许的载体名**（值已脱敏，见 F-01 契约载体层），不属旧版调用。
 *   · 允许的工程端点（ALLOWED_ENGINEERING）：/api/me、/api/discussions、/api/learnmode、
 *     /api/edition、/api/purge、/api/health —— 均不携带内部主键，是前端在用的正当接口。
 *   · 请求体键名只从**去注释后的源码**判定；产物侧因已压缩、无法可靠区分
 *     「请求体字面量」与「解构模式」，故产物侧只判端点路径，请求体形状由源码侧判。
 *   · api.js 是前端**唯一**的请求构造处，故 api.js 的请求体形状检查即覆盖全前端。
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

/* ---------------- ① 旧版端点清单（事实来源：round-01 F-30 删除前的 api.js） ---------------- */
const LEGACY_ENDPOINTS = [
  { prefix: '/api/outline', from: 'outline: () => F(\'/api/outline\')' },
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

/* 清单防腐化：每条旧版端点前缀都必须在服务端实际注册 */
const serverSrc = read(SERVER_INDEX);
const serverRoutes = [...serverSrc.matchAll(/app\.(get|post|delete|put)\(\s*['"]([^'"]+)['"]/g)]
  .map(m => m[2]);
const serverPrefixes = new Set(serverRoutes.map(p => p.replace(/\/:[A-Za-z]+/g, '/')));
const staleLegacy = legacyPrefixes.filter(p => !serverPrefixes.has(p));
console.log(`[qa-frontend-legacy-api-guard] 旧版端点 ${legacyPrefixes.length} 个（清单出处见源码注释）`);
console.log(`[qa-frontend-legacy-api-guard] 允许的工程端点：${ALLOWED_ENGINEERING.join(' ')}`);

/* ---------------- ② api.js：导出、调用方、请求体键名 ---------------- */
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

/* api.js 请求体 / URL 中的旧版内部主键（去注释后判定） */
const legacyKeyInApi = [];
apiCode.split('\n').forEach((ln, i) => {
  if (!ln.trim()) return;
  for (const k of ['stepId', 'entryId']) {
    if (new RegExp(`[{,\\s]${k}\\s*[:=}]`).test(ln) || new RegExp(`\\b${k}\\b\\s*[,}]`).test(ln)) {
      legacyKeyInApi.push({ file: rel(apiPath), line: i + 1, key: k, text: ln.trim().slice(0, 110) });
    }
  }
});

/* ---------------- ③ 产物扫描 ---------------- */
const distFiles = walk(DIST, ['.js']);
const bundleText = distFiles.map(read).join('\n');

const distApiPaths = new Set();
for (const m of bundleText.matchAll(/['"`](\/api\/[^'"`\s]*)['"`]/g)) distApiPaths.add(m[1]);
const distPathPrefixes = new Set([...distApiPaths].map(p =>
  p.replace(/\$\{[^}]*\}/g, ':').replace(/\?.*$/, '').replace(/\/:[A-Za-z]+/g, '/')));

const legacyInDist = [...distPathPrefixes].filter(p =>
  legacyPrefixes.some(lp => p === lp || p.startsWith(lp)) && !p.startsWith('/api/view/'));

/* ---------------- ④ 源码扫描：旧版端点字面量 ---------------- */
const legacyInSrc = [];
for (const f of walk(SRC, ['.js', '.jsx'])) {
  stripComments(read(f)).split(/\r?\n/).forEach((ln, i) => {
    for (const lp of legacyPrefixes) {
      if (ln.includes(`'${lp}`) || ln.includes(`"${lp}`) || ln.includes(`\`${lp}`)) {
        legacyInSrc.push({ file: rel(f), line: i + 1, endpoint: lp, text: ln.trim().slice(0, 110) });
      }
    }
  });
}

/* ---------------- ⑤ 旧版包装名反向守卫 ---------------- */
const DELETED_LEGACY_WRAPPERS = [
  'outline', 'chapter', 'textbook', 'progress', 'setProgress', 'notes', 'addNote', 'delNote',
  'bookmarks', 'toggleBookmark', 'quiz', 'judge', 'judgeLevel', 'review', 'reveal', 'answers',
  'saveAnswer', 'l2check', 'visualizations'
];
const resurrected = DELETED_LEGACY_WRAPPERS.filter(n => exportNames.includes(n));

dumpEvidence('frontend-legacy-api-guard.json', {
  legacyEndpoints: LEGACY_ENDPOINTS,
  allowedEngineeringEndpoints: ALLOWED_ENGINEERING,
  serverRegisteredRoutes: serverRoutes,
  apiExports: exportNames,
  callerDetail,
  deadWrappers,
  distApiPaths: [...distApiPaths].sort(),
  legacyInDist,
  legacyKeyInApi,
  legacyInSrc,
  resurrected
});

/* ---------------- 断言 ---------------- */

/* ① 清单防腐化：旧版端点清单与服务端实际注册一致 */
A.ok('旧版端点清单与服务端实际注册一致（清单未漂移）', staleLegacy.length === 0,
  `清单中已不存在的端点：${staleLegacy.join(', ')}`);

/* ② 产物中零旧版端点调用 */
A.ok('构建产物中零旧版端点调用', legacyInDist.length === 0, legacyInDist.join(' || '));

/* ③ api.js 请求构造中零旧版内部主键 */
A.ok('api.js 的请求构造中零旧版内部主键（stepId / entryId）', legacyKeyInApi.length === 0,
  legacyKeyInApi.map(h => `${h.file}:${h.line} ${h.key}`).join(' || '));

/* ④ 源码中零旧版端点字面量 */
A.ok('web/src 中零旧版端点路径字面量（注释除外）', legacyInSrc.length === 0,
  legacyInSrc.map(h => `${h.file}:${h.line} ${h.endpoint}`).join(' || '));

/* ⑤ 零死包装 */
A.ok('api.js 的每个导出都有调用方（零死包装）', deadWrappers.length === 0, deadWrappers.join(', '));

/* ⑥ 反向守卫：已删除的 19 个旧包装未复活 */
A.ok('已删除的 19 个旧版 API 包装未被重新引入', resurrected.length === 0, resurrected.join(', '));

/* ⑦ 产物端点清单 ⊆ view 端点 ∪ 允许的工程端点 */
const unexpected = [...distPathPrefixes].filter(p =>
  !p.startsWith('/api/view/') && !ALLOWED_ENGINEERING.some(ap => p === ap || p.startsWith(ap)));
A.ok('构建产物的端点清单仅含 /api/view/* 与允许的工程端点', unexpected.length === 0, unexpected.join(' || '));

console.log(`INFO api.js 导出 ${exportNames.length} 个，调用方最少者：${exportNames.map(n => `${n}=${callersOf.get(n).length}`).sort((a, b) => Number(a.split('=')[1]) - Number(b.split('=')[1])).slice(0, 5).join(' ')}`);
console.log(`INFO 产物端点清单：${[...distPathPrefixes].sort().join(' ')}`);

A.finish();
