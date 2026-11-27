/* qa-frontend-r03-purify-closure.mjs —— ★ F-05：净化词表的两面化**闭合**（逐域核对）
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-05）：
 *   任务书前提：「`ALLOW` 9 域 vs `ALIAS` 仅 4 域 ⇒ 机制尚未闭合；给出补齐后的逐域核对」。
 *   本脚本**不直接接受**这个前提，而是把它拆成可判定的子问题逐条核对，并给出
 *   **补齐后的逐域核对表**（本轮交付物）。
 *
 *   ① **域判定基于「实际投影结果」而非启发式**（round-03 相对 round-02 的关键修正）：
 *      对每个 ALLOW 域 D，取服务端**实测样本**，用 purify.js 的**真实 project()**
 *      跑一遍，再看结果：
 *        PROJECTED_CLOSED  投影后既不含任何线格式名，D 的每个视图字段也都取得到
 *        HAS_ALIAS          D 的线格式名经 ALIAS 改名为视图字段（机制生效）
 *        DANGLING_ALLOW    D 登记了服务端**从不下发**的视图字段（白名单悬空）
 *        EMPTY_ALIAS       D 的 ALIAS 指向服务端不存在的线格式名（别名空转）
 *      判定依据是**投影函数的实际输出**，不靠「服务端字段集里有没有某个词」的启发式
 *      —— 后者会把「服务端多下发、但视图根本没消费该字段」误判为「缺别名」。
 *
 *   ② **闭合不变式**（四条，「补齐后必须成立」）：
 *      I1 映射完备：ALLOW 的每个视图字段都能从服务端取到（同名直取或经 ALIAS 提供）
 *      I2 映射非空转：ALIAS 的每个线格式名都真实存在于服务端响应中
 *      I3 无语义分叉：同一线格式名在所有域映射到同一视图字段名
 *      I4 两面不交叉：线格式名不得出现在任何 ALLOW 列表里
 *
 *   ③ **投影后无线格式名残留**（决定性判据）：对每个域跑真实 project()，
 *      断言投影结果里**不存在任何 P07/P13 线格式名** ⇒ 内部字段名不进入渲染数据。
 *
 *   ④ **未投影域的线格式名暴露**（本轮新发现的真实缺陷面）：
 *      每一个**未**接线投影的服务端数据域，列出它暴露的线格式名，
 *      以及**消费该名字的组件位置**（file:line）——
 *      这是「机制尚未闭合」的实际形态：**投影只覆盖了部分域，
 *      未覆盖的域里线格式名原样进入组件**。
 *
 *   ⑤ **全路由登记闭合**：每一个 /api/view/* 路由，要么有 ALLOW/ALIAS 覆盖，
 *      要么在「未投影域登记表」里**显式登记**（含理由 + 处置结论）。
 *      新增路由若未登记 ⇒ 判红（防止机制随新路由再次裂开）。
 *
 * 事实来源：ALLOW/ALIAS 与 project() 从 purify.js **运行时 import**（不复制常量、不重写投影）；
 *           各域字段集从**运行中的服务端**实测。
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const SERVER_INDEX = path.join(REPO, 'Channal_5_Windows', 'server', 'index.js');

/* ---------------- 线格式名清单（P07/P13 家族：内部元数据） ----------------
 * v1.6.1 design FE-6 登记：taskKey / entryKey / chapterKey / slotKey 是 v1.5
 * 「不透明键契约载体」（purify.js 头部登记表，QA-04-frontend-005 白名单口径），
 * 属产品自有契约词汇而非内部标识泄露，从本清单移除；
 * entryRefs / supportLayers / gradable / unitId / entryId / unitKey / scopeKey 仍按线格式名判定。 */
const WIRE_NAMES = new Set([
  'entryRefs', 'supportLayers', 'gradable', 'unitId', 'entryId', 'unitKey', 'scopeKey'
]);

/* ---------------- ALLOW 域 → 服务端样本路由（登记表；每条须在服务端实际注册） ---------------- */
const DOMAIN_SAMPLE_ROUTE = {
  unitList: 'GET /api/view/units/:chapterKey',
  unit: 'GET /api/view/units/:chapterKey',
  unitDetail: 'GET /api/view/units/:chapterKey/:unitKey',
  section: 'GET /api/view/units/:chapterKey/:unitKey',
  visualization: 'GET /api/view/units/:chapterKey/:unitKey',
  exercise: 'GET /api/view/logic/units/:unitId/exercises',
  judgeResult: 'POST /api/view/logic/judge',
  logicUnit: 'GET /api/view/logic/units',
  segment: 'GET /api/view/path',
  /* design FE-6（验收 A6）：章节条目域与章节任务清单域接线投影后，原 NEEDS_PROJECTION
     登记条目转入投影域登记（course-store.jsx 的三处消费点已按 ALLOW 白名单包装）。 */
  chapter: 'GET /api/view/chapters/:chapterKey',
  entry: 'GET /api/view/chapters/:chapterKey',
  task: 'GET /api/view/chapters/:chapterKey',
  plan: 'GET /api/view/chapters/:chapterKey/plan'
};

/* ---------------- 未投影域登记表：全路由显式登记（route + 理由 + 处置） ---------------- */
const UNPROJECTED_REGISTRY = [
  { route: 'GET /api/view/outline', reason: '章节目录域：字段为段/章标题与计数，chapterKey 仅用于前端路由拼接（不面向学习者展示），未接投影', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/quiz/:taskKey', reason: '题目域：blanks[].slotKey / holes[].key 是填空槽位自有键，产品自有契约；其余字段为题面文案', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/logic/progress', reason: '逻辑进度域：units[].unitId 是不透明逻辑单元键，仅用于进度计数', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/notes', reason: '笔记域：以不透明 taskKey 为键的 Map，键为契约载体，值为学习者自写文本', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/answers', reason: '作答域：以不透明 taskKey::layer::slotKey 为键的 Map，键为契约载体', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/bookmarks', reason: '收藏域：以不透明 entryKey 为键的数组，键为契约载体', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/progress', reason: '进度域：以不透明 taskKey 为键的 Map，键为契约载体', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/gates', reason: '关卡域：以 scopeKey::gate 为键的 Map，键为契约载体', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/learnentry', reason: '学习起点域：单字段 learningEntry（枚举值）', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'GET /api/view/visualizations', reason: '可视化清单域：仅供工程侧核对，不进入学习者渲染', disposition: 'ACCEPTED_NO_PROJECTION' },
  /* 写操作路由：响应是「写回显」而非独立数据域（前端消费的是本地状态或请求体） */
  { route: 'POST /api/view/progress', reason: '写回显域：响应回显 taskKey/done，前端 completeStep 用本地状态推进，不把响应当数据域消费', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/judge', reason: '写回显域：响应是 Lean 判卷结论（ok/output/level），字段非内部主键，不属两面化域', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/review', reason: '写回显域：响应是实时审查结论，字段非内部主键，不属两面化域', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/answers', reason: '写回显域：响应回显 slotKey/text/submittedAt（填空槽位自有键），前端按本地槽位键落状态', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/l2check', reason: '写回显域：响应是 L2 规则判定结论（supported/passed/missing…），非内部主键', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/learnentry', reason: '写回显域：响应回显 learningEntry（枚举值）', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/bookmarks', reason: '写回显域：响应回显收藏列表（不透明 entryKey 数组）', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/notes', reason: '写回显域：响应回显新建的笔记对象', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'DELETE /api/view/notes/:id', reason: '写回显域：响应回显被删除的笔记对象', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/gates', reason: '写回显域：响应回显关卡状态（不透明 scopeKey::gate 键）', disposition: 'ACCEPTED_NO_PROJECTION' },
  { route: 'POST /api/view/quiz/:taskKey/reveal', reason: '写回显域：响应回显参考解析（reference），内容面由服务端净化', disposition: 'ACCEPTED_NO_PROJECTION' }
];

/* ---------------- 载入 purify.js（ALLOW / ALIAS / project / projectList 全部运行时载入） ---------------- */
const purifyMod = await import(new URL(`file://${path.join(SRC, 'content', 'purify.js').replace(/\\/g, '/')}`).href);
const { ALLOW, ALIAS, project, projectList } = purifyMod;
const allowDomains = Object.keys(ALLOW);
const aliasDomains = Object.keys(ALIAS);
console.log(`[F-05] ALLOW 域 ${allowDomains.length} 个：${allowDomains.join(', ')}`);
console.log(`[F-05] ALIAS 域 ${aliasDomains.length} 个：${aliasDomains.join(', ')}`);

/* ---------------- 服务端路由表 ---------------- */
const serverSrc = fs.readFileSync(SERVER_INDEX, 'utf8');
const serverViewRoutes = [...new Set([...serverSrc.matchAll(/app\.(get|post|delete|put)\(\s*['"](\/api\/view\/[^'"]*)['"]/g)]
  .map(m => `${m[1].toUpperCase()} ${m[2]}`))];
const serverRouteSet = new Set(serverViewRoutes);

/* ---------------- HTTP 客户端 ---------------- */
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

/* ---------------- 探针键 ---------------- */
const outline = (await get('/api/view/outline')).json || {};
const chapters = (outline.segments || []).flatMap(s => s.chapters || []);
const chapterKey = chapters.find(c => c.chapterKey && c.chapterKey !== 'logic')?.chapterKey || 'ch01';
const unitList = (await get(`/api/view/units/${encodeURIComponent(chapterKey)}`)).json || {};
const unitKey = unitList.units?.[0]?.unitKey || null;
/* 章节条目域与章节任务清单域（未投影域的暴露面取证用） */
const chapter = (await get(`/api/view/chapters/${encodeURIComponent(chapterKey)}`)).json || {};
const plan = (await get(`/api/view/chapters/${encodeURIComponent(chapterKey)}/plan`)).json || {};
const unitDetail = unitKey ? (await get(`/api/view/units/${encodeURIComponent(chapterKey)}/${encodeURIComponent(unitKey)}`)).json || {} : {};
const logicUnits = (await get('/api/view/logic/units')).json || {};
const logicUnitId = logicUnits.units?.[0]?.unitId || null;
await post('/api/view/learnentry', { learningEntry: 'direct' });
const pathRes = (await get('/api/view/path')).json || {};

/* 逻辑练习：遍历全部单元取**字段并集**（字段按题型可选，单样本不足为据） */
const exerciseFields = new Set();
const exerciseSamples = [];
let logicExercises = [];
for (const u of (logicUnits.units || [])) {
  const ex = (await get(`/api/view/logic/units/${encodeURIComponent(u.unitId)}/exercises`)).json || {};
  for (const e of (ex.exercises || [])) { Object.keys(e).forEach(k => exerciseFields.add(k)); exerciseSamples.push(e); }
  if (!logicExercises.length) logicExercises = ex.exercises || [];
}
/* 练习域样本 = 字段并集合成对象（各题型的可选字段全部在场）——
   单个样本会漏掉 rows/pairFirst/pairSecond 等按题型出现的字段。 */
const exerciseUnion = {};
for (const e of exerciseSamples) for (const [k, v] of Object.entries(e)) if (!(k in exerciseUnion)) exerciseUnion[k] = v;
let judgeResult = null;
if (logicUnitId && logicExercises.length) {
  judgeResult = (await post('/api/view/logic/judge', {
    unitId: logicUnitId, exerciseId: logicExercises[0].id,
    submitted: logicExercises[0].options ? [logicExercises[0].options[0]] : []
  })).json || {};
}
/* 可视化：找第一个带可视化的单元 */
let visualization = null;
for (const ch of chapters) {
  if (visualization) break;
  const ul = (await get(`/api/view/units/${encodeURIComponent(ch.chapterKey)}`)).json || {};
  for (const u of (ul.units || [])) {
    if (!u.hasVisualization) continue;
    const d = (await get(`/api/view/units/${encodeURIComponent(ch.chapterKey)}/${encodeURIComponent(u.unitKey)}`)).json || {};
    if (d.visualizations?.length) { visualization = d.visualizations[0]; break; }
  }
}
const keysOf = o => (o && typeof o === 'object' && !Array.isArray(o)) ? Object.keys(o) : [];

/* ---------------- 各域的服务端实测样本（原始对象，供 project() 真实投影） ---------------- */
const entryWithTasks = (chapter.entries || []).find(e => (e.tasks || []).length) || (chapter.entries || [])[0] || null;
const DOMAIN_SAMPLE = {
  unitList: unitList,
  unit: (unitList.units || [])[0] || null,
  unitDetail: unitDetail,
  section: (unitDetail.sections || [])[0] || null,
  visualization: visualization,
  exercise: exerciseUnion,
  judgeResult: judgeResult,
  logicUnit: (logicUnits.units || [])[0] || null,
  segment: (pathRes.segments || [])[0] || null,
  /* design FE-6：章节条目域 / 章节任务清单域接线投影后的实测样本 */
  chapter: chapter,
  entry: entryWithTasks,
  task: entryWithTasks ? (entryWithTasks.tasks || [])[0] || null : null,
  plan: plan
};

/* ---------------- 逐域核对（补齐后的逐域核对表） ---------------- */
const domainRows = [];
for (const dom of allowDomains) {
  const allow = ALLOW[dom];
  const alias = ALIAS[dom] || null;
  const sample = DOMAIN_SAMPLE[dom];
  const hasSample = !!sample && typeof sample === 'object';

  /* 服务端实测字段集（原始线格式名） */
  const serverFields = hasSample ? new Set(keysOf(sample)) : new Set();
  const serverWireNames = [...serverFields].filter(f => WIRE_NAMES.has(f)).sort();

  /* **用真实 project() 跑一遍** ⇒ 判定基于实际投影结果 */
  const projected = hasSample ? project(sample, allow, alias) : null;
  const projectedFields = projected ? new Set(keysOf(projected)) : new Set();
  const wireLeakInProjection = [...projectedFields].filter(f => WIRE_NAMES.has(f)).sort();

  /* I1 映射完备：ALLOW 的每个视图字段都能从服务端取到 */
  const unreachable = [];
  if (hasSample) {
    for (const f of allow) {
      if (serverFields.has(f)) continue;                    /* 同名直取 */
      if (alias && Object.keys(alias).includes(f)) continue; /* 经 ALIAS 由线格式名提供 */
      unreachable.push(f);
    }
  }
  /* I2 映射非空转：ALIAS 的线格式名必须真实存在 */
  const missingWireField = [];
  if (hasSample && alias) {
    for (const [view, w] of Object.entries(alias)) {
      if (!serverFields.has(w)) missingWireField.push({ view, wire: w });
    }
  }
  /* 被 ALIAS 实际改名的线格式名（机制生效的证据） */
  const renamedByAlias = alias
    ? Object.entries(alias).filter(([, w]) => serverFields.has(w)).map(([v, w]) => ({ view: v, wire: w }))
    : [];

  /* 域判定 */
  let verdict;
  if (!hasSample) verdict = 'NO_SAMPLE';
  else if (unreachable.length) verdict = 'DANGLING_ALLOW';
  else if (missingWireField.length) verdict = 'EMPTY_ALIAS';
  else if (wireLeakInProjection.length) verdict = 'WIRE_LEAK_IN_PROJECTION';
  else if (renamedByAlias.length) verdict = 'HAS_ALIAS';
  else verdict = 'PROJECTED_CLOSED';

  domainRows.push({
    domain: dom, route: DOMAIN_SAMPLE_ROUTE[dom] || null, allow, alias,
    serverFieldCount: serverFields.size,
    serverWireNames,
    renamedByAlias,
    projectedFields: [...projectedFields].sort(),
    wireLeakInProjection,
    unreachableAllowFields: unreachable,
    missingAliasWireFields: missingWireField,
    verdict
  });
  console.log(`[F-05] 域 ${dom.padEnd(14)} 判定=${verdict.padEnd(20)} 服务端字段 ${String(serverFields.size).padStart(2)}，线格式名 ${serverWireNames.join(',') || '（无）'}，投影后残留 ${wireLeakInProjection.join(',') || '无'}${unreachable.length ? `，悬空 ALLOW 字段 ${unreachable.join(',')}` : ''}`);
}

/* ---------------- I3 无语义分叉 ---------------- */
const wireToViews = new Map();
for (const dom of aliasDomains) {
  for (const [view, w] of Object.entries(ALIAS[dom])) {
    if (!wireToViews.has(w)) wireToViews.set(w, new Map());
    wireToViews.get(w).set(view, (wireToViews.get(w).get(view) || []).concat(dom));
  }
}
const forkedWire = [...wireToViews.entries()]
  .filter(([, views]) => views.size > 1)
  .map(([w, views]) => ({ wire: w, views: [...views].map(([v, doms]) => ({ view: v, domains: doms })) }));

/* ---------------- I4 两面不交叉 ---------------- */
const crossContained = [];
for (const w of wireToViews.keys()) {
  for (const dom of allowDomains) {
    if (ALLOW[dom].includes(w)) crossContained.push({ wire: w, domain: dom });
  }
}

/* ---------------- ④ 未投影域的线格式名暴露 + 消费位置 ---------------- */
const walkSrc = (dir, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walkSrc(p, out);
    else if (/\.(js|jsx)$/.test(n)) out.push(p);
  }
  return out;
};
const srcFiles = walkSrc(SRC);
/** 某名字在源码中作为**属性访问**（.name）出现的位置（排除注释行与字符串字面量内的巧合） */
function propertyAccessSites(name) {
  const hits = [];
  const re = new RegExp(`\\.${name}\\b`);
  for (const f of srcFiles) {
    const rel = path.relative(REPO, f).replace(/\\/g, '/');
    fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((ln, i) => {
      const code = ln.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
      if (re.test(code)) hits.push({ file: rel, line: i + 1, text: ln.trim().slice(0, 110) });
    });
  }
  return hits;
}

/* 未投影域的实测线格式名（按域取样）——v1.6.1 FE-6 收口后仅剩 ACCEPTED_NO_PROJECTION 的域 */
const UNPROJECTED_SAMPLES = {
  'GET /api/view/outline': { obj: outline, wire: ['chapterKey'] },
  'GET /api/view/quiz/:taskKey': { obj: null, wire: ['slotKey'] },
  'GET /api/view/logic/progress': { obj: null, wire: ['unitId'] }
};
const unprojectedExposure = [];
for (const [route, info] of Object.entries(UNPROJECTED_SAMPLES)) {
  const sites = [];
  for (const w of info.wire) {
    for (const s of propertyAccessSites(w)) sites.push({ wire: w, ...s });
  }
  unprojectedExposure.push({ route, exposedWireNames: info.wire, consumerSites: sites });
}

/* ---------------- ⑤ 全路由登记闭合 ---------------- */
const registeredRoutes = new Set(UNPROJECTED_REGISTRY.map(r => r.route));
const projectedRoutes = new Set(Object.values(DOMAIN_SAMPLE_ROUTE));
const allCovered = new Set([...projectedRoutes, ...registeredRoutes]);
const unregisteredRoutes = serverViewRoutes.filter(r => !allCovered.has(r));
const staleRegistry = UNPROJECTED_REGISTRY.filter(r => !serverRouteSet.has(r.route));
const staleDomainRoutes = Object.entries(DOMAIN_SAMPLE_ROUTE).filter(([, r]) => !serverRouteSet.has(r));
const missingRegistryReason = UNPROJECTED_REGISTRY.filter(r => !r.reason || r.reason.trim().length < 12);
const missingRegistryDisposition = UNPROJECTED_REGISTRY.filter(r => !['ACCEPTED_NO_PROJECTION', 'NEEDS_PROJECTION'].includes(r.disposition));

/* ---------------- 汇总 ---------------- */
const verdictCounts = domainRows.reduce((m, r) => { m[r.verdict] = (m[r.verdict] || 0) + 1; return m; }, {});
console.log(`[F-05] 域判定分布：${JSON.stringify(verdictCounts)}`);
console.log(`[F-05] 需补别名的域（按投影结果判定）：${domainRows.filter(r => r.verdict === 'HAS_ALIAS').length} 个已配别名；${domainRows.filter(r => r.verdict === 'DANGLING_ALLOW').map(r => r.domain).join(', ') || '（无悬空）'}`);

dumpEvidence('r03-frontend-purify-closure.json', {
  allowDomains, aliasDomains,
  domainRows,
  verdictCounts,
  forkedWire,
  crossContained,
  unprojectedExposure,
  serverViewRoutes,
  unregisteredRoutes,
  staleRegistry: staleRegistry.map(r => r.route),
  staleDomainRoutes: staleDomainRoutes.map(([d, r]) => `${d} → ${r}`),
  unprojectedRegistry: UNPROJECTED_REGISTRY
});

/* ---------------- 断言 ---------------- */

/* ① 域判定：无「投影后仍残留线格式名」的域 */
const leaky = domainRows.filter(r => r.verdict === 'WIRE_LEAK_IN_PROJECTION');
A.ok('逐域核对：所有 ALLOW 域的**实际投影结果**中无线格式名残留（投影后闭合）', leaky.length === 0,
  leaky.map(r => `${r.domain}（残留 ${r.wireLeakInProjection.join(',')}）`).join(' || '));

/* ② I1 映射完备（无悬空 ALLOW 字段） */
const dangling = domainRows.filter(r => r.verdict === 'DANGLING_ALLOW');
A.ok('I1 映射完备：ALLOW 的每个视图字段都能从服务端取到（无悬空白名单字段）', dangling.length === 0,
  dangling.map(r => `${r.domain}.${r.unreachableAllowFields.join(',')}`).join(' || '));

/* ③ I2 映射非空转 */
const emptyAlias = domainRows.filter(r => r.verdict === 'EMPTY_ALIAS');
A.ok('I2 映射非空转：ALIAS 的每个线格式名都真实存在于服务端响应中', emptyAlias.length === 0,
  emptyAlias.map(r => `${r.domain}：${r.missingAliasWireFields.map(x => `${x.view}←${x.wire}`).join(',')}`).join(' || '));

/* ④ I3 无语义分叉 */
A.ok('I3 同一线格式字段名在所有域映射到同一视图字段名（无语义分叉）', forkedWire.length === 0,
  forkedWire.map(x => `${x.wire} → ${x.views.map(v => v.view).join(' & ')}`).join(' || '));

/* ⑤ I4 两面不交叉 */
A.ok('I4 线格式字段名不出现在任何 ALLOW 列表中（两面不交叉）', crossContained.length === 0,
  crossContained.map(x => `${x.wire}∈${x.domain}`).join(' || '));

/* ⑥ 投影后无线格式名残留（决定性判据，逐域复述） */
const allProjectionLeaks = domainRows.flatMap(r => r.wireLeakInProjection.map(w => `${r.domain}.${w}`));
A.ok(`投影后无线格式名残留：全部 ${allowDomains.length} 个 ALLOW 域的实际投影结果均不含 P07/P13 线格式名（不透明键契约载体已按 design FE-6 登记放行）`, allProjectionLeaks.length === 0,
  allProjectionLeaks.join(' || '));

/* ⑥b 未投影域收口（design FE-6，验收 A6）：原 NEEDS_PROJECTION 的两个域
 *    （GET /api/view/chapters/:chapterKey 与 …/plan）已接线投影，登记表中不得再有 NEEDS_PROJECTION。 */
const needsProjectionLeft = UNPROJECTED_REGISTRY.filter(r => r.disposition === 'NEEDS_PROJECTION');
A.ok('未投影域收口：登记表零 NEEDS_PROJECTION（章节条目域 / 章节任务清单域已按视图字段白名单接线）',
  needsProjectionLeft.length === 0,
  needsProjectionLeft.map(r => r.route).join(' || '));
const wiredNewDomains = ['chapter', 'entry', 'task', 'plan'].map(d => domainRows.find(r => r.domain === d)).filter(Boolean);
A.ok('FE-6 新增四域（chapter/entry/task/plan）全部取得服务端样本且投影闭合（非 NO_SAMPLE / 非 DANGLING_ALLOW）',
  wiredNewDomains.length === 4 && wiredNewDomains.every(r => r.serverFieldCount > 0 && r.verdict !== 'NO_SAMPLE' && r.verdict !== 'DANGLING_ALLOW'),
  wiredNewDomains.map(r => `${r.domain}=${r.verdict}(${r.serverFieldCount}字段)`).join(', '));

/* ⑦ 未投影域的线格式名暴露（真实缺陷面）：登记完整 + 逐条定位到消费位置 */
const exposedWithSites = unprojectedExposure.filter(e => e.consumerSites.length > 0);
A.ok('未投影域的线格式名暴露可逐条定位到组件消费位置（暴露清单 + file:line 齐备）',
  unprojectedExposure.every(e => e.exposedWireNames.length > 0) && exposedWithSites.length > 0,
  `暴露域 ${unprojectedExposure.length} 个，其中 ${exposedWithSites.length} 个有组件消费点：` +
  exposedWithSites.map(e => `${e.route}[${e.exposedWireNames.join(',')}]→${e.consumerSites.slice(0, 2).map(s => `${s.file}:${s.line}`).join(',')}`).join(' || '));

/* ⑧ 全路由登记闭合：新增路由若未登记即判红 */
A.ok('全路由登记闭合：全部 /api/view/* 路由要么已投影、要么在未投影域登记表中显式登记', unregisteredRoutes.length === 0,
  unregisteredRoutes.join(' || '));

/* ⑨ 登记表的路由必须真实存在（防登记漂移） */
A.ok('未投影域登记表与投影域路由表中的路由均在服务端实际注册（无失效条目）',
  staleRegistry.length === 0 && staleDomainRoutes.length === 0,
  [...staleRegistry.map(r => r.route), ...staleDomainRoutes.map(([d, r]) => `${d}→${r}`)].join(' || '));

/* ⑩ 登记表三要素齐备：理由 + 处置 */
A.ok('未投影域登记表每条均登记了理由与处置结论', missingRegistryReason.length === 0 && missingRegistryDisposition.length === 0,
  [...missingRegistryReason.map(r => `${r.route}（缺 reason）`), ...missingRegistryDisposition.map(r => `${r.route}（缺 disposition）`)].join(' || '));

/* ⑪ 逐域核对表完备：每个 ALLOW 域都有核对行且有服务端实测样本 */
A.ok('逐域核对表完备：ALLOW 的每个数据域都有核对行（服务端实测字段/白名单/别名/投影结果/判定）',
  domainRows.length === allowDomains.length && domainRows.every(r => r.serverFieldCount > 0),
  domainRows.filter(r => !r.serverFieldCount).map(r => `${r.domain}（无服务端样本）`).join(' || '));

/* ⑫ 前提核对：ALIAS 域 ⊆ ALLOW 域 */
const aliasNotInAllow = aliasDomains.filter(d => !allowDomains.includes(d));
A.ok('前提核对：ALIAS 的每个域都在 ALLOW 中存在（别名域 ⊆ 白名单域）', aliasNotInAllow.length === 0,
  aliasNotInAllow.join(', '));

console.log(`INFO 域判定分布：${JSON.stringify(verdictCounts)}`);
console.log(`INFO 未投影域登记：${UNPROJECTED_REGISTRY.length} 条（其中 NEEDS_PROJECTION ${UNPROJECTED_REGISTRY.filter(r => r.disposition === 'NEEDS_PROJECTION').length} 条）`);
console.log(`INFO 未登记的 view 路由：${unregisteredRoutes.join(', ') || '（无）'}`);
console.log(`INFO 未投影域线格式名暴露：${unprojectedExposure.map(e => `${e.route}[${e.exposedWireNames.join(',')}]×${e.consumerSites.length}处`).join(' | ')}`);

A.finish();
