/* gates.js —— 多关卡串联：关卡状态计算（前端唯一口径源）
 *
 * 知识点段四关：① 阅读讲解（确认类）→ ② 理解检查（有关卡题的任务全通过；无题自动跳过）
 *              → ③ 形式化关卡（全部任务通过）→ ④ 要点小结（确认类）。
 * 逻辑段两关：① 阅读讲解（确认类）→ ② 完成练习（全部可判题练习答对）。
 * 软门禁：关卡仅记过程态，任何情况下不阻断作答。
 */

/** 知识点（entry）关卡清单。tasks 项需含 { taskKey, done?, hasQuiz? }；progress 为 taskKey 键（null 时用 tasks 自带 done）。 */
export function entryGates({ tasks, progress, gates, scopeKey }) {
  const isDone = t => (progress ? !!progress[t.taskKey]?.done : !!t.done);
  const quizTasks = (tasks || []).filter(t => t.hasQuiz);
  const list = [
    { key: 'read', label: '阅读讲解', done: !!gates[`${scopeKey}::read`], anchor: 'gate-read', confirm: true }
  ];
  if (quizTasks.length) {
    list.push({ key: 'quiz', label: '理解检查', done: quizTasks.every(isDone), anchor: 'gate-formal', confirm: false });
  }
  if ((tasks || []).length) {
    list.push({ key: 'formal', label: '形式化关卡', done: tasks.every(isDone), anchor: 'gate-formal', confirm: false });
  }
  list.push({ key: 'summary', label: '要点小结', done: !!gates[`${scopeKey}::summary`], anchor: 'gate-summary', confirm: true });
  return { gates: list, done: list.filter(g => g.done).length, total: list.length, entryDone: list.every(g => g.done) };
}

/** 逻辑入门单元关卡清单（unit 项需含 { unitId, unitKey, gradableCount, exerciseDoneCount }）。 */
export function logicUnitGates({ unit, gates }) {
  const readDone = !!(unit.unitKey && gates[`${unit.unitKey}::read`]);
  const exDone = unit.gradableCount > 0 && (unit.exerciseDoneCount || 0) >= unit.gradableCount;
  const list = [
    { key: 'read', label: '阅读讲解', done: readDone, anchor: 'gate-read', confirm: true },
    { key: 'exercises', label: '完成练习', done: exDone, anchor: 'gate-exercises', confirm: false }
  ];
  return { gates: list, done: list.filter(g => g.done).length, total: list.length, unitDone: list.every(g => g.done) };
}

/** 章节级关卡（v1.6）：教材学习（本章单元读完）与证明任务（本章任务全通过）。
 *  plan 项需含 { studyTask: {done}, counts: {proof, proofDone, proofTotal} }。 */
export function chapterTaskGates({ plan }) {
  if (!plan || plan.availability !== 'ok') return { gates: [], done: 0, total: 0, chapterDone: false };
  const proofDone = plan.counts.proof > 0 && plan.counts.proofDone >= plan.counts.proofTotal;
  const list = [
    { key: 'study', label: '教材学习', done: !!plan.studyTask?.done, anchor: 'study-task', confirm: false },
    { key: 'proof', label: '证明任务', done: proofDone, anchor: 'proof-tasks', confirm: false }
  ];
  return { gates: list, done: list.filter(g => g.done).length, total: list.length, chapterDone: list.every(g => g.done) };
}
