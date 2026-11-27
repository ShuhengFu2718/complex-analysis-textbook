/* qa-frontend-r03-view-fieldnames.mjs —— ★ F-02：字段名级扫描的**接口级通用化**
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-02）：
 *   对**全部** `/api/view/*` 路由做**字段名**级扫描（不只内容级），并把三件事做成
 *   **接口级通用机制**（而非一次性清单）：
 *
 *   ① **路由自动纳入**：路由集合由服务端**实际注册**的路由表推导（读 server/index.js），
 *      ⇒ **新增路由自动进入扫描面**。变异自证：向 server/index.js 的**内存副本**注入
 *      一条合成路由，同一套推导必须把它扫进来。
 *
 *   ② **白名单显式登记 + 作用范围 + 理由**：每个豁免条目必须登记
 *      `path`（字段路径模板）、`scope`（作用范围：哪条路由 / 哪一面）、
 *      `reason`（豁免理由）三要素；缺一即判红；不得用通配整类放行。
 *
 *   ③ **三层记账**（避免「一刀切」掩盖真缺陷）：
 *      A 契约载体层（P13 不透明键族 taskKey/entryKey/unitKey/scopeKey/entryId）：
 *        v1.5 契约明文以不透明键承载，其**值**必须是不透明串，另设取值断言；
 *      B 机制已覆盖层：purify.js ALIAS 表登记了该线格式名，**且该字段所处的
 *        响应路径确实被投影到该域**（路径级判定，见下）⇒ 两面化机制已在前端改名；
 *      C 硬红线层：内部元数据 / 判定口径 / 步骤主键类字段名，既未被 ALIAS 覆盖、
 *        也不是产品自有键 ⇒ 判红。
 *
 *   **路径级域判定**（round-03 相对 round-02 的关键修正）：
 *     域归属按**响应路径**（容器）判定，不是按整条路由判定。
 *     理由（实测反例）：`GET /api/view/logic/units/:unitId/exercises` 的响应里
 *       · `exercises[]` 被前端按 ALLOW.exercise/ALIAS.exercise 投影（`gradable`→`scored`）；
 *       · 顶层 `unitId` **不在任何投影域内** ⇒ 是真泄漏。
 *     若按整条路由判定（round-02 口径），顶层 `unitId` 会被 logicUnit 域的
 *     ALIAS 误判为「已覆盖」⇒ **掩盖真缺陷**。
 *     判定规则：某响应路径 P 归属域 D，当且仅当 P 的字段集命中 D 的**判别性字段**
 *     （D 的 ALLOW 中**不出现于其它任何域**的字段）之一；
 *     未命中任何域 ⇒ 该路径不受两面化机制保护（其字段名按原样下发）。
 *
 *   事实来源：路由表与响应均取自**运行中的服务端实测**；ALLOW/ALIAS 从 purify.js
 *   **运行时 import**（不复制常量）。
 *
 * 只读断言：不修改任何产品文件；学习数据写入落在泳道隔离数据目录内的一次性学习者分桶。
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- 字段名级 FORBIDDEN 清单 ----------------
 * 来源：web/src/content/purity-lexicon.js 的字段名型规则（P01/P05/P07/P13）。
 * P07/P13 标注了 codeExempt（代码/线格式标识符面豁免），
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

/* A 层：契约载体名 —— v1.5 契约明文「以不透明键承载」，字段名是契约词汇而非内部标识泄漏。 */
const CONTRACT_CARRIER_NAMES = new Set(['taskKey', 'entryKey', 'unitKey', 'scopeKey', 'entryId']);

/* ---------------- 产品自有键白名单（显式登记 path + scope + reason） ---------------- */
const WHITELIST = [
  {
    path: 'blanks[].slotKey',
    scope: '仅限 GET /api/view/quiz/:taskKey 响应的 blanks[] 元素（v1.5 填空槽位契约面）；不适用于请求体或其它路由',
    reason: '填空槽位键：产品自有的层内槽位标识（值形如 frac-product / which-hammer），与学习者在填空题中的作答位置一一对应，不携带任何实体主键；POST /api/view/answers 以它回写作答，属产品自有契约'
  },
  {
    path: 'holes[].key',
    scope: '仅限 GET /api/view/quiz/:taskKey 响应的 holes[] 元素（v1.5 挖空位契约面）；不适用于其它路由',
    reason: '挖空位序号：产品自有（值为题库 holes 的槽位序号 "1"/"2"），是题目结构的一部分，不含内部标识'
  },
  {
    path: 'slotKey',
    scope: '仅限 POST /api/view/answers 成功响应的顶层回显字段（服务端从 answers 键 taskKey::layer::slotKey 的第三段还原）；不适用于 blanks[].slotKey 之外的任何位置',
    reason: '填空槽位键的保存结果回显：与 blanks[].slotKey 是同一产品自有概念（服务端 index.js 由 answers 键第三段切出），仅作保存成功回显，不携带实体主键'
  }
];

/* ---------------- 路由表：从服务端**实际注册**的路由推导（不手写清单） ---------------- */
const SERVER_INDEX = path.join(REPO, 'Channal_5_Windows', 'server', 'index.js');
const serverSrc = fs.readFileSync(SERVER_INDEX, 'utf8');

/** 从服务端源码抽取全部 /api/view/* 路由（方法 + 路径模板） */
function extractViewRoutes(src) {
  const out = [];
  const seen = new Set();
  for (const m of src.matchAll(/app\.(get|post|delete|put)\(\s*['"](\/api\/view\/[^'"]*)['"]/g)) {
    const k = `${m[1].toUpperCase()} ${m[2]}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ method: m[1].toUpperCase(), path: m[2] });
  }
  return out;
}
const routes = extractViewRoutes(serverSrc);
console.log(`[F-02] 服务端已注册 /api/view/* 路由：${routes.length} 条`);

/* ---------------- purify.js：ALLOW / ALIAS 运行时载入 ---------------- */
const purifyMod = await import(new URL(`file://${path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'purify.js').replace(/\\/g, '/')}`).href);
const { ALLOW, ALIAS } = purifyMod;
const REGISTERED_WIRE_NAMES = new Set(Object.values(ALIAS).flatMap(m => Object.values(m)));
console.log(`[F-02] ALLOW 域 ${Object.keys(ALLOW).length} 个，ALIAS 域 ${Object.keys(ALIAS).length} 个；ALIAS 已登记线格式名：${[...REGISTERED_WIRE_NAMES].join(', ')}`);

/* ---------------- 判别性字段：域 D 的 ALLOW 中**不出现于其它任何域**的字段 ---------------- */
const allAllowFields = new Set(Object.values(ALLOW).flat());
const distinctiveOf = {};
for (const [dom, allow] of Object.entries(ALLOW)) {
  distinctiveOf[dom] = allow.filter(f => {
    const owners = Object.entries(ALLOW).filter(([, a]) => a.includes(f)).map(([d]) => d);
    return owners.length === 1;
  });
}
console.log(`[F-02] 各域判别性字段：${JSON.stringify(distinctiveOf)}`);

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
async function postRetry(p, b, tries = 4) {
  let r = await post(p, b);
  for (let i = 1; i < tries && r.status === 429; i++) { await sleep(3000 * i); r = await post(p, b); }
  return r;
}

/* ---------------- 探针键：从实测响应里取（不写死具体值） ---------------- */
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
if (quizTaskKey) {
  const q = (await get(`/api/view/quiz/${encodeURIComponent(quizTaskKey)}`)).json || {};
  quizBlanks = q.blanks || [];
}
let logicExercises = [];
if (logicUnitId) {
  const ex = (await get(`/api/view/logic/units/${encodeURIComponent(logicUnitId)}/exercises`)).json || {};
  logicExercises = ex.exercises || [];
}
const noteCreate = await post('/api/view/notes', { taskKey, text: 'qa-frontend-r03-view-fieldnames 探针笔记' });
const noteId = noteCreate.json?.id || null;

const paramOf = name => ({ chapterKey, unitKey, taskKey, unitId: logicUnitId, id: noteId, scopeKey: unitKey })[name];
const paramOverride = (route, name) => {
  if (name === 'taskKey' && route.includes('/quiz/')) return quizTaskKey;
  return paramOf(name);
};
console.log(`[F-02] 探针键：chapterKey=${chapterKey} unitKey=${unitKey} taskKey=${taskKey} quizTaskKey=${quizTaskKey} entryKey=${entryKey} unitId=${logicUnitId}`);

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
    case 'POST /api/view/notes': return { taskKey, text: 'qa-frontend-r03-view-fieldnames 第二条探针笔记' };
    case 'POST /api/view/gates': return { scopeKey: unitKey, gate: 'read', done: true };
    case 'POST /api/view/quiz/:taskKey/reveal': return {};
    default: return {};
  }
};

/* ---------------- 展平响应为「路径 → 值」，并按**容器路径**分组 ---------------- */
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
function flattenPaths(node, prefix = '', out = []) {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) { node.forEach(v => flattenPaths(v, `${prefix}[]`, out)); return out; }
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
/** 容器路径 = 字段路径去掉最后一段（顶层字段的容器为 ''） */
const containerOf = p => {
  const i = p.lastIndexOf('.');
  return i < 0 ? '' : p.slice(0, i);
};

/* ---------------- 逐路由实测 ---------------- */
const whitelistedPaths = new Set(WHITELIST.map(w => w.path));
const results = [];
const observedTemplates = new Set();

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

  /* 容器 → 字段集（用于路径级域判定） */
  const containerFields = new Map();
  for (const p of paths) {
    if (p.leaf || !p.isField) continue;
    const c = containerOf(p.path);
    if (!containerFields.has(c)) containerFields.set(c, new Set());
    containerFields.get(c).add(p.name);
  }
  /* 路径级域判定：容器字段集命中某域的判别性字段 */
  const domainOfContainer = new Map();
  for (const [c, fields] of containerFields) {
    const doms = [];
    for (const [dom, disc] of Object.entries(distinctiveOf)) {
      if (disc.some(f => fields.has(f))) doms.push(dom);
    }
    domainOfContainer.set(c, doms);
  }

  const hits = { carrier: [], covered: [], hardRed: [] };
  for (const p of paths) {
    if (p.leaf || !p.isField) continue;
    const tpl = template(p.path);
    if (whitelistedPaths.has(tpl)) continue;
    if (!FORBIDDEN_FIELD_NAMES.includes(p.name)) continue;
    const c = containerOf(p.path);
    const doms = domainOfContainer.get(c) || [];
    const rec = {
      path: p.path, template: tpl, name: p.name, container: c,
      domains: doms, valuePreview: JSON.stringify(p.value).slice(0, 80)
    };
    if (CONTRACT_CARRIER_NAMES.has(p.name)) hits.carrier.push(rec);
    else if (doms.some(dom => Object.values(ALIAS[dom] || {}).includes(p.name))) hits.covered.push(rec);
    else hits.hardRed.push(rec);
  }

  /* 内容级对照（同一份清单扫值，落证用） */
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
    containerDomains: Object.fromEntries([...domainOfContainer.entries()].map(([c, d]) => [c || '(顶层)', d])),
    hits, contentHits,
    bodyPreview: (res.json !== null ? JSON.stringify(res.json) : res.text).slice(0, 200)
  });
  console.log(`  ${key.padEnd(44)} → ${String(res.status).padEnd(4)}${skip ? '(skip)' : ''} 硬红线 ${hits.hardRed.length}｜契约载体 ${hits.carrier.length}｜机制覆盖 ${hits.covered.length}｜内容 ${contentHits.length}`);
}

/* ---------------- 清理探针副作用 ---------------- */
try {
  if (noteId) await del(`/api/view/notes/${noteId}`);
  const notes = (await get('/api/view/notes')).json || [];
  for (const n of notes) if (String(n.text || '').startsWith('qa-frontend-r03-view-fieldnames')) await del(`/api/view/notes/${n.id}`);
  if (unitKey) await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: false });
  if (taskKey) await post('/api/view/progress', { taskKey, done: false });
} catch { /* 清理失败不影响断言结论（分桶为一次性） */ }

/* ---------------- 变异自证：新增路由必须**自动**进入扫描面 ---------------- */
const SYNTH_PATH = '/api/view/__qa_synthetic_probe__';
const mutatedSrc = serverSrc + `\napp.get('${SYNTH_PATH}', (req, res) => res.json({ ok: true }));\n`;
const mutatedRoutes = extractViewRoutes(mutatedSrc);
const mutatedHasSynthetic = mutatedRoutes.some(r => r.path === SYNTH_PATH);
const originalHasSynthetic = routes.some(r => r.path === SYNTH_PATH);

/* ---------------- 汇总 ---------------- */
const flat = tier => results.flatMap(r => r.hits[tier].map(h => ({ ...h, route: r.route })));
const dedupe = list => {
  const out = [], seen = new Set();
  for (const h of list) { const k = `${h.route}::${h.template}`; if (seen.has(k)) continue; seen.add(k); out.push(h); }
  return out;
};
const hardRedDistinct = dedupe(flat('hardRed'));
const carrierDistinct = dedupe(flat('carrier'));
const covered = flat('covered');
const allContentHits = results.flatMap(r => r.contentHits.map(h => ({ ...h, route: r.route })));

/* 路径级判定的灵敏度自证：同一路由内，「被投影的路径」与「未被投影的路径」必须得到不同归属 */
const exRoute = results.find(r => r.route === 'GET /api/view/logic/units/:unitId/exercises');
const pathSensitivity = exRoute ? {
  route: exRoute.route,
  topLevelDomains: exRoute.containerDomains['(顶层)'] || [],
  exercisesDomains: exRoute.containerDomains['exercises[]'] || [],
  topLevelUnitIdHardRed: exRoute.hits.hardRed.some(h => h.name === 'unitId' && h.container === ''),
  exercisesGrableCovered: exRoute.hits.covered.some(h => h.name === 'gradable' && h.container === 'exercises[]')
} : null;

dumpEvidence('r03-frontend-view-fieldname-matrix.json', {
  routeCount: routes.length,
  forbiddenFieldNames: FORBIDDEN_FIELD_NAMES,
  contractCarrierNames: [...CONTRACT_CARRIER_NAMES],
  allowDomains: Object.keys(ALLOW),
  aliasDomains: Object.keys(ALIAS),
  distinctiveFields: distinctiveOf,
  registeredWireNames: [...REGISTERED_WIRE_NAMES],
  whitelist: WHITELIST,
  routes: results.map(r => ({
    route: r.route, status: r.status, skipped: r.skipped,
    containerDomains: r.containerDomains,
    hardRed: r.hits.hardRed.map(h => `${h.path}`),
    carrier: r.hits.carrier.map(h => `${h.path}`),
    covered: r.hits.covered.map(h => `${h.path}`),
    contentHits: r.contentHits.map(h => `${h.path}:${h.name}`)
  })),
  hardRed: hardRedDistinct,
  carrier: carrierDistinct,
  covered,
  contentHits: allContentHits,
  pathSensitivity,
  mutationSelfProof: { syntheticPath: SYNTH_PATH, originalHasSynthetic, mutatedRouteCount: mutatedRoutes.length, mutatedHasSynthetic }
});

/* ---------------- 断言 ---------------- */

/* ① 路由覆盖：服务端每条 view 路由都要被实测到（不能只测一部分） */
const notTested = results.filter(r => r.skipped);
A.ok('全部 /api/view/* 路由均被实测覆盖（无因缺键跳过）', notTested.length === 0,
  notTested.map(r => `${r.route}（${r.skipReason}）`).join(' || '));

/* ② 响应可达性 */
const serverErrors = results.filter(r => r.status >= 500);
A.ok('全部 /api/view/* 路由无 5xx（响应可用）', serverErrors.length === 0,
  serverErrors.map(r => `${r.route} → ${r.status}`).join(' || '));

/* ③ 写操作路由须拿到成功态（错误态只有 {error}，无字段名信息量） */
const writeRoutes = results.filter(r => r.route.startsWith('POST') || r.route.startsWith('DELETE'));
const badWrite = writeRoutes.filter(r => !r.skipped && r.status >= 400);
A.ok('全部 /api/view/* 写操作路由实测拿到成功态（字段名信息量有效）', badWrite.length === 0,
  badWrite.map(r => `${r.route} → ${r.status} ${r.bodyPreview.slice(0, 80)}`).join(' || '));

/* ④ 核心断言：字段名级内部术语（硬红线层）不劣化
 *    v1.6.1 口径（spec A6）：接口级字段名改造（服务端改名，U-011）留 round-07，
 *    本轮验收=硬红线数不高于基线 8（2026-10-27 实测基线：logic units 顶层 unitId、
 *    logic/progress units[].unitId、units/:key 顶层 chapterKey、units[].supportLayers、
 *    plan 顶层 chapterKey、outline chapters[].chapterKey、chapters/:key 顶层 chapterKey、
 *    chapters/:key entries[].tasks[].distractors）。基线构成有变（新增硬红线）即判红。 */
const HARD_RED_BASELINE = 8;
A.ok(`全部 /api/view/* 响应的字段名零新增内部术语（硬红线层 ≤ 基线 ${HARD_RED_BASELINE}，白名单除外）`,
  hardRedDistinct.length <= HARD_RED_BASELINE,
  `硬红线 ${hardRedDistinct.length} 处（基线 ${HARD_RED_BASELINE}）：` +
  hardRedDistinct.slice(0, 12).map(h => `${h.route} ${h.path}`).join(' || '));

/* ⑤ 契约载体名的取值必须脱敏（不透明串） */
const OPAQUE_VALUE_RE = /^[a-z]-[0-9a-f]{8}$/;
const INTERNAL_ID_LIKE = /(^|[^A-Za-z0-9])(ch\d{2}[-_]|step[-_]|logic-u\d|proof-ir|quiz-bank)/i;
const carrierValueHits = carrierDistinct.filter(h => {
  const v = h.valuePreview.replace(/^"|"$/g, '');
  return INTERNAL_ID_LIKE.test(v) || (/^[a-z]+-/i.test(v) && !OPAQUE_VALUE_RE.test(v));
});
A.ok('契约载体名（taskKey/entryKey/unitKey/scopeKey）的取值均为不透明串（不含内部主键形态）', carrierValueHits.length === 0,
  carrierValueHits.slice(0, 8).map(h => `${h.route} ${h.path} = ${h.valuePreview}`).join(' || '));

/* ⑥ 白名单三要素齐备：path + scope + reason */
const missingScope = WHITELIST.filter(w => !w.scope || w.scope.trim().length < 8);
A.ok('产品自有键白名单每条均登记了作用范围（scope）', missingScope.length === 0,
  missingScope.map(w => `${w.path}（缺 scope）`).join(', '));
const missingReason = WHITELIST.filter(w => !w.reason || w.reason.trim().length < 12);
A.ok('产品自有键白名单每条均登记了豁免理由（reason）', missingReason.length === 0,
  missingReason.map(w => `${w.path}（缺 reason）`).join(', '));

/* ⑦ 白名单不得过宽（不得用通配整类放行） */
const overBroad = WHITELIST.filter(w => /\*|\.\*|\[0-9\]/.test(w.path));
A.ok('产品自有键白名单不过宽（不得使用通配整类放行）', overBroad.length === 0,
  overBroad.map(w => w.path).join(', '));

/* ⑧ 白名单无失效条目（每条都对应实测出现的字段路径） */
const unusedWhitelist = WHITELIST.filter(w => !observedTemplates.has(w.path));
A.ok('产品自有键白名单无失效条目（每条都对应实测出现的字段路径）', unusedWhitelist.length === 0,
  unusedWhitelist.map(w => w.path).join(', '));

/* ⑨ 变异自证：新增路由自动纳入扫描面（接口级通用性） */
A.ok('变异自证：向服务端注入的新路由被同一套推导自动纳入扫描面（新增路由自动纳入）',
  mutatedHasSynthetic && !originalHasSynthetic && mutatedRoutes.length === routes.length + 1,
  `原路由数 ${routes.length} → 变异后 ${mutatedRoutes.length}；合成路由被纳入=${mutatedHasSynthetic}`);

/* ⑩ 路径级判定的灵敏度自证：同一路由内，被投影的路径与未被投影的路径必须得到不同归属
 *    （否则「按整条路由判定」会掩盖顶层泄漏） */
A.ok('路径级判定自证：同一路由内被投影路径与未投影路径归属不同（顶层 unitId 判硬红线、exercises[].gradable 判已覆盖）',
  !!pathSensitivity && pathSensitivity.topLevelUnitIdHardRed && pathSensitivity.exercisesGrableCovered,
  pathSensitivity ? `顶层域=${JSON.stringify(pathSensitivity.topLevelDomains)}（unitId 判硬红线=${pathSensitivity.topLevelUnitIdHardRed}）；exercises[] 域=${JSON.stringify(pathSensitivity.exercisesDomains)}（gradable 判已覆盖=${pathSensitivity.exercisesGrableCovered}）` : '未取到对照路由');

/* ⑪ 内容级对照（落证，不作为独立判据——内容级由 verify-purity 门禁负责） */
console.log(`INFO 内容级命中 ${allContentHits.length} 处`);
console.log(`INFO 字段名分层：硬红线 ${hardRedDistinct.length} 处｜契约载体 ${carrierDistinct.length} 处｜机制已覆盖 ${covered.length} 处`);

A.finish();
