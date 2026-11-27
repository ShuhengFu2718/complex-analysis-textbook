/* qa-frontend-purify-twoface.mjs —— F-05：purify.js 两面化机制的边界
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「purify.js 两面化机制的边界」）：
 *   purify.js 把「视图字段名」与「线格式字段名」分成两面（ALLOW / ALIAS），本脚本核对
 *   这套两面化机制本身是否**完备、且两面不交叉**：
 *   ① **映射完备（无「视图有、线格式没有」的字段）**：
 *      ALLOW 中每个视图字段名都必须能从服务端响应取到 ——
 *      或以同名出现，或经 ALIAS 由某个线格式字段名改名而来。
 *      （判定取该域**全部样本的字段并集**：练习类字段按题型可选，单个样本不足为据。）
 *   ② **映射非空转**：ALIAS 登记的每个线格式字段名必须真实存在于服务端响应中，
 *      否则别名指向一个不存在的字段 ⇒ 映射是空转，视图侧恒为 undefined。
 *   ③ **同一线格式名不语义分叉**：一个线格式字段名在所有域必须映射到**同一个**视图字段名
 *      （分叉 ⇒ 前端改名时必漏改一处，视图层出现两个含义不同的同源字段）。
 *   ④ **两面不交叉**：线格式字段名不得出现在任何 ALLOW 列表里
 *      （否则同一个名字既可直读又可别名，白名单语义含混 —— purify.js 自述约束）。
 *   ⑤ **线格式名只登记在 ALIAS 表**：purify.js 文件内，线格式字段名只允许出现在 ALIAS 表内。
 *   ⑥ **已接线投影域的渲染数据上不直呼线格式名**：组件若在**已投影**的对象上按线格式名
 *      取值，投影后该名字已不存在 ⇒ 恒为 undefined ⇒ 静默功能失效。
 *      （只统计「该域的投影调用点所在文件」内的属性访问；请求契约与未接线域另行登记。）
 *
 *   事实来源：ALLOW/ALIAS 从 web/src/content/purify.js **运行时 import**（不复制常量），
 *   各域的真实字段集合从**运行中的服务端**实测（不手写清单）。
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');

/* ---------------- 载入 purify.js（运行时 import，不复制常量） ---------------- */
const purifyMod = await import(new URL(`file://${path.join(SRC, 'content', 'purify.js').replace(/\\/g, '/')}`).href);
const { ALLOW, ALIAS } = purifyMod;
console.log(`[qa-frontend-purify-twoface] ALLOW 域 ${Object.keys(ALLOW).length} 个，ALIAS 域 ${Object.keys(ALIAS).length} 个`);

/* ---------------- 各域的服务端实测样本（取字段并集） ---------------- */
let cookie = null;
async function get(p) {
  const headers = { cookie: cookie || '' };
  const r = await fetch(BASE + p, { headers });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
}
const post = async (p, b) => {
  const headers = { cookie: cookie || '', 'content-type': 'application/json' };
  const r = await fetch(BASE + p, { method: 'POST', headers, body: JSON.stringify(b) });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null) };
};
const keysOf = o => (o && typeof o === 'object' && !Array.isArray(o)) ? Object.keys(o) : [];

const outline = (await get('/api/view/outline')).body || {};
const chapters = (outline.segments || []).flatMap(s => s.chapters || []);
const chapterKey = chapters.find(c => c.chapterKey && c.chapterKey !== 'logic')?.chapterKey || 'ch01';
const unitListRes = (await get(`/api/view/units/${encodeURIComponent(chapterKey)}`)).body || {};
const unitKey = unitListRes.units?.[0]?.unitKey || null;
const unitDetail = unitKey ? (await get(`/api/view/units/${encodeURIComponent(chapterKey)}/${encodeURIComponent(unitKey)}`)).body || {} : {};
const logicUnits = (await get('/api/view/logic/units')).body || {};
const logicUnitId = logicUnits.units?.[0]?.unitId || null;

/* 练习：遍历全部单元的全部练习，取字段并集（字段按题型可选） */
const exerciseFields = new Set();
let logicExercises = [];
if (logicUnitId) {
  for (const u of logicUnits.units || []) {
    const ex = (await get(`/api/view/logic/units/${encodeURIComponent(u.unitId)}/exercises`)).body || {};
    for (const e of ex.exercises || []) {
      Object.keys(e).forEach(k => exerciseFields.add(k));
      if (!logicExercises.length) logicExercises = ex.exercises || [];
    }
  }
}
/* 判定结果 */
let judgeResult = null;
if (logicUnitId && logicExercises.length) {
  judgeResult = (await post('/api/view/logic/judge', {
    unitId: logicUnitId, exerciseId: logicExercises[0].id,
    submitted: logicExercises[0].options ? [logicExercises[0].options[0]] : []
  })).body || null;
}
/* 学习路径段（需先选定学习起点，否则 segments 为空） */
await post('/api/view/learnentry', { learningEntry: 'direct' });
const pathRes = (await get('/api/view/path')).body || {};
/* 可视化：在所有章的单元里找一个带可视化的（该域的线格式来源是 unitDetail.visualizations[]） */
let visualization = null;
for (const ch of chapters) {
  if (visualization) break;
  const ul = (await get(`/api/view/units/${encodeURIComponent(ch.chapterKey)}`)).body || {};
  for (const u of ul.units || []) {
    if (!u.hasVisualization) continue;
    const d = (await get(`/api/view/units/${encodeURIComponent(ch.chapterKey)}/${encodeURIComponent(u.unitKey)}`)).body || {};
    if (d.visualizations?.length) { visualization = d.visualizations[0]; break; }
  }
}

/* 各域的「服务端字段并集」 */
const DOMAIN_WIRE_FIELDS = {
  unitList: new Set(keysOf(unitListRes)),
  unit: new Set((unitListRes.units || []).flatMap(keysOf)),
  unitDetail: new Set(keysOf(unitDetail)),
  section: new Set((unitDetail.sections || []).flatMap(keysOf)),
  visualization: new Set(keysOf(visualization)),
  exercise: exerciseFields,
  judgeResult: new Set(keysOf(judgeResult)),
  logicUnit: new Set((logicUnits.units || []).flatMap(keysOf)),
  segment: new Set((pathRes.segments || []).flatMap(keysOf))
};
const DOMAIN_SAMPLE_COUNT = {
  unitList: 1, unit: (unitListRes.units || []).length, unitDetail: 1,
  section: (unitDetail.sections || []).length, visualization: visualization ? 1 : 0,
  exercise: logicExercises.length, judgeResult: judgeResult ? 1 : 0,
  logicUnit: (logicUnits.units || []).length, segment: (pathRes.segments || []).length
};

/* ---------------- ① 映射完备：ALLOW 每个视图字段都能从服务端取到 ----------------
 * ALIAS 在代码中是「视图字段名 → 线格式字段名」（project() 以 [view, wire] 解构），
 * 故「能否取到」= 服务端字段并集里有该**视图名**，或 ALIAS 把它映射自某个**线格式名**。 */
const unreachableAllow = [];
for (const [dom, allow] of Object.entries(ALLOW)) {
  const wire = DOMAIN_WIRE_FIELDS[dom];
  if (!wire || !wire.size) continue;                 /* 无样本 ⇒ 无法判定，跳过 */
  const map = ALIAS[dom] || {};
  for (const f of allow) {
    if (wire.has(f)) continue;                        /* 同名直取 */
    if (Object.keys(map).includes(f)) continue;       /* 经别名由线格式名提供 */
    unreachableAllow.push({ domain: dom, field: f, wireFields: [...wire].sort() });
  }
}

/* ---------------- ② 映射非空转：ALIAS 的线格式名必须真实存在 ---------------- */
const missingWireField = [];
for (const [dom, map] of Object.entries(ALIAS)) {
  const wire = DOMAIN_WIRE_FIELDS[dom];
  if (!wire || !wire.size) continue;
  for (const [view, wireName] of Object.entries(map)) {
    if (!wire.has(wireName)) missingWireField.push({ domain: dom, view, wire: wireName, wireFields: [...wire].sort() });
  }
}

/* ---------------- ③ 同一线格式名不语义分叉 ---------------- */
const wireToViews = new Map();
for (const [dom, map] of Object.entries(ALIAS)) {
  for (const [view, wireName] of Object.entries(map)) {
    if (!wireToViews.has(wireName)) wireToViews.set(wireName, new Map());
    wireToViews.get(wireName).set(view, (wireToViews.get(wireName).get(view) || []).concat(dom));
  }
}
const forkedWire = [...wireToViews.entries()]
  .filter(([, views]) => views.size > 1)
  .map(([wire, views]) => ({ wire, views: [...views].map(([v, doms]) => ({ view: v, domains: doms })) }));
/* 登记：同一线格式名在多个域各登记一次（映射一致，属预期；单点登记的可维护性差异仅记录） */
const multiDomainWire = [...wireToViews.entries()]
  .filter(([, views]) => views.size === 1 && [...views.values()][0].length > 1)
  .map(([wire, views]) => ({ wire, domains: [...views.values()][0] }));

/* ---------------- ④ 两面不交叉：线格式名不得出现在 ALLOW ---------------- */
const crossContained = [];
for (const wireName of wireToViews.keys()) {
  for (const [dom, allow] of Object.entries(ALLOW)) {
    if (allow.includes(wireName)) crossContained.push({ wire: wireName, domain: dom });
  }
}

/* ---------------- ⑤ 线格式名只登记在 ALIAS 表（purify.js 文件内） ----------------
 * 只看**代码**（去注释）：purify.js 头部注释里提到 unitId / taskKey / gradable 是**说明文字**
 * （「内部字段名一律不得出现在 ALLOW 中」），不是字段名登记，不算违规。 */
const purifySrcRaw = fs.readFileSync(path.join(SRC, 'content', 'purify.js'), 'utf8');
const purifySrc = purifySrcRaw
  .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))   /* 块注释 → 空格（保留行号） */
  .split('\n').map(ln => ln.replace(/\/\/.*$/, '')).join('\n');
const aliasStart = purifySrc.indexOf('export const ALIAS');
const aliasEnd = purifySrc.indexOf('};', aliasStart) + 2;
const outsideAlias = [];
for (const wireName of wireToViews.keys()) {
  const hits = [];
  /* 词边界匹配：gradable 不应命中 gradableCount（不同字段名） */
  const re = new RegExp(`(?<![\\w$])${wireName}(?![\\w$])`, 'g');
  let m;
  while ((m = re.exec(purifySrc)) !== null) {
    const idx = m.index;
    if (idx < aliasStart || idx >= aliasEnd) {
      hits.push(purifySrc.slice(Math.max(0, idx - 40), idx + 40).replace(/\s+/g, ' '));
    }
  }
  if (hits.length) outsideAlias.push({ wire: wireName, hits });
}

/* ---------------- ⑥ 已接线投影域的渲染数据上不直呼线格式名 ----------------
 * 找出每个域的投影调用点所在文件，只在这些文件里检查「按线格式名取属性」。 */
const projectCallSites = new Map();     /* domain → 文件列表 */
for (const f of walkSrc(SRC)) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/ALLOW\.([A-Za-z0-9_]+)/g)) {
    const dom = m[1];
    if (!projectCallSites.has(dom)) projectCallSites.set(dom, new Set());
    projectCallSites.get(dom).add(path.relative(REPO, f).replace(/\\/g, '/'));
  }
}
function walkSrc(dir, out = []) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walkSrc(p, out);
    else if (/\.(js|jsx)$/.test(n)) out.push(p);
  }
  return out;
}
const directWireOnProjected = [];
for (const [dom, map] of Object.entries(ALIAS)) {
  const files = projectCallSites.get(dom) || new Set();
  for (const relFile of files) {
    const abs = path.join(REPO, relFile);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    lines.forEach((ln, i) => {
      const code = ln.replace(/\/\/.*$/, '');
      for (const wireName of Object.values(map)) {
        /* 属性访问：.wireName（排除 ?. 与字符串字面量内） */
        if (new RegExp(`\\.${wireName}\\b`).test(code)) {
          directWireOnProjected.push({ domain: dom, wire: wireName, file: relFile, line: i + 1, text: ln.trim().slice(0, 110) });
        }
      }
    });
  }
}

/* ---------------- ⑦ 登记：线格式名在 purify.js 之外的出现（未接线域 / 请求契约） ------- */
const wireOutsidePurify = [];
for (const wireName of wireToViews.keys()) {
  for (const f of walkSrc(SRC)) {
    if (path.basename(f) === 'purify.js') continue;
    const relFile = path.relative(REPO, f).replace(/\\/g, '/');
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((ln, i) => {
      const code = ln.replace(/\/\/.*$/, '');
      if (new RegExp(`\\.${wireName}\\b`).test(code) || new RegExp(`\\b${wireName}\\s*[:,}]`).test(code)) {
        wireOutsidePurify.push({ wire: wireName, file: relFile, line: i + 1, text: ln.trim().slice(0, 110) });
      }
    });
  }
}

dumpEvidence('frontend-purify-twoface.json', {
  allowDomains: Object.keys(ALLOW),
  aliasDomains: Object.keys(ALIAS),
  aliasTable: ALIAS,
  domainWireFields: Object.fromEntries(Object.entries(DOMAIN_WIRE_FIELDS).map(([d, s]) => [d, [...s].sort()])),
  domainSampleCount: DOMAIN_SAMPLE_COUNT,
  unreachableAllow,
  missingWireField,
  forkedWire,
  multiDomainWire,
  crossContained,
  outsideAlias,
  directWireOnProjected,
  wireOutsidePurify
});

/* ---------------- 断言 ---------------- */

/* ① 映射完备 */
A.ok('ALLOW 中每个视图字段都能从服务端响应取到（无「视图有、线格式没有」的字段）', unreachableAllow.length === 0,
  unreachableAllow.map(x => `${x.domain}.${x.field}`).join(' || '));

/* ② 映射非空转 */
A.ok('ALIAS 的每个线格式字段名都真实存在于服务端响应中（映射非空转）', missingWireField.length === 0,
  missingWireField.map(x => `${x.domain}.${x.view}←${x.wire}`).join(' || '));

/* ③ 同一线格式名不语义分叉 */
A.ok('同一线格式字段名在所有域映射到同一视图字段名（无语义分叉）', forkedWire.length === 0,
  forkedWire.map(x => `${x.wire} → ${x.views.map(v => v.view).join(' & ')}`).join(' || '));

/* ④ 两面不交叉 */
A.ok('线格式字段名不出现在任何 ALLOW 列表中（两面不交叉）', crossContained.length === 0,
  crossContained.map(x => `${x.wire}∈${x.domain}`).join(' || '));

/* ⑤ 线格式名只登记在 ALIAS 表 */
A.ok('线格式字段名只出现在 purify.js 的 ALIAS 表内', outsideAlias.length === 0,
  outsideAlias.map(x => `${x.wire}@${x.hits[0]}`).join(' || '));

/* ⑥ 已投影对象上不直呼线格式名 */
A.ok('已接线投影域的渲染数据上不按线格式字段名取值', directWireOnProjected.length === 0,
  directWireOnProjected.map(x => `${x.file}:${x.line} .${x.wire}`).join(' || '));

console.log(`INFO 各域样本数：${Object.entries(DOMAIN_SAMPLE_COUNT).map(([d, n]) => `${d}=${n}`).join(' ')}`);
console.log(`INFO 线格式名：${[...wireToViews.keys()].join(', ')}；跨域登记 ${multiDomainWire.length} 个（映射一致）`);
console.log(`INFO 线格式名在 purify.js 之外出现 ${wireOutsidePurify.length} 处（请求契约 / 未接线域，登记备查）`);

A.finish();
