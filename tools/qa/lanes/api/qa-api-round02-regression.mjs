/* qa-api-round02-regression.mjs —— round-02 修复项在**当前工作树**的复验（防回归）
 *
 * round-02 已修并在 ledger 登记的 8 组修复，本脚本以当前工作树为准逐条复验：
 *   R1 `done` 必须是布尔且必填：/api/progress 与 /api/view/gates 两条写入口同口径
 *   R2 缺 `done` 不得静默清除既有门禁完成态（学习数据丢失）
 *   R3 `/api/view/logic/judge` 的 `submitted` 必须做类型校验，且校验失败不得落库
 *   R4 view 写路由错误码口径统一：关联键缺失/未知 → 404；类型错/枚举错/其它字段缺失 → 400
 *   R5 脱敏不再改写库名（`learnerProse` 保留 `Mathlib` / `ComplexToolkit`）
 *   R6 条目陈述不再被 `learnerText` 整段抹除
 *   R7 骨架注释行补齐 `lemma:` / `Chapters/` / `待回填`
 *   R8 参考解析 code 只净化注释行（代码行逐字保留）
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 运行：node qa-api-round02-regression.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, newLearner, loadYaml } from './_kit.mjs';

/* key8：与服务端 deriveTaskKey 同算法 */
const key8 = id => crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 8);

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-round02-regression] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const isComment = line => /^\s*--/.test(line);
const splitCode = s => { const ls = String(s ?? '').split('\n'); return { comment: ls.filter(isComment).join('\n'), code: ls.filter(l => !isComment(l)).join('\n') }; };

/* ---------------- 取一批合法的不透明键 / 标识符 ---------------- */
const outline = (await get('/api/view/outline', opt)).body || {};
const rawOutline = (await get('/api/outline', opt)).body || {};
let taskKey = null;
for (const seg of (outline.segments || [])) for (const ch of (seg.chapters || [])) for (const e of (ch.entries || [])) for (const t of (e.tasks || [])) if (!taskKey) taskKey = t.taskKey;
let scopeKey = null;
for (const c of (rawOutline.chapters || [])) {
  const u = (await get(`/api/view/units/${c.key}`, opt)).body || {};
  if (u.units?.length) { scopeKey = u.units[0].unitKey; break; }
}
const logicUnits = (await get('/api/view/logic/units', opt)).body || {};
const logicUnitId = logicUnits.units?.[0]?.unitId || null;
let exerciseId = null;
if (logicUnitId) {
  const ex = (await get(`/api/view/logic/units/${logicUnitId}/exercises`, opt)).body || {};
  exerciseId = ex.exercises?.[0]?.id || null;
}
console.log(`[键] taskKey=${taskKey} scopeKey=${scopeKey} logicUnitId=${logicUnitId} exerciseId=${exerciseId}`);

/* ---------------- R1 / R2：done 布尔与门禁完成态 ---------------- */
{
  const r1 = await post('/api/progress', { stepId: 'ch01-field-nonzero-01', done: 'false' }, opt);
  const r2 = await post('/api/view/progress', { taskKey, done: 'false' }, opt);
  A.ok('R1 `done` 非布尔一律 400（/api/progress 与 /api/view/progress 同口径）',
    r1.status === 400 && r2.status === 400,
    `progress=${r1.status} view/progress=${r2.status}`);

  /* 先建立门禁完成态，再用「缺 done」与「done 非法」探测是否被误清除 */
  const gOk = await post('/api/view/gates', { scopeKey, gate: 'read', done: true }, opt);
  const before = (await get('/api/view/gates', opt)).body || {};
  const gBad = await post('/api/view/gates', { scopeKey, gate: 'read', done: 'false' }, opt);
  const gMiss = await post('/api/view/gates', { scopeKey, gate: 'read' }, opt);
  const after = (await get('/api/view/gates', opt)).body || {};
  const key = `${scopeKey}::read`;
  A.ok('R1/R2 `/api/view/gates` 的 `done` 非布尔 / 缺字段一律 400，且不得清除既有门禁完成态',
    gOk.status === 200 && gBad.status === 400 && gMiss.status === 400 && !!before[key] && !!after[key],
    `建立=${gOk.status} 非法=${gBad.status} 缺失=${gMiss.status} 清除前=${!!before[key]} 清除后=${!!after[key]}`);
}

/* ---------------- R3：logic/judge 的 submitted 类型校验与不落库 ---------------- */
{
  const progBefore = (await get('/api/view/logic/progress', opt)).body || {};
  const bad = await post('/api/view/logic/judge', { unitId: logicUnitId, exerciseId, submitted: 42 }, opt);
  const progAfter = (await get('/api/view/logic/progress', opt)).body || {};
  A.ok('R3 `/api/view/logic/judge` 的 `submitted` 类型错 → 400，且不产生作答记录',
    bad.status === 400 && (progBefore.total ?? 0) === (progAfter.total ?? 0),
    `status=${bad.status} 作答数 ${progBefore.total}→${progAfter.total}`);
  const miss = await post('/api/view/logic/judge', { unitId: logicUnitId, exerciseId }, opt);
  A.ok('R3 `/api/view/logic/judge` 缺 `submitted` → 400',
    miss.status === 400, `status=${miss.status}`);
}

/* ---------------- R4：8 条 view 写路由的错误码口径 ---------------- */
{
  /* l2check 路由需要一个**带 L2 口径**的 taskKey（否则服务端直接回 supported:false 的 200，掩盖类型校验） */
  const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
  let l2TaskKey = null;
  for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = loadYaml(path.join(quizDir, f));
    for (const st of (doc?.steps || [])) if (st?.l2check && st.stepId) { l2TaskKey = 't-' + key8(st.stepId); break; }
    if (l2TaskKey) break;
  }
  const cases = [
    { route: '/api/view/progress', key: 'taskKey', val: taskKey, other: { done: 'x' } },
    { route: '/api/view/judge', key: 'taskKey', val: taskKey, other: { code: 42 } },
    { route: '/api/view/review', key: 'taskKey', val: taskKey, other: { code: 42 } },
    { route: '/api/view/answers', key: 'taskKey', val: taskKey, other: { layer: 7 } },
    { route: '/api/view/l2check', key: 'taskKey', val: l2TaskKey, other: { text: 42 } },
    { route: '/api/view/gates', key: 'scopeKey', val: scopeKey, other: { gate: 'nope', done: true } },
    { route: '/api/view/learnentry', key: null, val: null, other: { learningEntry: 'nope' } }
  ];
  const rows = [];
  for (const c of cases) {
    const base = c.key ? { [c.key]: c.val } : {};
    const empty = await post(c.route, {}, opt);
    const typeErr = c.key ? await post(c.route, { [c.key]: 123 }, opt) : null;
    const unknown = c.key ? await post(c.route, { [c.key]: 'zz-unknown-key-0000' }, opt) : null;
    const otherErr = await post(c.route, { ...base, ...c.other }, opt);
    rows.push({ route: c.route, empty: empty.status, typeErr: typeErr?.status ?? null, unknown: unknown?.status ?? null, otherErr: otherErr.status });
  }
  /* 契约（server/index.js:896-898 注释）：
       关联键（标识符）缺失或未知 → 404；关联键类型错 → 400；其它字段（枚举/类型/必填）缺失或错 → 400 */
  const badEmpty = rows.filter(r => r.empty !== (r.route === '/api/view/learnentry' ? 400 : 404));
  A.ok('R4a 八条 view 写路由：关联键缺失 → 404（learnentry 无关联键，枚举缺失 → 400）',
    badEmpty.length === 0,
    `不一致 ${badEmpty.length} 条：${badEmpty.map(r => `${r.route}→${r.empty}`).join(' ; ')}｜ 矩阵 ${JSON.stringify(rows)}`);
  const badUnknown = rows.filter(r => r.unknown !== null && r.unknown !== 404);
  A.ok('R4b 八条 view 写路由：关联键未知 → 404',
    badUnknown.length === 0,
    `不一致 ${badUnknown.length} 条：${badUnknown.map(r => `${r.route}→${r.unknown}`).join(' ; ')}`);
  const badType = rows.filter(r => r.typeErr !== null && r.typeErr !== 400);
  A.ok('R4c 八条 view 写路由：关联键**类型错** → 400（契约明示口径）',
    badType.length === 0,
    `不一致 ${badType.length} 条：${badType.map(r => `${r.route}→${r.typeErr}`).join(' ; ')}｜ 矩阵 ${JSON.stringify(rows)}`);
  const badOther = rows.filter(r => r.otherErr !== 400);
  A.ok('R4d 八条 view 写路由：其它字段（枚举/类型/必填）缺失或错 → 400',
    badOther.length === 0,
    `不一致 ${badOther.length} 条：${badOther.map(r => `${r.route}→${r.otherErr}`).join(' ; ')}｜ 矩阵 ${JSON.stringify(rows)}`);

  /* 错误体结构：4xx 一律 JSON 且含 error 字段 */
  const structBad = [];
  for (const c of cases) {
    for (const body of [{}, c.key ? { [c.key]: 123 } : { learningEntry: 'nope' }]) {
      const r = await post(c.route, body, opt);
      if (r.status >= 400 && (!r.isJson || typeof r.body?.error !== 'string' || !r.body.error.trim())) {
        structBad.push(`${c.route} status=${r.status} body=${r.txt.slice(0, 60)}`);
      }
    }
  }
  A.ok('R4 全部 4xx 响应体为 JSON 且含非空 `error` 字段（中性文案归一）',
    structBad.length === 0, `异常 ${structBad.length} 项：${structBad.slice(0, 3).join(' ; ')}`);
}

/* ---------------- R5：脱敏不再改写库名 ---------------- */
{
  const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
  const libRe = /\bMathlib\b|\bComplexToolkit\b/g;
  let checked = 0, lost = 0;
  const lostSamples = [];
  for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = loadYaml(path.join(quizDir, f));
    for (const st of (doc?.steps || [])) {
      if (!st?.stepId) continue;
      const tk = 't-' + key8(st.stepId);
      const served = (await get(`/api/view/quiz/${tk}`, opt)).body || {};
      for (const h of (st.holes || [])) {
        const srcN = (String(h.prompt || '').match(libRe) || []).length;
        if (!srcN) continue;
        checked++;
        const del = served.holes?.find(x => x.key === String(h.key))?.prompt;
        const delN = (String(del ?? '').match(libRe) || []).length;
        if (delN < srcN) { lost++; lostSamples.push({ sid: st.stepId, key: h.key, srcN, delN }); }
      }
    }
  }
  A.ok('R5 脱敏不再改写库名（下发题面中的 `Mathlib` / `ComplexToolkit` 计数不低于原文）',
    lost === 0, `检查 ${checked} 条，丢失 ${lost} 条：${lostSamples.slice(0, 3).map(x => `${x.sid}/${x.key}`).join(' ; ')}`);
}

/* ---------------- R6：条目陈述不再被整段抹除 ---------------- */
{
  const erased = [];
  let checked = 0;
  for (const c of (rawOutline.chapters || [])) {
    const raw = (await get(`/api/chapters/${c.key}`, opt)).body || {};
    const view = (await get(`/api/view/chapters/${c.key}`, opt)).body || {};
    if (view.availability === 'missing') continue;
    for (const e of (raw.entries || [])) {
      if (!e.statement) continue;
      checked++;
      const ve = (view.entries || []).find(x => x.entryKey === 'e-' + key8(e.id));
      if (ve && String(ve.statement || '') === '') erased.push({ ch: c.key, id: e.id, statement: e.statement });
    }
  }
  A.ok('R6 条目陈述不再被整段抹除（原文非空 ⇒ 下发非空）',
    erased.length === 0, `检查 ${checked} 条，被抹除 ${erased.length} 条：${erased.slice(0, 2).map(e => `${e.ch}/${e.id}`).join(' ; ')}`);
}

/* ---------------- R7 / R8：骨架注释行净化 + 参考解析 code 只净化注释行 ---------------- */
{
  const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
  const leakSk = [], leakRc = [], codeDiff = [];
  let skChecked = 0, rcChecked = 0;
  for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = loadYaml(path.join(quizDir, f));
    for (const st of (doc?.steps || [])) {
      if (!st?.stepId) continue;
      const tk = 't-' + key8(st.stepId);
      const served = (await get(`/api/view/quiz/${tk}`, opt)).body || {};
      const sc = splitCode(served.skeleton);
      skChecked++;
      if (/\blemma\s*:/i.test(sc.comment) || /Chapters\//.test(sc.comment) || /待回填/.test(sc.comment)) {
        leakSk.push({ sid: st.stepId, sample: sc.comment.split('\n').filter(l => /lemma\s*:|Chapters\/|待回填/i.test(l)).slice(0, 2) });
      }
      if (!st.reference?.code) continue;
      const rev = (await post(`/api/view/quiz/${tk}/reveal`, {}, opt)).body || {};
      if (!rev?.reference?.code) continue;
      rcChecked++;
      const srcC = splitCode(st.reference.code), delC = splitCode(rev.reference.code);
      if (delC.code !== srcC.code) codeDiff.push({ sid: st.stepId });
      const sc2 = splitCode(rev.reference.code);
      if (/\blemma\s*:/i.test(sc2.comment) || /Chapters\//.test(sc2.comment) || /待回填/.test(sc2.comment)) {
        leakRc.push({ sid: st.stepId, sample: sc2.comment.split('\n').filter(l => /lemma\s*:|Chapters\/|待回填/i.test(l)).slice(0, 2) });
      }
    }
  }
  A.ok('R7 骨架注释行零 `lemma:` / `Chapters/` / `待回填` 命中',
    leakSk.length === 0, `检查 ${skChecked} 条，泄漏 ${leakSk.length} 条：${JSON.stringify(leakSk.slice(0, 2))}`);
  A.ok('R8 参考解析 code 的代码行逐字保留（与原文完全一致）',
    codeDiff.length === 0, `检查 ${rcChecked} 条，代码行被改写 ${codeDiff.length} 条：${codeDiff.slice(0, 3).map(x => x.sid).join(' ; ')}`);
  A.ok('R8 参考解析 code 的注释行已净化（零 `lemma:` / `Chapters/` / `待回填` 命中）',
    leakRc.length === 0, `检查 ${rcChecked} 条，泄漏 ${leakRc.length} 条：${JSON.stringify(leakRc.slice(0, 2))}`);
}

dumpEvidence('qa-api-round02-regression.json', { generatedAt: new Date().toISOString(), base: BASE });
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-round02-regression.json')).replace(/\\/g, '/')}`);
A.finish();
