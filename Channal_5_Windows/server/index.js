import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { initQuiz, getQuiz, reloadQuiz } from './quiz.js';
import { runLean, busy, parseDiagnostics, parseGoal, initCompiler, compilerStats } from './compile.js';
import { checkFills, assembleSkeleton, checkL2 } from './verify-engine.js';
import { readLearner, writeLearner, readDiscussions, writeDiscussions } from './store.js';
import { loadEdition } from './edition.js';
import { createIdentityMiddleware } from './identity.js';
import { purge, PURGE_CATEGORIES } from './purge.js';
import { rebuildTaskKeys, fromTaskKey, toTaskKey, toEntryKey, fromEntryKey, taskKeysReady, neutralMessage, learnerText, stripLibNames } from './view-projector.js';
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
      entryLayer: y.entry_layer || y.entryLayer || null,
      source: y.source || null,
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
          intent: s.intent || '', difficulty: s.difficulty ?? null, deps: s.deps || [],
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

/* 既有写入处理逻辑（具名函数，供既有路由与视图化路由共用；语义零变化） */
const handleProgress = (req, res) => {
  const { stepId, done } = req.body || {};
  if (!allSteps().some(s => s.id === stepId)) return res.status(400).json({ error: 'unknown stepId' });
  const data = readLearner(req.learnerId);
  if (done) data.progress[stepId] = { done: true, at: new Date().toISOString() };
  else delete data.progress[stepId];
  writeLearner(req.learnerId, data);
  res.json({ stepId, done: !!done });
};
app.post('/api/progress', handleProgress);

app.get('/api/notes', (req, res) => {
  const list = readLearner(req.learnerId).notes;
  res.json((req.query.stepId ? list.filter(n => n.stepId === req.query.stepId) : list).slice().sort((a, b) => b.at.localeCompare(a.at)));
});

app.post('/api/notes', (req, res) => {
  const { stepId = null, text } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ error: 'text required' });
  const data = readLearner(req.learnerId);
  const note = { id: crypto.randomUUID(), stepId, text: String(text).trim(), at: new Date().toISOString() };
  data.notes.push(note);
  writeLearner(req.learnerId, data);
  res.status(201).json(note);
});

app.delete('/api/notes/:id', (req, res) => {
  const data = readLearner(req.learnerId);
  const i = data.notes.findIndex(n => n.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'not found' });
  const [removed] = data.notes.splice(i, 1);
  writeLearner(req.learnerId, data);
  res.json(removed);
});

app.get('/api/bookmarks', (req, res) => res.json(readLearner(req.learnerId).bookmarks));

app.post('/api/bookmarks', (req, res) => {
  const { entryId } = req.body || {};
  if (!course.some(c => c.entries.some(e => e.id === entryId))) return res.status(400).json({ error: 'unknown entryId' });
  const data = readLearner(req.learnerId);
  const i = data.bookmarks.indexOf(entryId);
  if (i >= 0) data.bookmarks.splice(i, 1); else data.bookmarks.push(entryId);
  writeLearner(req.learnerId, data);
  res.json({ bookmarks: data.bookmarks });
});

app.get('/api/discussions', (req, res) => {
  const list = readDiscussions();
  res.json((req.query.chapterKey ? list.filter(d => d.chapterKey === req.query.chapterKey) : list)
    .slice().sort((a, b) => b.at.localeCompare(a.at)));
});

app.post('/api/discussions', (req, res) => {
  const { chapterKey = null, text } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ error: 'text required' });
  const list = readDiscussions();
  if (!list.length) {
    course.forEach(c => list.push({
      id: crypto.randomUUID(), chapterKey: c.key, author: '课程助手',
      text: `欢迎来到「${c.title}」讨论区。提问时请说明卡住的知识点与你的思路，便于同学定位上下文。`,
      at: new Date().toISOString()
    }));
  }
  const post = { id: crypto.randomUUID(), chapterKey, author: `学生-${req.learnerId.slice(0, 4)}`, text: String(text).trim(), at: new Date().toISOString() };
  list.push(post);
  writeDiscussions(list);
  res.status(201).json(post);
});

/* ---------------- 教材正文（qmd）：v1.5 改造为「单元聚合视图」 ----------------
 * 结构 {key, file, markdown} 保持不变；优先按单元索引聚合全章单元正文，
 * 单元目录缺失时回退读取既有章级全文 qmd（保留既有可用部分）。 */

app.get('/api/textbook/:key', (req, res) => {
  const key = req.params.key;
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
    title: q.title || undefined,
    taskText: entry?.layers?.L3 || undefined,
    skeleton: q.skeleton,
    holes: q.holes.map(h => ({ key: h.key, prompt: h.prompt || undefined })),
    hasReference: !!q.reference,
    /* v1.3：L1/L2 填空槽位（prompt 下发，answer 永不下发）与 L2 判定口径存在性（口径明细不下发） */
    blanks: q.blanks.map(b => ({ layer: b.layer, slotKey: b.slotKey, prompt: b.prompt })),
    hasL2check: !!q.l2check
  });
});

/* 参考代码与解析揭示（v1.3）：按需下发，无状态副作用 */
app.post('/api/quiz/:stepId/reveal', (req, res) => {
  const stepId = req.params.stepId;
  if (!allSteps().some(s => s.id === stepId)) return res.status(404).json({ error: 'unknown stepId' });
  const q = getQuiz(stepId);
  if (!q?.reference) return res.status(404).json({ error: 'no reference for this step' });
  res.json({ stepId, reference: q.reference });
});

/* ---------------- L3 判卷 / 实时审查（共用单并发会话，120s 超时，编译+题库确定性判定） ---------------- */

const handleJudge = async (req, res) => {
  const { stepId = null, code, fills } = req.body || {};
  const hasFills = fills !== undefined && fills !== null && typeof fills === 'object';

  let submitCode = code;
  let quiz = null;
  let match = null;
  if (hasFills) {
    if (!stepId) return res.status(400).json({ error: 'stepId required' });
    if (!allSteps().some(s => s.id === stepId)) return res.status(400).json({ error: 'unknown stepId' });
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
  if (!quiz) return res.json(r);   /* 自由实验：响应与 v1.1 一致（无 level 字段） */
  const level = r.ok
    ? { passed: match.passed, reason: match.passed ? null : 'mismatch', failedHoles: match.failedHoles }
    : { passed: false, reason: 'compile', failedHoles: [] };
  res.json({ ok: r.ok, output: r.output, ms: r.ms, level });
};
app.post('/api/judge', handleJudge);

/* 实时审查（v1.3）：纯编译器信号（诊断/目标状态），不产生关卡结论（无 level 字段），结果不持久化 */
const handleReview = async (req, res) => {
  const { stepId = null, code } = req.body || {};
  if (!code || !String(code).trim()) return res.status(400).json({ error: 'code required' });
  if (busy()) return res.status(429).json({ busy: true });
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

const handleAnswers = (req, res) => {
  const { stepId, layer, slotKey, text } = req.body || {};
  if (!allSteps().some(s => s.id === stepId)) return res.status(400).json({ error: 'unknown stepId' });
  if (layer !== 'L1' && layer !== 'L2') return res.status(400).json({ error: 'layer must be L1|L2' });
  const slot = getQuiz(stepId)?.blanks?.find(b => b.layer === layer && b.slotKey === slotKey);
  if (!slot) return res.status(400).json({ error: 'unknown slot (not declared in quiz blanks)' });
  const t = String(text ?? '').trim();
  if (!t) return res.status(400).json({ error: 'text required' });
  if (t.length > 2000) return res.status(400).json({ error: 'text too long (max 2000)' });
  const data = readLearner(req.learnerId);
  const key = `${stepId}::${layer}::${slotKey}`;
  data.answers[key] = { text: t, submittedAt: new Date().toISOString() };
  writeLearner(req.learnerId, data);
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

app.post('/api/learnmode', (req, res) => {
  const { learnMode } = req.body || {};
  if (!['L1', 'L2', 'L3', 'L4'].includes(learnMode)) return res.status(400).json({ error: 'learnMode must be one of L1|L2|L3|L4' });
  const data = readLearner(req.learnerId);
  data.learnMode = learnMode;
  writeLearner(req.learnerId, data);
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

app.post('/api/view/learnentry', (req, res) => {
  const { learningEntry } = req.body || {};
  if (!ENTRY_VALUES.includes(learningEntry)) return res.status(400).json({ error: neutralMessage(400) });
  try {
    const data = readLearner(req.learnerId);
    data.learningEntry = learningEntry;
    writeLearner(req.learnerId, data);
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

app.post('/api/view/logic/judge', (req, res) => {
  const { unitId, exerciseId, submitted } = req.body || {};
  const ex = getExercise(unitId, exerciseId);
  if (!ex) return res.status(404).json({ error: neutralMessage(404) });
  if (submitted === undefined || submitted === null) return res.status(400).json({ error: neutralMessage(400) });
  const r = judgeExercise(ex, submitted);
  if (r.gradable) {
    const data = readLearner(req.learnerId);
    const key = `${unitId}::${exerciseId}`;
    const prev = data.logicAnswers[key];
    data.logicAnswers[key] = {
      correct: r.correct,
      attempts: (prev?.attempts || 0) + 1,
      at: new Date().toISOString()
    };
    writeLearner(req.learnerId, data);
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
  const stmt = learnerText(e.statement);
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
      const stmt = learnerText(e.statement);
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
    title: q.title || undefined,
    taskText: entry?.layers?.L3 || undefined,
    skeleton: q.skeleton,
    holes: q.holes.map(h => ({ key: h.key, prompt: h.prompt || undefined })),
    hasReference: !!q.reference,
    blanks: q.blanks.map(b => ({ layer: b.layer, slotKey: b.slotKey, prompt: b.prompt })),
    hasL2check: !!q.l2check
  });
});

app.post('/api/view/quiz/:taskKey/reveal', (req, res) => {
  const stepId = fromTaskKey(req.params.taskKey);
  if (!stepId) return res.status(404).json({ error: neutralMessage(404) });
  const q = getQuiz(stepId);
  if (!q?.reference) return res.status(404).json({ error: neutralMessage(404) });
  res.json({ reference: q.reference });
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

app.post('/api/view/bookmarks', (req, res) => {
  const { entryKey } = req.body || {};
  const entryId = fromEntryKey(entryKey);
  if (!entryId) return res.status(400).json({ error: neutralMessage(400) });
  const data = readLearner(req.learnerId);
  const i = data.bookmarks.indexOf(entryId);
  if (i >= 0) data.bookmarks.splice(i, 1); else data.bookmarks.push(entryId);
  writeLearner(req.learnerId, data);
  res.json({ bookmarks: data.bookmarks.map(toEntryKey).filter(Boolean) });
});

app.get('/api/view/notes', (req, res) => {
  const list = readLearner(req.learnerId).notes;
  res.json(list.slice().sort((a, b) => b.at.localeCompare(a.at))
    .map(n => ({ id: n.id, taskKey: n.stepId ? toTaskKey(n.stepId) : null, text: n.text, at: n.at })));
});

app.post('/api/view/notes', (req, res) => {
  const { taskKey = null, text } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ error: neutralMessage(400) });
  let stepId = null;
  if (taskKey) { stepId = fromTaskKey(taskKey); if (!stepId) return res.status(400).json({ error: neutralMessage(400) }); }
  const data = readLearner(req.learnerId);
  const note = { id: crypto.randomUUID(), stepId, text: String(text).trim(), at: new Date().toISOString() };
  data.notes.push(note);
  writeLearner(req.learnerId, data);
  res.status(201).json({ id: note.id, taskKey, text: note.text, at: note.at });
});

app.delete('/api/view/notes/:id', (req, res) => {
  const data = readLearner(req.learnerId);
  const i = data.notes.findIndex(n => n.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: neutralMessage(404) });
  const [removed] = data.notes.splice(i, 1);
  writeLearner(req.learnerId, data);
  res.json({ id: removed.id });
});

/* ---------------- 多关卡串联：确认类关卡（阅读讲解 / 要点小结） ----------------
 * 软门禁：仅记过程态，不阻断任何作答；判定类关卡（练习/形式化）由既有数据源推导。
 * scopeKey 为不透明知识点键或单元键，内部标识不下发。 */

const GATE_VALUES = ['read', 'summary'];

app.get('/api/view/gates', (req, res) => res.json(readLearner(req.learnerId).gates));

app.post('/api/view/gates', (req, res) => {
  const { scopeKey, gate, done } = req.body || {};
  if (!GATE_VALUES.includes(gate)) return res.status(400).json({ error: neutralMessage(400) });
  const validScope = (typeof scopeKey === 'string' && /^u-[0-9a-f]{8}$/.test(scopeKey)) || fromEntryKey(scopeKey);
  if (!validScope) return res.status(400).json({ error: neutralMessage(400) });
  const data = readLearner(req.learnerId);
  const key = `${scopeKey}::${gate}`;
  if (done) data.gates[key] = { at: new Date().toISOString() }; else delete data.gates[key];
  writeLearner(req.learnerId, data);
  res.json({ key, done: !!done });
});

/* ---------------- 静态托管前端（生产形态） ---------------- */

if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, {
    setHeaders: (res, fp) => { if (fp.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache'); }
  }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.setHeader('Cache-Control', 'no-cache').sendFile(path.join(WEB_DIST, 'index.html')));
}

/* 编译工作池常驻启动：首次冷启约 23 s（Mathlib import），期间请求进入队列 */
initCompiler();

app.listen(PORT, () => console.log(`[server] Channel 5 API + Web on http://localhost:${PORT}（cookie 身份，学习者数据按 id 分桶）`));