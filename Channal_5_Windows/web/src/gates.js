/* gates.js —— 多关卡串联：关卡状态计算（前端唯一口径源）
 *
 * 知识点段四关：① 阅读讲解（确认类）→ ② 理解检查（有关卡题的任务全通过；无题自动跳过）
 *              → ③ 形式化关卡（全部任务通过）→ ④ 要点小结（确认类）。
 * 逻辑段两关：① 阅读讲解（确认类）→ ② 完成练习（全部可判题练习答对）。
 * 软门禁：关卡仅记过程态，任何情况下不阻断作答。
 */

/** 知识点（entry）关卡清单。tasks 项需含 { taskKey, done?, hasQuiz? }；progress 为 taskKey 键（null 时用 tasks 自带 done）。
 *
 * 「已读」双作用域口径（与后端 unitRead 对齐）：单元已读 = 单元键 `${scopeKey}::read` 关卡，
 * 或该单元 entryRefs 指向的知识点键 `${entryKey}::read` 关卡。视图层拿不到内部 entryRefs，
 * 故第二条路径由调用方二选一传入：
 *   · entryKeys —— 单元所含知识点的 entryKey 清单（逐键查 gates，供能列出知识点键的场景）；
 *   · unitRead  —— 调用方预判的单元已读（服务端 unit.read 已并入双口径后下发）。
 * 二者均缺省时回落单元键单一作用域（既有调用方语义不变）。 */
export function entryGates({ tasks, progress, gates, scopeKey, entryKeys = null, unitRead = null }) {
  const isDone = t => (progress ? !!progress[t.taskKey]?.done : !!t.done);
  const readDone = unitRead !== null ? !!unitRead
    : !!gates[`${scopeKey}::read`] || (Array.isArray(entryKeys) && entryKeys.some(ek => !!gates[`${ek}::read`]));
  const quizTasks = (tasks || []).filter(t => t.hasQuiz);
  const list = [
    { key: 'read', label: '阅读讲解', done: readDone, anchor: 'gate-read', confirm: true }
  ];
  if (quizTasks.length) {
    list.push({ key: 'quiz', label: '理解检查', done: quizTasks.every(isDone), anchor: 'gate-quiz', confirm: false });
  }
  if ((tasks || []).length) {
    list.push({ key: 'formal', label: '形式化关卡', done: tasks.every(isDone), anchor: 'gate-formal', confirm: false });
  }
  list.push({ key: 'summary', label: '要点小结', done: !!gates[`${scopeKey}::summary`], anchor: 'gate-summary', confirm: true });
  return { gates: list, done: list.filter(g => g.done).length, total: list.length, entryDone: list.every(g => g.done) };
}

/** 逻辑入门单元关卡清单（unit 项需含 { id, key, gradableCount, exerciseDoneCount }；
 *  id / key 为视图字段名，线格式字段名由 purify 的别名表转换而来）。 */
export function logicUnitGates({ unit, gates }) {
  const readDone = !!(unit.key && gates[`${unit.key}::read`]);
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
