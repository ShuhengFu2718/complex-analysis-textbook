/* qa-e2e-view-forbidden.mjs —— e2e：视图化接口「零内部标识」的**接口级通用断言**（★ E-01）
 *
 * 目的（针对 round-01 的长期漏检根因）：
 *   round-01 的 QA-01-e2e-001（题库题干泄露内部标识）之所以长期未被发现，
 *   根因是**断言按「人工挑中的几个接口」写**：verify-v15/v16 的 FORBIDDEN 扫描只覆盖
 *   learnentry / units / outline / chapters / bookmarks / notes / progress 七个响应，
 *   `/api/view/quiz/:taskKey`、`/api/view/logic/*`、`/api/view/path`、
 *   `/api/view/visualizations`、`/api/view/answers`、`/api/view/gates` **从未被扫过**。
 *   本脚本把断言改成**接口级通用断言**：
 *
 *   ① 路由清单**从被测服务端源码自动发现**（解析 server/index.js 的 app.get/post/delete 注册），
 *      新增一个 /api/view/* 路由会自动纳入；脚本没为它准备「活体样本」时直接判 FAIL
 *      （逼脚本跟进）⇒ **杜绝长期漏检**；
 *   ② 对**每一个** /api/view/* 路由跑**同一份**禁止清单，分四个「面」分别判定：
 *        面A 原文（与 verify-v15/16 的 FORBIDDEN 同源，保持与既有门禁逐字可比）
 *        面B 字段名（接口字段名面：词表 codeExempt 规则视为工程面豁免，其余判违规）
 *        面C 值（内容层门禁词表 purity-lexicon.js 的 P 规则，可见文案面，逐值判定）
 *        面D 内部标识取值（`\b<ns>-u\d{2}\b` 形态的内部单元标识值，词表 P01 只覆盖 ch\\d{2} 命名空间）
 *   ③ 参数化路由**扫全部自然实例**（全部章 / 全部 151 个带题库关卡 / 全部教材单元），
 *      不止抽一个样本；
 *   ④ 命中必须**逐条**落在显式白名单里，白名单带**作用范围**与**理由**；
 *      白名单条目登记了却没命中 → 判 FAIL（防白名单腐化）。
 *
 * 判定口径（详见报告「断言口径修正」）：
 *   · 词表以仓库 `web/src/content/purity-lexicon.js`（P01–P13）为单一事实源；
 *     verify-v15/v16 的内联 FORBIDDEN 是它的**子集 + 若干接口字段名项**（unitId / slotKey / entryId），
 *     本脚本两者都跑（面A 用 verify 口径、面B/C/D 用词表口径），保证与既有门禁可比又不漏。
 *   · 面B（字段名）：词表标 codeExempt 的规则（unitId / slotKey / entryRefs / supportLayers /
 *     gradable / chapterKey / entryId / taskKey / unitKey / entryKey / scopeKey）属**代码标识符面**，
 *     按词表自身的两面模型豁免；但**取值**仍受面C/面D 约束。
 *
 * 只测不改：不启停服务；内容根只读。
 * 运行：node qa-e2e-view-forbidden.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-view-forbidden.json');
console.log(`[qa-e2e-view-forbidden] 端点：${BASE}｜仓库：${REPO}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

/* ================================================================
 * 1. 禁止清单
 * ================================================================ */

/* 1a. verify-v15/v16 内联 FORBIDDEN（面A 原文口径，与既有门禁逐字可比） */
const FORBIDDEN_VERIFY = [
  /ch\d{2}-[a-z0-9-]+-u\d{2}/i, /\bch\d{2}-[a-z0-9-]{3,}\b/i, /stepId/, /step id/i,
  /proof-ir/, /quiz-bank/, /\.qmd/, /Mathlib/, /ComplexToolkit/, /text_anchor/, /textAnchor/,
  /exit_check/, /unitId/, /slotKey/, /entryId/, /chapter-tasks/
];

/* 1b. 内容层门禁词表（面C 值口径，仓库单一事实源） */
const lexiconPath = path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'purity-lexicon.js');
let PURITY_RULES = [];
if (fs.existsSync(lexiconPath)) {
  const mod = await import(pathToFileURL(lexiconPath).href);
  PURITY_RULES = mod.PURITY_RULES || [];
}
A.ok('内容层门禁词表可加载（purity-lexicon.js）', PURITY_RULES.length > 0, `规则数=${PURITY_RULES.length}`);

/* 1c. 内部单元标识的**取值**形态（面D；词表 P01 只覆盖 ch\\d{2} 命名空间，此处补齐 logic 命名空间） */
const UNIT_ID_VALUE = /\b[a-z][a-z0-9]*-u\d{2}\b/i;

/* 1d. 「代码标识符面」豁免（P03 里的 Lean 命名空间/关键字）
 *   依据 `web/src/content/purity-lexicon.js` 自身的两面模型：
 *   「代码标识符面：出现在代码标识符、接口字段名、对象键位置 —— 属工程侧，不构成违规」。
 *   骨架（skeleton）是学习者要编辑的 **Lean 源码**：其代码行里的 `ComplexToolkit` / `Mathlib`
 *   是编译必需的命名空间、`lemma:` / `sorry` 是 Lean 关键字，删掉即破坏判卷
 *   （服务端 `view-projector.js:139-144` 明确「代码行逐字保留」）。
 *   故：骨架的**代码行**豁免这四个模式；骨架的**注释行**（以 -- 开头，是给学习者读的散文）
 *   与其余一切面向学习者的文本，一律按可见文案面全量判定。
 *   —— 这不是「放宽断言」，而是把词表自己声明的两面模型落实到字段级；依据见报告「断言口径修正」。*/
const CODE_FACE_EXEMPT = [
  /ComplexToolkit/g, /\bMathlib\b/g, /\blemma\s*:/gi, /\bsorry\b/g
];
const isCommentLine = ln => /^\s*--/.test(ln);
/** 对 Lean 源码按行判定：注释行走全量词表，代码行走「代码标识符面」豁免后的词表 */
function scanLeanSource(value) {
  const hits = [];
  for (const rule of PURITY_RULES) {
    for (const re of rule.patterns) {
      const isCodeFace = CODE_FACE_EXEMPT.some(p => p.source === re.source);
      value.split('\n').forEach((ln, i) => {
        if (isCodeFace && !isCommentLine(ln)) return;   /* 代码行：Lean 标识符面，豁免 */
        const mm = ln.match(re);
        if (mm) hits.push({ rule: rule.id, desc: rule.desc, hit: mm[0], line: i, lineKind: isCommentLine(ln) ? '注释行' : '代码行' });
      });
    }
  }
  return hits;
}
/** Lean 源码里「代码行」上属于代码标识符面的片段 —— 面A 原文扫描时先掩掉，
 *  避免同一个字符串在面A（原文）与面C（值）给出互相矛盾的结论。 */
function maskLeanCodeFace(value) {
  return value.split('\n').map(ln => {
    if (isCommentLine(ln)) return ln;
    let out = ln;
    for (const re of CODE_FACE_EXEMPT) out = out.replace(re, '');
    return out;
  }).join('\n');
}

/* ================================================================
 * 2. 白名单登记（产品自有键 / 线格式字段名，带作用范围与理由）
 * ================================================================ */
const WHITELIST = [
  {
    id: 'WL-01',
    pattern: /unitId/,
    planes: ['A', 'B'],
    scope: 'logic',
    reason: '逻辑入门段的线格式字段名：前端 api.js 的 logicExercises/logicJudge 以 unitId 作路径与入参，'
      + 'purify.js ALIAS.logicUnit 显式把它改名为视图字段 id（属词表 P07 的代码标识符面，codeExempt）。'
      + '**只豁免字段名**：其取值（内部单元标识 logic-uNN）由面D 单独判违规。'
  },
  {
    id: 'WL-02',
    pattern: /slotKey/,
    planes: ['A', 'B'],
    scope: 'quiz',
    reason: '题库槽位键：学习者作答须回传 blanks[].slotKey（server/index.js 的 answers 写入口按 '
      + 'taskKey::layer::slotKey 组键），属产品契约字段（词表 P07 codeExempt）。'
      + 'verify-v15 的 FORBIDDEN 含 slotKey 但只扫不含该键的接口，套到题库接口属口径错配（round-01 已记录）。'
  },
  {
    id: 'WL-03',
    pattern: /distractors/,
    planes: ['A', 'B'],
    scope: 'chapters',
    reason: '常见错误（错误选项）列表：**内容本身是面向学习者的可见文案**（值已脱敏，无内部术语），'
      + '但字段名沿用了 proof-ir 的内部元数据名「distractors」（词表 P05 把它列为禁止词）。'
      + '前端 web/src/components/TaskCard.jsx:68,169 直接读 step.distractors 渲染「常见错误」。'
      + '**本条只豁免字段名，不豁免取值**：取值仍走面C 全量判定。'
      + '注意：QA-01-frontend-007 已登记同一现象（DEFERRED / U-011），本条为**接口级通用断言下的复现**，'
      + '不新增缺陷条目，仅补白名单理由以免误报。'
  }
];
const wlUsed = new Set();

function whitelistHit(text, plane, routeKey) {
  for (const w of WHITELIST) {
    if (!w.planes.includes(plane)) continue;
    if (!w.pattern.test(text)) continue;
    const inScope = w.scope === 'logic'
      ? routeKey.startsWith('/api/view/logic')
      : w.scope === 'quiz'
        ? (routeKey.startsWith('/api/view/quiz') || routeKey.startsWith('/api/view/answers'))
        : w.scope === 'chapters'
          ? (routeKey.startsWith('/api/view/chapters') || routeKey.startsWith('/api/view/outline'))
          : true;
    if (!inScope) continue;
    wlUsed.add(w.id);
    return w;
  }
  return null;
}

/* ================================================================
 * 3. 路由发现：从被测服务端源码解析 /api/view/* 注册
 * ================================================================ */
const serverIndex = path.join(LANE_ROOT, 'server', 'index.js');
A.ok('被测服务端源码可读（用于路由发现）', fs.existsSync(serverIndex), serverIndex);
const src = fs.existsSync(serverIndex) ? fs.readFileSync(serverIndex, 'utf8') : '';
const discovered = [];
const routeRe = /app\.(get|post|delete|put|patch)\(\s*'(\/api\/view\/[^']+)'/g;
let m;
while ((m = routeRe.exec(src)) !== null) discovered.push({ method: m[1].toUpperCase(), route: m[2] });
A.ok('从服务端源码发现 /api/view/* 路由（>0 条）', discovered.length > 0, `发现 ${discovered.length} 条`);

/* ================================================================
 * 4. 活体样本
 * ================================================================ */
const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 400) });
  return r;
}
const get = p => call('GET', p);
const post = (p, b) => call('POST', p, b);
const del = p => call('DELETE', p);

const outline = await get('/api/view/outline');
const chapters = (outline.json?.segments || []).flatMap(s => s.chapters || []);
const chKeys = chapters.map(c => c.chapterKey);
const ch01 = chKeys[0] || 'ch01';

const unitsOfCh01 = (await get(`/api/view/units/${ch01}`)).json?.units || [];
const unitKey = unitsOfCh01[0]?.unitKey || null;

const planCh01 = (await get(`/api/view/chapters/${ch01}/plan`)).json;
const quizTask = (planCh01?.proofTasks || []).find(t => t.hasQuiz) || (planCh01?.proofTasks || [])[0];
const taskKey = quizTask?.taskKey || null;
const quizBody = taskKey ? (await get(`/api/view/quiz/${taskKey}`)).json : null;
const blank = (quizBody?.blanks || [])[0] || null;
const hole = (quizBody?.holes || [])[0] || null;

const logicUnits = (await get('/api/view/logic/units')).json?.units || [];
const logicUnitId = logicUnits[0]?.unitId || null;
const logicExercises = logicUnitId
  ? (await get(`/api/view/logic/units/${logicUnitId}/exercises`)).json?.exercises || []
  : [];
const logicExercise = logicExercises.find(e => e.gradable !== false) || logicExercises[0] || null;

const entryKey = chapters.flatMap(c => c.entries || [])[0]?.entryKey || null;

const noteRes = await post('/api/view/notes', { taskKey, text: '接口级扫描用笔记' });
const noteId = noteRes.json?.id || null;

A.ok('活体样本齐备（单元键/任务键/逻辑单元/笔记）',
  !!unitKey && !!taskKey && !!logicUnitId && !!noteId,
  `unitKey=${unitKey} taskKey=${taskKey} logicUnitId=${logicUnitId} noteId=${noteId}`);

const JUDGE_CODE = 'example : True := by\n  ring_nope_e2e_probe';   /* 固定串 → 服务端结果缓存可命中 */
const BODIES = {
  '/api/view/progress': { taskKey, done: true },
  '/api/view/judge': { taskKey, code: JUDGE_CODE },
  '/api/view/review': { taskKey, code: JUDGE_CODE },
  '/api/view/answers': { taskKey, layer: blank?.layer || 'L1', slotKey: blank?.slotKey || 'l1', text: '接口级扫描作答' },
  '/api/view/l2check': { taskKey, text: '先分解再展开最后闭合' },
  '/api/view/learnentry': { learningEntry: 'logic' },
  '/api/view/logic/judge': { unitId: logicUnitId, exerciseId: logicExercise?.id, submitted: [] },
  '/api/view/bookmarks': { entryKey },
  '/api/view/notes': { taskKey, text: '接口级扫描用笔记' },
  '/api/view/gates': { scopeKey: unitKey, gate: 'read', done: true },
  '/api/view/quiz/:taskKey/reveal': {}
};

/* ================================================================
 * 5. 扫描实现
 * ================================================================ */
function collectStrings(v, pathStr, out) {
  if (typeof v === 'string') { out.push({ path: pathStr, value: v }); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => collectStrings(x, `${pathStr}[${i}]`, out)); return; }
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collectStrings(x, `${pathStr}.${k}`, out);
}
/* schema 字段名（排除不透明键构成的动态 map key） */
const OPAQUE_KEY = /^[tesu]-[0-9a-f]{8}(::[^:]*)*$/;
function collectSchemaKeys(v, out = new Set(), d = 0) {
  if (d > 12) return out;
  if (Array.isArray(v)) { for (const x of v) collectSchemaKeys(x, out, d + 1); }
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) { if (!OPAQUE_KEY.test(k)) out.add(k); collectSchemaKeys(x, out, d + 1); }
  }
  return out;
}
function scanVerify(text) {
  const hits = [];
  for (const re of FORBIDDEN_VERIFY) { const mm = String(text).match(re); if (mm) hits.push({ re: String(re), hit: mm[0] }); }
  return hits;
}
function scanLexiconValue(value) {
  const hits = [];
  for (const rule of PURITY_RULES) {
    for (const re of rule.patterns) {
      const mm = String(value).match(re);
      if (mm) hits.push({ rule: rule.id, desc: rule.desc, hit: mm[0] });
    }
  }
  return hits;
}

/** 对一次响应做四面扫描；返回未豁免命中列表 */
function scanResponse(res, routeKey) {
  const unexplained = [];
  const strs = [];
  collectStrings(res.json, '', strs);
  const LEAN_SOURCE_FIELDS = new Set(['.skeleton']);

  /* 面A：原文（与 verify-v15/v16 同源口径）。
     Lean 源码字段的「代码行」先掩掉代码标识符面片段（与面C 同一口径），
     避免同一字符串在两个面给出互相矛盾的结论。 */
  let rawText = res.text;
  for (const s of strs) {
    if (!LEAN_SOURCE_FIELDS.has(s.path)) continue;
    const masked = maskLeanCodeFace(s.value);
    if (masked === s.value) continue;
    /* 响应体是 JSON 文本：按 JSON 转义后的形态做替换（换行是 \n 两个字符，不是真换行） */
    const esc = JSON.stringify(s.value).slice(1, -1);
    const escMasked = JSON.stringify(masked).slice(1, -1);
    if (esc !== escMasked) rawText = rawText.split(esc).join(escMasked);
  }
  for (const h of scanVerify(rawText)) {
    const w = whitelistHit(h.hit, 'A', routeKey);
    if (w) continue;
    unexplained.push({ plane: 'A原文', ...h });
  }
  /* 面B：字段名（词表非 codeExempt 规则） */
  for (const fn of collectSchemaKeys(res.json)) {
    for (const rule of PURITY_RULES) {
      if (rule.codeExempt) continue;
      for (const re of rule.patterns) {
        const mm = fn.match(re);
        if (!mm) continue;
        const w = whitelistHit(fn, 'B', routeKey);
        if (w) continue;
        unexplained.push({ plane: 'B字段名', rule: rule.id, desc: rule.desc, hit: mm[0], field: fn });
      }
    }
  }
  /* 面C：值（词表全规则；Lean 源码字段按行分「注释行/代码行」两口径） */
  for (const s of strs) {
    const hits = LEAN_SOURCE_FIELDS.has(s.path) ? scanLeanSource(s.value) : scanLexiconValue(s.value);
    for (const h of hits) {
      const w = whitelistHit(h.hit, 'C', routeKey);
      if (w) continue;
      unexplained.push({ plane: 'C值', ...h, path: s.path, value: String(s.value).slice(0, 160) });
    }
  }
  /* 面D：内部单元标识取值 */
  for (const s of strs) {
    const um = String(s.value).match(UNIT_ID_VALUE);
    if (!um) continue;
    unexplained.push({ plane: 'D标识值', rule: 'P01+', desc: '内部单元标识取值', hit: um[0], path: s.path, value: String(s.value).slice(0, 160) });
  }
  return { unexplained, strs };
}

/* ================================================================
 * 6. 逐路由扫描（含参数化路由的全实例扫描）
 * ================================================================ */
const scanResults = [];
let totalHits = 0, whitelisted = 0;

/** 记录一次扫描的未豁免命中，按「路由 + 面 + 命中串」聚合计数 */
const hitTally = new Map();
function tally(routeKey, hits) {
  for (const h of hits) {
    const k = `${routeKey} | ${h.plane} | ${h.rule || h.re} | ${h.hit}`;
    const cur = hitTally.get(k) || { route: routeKey, plane: h.plane, rule: h.rule || h.re, hit: h.hit, count: 0, samplePath: h.path || h.field || '', sampleValue: h.value || '' };
    cur.count++;
    hitTally.set(k, cur);
  }
  totalHits += hits.length;
}

async function scanOne(method, route, p, body, tag) {
  const res = await call(method, p, body);
  const { unexplained } = scanResponse(res, route);
  whitelisted += (scanVerify(res.text).length) - unexplained.filter(u => u.plane === 'A原文').length;
  tally(route, unexplained);
  scanResults.push({ method, route, path: p, status: res.status, tag, unexplained });
  return res;
}

for (const d of discovered) {
  const body = d.method === 'POST' ? BODIES[d.route] : undefined;
  if (d.method === 'POST' && body === undefined) {
    A.ok(`路由有活体样本（${d.method} ${d.route}）`, false,
      '脚本未为该路由准备请求体 —— 新增视图路由须同步补样本（这是接口级通用断言的核心防漏机制）');
    continue;
  }

  /* 参数化路由：扫全部自然实例 */
  if (d.route === '/api/view/chapters/:chapterKey') {
    for (const ck of chKeys) await scanOne(d.method, d.route, `/api/view/chapters/${ck}`, body, `chapter:${ck}`);
    continue;
  }
  if (d.route === '/api/view/chapters/:chapterKey/plan') {
    for (const ck of chKeys) await scanOne(d.method, d.route, `/api/view/chapters/${ck}/plan`, body, `chapter:${ck}`);
    continue;
  }
  if (d.route === '/api/view/units/:chapterKey') {
    for (const ck of chKeys) await scanOne(d.method, d.route, `/api/view/units/${ck}`, body, `chapter:${ck}`);
    continue;
  }
  if (d.route === '/api/view/units/:chapterKey/:unitKey') {
    for (const ck of chKeys) {
      const us = (await get(`/api/view/units/${ck}`)).json?.units || [];
      for (const u of us) await scanOne(d.method, d.route, `/api/view/units/${ck}/${u.unitKey}`, body, `unit:${u.unitKey}`);
    }
    continue;
  }
  if (d.route === '/api/view/quiz/:taskKey') {
    /* 全部带题库的关卡（不只是抽一个样本） */
    let n = 0;
    for (const ck of chKeys) {
      const plan = (await get(`/api/view/chapters/${ck}/plan`)).json;
      for (const t of (plan?.proofTasks || [])) {
        if (!t.hasQuiz) continue;
        await scanOne(d.method, d.route, `/api/view/quiz/${t.taskKey}`, body, `quiz:${t.taskKey}`);
        n++;
      }
    }
    A.ok('题库路由扫描覆盖全部带题库关卡（>=100）', n >= 100, `n=${n}`);
    continue;
  }
  if (d.route === '/api/view/quiz/:taskKey/reveal') {
    /* 抽样 12 个关卡的 reveal（参考解析面） */
    let n = 0;
    for (const ck of chKeys) {
      const plan = (await get(`/api/view/chapters/${ck}/plan`)).json;
      for (const t of (plan?.proofTasks || [])) {
        if (!t.hasQuiz || n >= 12) continue;
        await scanOne(d.method, d.route, `/api/view/quiz/${t.taskKey}/reveal`, body, `reveal:${t.taskKey}`);
        n++;
      }
    }
    continue;
  }
  if (d.route === '/api/view/logic/units/:unitId/exercises') {
    for (const u of logicUnits) {
      await scanOne(d.method, d.route, `/api/view/logic/units/${u.unitId}/exercises`, body, `logicUnit:${u.unitId}`);
    }
    continue;
  }
  if (d.route.includes(':id')) {
    await scanOne(d.method, d.route, d.route.replace(':id', noteId), body, 'note');
    continue;
  }

  /* 无参数路由 */
  const p = d.route.replace(/:chapterKey/g, ch01).replace(/:unitKey/g, unitKey)
    .replace(/:taskKey/g, taskKey).replace(/:unitId/g, logicUnitId);
  await scanOne(d.method, d.route, p, body, 'single');
}

/* ================================================================
 * 7. 汇总判定
 * ================================================================ */
const tallyList = [...hitTally.values()].sort((a, b) => b.count - a.count);
for (const t of tallyList) {
  A.ok(`零内部标识（${t.route}｜面${t.plane}｜${t.rule}→${t.hit}）`, false,
    `命中 ${t.count} 次，样例 ${t.samplePath} ${String(t.sampleValue).slice(0, 100)}`);
}
if (!tallyList.length) {
  A.ok('全部 /api/view/* 路由零内部标识（四面扫描）', true, `扫描 ${scanResults.length} 次响应`);
}

/* 路由覆盖率：每个被发现的路由都必须真的被扫到 */
const scannedRoutes = new Set(scanResults.map(r => `${r.method} ${r.route}`));
const uncovered = discovered.filter(d => !scannedRoutes.has(`${d.method} ${d.route}`));
A.ok('全部被发现的 /api/view/* 路由都被实际扫描（无跳过）', uncovered.length === 0,
  uncovered.map(d => `${d.method} ${d.route}`).join(' | '));

/* 白名单卫生：登记了却没命中的条目判 FAIL */
for (const w of WHITELIST) {
  A.ok(`白名单条目均被实际命中（${w.id}）`, wlUsed.has(w.id), `未被命中：${w.id} ${w.pattern}`);
}

const evidence = rec.flush({
  learnerId,
  discoveredRoutes: discovered.map(d => `${d.method} ${d.route}`),
  scannedResponses: scanResults.length,
  hitTally: tallyList,
  whitelist: WHITELIST.map(w => ({ id: w.id, pattern: String(w.pattern), planes: w.planes, scope: w.scope, reason: w.reason, used: wlUsed.has(w.id) })),
  totals: { routes: discovered.length, responsesScanned: scanResults.length, unexplainedHits: totalHits }
});
console.log(`\n证据：${evidence}`);
console.log(`路由=${discovered.length} 扫描响应=${scanResults.length} 未豁免命中=${totalHits}`);
A.finish();
