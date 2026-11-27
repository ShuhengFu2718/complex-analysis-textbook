import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { api } from './api.js';
import { COPY } from './content/copy.js';
import { ALLOW, ALIAS, project, projectList } from './content/purify.js';

const Ctx = createContext(null);
export const useCourse = () => useContext(Ctx);

/* 视图状态（当前视图 / 单元锚点）单独成 context：
   切换视图只让视图级组件重渲染，不波及全部任务卡。 */
const ViewCtx = createContext(null);
export const useView = () => useContext(ViewCtx);

const PREF_KEY = 'c5-prefs';
const MODES = ['L1', 'L2', 'L3', 'L4'];

export function CourseProvider({ children }) {
  const [outline, setOutline] = useState(null);
  const [progress, setProgress] = useState({});
  const [bookmarks, setBookmarks] = useState([]);
  const [answers, setAnswers] = useState({});                  // v1.3：填空作答（键 stepId::layer::slotKey）
  const [learnMode, setLearnModeState] = useState(null);       // v1.3：学习方式偏好（v1.5 降级为默认聚焦层初始值，不再是入口条件）
  const [modeLoaded, setModeLoaded] = useState(false);         // learnmode 加载完成
  const [learningEntry, setLearningEntryState] = useState(null); // v1.5：学习起点（null=未选定）
  const [entryLoaded, setEntryLoaded] = useState(false);       // v1.5：学习起点加载完成（决定是否呈现起点选择屏）
  const [path, setPath] = useState(null);                      // v1.5：学习路径（段序列 + 当前段）
  const [units, setUnits] = useState({});                      // v1.5：当前章单元清单缓存
  const [logicProgress, setLogicProgress] = useState(null);    // v1.5：逻辑入门段进度
  const [gates, setGates] = useState({});                      // 多关卡串联：确认类关卡状态（键 scopeKey::gate）
  const [flash, setFlash] = useState(null);                    // 轻提示（info/warning，自动消失）
  const [edition, setEdition] = useState(null);                // v1.4：发行版事实（前端不自行推断）
  const [learner, setLearner] = useState(null);                // cookie/本地身份 {learnerId, short}
  const [chapter, setChapter] = useState(null);                // 当前章完整数据
  const [chapterKey, setChapterKey] = useState('ch00');
  const [entryId, setEntryId] = useState(null);                // 当前条目（定理级）
  const [stepId, setStepId] = useState(null);                  // 当前任务点
  const [view, setView] = useState('study');                   // v1.6：当前视图（study 教材学习 / practice 练习）
  const [plan, setPlan] = useState(null);                       // v1.6：当前章的章节任务清单
  const [focusUnitKey, setFocusUnitKey] = useState(null);       // v1.6：从练习回教材时定位的单元
  const [currentUnitKey, setCurrentUnitKey] = useState(null);   // v1.6：当前显示的教材单元（跨视图保持）
  const [pendingView, setPendingView] = useState(null);         // v1.6：切章时要落到的视图（教材优先）
  const [dark, setDark] = useState(false);
  const [fontScale, setFontScale] = useState(0);               // 0/1/2 三档
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [error, setError] = useState(null);

  /* 前端界面偏好持久化（localStorage，仅本地版提供清除入口） */
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      if (typeof p.dark === 'boolean') setDark(p.dark);
      if ([0, 1, 2].includes(p.fontScale)) setFontScale(p.fontScale);
    } catch { /* ignore */ }
    setPrefsLoaded(true);
  }, []);
  useEffect(() => {
    if (prefsLoaded) { try { localStorage.setItem(PREF_KEY, JSON.stringify({ dark, fontScale })); } catch { /* ignore */ } }
  }, [dark, fontScale, prefsLoaded]);

  const refreshOutline = useCallback(() => api.viewOutline().then(o => setOutline(o)).catch(() => setError(COPY.common.unknownError)), []);
  /* 第二道前端防线：学习路径段按视图字段白名单投影后再进入渲染 */
  const refreshPath = useCallback(() => api.learningPath()
    .then(p => setPath(p ? { ...p, segments: projectList(p.segments, ALLOW.segment) } : null))
    .catch(() => setPath(null)), []);
  const refreshLearnerData = useCallback(() => {
    api.viewProgressRead().then(setProgress).catch(() => {});   // v1.5 视图化：taskKey 键，与 completeStep 本地写入/卡片读取一致
    api.viewBookmarks().then(setBookmarks).catch(() => {});
    api.viewAnswers().then(setAnswers).catch(() => {});
    api.learnmode().then(r => { setLearnModeState(r.learnMode); setModeLoaded(true); }).catch(() => setModeLoaded(true));
    api.learnEntry().then(r => { setLearningEntryState(r.learningEntry); setEntryLoaded(true); }).catch(() => setEntryLoaded(true));
    refreshPath();
  }, [refreshPath]);
  const refreshLogicProgress = useCallback(() => api.logicProgress().then(setLogicProgress).catch(() => setLogicProgress(null)), []);
  const refreshGates = useCallback(() => api.gates().then(setGates).catch(() => {}), []);
  /* v1.6：章节任务清单刷新（关卡或进度变化后，练习视图的计数需同步） */
  const refreshPlan = useCallback((key = null) => {
    const k = key || chapterKey;
    if (!k) return Promise.resolve();
    /* 第二道前端防线（design FE-6）：章节任务清单按视图字段白名单投影后再进入状态 */
    return api.viewChapterPlan(k).then(p => setPlan(project(p, ALLOW.plan))).catch(() => setPlan(null));
  }, [chapterKey]);

  const openChapter = useCallback((key, entry = null, step = null, targetView = null) => {
    setChapterKey(key);
    if (targetView) setPendingView(targetView);
    api.viewChapter(key).then(c => {
      /* 第二道前端防线（design FE-6）：章节/条目/任务按视图字段白名单投影后再进入渲染。
         project 为浅投影，tasks 数组按 task 域二次投影；entryKey/taskKey 是登记在案的
         不透明键契约载体（purify.js 头部登记表），投影后仍可用于反查与定位。 */
      const pc = c ? {
        ...project(c, ALLOW.chapter),
        entries: projectList(c.entries, ALLOW.entry).map(e => ({ ...e, tasks: projectList(e.tasks, ALLOW.task) }))
      } : c;
      setChapter(pc);
      const e = entry && pc.entries.find(x => x.entryKey === entry) ? entry : pc.entries[0]?.entryKey;
      setEntryId(e);
      const entry0 = pc.entries.find(x => x.entryKey === e);
      const s = step && entry0?.tasks.find(x => x.taskKey === step) ? step : entry0?.tasks[0]?.taskKey;
      setStepId(s);
    }).catch(() => setError(COPY.common.unknownError));
    /* 第二道前端防线：单元清单按视图字段白名单投影后再进入渲染 */
    api.unitList(key).then(u => setUnits(prev => ({
      ...prev,
      [key]: { ...project(u, ALLOW.unitList), units: projectList(u?.units, ALLOW.unit, ALIAS.unit) }
    }))).catch(() => {});
    api.viewChapterPlan(key).then(p => setPlan(project(p, ALLOW.plan))).catch(() => setPlan(null));
  }, []);

  useEffect(() => {
    refreshOutline();
    refreshLearnerData();
    refreshLogicProgress();
    refreshGates();
    api.me().then(setLearner).catch(() => {});
    api.edition().then(setEdition).catch(() => {});   // 失败时保持 null（数据管理默认不渲染）
  }, [refreshOutline, refreshLearnerData, refreshLogicProgress, refreshGates]);
  useEffect(() => { openChapter(chapterKey); }, [chapterKey, openChapter]);

  /* v1.6：进入任一章节时落到教材学习视图；若本次切章是显式指定视图（如从目录进入练习），则服从该指定 */
  useEffect(() => {
    setView(pendingView || 'study');
    setPendingView(null);
    setFocusUnitKey(null);
    setCurrentUnitKey(null);   /* 切章后教材位置重置到该章首个单元 */
  }, [chapterKey]);   // eslint-disable-line

  const entry = useMemo(() => chapter?.entries.find(e => e.entryKey === entryId) ?? null, [chapter, entryId]);
  const step = useMemo(() => entry?.tasks.find(s => s.taskKey === stepId) ?? null, [entry, stepId]);

  // 学习任务门禁：知识点内前序未达成则锁定
  const isLocked = useCallback(s => {
    if (!entry) return true;
    const i = entry.tasks.findIndex(x => x.taskKey === s.taskKey);
    return entry.tasks.slice(0, i).some(x => !progress[x.taskKey]?.done);
  }, [entry, progress]);

  const completeStep = useCallback((taskKey, done) => api.viewProgress(taskKey, done).then(() => {
    setProgress(p => {
      const n = { ...p };
      if (done) n[taskKey] = { done: true, at: new Date().toISOString() }; else delete n[taskKey];
      return n;
    });
    refreshOutline();
  }), [refreshOutline]);

  const toggleBookmark = useCallback(entryKey => api.viewToggleBookmark(entryKey).then(r => setBookmarks(r.bookmarks)), []);

  /* v1.3：学习方式偏好持久化（v1.5 降级为默认聚焦层初始值；仅正向保存，不再作为入口条件） */
  const setLearnMode = useCallback(m => {
    if (!MODES.includes(m)) return Promise.reject(new Error('invalid mode'));
    setLearnModeState(m);
    return api.setLearnmode(m).catch(() => setError(COPY.common.unknownError));
  }, []);

  /* v1.5：学习起点持久化（乐观更新；保存失败时会话内仍按所选起点运行） */
  const setLearningEntry = useCallback(e => {
    if (!['logic', 'lean', 'direct'].includes(e)) return Promise.reject(new Error('invalid entry'));
    setLearningEntryState(e);
    return api.setLearnEntry(e).then(() => refreshPath()).catch(err => { setError(COPY.guide.entrySaveFailed); throw err; });
  }, [refreshPath]);

  /* v1.5：重新选择学习起点（回到起点选择屏，仅会话内，不删除既有数据） */
  const clearLearningEntry = useCallback(() => setLearningEntryState(null), []);

  /* 多关卡串联：进入某学习路径段（段键 logic/lean/analysis → 起点值 logic/lean/direct）+ 切到该段首章 */
  const setEntrySegment = useCallback(key => {
    const val = key === 'analysis' ? 'direct' : key;
    if (!['logic', 'lean', 'direct'].includes(val)) return Promise.reject(new Error('invalid segment'));
    return Promise.resolve(setLearningEntry(val)).then(() => {
      if (val === 'logic') return;
      const firstCh = (outline?.segments || []).find(s => s.key === key)?.chapters?.[0]?.chapterKey;
      if (firstCh) setChapterKey(firstCh);
    });
  }, [setLearningEntry, outline]);

  /* 多关卡串联：确认类关卡（乐观更新；失败回滚并提示） */
  const confirmGate = useCallback((scopeKey, gate, done) => {
    const k = `${scopeKey}::${gate}`;
    setGates(g => { const n = { ...g }; if (done) n[k] = { at: new Date().toISOString() }; else delete n[k]; return n; });
    return api.setGate(scopeKey, gate, done)
      .then(() => { refreshPlan(chapterKey); })   /* v1.6：关卡变化后刷新本章任务清单（阅读计数等） */
      .catch(() => {
        setGates(g => { const n = { ...g }; if (done) delete n[k]; else n[k] = { at: new Date().toISOString() }; return n; });
        setFlash({ msg: '关卡状态未能保存，请重试', severity: 'warning' });
      });
  }, [chapterKey, refreshPlan]);

  /* v1.3：填空作答本地同步 */
  const setAnswer = useCallback((key, item) => setAnswers(a => ({ ...a, [key]: item })), []);

  /* v1.4：清除后界面即时空态刷新（无需重启） */
  const reloadAfterPurge = useCallback(() => {
    refreshLearnerData();
    refreshOutline();
    refreshLogicProgress();
    refreshGates();
  }, [refreshLearnerData, refreshOutline, refreshLogicProgress, refreshGates]);

  /* v1.6：章级任务口径 = 1 个学习任务 + N 个证明任务；当前章取自任务清单，其余章取自目录计数 */
  const chapterStats = useCallback(key => {
    const p = plan?.chapterKey === key ? plan : null;
    if (p) {
      return {
        total: 1 + (p.counts?.proof ?? 0),
        done: (p.studyTask?.done ? 1 : 0) + (p.counts?.proofDone ?? 0)
      };
    }
    const ch = (outline?.segments || []).flatMap(s => s.chapters).find(x => x.chapterKey === key);
    if (!ch) return { total: 0, done: 0 };
    const studyDone = (ch.unitCount ?? 0) > 0 && (ch.unitDoneCount ?? 0) >= (ch.unitCount ?? 0);
    return { total: 1 + (ch.proofCount ?? 0), done: (studyDone ? 1 : 0) + (ch.proofDoneCount ?? 0) };
  }, [outline, plan]);

  /* 主 context 的取值与视图状态解耦：仅当这些状态真的变化时才产生新对象，
     避免「切视图」把整棵组件树（含全部任务卡）重渲染一遍。 */
  const value = useMemo(() => ({
    outline, progress, bookmarks, answers, learnMode, modeLoaded, edition, learner,
    learningEntry, entryLoaded, path, units, logicProgress, gates, flash,
    chapter, chapterKey, entryId, stepId, entry, step,
    plan, dark, fontScale, error,
    setChapterKey, setEntryId, setStepId, setDark, setFontScale, setError, setFlash,
    openChapter, isLocked, completeStep, toggleBookmark, chapterStats, refreshOutline, refreshPath, refreshLogicProgress, refreshGates, refreshPlan,
    setLearnMode, setLearningEntry, clearLearningEntry, setEntrySegment, confirmGate, setAnswer, reloadAfterPurge
  }), [
    outline, progress, bookmarks, answers, learnMode, modeLoaded, edition, learner,
    learningEntry, entryLoaded, path, units, logicProgress, gates, flash,
    chapter, chapterKey, entryId, stepId, entry, step, plan, dark, fontScale, error,
    openChapter, isLocked, completeStep, toggleBookmark, chapterStats,
    refreshOutline, refreshPath, refreshLogicProgress, refreshGates, refreshPlan,
    setLearnMode, setLearningEntry, clearLearningEntry, setEntrySegment, confirmGate, setAnswer, reloadAfterPurge
  ]);

  const viewValue = useMemo(() => ({
    view, setView, focusUnitKey, setFocusUnitKey, currentUnitKey, setCurrentUnitKey
  }), [view, focusUnitKey, currentUnitKey]);

  return (
    <Ctx.Provider value={value}>
      <ViewCtx.Provider value={viewValue}>{children}</ViewCtx.Provider>
    </Ctx.Provider>
  );
}