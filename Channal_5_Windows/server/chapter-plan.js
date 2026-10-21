/* chapter-plan.js —— 章节任务编排层（v1.6）
 *
 * 加载 03_步骤元数据/chapter-tasks/<ch>.yaml，与步骤元数据（proof-ir）、题库（quiz-bank）、
 * 教材单元索引交叉校验后聚合，产出「本章 1 个学习任务 + N 个证明任务」的结构。
 *
 * 对外投影（req/响应组装）：
 *   - 学习任务：以 s- 前缀不可见标识承载；其组成单元以既有 unitKey 承载；
 *   - 证明任务：复用既有 t- 前缀任务键；关联教材单元以 unitKey 承载；
 *   - 内部标识（步骤标识 / 知识点标识 / 单元标识）一律不出现在响应中。
 *
 * 约束：校验失败只记告警，不阻断阅读与练习（缺失章节返回 availability='missing'）。
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { CHAPTER_PLAN_DIR } from './config.js';
import { getChapterUnits } from './units.js';
import { toTaskKey, toEntryKey, deriveStudyKey } from './view-projector.js';

const ALLOWED_LAYERS = new Set(['L1', 'L2', 'L3']);

let plans = new Map();      // chapterKey -> { chapterKey, title, studyTask, proofTasks }
let warnings = [];
let loadedAt = null;

const isStr = v => typeof v === 'string' && v.trim() !== '';

/** 交叉校验一章的清单；返回 { plan, errors }。 */
function validateChapter(doc, ctx) {
  const errors = [];
  const { chapterKey, stepIndex, entryIndex, unitIds } = ctx;

  if (!doc || typeof doc !== 'object') return { plan: null, errors: ['文件非对象'] };
  if (doc.chapterKey !== chapterKey) errors.push(`chapterKey 与文件名不一致：${doc.chapterKey}`);

  /* 学习任务：恰好一条 */
  const st = doc.studyTask;
  if (!st || typeof st !== 'object') {
    errors.push('缺少学习任务');
  } else {
    if (!isStr(st.taskId)) errors.push('学习任务缺 taskId');
    if (!isStr(st.title)) errors.push('学习任务缺 title');
    if (!isStr(st.summary)) errors.push('学习任务缺 summary');
    if (!Array.isArray(st.unitIds) || !st.unitIds.length) errors.push('学习任务缺 unitIds');
    else {
      for (const id of st.unitIds) if (!unitIds.has(id)) errors.push(`学习任务指向不存在的教材单元：${id}`);
    }
  }

  /* 证明任务：序号唯一连续；各标识分别命中来源 */
  const tasks = Array.isArray(doc.proofTasks) ? doc.proofTasks : [];
  if (!tasks.length) errors.push('缺少证明任务');
  const seenStep = new Set();
  const seenOrder = new Set();
  const proofTasks = [];
  tasks.forEach((t, i) => {
    if (!t || typeof t !== 'object') { errors.push(`第 ${i + 1} 条证明任务非对象`); return; }
    if (!isStr(t.stepId)) { errors.push(`第 ${i + 1} 条证明任务缺 stepId`); return; }
    if (seenStep.has(t.stepId)) { errors.push(`证明任务步骤重复：${t.stepId}`); return; }
    seenStep.add(t.stepId);
    const si = stepIndex.get(t.stepId);
    if (!si) { errors.push(`证明任务指向不存在的步骤：${t.stepId}`); return; }
    if (si.chapterKey !== chapterKey) { errors.push(`证明任务指向他章步骤：${t.stepId}`); return; }
    if (t.entryId && t.entryId !== si.entryId) errors.push(`证明任务的知识点与步骤不匹配：${t.stepId}`);
    if (t.entryId && !entryIndex.has(t.entryId)) { errors.push(`证明任务指向不存在的知识点：${t.entryId}`); return; }
    if (!isStr(t.unitId) || !unitIds.has(t.unitId)) { errors.push(`证明任务指向不存在的教材单元：${t.unitId}`); return; }
    if (!ALLOWED_LAYERS.has(t.layer)) { errors.push(`证明任务教学层取值非法：${t.stepId}`); return; }
    if (!isStr(t.title)) errors.push(`证明任务缺 title：${t.stepId}`);
    if (t.order !== undefined) {
      if (seenOrder.has(t.order)) errors.push(`证明任务序号重复：${t.order}`);
      seenOrder.add(t.order);
    }
    proofTasks.push({
      stepId: t.stepId, entryId: t.entryId || si.entryId, unitId: t.unitId,
      layer: t.layer, title: t.title || '', difficulty: t.difficulty ?? 1,
      order: t.order ?? i + 1, noQuiz: t.noQuiz === true
    });
  });
  proofTasks.sort((a, b) => a.order - b.order);

  /* 学习任务覆盖该章全部教材单元 */
  if (st && Array.isArray(st.unitIds)) {
    for (const id of unitIds) {
      if (!st.unitIds.includes(id)) errors.push(`学习任务未覆盖教材单元：${id}`);
    }
  }

  if (errors.length) return { plan: null, errors };
  return {
    plan: {
      chapterKey,
      title: doc.title || '',
      studyTask: {
        taskId: st.taskId, title: st.title, summary: st.summary, unitIds: st.unitIds.slice()
      },
      proofTasks
    },
    errors
  };
}

/** 加载并校验全部章节任务清单。课程内容热重载后由调用方再次触发。 */
export function initChapterPlans(course) {
  plans = new Map();
  warnings = [];

  const stepIndex = new Map();    // stepId -> { chapterKey, entryId }
  const entryIndex = new Map();   // entryId -> chapterKey
  for (const c of course) {
    for (const e of c.entries) {
      entryIndex.set(e.id, c.key);
      for (const s of e.steps) stepIndex.set(s.id, { chapterKey: c.key, entryId: e.id });
    }
  }

  const files = CHAPTER_PLAN_DIR && fs.existsSync(CHAPTER_PLAN_DIR)
    ? fs.readdirSync(CHAPTER_PLAN_DIR).filter(f => f.endsWith('.yaml')).sort()
    : [];
  for (const f of files) {
    const chapterKey = path.basename(f, '.yaml');
    let doc = null;
    try {
      doc = yaml.load(fs.readFileSync(path.join(CHAPTER_PLAN_DIR, f), 'utf8'));
    } catch (e) {
      warnings.push(`${f} 解析失败：${e.message}`);
      continue;
    }
    const units = getChapterUnits(chapterKey)?.units || [];
    const unitIds = new Set(units.map(u => u.unitId));
    const { plan, errors } = validateChapter(doc, { chapterKey, stepIndex, entryIndex, unitIds });
    for (const e of errors) warnings.push(`${f}：${e}`);
    if (plan) plans.set(chapterKey, plan);
  }
  loadedAt = new Date().toISOString();
  console.log(`[plan] ${files.length} 章节任务清单文件，${plans.size} 章可用 (loaded ${loadedAt})`);
}

/** 单元「已读」判定：单元键口径优先；兼容 v1.5 以知识点键存放的阅读确认（存量学习者的确认不丢失）。 */
function unitRead(u, gates) {
  if (!u) return false;
  if (gates[`${u.unitKey}::read`]) return true;
  return (u.entryRefs || []).some(e => {
    const ek = toEntryKey(e);
    return ek ? !!gates[`${ek}::read`] : false;
  });
}

/**
 * 组装面向学习者的章节任务清单。
 * @param {string} chapterKey
 * @param {{progress:object, gates:object, hasQuiz:(stepId:string)=>boolean}} ctx
 */
export function projectChapterPlan(chapterKey, ctx) {
  const p = plans.get(chapterKey);
  if (!p) {
    return { chapterKey, title: null, availability: 'missing', studyTask: null, proofTasks: [], counts: { study: 0, proof: 0 } };
  }
  const units = getChapterUnits(chapterKey)?.units || [];
  const unitById = new Map(units.map(u => [u.unitId, u]));

  const studyUnits = p.studyTask.unitIds
    .map(id => unitById.get(id))
    .filter(Boolean)
    .map(u => ({
      unitKey: u.unitKey,
      order: u.order,
      title: u.title,
      read: unitRead(u, ctx.gates)
    }));

  const proofTasks = p.proofTasks.map(t => {
    const taskKey = toTaskKey(t.stepId);
    const u = unitById.get(t.unitId);
    return {
      taskKey,
      title: t.title,
      layer: t.layer,
      difficulty: t.difficulty,
      done: !!ctx.progress[t.stepId]?.done,
      hasQuiz: ctx.hasQuiz(t.stepId),
      unitKey: u ? u.unitKey : null,
      unitTitle: u ? u.title : null
    };
  }).filter(t => !!t.taskKey);

  const studyDone = studyUnits.length > 0 && studyUnits.every(u => u.read);
  const proofDone = proofTasks.filter(t => t.done).length;

  return {
    chapterKey,
    title: p.title,
    availability: 'ok',
    studyTask: {
      taskKey: deriveStudyKey(p.studyTask.taskId),
      title: p.studyTask.title,
      summary: p.studyTask.summary,
      units: studyUnits,
      readCount: studyUnits.filter(u => u.read).length,
      unitCount: studyUnits.length,
      done: studyDone
    },
    proofTasks,
    counts: {
      study: 1,
      proof: proofTasks.length,
      proofDone,
      proofTotal: proofTasks.length
    }
  };
}

/** 章节任务计数（供目录树展示）：教材单元数与已读数、证明任务数与已完成数。 */
export function getChapterCounts(chapterKey, ctx) {
  const p = plans.get(chapterKey);
  const units = getChapterUnits(chapterKey)?.units || [];
  const unitCount = units.length;
  const unitDoneCount = units.filter(u => unitRead(u, ctx.gates)).length;
  if (!p) return { unitCount, unitDoneCount, proofCount: 0, proofDoneCount: 0 };
  let proofCount = 0;
  let proofDoneCount = 0;
  for (const t of p.proofTasks) {
    proofCount++;
    if (ctx.progress[t.stepId]?.done) proofDoneCount++;
  }
  return { unitCount, unitDoneCount, proofCount, proofDoneCount };
}

export const getChapterPlan = chapterKey => plans.get(chapterKey) || null;
export const planWarnings = () => warnings.slice();
export const planLoadedAt = () => loadedAt;
