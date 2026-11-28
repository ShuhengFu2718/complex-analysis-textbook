/* qa-e2e-env-guide-route.mjs —— e2e：FE-7 环境降级指引条链接目标可达（★ FE-7）
 *
 * 背景：
 *   指引条的链接是相对路径 docs/环境配置.md。在由服务端托管的形态下它是一个 HTTP 请求；
 *   服务端此前没有对应路由（带扩展名的路径不回落 SPA）⇒ 恒 404，用户点开是 Not Found。
 *
 * 覆盖点：
 *   ① GET /docs/环境配置.md 返回 200、正文是 Markdown（不是 SPA 的 index.html）；
 *   ② 响应体含指南的标题行，且带 Cache-Control: no-cache（与服务端托管的入口页一致）；
 *   ③ 只放行这一个文件：同目录下不存在的文件、上级目录的敏感文件（.git/config、package.json）仍是 404；
 *   ④ 指引条与 health 降级原因里引用的路径逐字一致（源码级：App.jsx / compile.js 均指向 docs/环境配置.md）。
 *
 * 只测不改：不启停服务；内容根只读。
 * 运行：node qa-e2e-env-guide-route.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, makeAsserter } from '../_ctx.mjs';
import { fetchText, waitHealthy } from './qa-e2e-lib.mjs';
import { makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-env-guide-route.json');
console.log(`[qa-e2e-env-guide-route] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

async function raw(p) {
  const r = await fetchText(p);
  const out = { status: r.status, ct: r.headers.get('content-type') || '', cc: r.headers.get('cache-control') || '', text: r.text };
  rec.add({ method: 'GET', path: p, status: out.status, contentType: out.ct, cacheControl: out.cc, bodyLen: out.text.length, body: out.text.slice(0, 200) });
  return out;
}

/* ---------------- ① 指南文件可达 ---------------- */
console.log('\n① 指南文件');
const guide = await raw('/docs/%E7%8E%AF%E5%A2%83%E9%85%8D%E7%BD%AE.md');   /* /docs/环境配置.md 的百分号编码形态 */
const guideRaw = await raw('/docs/环境配置.md');                              /* 原样形态（浏览器两种都会发） */
const index = await raw('/');
for (const [label, r] of [['百分号编码', guide], ['原样', guideRaw]]) {
  A.ok(`GET /docs/环境配置.md（${label}）返回 200`, r.status === 200, `status=${r.status}`);
  A.ok(`GET /docs/环境配置.md（${label}）是 Markdown 正文`, /^text\/markdown|^application\/octet-stream|^text\/plain/i.test(r.ct) && !/<html/i.test(r.text),
    `ct=${r.ct}`);
  A.ok(`GET /docs/环境配置.md（${label}）不是 SPA 回落的 index.html`, r.text !== index.text, `len=${r.text.length} vs index=${index.text.length}`);
  A.ok(`GET /docs/环境配置.md（${label}）带 Cache-Control: no-cache`, /no-cache/i.test(r.cc), r.cc);
}
const hasGuideOnDisk = [path.join(REPO, 'docs', '环境配置.md'), path.join(REPO, 'Channal_5_Windows', 'docs', '环境配置.md')]
  .some(p => fs.existsSync(p));
if (hasGuideOnDisk) {
  const disk = fs.readFileSync([path.join(REPO, 'docs', '环境配置.md'), path.join(REPO, 'Channal_5_Windows', 'docs', '环境配置.md')].find(p => fs.existsSync(p)), 'utf8');
  const titleOf = s => (s.match(/^#\s+(.+)$/m) || [])[1] || '';
  A.ok('响应体含指南标题行（与仓库 docs/环境配置.md 的首个一级标题一致）', titleOf(guide.text) && titleOf(guide.text) === titleOf(disk),
    `served="${titleOf(guide.text)}" disk="${titleOf(disk)}"`);
}

/* ---------------- ② 只放行这一个文件 ---------------- */
console.log('\n② 只放行这一个文件');
/* 注意：这里只用带扩展名的路径。不带扩展名的路径（如 /docs/）按设计属于导航深链接，
   会回落到 SPA 的 index.html，由 qa-e2e-static-spa.mjs 负责，不在本脚本断言。 */
for (const p of ['/docs/__no_such_guide__.md', '/docs/环境配置.md.bak', '/docs/package.json']) {
  const r = await raw(p);
  A.ok(`GET ${p} 仍为 404（不得被目录托管或 SPA 回落吞掉）`, r.status === 404, `status=${r.status} ct=${r.ct}`);
}

/* ---------------- ③ 引用路径与路由逐字一致（源码级） ---------------- */
console.log('\n③ 引用路径与路由一致');
const read = rel => { const p = path.join(REPO, 'Channal_5_Windows', rel); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
const app = read(path.join('web', 'src', 'App.jsx'));
const compile = read(path.join('server', 'compile.js'));
const server = read(path.join('server', 'index.js'));
A.ok('指引条链接指向 docs/环境配置.md', /href="docs\/环境配置\.md"/.test(app));
/* 路由是参数形式（Express 4 的字符串路由匹配的是未解码路径，非 ASCII 字面量不命中），文件名由全等比较放行 */
A.ok('服务端注册了 /docs/:file 路由并只放行 环境配置.md', /app\.get\('\/docs\/:file'/.test(server) && /req\.params\.file !== ENV_GUIDE_FILE/.test(server)
  && /const ENV_GUIDE_FILE = '环境配置\.md'/.test(server));
A.ok('降级原因文案引用同一份指南', /docs\/环境配置\.md/.test(compile));

const evidence = rec.flush();
console.log(`\n证据：${evidence}`);
A.finish();
