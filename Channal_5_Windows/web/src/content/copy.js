/* copy.js —— 面向学习者可见文案的单一来源（tasks §2.1，按六类分组）
 *
 * 规则：
 *   ① 全部面向学习者的可见文案必须出自本文件，视图组件禁止内联自由文案；
 *   ② 术语统一为教学语言（"教学方式""学习起点""教材单元""知识点""学习任务"等）；
 *   ③ 本文件不出现任何内部术语（步骤主键 / 文件名 / 工具链 / 内部字段名等），
 *      由 tools/verify-purity.mjs 以 purity-lexicon.js 词表扫描守护。
 *
 * 六类分组：textbook 教材内容 / viz 教学可视化 / exercise 练习与判定反馈 /
 *          guide 学习引导 / tools 学习者个人工具 / edition 发行版与数据说明。
 */

export const COPY = {
  /* ---- 1. 教材内容 ---- */
  textbook: {
    unitLabel: '教材内容',
    loadFailed: '教材内容加载失败，请稍后重试',
    empty: '本章教材内容正在整理中',
    emptyUnit: '本单元正文正在整理中，暂时没有可阅读的内容',
    partialNote: '本单元部分内容暂未就绪，其余内容可正常阅读',
    outlineEmpty: '本章暂无教材单元',
    readGoal: '阅读目标',
    parseFailed: '本段内容暂时无法排版，以下保留原始文本',
    formulaFailed: '部分公式暂时无法显示，已保留原始符号，请对照文字说明理解'
  },

  /* ---- 2. 教学可视化 ---- */
  viz: {
    sectionLabel: '图示',
    unavailable: '图示暂时无法显示，请参考上方文字说明',
    schematicNote: '示意图，未按实际比例'
  },

  /* ---- 3. 练习与判定反馈 ---- */
  exercise: {
    correct: '回答正确',
    wrong: '回答错误',
    answerIs: '正确答案',
    knowledgePoint: '考查知识点',
    commonError: '常见错误',
    selfCheck: '自评题（不参与正确率统计）',
    submit: '提交',
    submitting: '判定中…',
    notReady: '练习正在准备中，请稍后重试',
    accuracyLabel: '正确率',
    empty: '本单元暂无练习'
  },

  /* ---- 4. 学习引导 ---- */
  guide: {
    entryTitle: '选择你的学习起点',
    entryIntro: '请选择最符合你当前基础的一项，之后可随时更改。',
    entryLogic: { title: '零基础入门', desc: '从逻辑学入门开始，先掌握命题、论证与常用证明方法' },
    entryLean: { title: '已有逻辑基础', desc: '从 Lean 学习入门开始，直接学习机器可检验的证明' },
    entryDirect: { title: '已有 Lean 基础', desc: '直接进入复分析学习阶段' },
    entrySaveFailed: '选择未能保存，请重试（本页面仍按你的选择继续）',
    pathLabel: '学习路径',
    currentSegment: '当前阶段',
    segmentGoal: '本阶段目标',
    segmentDone: '本阶段已完成',
    nextSegment: '接下来',
    enterNext: '进入下一阶段',
    notBlocking: '前置阶段未完成不影响继续学习',
    logicPrimer: '逻辑入门无需编写代码，阅读后完成练习即可',
    /** 逻辑入门 → Lean 入门的衔接说明（教学语言，不含技术表述） */
    logicToLeanBridge: '至此你已掌握命题与证明的基本观念。接下来，我们将把这些观念交给计算机逐条检验——'
      + '你会看到，同一个"若…则…"的推理，在机器眼中必须步步有据、不允许含糊。'
  },

  /* ---- 5. 学习者个人工具 ---- */
  tools: {
    backToTop: '回到顶部',
    nextTodo: '跳到下一个待完成的学习任务',
    fontSize: '字号',
    fontSizeLevels: ['标准', '大', '特大'],
    bookmark: '收藏本知识点',
    unbookmark: '取消收藏本知识点',
    darkMode: '深色模式',
    dataManagement: '数据管理（清除本地学习数据）',
    about: '关于本页',
    settings: '设置',
    outlineTab: '目录',
    discussionTab: '讨论',
    notesTab: '笔记',
    annotationTab: '我的收藏',
    outlineSearch: '搜索章节 / 知识点',
    noNotes: '尚无笔记',
    notePlaceholder: '写笔记…',
    annotationEmpty: '点击工具栏的收藏图标收藏当前知识点。',
    myBookmarks: '我的收藏',
    complete: '已达成',
    todo: '待完成',
    markDone: '标记学习任务完成',
    undoDone: '撤销',
    doneAt: '达成于',
    locked: '完成前序学习任务后解锁',
    hints: '提示',
    commonMistakes: '常见错误辨析',
    taskLabel: '学习任务',
    noTasks: '本知识点以阅读与理解为目标，无形式化学习任务',
    layerUnavailable: '该方式暂不可用',
    envBanner: '判卷环境未配置——判卷功能暂时不可用，请参阅《环境配置指南》完成配置。',
    envGuideLink: '环境配置指南'
  },

  /* ---- 6. 发行版与数据说明 ---- */
  edition: {
    title: '关于本页',
    learnerPrefix: '学习者',
    progressLabel: '学习任务',
    clearAll: '全部清除',
    clearSelected: '清除所选',
    confirmTitle: '确认清除？',
    confirmBody: '将清除以下类别：',
    irreversible: '清除后不可恢复。',
    cleared: '已清除',
    clearFailed: '清除失败，数据完整可重试',
    dataLocationLabel: '数据位置'
  },

  /* ---- 7. 章节任务清单（v1.6：学习页与练习页分离） ---- */
  chapter: {
    studyTab: '教材学习',
    practiceTab: '练习',
    switchToPractice: '去做本章练习',
    switchToStudy: '回到教材',
    studyTaskLabel: '本章教材学习',
    proofTasksLabel: '本章证明任务',
    studyProgress: '已读 {done} / {total} 个单元',
    proofProgress: '已完成 {done} / {total} 个证明任务',
    studyDone: '本章教材已读完',
    allProofDone: '本章证明任务已全部达成',
    noPlan: '本章的练习正在整理中，先去读教材吧',
    noTasks: '本章暂无证明任务',
    backToUnit: '看相关教材',
    selfCheckNote: '本题需对照教材自行确认，完成后手动标记',
    difficultyLabel: '难度',
    layerNames: { L1: '理解自检', L2: '表述练习', L3: '填空证明' },
    byPlan: '按章节安排',
    readDone: '已确认阅读（点击撤销）',
    readConfirm: '我已读完本单元讲解',
    readHint: '建议先阅读讲解再作答，不强制阻断',
    summaryDone: '已对照小结自查（点击撤销）',
    summaryConfirm: '我已对照「要点小结」完成自查',
    summaryHint: '对照本单元末尾的小结逐条自查，再确认完成',
    chapterEmpty: '本章教材正在整理中',
    practiceIntro: '本章的学习任务已达成，下面是本章的证明任务。',
    practiceIntroPending: '建议先读完教材再开始做题。'
  },

  /* ---- 通用 ---- */
  common: {
    loading: '正在加载…',
    loadingState: '正在加载学习者状态…',
    retry: '重试',
    cancel: '取消',
    confirm: '确认',
    unknownError: '操作未完成，请稍后重试'
  }
};

/** 按路径取文案（供组件以键取用；路径不存在时回退到 key 本身，便于开发期发现遗漏）。 */
export function t(path) {
  const parts = String(path).split('.');
  let cur = COPY;
  for (const p of parts) {
    if (cur == null) return path;
    cur = cur[p];
  }
  return cur === undefined ? path : cur;
}