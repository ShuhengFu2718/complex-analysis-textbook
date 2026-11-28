import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { initQuiz, getQuiz, reloadQuiz } from './quiz.js';
import { runLean, busy, parseDiagnostics, parseGoal, initCompiler, compilerStats } from './compile.js';
import { checkFills, assembleSkeleton, checkL2 } from './verify-engine.js';
import { readLearner, updateLearner, SKIP_WRITE, readDiscussions, updateDiscussions } from './store.js';
import { loadEdition } from './edition.js';
import { createIdentityMiddleware } from './identity.js';
import { purge, PURGE_CATEGORIES } from './purge.js';
import { rebuildTaskKeys, fromTaskKey, toTaskKey, toEntryKey, fromEntryKey, taskKeysReady, neutralMessage, learnerText, learnerProse, learnerReference, learnerSkeleton, stripLibNames } from './view-projector.js';
import { buildPath, ENTRY_VALUES } from './path.js';
import * as pathMod from './path.js';
import { logicPathContext, listUnits, getUnit, getExercise } from './logic.js';
import { judgeExercise } from './logic-engine.js';
import { getChapterUnits, aggregateChapterMarkdown, unitWarnings, findUnitByKey, allChapterKeys } from './units.js';
import { initChapterPlans, projectChapterPlan, getChapterCounts } from './chapter-plan.js';
import { listVisualizations, getVisualization, blockedVisualizations } from './viz.js';
import {
  DATA_DIR, WEB_DIST, CONTENT_MISSING,
  PROOF_IR_DIR, QUIZ_BANK_DIR, TEXTBOOK_DIR, LAKE_DIR, CHAPTER_PLAN_DIR
} from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 5175;
const COURSE_DIR = PROOF_IR_DIR;
const QUIZ_DIR = QUIZ_BANK_DIR;
const LEARNERS_DIR = path.join(DATA_DIR, 'learners');

/* 内容根缺失时不得静默以空课程启动：给出明确提示并以非零码退出 */
if (CONTENT_MISSING) {
  console.error('[config] 内容目录缺失：未找到课程内容根。请确认安装目录内包含课程内容文件夹，'
    + '或通过环境变量指定内容目录后重试。');
  process.exit(1);
}

/* ---------------- 课程数据库（proof-ir SSOT，热重载） ---------------- */

let course = [];
let courseLoadedAt = null;

function loadCourse() {
  const files = fs.readdirSync(COURSE_DIR).filter(f => f.endsWith('.yaml')).sort();
  course = files.map(f => {
    const y = yaml.load(fs.readFileSync(path.join(COURSE_DIR, f), 'utf8'));
    return {
      chapter: y.chapter,
      key: y.chapter_key || y.chapterKey,
      title: y.title,
      /* v1.6.1 BE-4（A10，qa-content-schema-fallback 期望断言口径）：两套章级 schema 的跨名回落。
         B 套（Ch01/Ch02）无 entry_layer ⇒ 回落 layers_legend 存在时取 'L3'；
         B 套无 source ⇒ 回落 statements_file/chapters_file 组装同构对象
         （键序 textbook/statements/proofs 与断言的期望值一致）。 */
      entryLayer: y.entry_layer ?? y.entryLayer ?? (y.layers_legend ? 'L3' : null),
      source: y.source ?? (y.statements_file
        ? { textbook: null, statements: y.statements_file, proofs: y.chapters_file ?? null }
        : null),
      entries: (y.theorems || []).map(t => ({
        id: t.id,
        name: t.name || null,
        statement: t.statement || '',
        source: t.source || '',
        difficulty: t.difficulty ?? null,
        textAnchor: t.text_anchor || t.textAnchor || '',
        depends: t.depends || [],
        layers: t.layers || null,
        exitCheck: t.exit_check || t.exitCheck || null,
        steps: (t.steps || []).map(s => ({
          id: s.id, kind: s.kind || null, role: s.role || null, lemma: s.lemma || null,
          intent: s.intent || '', difficulty: s.difficulty ?? null,
          /* 步骤依赖字段名兼容（QA-01-content-001）：proof-ir 中 13/15 章用 depends、
             2 章用 deps；只读 deps 会让 13 章的步骤依赖图恒为空。优先取非空 deps，否则回退 depends。 */
          deps: (Array.isArray(s.deps) && s.deps.length) ? s.deps : (Array.isArray(s.depends) ? s.depends : []),
          hints: s.hints || [], distractors: s.distractors || [], layers: s.layers || null
        }))
      }))
    };
  });
  courseLoadedAt = new Date().toISOString();
  const steps = course.reduce((n, c) => n + c.entries.reduce((m, e) => m + e.steps.length, 0), 0);
  console.log(`[course] ${course.length} chapters, ${course.reduce((n, c) => n + c.entries.length, 0)} entries, ${steps} steps (loaded ${courseLoadedAt})`);
  /* v1.5：内容加载完成后重建不透明任务键映射（taskKey ↔ stepId） */
  rebuildTaskKeys(course);
  /* v1.6：章节任务编排层随内容一并重载并交叉校验 */
  initChapterPlans(course);
}

loadCourse();
loadCourse.sig = fs.readdirSync(COURSE_DIR).filter(f => f.endsWith('.yaml'))
  .map(f => fs.statSync(path.join(COURSE_DIR, f)).mtimeMs).join('|') + `#${fs.readdirSync(COURSE_DIR).filter(f => f.endsWith('.yaml')).length}`;
setInterval(() => {
  try {
    const files = fs.readdirSync(COURSE_DIR).filter(f => f.endsWith('.yaml'));
    const sig = files.map(f => fs.statSync(path.join(COURSE_DIR, f)).mtimeMs).join('|') + `#${files.length}`;
    if (sig !== loadCourse.sig) { loadCourse.sig = sig; loadCourse(); reloadQuiz(); console.log('[course] proof-ir changed -> reloaded'); }
  } catch { /* ignore */ }
}, 5000);

/* v1.6：章节任务清单独立热重载（编排变更不必等 proof-ir 变更） */
let planSig = null;
const planSignature = () => {
  if (!CHAPTER_PLAN_DIR || !fs.existsSync(CHAPTER_PLAN_DIR)) return 'missing';
  const files = fs.readdirSync(CHAPTER_PLAN_DIR).filter(f => f.endsWith('.yaml')).sort();
  return files.map(f => `${f}:${fs.statSync(path.join(CHAPTER_PLAN_DIR, f)).mtimeMs}`).join('|') + `#${files.length}`;
};
planSig = planSignature();
setInterval(() => {
  try {
    const sig = planSignature();
    if (sig !== planSig) { planSig = sig; initChapterPlans(course); console.log('[plan] 章节任务清单变更 -> 已重载'); }
  } catch { /* ignore */ }
}, 5000);

/* ---------------- 发行版（v1.4：唯一差异声明源，非法组合拒绝启动） ---------------- */

const EDITION = loadEdition();

/* ---------------- 学习者身份（web=cookie / local=本地标识文件；业务层零感知） ---------------- */

const learner = createIdentityMiddleware(EDITION.identity);

/* 学习者分桶读写与共享讨论区存储见 store.js（原子写 tmp+rename，五字段默认结构零迁移） */

/* ---------------- REST API ---------------- */

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(learner);

const allSteps = () => course.flatMap(c => c.entries.flatMap(e => e.steps.map(s => ({ chapter: c.key, entry: e.id, ...s }))));

/* 题库（quiz-bank）加载：与 proof-ir 按 step id 对齐，5s 热重载 */
initQuiz({ dir: QUIZ_DIR, allStepIds: () => new Set(allSteps().map(s => s.id)) });

app.get('/api/health', (_req, res) => res.json({ ok: true, courseLoadedAt, compiler: compilerStats() }));
app.get('/api/me', (req, res) => res.json({ learnerId: req.learnerId, short: req.learnerId.slice(0, 4) }));

/* v1.4：发行版只读下发（前端发行版事实唯一来源） */
app.get('/api/edition', (_req, res) => res.json({ edition: EDITION.edition, dataManagement: EDITION.dataManagement, about: EDITION.about }));

/* v1.4：本地数据清除（仅 local 版注册；web 版请求 404 双保险） */
if (EDITION.dataManagement) {
  app.post('/api/purge', (req, res) => {
    const { categories } = req.body || {};
    if (!Array.isArray(categories) || !categories.length) return res.status(400).json({ error: 'categories required' });
    const unknown = categories.filter(c => !PURGE_CATEGORIES.includes(c));
    if (unknown.length) return res.status(400).json({ error: `unknown categories: ${unknown.join(',')}` });
    res.json({ results: purge(categories, req.learnerId) });
  });
}

app.get('/api/outline', (req, res) => {
  const mine = readLearner(req.learnerId);
  res.json({
    loadedAt: courseLoadedAt,
    chapters: course.map(c => ({
      chapter: c.chapter, key: c.key, title: c.title, entryLayer: c.entryLayer,
      entries: c.entries.map(e => ({
        id: e.id, name: e.name, statement: e.statement, difficulty: e.difficulty,
        steps: e.steps.map(s => ({ id: s.id, difficulty: s.difficulty, done: !!mine.progress[s.id]?.done }))
      }))
    }))
  });
});

app.get('/api/chapters/:key', (req, res) => {
  const c = course.find(x => x.key === req.params.key);
  if (!c) return res.status(404).json({ error: 'chapter not found' });
  const mine = readLearner(req.learnerId);
  res.json({ ...c, entries: c.entries.map(e => ({ ...e, steps: e.steps.map(s => ({ ...s, done: !!mine.progress[s.id]?.done })) })) });
});

app.get('/api/progress', (req, res) => res.json(readLearner(req.learnerId).progress));

/* 既有写入处理逻辑（具名函数，供既有路由与视图化路由共用；语义零变化）。
   v1.6.1 BE-1：全部写处理改为 async + updateLearner 互斥（锁内 read→改→write），
   同一学习者的并发写不再互相覆盖（A7 丢失更新根治）。响应体与错误码逐字节不变；
   Express 4 不接住 async 拒绝 ⇒ 写盘异常经 next(err) 交给统一错误体（与旧同步抛错同路径）。 */
const handleProgress = async (req, res, next) => {
  const { stepId, done } = req.body || {};
  /* done 必须是布尔（QA-01-api-001）：字符串 "false" 是真值会被当作「已完成」；
     缺字段会静默清除既有完成态（学习数据丢失）。两者一律 400。 */
  if (typeof done !== 'boolean') return res.status(400).json({ error: 'done must be boolean' });
  if (typeof stepId !== 'string' || !allSteps().some(s => s.id === stepId)) return res.status(400).json({ error: 'unknown stepId' });
  try {
    await updateLearner(req.learnerId, data => {
      if (done) data.progress[stepId] = { done: true, at: new Date().toISOString() };
      else delete data.progress[stepId];
    });
  } catch (e) { return next(e); }
  res.json({ stepId, done });
};
app.post('/api/progress', handleProgress);

app.get('/api/notes', (req, res) => {
  const list = readLearner(req.learnerId).notes;
  /* 空值过滤参数按「有过滤」处理（QA-05-api-003）：`?stepId=` 是显式过滤但值为空，
     旧实现把它当 falsy ⇒ 全量下发，学习者以为过滤生效了。 */
  const f = req.query.stepId;
  res.json((f !== undefined && f !== null ? list.filter(n => n.stepId === f) : list).slice().sort((a, b) => b.at.localeCompare(a.at)));
});

app.post('/api/notes', async (req, res, next) => {
  const { stepId = null, text } = req.body || {};
  /* 类型/长度/归属校验（QA-01-api-005 / -006 / -009）：
     与 /api/answers、/api/l2check 同口径 —— 文本必须是字符串、上限 2000 字；
     携带的 stepId 必须真实存在，否则笔记挂在不存在的步骤上（视图层 taskKey 变 null，无法寻址/删除）。 */
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'text required' });
  const t = text.trim();
  if (t.length > 2000) return res.status(400).json({ error: 'text too long (max 2000)' });
  if (stepId !== null && stepId !== undefined && stepId !== '') {
    if (typeof stepId !== 'string' || !allSteps().some(s => s.id === stepId)) {
      return res.status(400).json({ error: 'unknown stepId' });
    }
  }
  let note;
  try {
    await updateLearner(req.learnerId, data => {
      note = { id: crypto.randomUUID(), stepId, text: t, at: new Date().toISOString() };
      data.notes.push(note);
    });
  } catch (e) { return next(e); }
  res.status(201).json(note);
});

app.delete('/api/notes/:id', async (req, res, next) => {
  let removed = null, notFound = false;
  try {
    await updateLearner(req.learnerId, data => {
      const i = data.notes.findIndex(n => n.id === req.params.id);
      if (i < 0) { notFound = true; return SKIP_WRITE; }
      [removed] = data.notes.splice(i, 1);
    });
  } catch (e) { return next(e); }
  if (notFound) return res.status(404).json({ error: 'not found' });
  res.json(removed);
});

app.get('/api/bookmarks', (req, res) => res.json(readLearner(req.learnerId).bookmarks));

app.post('/api/bookmarks', async (req, res, next) => {
  const { entryId } = req.body || {};
  if (!course.some(c => c.entries.some(e => e.id === entryId))) return res.status(400).json({ error: 'unknown entryId' });
  let data;
  try {
    data = await updateLearner(req.learnerId, d => {
      const i = d.bookmarks.indexOf(entryId);
      if (i >= 0) d.bookmarks.splice(i, 1); else d.bookmarks.push(entryId);
    });
  } catch (e) { return next(e); }
  res.json({ bookmarks: data.bookmarks });
});

app.get('/api/discussions', (req, res) => {
  const list = readDiscussions();
  /* 空值过滤参数按「有过滤」处理（QA-05-api-003）：与 /api/notes 同口径 */
  const f = req.query.chapterKey;
  res.json((f !== undefined && f !== null ? list.filter(d => d.chapterKey === f) : list)
    .slice().sort((a, b) => b.at.localeCompare(a.at)));
});

/* v1.6.1 BE-1：讨论区是全局单文件的读-改-写，同样走互斥（并发发帖不丢帖，A7 断言面） */
app.post('/api/discussions', async (req, res, next) => {
  const { chapterKey = null, text } = req.body || {};
  /* 类型校验（QA-01-api-009）：数字等非字符串此前被 String() 强转后落库 */
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'text required' });
  if (chapterKey !== null && chapterKey !== undefined && chapterKey !== '' && typeof chapterKey !== 'string') {
    return res.status(400).json({ error: 'chapterKey must be string' });
  }
  let post;
  try {
    await updateDiscussions(list => {
      if (!list.length) {
        course.forEach(c => list.push({
          id: crypto.randomUUID(), chapterKey: c.key, author: '课程助手',
          text: `欢迎来到「${c.title}」讨论区。提问时请说明卡住的知识点与你的思路，便于同学定位上下文。`,
          at: new Date().toISOString()
        }));
      }
      post = { id: crypto.randomUUID(), chapterKey, author: `学生-${req.learnerId.slice(0, 4)}`, text: String(text).trim(), at: new Date().toISOString() };
      list.push(post);
    });
  } catch (e) { return next(e); }
  res.status(201).json(post);
});

/* ---------------- 教材正文（qmd）：v1.5 改造为「单元聚合视图」 ----------------
 * 结构 {key, file, markdown} 保持不变；优先按单元索引聚合全章单元正文，
 * 单元目录缺失时回退读取既有章级全文 qmd（保留既有可用部分）。 */

app.get('/api/textbook/:key', (req, res) => {
  const key = req.params.key;
  /* 键位白名单（QA-05-api-002）：穿越/编码形态（`..`、`%2e%2e%2f` 等）先于任何回退逻辑拒绝，
     否则「剥数字回退 Ch00」会把不存在的资源当 200 下发。 */
  if (!/^[a-z0-9-]{1,32}$/i.test(key)) return res.status(404).json({ error: neutralMessage(404) });
  const agg = aggregateChapterMarkdown(key);
  if (agg) return res.json({ key, file: `${key}-units`, markdown: agg });
  const n = key.replace(/[^0-9]/g, '').padStart(2, '0');
  const f = fs.readdirSync(TEXTBOOK_DIR).find(x => new RegExp(`^Ch${n}_.*\\.qmd$`, 'i').test(x));
  if (!f) return res.status(404).json({ error: neutralMessage(404) });
  const raw = fs.readFileSync(path.join(TEXTBOOK_DIR, f), 'utf8');
  const body = raw.replace(/^---\n[\s\S]*?\n---\n/, '');
  res.json({ key, file: f, markdown: body });
});

/* ---------------- 题库读取（v1.2）：骨架下发，答案与口径永不下发 ---------------- */

app.get('/api/quiz/:stepId', (req, res) => {
  const stepId = req.params.stepId;
  const step = allSteps().find(s => s.id === stepId);
  if (!step) return res.status(404).json({ error: 'unknown stepId' });
  const q = getQuiz(stepId);
  if (!q) return res.json({ stepId, mode: 'free' });
  const entry = course.flatMap(c => c.entries).find(e => e.steps.some(s => s.id === stepId));
  res.json({
    stepId, mode: 'level',
    title: learnerProse(q.title) || undefined,
    taskText: learnerProse(entry?.layers?.L3) || undefined,
    skeleton: learnerSkeleton(q.skeleton),
    holes: q.holes.map(h => ({ key: h.key, prompt: learnerProse(h.prompt) || undefined })),
    hasReference: !!q.reference,
    /* v1.3：L1/L2 填空槽位（prompt 下发，answer 永不下发）与 L2 判定口径存在性（口径明细不下发） */
    blanks: q.blanks.map(b => ({ layer: b.layer, slotKey: b.slotKey, prompt: learnerProse(b.prompt) })),
    hasL2check: !!q.l2check
  });
});

/* 参考代码与解析揭示（v1.3）：按需下发，无状态副作用 */
app.post('/api/quiz/:stepId/reveal', (req, res) => {
  const stepId = req.params.stepId;
  if (!allSteps().some(s => s.id === stepId)) return res.status(404).json({ error: 'unknown stepId' });
  const q = getQuiz(stepId);
  if (!q?.reference) return res.status(404).json({ error: 'no reference for this step' });
  res.json({ stepId, reference: learnerReference(q.reference) });
});

/* ---------------- L3 判卷 / 实时审查（共用单并发会话，120s 超时，编译+题库确定性判定） ---------------- */

const handleJudge = async (req, res) => {
  const { stepId = null, code, fills } = req.body || {};
  const hasFills = fills !== undefined && fills !== null && typeof fills === 'object';

  /* 未知 stepId 一律 400（QA-01-api-002）：该校验原先被关在 hasFills 分支内，
     不带 fills 时会一路走到真实编译并返回 200，与 progress/answers/l2check 口径不一致。 */
  if (stepId !== null && stepId !== undefined && stepId !== '') {
    if (typeof stepId !== 'string' || !allSteps().some(s => s.id === stepId)) {
      return res.status(400).json({ error: 'unknown stepId' });
    }
  }

  let submitCode = code;
  let quiz = null;
  let match = null;
  if (hasFills) {
    if (!stepId) return res.status(400).json({ error: 'stepId required' });
    quiz = getQuiz(stepId);
    if (quiz) {
      match = checkFills(quiz, fills);
      if (!match.ok) return res.status(400).json({ error: match.error });
      submitCode = assembleSkeleton(quiz.skeleton, fills);
    } else {
      /* 回退容错：无题库步骤带 fills → 按自由实验处理（键序拼接） */
      submitCode = Object.keys(fills).sort().map(k => String(fills[k] ?? '')).join('\n');
    }
  }
  if (!submitCode || !String(submitCode).trim()) return res.status(400).json({ error: 'code required' });
  if (busy()) return res.status(429).json({ error: '判卷排队已满，请稍后重试' });

  let r;
  try {
    r = await runLean({ kind: 'judge', tag: `learner ${req.learnerId.slice(0, 4)} | step ${stepId || 'scratch'}`, code: submitCode });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message || '编译失败' });
  }
  /* 自由实验模式也要带「未完成」信号（QA-02-formal-001）：否则未完成证明只能显示为「编译失败」，
     学习者无法区分「写错了」与「用 sorry 蒙混过关」。goal 与 /api/review 的口径同源（parseGoal）。 */
  if (!quiz) return res.json({ ...r, goal: parseGoal(r.raw) });   /* 自由实验：无 level 字段，但带 goal */
  /* 关卡判定：编译失败时也保留「哪些挖空位没过口径」的定位信息（QA-01-formal-010）。
     既有不变量「reason=compile ⇒ failedHoles 为空数组」保持不变（failedHoles 仍为空），
     定位信息另放 unfilledHoles：每项含挖空位键、口径类型，以及该位是否根本没填。 */
  const level = r.ok
    ? { passed: match.passed, reason: match.passed ? null : 'mismatch', failedHoles: match.failedHoles }
    : {
        passed: false,
        reason: 'compile',
        failedHoles: [],
        unfilledHoles: (match.failedHoles || []).map(h => ({
          key: h.key,
          type: h.type,
          filled: !!(fills && String(fills[h.key] ?? '').trim())
        }))
      };
  res.json({ ok: r.ok, output: r.output, ms: r.ms, level, goal: parseGoal(r.raw) });
};
app.post('/api/judge', handleJudge);

/* 实时审查（v1.3）：纯编译器信号（诊断/目标状态），不产生关卡结论（无 level 字段），结果不持久化 */
const handleReview = async (req, res) => {
  const { stepId = null, code } = req.body || {};
  /* 未知 stepId 一律 400（QA-01-api-002，与 judge 同口径） */
  if (stepId !== null && stepId !== undefined && stepId !== '') {
    if (typeof stepId !== 'string' || !allSteps().some(s => s.id === stepId)) {
      return res.status(400).json({ error: 'unknown stepId' });
    }
  }
  if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'code required' });
  if (busy()) return res.status(429).json({ busy: true, error: '判卷排队已满，请稍后重试' });
  let r;
  try {
    r = await runLean({ kind: 'review', tag: `review ${req.learnerId.slice(0, 4)} | step ${stepId || 'scratch'}`, code });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message || '编译失败' });
  }
  res.json({ ok: r.ok, diagnostics: parseDiagnostics(r.raw), goal: parseGoal(r.raw), output: r.output, ms: r.ms });
};
app.post('/api/review', handleReview);

/* ---------------- 非代码填空持久化（v1.3）：键 stepId::layer::slotKey ---------------- */

app.get('/api/answers', (req, res) => res.json(readLearner(req.learnerId).answers));

const handleAnswers = async (req, res, next) => {
  const { stepId, layer, slotKey, text } = req.body || {};
  if (!allSteps().some(s => s.id === stepId)) return res.status(400).json({ error: 'unknown stepId' });
  if (layer !== 'L1' && layer !== 'L2') return res.status(400).json({ error: 'layer must be L1|L2' });
  const slot = getQuiz(stepId)?.blanks?.find(b => b.layer === layer && b.slotKey === slotKey);
  if (!slot) return res.status(400).json({ error: 'unknown slot (not declared in quiz blanks)' });
  const t = String(text ?? '').trim();
  if (!t) return res.status(400).json({ error: 'text required' });
  if (t.length > 2000) return res.status(400).json({ error: 'text too long (max 2000)' });
  const key = `${stepId}::${layer}::${slotKey}`;
  let data;
  try {
    data = await updateLearner(req.learnerId, d => {
      d.answers[key] = { text: t, submittedAt: new Date().toISOString() };
    });
  } catch (e) { return next(e); }
  res.status(201).json({ key, ...data.answers[key] });
};
app.post('/api/answers', handleAnswers);

/* ---------------- 受限自然语言纯规则判定（v1.3）：三型口径，零 AI，结果不持久化 ---------------- */

const handleL2Check = (req, res) => {
  const { stepId, text } = req.body || {};
  if (!allSteps().some(s => s.id === stepId)) return res.status(400).json({ error: 'unknown stepId' });
  const q = getQuiz(stepId);
  if (!q?.l2check) return res.json({ stepId, supported: false });
  const t = String(text ?? '');
  if (!t.trim()) return res.status(400).json({ error: 'text required' });
  if (t.length > 2000) return res.status(400).json({ error: 'text too long (max 2000)' });
  const r = checkL2(q.l2check, t);
  res.json({ stepId, supported: true, type: q.l2check.type, ...r });
};
app.post('/api/l2check', handleL2Check);

/* ---------------- 学习模式（v1.3）：全局持久化，四值枚举 ---------------- */

app.get('/api/learnmode', (req, res) => res.json({ learnMode: readLearner(req.learnerId).learnMode }));

app.post('/api/learnmode', async (req, res, next) => {
  const { learnMode } = req.body || {};
  if (!['L1', 'L2', 'L3', 'L4'].includes(learnMode)) return res.status(400).json({ error: 'learnMode must be one of L1|L2|L3|L4' });
  try {
    await updateLearner(req.learnerId, data => { data.learnMode = learnMode; });
  } catch (e) { return next(e); }
  res.json({ learnMode });
});

/* ---------------- v1.5 视图化写入入口（C-2 严格解读）
 *
 * 学习者界面只与本组入口交互：请求/响应均以不透明任务键 taskKey 承载步骤关联，
 * 内部主键 stepId 不出现在下发响应中。入口完成键互换后调用**同一既有实现**
 * （不复制判定链路，判定口径与结论零变化），并把错误文案归一为中性表述。
 * ---------------- */

/** 视图化入口包装：请求侧 taskKey → stepId；响应侧错误归一 + 按 resMap 还原为不透明键。 */
function viewWrite(handler, resMap) {
  return (req, res, next) => {
    const taskKey = (req.body || {}).taskKey;
    if (!taskKeysReady()) return res.status(503).json({ error: neutralMessage(503) });
    const stepId = fromTaskKey(taskKey);
    if (!stepId) return res.status(404).json({ error: neutralMessage(404) });
    req.body = { ...req.body, stepId };
    delete req.body.taskKey;
    const json = res.json.bind(res);
    res.json = body => {
      let out = body;
      if (res.statusCode >= 400 && out && typeof out === 'object' && 'error' in out) {
        out = { ...out, error: neutralMessage(res.statusCode) };
      }
      if (resMap && res.statusCode < 400) out = resMap(out, taskKey);
      return json(out);
    };
    return handler(req, res, next);
  };
}

app.post('/api/view/progress', viewWrite(handleProgress, (b, tk) => ({ taskKey: tk, done: b.done })));
app.post('/api/view/judge', viewWrite(handleJudge));
app.post('/api/view/review', viewWrite(handleReview));
app.post('/api/view/answers', viewWrite(handleAnswers, b => ({
  slotKey: String(b.key || '').split('::')[2], text: b.text, submittedAt: b.submittedAt
})));
app.post('/api/view/l2check', viewWrite(handleL2Check, b => ({
  supported: b.supported, type: b.type, passed: b.passed,
  missing: b.missing, excluded: b.excluded, failedSegment: b.failedSegment, matchHint: b.matchHint
})));

/* ---------------- v1.5 学习起点与学习路径（tasks §3.2）
 *
 * 学习起点三值枚举（logic / lean / direct）；路径由起点纯函数推导，段完成状态由既有
 * 学习数据推导。路径仅用于引导，不作为准入拦截。
 * ---------------- */

app.get('/api/view/learnentry', (req, res) => {
  res.json({ learningEntry: readLearner(req.learnerId).learningEntry });
});

app.post('/api/view/learnentry', async (req, res) => {
  const { learningEntry } = req.body || {};
  if (!ENTRY_VALUES.includes(learningEntry)) return res.status(400).json({ error: neutralMessage(400) });
  try {
    await updateLearner(req.learnerId, data => { data.learningEntry = learningEntry; });
    res.json({ learningEntry });
  } catch { res.status(500).json({ error: neutralMessage(500) }); }
});

app.get('/api/view/path', (req, res) => {
  const data = readLearner(req.learnerId);
  if (!data.learningEntry) return res.json({ current: null, segments: [] });
  const progress = data.progress || {};
  res.json(buildPath(data.learningEntry, {
    logic: logicPathContext(data.logicAnswers),
    lean: { learnedUnits: 0, totalUnits: 0 },
    analysis: {
      startedChapters: course.filter(c => c.entries.some(e => e.steps.some(s => progress[s.id]?.done))).length,
      totalChapters: course.length
    }
  }));
});

/* ---------------- v1.5 逻辑入门接口（tasks §7.3）
 *
 * 逻辑入门为「阅读 + 练习」，不使用 Lean；作答与判定口径永不下发，判定为纯规则比对。
 * ---------------- */

/** 面向学习者的练习视图：剥离答案与判定口径。 */
function pickExerciseForLearner(e) {
  return {
    id: e.id, type: e.type, stem: e.stem,
    options: e.options, rows: e.rows, pairFirst: e.pairFirst, pairSecond: e.pairSecond,
    gradable: e.gradable !== false
  };
}

app.get('/api/view/logic/units', (req, res) => {
  const lc = getChapterUnits('logic');
  const unitKeyOf = id => lc?.units.find(u => u.unitId === id)?.unitKey || null;
  const data = readLearner(req.learnerId);
  const list = listUnits().map(u => ({
    unitId: u.unitId, unitKey: unitKeyOf(u.unitId), order: u.order, title: u.title,
    objectives: u.objectives, exerciseCount: u.exercises.length,
    gradableCount: u.exercises.filter(e => e.gradable !== false).length,
    exerciseDoneCount: u.exercises.filter(e => e.gradable !== false && data.logicAnswers[`${u.unitId}::${e.id}`]?.correct).length,
    hasReading: !!unitKeyOf(u.unitId)
  }));
  res.json({ primerNote: '逻辑入门无需编写代码，阅读后完成练习即可', units: list });
});

app.get('/api/view/logic/units/:unitId/exercises', (req, res) => {
  const u = getUnit(req.params.unitId);
  if (!u) return res.status(404).json({ error: neutralMessage(404) });
  res.json({
    unitId: u.unitId, title: u.title,
    exercises: u.exercises.map(e => pickExerciseForLearner(e))
  });
});

app.post('/api/view/logic/judge', async (req, res, next) => {
  const { unitId, exerciseId, submitted } = req.body || {};
  /* 错误码契约（QA-02-api-004）：标识符缺失 → 404；标识符类型错 → 400；标识符未知 → 404 */
  if (unitId === undefined || unitId === null) return res.status(404).json({ error: neutralMessage(404) });
  if (exerciseId === undefined || exerciseId === null) return res.status(404).json({ error: neutralMessage(404) });
  if (typeof unitId !== 'string' || typeof exerciseId !== 'string') return res.status(400).json({ error: neutralMessage(400) });
  const ex = getExercise(unitId, exerciseId);
  if (!ex) return res.status(404).json({ error: neutralMessage(404) });
  if (submitted === undefined || submitted === null) return res.status(400).json({ error: neutralMessage(400) });
  /* submitted 只能是字符串 / 布尔 / 数组（QA-02-api-003）：数字与普通对象此前被接受并记为一次作答。 */
  const subType = typeof submitted;
  if (!(subType === 'string' || subType === 'boolean' || Array.isArray(submitted))) return res.status(400).json({ error: neutralMessage(400) });
  const r = judgeExercise(ex, submitted);
  if (r.gradable) {
    try {
      await updateLearner(req.learnerId, data => {
        const key = `${unitId}::${exerciseId}`;
        const prev = data.logicAnswers[key];
        data.logicAnswers[key] = {
          correct: r.correct,
          attempts: (prev?.attempts || 0) + 1,
          at: new Date().toISOString()
        };
      });
    } catch (e) { return next(e); }
  }
  res.json(r);
});

app.get('/api/view/logic/progress', (req, res) => {
  const data = readLearner(req.learnerId);
  const ctx = logicPathContext(data.logicAnswers);
  const { summarizeLogicAnswers, isLogicSegmentDone } = pathMod;
  const summary = summarizeLogicAnswers(data.logicAnswers, null, ctx.gradableIds);
  const seg = isLogicSegmentDone(data.logicAnswers, ctx.unitIds, ctx.gradableIds);
  res.json({
    units: ctx.unitIds.map(u => ({ unitId: u, rounds: summary.roundsByUnit[u] || 0 })),
    correct: summary.correct, total: summary.total,
    accuracy: summary.total ? summary.correct / summary.total : 0,
    segmentDone: seg.done, criteria: seg.reason ? null : seg.progress
  });
});

/* ---------------- v1.5 教材单元与可视化读取接口（tasks §4.2 / §6.2） ---------------- */

/** 单元「已读」判定：单元键口径优先；兼容 v1.5 以知识点键存放的阅读确认（存量学习者的确认不丢失）。 */
function unitRead(u, gates) {
  if (!u) return false;
  if (gates[`${u.unitKey}::read`]) return true;
  return (u.entryRefs || []).some(e => {
    const ek = toEntryKey(e);
    return ek ? !!gates[`${ek}::read`] : false;
  });
}

/** 单元 → 形式化学习任务：以不透明任务键承载关联，内部标识不下发。 */
function formalTasksForUnit(u, progress) {
  const refs = new Set(u.entryRefs || []);
  if (!refs.size) return [];
  const out = [];
  for (const c of course) {
    for (const e of c.entries) {
      if (!refs.has(e.id)) continue;
      for (const s of e.steps) {
        const tk = toTaskKey(s.id);
        if (!tk) continue;
        out.push({
          taskKey: tk,
          title: stripLibNames(s.intent) || e.name || '学习任务',
          availableLayers: s.kind === 'statement-only' ? ['L1', 'L2'] : ['L1', 'L2', 'L3', 'L4'],
          done: !!progress[s.id]?.done
        });
      }
    }
  }
  return out;
}

/** 单元 → 可视化：以可视化索引为单一事实源反查绑定（未过质量门者不出现）。 */
function vizIdsForUnit(unitId) {
  return listVisualizations()
    .filter(v => (v.serves?.units || []).includes(unitId))
    .map(v => v.vizId);
}

app.get('/api/view/units/:chapterKey', (req, res) => {
  const c = getChapterUnits(req.params.chapterKey);
  if (!c) return res.json({ chapterKey: req.params.chapterKey, title: null, segment: null, units: [], availability: 'missing' });
  const mine = readLearner(req.learnerId);
  res.json({
    chapterKey: c.chapterKey, title: c.title, segment: c.segment,
    availability: 'ok',
    units: c.units.map(u => ({
      unitKey: u.unitKey, order: u.order, title: u.title, objectives: u.objectives,
      supportLayers: u.supportLayers, hasVisualization: vizIdsForUnit(u.unitId).length > 0,
      read: unitRead(u, mine.gates)
    }))
  });
});

app.get('/api/view/units/:chapterKey/:unitKey', (req, res) => {
  const c = getChapterUnits(req.params.chapterKey);
  if (!c) return res.status(404).json({ error: neutralMessage(404) });
  const u = findUnitByKey(req.params.chapterKey, req.params.unitKey);
  if (!u) return res.status(404).json({ error: neutralMessage(404) });
  const i = c.units.indexOf(u);
  const learner = readLearner(req.learnerId);
  res.json({
    unitKey: u.unitKey, title: u.title,
    sections: u.sections.map(s => ({ part: s.part, heading: s.heading, markdown: s.markdown })),
    visualizations: vizIdsForUnit(u.unitId).map(id => {
      const v = getVisualization(id);
      return v ? { vizId: v.vizId, title: v.title, caption: v.caption, elementLabels: v.elementLabels, altText: v.altText, schematic: v.schematic, svg: v.svg } : null;
    }).filter(Boolean),
    formalTasks: formalTasksForUnit(u, learner.progress),
    goalNote: null,
    navigation: {
      prev: i > 0 ? { unitKey: c.units[i - 1].unitKey, title: c.units[i - 1].title } : null,
      next: i < c.units.length - 1 ? { unitKey: c.units[i + 1].unitKey, title: c.units[i + 1].title } : null
    },
    availability: u.markdown ? 'ok' : 'partial'
  });
});

/* ---------------- v1.6 章节任务清单（1 学习任务 + N 证明任务） ---------------- */

/** 章节任务清单：学习任务 + 证明任务；内部标识一律不下发（关联以不可见标识承载）。 */
app.get('/api/view/chapters/:chapterKey/plan', (req, res) => {
  const learner = readLearner(req.learnerId);
  const plan = projectChapterPlan(req.params.chapterKey, {
    progress: learner.progress,
    gates: learner.gates,
    hasQuiz: stepId => !!getQuiz(stepId)
  });
  res.json(plan);
});

app.get('/api/view/visualizations', (_req, res) => {  const items = listVisualizations();
  res.json({
    total: items.length,
    items: items.map(v => ({
      vizId: v.vizId, title: v.title, caption: v.caption, elementLabels: v.elementLabels,
      altText: v.altText, schematic: v.schematic, svg: v.svg, gate: v.gate
    }))
  });
});

/* ---------------- v1.5 视图化读取接口（C-2 严格解读）
 *
 * 面向学习者的目录与章节数据一律以不透明键承载（entryKey / taskKey），内部标识不下发。
 * 既有工程接口（/api/outline、/api/chapters/:key）语义冻结，供工程侧与既有回归消费。
 * ---------------- */

const SEG_TITLE = { logic: '逻辑入门', lean: 'Lean 学习入门', analysis: '复分析学习' };
const SEG_ORDER = ['logic', 'lean', 'analysis'];

function chapterSegment(key) {
  const c = getChapterUnits(key);
  return c?.segment || 'analysis';
}

function viewTask(s, progress) {
  return {
    taskKey: toTaskKey(s.id),
    intent: stripLibNames(s.intent) || '',
    hints: (s.hints || []).map(stripLibNames).filter(Boolean),
    distractors: (s.distractors || []).map(stripLibNames).filter(Boolean),
    layers: s.layers ? Object.fromEntries(Object.entries(s.layers).map(([k, v]) => [k, stripLibNames(v)])) : null,
    availableLayers: s.kind === 'statement-only' ? ['L1', 'L2'] : ['L1', 'L2', 'L3', 'L4'],
    hasQuiz: !!getQuiz(s.id),
    done: !!progress[s.id]?.done,
    at: progress[s.id]?.at || null
  };
}

function viewEntry(e, progress) {
  /* 不得整段抹除条目陈述（QA-02-api-006）：投影层自身约束「禁止删除承载教学内容的字段」，
     而 learnerText 会把含 `∀` / `: ℂ` 的数学陈述整段清空（152 条中 39 条受影响）。
     改用 learnerProse：只中性化内部标识，不删除教学内容。
     statement 之上再叠 stripLibNames 中性化库名（QA-05-e2e-004）：statement 是数学陈述本身、
     不参与任何判卷口径（checkFills/checkL2 只消费题库，不消费 statement），
     只走 learnerProse 会把 `ComplexToolkit.…` 原样下发 ⇒ verify-v15 的 FORBIDDEN 命中（34/1）。 */
  const stmt = stripLibNames(learnerProse(e.statement));
  const name = String(e.name || '').trim() || stmt;
  return {
    entryKey: toEntryKey(e.id),
    name: name || '本知识点',
    statement: stmt,
    source: e.source || '',
    goal: e.exitCheck?.L1 ? stripLibNames(e.exitCheck.L1) : null,
    tasks: e.steps.map(s => viewTask(s, progress))
  };
}

app.get('/api/view/outline', (req, res) => {
  const mine = readLearner(req.learnerId);
  const bySeg = new Map();
  const push = (key, chapter, title, entries) => {
    const seg = chapterSegment(key);
    if (!bySeg.has(seg)) bySeg.set(seg, []);
    bySeg.get(seg).push({
      chapterKey: key, chapter, title,
      ...getChapterCounts(key, { progress: mine.progress, gates: mine.gates }),
      entries
    });
  };
    for (const c of course) {
    push(c.key, c.chapter, c.title, c.entries.map(e => {
      /* 与 viewEntry 同口径：learnerProse 保教学内容 + stripLibNames 中性化库名（QA-05-e2e-004） */
      const stmt = stripLibNames(learnerProse(e.statement));
      return {
        entryKey: toEntryKey(e.id),
        name: String(e.name || '').trim() || stmt || '本知识点',
        tasks: e.steps.map(s => ({ taskKey: toTaskKey(s.id), done: !!mine.progress[s.id]?.done, hasQuiz: !!getQuiz(s.id) }))
      };
    }));
  }
  /* v1.6：有教材正文但尚未接入编排的章同样列入目录——正文可读，证明任务为零时给出中性说明 */
  for (const key of allChapterKeys()) {
    if (course.some(c => c.key === key)) continue;
    const u = getChapterUnits(key);
    if (!u) continue;
    push(key, u.order ?? null, u.title || key, []);
  }
  res.json({
    segments: SEG_ORDER.filter(s => bySeg.has(s)).map(s => ({ key: s, title: SEG_TITLE[s], chapters: bySeg.get(s) }))
  });
});

/* 视图化进度读取：内部 stepId 键 → 不透明 taskKey 键（与 viewProgress 写入、前端 progress state 对齐） */
app.get('/api/view/progress', (req, res) => {
  const p = readLearner(req.learnerId).progress;
  const out = {};
  for (const [stepId, v] of Object.entries(p)) {
    const tk = toTaskKey(stepId);
    if (tk) out[tk] = v;
  }
  res.json(out);
});

app.get('/api/view/chapters/:chapterKey', (req, res) => {
  const c = course.find(x => x.key === req.params.chapterKey);
  if (!c) {
    /* v1.6：已有教材正文但尚未接入编排的章：正文可读，条目暂缺 */
    const u = getChapterUnits(req.params.chapterKey);
    if (!u) return res.status(404).json({ error: neutralMessage(404) });
    return res.json({ chapterKey: u.chapterKey, chapter: u.order ?? null, title: u.title, entries: [] });
  }
  const mine = readLearner(req.learnerId);
  res.json({
    chapterKey: c.key, chapter: c.chapter, title: c.title,
    entries: c.entries.map(e => viewEntry(e, mine.progress))
  });
});

/* ---------------- v1.5 视图化题库读取（以不透明任务键承载，答案与口径永不下发） ---------------- */

app.get('/api/view/quiz/:taskKey', (req, res) => {
  const stepId = fromTaskKey(req.params.taskKey);
  if (!stepId) return res.status(404).json({ error: neutralMessage(404) });
  const step = allSteps().find(s => s.id === stepId);
  if (!step) return res.status(404).json({ error: neutralMessage(404) });
  const q = getQuiz(stepId);
  if (!q) return res.json({ mode: 'free' });
  const entry = course.flatMap(c => c.entries).find(e => e.steps.some(s => s.id === stepId));
  res.json({
    mode: 'level',
    title: learnerProse(q.title) || undefined,
    taskText: learnerProse(entry?.layers?.L3) || undefined,
    skeleton: learnerSkeleton(q.skeleton),
    holes: q.holes.map(h => ({ key: h.key, prompt: learnerProse(h.prompt) || undefined })),
    hasReference: !!q.reference,
    blanks: q.blanks.map(b => ({ layer: b.layer, slotKey: b.slotKey, prompt: learnerProse(b.prompt) })),
    hasL2check: !!q.l2check
  });
});

app.post('/api/view/quiz/:taskKey/reveal', (req, res) => {
  const stepId = fromTaskKey(req.params.taskKey);
  if (!stepId) return res.status(404).json({ error: neutralMessage(404) });
  const q = getQuiz(stepId);
  if (!q?.reference) return res.status(404).json({ error: neutralMessage(404) });
  res.json({ reference: learnerReference(q.reference) });
});

/* ---------------- v1.5 视图化个人数据（收藏 / 笔记）：以不透明键承载，内部标识不下发 ---------------- */

app.get('/api/view/bookmarks', (req, res) => {
  res.json(readLearner(req.learnerId).bookmarks.map(toEntryKey).filter(Boolean));
});

app.get('/api/view/answers', (req, res) => {
  const answers = readLearner(req.learnerId).answers;
  const out = {};
  for (const [k, v] of Object.entries(answers)) {
    const [stepId, layer, slotKey] = k.split('::');
    const tk = toTaskKey(stepId);
    if (tk) out[`${tk}::${layer}::${slotKey}`] = v;
  }
  res.json(out);
});

app.post('/api/view/bookmarks', async (req, res, next) => {
  const { entryKey } = req.body || {};
  const entryId = fromEntryKey(entryKey);
  if (!entryId) return res.status(400).json({ error: neutralMessage(400) });
  let data;
  try {
    data = await updateLearner(req.learnerId, d => {
      const i = d.bookmarks.indexOf(entryId);
      if (i >= 0) d.bookmarks.splice(i, 1); else d.bookmarks.push(entryId);
    });
  } catch (e) { return next(e); }
  res.json({ bookmarks: data.bookmarks.map(toEntryKey).filter(Boolean) });
});

app.get('/api/view/notes', (req, res) => {
  const list = readLearner(req.learnerId).notes;
  res.json(list.slice().sort((a, b) => b.at.localeCompare(a.at))
    .map(n => ({ id: n.id, taskKey: n.stepId ? toTaskKey(n.stepId) : null, text: n.text, at: n.at })));
});

app.post('/api/view/notes', async (req, res, next) => {
  const { taskKey = null, text } = req.body || {};
  /* 与 /api/notes 同口径（QA-01-api-005 / -009） */
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: neutralMessage(400) });
  const t = text.trim();
  if (t.length > 2000) return res.status(400).json({ error: neutralMessage(400) });
  let stepId = null;
  if (taskKey) { stepId = fromTaskKey(taskKey); if (!stepId) return res.status(400).json({ error: neutralMessage(400) }); }
  let note;
  try {
    await updateLearner(req.learnerId, data => {
      note = { id: crypto.randomUUID(), stepId, text: t, at: new Date().toISOString() };
      data.notes.push(note);
    });
  } catch (e) { return next(e); }
  res.status(201).json({ id: note.id, taskKey, text: note.text, at: note.at });
});

app.delete('/api/view/notes/:id', async (req, res, next) => {
  let removed = null, notFound = false;
  try {
    await updateLearner(req.learnerId, data => {
      const i = data.notes.findIndex(n => n.id === req.params.id);
      if (i < 0) { notFound = true; return SKIP_WRITE; }
      [removed] = data.notes.splice(i, 1);
    });
  } catch (e) { return next(e); }
  if (notFound) return res.status(404).json({ error: neutralMessage(404) });
  res.json({ id: removed.id });
});

/* ---------------- 多关卡串联：确认类关卡（阅读讲解 / 要点小结） ----------------
 * 软门禁：仅记过程态，不阻断任何作答；判定类关卡（练习/形式化）由既有数据源推导。
 * scopeKey 为不透明知识点键或单元键，内部标识不下发。 */

const GATE_VALUES = ['read', 'summary'];

app.get('/api/view/gates', (req, res) => res.json(readLearner(req.learnerId).gates));

app.post('/api/view/gates', async (req, res, next) => {
  const { scopeKey, gate, done } = req.body || {};
  /* 错误码契约与既有五条 view 写路由一致（QA-02-api-004）：
     · 关联键（标识符）**缺失或未知** → 404（与 /api/view/progress 缺 taskKey 同口径）
     · 关联键**类型错** → 400；其它字段（枚举/类型/必填）缺失或错 → 400 */
  if (scopeKey === undefined || scopeKey === null) return res.status(404).json({ error: neutralMessage(404) });
  if (typeof scopeKey !== 'string') return res.status(400).json({ error: neutralMessage(400) });
  const validScope = /^u-[0-9a-f]{8}$/.test(scopeKey) || fromEntryKey(scopeKey);
  if (!validScope) return res.status(404).json({ error: neutralMessage(404) });
  if (!GATE_VALUES.includes(gate)) return res.status(400).json({ error: neutralMessage(400) });
  /* done 必须是布尔（QA-02-api-001，与 /api/progress 同族）：字符串 "false" 是真值会被当作完成；
     缺字段会删掉已有的门禁完成态（学习数据丢失）。 */
  if (typeof done !== 'boolean') return res.status(400).json({ error: neutralMessage(400) });
  const key = `${scopeKey}::${gate}`;
  try {
    await updateLearner(req.learnerId, data => {
      if (done) data.gates[key] = { at: new Date().toISOString() }; else delete data.gates[key];
    });
  } catch (e) { return next(e); }
  res.json({ key, done });
});

/* ---------------- 静态托管前端（生产形态） ---------------- */

/* 未注册的 /api 路径兜底为 JSON 404（QA-01-api-004 / QA-01-e2e-003）：
   此前落到 Express 默认 finalhandler，返回 HTML 错误页（前端拿不到 error 字段）。
   位置必须在全部 /api 路由之后 —— 已注册路由会先自行响应，不会被此处截断。 */
app.use('/api', (_req, res) => res.status(404).json({ error: '接口不存在' }));

/* ---------------- 随包《环境配置指南》（FE-7 降级指引条的链接目标） ----------------
 * 指引条的链接是相对路径 docs/环境配置.md。在由本服务端托管的形态（网页版 / 本地版的 node 服务）
 * 下它是一个 HTTP 请求，此前没有对应路由，而带扩展名的路径又不做 SPA 回落 ⇒ 恒 404。
 * 这里只放行**这一个文件**，按两种布局定位：本地版安装目录（<根>/docs，服务端在 <根>/webapp/server）
 * 与仓库（docs/ 在仓库根，服务端在 Channal_5_Windows/server）。不做目录托管，不暴露其它磁盘文件。 */
const ENV_GUIDE_CANDIDATES = [
  path.resolve(__dirname, '..', 'docs', '环境配置.md'),
  path.resolve(__dirname, '..', '..', 'docs', '环境配置.md')
];
const envGuidePath = ENV_GUIDE_CANDIDATES.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
/* 路由写成参数形式而不是字面量 '/docs/环境配置.md'：Express 4 用字符串路由去匹配**未解码**的请求路径，
   而浏览器与 fetch 发出的中文路径都是百分号编码（/docs/%E7%8E%AF…md）⇒ 非 ASCII 字面量路由永远不命中。
   参数值是解码后的，这里对它做全等比较，只放行这一个文件。 */
const ENV_GUIDE_FILE = '环境配置.md';
app.get('/docs/:file', (req, res) => {
  if (req.params.file !== ENV_GUIDE_FILE) return res.status(404).type('txt').send('Not Found');
  if (!envGuidePath) return res.status(404).type('txt').send('Not Found');
  res.setHeader('Cache-Control', 'no-cache').sendFile(envGuidePath, err => {
    if (err && !res.headersSent) res.status(404).type('txt').send('Not Found');
  });
});

if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, {
    setHeaders: (res, fp) => { if (fp.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache'); }
  }));
  /* SPA 深链接回落：排除 /assets/（QA-01-api-007 / QA-01-e2e-004）。
     缺失的静态资源此前被回落成 200 + index.html，浏览器侧表现为 MIME 错误，真实 404 被掩盖。
     另外：带文件扩展名的请求不是导航深链接（如 /foo.css），一律 404（QA-01-api-008），
     否则「根目录下资源缺失」仍会被回落成 200 + HTML。 */
  app.get(/^(?!\/api\/|\/assets\/).*/, (req, res) => {
    if (path.extname(req.path)) return res.status(404).type('txt').send('Not Found');
    res.setHeader('Cache-Control', 'no-cache').sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

/* ---------------- 统一错误体：JSON + 不泄露堆栈与绝对路径（QA-01-api-003） ----------------
 * 此前 express.json() 之后没有任何错误中间件，非法 JSON 体与超大体都落到 Express 默认
 * finalhandler：返回 HTML，且响应体里带 <pre>SyntaxError: …</pre> 的完整堆栈与盘符绝对路径
 * （含 node_modules 路径与仓库目录名）。此处接管为结构化 JSON，堆栈只落服务端日志。 */
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error('[api] 内部错误：', err?.stack || err);
  else console.warn(`[api] 请求被拒（${status}）：${err?.type || err?.message || '未知'}`);
  const message = status === 400 ? '请求格式错误'
    : status === 413 ? '提交内容过大，请精简后重试'
    : status === 404 ? '接口不存在'
    : status >= 500 ? '服务内部错误'
    : '请求未通过校验';
  res.status(status).json({ error: message });
});

/* 编译工作池常驻启动：首次冷启约 23 s（Mathlib import），期间请求进入队列 */
initCompiler();

app.listen(PORT, () => console.log(`[server] Channel 5 API + Web on http://localhost:${PORT}（${EDITION.identity === 'cookie' ? 'cookie 身份' : '本地标识文件身份'}，学习者数据按 id 分桶）`));