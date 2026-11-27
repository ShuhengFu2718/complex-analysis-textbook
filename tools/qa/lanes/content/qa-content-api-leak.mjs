/* qa-content-api-leak.mjs —— 面向学习者的下发体零泄露
 *
 * 目标（ideas.md「内容」段第 3 条）：
 *   「API 下发体零泄露 | /api/quiz/* 响应不含 answer/candidates/match；reveal 无副作用」
 *
 * 契约依据：
 *   · server/quiz.js 头部：「answer/match/candidates/reference/blanks/l2check 仅服务端内存持有，永不下发」
 *   · 《章节任务清单规范》§4.1：「禁止在清单中直接写入答案、判定口径或参考解析」
 *   · server/view-projector.js：「内部标识（步骤标识/知识点标识/单元标识）一律不出现在响应中」
 *   · 《逻辑练习登记规范》§3.4：「答案与判定口径不得出现在任何下发响应中」
 *
 * 字段级与「值级」双重口径：
 *   · 字段级：响应 JSON 不得出现答案/口径类键名；
 *   · 值级：响应正文不得出现任何内部标识的**取值**（stepId / entryId / unitId）。
 *     键名（如 "chapterKey"）不在此口径内——前端白名单 purify.js 明确要求若干键名存在。
 *
 * 文本类字段的禁用词口径：
 *   面向学习者的**散文**字段（title / taskText / prompt / summary）不得出现：
 *   内部库名（ComplexToolkit / Mathlib）、目录名（proof-ir / quiz-bank / Chapters/）、
 *   文件后缀（.lean）、步骤标识（chNN-xxx 形态）。
 *   ��库引理名（Complex.xxx）不计入——L3 层学习者本就需要知道 Mathlib 引理名。
 */
import fs from 'node:fs';
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter, BASE, CONTENT } from '../_ctx.mjs';
import { buildIndexes, listYaml, readYamlFile, IR_DIR, UNITS_DIR, CT_DIR } from './qa-content-lib.mjs';

const A = makeAsserter();
const idx = buildIndexes();

/* ---------------- 内部标识取值集合 ---------------- */
const stepIds = [...idx.irSteps.keys()];
const entryIds = [...idx.irEntries.keys()];
const unitIds = [];
for (const [, v] of idx.unitsByCh) for (const u of v.units) unitIds.push(u.unitId);
const allInternalValues = [...stepIds, ...entryIds, ...unitIds];

/* 散文类禁用词 */
const PROSE_BANNED = [
  { re: /ComplexToolkit/g, label: '内部证明库名 ComplexToolkit' },
  { re: /Mathlib/g, label: '库名 Mathlib' },
  { re: /proof-ir/g, label: '目录名 proof-ir' },
  { re: /quiz-bank/g, label: '目录名 quiz-bank' },
  { re: /Chapters\//g, label: '目录名 Chapters/' },
  { re: /\.lean\b/g, label: 'Lean 文件后缀 .lean' },
  { re: /\bch\d{2}-[a-z0-9][a-z0-9-]*\b/gi, label: '步骤标识形态 chNN-xxx' }
];
/* 答案/口径类键名 */
const ANSWER_KEYS = ['answer', 'answers', 'candidates', 'match', 'reference', 'walkthrough',
  'l2check', 'mustInclude', 'mustExclude', 'segments', 'knowledgePoint', 'commonError', 'answerKey'];

const leaks = {
  quizKeys: [], quizAnswerInProse: [], quizAnswerInSkeleton: [], quizAnswerInProductAuditFace: [],
  quizProse: [], planInternalValue: [], planAnswerKey: [], viewInternalValue: [], viewProse: []
};
const quizChecked = [];
const planChecked = [];

/* ---------------- 1) /api/quiz/:stepId ---------------- */
for (const [stepId, { entry }] of idx.qbSteps) {
  const r = await fetch(`${BASE}/api/quiz/${stepId}`);
  const body = await r.text();
  const j = JSON.parse(body);
  quizChecked.push(stepId);

  /* 1a 字段级：答案/口径键 */
  for (const k of ANSWER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(j, k)) leaks.quizKeys.push(`${stepId}: 顶层键 ${k}`);
  }
  for (const b of (j.blanks || [])) for (const k of ANSWER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(b, k)) leaks.quizKeys.push(`${stepId}: blanks[].${k}`);
  }
  for (const h of (j.holes || [])) for (const k of ANSWER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(h, k)) leaks.quizKeys.push(`${stepId}: holes[].${k}`);
  }

  /* 1b 值级：参考答案原文不得出现在下发体中
   *   口径与产品自带防泄露启发式（server/quiz-review-lib.mjs）一致：token 长度 >= 4 即计。
   *   三个扫描面分别记录，用于定位泄漏来源：
   *     · productAuditFace = title + skeleton + hole.prompt + blank.prompt（产品审计口径）
   *     · prose            = 上述 + taskText（面向学习者的散文，含服务端拼入的 L3 任务描述）
   *     · skeleton         = 单独看骨架
   */
  const productAuditFace = [
    j.title, j.skeleton,
    ...(j.holes || []).map(h => h.prompt),
    ...(j.blanks || []).map(b => b.prompt)
  ].filter(Boolean).join('\n');
  const proseFace = [
    j.title, j.taskText, j.skeleton,
    ...(j.holes || []).map(h => h.prompt),
    ...(j.blanks || []).map(b => b.prompt)
  ].filter(Boolean).join('\n');
  for (const h of (entry.holes || [])) {
    const answers = h.match === 'candidates' ? (h.candidates || []) : [h.answer];
    for (const a of answers.filter(x => typeof x === 'string')) {
      const token = a.trim();
      if (token.length < 4) continue;
      if (productAuditFace.includes(token)) leaks.quizAnswerInProductAuditFace.push(`${stepId}: 参考答案「${token.slice(0, 40)}」出现在 title/skeleton/prompt 中`);
      if (proseFace.includes(token)) leaks.quizAnswerInProse.push(`${stepId}: 参考答案「${token.slice(0, 40)}」出现在面向学习者的下发文本中`);
      if (String(j.skeleton || '').includes(token)) leaks.quizAnswerInSkeleton.push(`${stepId}: 参考答案「${token.slice(0, 40)}」出现在骨架中`);
    }
  }

  /* 1c 散文类字段禁用词 */
  const proseParts = [
    ['title', j.title],
    ['taskText', j.taskText],
    ...(j.holes || []).map((h, i) => [`holes[${i}].prompt`, h.prompt]),
    ...(j.blanks || []).map((b, i) => [`blanks[${i}].prompt`, b.prompt])
  ];
  for (const [where, text] of proseParts) {
    if (!text) continue;
    for (const b of PROSE_BANNED) {
      const m = text.match(b.re);
      if (m) leaks.quizProse.push(`${stepId} ${where}: ${b.label} → ${[...new Set(m)].slice(0, 3).join(',')}`);
    }
  }
}

/* ---------------- 2) /api/view/chapters/:key/plan ---------------- */
for (const [file, { chapterKey }] of idx.ctFiles) {
  const r = await fetch(`${BASE}/api/view/chapters/${chapterKey}/plan`);
  const body = await r.text();
  planChecked.push(chapterKey);
  const j = JSON.parse(body);
  /* 2a 字段级 */
  const walkKeys = (o, path2) => {
    if (o == null || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((v, i) => walkKeys(v, `${path2}[${i}]`)); return; }
    for (const [k, v] of Object.entries(o)) {
      if (ANSWER_KEYS.includes(k)) leaks.planAnswerKey.push(`${chapterKey}: ${path2}.${k}`);
      walkKeys(v, `${path2}.${k}`);
    }
  };
  walkKeys(j, '');
  /* 2b 值级：内部标识取值不得出现 */
  for (const v of allInternalValues) {
    if (body.includes(v)) leaks.planInternalValue.push(`${chapterKey}: 响应含内部标识 ${v}`);
  }
  /* 2c 散文禁用词 */
  for (const b of PROSE_BANNED) {
    const m = body.match(b.re);
    if (m) leaks.viewProse.push(`${chapterKey} plan: ${b.label} → ${[...new Set(m)].slice(0, 3).join(',')}`);
  }
}

/* ---------------- 3) 其余面向学习者的视图接口 ---------------- */
const VIEW_URIS = [
  '/api/view/outline',
  '/api/view/chapters/ch01',
  '/api/view/chapters/ch04',
  '/api/view/chapters/ch06',
  '/api/view/units/ch01',
  '/api/view/units/ch05',
  '/api/view/units/ch08',
  '/api/view/visualizations',
  '/api/view/logic/units',
  '/api/view/logic/progress',
  '/api/view/logic/units/logic-u01/exercises',
  '/api/view/path'
];
for (const u of VIEW_URIS) {
  const r = await fetch(BASE + u);
  if (!r.ok) continue;
  const body = await r.text();
  for (const v of allInternalValues) {
    if (body.includes(v)) leaks.viewInternalValue.push(`${u}: 响应含内部标识 ${v}`);
  }
  for (const b of PROSE_BANNED) {
    const m = body.match(b.re);
    /* /api/view/visualizations 的 svg 内联源码含 Mathlib? 不含；仅对非 svg 字段判定 */
    if (m) leaks.viewProse.push(`${u}: ${b.label} → ${[...new Set(m)].slice(0, 3).join(',')}`);
  }
}

/* ---------------- 4) reveal 无副作用 ---------------- */
const COOKIE = 'learner=11111111-2222-4333-8444-555555555555';
const H = { cookie: COOKIE };
const before = {};
for (const [k, u] of Object.entries({ progress: '/api/progress', answers: '/api/answers', notes: '/api/notes', bookmarks: '/api/bookmarks' })) {
  before[k] = await (await fetch(BASE + u, { headers: H })).text();
}
const revealStatus = {};
{
  const r = await fetch(`${BASE}/api/quiz/ch04-cauchy-formula-01/reveal`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: '{}' });
  revealStatus.ok = r.status;
  const j = await r.json();
  revealStatus.hasReference = !!j.reference;
}
const after = {};
for (const [k, u] of Object.entries({ progress: '/api/progress', answers: '/api/answers', notes: '/api/notes', bookmarks: '/api/bookmarks' })) {
  after[k] = await (await fetch(BASE + u, { headers: H })).text();
}
const sideEffects = [];
for (const k of Object.keys(before)) if (before[k] !== after[k]) sideEffects.push(`${k} 发生变化`);

/* reveal 错误路径 */
const revealUnknown = await fetch(`${BASE}/api/quiz/__no_such_step__/reveal`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: '{}' });
/* 无 reference 的步骤：无题库的步骤 */
const noQuizStep = [...idx.irSteps.keys()].find(id => !idx.qbSteps.has(id));
const revealNoRef = noQuizStep
  ? await fetch(`${BASE}/api/quiz/${noQuizStep}/reveal`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: '{}' })
  : null;

/* ---------------- 5) 净化门禁的内容扫描面复核 ----------------
 * 复刻 tools/verify-purity.mjs 的 collectLearnerText 遍历（同一份 LEARNER_FIELDS 白名单），
 * 统计各元数据目录**实际被检查的字段数**——用来检验「内容源 N 个文件零违规」这一结论
 * 是否有对应的实际检查面。 */
const LEARNER_FIELDS = {
  'proof-ir': ['name', 'statement', 'source', 'intent', 'hints', 'distractors', 'L1', 'L2', 'L3', 'L4'],
  'quiz-bank': ['title', 'prompt', 'walkthrough'],
  'chapter-tasks': ['title', 'summary']
};
/* 复刻 tools/verify-purity.mjs 的 collectLearnerText 遍历。
   2026-10-22（round-01 批次 C）：门禁侧已修正为「遍历与收集分离」（下钻到任意深度，
   只在字符串的直接父键属白名单时收集）—— 旧实现只在「键名本身在白名单内」时才下钻，
   顶层键（chapter_key / steps / …）不在白名单里 ⇒ 整棵子树不可达，44 个元数据 YAML
   实际只检查了 15 个章标题。本复刻同步修正，使本断言与真实门禁口径一致。
   断言本身（扫描面必须非空）未放宽。 */
function collectLearnerText(node, allowed, out, keyName) {
  if (node == null) return out;
  if (typeof node === 'string') { if (!keyName || allowed.has(keyName)) out.push(node); return out; }
  if (Array.isArray(node)) { for (const v of node) collectLearnerText(v, allowed, out, keyName); return out; }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectLearnerText(v, allowed, out, k);
  }
  return out;
}
const puritySurface = {};
for (const [kind, allowedList] of Object.entries(LEARNER_FIELDS)) {
  const dir = path.join(CONTENT, '03_步骤元数据', kind);
  const allowed = new Set(allowedList);
  let files = 0;
  let texts = 0;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.yaml')).sort()) {
    files++;
    const doc = readYamlFile(path.join(dir, f));
    texts += collectLearnerText(doc, allowed, []).length;
  }
  puritySurface[kind] = { files, texts };
}
const puritySurfaceEmpty = Object.entries(puritySurface)
  .filter(([, v]) => v.texts === 0)
  .map(([k, v]) => `${k}：${v.files} 个文件，实际被检查的面向学习者字段数 = 0`);

dumpEvidence('api-leak.json', {
  quizChecked: quizChecked.length, planChecked: planChecked.length,
  leaks, sideEffects, revealStatus,
  revealUnknownStatus: revealUnknown.status,
  revealNoRefStatus: revealNoRef ? revealNoRef.status : null,
  revealNoRefStep: noQuizStep || null,
  viewUris: VIEW_URIS,
  internalValueCount: allInternalValues.length,
  puritySurface
});

/* ---------------- 断言 ---------------- */
A.ok('/api/quiz/* 响应不下发答案/口径类字段', leaks.quizKeys.length === 0, leaks.quizKeys.slice(0, 6).join('; '));
A.ok('/api/quiz/* 骨架不含参考答案原文', leaks.quizAnswerInSkeleton.length === 0, leaks.quizAnswerInSkeleton.slice(0, 6).join('; '));
A.ok('按产品自带防泄露口径（title+skeleton+prompt）无答案泄漏', leaks.quizAnswerInProductAuditFace.length === 0,
  leaks.quizAnswerInProductAuditFace.slice(0, 6).join('; '));
A.ok('/api/quiz/* 面向学习者的下发文本（含 taskText）不含参考答案原文', leaks.quizAnswerInProse.length === 0,
  `${leaks.quizAnswerInProse.length} 处：${leaks.quizAnswerInProse.slice(0, 4).join(' | ')}`);
A.ok('/api/quiz/* 的面向学习者散文字段无内部术语/目录名/步骤标识', leaks.quizProse.length === 0,
  `${leaks.quizProse.length} 处：${leaks.quizProse.slice(0, 4).join(' | ')}`);
A.ok('章节任务清单响应不含答案/口径类字段', leaks.planAnswerKey.length === 0, leaks.planAnswerKey.slice(0, 6).join('; '));
A.ok('章节任务清单响应不含内部标识取值（stepId/entryId/unitId）', leaks.planInternalValue.length === 0, leaks.planInternalValue.slice(0, 6).join('; '));
A.ok('面向学习者的视图接口响应不含内部标识取值', leaks.viewInternalValue.length === 0, leaks.viewInternalValue.slice(0, 6).join('; '));
A.ok('面向学习者的视图接口响应无内部术语/目录名/步骤标识', leaks.viewProse.length === 0,
  `${leaks.viewProse.length} 处：${leaks.viewProse.slice(0, 4).join(' | ')}`);
A.ok('reveal 调用无副作用（progress/answers/notes/bookmarks 不变）', sideEffects.length === 0, sideEffects.join('; '));
A.ok('reveal 对未知步骤返回 404', revealUnknown.status === 404, `实得 ${revealUnknown.status}`);
A.ok('reveal 对无参考解析的步骤返回 404', !revealNoRef || revealNoRef.status === 404, `实得 ${revealNoRef ? revealNoRef.status : '(未测)'}`);
A.ok('净化门禁的内容元数据扫描面非空（proof-ir / quiz-bank 的面向学习者字段必须真的被扫到）',
  puritySurfaceEmpty.length === 0,
  `${puritySurfaceEmpty.length} 个目录扫描面为空：${puritySurfaceEmpty.join('; ')}；实测 ${JSON.stringify(puritySurface)}`);

console.log(`[api-leak] 逐题检查 ${quizChecked.length} 个题库条目；逐章检查 ${planChecked.length} 章任务清单；视图接口 ${VIEW_URIS.length} 个`);
console.log(`[api-leak] 证据：${path.join(EVIDENCE_DIR, 'api-leak.json')}`);
A.finish();
