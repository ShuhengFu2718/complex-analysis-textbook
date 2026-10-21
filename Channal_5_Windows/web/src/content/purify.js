/* purify.js —— 前端渲染投影（字段白名单，tasks §2.5 的 L3 层）
 *
 * 视图组件只接收字段白名单内的数据：白名单外字段一律不进入渲染；开发模式下对白名单外
 * 字段给出断言告警（工程侧可见，不进入视图）。这是服务端下发投影（view-projector.js）
 * 之后的第二道前端防线，用于杜绝内部字段意外进入 DOM。
 */

const isDev = typeof process !== 'undefined' && process.env && process.env.NODE_ENV !== 'production';

/** 按白名单投影对象；开发模式下报告被丢弃的字段。 */
export function project(source, allowed) {
  const out = {};
  if (!source || typeof source !== 'object') return out;
  const allow = new Set(allowed);
  for (const k of Object.keys(source)) {
    if (allow.has(k)) out[k] = source[k];
    else if (isDev) console.warn(`[purify] 字段「${k}」不在白名单内，已从渲染数据中剔除`);
  }
  return out;
}

/** 按白名单投影数组。 */
export const projectList = (list, allowed) => (Array.isArray(list) ? list.map(x => project(x, allowed)) : []);

/* ---------------- 各视图数据域白名单 ---------------- */

export const ALLOW = {
  /** 章级单元清单 */
  unit: ['unitKey', 'order', 'title', 'objectives', 'supportLayers', 'hasVisualization'],
  /** 单元详情（五部分 + 绑定可视化 + 学习任务） */
  unitDetail: ['unitKey', 'title', 'sections', 'visualizations', 'formalTasks', 'goalNote', 'navigation', 'availability'],
  /** 单元正文分区 */
  section: ['part', 'heading', 'markdown'],
  /** 形式化学习任务（不含任何内部标识） */
  formalTask: ['taskKey', 'title', 'availableLayers', 'done'],
  /** 可视化条目 */
  visualization: ['vizId', 'title', 'caption', 'elementLabels', 'altText', 'schematic', 'svg'],
  /** 逻辑练习（不含答案与口径） */
  exercise: ['id', 'type', 'stem', 'options', 'rows', 'pairFirst', 'pairSecond', 'gradable'],
  /** 逻辑单元清单 */
  logicUnit: ['unitId', 'order', 'title', 'objectives', 'exerciseCount'],
  /** 学习路径段 */
  segment: ['key', 'title', 'goal', 'status', 'criteria', 'progress', 'note']
};