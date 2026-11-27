/* purify.js —— 前端渲染投影（字段白名单，tasks §2.5 的 L3 层）
 *
 * 视图组件只接收字段白名单内的数据：白名单外字段一律不进入渲染；开发模式下对白名单外
 * 字段给出断言告警（工程侧可见，不进入视图）。这是服务端下发投影（view-projector.js）
 * 之后的第二道前端防线，用于杜绝内部字段意外进入 DOM。
 *
 * 两个面（与 content/purity-lexicon.js 的「可见文案 / 代码标识符」两面一致）：
 *   · ALLOW —— 面向学习者的**视图字段白名单**：只登记视图侧字段名。白名单放行即等于
 *              「可进入渲染」，故内部字段名（unitId / taskKey / gradable 等）一律不得
 *              出现在此（QA-01-frontend-018）。
 *   · ALIAS —— **线格式字段名 → 视图字段名**的别名表：服务端下发的字段名只在此处出现
 *              一次，视图组件只认别名后的名字，内部字段名因此被收拢到单一位置。
 *
 * 约束：ALIAS 的每个视图字段名都应同时出现在对应 ALLOW 中；ALIAS 的键不得与
 *      ALLOW 的条目重名（否则线格式字段与视图字段无法区分）。
 *
 * 不透明键契约载体登记表（design FE-6，QA-04-frontend-005 的白名单口径）：
 *   taskKey / entryKey / chapterKey / unitKey / slotKey 是 v1.5「内部标识不下发、
 *   以不透明键承载」契约的**载体词汇**——服务端按下发这些键，前端按这些键回传与
 *   定位（任务卡反查、单元锚点、章节路由拼接）。它们登记进 ALLOW 属视图字段名的
 *   正当登记，不是内部标识泄露（QA-05-frontend 哨兵按本登记表放行）。
 */

const isDev = typeof process !== 'undefined' && process.env && process.env.NODE_ENV !== 'production';

/** 按白名单投影对象；alias 为「视图字段名 → 线格式字段名」映射。 */
export function project(source, allowed, alias = null) {
  const out = {};
  if (!source || typeof source !== 'object') return out;
  const allow = new Set(allowed || []);
  /* 线格式字段名 → 视图字段名（别名表反向索引） */
  const wireToView = new Map();
  for (const [view, wire] of Object.entries(alias || {})) wireToView.set(wire, view);
  for (const k of Object.keys(source)) {
    const view = wireToView.get(k);
    if (view) { out[view] = source[k]; continue; }   /* 别名字段：按视图名落位 */
    if (allow.has(k)) { out[k] = source[k]; continue; }
    if (isDev) console.warn(`[purify] 字段「${k}」不在白名单内，已从渲染数据中剔除`);
  }
  return out;
}

/** 按白名单投影数组。 */
export const projectList = (list, allowed, alias = null) =>
  (Array.isArray(list) ? list.map(x => project(x, allowed, alias)) : []);

/** 单元导航：只保留前后单元标题（不携带单元键等内部标识）。 */
export function projectNavigation(nav) {
  const one = x => (x && typeof x === 'object' ? { title: String(x.title ?? '') } : null);
  return { prev: one(nav?.prev), next: one(nav?.next) };
}

/* ---------------- 各视图数据域白名单（视图字段名） ---------------- */

export const ALLOW = {
  /** 章级单元清单响应 */
  unitList: ['title', 'segment', 'availability'],
  /** 章级单元清单条目 */
  unit: ['key', 'order', 'title', 'objectives', 'hasVisualization', 'read'],
  /** 单元详情（五部分正文 + 绑定可视化） */
  unitDetail: ['title', 'sections', 'visualizations', 'goalNote', 'availability'],
  /** 单元正文分区 */
  section: ['part', 'heading', 'markdown'],
  /** 可视化条目 */
  visualization: ['vizId', 'title', 'caption', 'elementLabels', 'altText', 'schematic', 'svg'],
  /** 逻辑练习（不含答案与判定口径） */
  exercise: ['id', 'type', 'stem', 'options', 'rows', 'pairFirst', 'pairSecond', 'scored'],
  /** 逻辑练习判定结果（不含判定口径与内部标识） */
  judgeResult: ['correct', 'answer', 'knowledgePoint', 'commonError', 'scored'],
  /** 逻辑单元清单 */
  logicUnit: ['id', 'key', 'order', 'title', 'objectives', 'exerciseCount', 'gradableCount', 'exerciseDoneCount', 'hasReading'],
  /** 学习路径段（服务端 path.js 的段投影不含 note；登记悬空字段会让 I1 映射完备性
   *  断言（qa-frontend-r03-purify-closure / purify-twoface）判红） */
  segment: ['key', 'title', 'goal', 'status', 'criteria', 'progress'],
  /** 章节响应（design FE-6：GET /api/view/chapters/:chapterKey，course-store 消费；
   *  entries[].tasks 由调用方按 task 域二次投影） */
  chapter: ['chapterKey', 'chapter', 'title', 'entries'],
  /** 知识点条目（viewEntry 投影：entryKey 为不透明键契约载体，见头部登记表） */
  entry: ['entryKey', 'name', 'statement', 'source', 'goal', 'tasks'],
  /** 任务对象（TaskCard / course-store 反查消费；taskKey 为不透明键契约载体；
   *  done/at 由 progress map 承载，不进任务对象） */
  task: ['taskKey', 'intent', 'layers', 'hints', 'distractors', 'availableLayers', 'hasQuiz'],
  /** 章节任务清单（design FE-6：GET /api/view/chapters/:chapterKey/plan；
   *  proofTasks[] 为清单自有结构（taskKey/title/layer/difficulty/done/hasQuiz/unitKey/unitTitle），
   *  由 project() 浅投影放行——practice 视图按 unitKey 定位回教材属契约载体用法） */
  plan: ['chapterKey', 'title', 'availability', 'studyTask', 'proofTasks', 'counts']
};

/* ---------------- 线格式 → 视图字段别名（内部字段名只在此处出现） ---------------- */

export const ALIAS = {
  unit: { key: 'unitKey' },
  exercise: { scored: 'gradable' },
  judgeResult: { scored: 'gradable' },
  logicUnit: { id: 'unitId', key: 'unitKey' }
};
