// 课程数据库 API 封装（对应 Express /api/*）
// 后端不可用（网络异常 / 5xx）时广播全局事件，由 App 层 Snackbar 可见化，避免「按键无反应」静默黑洞
const notifyBackendDown = () => { try { window.dispatchEvent(new CustomEvent('c5-backend-down')); } catch { /* ignore */ } };
const F = (...a) => fetch(...a).catch(err => { notifyBackendDown(); throw err; });
const j = r => (r.ok ? r.json() : r.text().then(t => {
  if (r.status >= 500) notifyBackendDown();
  let msg = r.statusText;
  try { msg = JSON.parse(t).error || msg; } catch { /* 非 JSON 错误体（如代理页 502）保留状态文本 */ }
  const err = new Error(msg);
  err.status = r.status;   /* 供 UI 区分「判卷排队中（429）」与真正的失败 */
  return Promise.reject(err);
}));
const post = (path, body) => F(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(j);

export const api = {
  me: () => F('/api/me').then(j),
  outline: () => F('/api/outline').then(j),
  chapter: key => F(`/api/chapters/${key}`).then(j),
  textbook: key => F(`/api/textbook/${key}`).then(j),
  progress: () => F('/api/progress').then(j),
  setProgress: (stepId, done) => post('/api/progress', { stepId, done }),
  notes: (stepId = '') => F(`/api/notes${stepId ? `?stepId=${encodeURIComponent(stepId)}` : ''}`).then(j),
  addNote: (stepId, text) => post('/api/notes', { stepId, text }),
  delNote: id => F(`/api/notes/${id}`, { method: 'DELETE' }).then(j),
  discussions: (chapterKey = '') => F(`/api/discussions${chapterKey ? `?chapterKey=${encodeURIComponent(chapterKey)}` : ''}`).then(j),
  addDiscussion: (chapterKey, text) => post('/api/discussions', { chapterKey, text }),
  bookmarks: () => F('/api/bookmarks').then(j),
  toggleBookmark: entryId => post('/api/bookmarks', { entryId }),
  /* v1.2 关卡级判卷 */
  quiz: stepId => F(`/api/quiz/${encodeURIComponent(stepId)}`).then(j),
  judge: (stepId, code) => post('/api/judge', { stepId, code }),
  judgeLevel: (stepId, fills) => post('/api/judge', { stepId, fills }),
  /* v1.3 实时审查 / 参考解析 / 填空作答 / L2 判定 / 学习模式 */
  review: (stepId, code) => post('/api/review', { stepId, code }),
  reveal: stepId => post(`/api/quiz/${encodeURIComponent(stepId)}/reveal`, {}),
  answers: () => F('/api/answers').then(j),
  saveAnswer: (stepId, layer, slotKey, text) => post('/api/answers', { stepId, layer, slotKey, text }),
  l2check: (stepId, text) => post('/api/l2check', { stepId, text }),
  learnmode: () => F('/api/learnmode').then(j),
  setLearnmode: learnMode => post('/api/learnmode', { learnMode }),
  /* v1.4 发行版与数据清除 */
  edition: () => F('/api/edition').then(j),
  purge: categories => post('/api/purge', { categories }),
  /* v1.5 学习起点 / 学习路径 / 教材单元 / 可视化 / 逻辑入门 */
  learnEntry: () => F('/api/view/learnentry').then(j),
  setLearnEntry: learningEntry => post('/api/view/learnentry', { learningEntry }),
  learningPath: () => F('/api/view/path').then(j),
  unitList: chapterKey => F(`/api/view/units/${encodeURIComponent(chapterKey)}`).then(j),
  unitDetail: (chapterKey, unitKey) => F(`/api/view/units/${encodeURIComponent(chapterKey)}/${encodeURIComponent(unitKey)}`).then(j),
  visualizations: () => F('/api/view/visualizations').then(j),
  logicUnits: () => F('/api/view/logic/units').then(j),
  logicExercises: unitId => F(`/api/view/logic/units/${encodeURIComponent(unitId)}/exercises`).then(j),
  logicJudge: (unitId, exerciseId, submitted) => post('/api/view/logic/judge', { unitId, exerciseId, submitted }),
  logicProgress: () => F('/api/view/logic/progress').then(j),
  /* v1.5 视图化读取（内部标识不下发，以不透明键承载） */
  viewOutline: () => F('/api/view/outline').then(j),
  viewChapter: chapterKey => F(`/api/view/chapters/${encodeURIComponent(chapterKey)}`).then(j),
  viewQuiz: taskKey => F(`/api/view/quiz/${encodeURIComponent(taskKey)}`).then(j),
  /* v1.6 章节任务清单（1 学习任务 + N 证明任务） */
  viewChapterPlan: chapterKey => F(`/api/view/chapters/${encodeURIComponent(chapterKey)}/plan`).then(j),
  viewReveal: taskKey => post(`/api/view/quiz/${encodeURIComponent(taskKey)}/reveal`, {}),
  /* v1.5 视图化写入入口 */
  viewProgress: (taskKey, done) => post('/api/view/progress', { taskKey, done }),
  viewJudge: (taskKey, code) => post('/api/view/judge', { taskKey, code }),
  viewJudgeLevel: (taskKey, fills) => post('/api/view/judge', { taskKey, fills }),
  viewReview: (taskKey, code) => post('/api/view/review', { taskKey, code }),
  viewSaveAnswer: (taskKey, layer, slotKey, text) => post('/api/view/answers', { taskKey, layer, slotKey, text }),
  viewL2check: (taskKey, text) => post('/api/view/l2check', { taskKey, text }),
  viewAnswers: () => F('/api/view/answers').then(j),
  viewProgressRead: () => F('/api/view/progress').then(j),
  viewBookmarks: () => F('/api/view/bookmarks').then(j),
  viewToggleBookmark: entryKey => post('/api/view/bookmarks', { entryKey }),
  viewNotes: () => F('/api/view/notes').then(j),
  viewAddNote: (taskKey, text) => post('/api/view/notes', { taskKey, text }),
  viewDelNote: id => F(`/api/view/notes/${id}`, { method: 'DELETE' }).then(j),
  /* 多关卡串联：确认类关卡（read / summary） */
  gates: () => F('/api/view/gates').then(j),
  setGate: (scopeKey, gate, done) => post('/api/view/gates', { scopeKey, gate, done })
};