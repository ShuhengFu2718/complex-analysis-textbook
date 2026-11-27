/* qa-e2e-static-spa.mjs —— e2e：SPA 静态托管（深链接回落 / 资源 200 / MIME 正确 / 未知 API 返回 JSON）
 *
 * 覆盖点：
 *   ① 根路径与深链接回落：任意非 /api 路径都应回落到 index.html（200 + text/html + no-cache），
 *      且回落内容与「/」逐字节一致；
 *   ② 入口 HTML 引用的 JS/CSS 资源均可达且 MIME 正确；
 *   ③ 样式表引用的全部字体资源（woff2/woff/ttf）均可达且 MIME 正确；
 *   ④ 未知 /api 路由必须返回 JSON 404（不得回退为 HTML 错误页）；
 *   ⑤ 缺失的静态资源必须返回 404（不得被 SPA 回落吞成 200 的 index.html）；
 *   ⑥ /api/health 不被静态回落遮蔽。
 *
 * 运行：node qa-e2e-static-spa.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { fetchText, waitHealthy } from './qa-e2e-lib.mjs';
import { makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-static-spa.json');
console.log(`[qa-e2e-static-spa] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

async function raw(p, init = {}) {
  const r = await fetchText(p, init);
  const out = {
    status: r.status,
    ct: r.headers.get('content-type') || '',
    cc: r.headers.get('cache-control') || '',
    len: r.text.length,
    text: r.text
  };
  rec.add({ method: init.method || 'GET', path: p, status: out.status, contentType: out.ct, cacheControl: out.cc, bodyLen: out.len, body: out.text.slice(0, 300) });
  return out;
}

/* 资源 MIME 期望表（按扩展名） */
const MIME_EXPECT = {
  '.js': [/^application\/javascript/i, /^text\/javascript/i],
  '.mjs': [/^application\/javascript/i, /^text\/javascript/i],
  '.css': [/^text\/css/i],
  '.woff2': [/^font\/woff2/i],
  '.woff': [/^font\/woff/i, /^application\/font-woff/i],
  '.ttf': [/^font\/ttf/i, /^application\/x-font-ttf/i, /^application\/font-sfnt/i]
};
const extOf = p => {
  const m = /\.[a-z0-9]+$/i.exec(p.split('?')[0]);
  return m ? m[0].toLowerCase() : '';
};
const mimeOk = (p, ct) => {
  const exp = MIME_EXPECT[extOf(p)];
  if (!exp) return true;              /* 无登记期望 → 不判 */
  return exp.some(re => re.test(ct));
};

/* ---------------- ① 根路径 ---------------- */
console.log('\n① 根路径');
const root = await raw('/');
A.ok('GET / 返回 200', root.status === 200, `status=${root.status}`);
A.ok('GET / 的 Content-Type 为 text/html', /^text\/html/i.test(root.ct), root.ct);
A.ok('GET / 的 Content-Type 声明 charset=utf-8', /charset=utf-8/i.test(root.ct), root.ct);
A.ok('GET / 的响应体含挂载点 <div id="root">', /<div id="root">/.test(root.text));
A.ok('GET / 的响应体含 lang 声明', /<html lang="zh-CN">/.test(root.text));

/* ---------------- ② 深链接回落 ---------------- */
console.log('\n② 深链接回落');
const DEEP = ['/study', '/practice/ch01', '/deep/link/with/segments', '/some/page?a=1&b=2', '/ch01/unit-1'];
for (const p of DEEP) {
  const r = await raw(p);
  A.ok(`深链接 ${p} 回落为 200 + text/html`, r.status === 200 && /^text\/html/i.test(r.ct),
    `status=${r.status} ct=${r.ct}`);
  A.ok(`深链接 ${p} 回落内容与「/」逐字节一致`, r.text === root.text,
    `len=${r.len} vs root=${root.len}`);
  A.ok(`深链接 ${p} 带 Cache-Control: no-cache`, /no-cache/i.test(r.cc), r.cc);
}

/* ---------------- ③ 入口资源可达且 MIME 正确 ---------------- */
console.log('\n③ 入口资源');
const htmlAssets = [...new Set((root.text.match(/\/assets\/[^"')]+/g) || []))];
A.ok('入口 HTML 引用了构建产物资源', htmlAssets.length > 0, htmlAssets.join(','));
for (const a of htmlAssets) {
  const r = await raw(a);
  A.ok(`入口资源 ${a} 返回 200`, r.status === 200, `status=${r.status}`);
  A.ok(`入口资源 ${a} MIME 正确`, mimeOk(a, r.ct), `ct=${r.ct} 期望=${MIME_EXPECT[extOf(a)]?.join(' 或 ')}`);
  A.ok(`入口资源 ${a} 未被回落成 HTML`, !/^text\/html/i.test(r.ct), r.ct);
}

/* ---------------- ④ 样式表引用的字体资源 ---------------- */
console.log('\n④ 字体资源');
const cssRef = htmlAssets.find(a => extOf(a) === '.css');
if (!cssRef) {
  A.ok('找到入口引用的样式表', false, 'index.html 未引用 .css');
} else {
  const css = await raw(cssRef);
  const fontUrls = [...new Set((css.text.match(/\/assets\/[^)"']+/g) || []))];
  A.ok('样式表引用了字体资源', fontUrls.length > 0, `count=${fontUrls.length}`);
  const bad = [];
  for (const u of fontUrls) {
    const r = await raw(u);
    if (r.status !== 200 || !mimeOk(u, r.ct) || /^text\/html/i.test(r.ct)) {
      bad.push(`${u} status=${r.status} ct=${r.ct}`);
    }
  }
  A.ok('全部字体资源可达且 MIME 正确（不得被回落成 HTML）', bad.length === 0,
    `共 ${fontUrls.length} 个，异常 ${bad.length}：${bad.slice(0, 5).join(' | ')}`);
}

/* ---------------- ⑤ 未知 /api 路由必须返回 JSON ---------------- */
console.log('\n⑤ 未知 API 路由');
for (const p of ['/api/__no_such_route__', '/api/view/__no_such_route__', '/api/quiz/__no_such_step__']) {
  const r = await raw(p);
  A.ok(`未知 API ${p} 返回 404`, r.status === 404, `status=${r.status}`);
  A.ok(`未知 API ${p} 错误体为 JSON`, /^application\/json/i.test(r.ct), `ct=${r.ct}`);
  let parsed = null;
  try { parsed = JSON.parse(r.text); } catch { /* 非 JSON */ }
  A.ok(`未知 API ${p} 错误体含 error 字段`, isObjLike(parsed) && 'error' in parsed,
    r.text.slice(0, 160).replace(/\s+/g, ' '));
}
function isObjLike(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

/* ---------------- ⑥ 缺失静态资源必须 404 ---------------- */
console.log('\n⑥ 缺失静态资源');
for (const p of ['/assets/__missing_asset__.js', '/assets/__missing_font__.woff2', '/__missing_page__.css']) {
  const r = await raw(p);
  A.ok(`缺失资源 ${p} 返回 404（不得被 SPA 回落吞成 200）`, r.status === 404,
    `status=${r.status} ct=${r.ct}`);
  A.ok(`缺失资源 ${p} 未被回落为 index.html（响应体与入口不同）`, r.text !== root.text,
    `ct=${r.ct} len=${r.len}`);
}

/* ---------------- ⑦ API 未被静态回落遮蔽 ---------------- */
console.log('\n⑦ API 未被静态回落遮蔽');
{
  const h = await raw('/api/health');
  A.ok('/api/health 仍返回 200', h.status === 200, `status=${h.status}`);
  A.ok('/api/health 仍返回 JSON', /^application\/json/i.test(h.ct), h.ct);
  A.ok('/api/health 未被回落为 HTML', !/<html/i.test(h.text), h.text.slice(0, 120));
}

const evidence = rec.flush();
console.log(`\n证据：${evidence}`);
A.finish();
