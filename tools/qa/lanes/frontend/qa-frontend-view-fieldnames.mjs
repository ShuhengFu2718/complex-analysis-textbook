/* qa-frontend-view-fieldnames.mjs —— F-01：接口级通用断言（全部 /api/view/* 响应的**字段名**级零内部术语）
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「全量 view 端点 × 词表的字段名级扫描」）：
 *   ① 枚举服务端**已注册的全部 /api/view/* 路由**（从 server/index.js 静态抽取，不手写清单），
 *      对每条路由实测一次，收集响应体的**全部字段名**（含嵌套对象与数组元素）；
 *   ② 字段名逐个过**同一份 FORBIDDEN 清单**（词表 purity-lexicon 的字段名型规则）——
 *      这是 round-01 只查「内容」时漏掉的那一面；
 *   ③ 命中分三层记账（每层都有独立判据，避免「一刀切」掩盖真实缺陷）：
 *      A. 契约载体名（P13 不透明键族 taskKey/entryKey/unitKey/scopeKey）——
 *         v1.5 契约明文「以不透明键承载（entryKey / taskKey）」，其**值**是脱敏不透明串，
 *         字段名本身是契约词汇，不是内部标识泄漏。对这一层另设**取值不透明**断言
 *         （值必须是不透明串，不得是 ch01-xxx / step-xxx 形态的内部主键）；
 *      B. 机制已覆盖名（purify.js ALIAS 表登记的线格式名，且该路由所属域确有此映射）——
 *         两面化机制（QA-01-frontend-008 / F-25）在前端侧已改名，此处只记账；
 *      C. 硬红线名 —— 内部元数据/判定口径/步骤主键类字段名，既不在 ALIAS 覆盖内、
 *         也不是产品自有键 → 判红。
 *   ④ 对照扫：同一份 FORBIDDEN 清单也扫**值**（内容级），与字段名级结果一并落证，供跨泳道比对。
 *
 * 口径说明（防止误判）：
 *   · 只把**纯标识符形态**的键（^[A-Za-z_][A-Za-z0-9_]*$）当「字段名」判定；
 *     不透明键（t-xxxx / u-xxxxxxxx / e-xxxxxxxx / `scope::gate` 复合键）属**数据键**，
 *     按设计承载身份，不是 schema 字段名（v1.5「以不透明键承载」）。
 *   · 写操作路由（POST/DELETE）用真实可用的载荷实测，拿**成功态**响应体
 *     （错误态只有 {error}，无字段名信息量）；判卷类路由遇 429（单并发排队）自动重试。
 *
 * 只读断言：不修改任何产品文件；学习数据写入落在泳道隔离数据目录内的**一次性学习者分桶**。
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- FORBIDDEN 清单：内部术语字段名（字段名级） ----------------
 * 来源：web/src/content/purity-lexicon.js 的字段名型规则（P01/P05/P07/P13）。
 * 词表对 P07/P13 标注了 codeExempt（代码/线格式标识符面豁免），
 * 故此处按「线格式字段面」逐名登记，避免隐式继承豁免带来的口径漂移。 */
const FORBIDDEN_FIELD_NAMES = [
  /* P01 步骤主键与步骤标识 */
  'stepId',
  /* P05 判定环境技术参数 */
  'distractors', 'exitCheck',
  /* P07 内部元数据字段名 */
  'entryRefs', 'supportLayers', 'slotKey', 'gradable', 'chapterKey', 'unitId',
  /* P13 不透明内部键名 */
  'entryId', 'taskKey', 'unitKey', 'entryKey', 'scopeKey'
];

/* A 层：契约载体名 —— v1.5 契约明文「以不透明键承载」，字段名是契约词汇而非内部标识泄漏。
 *      但取值仍须脱敏（见 OPAQUE_VALUE_RE 与「取值不透明」断言）。 */
const CONTRACT_CARRIER_NAMES = new Set(['taskKey', 'entryKey', 'unitKey', 'scopeKey', 'entryId']);

/* B 层：purify.js ALIAS 表已登记的线格式名（两面化机制覆盖）—— 由 ALIAS 表运行时读出。 */

/* ---------------- 产品自有键白名单（按完整字段路径，逐条登记理由） ---------------- */
const WHITELIST = [
  {
    path: 'blanks[].slotKey',
    reason: '填空槽位键：产品自有的层内槽位标识（值形如 l1-real / l2-imag），与学习者在填空题中的作答位置一一对应，不携带任何实体主键；POST /api/view/answers 以它回写作答，产品自有契约'
  },
  {
    path: 'holes[].key',
    reason: '挖空位序号：产品自有（值为题库 holes 的槽位序号 "1"/"2"），是题目结构的一部分，不含内部标识'
  },
  {
    path: 'slotKey',
    reason: '填空槽位键（POST /api/view/answers 的成功响应回显）：与 blanks[].slotKey 同一产品自有概念，仅作保存结果回显'
  }
];

/* ---------------- 从 server/index.js 抽取全部 /api/view/* 路由 ---------------- */
const SERVER_INDEX = path.join(REPO, 'Channal_5_Windows', 'server', 'index.js');
const serverSrc = fs.readFileSync(SERVER_INDEX, 'utf8');
const ROUTE_RE = /app\.(get|post|delete|put)\(\s*['"](\/api\/view\/[^'"]*)['"]/g;
const routes = [];
const seenRoute = new Set();
for (const m of serverSrc.matchAll(ROUTE_RE)) {
  const k = `${m[1].toUpperCase()} ${m[2]}`;
  if (seenRoute.has(k)) continue;
  seenRoute.add(k);
  routes.push({ method: m[1].toUpperCase(), path: m[2] });
}
console.log(`[qa-frontend-view-fieldnames] 服务端已注册 /api/view/* 路由：${routes.length} 条`);

/* purify.js 的 ALIAS 表：已登记的线格式字段名（两面化机制覆盖） */
const purifyMod = await import(new URL(`file://${path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'purify.js').replace(/\\/g, '/')}`).href);
const ALIAS = purifyMod.ALIAS;
const REGISTERED_WIRE_NAMES = new Set(Object.values(ALIAS).flatMap(m => Object.values(m)));
console.log(`[qa-frontend-view-fieldnames] ALIAS 已登记线格式名：${[...REGISTERED_WIRE_NAMES].join(', ')}`);

/* 路由 → 该响应喂给前端的 purify 域（决定「机制已覆盖」判定是否成立）。
 * 未列出的域 = 前端未接线投影（round-01 §7.2 残留：chapter / task / plan 域），
 * 该域的线格式名不受两面化机制保护，按硬红线判。 */
const ROUTE_DOMAINS = {
  'GET /api/view/units/:chapterKey': ['unitList', 'unit'],
  'GET /api/view/units/:chapterKey/:unitKey': ['unitDetail', 'section', 'visualization'],
  'GET /api/view/logic/units': ['logicUnit'],
  'GET /api/view/logic/units/:unitId/exercises': ['exercise'],
  'POST /api/view/logic/judge': ['judgeResult'],
  'GET /api/view/path': ['segment']
};

/* 取值不透明：不透明键必须形如 <单字母前缀>-<8 位十六进制>（实测前缀 t/u/e/s）；
 * 不得是 ch01-xxx / logic-u01 / step-xxx 这类可读内部主键形态。 */
const OPAQUE_VALUE_RE = /^[a-z]-[0-9a-f]{8}$/;
const INTERNAL_ID_LIKE = /(^|[^A-Za-z0-9])(ch\d{2}[-_]|step[-_]|logic-u\d|proof-ir|quiz-bank)/i;

/* ---------------- HTTP 客户端（自带 cookie 罐 = 独立学习者身份） ---------------- */
let cookie = null;
async function req(method, p, body) {
  const headers = { cookie: cookie || '' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(BASE + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: r.status, json, text };
}
const get = p => req('GET', p);
const post = (p, b) => req('POST', p, b);
const del = p => req('DELETE', p);
/** 判卷类路由单并发，遇 429 自动重试 */
async function postRetry(p, b, tries = 4) {
  let r = await post(p, b);
  for (let i = 1; i < tries && r.status === 429; i++) {
    await sleep(3000 * i);
    r = await post(p, b);
  }
  return r;
}

/* ---------------- 探针：先取真实存在的各类键 ---------------- */
const outline = (await get('/api/view/outline')).json || {};
const chapters = (outline.segments || []).flatMap(s => s.chapters || []);
const chapterKey = chapters.find(c => c.chapterKey && c.chapterKey !== 'logic')?.chapterKey || 'ch01';

const unitList = (await get(`/api/view/units/${encodeURIComponent(chapterKey)}`)).json || {};
const unitKey = unitList.units?.[0]?.unitKey || null;

const plan = (await get(`/api/view/chapters/${encodeURIComponent(chapterKey)}/plan`)).json || {};
const proofTasks = plan.proofTasks || [];
const taskKey = proofTasks[0]?.taskKey || null;
const quizTask = proofTasks.find(t => t.hasQuiz) || null;
const quizTaskKey = quizTask?.taskKey || null;

const logicUnits = (await get('/api/view/logic/units')).json || {};
const logicUnitId = logicUnits.units?.[0]?.unitId || null;

const chapter = (await get(`/api/view/chapters/${encodeURIComponent(chapterKey)}`)).json || {};
const entryKey = chapter.entries?.[0]?.entryKey || null;

let quizBlanks = [];
let quizHoles = [];
if (quizTaskKey) {
  const q = (await get(`/api/view/quiz/${encodeURIComponent(quizTaskKey)}`)).json || {};
  quizBlanks = q.blanks || [];
  quizHoles = q.holes || [];
}
let logicExercises = [];
if (logicUnitId) {
  const ex = (await get(`/api/view/logic/units/${encodeURIComponent(logicUnitId)}/exercises`)).json || {};
  logicExercises = ex.exercises || [];
}
const noteCreate = await post('/api/view/notes', { taskKey, text: 'qa-frontend-view-fieldnames 探针笔记' });
const noteId = noteCreate.json?.id || null;

const paramOf = name => ({ chapterKey, unitKey, taskKey, unitId: logicUnitId, id: noteId, scopeKey: unitKey })[name];
/** 路由级参数覆盖（quiz 路由用有题任务键） */
const paramOverride = (route, name) => {
  if (name === 'taskKey' && route.includes('/quiz/')) return quizTaskKey;
  return paramOf(name);
};
console.log(`[qa-frontend-view-fieldnames] 探针键：chapterKey=${chapterKey} unitKey=${unitKey} taskKey=${taskKey} quizTaskKey=${quizTaskKey} entryKey=${entryKey} unitId=${logicUnitId}`);

/* ---------------- 路由 → 请求载荷 ---------------- */
const buildBody = (route) => {
  switch (route) {
    case 'POST /api/view/progress': return { taskKey, done: true };
    case 'POST /api/view/judge': return { taskKey, code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' };
    case 'POST /api/view/review': return { taskKey, code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' };
    case 'POST /api/view/answers': return quizBlanks.length
      ? { taskKey: quizTaskKey, layer: quizBlanks[0].layer, slotKey: quizBlanks[0].slotKey, text: 'qa 探针作答' }
      : null;
    case 'POST /api/view/l2check': return { taskKey: quizTaskKey, text: '这是一段用于口径校验的中文作答' };
    case 'POST /api/view/learnentry': return { learningEntry: 'direct' };
    case 'POST /api/view/logic/judge': return logicExercises.length
      ? { unitId: logicUnitId, exerciseId: logicExercises[0].id, submitted: logicExercises[0].options ? [logicExercises[0].options[0]] : [] }
      : null;
    case 'POST /api/view/bookmarks': return { entryKey };
    case 'POST /api/view/notes': return { taskKey, text: 'qa-frontend-view-fieldnames 第二条探针笔记' };
    case 'POST /api/view/gates': return { scopeKey: unitKey, gate: 'read', done: true };
    case 'POST /api/view/quiz/:taskKey/reveal': return {};
    default: return {};
  }
};

/* ---------------- 实测每条路由 ---------------- */
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** 把响应 JSON 展平成「路径 → 值」；数组下标折叠为 [] */
function flattenPaths(node, prefix = '', out = []) {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) {
    node.forEach(v => flattenPaths(v, `${prefix}[]`, out));
    return out;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      const p = prefix ? `${prefix}.${k}` : k;
      out.push({ path: p, name: k, value: v, isField: IDENT_RE.test(k) });
      flattenPaths(v, p, out);
    }
    return out;
  }
  out.push({ path: prefix, name: prefix.split('.').pop(), value: node, leaf: true });
  return out;
}
const template = p => p.replace(/\[\]/g, '[]');
const whitelistedPaths = new Set(WHITELIST.map(w => w.path));

const results = [];
const observedTemplates = new Set();     /* 实测出现过的字段路径模板（供白名单失效检查） */
for (const r of routes) {
  const key = `${r.method} ${r.path}`;
  const resolved = r.path.replace(/:([A-Za-z]+)/g, (m, name) => encodeURIComponent(paramOverride(key, name) ?? m));
  let res, skip = null;
  const body = buildBody(key);
  if (body === null) skip = '缺少该路由所需的真实键/载荷';
  try {
    if (skip) res = { status: 0, json: null, text: '' };
    else if (r.method === 'GET') res = await get(resolved);
    else if (r.method === 'POST') res = (key.includes('/judge') || key.includes('/review')) ? await postRetry(resolved, body) : await post(resolved, body);
    else res = await del(resolved);
  } catch (e) {
    res = { status: 0, json: null, text: String(e.message) };
  }
  const paths = res.json !== null ? flattenPaths(res.json) : [];
  for (const p of paths) if (!p.leaf) observedTemplates.add(template(p.path));

  const domains = ROUTE_DOMAINS[key] || [];
  const coveredByAlias = name => domains.some(d => Object.values(ALIAS[d] || {}).includes(name));

  const hits = { carrier: [], covered: [], hardRed: [] };
  for (const p of paths) {
    if (p.leaf || !p.isField) continue;
    const tpl = template(p.path);
    if (whitelistedPaths.has(tpl)) continue;
    if (!FORBIDDEN_FIELD_NAMES.includes(p.name)) continue;
    const rec = { path: p.path, template: tpl, name: p.name, valuePreview: JSON.stringify(p.value).slice(0, 80) };
    if (CONTRACT_CARRIER_NAMES.has(p.name)) hits.carrier.push(rec);
    else if (coveredByAlias(p.name)) hits.covered.push(rec);
    else hits.hardRed.push(rec);
  }
  /* 内容级对照（同一份 FORBIDDEN 清单扫值） */
  const contentHits = [];
  for (const p of paths) {
    if (!p.leaf) continue;
    const s = typeof p.value === 'string' ? p.value : '';
    if (!s) continue;
    for (const name of FORBIDDEN_FIELD_NAMES) {
      if (new RegExp(`\\b${name}\\b`).test(s)) contentHits.push({ path: p.path, name, preview: s.slice(0, 100) });
    }
  }
  results.push({
    route: key, resolvedUrl: resolved, status: res.status, skipped: !!skip, skipReason: skip,
    domains, hits, contentHits,
    bodyPreview: (res.json !== null ? JSON.stringify(res.json) : res.text).slice(0, 220)
  });
  console.log(`  ${key.padEnd(44)} → ${String(res.status).padEnd(4)}${skip ? '(skip)' : ''} 硬红线 ${hits.hardRed.length}｜契约载体 ${hits.carrier.length}｜机制覆盖 ${hits.covered.length}｜内容 ${contentHits.length}`);
}

/* ---------------- 清理探针副作用（一次性学习者分桶，落在泳道隔离数据目录） ---------------- */
try {
  if (noteId) await del(`/api/view/notes/${noteId}`);
  const notes = (await get('/api/view/notes')).json || [];
  for (const n of notes) {
    if (String(n.text || '').startsWith('qa-frontend-view-fieldnames')) await del(`/api/view/notes/${n.id}`);
  }
  if (unitKey) await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: false });
  if (taskKey) await post('/api/view/progress', { taskKey, done: false });
} catch { /* 清理失败不影响断言结论（分桶为一次性） */ }

/* ---------------- 断言 ---------------- */
const flat = (tier) => results.flatMap(r => r.hits[tier].map(h => ({ ...h, route: r.route, domains: r.domains })));
const hardRed = flat('hardRed');
const carrier = flat('carrier');
const covered = flat('covered');
const allContentHits = results.flatMap(r => r.contentHits.map(h => ({ ...h, route: r.route })));

/* 硬红线按「路由 + 字段路径模板」去重（数组元素重复不再刷屏） */
const hardRedDistinct = [];
const seenHard = new Set();
for (const h of hardRed) {
  const k = `${h.route}::${h.template}`;
  if (seenHard.has(k)) continue;
  seenHard.add(k);
  hardRedDistinct.push(h);
}
const carrierDistinct = [];
const seenCarrier = new Set();
for (const h of carrier) {
  const k = `${h.route}::${h.template}`;
  if (seenCarrier.has(k)) continue;
  seenCarrier.add(k);
  carrierDistinct.push(h);
}

dumpEvidence('frontend-view-fieldname-matrix.json', {
  routeCount: routes.length,
  forbiddenFieldNames: FORBIDDEN_FIELD_NAMES,
  contractCarrierNames: [...CONTRACT_CARRIER_NAMES],
  registeredWireNames: [...REGISTERED_WIRE_NAMES],
  routeDomains: ROUTE_DOMAINS,
  whitelist: WHITELIST,
  routes: results.map(r => ({
    route: r.route, resolvedUrl: r.resolvedUrl, status: r.status, skipped: r.skipped, domains: r.domains,
    hardRed: r.hits.hardRed.map(h => h.path),
    carrier: r.hits.carrier.map(h => h.path),
    covered: r.hits.covered.map(h => h.path),
    contentHits: r.contentHits.map(h => `${h.path}:${h.name}`)
  })),
  hardRed: hardRedDistinct,
  carrier: carrierDistinct,
  covered,
  contentHits: allContentHits
});

/* ① 路由覆盖：服务端每条 view 路由都要被实测到（不能只测一部分） */
const notTested = results.filter(r => r.skipped);
A.ok('全部 /api/view/* 路由均被实测覆盖（无因缺键跳过）', notTested.length === 0,
  notTested.map(r => `${r.route}（${r.skipReason}）`).join(' || '));

/* ② 响应可达性：被测路由不得 5xx */
const serverErrors = results.filter(r => r.status >= 500);
A.ok('全部 /api/view/* 路由无 5xx（响应可用）', serverErrors.length === 0,
  serverErrors.map(r => `${r.route} → ${r.status}`).join(' || '));

/* ③ 写操作路由须拿到成功态（错误态只有 {error}，无字段名信息量） */
const writeRoutes = results.filter(r => r.route.startsWith('POST') || r.route.startsWith('DELETE'));
const badWrite = writeRoutes.filter(r => !r.skipped && r.status >= 400);
A.ok('全部 /api/view/* 写操作路由实测拿到成功态（字段名信息量有效）', badWrite.length === 0,
  badWrite.map(r => `${r.route} → ${r.status} ${r.bodyPreview.slice(0, 80)}`).join(' || '));

/* ④ 核心断言：字段名级零内部术语（硬红线层） */
A.ok('全部 /api/view/* 响应的字段名零内部术语（硬红线层，白名单除外）', hardRedDistinct.length === 0,
  hardRedDistinct.slice(0, 12).map(h => `${h.route} ${h.path}`).join(' || '));

/* ⑤ 契约载体名的取值必须脱敏（不透明串），不得是内部主键形态 */
const carrierValueHits = carrier.filter(h => {
  const v = h.valuePreview.replace(/^"|"$/g, '');
  return INTERNAL_ID_LIKE.test(v) || (/^[a-z]+-/i.test(v) && !OPAQUE_VALUE_RE.test(v));
});
A.ok('契约载体名（taskKey/entryKey/unitKey/scopeKey）的取值均为不透明串（不含内部主键形态）', carrierValueHits.length === 0,
  carrierValueHits.slice(0, 8).map(h => `${h.route} ${h.path} = ${h.valuePreview}`).join(' || '));

/* ⑥ 白名单自身受约束：理由不得为空；不得整类放行；不得有失效条目 */
const emptyReason = WHITELIST.filter(w => !w.reason || w.reason.trim().length < 12);
A.ok('产品自有键白名单每条均登记了豁免理由', emptyReason.length === 0, emptyReason.map(w => w.path).join(', '));

const overBroad = WHITELIST.filter(w => /\*|\.\*|\[0-9\]/.test(w.path));
A.ok('产品自有键白名单不过宽（不得使用通配整类放行）', overBroad.length === 0, overBroad.map(w => w.path).join(', '));

const unusedWhitelist = WHITELIST.filter(w => !observedTemplates.has(w.path));
A.ok('产品自有键白名单无失效条目（每条都对应实测出现的字段路径）', unusedWhitelist.length === 0,
  unusedWhitelist.map(w => w.path).join(', '));

/* ⑦ 内容级对照（落证，不作为独立判据——内容级由 verify-purity 门禁负责） */
console.log(`INFO 内容级命中 ${allContentHits.length} 处`);
console.log(`INFO 字段名分层：硬红线 ${hardRedDistinct.length} 处｜契约载体 ${carrierDistinct.length} 处｜机制已覆盖 ${covered.length} 处`);

A.finish();
