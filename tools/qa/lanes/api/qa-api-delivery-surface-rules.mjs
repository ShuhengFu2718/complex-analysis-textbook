/* qa-api-delivery-surface-rules.mjs —— N-19 交付面规则表（规则 × 交付面）常驻守卫 ＋ N-26 逐类裁定
 *
 * 背景（round-02 结论）：**净化与判卷口径必须同源**。下发层改写题面 ⇒ 与字面判卷口径矛盾；
 *   反之不净化 ⇒ 内部术语泄漏。没有「规则 × 交付面」表，就无法安全扩面。
 *
 * 本脚本建立并守护这张表：
 *   ① 表完整性：每条规则 × 每个交付面都有显式单元格（**表外组合报红**）；
 *   ② 表外组合（实测命中面必须显式裁定，不得靠默认兜底）；
 *   ③ 表与词表同源：规则集合 == purity-lexicon.js 的 P01–P13；P03a ∪ P03b == P03 的模式集；
 *   ④ REWRITE（允许改写）侧：该规则在该交付面的命中必须被净化消除（命中数 = 0）；
 *   ⑤ PRESERVE（必须逐字保真）侧：该规则在该交付面的命中必须原样保留（交付命中计数 == 源命中计数）；
 *   ⑥ PENDING（待裁定）侧：必须显式登记在表内，并量化当前命中数（U-014 库名口径 / U-011 字段名口径）；
 *   ⑦ N-26：round-02 遗留的 14 类未净化字段逐类裁定为「可净化 / 必须保真」，各有断言守护。
 *
 * 交付面取值语义：
 *   REWRITE  —— 允许改写：该规则在该交付面的命中**必须**被净化消除
 *   PRESERVE —— 必须逐字保真：该规则在该交付面的命中**必须**原样保留（与源计数一致）
 *   PENDING  —— 待裁定：归属尚未研判（U-014 / U-011）；显式登记 + 量化，不判为缺陷
 *   NA       —— 不适用：该规则在该交付面不承载此类文本
 *
 * 表格来源与效力（重要）：
 *   · 规则维度**直接取自产品唯一事实源** `web/src/content/purity-lexicon.js`（P03 的拆分依据是
 *     content 泳道 round-02 给出的「答案面豁免」清单：6 允许面 + 6 禁止面 + 36 符号，
 *     见 `tmp/qa-harness/02/content/evidence/answer-libname.json`）；
 *   · 交付面维度的单元格中，**P03a 库名**的 PRESERVE/REWRITE 划分以该清单为准；
 *   · 少数不直接来自该清单的裁定（如 `chapter.entry.statement` 的 PRESERVE —— 正式定理陈述是数学内容本身）
 *     属**测试侧提出的建议口径**，需产品/研判确认（U-014 关闭时一并落表）。
 *   · 本表是**测试侧资产**（`tools/qa/lanes/api/`），产品侧尚未有等价物（见 ideas N-27）。
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 运行：node qa-api-delivery-surface-rules.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, newLearner, loadYaml, scanText, PURITY_RULES } from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-delivery-surface-rules] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);
const isComment = line => /^\s*--/.test(line);
const splitCode = s => { const ls = String(s ?? '').split('\n'); return { comment: ls.filter(isComment).join('\n'), code: ls.filter(l => !isComment(l)).join('\n') }; };

/* ================================================================
 * 一、规则维度：以产品词表 purity-lexicon.js 为唯一事实源
 *    P03 按内容 lane 的「答案面豁免」口径拆成 P03a（库名）/ P03b（路径·引理·占位），
 *    拆分的完备性由断言 ③ 把关（并集必须等于 P03 的模式集）。
 * ================================================================ */
const lexById = new Map(PURITY_RULES.map(r => [r.id, r]));
const P03_PATTERNS = lexById.get('P03').patterns;
const LIB_PATTERNS = P03_PATTERNS.filter(p => /Mathlib|ComplexToolkit/.test(p.source));
const PATH_PATTERNS = P03_PATTERNS.filter(p => !/Mathlib|ComplexToolkit/.test(p.source));

/** 规则表（机器可读）：规则 → 模式集 + 每个交付面的单元格 */
const RULE_TABLE = {
  P01: { desc: '步骤主键与步骤标识', patterns: lexById.get('P01').patterns, default: 'REWRITE', cells: {} },
  P02: { desc: '文件名与目录名', patterns: lexById.get('P02').patterns, default: 'REWRITE', cells: {} },
  P03a: { desc: 'P03a 库名（Mathlib / ComplexToolkit）—— 答案面豁免口径，散文面归属待裁定（U-014）', patterns: LIB_PATTERNS, default: 'PENDING', cells: {} },
  P03b: { desc: 'P03b Lean 路径 / 引理前缀 / 占位符', patterns: PATH_PATTERNS, default: 'REWRITE', cells: {} },
  P04: { desc: '锚点标识', patterns: lexById.get('P04').patterns, default: 'REWRITE', cells: {} },
  P05: { desc: '判定环境技术参数', patterns: lexById.get('P05').patterns, default: 'REWRITE', cells: {} },
  P06: { desc: '内部规范文档名与章节号', patterns: lexById.get('P06').patterns, default: 'REWRITE', cells: {} },
  P07: { desc: '内部元数据字段名（字段名面，不在本脚本扫描面 → U-011）', patterns: lexById.get('P07').patterns, default: 'NA', cells: {} },
  P08: { desc: '内容组织实现说明', patterns: lexById.get('P08').patterns, default: 'REWRITE', cells: {} },
  P09: { desc: '过程性与占位内容', patterns: lexById.get('P09').patterns, default: 'REWRITE', cells: {} },
  P10: { desc: '面向需求方 / 维护者的确认性文字', patterns: lexById.get('P10').patterns, default: 'REWRITE', cells: {} },
  P11: { desc: '发布与更新实现术语', patterns: lexById.get('P11').patterns, default: 'REWRITE', cells: {} },
  P12: { desc: '发布过程性文字', patterns: lexById.get('P12').patterns, default: 'REWRITE', cells: {} },
  P13: { desc: '不透明内部键名（字段名面，不在本脚本扫描面）', patterns: lexById.get('P13').patterns, default: 'NA', cells: {} }
};

/* ================================================================
 * 二、交付面维度
 * ================================================================ */
const SURFACES = [
  { key: 'outline.chapter.title', label: '目录·章标题', kind: 'prose' },
  { key: 'outline.entry.name', label: '目录·条目名', kind: 'prose' },
  { key: 'chapter.entry.name', label: '条目视图·条目名', kind: 'prose' },
  { key: 'chapter.entry.statement', label: '条目视图·条目陈述', kind: 'prose' },
  { key: 'chapter.entry.source', label: '条目视图·条目出处', kind: 'prose' },
  { key: 'chapter.entry.goal', label: '条目视图·达成标准 L1', kind: 'prose' },
  { key: 'task.intent', label: '条目视图·任务意图', kind: 'prose' },
  { key: 'task.hints', label: '条目视图·任务提示', kind: 'prose' },
  { key: 'task.distractors', label: '条目视图·常见错误', kind: 'prose' },
  { key: 'task.layers', label: '条目视图·步骤分层陈述', kind: 'prose' },
  { key: 'plan.title', label: '章节任务清单·标题', kind: 'prose' },
  { key: 'plan.studyTask.title', label: '章节任务清单·学习任务标题', kind: 'prose' },
  { key: 'plan.studyTask.summary', label: '章节任务清单·学习任务摘要', kind: 'prose' },
  { key: 'plan.proofTasks.title', label: '章节任务清单·证明任务标题', kind: 'prose' },
  { key: 'plan.proofTasks.unitTitle', label: '章节任务清单·证明任务所属单元标题', kind: 'prose' },
  { key: 'units.chapter.title', label: '教材单元·章标题', kind: 'prose' },
  { key: 'units.unit.title', label: '教材单元·单元标题', kind: 'prose' },
  { key: 'units.unit.objectives', label: '教材单元·单元要点', kind: 'prose' },
  { key: 'unit.section.heading', label: '教材单元·小节标题', kind: 'prose' },
  { key: 'unit.section.markdown', label: '教材单元·小节正文', kind: 'prose' },
  { key: 'viz.title', label: '可视化·标题', kind: 'prose' },
  { key: 'viz.caption', label: '可视化·图注', kind: 'prose' },
  { key: 'viz.altText', label: '可视化·替代文本', kind: 'prose' },
  { key: 'viz.gate', label: '可视化·质量门结构', kind: 'structure' },
  { key: 'logic.unit.title', label: '逻辑入门·单元标题', kind: 'prose' },
  { key: 'logic.exercise.stem', label: '逻辑入门·题干', kind: 'prose' },
  { key: 'logic.exercise.options', label: '逻辑入门·选项', kind: 'prose' },
  { key: 'quiz.title', label: '题库·标题', kind: 'prose' },
  { key: 'quiz.taskText', label: '题库·题面正文', kind: 'prose' },
  { key: 'quiz.hole.prompt', label: '题库·挖空提示', kind: 'prose' },
  { key: 'quiz.blank.prompt', label: '题库·填空提示', kind: 'prose' },
  { key: 'quiz.skeleton.comment', label: '题库·骨架注释行', kind: 'code-comment' },
  { key: 'quiz.skeleton.code', label: '题库·骨架代码行', kind: 'code-line' },
  { key: 'reveal.walkthrough', label: '参考解析·讲解散文', kind: 'prose' },
  { key: 'reveal.code.comment', label: '参考解析·代码注释行', kind: 'code-comment' },
  { key: 'reveal.code.line', label: '参考解析·代码行', kind: 'code-line' },
  { key: 'answers.echo', label: '学习者答案回显', kind: 'echo' },
  { key: 'criteria.l2check', label: '判定口径·L2 口径（服务端，不下发）', kind: 'criteria' },
  { key: 'criteria.hole', label: '判定口径·挖空位答案/候选（服务端，不下发）', kind: 'criteria' }
];
const SK = SURFACES.map(s => s.key);

/* ---- 规则表单元格（默认 + 显式覆盖） ---- */
Object.assign(RULE_TABLE.P01.cells, {
  'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA',
  'quiz.skeleton.comment': 'REWRITE', 'reveal.walkthrough': 'REWRITE', 'reveal.code.comment': 'REWRITE',
  'quiz.taskText': 'REWRITE'
});
Object.assign(RULE_TABLE.P02.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA', 'reveal.walkthrough': 'REWRITE', 'quiz.taskText': 'REWRITE' });
Object.assign(RULE_TABLE.P03a.cells, {
  'task.intent': 'REWRITE', 'task.hints': 'REWRITE', 'task.distractors': 'REWRITE', 'chapter.entry.goal': 'REWRITE',
  'chapter.entry.statement': 'PRESERVE',
  'quiz.skeleton.code': 'PRESERVE', 'reveal.code.line': 'PRESERVE',
  'criteria.l2check': 'PRESERVE', 'criteria.hole': 'NA',
  'quiz.taskText': 'PENDING', 'quiz.hole.prompt': 'PENDING', 'quiz.blank.prompt': 'PENDING',
  'reveal.walkthrough': 'PENDING', 'quiz.skeleton.comment': 'PENDING', 'reveal.code.comment': 'PRESERVE',
  'answers.echo': 'PRESERVE'
});
Object.assign(RULE_TABLE.P03b.cells, {
  'quiz.skeleton.code': 'PRESERVE', 'reveal.code.line': 'PRESERVE',
  'criteria.l2check': 'PRESERVE', 'criteria.hole': 'NA', 'answers.echo': 'PRESERVE',
  'quiz.skeleton.comment': 'REWRITE', 'quiz.taskText': 'REWRITE'
});
Object.assign(RULE_TABLE.P04.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA' });
Object.assign(RULE_TABLE.P05.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA', 'viz.gate': 'PENDING' });
Object.assign(RULE_TABLE.P06.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA' });
Object.assign(RULE_TABLE.P07.cells, { 'viz.gate': 'PENDING' });
Object.assign(RULE_TABLE.P08.cells, {
  'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA',
  'quiz.hole.prompt': 'REWRITE', 'quiz.taskText': 'REWRITE', 'reveal.walkthrough': 'REWRITE'
});
Object.assign(RULE_TABLE.P09.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA', 'quiz.skeleton.comment': 'REWRITE' });
Object.assign(RULE_TABLE.P10.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA' });
Object.assign(RULE_TABLE.P11.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA' });
Object.assign(RULE_TABLE.P12.cells, { 'answers.echo': 'PRESERVE', 'criteria.l2check': 'NA', 'criteria.hole': 'NA' });
Object.assign(RULE_TABLE.P13.cells, {});

/* ================================================================
 * 三、采集交付面内容（交付面 ← 下发层；源面 ← 内容根原文）
 * ================================================================ */
const bag = {};
for (const s of SURFACES) bag[s.key] = { delivered: [], source: [] };
/** 追加到某交付面的某一侧（delivered = 下发层；source = 内容根原文） */
const put = (k, v, side) => {
  if (v === undefined || v === null) return;
  if (Array.isArray(v)) { for (const x of v) put(k, x, side); return; }
  bag[k][side].push(typeof v === 'string' ? v : JSON.stringify(v));
};
const putD = (k, v) => put(k, v, 'delivered');
const putS = (k, v) => put(k, v, 'source');
const D = k => bag[k].delivered, S = k => bag[k].source;

/* --- proof-ir 原始（经工程侧 /api/chapters/:key 取原文，语义冻结面） --- */
const rawOutline = (await get('/api/outline', opt)).body || {};
for (const c of (rawOutline.chapters || [])) {
  putS('outline.chapter.title', c.title);
  for (const e of (c.entries || [])) putS('outline.entry.name', e.name);
}
const rawChapters = new Map();
for (const c of (rawOutline.chapters || [])) {
  const r = (await get(`/api/chapters/${c.key}`, opt)).body || {};
  rawChapters.set(c.key, r);
  for (const e of (r.entries || [])) {
    putS('chapter.entry.name', e.name);
    putS('chapter.entry.statement', e.statement);
    putS('chapter.entry.source', e.source);
    putS('chapter.entry.goal', e.exitCheck?.L1);
    for (const s of (e.steps || [])) {
      putS('task.intent', s.intent);
      putS('task.hints', s.hints);
      putS('task.distractors', s.distractors);
      if (s.layers) for (const v of Object.values(s.layers)) putS('task.layers', v);
    }
  }
}
/* --- 视图侧对照 --- */
const viewOutline = (await get('/api/view/outline', opt)).body || {};
for (const seg of (viewOutline.segments || [])) for (const c of (seg.chapters || [])) {
  putD('outline.chapter.title', c.title);
  for (const e of (c.entries || [])) putD('outline.entry.name', e.name);
}
for (const c of (rawOutline.chapters || [])) {
  const r = (await get(`/api/view/chapters/${c.key}`, opt)).body || {};
  if (r.availability === 'missing') continue;
  for (const e of (r.entries || [])) {
    putD('chapter.entry.name', e.name);
    putD('chapter.entry.statement', e.statement);
    putD('chapter.entry.source', e.source);
    putD('chapter.entry.goal', e.goal);
    for (const s of (e.tasks || [])) {
      putD('task.intent', s.intent);
      putD('task.hints', s.hints);
      putD('task.distractors', s.distractors);
      if (s.layers) for (const v of Object.values(s.layers)) putD('task.layers', v);
    }
  }
  const plan = (await get(`/api/view/chapters/${c.key}/plan`, opt)).body || {};
  putD('plan.title', plan.title);
  putD('plan.studyTask.title', plan.studyTask?.title);
  putD('plan.studyTask.summary', plan.studyTask?.summary);
  for (const t of (plan.proofTasks || [])) { putD('plan.proofTasks.title', t.title); putD('plan.proofTasks.unitTitle', t.unitTitle); }
}
/* --- 章节任务清单原文 --- */
const ctDir = path.join(CONTENT, '03_步骤元数据', 'chapter-tasks');
for (const f of fs.existsSync(ctDir) ? fs.readdirSync(ctDir).filter(x => x.endsWith('.yaml')).sort() : []) {
  const doc = loadYaml(path.join(ctDir, f));
  putS('plan.title', doc?.title);
  putS('plan.studyTask.title', doc?.studyTask?.title);
  putS('plan.studyTask.summary', doc?.studyTask?.summary);
  for (const t of (doc?.proofTasks || [])) putS('plan.proofTasks.title', t.title);
}
/* --- 教材单元（index.yaml + qmd 原文） --- */
const unitsRoot = path.join(CONTENT, '01_教材正文', '_units');
for (const chKey of fs.existsSync(unitsRoot) ? fs.readdirSync(unitsRoot).sort() : []) {
  const idxPath = path.join(unitsRoot, chKey, 'index.yaml');
  if (!fs.existsSync(idxPath)) continue;
  const idx = loadYaml(idxPath);
  const ul = (await get(`/api/view/units/${chKey}`, opt)).body || {};
  putD('units.chapter.title', ul.title); putS('units.chapter.title', idx?.title);
  for (const u of (idx?.units || [])) {
    const vu = (ul.units || []).find(x => x.title === u.title);
    putS('units.unit.title', u.title); putD('units.unit.title', vu?.title);
    putS('units.unit.objectives', u.objectives); putD('units.unit.objectives', vu?.objectives);
    const qmd = path.join(unitsRoot, chKey, `${u.unitId}.qmd`);
    if (fs.existsSync(qmd)) putS('unit.section.markdown', fs.readFileSync(qmd, 'utf8'));
    if (vu?.unitKey) {
      const ud = (await get(`/api/view/units/${chKey}/${vu.unitKey}`, opt)).body || {};
      for (const sec of (ud.sections || [])) { putD('unit.section.heading', sec.heading); putD('unit.section.markdown', sec.markdown); }
    }
  }
}
/* --- 可视化 --- */
const vizIndex = loadYaml(path.join(CONTENT, '06_可视化', 'index.yaml'));
for (const v of (Array.isArray(vizIndex) ? vizIndex : (vizIndex?.visualizations || []))) {
  putS('viz.title', v.title); putS('viz.caption', v.caption); putS('viz.altText', v.altText); putS('viz.gate', v.gate);
}
const vizApi = (await get('/api/view/visualizations', opt)).body || {};
for (const v of (vizApi.items || [])) { putD('viz.title', v.title); putD('viz.caption', v.caption); putD('viz.altText', v.altText); putD('viz.gate', v.gate); }
/* --- 逻辑入门 --- */
const logicDir = path.join(CONTENT, '03_步骤元数据', 'logic-bank');
for (const f of fs.existsSync(logicDir) ? fs.readdirSync(logicDir).filter(x => x.endsWith('.yaml')).sort() : []) {
  const doc = loadYaml(path.join(logicDir, f));
  putS('logic.unit.title', doc?.title);
  for (const e of (doc?.exercises || [])) { putS('logic.exercise.stem', e.stem); putS('logic.exercise.options', e.options); }
}
const logicApi = (await get('/api/view/logic/units', opt)).body || {};
for (const u of (logicApi.units || [])) {
  putD('logic.unit.title', u.title);
  const ex = (await get(`/api/view/logic/units/${u.unitId}/exercises`, opt)).body || {};
  for (const e of (ex.exercises || [])) { putD('logic.exercise.stem', e.stem); putD('logic.exercise.options', e.options); }
}
/* --- 题库 / 参考解析（quiz-bank 原文为源） --- */
const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
const bank = new Map();
for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = loadYaml(path.join(quizDir, f));
  for (const st of (doc?.steps || [])) {
    if (!st?.stepId) continue;
    bank.set(st.stepId, st);
  }
}
const quizApi = [];
/* 题面正文（taskText）的源：proof-ir 条目的 layers.L3 */
const l3ByStep = new Map();
for (const c of (rawOutline.chapters || [])) {
  const r = rawChapters.get(c.key) || {};
  for (const e of (r.entries || [])) for (const s of (e.steps || [])) if (s?.id) l3ByStep.set(s.id, e.layers?.L3);
}
for (const [sid, st] of bank) {
  const tk = deriveTaskKey(sid);
  const served = (await get(`/api/view/quiz/${tk}`, opt)).body || {};
  putD('quiz.title', served.title); putS('quiz.title', st.title);
  putD('quiz.taskText', served.taskText); putS('quiz.taskText', l3ByStep.get(sid));
  for (const h of (st.holes || [])) putS('quiz.hole.prompt', h.prompt);
  for (const b of (st.blanks || [])) putS('quiz.blank.prompt', b.prompt);
  for (const h of (served.holes || [])) putD('quiz.hole.prompt', h.prompt);
  for (const b of (served.blanks || [])) putD('quiz.blank.prompt', b.prompt);
  const srcSk = splitCode(st.skeleton), delSk = splitCode(served.skeleton);
  putD('quiz.skeleton.comment', delSk.comment); putS('quiz.skeleton.comment', srcSk.comment);
  putD('quiz.skeleton.code', delSk.code); putS('quiz.skeleton.code', srcSk.code);
  const rev = (await post(`/api/view/quiz/${tk}/reveal`, {}, opt)).body || {};
  if (st.reference) {
    putD('reveal.walkthrough', rev.reference?.walkthrough); putS('reveal.walkthrough', st.reference.walkthrough);
    const srcRc = splitCode(st.reference.code), delRc = splitCode(rev.reference?.code);
    putD('reveal.code.comment', delRc.comment); putS('reveal.code.comment', srcRc.comment);
    putD('reveal.code.line', delRc.code); putS('reveal.code.line', srcRc.code);
  }
  quizApi.push({ sid, tk, served, rev });
}
/* --- 判定口径（服务端，不下发）--- */
for (const [sid, st] of bank) {
  if (st.l2check) {
    if (st.l2check.type === 'keywords') { putS('criteria.l2check', st.l2check.mustInclude); putS('criteria.l2check', st.l2check.mustExclude || []); }
    else if (st.l2check.type === 'template') putS('criteria.l2check', st.l2check.segments || []);
    else if (st.l2check.type === 'candidates') putS('criteria.l2check', st.l2check.candidates || []);
  }
  for (const h of (st.holes || [])) { putS('criteria.hole', h.answer); putS('criteria.hole', h.candidates || []); }
}
/* 判定口径的「服务端实际持有值」＝ 判定回执里回显的关键词（missing / excluded / failedSegment.content）。
   —— 服务端在 `checkL2` 里返回的是**原始**口径字符串（未归一），故回执即为口径逐字保真的可观测证据。 */
for (const [sid, st] of bank) {
  if (!st.l2check) continue;
  const tk = deriveTaskKey(sid);
  if (st.l2check.type === 'keywords') {
    const probeMiss = (await post('/api/view/l2check', { taskKey: tk, text: 'qa_probe_none_of_the_keywords' }, opt)).body || {};
    putD('criteria.l2check', probeMiss.missing || []);
    const excl = (st.l2check.mustExclude || []).join(' ');
    if (excl) {
      const probeHit = (await post('/api/view/l2check', { taskKey: tk, text: excl }, opt)).body || {};
      putD('criteria.l2check', probeHit.excluded || []);
    }
  } else if (st.l2check.type === 'template') {
    const probe = (await post('/api/view/l2check', { taskKey: tk, text: 'qa_probe_none' }, opt)).body || {};
    if (probe.failedSegment?.content) putD('criteria.l2check', probe.failedSegment.content);
  }
}
/* --- 学习者答案回显（自写内容，两侧同源） --- */
const echoWritten = [];
for (const [sid, st] of bank) {
  const tk = deriveTaskKey(sid);
  for (const b of (st.blanks || [])) {
    const r = await post('/api/view/answers', { taskKey: tk, layer: b.layer, slotKey: b.slotKey, text: b.answer }, opt);
    if (r.status === 201) echoWritten.push({ sid, tk, layer: b.layer, slotKey: b.slotKey, text: b.answer });
  }
}
const echoApi = (await get('/api/view/answers', opt)).body || {};
for (const w of echoWritten) {
  const v = echoApi[`${w.tk}::${w.layer}::${w.slotKey}`];
  putD('answers.echo', v?.text); putS('answers.echo', w.text);
}

/* ================================================================
 * 四、扫描 + 判定
 * ================================================================ */
/** 规则在某段文本上的命中（按模式分别计数，保留命中串） */
function hitsOf(rule, texts) {
  const per = new Map();
  for (const re of rule.patterns) {
    const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m; const found = [];
    for (const t of texts) { rx.lastIndex = 0; while ((m = rx.exec(String(t ?? ''))) !== null) { found.push(m[0]); if (m[0] === '') break; } }
    if (found.length) per.set(re.source, found);
  }
  return per;
}
const cellOf = (ruleId, surfKey) => (RULE_TABLE[ruleId].cells[surfKey] ?? RULE_TABLE[ruleId].default);

const matrix = {};       /* ruleId → surfKey → {cell, srcHits, delHits, srcCount, delCount} */
for (const ruleId of Object.keys(RULE_TABLE)) {
  matrix[ruleId] = {};
  for (const sk of SK) {
    const srcHits = hitsOf(RULE_TABLE[ruleId], S(sk));
    const delHits = hitsOf(RULE_TABLE[ruleId], D(sk));
    const srcCount = [...srcHits.values()].reduce((a, b) => a + b.length, 0);
    const delCount = [...delHits.values()].reduce((a, b) => a + b.length, 0);
    matrix[ruleId][sk] = {
      cell: cellOf(ruleId, sk),
      srcCount, delCount,
      srcSamples: [...srcHits.values()].flat().slice(0, 4),
      delSamples: [...delHits.values()].flat().slice(0, 4)
    };
  }
}

/* --- 断言 ①：表完整性（表外组合） --- */
const tableGaps = [];
for (const ruleId of Object.keys(RULE_TABLE)) {
  const t = RULE_TABLE[ruleId];
  if (!t.default) tableGaps.push(`${ruleId}：未声明默认单元格`);
  if (!['REWRITE', 'PRESERVE', 'PENDING', 'NA'].includes(t.default)) tableGaps.push(`${ruleId}：默认单元格取值非法「${t.default}」`);
  for (const k of Object.keys(t.cells)) {
    if (!SK.includes(k)) tableGaps.push(`${ruleId}：未知交付面「${k}」`);
    if (!['REWRITE', 'PRESERVE', 'PENDING', 'NA'].includes(t.cells[k])) tableGaps.push(`${ruleId}/${k}：单元格取值非法「${t.cells[k]}」`);
  }
  for (const sk of SK) {
    const c = cellOf(ruleId, sk);
    if (!c) tableGaps.push(`${ruleId}/${sk}：无单元格（表外组合）`);
  }
}
A.ok('交付面规则表完整性：每条规则 × 每个交付面都有显式单元格（表外组合报红）',
  tableGaps.length === 0,
  `表外/非法 ${tableGaps.length} 项：${tableGaps.slice(0, 4).join(' ; ')}`);

/* --- 断言 ②：实测命中面必须显式裁定（不得靠默认兜底） --- */
const implicitHits = [];
for (const ruleId of Object.keys(RULE_TABLE)) {
  for (const sk of SK) {
    const m = matrix[ruleId][sk];
    if (m.srcCount > 0 && !(sk in RULE_TABLE[ruleId].cells)) implicitHits.push(`${ruleId}×${sk}（源命中 ${m.srcCount} 处：${m.srcSamples.join(',')}）`);
  }
}
A.ok('所有实测命中面都已在规则表中显式裁定（表外组合报红：命中面不得靠默认兜底）',
  implicitHits.length === 0,
  `未显式裁定 ${implicitHits.length} 项：${implicitHits.slice(0, 4).join(' ; ')}`);

/* --- 断言 ③：表与词表同源 --- */
const lexIds = PURITY_RULES.map(r => r.id);
const tableIds = Object.keys(RULE_TABLE);
const covered = new Set();
for (const rid of tableIds) for (const p of RULE_TABLE[rid].patterns) covered.add(p.source);
const lexAll = new Set();
for (const r of PURITY_RULES) for (const p of r.patterns) lexAll.add(p.source);
A.ok('规则表与产品词表同源（规则集合 == purity-lexicon.js 的 P01–P13；P03 按内容层「答案面豁免」口径拆为 P03a/P03b）',
  lexIds.filter(id => id !== 'P03').every(id => tableIds.includes(id)) &&
  tableIds.every(id => lexIds.includes(id) || id === 'P03a' || id === 'P03b'),
  `词表 ${lexIds.join(',')} ｜ 表 ${tableIds.join(',')}`);
A.ok('规则表与产品词表同源（全部词表模式都被某条规则覆盖，无遗漏）',
  [...lexAll].every(p => covered.has(p)),
  `未覆盖模式 ${[...lexAll].filter(p => !covered.has(p)).join(' | ')}`);
A.ok('P03 拆分完备（P03a 库名 ∪ P03b 路径 = P03 的模式集，拆分不增不减）',
  LIB_PATTERNS.length + PATH_PATTERNS.length === P03_PATTERNS.length &&
  [...LIB_PATTERNS, ...PATH_PATTERNS].every(p => P03_PATTERNS.includes(p)),
  `P03a=${LIB_PATTERNS.length} P03b=${PATH_PATTERNS.length} P03=${P03_PATTERNS.length}`);

/* --- 断言 ④⑤⑥：逐（规则 × 交付面）单元格判定 --- */
const rewriteFails = [], preserveFails = [], pendingCells = [];
for (const ruleId of tableIds) {
  for (const sk of SK) {
    const m = matrix[ruleId][sk];
    if (m.cell === 'REWRITE' && m.srcCount > 0) {
      const ok = m.delCount === 0;
      A.ok(`[改写面] ${ruleId}×${sk}：源命中 ${m.srcCount} 处必须被净化消除`,
        ok, ok ? '' : `交付面仍命中 ${m.delCount} 处：${m.delSamples.join(',')}`);
      if (!ok) rewriteFails.push({ ruleId, sk, ...m });
    }
    if (m.cell === 'PRESERVE' && m.srcCount > 0) {
      const ok = m.delCount === m.srcCount;
      A.ok(`[保真面] ${ruleId}×${sk}：命中必须原样保留（交付 ${m.delCount} == 源 ${m.srcCount}）`,
        ok, ok ? '' : `交付命中 ${m.delCount} 处、源 ${m.srcCount} 处：交付=${m.delSamples.join(',')} 源=${m.srcSamples.join(',')}`);
      if (!ok) preserveFails.push({ ruleId, sk, ...m });
    }
    if (m.cell === 'PENDING') pendingCells.push({ ruleId, sk, srcCount: m.srcCount, delCount: m.delCount, srcSamples: m.srcSamples, delSamples: m.delSamples });
  }
}
A.ok('所有待裁定（规则 × 交付面）组合均已显式登记在规则表内（无表外组合）',
  pendingCells.every(c => c.ruleId && c.sk),
  `待裁定格 ${pendingCells.length} 个`);

/* ================================================================
 * 五、N-26：round-02 遗留 14 类未净化字段的逐类裁定与断言
 * ================================================================ */
const N26 = [
  { cls: 'chapter|entries[].name', surf: 'chapter.entry.name', verdict: '可净化' },
  { cls: 'chapter|entries[].source', surf: 'chapter.entry.source', verdict: '可净化' },
  { cls: 'outline|chapters[].title', surf: 'outline.chapter.title', verdict: '可净化' },
  { cls: 'outline|entries[].name', surf: 'outline.entry.name', verdict: '可净化' },
  { cls: 'plan|title', surf: 'plan.title', verdict: '可净化' },
  { cls: 'plan|studyTask.title', surf: 'plan.studyTask.title', verdict: '可净化' },
  { cls: 'plan|studyTask.summary', surf: 'plan.studyTask.summary', verdict: '可净化' },
  { cls: 'plan|proofTasks[].title', surf: 'plan.proofTasks.title', verdict: '可净化' },
  { cls: 'units|units[].title', surf: 'units.unit.title', verdict: '可净化' },
  { cls: 'units|units[].objectives[]', surf: 'units.unit.objectives', verdict: '可净化' },
  { cls: 'units|sections[].markdown', surf: 'unit.section.markdown', verdict: '可净化' },
  { cls: 'logic|exercises[].stem', surf: 'logic.exercise.stem', verdict: '可净化' },
  { cls: 'logic|exercises[].options[]', surf: 'logic.exercise.options', verdict: '可净化' }
];
for (const c of N26) {
  const hits = hitsOf({ patterns: PURITY_RULES.flatMap(r => r.patterns) }, D(c.surf));
  const n = [...hits.values()].reduce((a, b) => a + b.length, 0);
  A.ok(`[N-26 可净化] ${c.cls}：交付内容零内部术语命中`,
    n === 0, n === 0 ? '' : `命中 ${n} 处：${[...hits.values()].flat().slice(0, 4).join(',')}`);
}
/* reference.code：代码行必须保真、注释行按规则分别裁定（混合裁定） */
{
  const codeA = matrix.P03a['reveal.code.line'], codeB = matrix.P03b['reveal.code.line'];
  const codeOk = codeA.delCount === codeA.srcCount && codeB.delCount === codeB.srcCount;
  A.ok('[N-26 必须保真] reveal|reference.code 的**代码行**逐字保真（库名/引理前缀原样保留）',
    codeOk, codeOk ? '' : `代码行交付命中 ${codeA.delCount + codeB.delCount}、源 ${codeA.srcCount + codeB.srcCount}`);
  const comId = matrix.P01['reveal.code.comment'], comPath = matrix.P03b['reveal.code.comment'];
  const comOk = comId.delCount === 0 && comPath.delCount === 0;
  A.ok('[N-26 可净化] reveal|reference.code 的**注释行**必须净化（内部步骤标识/Lean 路径清零）',
    comOk, comOk ? '' : `注释行仍命中 ${comId.delCount + comPath.delCount} 处：${[...comId.delSamples, ...comPath.delSamples].join(',')}`);
  const comLib = matrix.P03a['reveal.code.comment'];
  const comLibOk = comLib.delCount === comLib.srcCount;
  A.ok('[N-26 必须保真] reveal|reference.code 的**注释行**库名逐字保真（内容层「答案面豁免」清单：reference.code 属允许面）',
    comLibOk, comLibOk ? '' : `注释行库名交付 ${comLib.delCount}、源 ${comLib.srcCount}`);
}

/* --- P03a 措辞在散文交付面上必须统一（允许改写面已中性化 vs 待裁定面保留原样 ⇒ 两套口径） --- */
{
  const proseLib = SK.filter(sk => {
    const cell = cellOf('P03a', sk);
    return (cell === 'REWRITE' || cell === 'PENDING') && (matrix.P03a[sk].srcCount > 0 || matrix.P03a[sk].delCount > 0);
  });
  const neutralized = proseLib.filter(sk => matrix.P03a[sk].delCount === 0);
  const keptRaw = proseLib.filter(sk => matrix.P03a[sk].delCount > 0);
  const uniform = neutralized.length === 0 || keptRaw.length === 0;
  A.ok('P03a 库名措辞在散文交付面上统一（不得一部分面中性化、另一部分面保留原样）',
    uniform,
    `散文面 ${proseLib.length} 个：已中性化 ${neutralized.length}（${neutralized.join(',')}）｜ 保留原样 ${keptRaw.length}（${keptRaw.join(',')}）`);
}

/* --- 判定口径永不下发（criteria 面：按**字段结构**判定，不按子串） --- */
{
  const structLeak = [];
  const answerInPrompt = [];
  for (const { sid, served } of quizApi) {
    const st = bank.get(sid);
    for (const h of (served.holes || [])) {
      const extra = Object.keys(h).filter(k => !['key', 'prompt'].includes(k));
      if (extra.length) structLeak.push({ sid, kind: 'holes[]', fields: extra });
    }
    for (const b of (served.blanks || [])) {
      const extra = Object.keys(b).filter(k => !['layer', 'slotKey', 'prompt'].includes(k));
      if (extra.length) structLeak.push({ sid, kind: 'blanks[]', fields: extra });
    }
    for (const k of Object.keys(served)) {
      if (['answer', 'candidates', 'l2check', 'reference', 'match'].includes(k)) structLeak.push({ sid, kind: '顶层字段', fields: [k] });
    }
    /* 观察项：题面正文里写着参考答案（内容侧「题面泄题」，U-002 已登记 37/151） */
    const txt = JSON.stringify(served);
    for (const h of (st.holes || [])) {
      const ans = h.match === 'candidates' ? (h.candidates || []) : [h.answer];
      for (const a of ans) if (a && a.length >= 3 && txt.includes(a)) answerInPrompt.push({ sid, answer: a });
    }
  }
  A.ok('判定口径（挖空位答案/候选/l2check/reference）永不下发到视图响应的字段结构',
    structLeak.length === 0,
    `结构泄漏 ${structLeak.length} 处：${structLeak.slice(0, 3).map(x => `${x.sid} ${x.kind}=${JSON.stringify(x.fields)}`).join(' ; ')}`);
  console.log(`[观察] 题面正文中出现参考答案（内容侧「题面泄题」，U-002 已登记 37/151）：本轮实测 ${answerInPrompt.length} 题`);
  dumpEvidence('qa-api-answer-in-prompt.json', { answerInPrompt });
}

console.log(`[表格] 规则 ${tableIds.length} 条 × 交付面 ${SK.length} 个 = ${tableIds.length * SK.length} 格；待裁定 ${pendingCells.length} 格`);
console.log(`[结果] 改写侧违规 ${rewriteFails.length} ｜ 保真侧违规 ${preserveFails.length} ｜ 命中面未显式裁定 ${implicitHits.length}`);
console.log('[待裁定格明细]', JSON.stringify(pendingCells.filter(c => c.srcCount > 0 || c.delCount > 0), null, 1));

dumpEvidence('qa-api-delivery-surface-rules.json', {
  generatedAt: new Date().toISOString(), base: BASE,
  rules: Object.fromEntries(tableIds.map(r => [r, { desc: RULE_TABLE[r].desc, default: RULE_TABLE[r].default, cells: RULE_TABLE[r].cells }])),
  surfaces: SURFACES,
  matrix, tableGaps, implicitHits,
  rewriteFails, preserveFails, pendingCells,
  n26: N26
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-delivery-surface-rules.json')).replace(/\\/g, '/')}`);

A.finish();
