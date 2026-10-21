/* path.js —— 学习路径聚合（tasks §3.1）
 *
 * 路径由学习起点纯函数推导（不额外持久化段序列）；段完成状态全部由既有 progress /
 * logicAnswers 推导，不新增持久化字段。路径仅用于引导，不作为准入拦截。
 *
 * 段序列：
 *   logic  → 逻辑入门 → Lean 学习入门 → 复分析学习
 *   lean   → Lean 学习入门 → 复分析学习
 *   direct → 复分析学习
 */
import { V15 } from './v15-constants.js';

const SEGMENTS = {
  logic: { key: 'logic', title: '逻辑入门', goal: '掌握命题、真值表、论证有效性与常用证明方法' },
  lean: { key: 'lean', title: 'Lean 学习入门', goal: '获得读写机器可检验证明的基本能力' },
  analysis: { key: 'analysis', title: '复分析学习', goal: '系统学习复分析的核心概念与定理' }
};

const SEQUENCE = {
  logic: ['logic', 'lean', 'analysis'],
  lean: ['lean', 'analysis'],
  direct: ['analysis']
};

export const ENTRY_VALUES = ['logic', 'lean', 'direct'];

/** 由起点推导段序列（纯函数；起点非法时返回空序列）。 */
export function segmentsFor(learningEntry) {
  return SEQUENCE[learningEntry] ? SEQUENCE[learningEntry].map(k => ({ ...SEGMENTS[k] })) : [];
}

/** 逻辑入门段的完成判据（阈值取自登记表，未裁定时为 null，表示不判完成）。 */
function logicCriteria() {
  const r = V15.path?.logic || {};
  return {
    minRoundsPerUnit: r.minRoundsPerUnit ?? null,
    accuracyThreshold: r.accuracyThreshold ?? null
  };
}

/** 统计逻辑练习作答：返回 { roundsByUnit, correct, total, gradableCount }。 */
export function summarizeLogicAnswers(logicAnswers, bankCounts, gradableIds) {
  const roundsByUnit = {};
  let correct = 0;
  let total = 0;
  for (const [key, rec] of Object.entries(logicAnswers || {})) {
    const unitId = String(key).split('::')[0];
    if (gradableIds && !gradableIds.has(String(key))) continue;   // 自评题排除
    roundsByUnit[unitId] = (roundsByUnit[unitId] || 0) + 1;
    total += 1;
    if (rec && rec.correct === true) correct += 1;
  }
  return { roundsByUnit, correct, total, bankCounts: bankCounts || {} };
}

/** 判定逻辑入门段是否完成（判据值未裁定时返回未完成，不阻断后续段）。 */
export function isLogicSegmentDone(logicAnswers, unitIds, gradableIds) {
  const { roundsByUnit, correct, total } = summarizeLogicAnswers(logicAnswers, null, gradableIds);
  const crit = logicCriteria();
  if (crit.minRoundsPerUnit == null || crit.accuracyThreshold == null) return { done: false, reason: 'criteria-unset', progress: { correct, total } };
  const allRounds = unitIds.every(u => (roundsByUnit[u] || 0) >= crit.minRoundsPerUnit);
  const accuracy = total > 0 ? correct / total : 0;
  return {
    done: allRounds && accuracy >= crit.accuracyThreshold,
    reason: allRounds ? (accuracy >= crit.accuracyThreshold ? null : 'accuracy') : 'rounds',
    progress: { correct, total, accuracy }
  };
}

/** Lean 入门段完成状态：由各单元阅读/作答推导（判据取自登记表）。 */
function leanSegmentStatus(learnedUnits, totalUnits) {
  const need = V15.path?.lean?.requireAllUnitsRead;
  if (need == null || !totalUnits) return { status: 'pending', progress: { learned: learnedUnits, total: totalUnits } };
  return {
    status: learnedUnits >= totalUnits ? 'done' : 'pending',
    progress: { learned: learnedUnits, total: totalUnits }
  };
}

/** 复分析段完成状态：由各章是否已开始推导（判据取自登记表）。 */
function analysisSegmentStatus(startedChapters, totalChapters) {
  const need = V15.path?.analysis?.requireAllChaptersStarted;
  if (need == null || !totalChapters) return { status: 'pending', progress: { started: startedChapters, total: totalChapters } };
  return {
    status: startedChapters >= totalChapters ? 'done' : 'pending',
    progress: { started: startedChapters, total: totalChapters }
  };
}

/**
 * 组装完整路径视图。
 * @param {string|null} learningEntry 学习起点
 * @param {object} ctx { logic: {unitIds, gradableIds, answers}, lean: {learnedUnits, totalUnits},
 *                       analysis: {startedChapters, totalChapters} }
 */
export function buildPath(learningEntry, ctx = {}) {
  const segs = segmentsFor(learningEntry);
  if (!segs.length) return { current: null, segments: [] };

  const statusOf = (key) => {
    if (key === 'logic') {
      const { done, progress } = isLogicSegmentDone(ctx.logic?.answers || {}, ctx.logic?.unitIds || [], ctx.logic?.gradableIds);
      return { status: done ? 'done' : 'in-progress', progress };
    }
    if (key === 'lean') return leanSegmentStatus(ctx.lean?.learnedUnits || 0, ctx.lean?.totalUnits || 0);
    return analysisSegmentStatus(ctx.analysis?.startedChapters || 0, ctx.analysis?.totalChapters || 0);
  };

  /* 当前段 = 第一个未完成段；全完成则指向末段 */
  let current = segs[segs.length - 1].key;
  for (const s of segs) {
    const st = statusOf(s.key);
    if (st.status !== 'done') { current = s.key; break; }
  }

  return {
    current,
    segments: segs.map(s => {
      const st = statusOf(s.key);
      return { ...s, status: st.status, progress: st.progress, criteria: s.key === 'logic' ? logicCriteria() : null };
    })
  };
}