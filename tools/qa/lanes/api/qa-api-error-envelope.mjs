/* qa-api-error-envelope.mjs —— 请求「信封」维度：畸形 Cookie / 畸形 JSON / Content-Type / 大体 / 方法错配 / 查询参数 / 路径穿越
 *
 * 覆盖点（round-04 new-test-ideas §3(1)，~34 条断言）：
 *   ① 畸形 Cookie 头（learner=% / %E0%A4%A / %zz）对 GET /api/health 与 GET /api/me
 *      必须返回 2xx 或 4xx，绝不允许 500。
 *      —— 已知探针实证 parseCookies 的 decodeURIComponent 抛 URIError → Express 兜成 500（预期红）。
 *   ② 畸形 JSON 体（{not json / {"a":}）对 8 条代表性 POST 路由 → 400 + JSON + error 字段。
 *   ③ Content-Type 缺失 / 错误（text/plain 携带合法 JSON 文本）→ 400 不得 500；空体 → 400。
 *   ④ 3 MB 超大体 → 413 + JSON（对应 index.js 的统一错误体）。
 *   ⑤ 方法错配（PUT /api/progress、POST /api/health、GET /api/notes/{id}、DELETE /api/notes 无 id）→ 4xx + JSON。
 *   ⑥ GET 查询参数语义：/api/notes?stepId=（空值）不得把全部笔记当「无过滤」返回；
 *      ?stepId=__no_such__ → 空集；/api/discussions?chapterKey= 同口径。
 *   ⑦ 路径穿越（/api/textbook/../../etc/passwd、%2e%2e%2f、..%2f..%2f 变体）→ 4xx + JSON（/api 命名空间内），
 *      响应体不得出现 root: / 盘符绝对路径 / 仓库名。
 *   ⑧ 全部错误响应体统一：application/json、含 error 字段、无堆栈（"at fn ("）、无绝对路径。
 *
 * 实现要点：畸形 Cookie 头必须用**裸 fetch**（_kit 的 req 不接受原始 Cookie 字符串）；
 *   路径穿越用 node:http 直发原始路径（fetch/undici 的 WHATWG URL 会在客户端把 .. 规范化掉，
 *   那样测到的是「客户端行为」而不是服务端行为——两腿都记录）。
 *
 * 只测不改：不修改产品代码与内容根。
 * 运行：node qa-api-error-envelope.mjs（需泳道服务，基址来自 ../_ctx.mjs）
 */
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-api-error-envelope] 端点：${BASE}`);

/* ---------------- 裸请求工具（要发畸形头 / 畸形体 / 原始路径，不能走 _kit 的规整封装） ---------------- */

/** 裸 fetch：headers 原样发送（可带畸形 Cookie / 畸形 Content-Type） */
async function raw(method, p, { headers = {}, body } = {}) {
  const t0 = Date.now();
  let r;
  try {
    r = await fetch(`${BASE}${p}`, { method, headers, body, redirect: 'manual' });
  } catch (e) {
    return { status: 0, ct: '', txt: String(e && e.message), body: null, isJson: false, ms: Date.now() - t0, networkError: true };
  }
  const ms = Date.now() - t0;
  const ct = r.headers.get('content-type') || '';
  const txt = await r.text();
  let parsed = null, isJson = false;
  try { parsed = JSON.parse(txt); isJson = true; } catch { /* 非 JSON */ }
  return { status: r.status, ct, txt, body: parsed, isJson, ms };
}

/** node:http 直发：路径不做任何规范化（fetch 的 WHATWG URL 会把 /a/../b 折叠） */
function rawPath(p, { method = 'GET', headers = {} } = {}) {
  return new Promise(resolve => {
    const u = new URL(BASE);
    const req = http.request({ host: u.hostname, port: u.port, path: p, method, headers }, res => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', d => { if (buf.length < 200000) buf += d; });
      res.on('end', () => {
        let parsed = null, isJson = false;
        try { parsed = JSON.parse(buf); isJson = true; } catch { /* 非 JSON */ }
        resolve({ status: res.statusCode, ct: res.headers['content-type'] || '', txt: buf, body: parsed, isJson });
      });
    });
    req.on('error', e => resolve({ status: 0, ct: '', txt: String(e && e.message), body: null, isJson: false, networkError: true }));
    req.end();
  });
}

const rows = [];   /* 全部观测记录（证据） */
const rec = r => { rows.push(r); return r; };

const LEARNER = crypto.randomUUID();
const H = { 'Content-Type': 'application/json', Cookie: `learner=${LEARNER}` };
/* 敏感内容判据：root: 行 / 盘符绝对路径 / 仓库名 / 用户名。
   盘符正则必须带 lookbehind 排除「字母:」是 URL 协议一部分的情形（http://、svg xmlns 等），
   否则 `http://www.w3.org/2000/svg` 里的 `p:/` 会误报（round-05 首轮实测踩坑）。 */
/* 用户名取本机真实值（os.homedir() 的末段），不写进仓库；正则元字符做转义。 */
const USER = path.basename(os.homedir());
const USER_RE = USER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SENSITIVE = new RegExp(`root:|(?<![A-Za-z0-9])[A-Za-z]:[\\\\/][^\\s"'\`]{2,}|Physical Mathematics with Lean|${USER_RE}`, 'i');
const hasStack = t => /at \S+ \(/.test(t) || /node_modules/.test(t);

/* ================== ① 畸形 Cookie 头不得 5xx ================== */
console.log('\n---- ① 畸形 Cookie 头 ----');
const BAD_COOKIES = [
  ['learner=%', '孤立百分号（decodeURIComponent 抛 URIError）'],
  ['learner=%E0%A4%A', '截断的 UTF-8 百分号序列'],
  ['learner=%zz', '非法十六进制位']
];
const cookieRows = [];
for (const [ck, why] of BAD_COOKIES) {
  for (const ep of ['/api/health', '/api/me']) {
    const r = rec(await raw('GET', ep, { headers: { Cookie: ck } }));
    cookieRows.push({ cookie: ck, why, ep, status: r.status, ct: r.ct, body: (r.txt || '').slice(0, 120) });
    console.log(`  Cookie:${ck.padEnd(16)} ${ep.padEnd(14)} -> ${r.status} ${r.ct.split(';')[0]}`);
  }
}
A.ok('畸形 Cookie 头（%/截断序列/%zz）对 /api/health 与 /api/me 不得 500（必须 2xx 或 4xx）',
  cookieRows.every(r => r.status >= 200 && r.status < 500),
  `500 共 ${cookieRows.filter(r => r.status === 500).length}/6：${cookieRows.filter(r => r.status === 500).map(r => `Cookie:${r.cookie} ${r.ep}`).join('；')}（parseCookies 的 decodeURIComponent 抛 URIError → 全 API 对该客户端 500）`);

/* 对照：合法百分号编码（解码成功但非 UUID）必须 2xx —— 证明只炸在「解码抛错」这一步 */
const okEnc = rec(await raw('GET', '/api/health', { headers: { Cookie: 'learner=%E4%B8%AD' } }));
A.ok('对照：合法百分号编码的 Cookie（%E4%B8%AD）仍 2xx（畸形头的破坏仅限解码抛错路径）',
  okEnc.status >= 200 && okEnc.status < 300, `实际 ${okEnc.status}`);

/* ================== ② 畸形 JSON 体 ================== */
console.log('\n---- ② 畸形 JSON 体（8 条 POST 路由 x 2 种畸形） ----');
const POST_ROUTES = ['/api/progress', '/api/notes', '/api/answers', '/api/l2check', '/api/judge', '/api/review', '/api/view/progress', '/api/view/notes'];
const BAD_BODIES = [
  ['{not json', '花括号未闭合 / 非法起始符'],
  ['{"a":}', '值位置语法错误']
];
const jsonRows = [];
for (const p of POST_ROUTES) {
  for (const [bad, why] of BAD_BODIES) {
    const r = rec(await raw('POST', p, { headers: { ...H }, body: bad }));
    jsonRows.push({ path: p, body: bad, why, status: r.status, isJson: r.isJson, hasError: !!(r.body && typeof r.body === 'object' && 'error' in r.body), ct: r.ct });
    console.log(`  ${p.padEnd(20)} ${bad.padEnd(10)} -> ${r.status} ${r.isJson ? 'json' : r.ct.split(';')[0]}`);
  }
}
A.ok('畸形 JSON 体对 8 条 POST 路由统一返回 4xx（不得 500）',
  jsonRows.every(r => r.status >= 400 && r.status < 500),
  jsonRows.filter(r => r.status >= 500).map(r => `${r.path}=${r.status}`).join(', ') || '全部 4xx');
A.ok('畸形 JSON 体的错误响应必须是 JSON（不得回退 HTML）',
  jsonRows.every(r => r.isJson),
  jsonRows.filter(r => !r.isJson).map(r => `${r.path} -> ${r.ct}`).join(', ') || '全部 JSON');
A.ok('畸形 JSON 体的错误响应必须含 error 字段',
  jsonRows.every(r => r.hasError),
  jsonRows.filter(r => !r.hasError).map(r => r.path).join(', ') || '全部含 error');

/* ================== ③ Content-Type 缺失 / 错误 / 空体 ================== */
console.log('\n---- ③ Content-Type 信封 ----');
/* 取一个真实 stepId（/api/progress 的语义校验要在真实步骤上，否则被 unknown-stepId 短路） */
const outline = await raw('GET', '/api/outline', { headers: { Cookie: `learner=${LEARNER}` } });
const stepId = outline.body?.chapters?.[0]?.entries?.[0]?.steps?.[0]?.id || 'no-outline';
console.log(`  [前置] stepId=${stepId}`);

const ctPlain = rec(await raw('POST', '/api/progress', { headers: { Cookie: `learner=${LEARNER}`, 'Content-Type': 'text/plain' }, body: JSON.stringify({ stepId, done: true }) }));
A.ok('Content-Type=text/plain 携带合法 JSON 文本 → 4xx JSON（不得 500；体不解析必须显式拒绝）',
  ctPlain.status >= 400 && ctPlain.status < 500 && ctPlain.isJson,
  `实际 ${ctPlain.status} ${ctPlain.ct.split(';')[0]}`);

const ctNone = rec(await raw('POST', '/api/progress', { headers: { Cookie: `learner=${LEARNER}` }, body: JSON.stringify({ stepId, done: true }) }));
A.ok('缺 Content-Type 头携带合法 JSON 文本 → 4xx JSON（不得 500）',
  ctNone.status >= 400 && ctNone.status < 500 && ctNone.isJson,
  `实际 ${ctNone.status} ${ctNone.ct.split(';')[0]}`);

const emptyBody = rec(await raw('POST', '/api/progress', { headers: { ...H }, body: '' }));
A.ok('application/json + 空体 → 4xx JSON（不得 500；空体不得被当作合法请求）',
  emptyBody.status >= 400 && emptyBody.status < 500 && emptyBody.isJson,
  `实际 ${emptyBody.status} ${emptyBody.ct.split(';')[0]}`);

/* ================== ④ 超大体 → 413 ================== */
console.log('\n---- ④ 超大请求体（3 MB） ----');
const BIG = 'x'.repeat(3 * 1024 * 1024);
const big = rec(await raw('POST', '/api/notes', { headers: { ...H }, body: JSON.stringify({ stepId, text: BIG }) }));
A.ok('3 MB 请求体 → 413 + JSON（统一错误体，不得 500 / 不得 HTML）',
  big.status === 413 && big.isJson,
  `实际 ${big.status} ${big.ct.split(';')[0]}`);
A.ok('413 错误体含 error 字段',
  !!(big.body && 'error' in big.body), JSON.stringify(big.body).slice(0, 80));

/* ================== ⑤ 方法错配 ================== */
console.log('\n---- ⑤ 方法错配 ----');
const METHODS = [
  ['PUT', '/api/progress', '{}'],
  ['POST', '/api/health', '{}'],
  ['GET', `/api/notes/${crypto.randomUUID()}`, undefined],
  ['DELETE', '/api/notes', undefined]
];
const methodRows = [];
for (const [m, p, b] of METHODS) {
  const r = rec(await raw(m, p, { headers: { ...H }, body: b }));
  methodRows.push({ method: m, path: p, status: r.status, isJson: r.isJson, txt: (r.txt || '').slice(0, 80) });
  console.log(`  ${m.padEnd(7)} ${p.padEnd(44)} -> ${r.status} ${r.isJson ? 'json' : r.ct.split(';')[0]}`);
}
A.ok('方法错配（PUT progress / POST health / GET notes/:id / DELETE notes 无 id）→ 4xx',
  methodRows.every(r => r.status >= 400 && r.status < 500),
  methodRows.map(r => `${r.method} ${r.path}=${r.status}`).join(', '));
A.ok('方法错配的响应体是 JSON（不得 HTML 回落）',
  methodRows.every(r => r.isJson),
  methodRows.filter(r => !r.isJson).map(r => `${r.method} ${r.path} -> ${r.txt.slice(0, 40)}`).join(' | ') || '全部 JSON');

/* ================== ⑥ GET 查询参数语义 ================== */
console.log('\n---- ⑥ 查询参数语义 ----');
const QL = crypto.randomUUID();
const QH = { 'Content-Type': 'application/json', Cookie: `learner=${QL}` };
const realStep = stepId !== 'no-outline' ? stepId : null;
const noteA = await raw('POST', '/api/notes', { headers: QH, body: JSON.stringify({ stepId: realStep, text: '信封用例-挂步骤' }) });
const noteB = await raw('POST', '/api/notes', { headers: QH, body: JSON.stringify({ text: '信封用例-全局' }) });
console.log(`  [前置] 建笔记 2 条（挂步骤 ${noteA.status} / 全局 ${noteB.status}）`);

const qEmpty = rec(await raw('GET', '/api/notes?stepId=', { headers: QH }));
const emptyList = Array.isArray(qEmpty.body) ? qEmpty.body : [];
A.ok('/api/notes?stepId=（空值）不得把全部笔记当「无过滤」返回（应为空集或明确口径）',
  emptyList.length === 0 || qEmpty.status >= 400,
  `实际返回 ${emptyList.length} 条（含全部笔记：${emptyList.length >= 2}）—— 空串被当作「无过滤」，全量下发`);

const qNone = rec(await raw('GET', '/api/notes', { headers: QH }));
const noneList = Array.isArray(qNone.body) ? qNone.body : [];
A.ok('对照：/api/notes（无参数）返回全部笔记（两条腿对拍的前提）',
  noneList.length >= 2, `实际 ${noneList.length} 条`);

const qMiss = rec(await raw('GET', '/api/notes?stepId=__no_such_step__', { headers: QH }));
const missList = Array.isArray(qMiss.body) ? qMiss.body : [];
A.ok('/api/notes?stepId=__no_such_step__ → 空集（未知步骤过滤不得回退全量）',
  missList.length === 0, `实际 ${missList.length} 条`);

/* 讨论区过滤语义：讨论区当前可能为空（空集断言无判别力）⇒ 先种 1 帖再测。
   讨论区是全局共享的：破坏前备份、测后恢复（与 qa-api-store-data-loss 同一现场纪律）。 */
const DISC_FILE = path.join(LANE_ROOT, 'data', 'discussions.json');
const discExisted = fs.existsSync(DISC_FILE);
const DISC_BACKUP = discExisted ? fs.readFileSync(DISC_FILE, 'utf8') : null;
const seedDisc = await raw('POST', '/api/discussions', { headers: QH, body: JSON.stringify({ chapterKey: null, text: `信封用例-讨论帖-${Date.now()}` }) });
console.log(`  [前置] 种讨论帖 1 条（${seedDisc.status}）`);
const qDisc = rec(await raw('GET', '/api/discussions?chapterKey=', { headers: QH }));
const discList = Array.isArray(qDisc.body) ? qDisc.body : [];
A.ok('/api/discussions?chapterKey=（空值）不得把全局讨论区当「无过滤」返回（已先种 1 帖使断言有判别力）',
  discList.length === 0 || qDisc.status >= 400,
  `实际返回 ${discList.length} 条（空串被当作「无过滤」，全量下发）`);
/* 恢复讨论区现场（原样字节；原先不存在则删掉本脚本种出来的文件） */
if (discExisted) fs.writeFileSync(DISC_FILE, DISC_BACKUP, 'utf8');
else fs.rmSync(DISC_FILE, { force: true });

/* 清理本次的学习者笔记（尽力而为，失败不影响断言） */
const finalNotes = await raw('GET', '/api/notes', { headers: QH });
for (const n of finalNotes.body || []) await raw('DELETE', `/api/notes/${n.id}`, { headers: { Cookie: `learner=${QL}` } });

/* ================== ⑦ 路径穿越 ================== */
console.log('\n---- ⑦ 路径穿越 ----');
/* 两腿：
 *   fetch 腿 —— WHATWG URL 在客户端把 /api/textbook/../../etc/passwd 折叠成 /etc/passwd（记录该事实）；
 *   http 腿 —— 原始路径直达服务端，测的才是服务端的处理。 */
const fetchLeg = await fetch(`${BASE}/api/textbook/../../etc/passwd`).then(async r => ({ status: r.status, ct: r.headers.get('content-type') || '', txt: (await r.text()).slice(0, 400) })).catch(e => ({ status: 0, ct: '', txt: String(e) }));
rows.push({ phase: 'traversal', leg: 'fetch(WHATWG 规范化)', rawPath: '/api/textbook/../../etc/passwd', ...fetchLeg });
console.log(`  fetch 腿 /api/textbook/../../etc/passwd -> 实际请求 ${new URL(`${BASE}/api/textbook/../../etc/passwd`).pathname} -> ${fetchLeg.status} ${fetchLeg.ct.split(';')[0]}`);
A.ok('路径穿越·fetch 腿：客户端规范化后 /etc/passwd 不泄露敏感内容（无 root:/盘符/仓库名/用户名）',
  !SENSITIVE.test(fetchLeg.txt || ''), (fetchLeg.txt || '').slice(0, 80).replace(/\s+/g, ' '));

const TRAV = [
  '/api/textbook/../../etc/passwd',
  '/api/textbook/%2e%2e%2f',
  '/api/textbook/..%2f..%2fetc%2fpasswd',
  '/api/textbook/%2e%2e%5c%2e%2e%5cetc%2fpasswd'
];
const travRows = [];
for (const p of TRAV) {
  const r = rec({ phase: 'traversal', leg: 'http(原始路径)', rawPath: p, ...(await rawPath(p)) });
  travRows.push(r);
  console.log(`  http 腿 ${p.padEnd(46)} -> ${r.status} ${r.isJson ? 'json' : r.ct.split(';')[0]} ${String(r.txt || '').slice(0, 40).replace(/\s+/g, ' ')}`);
}
A.ok('路径穿越·http 腿：全部 4xx（服务端不得把 .. 当合法教材键）',
  travRows.every(r => r.status >= 400 && r.status < 500),
  travRows.map(r => `${r.rawPath}=${r.status}`).join(', '));
A.ok('路径穿越·http 腿：/api 命名空间内必须 JSON 错误体（404 兜底）',
  travRows.every(r => r.isJson || !r.rawPath.startsWith('/api')),
  travRows.filter(r => !r.isJson).map(r => `${r.rawPath} -> ${r.ct}`).join(', ') || '全部 JSON');
A.ok('路径穿越响应体不含 root: / 盘符绝对路径 / 仓库名 / 用户名',
  [...travRows, { rawPath: 'fetch-leg', txt: fetchLeg.txt }].every(r => !SENSITIVE.test(r.txt || '')),
  (() => { const hit = travRows.filter(r => SENSITIVE.test(r.txt || '')).map(r => r.rawPath); return hit.length ? '存在泄露：' + hit.join(', ') : '零泄露'; })());

/* ================== ⑧ 错误体统一性（全量扫描） ================== */
console.log('\n---- ⑧ 错误体统一性（全量错误响应） ----');
const errResponses = rows.filter(r => r.status >= 400);
const nonJson = errResponses.filter(r => !r.isJson);
A.ok(`全部 ${errResponses.length} 个错误响应为 application/json`,
  nonJson.length === 0, nonJson.map(r => `${r.ep || r.path || r.rawPath || '?'} -> ${r.ct}`).join(' | ') || '全部 JSON');
const noErrField = errResponses.filter(r => r.isJson && !(r.body && typeof r.body === 'object' && 'error' in r.body));
A.ok('全部 JSON 错误体含 error 字段',
  noErrField.length === 0, noErrField.map(r => `${r.ep || r.path || r.rawPath || '?'} ${JSON.stringify(r.body).slice(0, 60)}`).join(' | ') || '全部含 error');
const withStack = errResponses.filter(r => hasStack(r.txt || ''));
A.ok('错误响应不含堆栈（at fn (）与 node_modules 路径',
  withStack.length === 0, withStack.map(r => `${r.ep || r.path || r.rawPath || '?'} ${String(r.txt).slice(0, 60)}`).join(' | ') || '零泄露');
const withAbs = errResponses.filter(r => SENSITIVE.test(r.txt || ''));
A.ok('错误响应不含绝对路径 / 仓库名 / 用户名',
  withAbs.length === 0, withAbs.map(r => `${r.ep || r.path || r.rawPath || '?'} ${String(r.txt).slice(0, 60)}`).join(' | ') || '零泄露');

/* ---------------- 服务端日志佐证（500 的实栈，供缺陷登记用） ---------------- */
let logTail = '';
try {
  const log = path.join(LANE_ROOT, 'logs', 'server.err.log');
  if (fs.existsSync(log)) {
    const lines = fs.readFileSync(log, 'utf8').split(/\r?\n/);
    const hits = lines.filter(l => l.includes('URIError') || (l.includes('[api] 内部错误') && l.includes('decodeURIComponent')));
    logTail = hits.slice(-12).join('\n');
  }
} catch { /* 日志不可读只影响佐证，不影响断言 */ }

dumpEvidence('qa-api-error-envelope.json', {
  generatedAt: new Date().toISOString(), base: BASE,
  malformedCookie: cookieRows,
  malformedJson: jsonRows,
  contentType: { plain: ctPlain.status, none: ctNone.status, empty: emptyBody.status },
  oversized: { status: big.status, body: big.body },
  methodMismatch: methodRows,
  querySemantics: {
    notesEmptyStepId: { status: qEmpty.status, count: emptyList.length },
    notesNoParam: { status: qNone.status, count: noneList.length },
    notesUnknownStep: { status: qMiss.status, count: missList.length },
    discussionsEmptyChapter: { status: qDisc.status, count: discList.length }
  },
  traversal: { fetchLeg, httpLeg: travRows.map(r => ({ path: r.rawPath, status: r.status, isJson: r.isJson, head: String(r.txt || '').slice(0, 100) })) },
  serverLogEvidence: logTail,
  rows: rows.map(r => ({ ep: r.ep, path: r.path, rawPath: r.rawPath, body: r.body, status: r.status, isJson: r.isJson }))
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-error-envelope.json')).replace(/\\/g, '/')}`);

A.finish();
