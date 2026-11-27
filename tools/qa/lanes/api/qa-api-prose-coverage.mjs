/* qa-api-prose-coverage.mjs —— N-01 下发层脱敏覆盖面 + N-03 服务端下发层 vs 内容层门禁的差集
 *
 * 覆盖点：
 *   ① N-01：穷举所有面向学习者的下发字段，逐个判定是否经过净化（learnerProse / learnerText /
 *      learnerSkeleton / learnerReference / stripLibNames / 无），产出「未覆盖清单」；
 *   ② N-01：下发体内是否仍出现内部术语（词表口径与内容层门禁一致）、内部标识（stepId/entryId）、
 *      答案与判定口径字段；
 *   ③ N-03：内容层门禁（tools/verify-purity.mjs 的内容扫描面）检出的违规，按
 *      「靠下发层已消除 / 必须改内容 / 不下发」三分类给出明确清单与计数。
 *      复刻扫描与官方门禁同口径应用 EXEMPT_FACES 答案面豁免（U-008/U-014，round-06 同步），
 *      并对拍两边的「违规数 + 豁免数」。
 *
 * 只测不改：内容根只读；不启停泳道服务。
 * 运行：node qa-api-prose-coverage.mjs
 *   基址：C5_BASE_URL 环境变量（默认由 _ctx.mjs 解析）
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  scanText, PURITY_RULES, loadYaml, projector, get, post, newLearner,
  collectStrings, collectKeys, normPath, contentPath, listFiles
} from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-prose-coverage] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const { learnerProse, learnerText, learnerSkeleton, stripLibNames } = projector;
/* EXEMPT_FACES：答案面豁免登记（U-008/U-014，round-06 前由 C2-2 落地进词表）。
 * 复刻扫描必须与官方门禁（verify-purity.mjs）同口径：命中落在豁免面不计违规、豁免计数如实上报。
 * （round-06 修复：此前复刻不过滤豁免面，且官方 0 违规时输出不含「检出 N 处」⇒ 对拍断言假红。） */
const { EXEMPT_FACES = [] } = await import(
  `file://${path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'purity-lexicon.js').replace(/\\/g, '/')}`
);
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);

/* ================================================================
 * 0. 内容根只读加载（与被测服务同一份 YAML 解析器 / 同一份题库与单元加载器）
 * ================================================================ */
const topYaml = dir => {
  const d = contentPath(...dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.yaml')).sort().map(f => path.join(d, f));
};

/* proof-ir：章 → 条目 → 步骤（与服务端 loadCourse 同构） */
const proofChapters = [];
for (const f of topYaml(['03_步骤元数据', 'proof-ir'])) {
  let y = null;
  try { y = loadYaml(f); } catch { continue; }
  if (!y) continue;
  proofChapters.push({
    file: f, key: y.chapter_key || y.chapterKey, title: y.title,
    entries: (y.theorems || []).map(t => ({
      id: t.id, name: t.name || null, statement: t.statement || '', source: t.source || '',
      exitCheck: t.exit_check || t.exitCheck || null, layers: t.layers || null,
      steps: (t.steps || []).map(s => ({
        id: s.id, intent: s.intent || '', hints: s.hints || [], distractors: s.distractors || [], layers: s.layers || null
      }))
    }))
  });
}
const stepById = new Map();
const entryById = new Map();
for (const c of proofChapters) for (const e of c.entries) {
  entryById.set(e.id, { ...e, chapterKey: c.key });
  for (const s of e.steps) stepById.set(s.id, { ...s, entryId: e.id, chapterKey: c.key, entry: e });
}
const taskKeyToStepId = new Map([...stepById.keys()].map(id => ['t-' + key8(id), id]));
const entryKeyToEntryId = new Map([...entryById.keys()].map(id => ['e-' + key8(id), id]));

/* quiz-bank：走服务端同一份加载器（含其校验口径） */
const quizMod = await import(`file://${path.join(LANE_ROOT, 'server', 'quiz.js').replace(/\\/g, '/')}`);
quizMod.initQuiz({ dir: contentPath('03_步骤元数据', 'quiz-bank'), allStepIds: () => new Set(stepById.keys()) });
const rawQuiz = stepId => quizMod.getQuiz(stepId) || null;

/* 教材单元：走服务端同一份加载器 */
const unitsMod = await import(`file://${path.join(LANE_ROOT, 'server', 'units.js').replace(/\\/g, '/')}`);

/* chapter-tasks */
const chapterTasks = new Map();
for (const f of topYaml(['03_步骤元数据', 'chapter-tasks'])) {
  let doc = null;
  try { doc = loadYaml(f); } catch { continue; }
  chapterTasks.set(path.basename(f, '.yaml'), doc || {});
}

/* ================================================================
 * 1. 拉取全部面向学习者的下发面，并记录「字段 → 净化函数 → 原始值 → 下发值」
 * ================================================================ */
const deliveries = [];
const record = (area, route, jsonPath, sanitizer, raw, served) => {
  deliveries.push({
    area, route, jsonPath, sanitizer,
    raw: raw === null || raw === undefined ? null : String(raw),
    served: served === null || served === undefined ? null : String(served)
  });
};
const routeHits = [];
const allResponseStrings = [];
const scanRoute = (route, body) => {
  for (const s of collectStrings(body, '')) {
    allResponseStrings.push({ route, path: s.path, value: s.value });
    const h = scanText(s.value);
    if (h.length) routeHits.push({ route, path: s.path, value: s.value, rules: h.map(x => `${x.ruleId}[${x.desc}]→${x.matches.join('/')}`) });
  }
};

/* 1.1 /api/view/outline */
const outlineRes = await get('/api/view/outline', opt);
scanRoute('/api/view/outline', outlineRes.body);
const allChapters = (outlineRes.body?.segments || []).flatMap(s => s.chapters || []);
for (const ch of allChapters) {
  const rawCh = proofChapters.find(c => c.key === ch.chapterKey);
  record('outline', '/api/view/outline', 'chapters[].title', 'none', rawCh?.title, ch.title);
  for (const e of (ch.entries || [])) {
    const rawE = entryById.get(entryKeyToEntryId.get(e.entryKey)) || null;
    record('outline', '/api/view/outline', 'entries[].name', 'none', rawE?.name, e.name);
  }
}

/* 1.2 /api/view/chapters/:key */
const chapterDetail = new Map();
for (const ch of allChapters) {
  const route = `/api/view/chapters/${ch.chapterKey}`;
  const res = await get(route, opt);
  scanRoute(route, res.body);
  chapterDetail.set(ch.chapterKey, res.body);
  for (const e of (res.body?.entries || [])) {
    const rawE = entryById.get(entryKeyToEntryId.get(e.entryKey)) || null;
    record('chapter', route, 'entries[].name', 'none', rawE?.name, e.name);
    record('chapter', route, 'entries[].statement', 'learnerProse', rawE?.statement, e.statement);
    record('chapter', route, 'entries[].source', 'none', rawE?.source, e.source);
    record('chapter', route, 'entries[].goal', 'stripLibNames', rawE?.exitCheck?.L1, e.goal);
    for (const t of (e.tasks || [])) {
      const rawS = stepById.get(taskKeyToStepId.get(t.taskKey)) || null;
      record('chapter', route, 'entries[].tasks[].intent', 'stripLibNames', rawS?.intent, t.intent);
      (rawS?.hints || []).forEach((h, i) => record('chapter', route, `entries[].tasks[].hints[${i}]`, 'stripLibNames', h, t.hints?.[i]));
      (rawS?.distractors || []).forEach((d, i) => record('chapter', route, `entries[].tasks[].distractors[${i}]`, 'stripLibNames', d, t.distractors?.[i]));
      if (rawS?.layers && t.layers) {
        for (const k of Object.keys(t.layers)) record('chapter', route, `entries[].tasks[].layers.${k}`, 'stripLibNames', rawS.layers[k], t.layers[k]);
      }
    }
  }
}

/* 1.3 /api/view/quiz/:taskKey 与 reveal */
const quizTasks = [];
for (const ch of allChapters) {
  const detail = chapterDetail.get(ch.chapterKey);
  for (const e of (detail?.entries || [])) for (const t of (e.tasks || [])) quizTasks.push({ taskKey: t.taskKey, chapterKey: ch.chapterKey });
}
for (const q of quizTasks) {
  const route = `/api/view/quiz/${q.taskKey}`;
  const res = await get(route, opt);
  scanRoute(route, res.body);
  const stepId = taskKeyToStepId.get(q.taskKey);
  const rawStep = stepById.get(stepId) || null;
  const rawE = rawStep ? entryById.get(rawStep.entryId) : null;
  const rawQ = rawQuiz(stepId);
  record('quiz', route, 'title', 'learnerProse', rawQ?.title, res.body?.title);
  record('quiz', route, 'taskText', 'learnerProse', rawE?.layers?.L3, res.body?.taskText);
  record('quiz', route, 'skeleton', 'learnerSkeleton', rawQ?.skeleton, res.body?.skeleton);
  (rawQ?.holes || []).forEach((h, i) => record('quiz', route, `holes[${i}].prompt`, 'learnerProse', h.prompt, res.body?.holes?.[i]?.prompt));
  (rawQ?.blanks || []).forEach((b, i) => record('quiz', route, `blanks[${i}].prompt`, 'learnerProse', b.prompt, res.body?.blanks?.[i]?.prompt));

  const revRoute = `/api/view/quiz/${q.taskKey}/reveal`;
  const rev = await post(revRoute, {}, opt);
  if (rev.status === 200) {
    scanRoute(revRoute, rev.body);
    (rawQ?.reference?.walkthrough || []).forEach((w, i) => record('reveal', revRoute, `reference.walkthrough[${i}]`, 'learnerProse', w, rev.body?.reference?.walkthrough?.[i]));
    record('reveal', revRoute, 'reference.code', 'learnerSkeleton', rawQ?.reference?.code, rev.body?.reference?.code);
  }
}

/* 1.4 教材单元 */
const unitKeys = [];
for (const ch of allChapters) {
  const route = `/api/view/units/${ch.chapterKey}`;
  const res = await get(route, opt);
  scanRoute(route, res.body);
  for (const u of (res.body?.units || [])) {
    unitKeys.push({ chapterKey: ch.chapterKey, unitKey: u.unitKey });
    const rawU = unitsMod.getChapterUnits(ch.chapterKey)?.units.find(x => x.unitKey === u.unitKey) || null;
    record('units', route, 'units[].title', 'none', rawU?.title, u.title);
    (rawU?.objectives || []).forEach((o, i) => record('units', route, `units[].objectives[${i}]`, 'none', o, u.objectives?.[i]));
  }
}
for (const u of unitKeys) {
  const route = `/api/view/units/${u.chapterKey}/${u.unitKey}`;
  const res = await get(route, opt);
  scanRoute(route, res.body);
  const rawU = unitsMod.getChapterUnits(u.chapterKey)?.units.find(x => x.unitKey === u.unitKey) || null;
  (res.body?.sections || []).forEach((s, i) => {
    record('units', route, `sections[${i}].markdown`, 'none', rawU?.sections?.[i]?.markdown, s.markdown);
  });
  record('units', route, 'units[].title', 'none', rawU?.title, res.body?.title);
}

/* 1.5 章节任务清单 */
for (const ch of allChapters) {
  const route = `/api/view/chapters/${ch.chapterKey}/plan`;
  const res = await get(route, opt);
  scanRoute(route, res.body);
  const rawPlan = chapterTasks.get(ch.chapterKey) || {};
  record('plan', route, 'title', 'none', rawPlan.title, res.body?.title);
  record('plan', route, 'studyTask.title', 'none', rawPlan.studyTask?.title, res.body?.studyTask?.title);
  record('plan', route, 'studyTask.summary', 'none', rawPlan.studyTask?.summary, res.body?.studyTask?.summary);
  (rawPlan.proofTasks || []).forEach((t, i) => record('plan', route, `proofTasks[${i}].title`, 'none', t.title, res.body?.proofTasks?.[i]?.title));
}

/* 1.6 逻辑入门 / 可视化 / 个人数据面 */
for (const route of ['/api/view/logic/units', '/api/view/logic/progress', '/api/view/visualizations',
  '/api/view/progress', '/api/view/bookmarks', '/api/view/answers', '/api/view/notes', '/api/view/gates',
  '/api/view/learnentry', '/api/view/path']) {
  const res = await get(route, opt);
  scanRoute(route, res.body);
}
const logicUnitsRes = await get('/api/view/logic/units', opt);
for (const u of (logicUnitsRes.body?.units || [])) {
  const route = `/api/view/logic/units/${u.unitId}/exercises`;
  const res = await get(route, opt);
  scanRoute(route, res.body);
  for (const e of (res.body?.exercises || [])) {
    record('logic', route, 'exercises[].stem', 'none', e.stem, e.stem);
    (e.options || []).forEach((o, i) => record('logic', route, `exercises[].options[${i}]`, 'none', o, o));
  }
}

/* ================================================================
 * 2. N-01 断言
 * ================================================================ */
console.log(`\n[采集] 下发字段记录 ${deliveries.length} 条；下发路由 ${new Set(allResponseStrings.map(s => s.route)).size} 个；字符串 ${allResponseStrings.length} 个`);

/* 2.1 每条下发字段的取值与「声明的净化函数」逐字一致（净化未被旁路） */
const expect = d => {
  if (d.sanitizer === 'none') return d.raw;
  if (d.sanitizer === 'learnerSkeleton') return learnerSkeleton(d.raw);
  if (d.sanitizer === 'learnerText') return learnerText(d.raw);
  if (d.sanitizer === 'stripLibNames') return stripLibNames(d.raw);
  return learnerProse(d.raw);
};
const bypass = deliveries.filter(d => d.raw != null && d.served != null && d.served !== expect(d));
A.ok('每条下发字段的取值与「声明的净化函数」逐字一致（净化未被旁路）',
  bypass.length === 0,
  bypass.slice(0, 3).map(d => `${d.route} ${d.jsonPath} raw=${JSON.stringify(d.raw).slice(0, 70)} served=${JSON.stringify(d.served).slice(0, 70)}`).join(' || '));

/* 2.2 未覆盖清单：未经任何净化（原文直出）的下发字段 */
const unprotected = deliveries.filter(d => d.sanitizer === 'none');
const unprotectedKeys = [...new Set(unprotected.map(d => `${d.area}|${normPath(d.jsonPath)}`))].sort();
console.log(`[未覆盖清单] 未经净化的下发字段 ${unprotectedKeys.length} 类：${unprotectedKeys.join(' , ')}`);
A.ok('未覆盖清单可穷举且可复现（两次枚举结果一致）',
  JSON.stringify([...new Set(deliveries.filter(d => d.sanitizer === 'none').map(d => `${d.area}|${normPath(d.jsonPath)}`))].sort()) === JSON.stringify(unprotectedKeys));
A.ok('所有面向学习者的散文字段都经过净化（不得存在原文直出）',
  unprotectedKeys.length === 0,
  `未覆盖 ${unprotectedKeys.length} 类：${unprotectedKeys.join(' , ')}`);

/* 2.3 已净化的散文类字段仍命中内部术语 */
const PROSE_FIELDS = ['title', 'taskText', 'holes[].prompt', 'blanks[].prompt', 'reference.walkthrough[]'];
const proseHits = routeHits.filter(h => PROSE_FIELDS.includes(normPath(h.path)));
const proseHitAgg = {};
for (const h of proseHits) {
  const k = normPath(h.path);
  proseHitAgg[k] = proseHitAgg[k] || { n: 0, rules: new Set(), sample: '' };
  proseHitAgg[k].n++;
  h.rules.forEach(r => proseHitAgg[k].rules.add(r.split('[')[0]));
  if (!proseHitAgg[k].sample) proseHitAgg[k].sample = `${h.route} :: ${h.value.slice(0, 140)}`;
}
console.log('[散文类字段命中]', JSON.stringify(Object.fromEntries(Object.entries(proseHitAgg).map(([k, v]) => [k, { n: v.n, rules: [...v.rules] }]))));
A.ok('已净化的散文类字段（title/taskText/holes.prompt/blanks.prompt/walkthrough）零内部术语命中',
  proseHits.length === 0,
  Object.entries(proseHitAgg).map(([k, v]) => `${k} x${v.n} ${[...v.rules].join('/')} :: ${v.sample}`).join(' || '));

/* 2.4 骨架注释行仍命中内部术语 */
const skelHits = routeHits.filter(h => h.path === 'skeleton');
const skelAgg = {};
for (const h of skelHits) for (const r of h.rules) { const m = r.split('→')[1] || r; skelAgg[m] = (skelAgg[m] || 0) + 1; }
console.log('[骨架命中]', JSON.stringify(skelAgg));
A.ok('骨架注释行零内部术语命中（learnerSkeleton 已覆盖注释行）',
  skelHits.length === 0,
  `命中 ${skelHits.length} 处：${JSON.stringify(skelAgg)}`);

/* 2.5 参考解析 code 仍命中内部术语 */
const refHits = routeHits.filter(h => h.path === 'reference.code');
const refAgg = {};
for (const h of refHits) for (const r of h.rules) { const m = r.split('→')[1] || r; refAgg[m] = (refAgg[m] || 0) + 1; }
console.log('[参考解析 code 命中]', JSON.stringify(refAgg));
A.ok('参考解析 code 零内部术语命中（learnerReference 未净化 code）',
  refHits.length === 0,
  `命中 ${refHits.length} 处：${JSON.stringify(refAgg)}`);

/* 2.6 下发体不得含答案与判定口径字段 */
const FORBIDDEN_FIELDS = ['answer', 'match', 'candidates', 'l2check', 'mustInclude', 'mustExclude', 'segments'];
const forbiddenFieldHits = allResponseStrings.filter(s => FORBIDDEN_FIELDS.includes(s.path.split('.').pop().replace(/\[\d+\]$/, '')));
A.ok('下发响应不得包含答案/判定口径字段（answer/match/candidates/l2check/mustInclude/segments）',
  forbiddenFieldHits.length === 0,
  forbiddenFieldHits.slice(0, 3).map(h => `${h.route} ${h.path} = ${h.value.slice(0, 100)}`).join(' || '));

/* 2.7 下发体不得含内部标识（stepId / entryId / unitId / 练习 id） */
const idHits = allResponseStrings.filter(s => {
  for (const sid of stepById.keys()) if (s.value.includes(sid)) return true;
  for (const eid of entryById.keys()) if (s.value.includes(eid)) return true;
  return /\blogic-u\d\d(-e\d+)?\b/.test(s.value);
});
const idHitAgg = {};
for (const h of idHits) {
  const k = normPath(h.path);
  idHitAgg[k] = idHitAgg[k] || { n: 0, sample: '' };
  idHitAgg[k].n++;
  if (!idHitAgg[k].sample) idHitAgg[k].sample = `${h.route} :: ${h.value.slice(0, 160)}`;
}
console.log('[内部标识命中]', JSON.stringify(Object.fromEntries(Object.entries(idHitAgg).map(([k, v]) => [k, v.n]))));
A.ok('下发响应不得出现内部标识（stepId / entryId / unitId / 练习 id）',
  idHits.length === 0,
  Object.entries(idHitAgg).map(([k, v]) => `${k} x${v.n} :: ${v.sample}`).join(' || '));

/* 2.8 字段名口径（线格式字段名 = 代码标识符面；白名单显式登记） */
const KEY_WHITELIST = new Set(['taskKey', 'entryKey', 'unitKey', 'scopeKey', 'studyKey', 'slotKey', 'vizId', 'chapterKey', 'gradable', 'key', 'id', 'at', 'distractors', 'supportLayers']);
const INTERNAL_KEYS = new Set(['unitId', 'entryId', 'stepId', 'exerciseId', 'scopeId']);
const keyPaths = new Set();
for (const route of new Set(allResponseStrings.map(s => s.route))) {
  const res = await get(route, opt);
  for (const k of collectKeys(res.body)) keyPaths.add(k);
}
const keyNameHits = [];
for (const kp of keyPaths) {
  const leaf = kp.split('.').pop();
  if (KEY_WHITELIST.has(leaf)) continue;
  for (const h of scanText(leaf)) keyNameHits.push({ path: kp, rule: h.ruleId, match: h.matches.join('/') });
}
console.log('[字段名命中]', JSON.stringify(keyNameHits.slice(0, 20)));
A.ok('下发响应字段名零内部术语（除显式登记的白名单外零命中）',
  keyNameHits.length === 0,
  keyNameHits.slice(0, 5).map(h => `${h.path}[${h.rule}]→${h.match}`).join(' || '));
A.ok('白名单不得含内部标识字段名（unitId/entryId/stepId/exerciseId）',
  [...KEY_WHITELIST].every(k => !INTERNAL_KEYS.has(k)),
  `白名单含内部标识：${[...KEY_WHITELIST].filter(k => INTERNAL_KEYS.has(k)).join(',')}`);
const internalKeyHits = keyNameHits.filter(h => INTERNAL_KEYS.has(h.path.split('.').pop()));
A.ok('下发响应不得出现内部标识字段名（unitId/entryId/stepId/exerciseId）',
  internalKeyHits.length === 0,
  internalKeyHits.map(h => `${h.path}[${h.rule}]→${h.match}`).join(' || '));

/* ================================================================
 * 3. N-03：内容层门禁 vs 服务端下发层的差集
 * ================================================================ */
const LEARNER_FIELDS = {
  'proof-ir': new Set(['name', 'statement', 'source', 'intent', 'hints', 'distractors', 'L1', 'L2', 'L3', 'L4']),
  'quiz-bank': new Set(['title', 'prompt', 'walkthrough']),
  'chapter-tasks': new Set(['title', 'summary'])
};
function collectLearnerText(node, allowed, out, keyName, idx, parentPath) {
  if (node == null) return out;
  const label = keyName == null ? '' : keyName + (idx == null ? '' : '[' + idx + ']');
  if (typeof node === 'string') {
    if (!keyName || allowed.has(keyName)) out.push({ text: node, path: (parentPath ? parentPath + '.' : '') + label });
    return out;
  }
  const here = (parentPath ? parentPath + '.' : '') + label;
  if (Array.isArray(node)) {
    node.forEach((v, i) => collectLearnerText(v, allowed, out, keyName, i, parentPath));
    return out;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectLearnerText(v, allowed, out, k, null, here);
  }
  return out;
}

/* ---- 豁免面匹配（与 verify-purity.mjs 逐字同口径：文件 glob + 字段路径后缀 + 规则号） ---- */
function fileMatches(relKindFile, pattern) {
  const rx = new RegExp('^' + pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*') + '$');
  return rx.test(relKindFile);
}
function segMatch(patSeg, pathSeg) {
  if (patSeg === pathSeg) return true;
  const b = patSeg.indexOf('[');
  if (b < 0) return pathSeg.startsWith(patSeg + '[') && pathSeg.endsWith(']');
  const name = patSeg.slice(0, b), idx = patSeg.slice(b);
  if (!pathSeg.startsWith(name + '[') || !pathSeg.endsWith(']')) return false;
  return idx === '[]' || idx === '[*]' || idx === pathSeg.slice(name.length);
}
function fieldPathMatches(fieldPath, pattern) {
  const psegs = fieldPath.split('.');
  const segs = pattern.split('.');
  if (segs.length > psegs.length) return false;
  return segs.every((s, i) => segMatch(s, psegs[psegs.length - segs.length + i]));
}
function isExemptFace(relKindFile, fieldPath, ruleId) {
  return EXEMPT_FACES.some(f =>
    typeof f.file === 'string' && fileMatches(relKindFile, f.file) &&
    (f.rules === '*' || (Array.isArray(f.rules) && f.rules.includes(ruleId))) &&
    (Array.isArray(f.fields) && f.fields.some(p => fieldPathMatches(fieldPath, p))));
}

const contentViolations = [];
let exemptHits = 0;
for (const f of listFiles(path.join(CONTENT, '01_教材正文', '_units'), ['.qmd'])) {
  const rel = path.relative(CONTENT, f).replace(/\\/g, '/');
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, i) => {
    for (const rule of PURITY_RULES) for (const re of rule.patterns) {
      const mm = line.match(re);
      if (mm) contentViolations.push({ file: rel, line: i + 1, ruleId: rule.ruleId || rule.id, desc: rule.desc, match: mm[0], text: line, scope: 'textbook' });
    }
  });
}
for (const [kind, allowed] of Object.entries(LEARNER_FIELDS)) {
  const dir = contentPath('03_步骤元数据', kind);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(x => x.endsWith('.yaml')).sort().map(x => path.join(dir, x)) : [];
  for (const f of files) {
    const rel = path.relative(CONTENT, f).replace(/\\/g, '/');
    const relKindFile = kind + '/' + path.basename(f);
    let doc = null;
    try { doc = loadYaml(f); } catch { continue; }
    for (const { text, path: fieldPath } of collectLearnerText(doc, allowed, [], null, null, '')) {
      if (!/[一-鿿]/.test(text)) continue;
      for (const rule of PURITY_RULES) for (const re of rule.patterns) {
        const mm = text.match(re);
        if (!mm) continue;
        /* 答案面豁免（U-008/U-014）：与官方门禁同口径 —— 命中落在 EXEMPT_FACES 登记的
         * 判卷口径字面载体上不计违规，豁免计数如实上报（对拍两边都必须数它）。 */
        if (isExemptFace(relKindFile, fieldPath, rule.id)) { exemptHits++; continue; }
        contentViolations.push({ file: rel, line: 0, ruleId: rule.id, desc: rule.desc, match: mm[0], text, scope: kind });
      }
    }
  }
}

const official = spawnSync('node', [path.join(REPO, 'Channal_5_Windows', 'tools', 'verify-purity.mjs')], {
  env: { ...process.env, C5_CONTENT_DIR: CONTENT }, encoding: 'utf8', cwd: path.join(REPO, 'Channal_5_Windows')
});
const officialText = `${official.stdout || ''}${official.stderr || ''}`;
/* 官方门禁两种输出形态：有违规时 stderr「检出 N 处」；零违规时 stdout「…零违规（答案面豁免命中 N 处…）」。
 * round-06 前只解析前者 ⇒ 官方 0 违规（exit 0）时 officialCount=null ⇒ 对拍断言假红。 */
const officialM = officialText.match(/检出\s*(\d+)\s*处/);
const officialZero = /零违规/.test(officialText);
const officialCount = officialM ? Number(officialM[1]) : (officialZero ? 0 : null);
const officialExemptM = officialText.match(/答案面豁免命中\s*(\d+)\s*处/);
const officialExempt = officialExemptM ? Number(officialExemptM[1]) : (officialZero ? 0 : null);
console.log(`[内容层门禁] 官方 verify-purity 检出 ${officialCount} 处（豁免 ${officialExempt}）exit=${official.status}；本脚本复刻扫描检出 ${contentViolations.length} 处（豁免 ${exemptHits}）`);
A.ok('内容层扫描计数与官方门禁（tools/verify-purity.mjs）一致（差集口径可复现，复刻同口径应用 EXEMPT_FACES）',
  officialCount !== null && officialCount === contentViolations.length,
  `官方 ${officialCount} vs 复刻 ${contentViolations.length}`);
if (officialExempt !== null) {
  A.ok('答案面豁免计数与官方门禁一致（复刻的 EXEMPT_FACES 匹配与官方同口径）',
    officialExempt === exemptHits,
    `官方豁免 ${officialExempt} vs 复刻豁免 ${exemptHits}`);
}

const byRule = {};
for (const v of contentViolations) byRule[v.ruleId] = (byRule[v.ruleId] || 0) + 1;
console.log('[内容层违规按规则]', JSON.stringify(byRule));

const eliminated = [], mustFix = [], notServed = [], erased = [];
for (const v of contentViolations) {
  const carriers = deliveries.filter(d => d.raw != null && (d.raw === v.text || d.raw.includes(v.text)));
  if (!carriers.length) { notServed.push({ ...v, reason: '该字段未出现在任何学习者下发面' }); continue; }
  const stillHit = carriers.filter(d => scanText(d.served ?? '').some(h => h.ruleId === v.ruleId));
  const blanked = carriers.filter(d => d.served === '' && d.raw !== '');
  if (stillHit.length) mustFix.push({ ...v, servedAt: stillHit.map(d => `${d.route} ${d.jsonPath}`).slice(0, 3) });
  else if (blanked.length) erased.push({ ...v, servedAt: blanked.map(d => `${d.route} ${d.jsonPath}`).slice(0, 3) });
  else eliminated.push({ ...v, servedAt: carriers.map(d => `${d.route} ${d.jsonPath}`).slice(0, 2) });
}
console.log(`[差集] 内容层违规 ${contentViolations.length} 处 → 靠下发层已消除 ${eliminated.length} / 必须改内容 ${mustFix.length} / 整段抹除 ${erased.length} / 未下发 ${notServed.length}`);
console.log('[必须改内容 明细]', JSON.stringify(mustFix.map(v => ({ file: v.file, rule: v.ruleId, match: v.match, at: v.servedAt })), null, 1).slice(0, 4000));

/* 被整段抹除的下发字段（原文非空而下发为空）——N-02 语义损失的直接证据 */
const blankedFields = deliveries.filter(d => d.served === '' && d.raw !== null && d.raw !== '');
const blankedAgg = {};
for (const d of blankedFields) { const k = `${d.area}|${normPath(d.jsonPath)}`; blankedAgg[k] = (blankedAgg[k] || 0) + 1; }
console.log('[整段抹除的下发字段]', JSON.stringify(blankedAgg));

A.ok('差集分类完备且互斥（总数守恒：已消除 + 必须改内容 + 整段抹除 + 未下发 = 内容层违规总数）',
  eliminated.length + mustFix.length + erased.length + notServed.length === contentViolations.length,
  `${eliminated.length}+${mustFix.length}+${erased.length}+${notServed.length} vs ${contentViolations.length}`);
A.ok('每条「必须改内容」都可定位（内容文件 + 规则 + 命中串 + 下发位置）',
  mustFix.every(v => v.file && v.ruleId && v.match && (v.servedAt || []).length),
  `不可定位 ${mustFix.filter(v => !v.file || !v.ruleId || !v.match || !(v.servedAt || []).length).length} 条`);
A.ok('「必须改内容」清单为空（服务端下发层已消除全部内容层违规）',
  mustFix.length === 0,
  `仍需内容侧处理 ${mustFix.length} 处：${mustFix.slice(0, 6).map(v => `${v.file}[${v.ruleId}]→${v.match}`).join(' ; ')}`);

/* 3.4 证据落盘 */
dumpEvidence('qa-api-prose-coverage.json', {
  generatedAt: new Date().toISOString(),
  base: BASE,
  routes: [...new Set(allResponseStrings.map(s => s.route))].length,
  deliveryFields: deliveries.length,
  unprotectedFields: unprotectedKeys,
  proseHits: Object.fromEntries(Object.entries(proseHitAgg).map(([k, v]) => [k, { n: v.n, rules: [...v.rules], sample: v.sample }])),
  skeletonHits: skelAgg,
  referenceCodeHits: refAgg,
  forbiddenFieldHits: forbiddenFieldHits.map(h => ({ route: h.route, path: h.path, value: h.value })),
  internalIdHits: Object.fromEntries(Object.entries(idHitAgg).map(([k, v]) => [k, { n: v.n, sample: v.sample }])),
  keyNameHits,
  contentLayer: {
    officialCount, officialExempt, exemptReplica: exemptHits, replicatedCount: contentViolations.length, byRule,
    eliminated: eliminated.map(v => ({ file: v.file, ruleId: v.ruleId, match: v.match, servedAt: v.servedAt })),
    mustFix: mustFix.map(v => ({ file: v.file, ruleId: v.ruleId, match: v.match, servedAt: v.servedAt })),
    erased: erased.map(v => ({ file: v.file, ruleId: v.ruleId, match: v.match, servedAt: v.servedAt })),
    notServed: notServed.map(v => ({ file: v.file, ruleId: v.ruleId, match: v.match })),
    blankedFields: blankedAgg
  }
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-prose-coverage.json')).replace(/\\/g, '/')}`);

A.finish();
