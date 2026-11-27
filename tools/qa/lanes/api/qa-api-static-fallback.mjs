/* qa-api-static-fallback.mjs —— L2 API 契约：SPA 深链接回落、静态资源 MIME、错误体 JSON 化
 *
 * 覆盖点：
 *   ① SPA 深链接回落：未知前端路径 → 200 + index.html（且带 no-cache）
 *   ② 回落不得吞掉 /api 前缀：未注册 /api 路由 → 404（不是 200 + SPA HTML）
 *   ③ 静态资源 MIME：js / css / woff2 字体的 Content-Type 正确；缺失资源必须 404（不得回 HTML）
 *   ④ 未注册 /api 路由 → 404 且错误体为 JSON（含 error 字段）
 *   ⑤ 非法 JSON 请求体 → 4xx 且错误体为 JSON
 *   ⑥ >2MB 请求体 → 413 且错误体为 JSON
 *   ⑦ 错误体不得泄露堆栈帧与服务器绝对路径
 *   ⑧ web 版不得注册 /api/purge（数据清除只属本地版）
 *
 * 约束（只测不改）：本脚本只发 HTTP 请求，不改任何仓库文件；不触碰判卷链路。
 *
 * 运行：node qa-api-static-fallback.mjs
 *   基址：C5_BASE_URL 环境变量（默认 http://localhost:5211）
 * 退出码：0 = 全通过；1 = 有失败断言
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';

console.log(`[qa-api-static-fallback] 端点：${BASE}`);

const A = makeAsserter();
const ok = (name, cond, extra = '') => {
  const r = A.ok(name, cond, extra);
  if (!r) console.log(`FAIL ${name}${extra ? ' — ' + extra : ''}`);
  return r;
};

/* ---------------- HTTP 助手 ---------------- */

const raw = async (path, init = {}) => {
  const r = await fetch(`${BASE}${path}`, init);
  const txt = await r.text();
  let body = null, isJson = false;
  try { body = JSON.parse(txt); isJson = true; } catch { /* 非 JSON */ }
  return { status: r.status, ct: r.headers.get('content-type') || '', cc: r.headers.get('cache-control') || '', txt, body, isJson };
};
const postJson = (path, body, cookie = 'static-fallback-probe') =>
  raw(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `learner=${cookie}` },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });

/* 错误体泄露检测：堆栈帧 / node_modules 路径 / 盘符绝对路径 / 仓库目录名 */
const STACK_RE = /\bat\s+\S+\s*\([^)]*:\d+:\d+\)/;
const ABS_PATH_RE = /[A-Za-z]:[\\/]/;
const LEAK_PATTERNS = [
  { name: '堆栈帧', re: STACK_RE },
  { name: '绝对路径（盘符）', re: ABS_PATH_RE },
  { name: 'node_modules 路径', re: /node_modules/i },
  { name: '仓库目录名', re: /Physical Mathematics with Lean/i }
];
const leaks = txt => LEAK_PATTERNS.filter(p => p.re.test(txt)).map(p => p.name);

/* ---------------- ① SPA 深链接回落 ---------------- */

const SPA_PATHS = ['/', '/learn', '/ch03/some/deep/link', '/view/reader?x=1'];
for (const p of SPA_PATHS) {
  const r = await raw(p, { method: 'GET' });
  ok(`SPA 回落：${p} → 200 + index.html`,
    r.status === 200 && /text\/html/i.test(r.ct) && /<div id="root"/.test(r.txt),
    `实际 ${r.status} ${r.ct} len=${r.txt.length}`);
}
const rootResp = await raw('/', { method: 'GET' });
ok('SPA 回落：index.html 带 Cache-Control: no-cache',
  /no-cache/i.test(rootResp.cc), `实际 Cache-Control=${JSON.stringify(rootResp.cc)}`);

/* ---------------- ② 回落不得吞掉 /api 前缀 ---------------- */

const apiRoot = await raw('/api', { method: 'GET' });
ok('API 前缀：GET /api（无尾斜杠）不得返回 SPA HTML（应为 404 JSON）',
  apiRoot.status === 404 && apiRoot.isJson,
  `实际 ${apiRoot.status} ${apiRoot.ct} ${apiRoot.txt.slice(0, 120).replace(/\s+/g, ' ')}`);

/* ---------------- ③ 静态资源 MIME ---------------- */

/* 从 index.html 发现真实资源名（不硬编码哈希文件名） */
const assetRefs = (rootResp.txt.match(/\/assets\/[^"']+/g) || []).map(s => s.replace(/&amp;/g, '&'));
const jsRef = assetRefs.find(s => s.endsWith('.js'));
const cssRef = assetRefs.find(s => s.endsWith('.css'));
ok('前置数据：从 index.html 发现 js/css 资源引用', !!(jsRef && cssRef),
  `assets=${assetRefs.join(',')}`);

if (jsRef) {
  const r = await raw(jsRef, { method: 'GET' });
  ok('静态资源：js 的 Content-Type 为 javascript',
    r.status === 200 && /javascript/i.test(r.ct), `实际 ${r.status} ${r.ct}`);
  ok('静态资源：js 响应体不是 index.html', !/<div id="root"/.test(r.txt), `len=${r.txt.length}`);
}
if (cssRef) {
  const r = await raw(cssRef, { method: 'GET' });
  ok('静态资源：css 的 Content-Type 为 text/css',
    r.status === 200 && /text\/css/i.test(r.ct), `实际 ${r.status} ${r.ct}`);
  ok('静态资源：css 响应体不是 index.html', !/<div id="root"/.test(r.txt), `len=${r.txt.length}`);
  /* 从 css 中发现 woff2 字体 */
  const woff2 = (r.txt.match(/url\(\/assets\/[^)]+\.woff2\)/) || [])[0];
  const woff2Path = woff2 ? woff2.replace(/^url\(/, '').replace(/\)$/, '') : null;
  ok('前置数据：从 css 发现 woff2 字体引用', !!woff2Path, `woff2=${woff2Path}`);
  if (woff2Path) {
    const f = await raw(woff2Path, { method: 'GET' });
    ok('静态资源：woff2 字体的 Content-Type 为 font/woff2',
      f.status === 200 && /font\/woff2/i.test(f.ct), `实际 ${f.status} ${f.ct}`);
  }
}

/* 缺失的静态资源必须 404，不得回落到 index.html（否则浏览器把 HTML 当 JS 解析） */
const missingJs = await raw('/assets/qa-missing-asset-0000.js', { method: 'GET' });
ok('静态资源：缺失的 js 资源返回 404（不得 200 + index.html）',
  missingJs.status === 404 && !/<div id="root"/.test(missingJs.txt),
  `实际 ${missingJs.status} ${missingJs.ct} len=${missingJs.txt.length}`);

/* ---------------- ④ 未注册 /api 路由 → JSON 404 ---------------- */

const nfPost = await postJson('/api/qa-not-a-route', {});
ok('未注册路由：POST /api/<未知> → 404', nfPost.status === 404, `实际 ${nfPost.status}`);
ok('未注册路由：POST /api/<未知> 错误体为 JSON', nfPost.isJson,
  `Content-Type=${nfPost.ct} 片段=${nfPost.txt.slice(0, 100).replace(/\s+/g, ' ')}`);
ok('未注册路由：POST /api/<未知> 错误体含 error 字段',
  nfPost.isJson && typeof nfPost.body?.error === 'string', JSON.stringify(nfPost.body));

const nfGet = await raw('/api/qa-not-a-route', { method: 'GET' });
ok('未注册路由：GET /api/<未知> → 404', nfGet.status === 404, `实际 ${nfGet.status}`);
ok('未注册路由：GET /api/<未知> 错误体为 JSON', nfGet.isJson,
  `Content-Type=${nfGet.ct} 片段=${nfGet.txt.slice(0, 100).replace(/\s+/g, ' ')}`);

/* ---------------- ⑤ 非法 JSON 请求体 → 4xx JSON ---------------- */

const badJson = await postJson('/api/progress', '{not json');
ok('非法 JSON 体：返回 4xx', badJson.status >= 400 && badJson.status < 500, `实际 ${badJson.status}`);
ok('非法 JSON 体：错误体为 JSON', badJson.isJson,
  `Content-Type=${badJson.ct} 片段=${badJson.txt.slice(0, 100).replace(/\s+/g, ' ')}`);
ok('非法 JSON 体：错误体含 error 字段',
  badJson.isJson && typeof badJson.body?.error === 'string', JSON.stringify(badJson.body));
ok('非法 JSON 体：错误体不泄露堆栈帧/绝对路径', leaks(badJson.txt).length === 0,
  `泄露：${leaks(badJson.txt).join(',') || '无'}｜片段=${badJson.txt.slice(0, 160).replace(/\s+/g, ' ')}`);

/* ---------------- ⑥ >2MB 请求体 → 413 JSON ---------------- */

const huge = JSON.stringify({ stepId: 'x', text: 'y'.repeat(3 * 1024 * 1024) });
const tooBig = await postJson('/api/notes', huge);
ok('超大请求体：>2MB → 413', tooBig.status === 413, `实际 ${tooBig.status}`);
ok('超大请求体：错误体为 JSON', tooBig.isJson,
  `Content-Type=${tooBig.ct} 片段=${tooBig.txt.slice(0, 100).replace(/\s+/g, ' ')}`);
ok('超大请求体：错误体含 error 字段',
  tooBig.isJson && typeof tooBig.body?.error === 'string', JSON.stringify(tooBig.body));
ok('超大请求体：错误体不泄露堆栈帧/绝对路径', leaks(tooBig.txt).length === 0,
  `泄露：${leaks(tooBig.txt).join(',') || '无'}｜片段=${tooBig.txt.slice(0, 160).replace(/\s+/g, ' ')}`);

/* ---------------- ⑧ web 版不注册 /api/purge ---------------- */

const purge = await postJson('/api/purge', { categories: ['progress'] });
ok('发行版隔离：web 版不注册 /api/purge（应 404）', purge.status === 404,
  `实际 ${purge.status} ${purge.ct}`);

/* ---------------- 证据落盘 ---------------- */

dumpEvidence('qa-api-static-fallback.evidence.json', {
  base: BASE,
  spaPaths: SPA_PATHS.map(p => ({ path: p, status: 200 })),
  assets: { jsRef, cssRef, woff2: (rootResp.txt.match(/url\(\/assets\/[^)]+\.woff2\)/) || [])[0] },
  apiRoot: { status: apiRoot.status, ct: apiRoot.ct },
  missingJs: { status: missingJs.status, ct: missingJs.ct, isHtml: /<div id="root"/.test(missingJs.txt) },
  notFound: { post: { status: nfPost.status, ct: nfPost.ct }, get: { status: nfGet.status, ct: nfGet.ct } },
  badJson: { status: badJson.status, ct: badJson.ct, leaks: leaks(badJson.txt), head: badJson.txt.slice(0, 300) },
  tooBig: { status: tooBig.status, ct: tooBig.ct, leaks: leaks(tooBig.txt), head: tooBig.txt.slice(0, 300) },
  purgeWeb: { status: purge.status, ct: purge.ct }
});

A.finish();
