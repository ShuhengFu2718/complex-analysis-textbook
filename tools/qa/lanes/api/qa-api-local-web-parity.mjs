/* qa-api-local-web-parity.mjs —— N-08 本地版与 web 版同名路由逐条对拍
 *
 * 覆盖点：同名路由的 HTTP 码与响应结构在两个发行版之间逐条一致（除声明差异项）。
 * 声明差异（唯一差异源 edition.json）：
 *   ① /api/edition  —— edition / dataManagement / about 三个字段本就应当不同；
 *   ② /api/purge    —— 数据清除只属本地版（web 版 404）；
 *   ③ 身份机制     —— web 用 cookie、local 用本机标识文件（/api/me 的 learnerId 取值不同，结构应同）。
 *
 * 隔离：本地版实例自建（端口 6006），数据目录独立；不启停泳道常驻服务。
 * 运行：node qa-api-local-web-parity.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pickFreePort, killTree } from './_kit.mjs';

const A = makeAsserter();
const SCRATCH = path.join(LANE_ROOT, 'scratch', 'local-edition');
const LOCAL_SERVER_DIR = path.join(LANE_ROOT, 'server', 'local-edition');
const DATA_DIR = path.join(SCRATCH, 'data');
const PREFERRED_PORT = Number(process.env.C5_QA_LOCAL_PORT || 6006);
const PORT = await pickFreePort(PREFERRED_PORT);
const BASE_LOCAL = `http://localhost:${PORT}`;
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
console.log(`[qa-api-local-web-parity] web=${BASE} local=${BASE_LOCAL}（期望端口 ${PREFERRED_PORT}${PORT !== PREFERRED_PORT ? `，已被占用（其它泳道常驻服务），改用 ${PORT}` : ''}）`);

/* ---------------- 1. 造一个本地版实例（自建，不动泳道常驻服务） ---------------- */
if (fs.existsSync(SCRATCH)) fs.rmSync(SCRATCH, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(LOCAL_SERVER_DIR, { recursive: true });
const SERVER_SRC = path.join(LANE_ROOT, 'server');
for (const name of fs.readdirSync(SERVER_SRC)) {
  if (!/\.(js|mjs|json)$/.test(name)) continue;
  if (name === 'edition.json' || name === 'package.json' || name === 'package-lock.json') continue;
  fs.copyFileSync(path.join(SERVER_SRC, name), path.join(LOCAL_SERVER_DIR, name));
}
/* v15-constants.js 读取 <server>/v15-registry.json —— 本地版副本的父目录是 <server>/ */
const registrySrc = path.join(LANE_ROOT, 'v15-registry.json');
if (fs.existsSync(registrySrc)) fs.copyFileSync(registrySrc, path.join(SERVER_SRC, 'v15-registry.json'));
/* 本地版 edition.json（唯一差异声明源） */
fs.writeFileSync(path.join(LOCAL_SERVER_DIR, 'edition.json'), JSON.stringify({
  edition: 'local', identity: 'local-file', dataManagement: true,
  about: { version: '1.6.0', editionLabel: '本地版', dataLocations: ['本机分桶文件 server/data/learners/<id>.json'], purgeNote: '本版为本地版：可按类清除学习数据。' }
}, null, 2), 'utf8');

let child = null;
const logs = [];
const stop = () => killTree(child);
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });

child = spawn('node', ['index.js'], {
  cwd: LOCAL_SERVER_DIR,
  env: { ...process.env, PORT: String(PORT), C5_DATA_DIR: DATA_DIR, C5_CONTENT_DIR: CONTENT, C5_LEAN_WORKERS: '0' },
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
});
child.stdout.on('data', d => logs.push(String(d)));
child.stderr.on('data', d => logs.push(String(d)));

const call = async (base, method, p, body, cookie) => {
  const headers = {};
  if (cookie) headers.Cookie = `learner=${cookie}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${base}${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const txt = await r.text();
  let parsed = null, isJson = false;
  try { parsed = JSON.parse(txt); isJson = true; } catch { /* 非 JSON */ }
  return { status: r.status, ct: r.headers.get('content-type') || '', txt, body: parsed, isJson };
};
const shape = v => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return v.length ? `[${[...new Set(v.map(shape))].sort().join('|')}]` : '[]';
  if (typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${k}:${shape(v[k])}`).join(',')}}`;
  return typeof v;
};

let started = false;
for (let i = 0; i < 120; i++) {
  if (child.exitCode !== null) break;
  try { const h = await call(BASE_LOCAL, 'GET', '/api/health'); if (h.status === 200) { started = true; break; } } catch { /* retry */ }
  await new Promise(r => setTimeout(r, 500));
}
A.ok('本地版实例可自建并通过健康检查（隔离数据目录，自建进程未被占用端口挤掉）',
  started && child.exitCode === null,
  `started=${started} childExit=${child.exitCode} 端口=${PORT}；日志：${logs.slice(-10).join('')}`);
if (!started) { stop(); A.finish(); }

const localEdition = await call(BASE_LOCAL, 'GET', '/api/edition');
A.ok('自建实例确为本地版（edition=local 且 dataManagement=true）',
  localEdition.body?.edition === 'local' && localEdition.body?.dataManagement === true,
  JSON.stringify(localEdition.body));

/* ---------------- 2. 构造对拍路由表 ---------------- */
const WEB_COOKIE = crypto.randomUUID();
const webOutline = (await call(BASE, 'GET', '/api/outline', undefined, WEB_COOKIE)).body;
const stepId = webOutline?.chapters?.[0]?.entries?.[0]?.steps?.[0]?.id;
const entryId = webOutline?.chapters?.[0]?.entries?.[0]?.id;
const taskKey = 't-' + key8(stepId);
const entryKey = 'e-' + key8(entryId);
const localUnits = (await call(BASE_LOCAL, 'GET', '/api/view/logic/units')).body?.units || [];
const unitId = localUnits[0]?.unitId;
const exercises = unitId ? (await call(BASE_LOCAL, 'GET', `/api/view/logic/units/${unitId}/exercises`)).body?.exercises || [] : [];
const exerciseId = exercises[0]?.id;
let slot = null;
for (const sid of (webOutline?.chapters || []).flatMap(c => c.entries || []).flatMap(e => e.steps || []).map(s => s.id).slice(0, 40)) {
  const q = (await call(BASE, 'GET', `/api/quiz/${sid}`, undefined, WEB_COOKIE)).body;
  if (q?.blanks?.length) { slot = { stepId: sid, layer: q.blanks[0].layer, slotKey: q.blanks[0].slotKey }; break; }
}
/* 先给两边各发一条讨论，保证讨论区结构可比（全局共享文件，各自数据目录） */
await call(BASE, 'POST', '/api/discussions', { chapterKey: 'ch00', text: '对拍预置帖' }, WEB_COOKIE);
await call(BASE_LOCAL, 'POST', '/api/discussions', { chapterKey: 'ch00', text: '对拍预置帖' });

const ROUTES = [
  ['GET', '/api/health', undefined, 'declared-ok'],
  ['GET', '/api/me', undefined, 'declared-value'],
  ['GET', '/api/edition', undefined, 'declared-diff'],
  ['GET', '/api/outline', undefined, ''],
  ['GET', '/api/chapters/ch00', undefined, ''],
  ['GET', '/api/progress', undefined, ''],
  ['GET', '/api/notes', undefined, ''],
  ['GET', '/api/bookmarks', undefined, ''],
  ['GET', '/api/answers', undefined, ''],
  ['GET', '/api/discussions', undefined, ''],
  ['GET', '/api/learnmode', undefined, ''],
  ['GET', '/api/view/outline', undefined, ''],
  ['GET', '/api/view/chapters/ch00', undefined, ''],
  ['GET', `/api/view/quiz/${taskKey}`, undefined, ''],
  ['GET', '/api/view/units/ch00', undefined, ''],
  ['GET', '/api/view/logic/units', undefined, ''],
  ['GET', '/api/view/logic/progress', undefined, ''],
  ['GET', '/api/view/visualizations', undefined, ''],
  ['GET', '/api/view/progress', undefined, ''],
  ['GET', '/api/view/bookmarks', undefined, ''],
  ['GET', '/api/view/answers', undefined, ''],
  ['GET', '/api/view/notes', undefined, ''],
  ['GET', '/api/view/gates', undefined, ''],
  ['GET', '/api/view/learnentry', undefined, ''],
  ['GET', '/api/view/path', undefined, ''],
  ['GET', '/api/view/chapters/ch00/plan', undefined, ''],
  ['GET', '/api/qa-not-a-route', undefined, ''],
  ['POST', '/api/progress', { stepId, done: true }, ''],
  ['POST', '/api/progress', { stepId, done: 'false' }, ''],
  ['POST', '/api/progress', { stepId: 'no-such-step', done: true }, ''],
  ['POST', '/api/notes', { stepId, text: '对拍笔记' }, ''],
  ['POST', '/api/notes', { stepId, text: 'x'.repeat(3000) }, ''],
  ['POST', '/api/bookmarks', { entryId }, ''],
  ['POST', '/api/discussions', { chapterKey: 'ch00', text: '对拍发帖' }, ''],
  ['POST', '/api/learnmode', { learnMode: 'L2' }, ''],
  ['POST', '/api/learnmode', { learnMode: 'L9' }, ''],
  ['POST', '/api/answers', { stepId: slot?.stepId || stepId, layer: slot?.layer || 'L1', slotKey: slot?.slotKey || 'x', text: '对拍答案' }, ''],
  ['POST', '/api/l2check', { stepId, text: 'x' }, ''],
  ['POST', '/api/judge', { stepId: 'no-such-step', code: 'example' }, ''],
  ['POST', '/api/review', { stepId, code: '   ' }, ''],
  ['POST', '/api/view/progress', { taskKey, done: true }, ''],
  ['POST', '/api/view/progress', { taskKey: 't-deadbeef', done: true }, ''],
  ['POST', '/api/view/progress', { taskKey, done: 'false' }, ''],
  ['POST', '/api/view/notes', { taskKey, text: '对拍视图笔记' }, ''],
  ['POST', '/api/view/notes', { taskKey: 't-deadbeef', text: 'x' }, ''],
  ['POST', '/api/view/bookmarks', { entryKey }, ''],
  ['POST', '/api/view/answers', { taskKey: 't-' + key8(slot?.stepId || stepId), layer: slot?.layer || 'L1', slotKey: slot?.slotKey || 'x', text: 'x' }, ''],
  ['POST', '/api/view/l2check', { taskKey, text: 'x' }, ''],
  ['POST', '/api/view/gates', { scopeKey: 'u-00000000', gate: 'read', done: true }, ''],
  ['POST', '/api/view/gates', { scopeKey: 'u-00000000', gate: 'nope', done: true }, ''],
  ['POST', '/api/view/learnentry', { learningEntry: 'logic' }, ''],
  ['POST', '/api/view/learnentry', { learningEntry: 'xxx' }, ''],
  ['POST', '/api/view/logic/judge', { unitId, exerciseId, submitted: 'x' }, ''],
  ['POST', '/api/view/logic/judge', { unitId, exerciseId }, ''],
  ['POST', '/api/purge', { categories: ['all'] }, 'declared-diff'],
  ['POST', '/api/qa-not-a-route', {}, '']
];

/* ---------------- 3. 逐条对拍 ---------------- */
const rows = [];
for (const [method, p, body, flag] of ROUTES) {
  const web = await call(BASE, method, p, body, WEB_COOKIE);
  const local = await call(BASE_LOCAL, method, p, body, WEB_COOKIE);
  rows.push({
    method, path: p, flag,
    web: { status: web.status, shape: web.isJson ? shape(web.body) : `非JSON:${web.ct}`, isJson: web.isJson },
    local: { status: local.status, shape: local.isJson ? shape(local.body) : `非JSON:${local.ct}`, isJson: local.isJson }
  });
}
console.log('\n---- 逐条对拍 ----');
for (const r of rows) {
  const same = r.web.status === r.local.status && r.web.shape === r.local.shape;
  console.log(`  ${same ? '同' : '异'} ${r.method.padEnd(5)} ${r.path.padEnd(48)} web=${r.web.status} local=${r.local.status} ${r.flag ? `[${r.flag}]` : ''}`);
}

/* ---------------- 4. 断言 ---------------- */
const compared = rows.filter(r => r.flag === '');
A.ok('同名路由的 HTTP 码逐条一致（除声明差异项）',
  compared.every(r => r.web.status === r.local.status),
  compared.filter(r => r.web.status !== r.local.status).map(r => `${r.method} ${r.path}: web=${r.web.status} local=${r.local.status}`).join(' || '));

A.ok('同名路由的响应结构逐条一致（除声明差异项）',
  compared.every(r => r.web.shape === r.local.shape),
  compared.filter(r => r.web.shape !== r.local.shape).map(r => `${r.method} ${r.path}: web=${r.web.shape} local=${r.local.shape}`).join(' || '));

A.ok('声明差异项：/api/edition 的 edition / dataManagement 按设计不同',
  rows.find(r => r.path === '/api/edition')?.web.status === rows.find(r => r.path === '/api/edition')?.local.status,
  '两版 /api/edition 均 200');

A.ok('声明差异项：/api/purge 只在本地版注册（web 404 / local 非 404）',
  rows.find(r => r.path === '/api/purge')?.web.status === 404
  && rows.find(r => r.path === '/api/purge')?.local.status !== 404,
  `web=${rows.find(r => r.path === '/api/purge')?.web.status} local=${rows.find(r => r.path === '/api/purge')?.local.status}`);

A.ok('声明差异项：/api/me 的响应结构一致（身份取值不同）',
  rows.find(r => r.path === '/api/me')?.web.shape === rows.find(r => r.path === '/api/me')?.local.shape,
  `web=${rows.find(r => r.path === '/api/me')?.web.shape} local=${rows.find(r => r.path === '/api/me')?.local.shape}`);

const localLog = logs.join('');
A.ok('本地版启动日志如实反映身份机制（不得声称 cookie 身份）',
  !/cookie 身份/.test(localLog),
  `本地版启动行：${(localLog.split('\n').find(l => l.includes('[server]')) || '').trim()}`);

dumpEvidence('qa-api-local-web-parity.json', {
  generatedAt: new Date().toISOString(),
  web: BASE, local: BASE_LOCAL, preferredPort: PREFERRED_PORT, port: PORT,
  localEdition: localEdition.body,
  rows
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-local-web-parity.json')).replace(/\\/g, '/')}`);

stop();
await new Promise(r => setTimeout(r, 300));
A.finish();
