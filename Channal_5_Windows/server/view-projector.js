/* view-projector.js —— 学习者视图下发投影层（tasks §2.1.3-C 的 L2 层）
 *
 * 两项职责：
 *   ① 不透明任务键映射：内部主键 stepId 不出现在下发响应中，对外仅以 taskKey 承载关联；
 *      taskKey 由 stepId 稳定派生（t-<8 位摘要>），不持久化，内容热重载后重建。
 *   ② 下发投影与错误文案归一：面向学习者的接口只下发「视图就绪模型」，剥离内部标识与人可读
 *      内部术语；错误响应统一返回中性文案，内部原文仅落服务端日志。
 *
 * 约束（C-3/C-4）：投影只作用于「措辞与渲染」字段，禁止删除承载教学内容的字段；
 * 既有工程接口（/api/outline 等）不经本层投影，其响应逐字节不变。
 */
import crypto from 'node:crypto';

const KEY_PREFIX = 't-';
const STUDY_KEY_PREFIX = 's-';

/** 由 stepId 稳定派生不透明任务键（同输入恒同输出，无随机性）。 */
function deriveTaskKey(stepId) {
  return KEY_PREFIX + crypto.createHash('sha256').update(String(stepId)).digest('hex').slice(0, 8);
}

/** 学习任务的不透明标识（与任务键同策略：稳定派生、不泄露内部主键）。 */
export function deriveStudyKey(studyTaskId) {
  return STUDY_KEY_PREFIX + crypto.createHash('sha256').update(String(studyTaskId)).digest('hex').slice(0, 8);
}

let stepToKey = new Map();
let keyToStep = new Map();
let entryToKey = new Map();
let keyToEntry = new Map();

/** 内容加载完成后重建双向映射（热重载后由 index.js 再次调用）。 */
export function rebuildTaskKeys(course) {
  stepToKey = new Map();
  keyToStep = new Map();
  entryToKey = new Map();
  keyToEntry = new Map();
  for (const c of course) {
    for (const e of c.entries) {
      const ek = KEY_PREFIX.replace('t-', 'e-') + crypto.createHash('sha256').update(String(e.id)).digest('hex').slice(0, 8);
      entryToKey.set(e.id, ek);
      keyToEntry.set(ek, e.id);
      for (const s of e.steps) {
        const k = deriveTaskKey(s.id);
        stepToKey.set(s.id, k);
        keyToStep.set(k, s.id);
      }
    }
  }
}

export const toTaskKey = stepId => stepToKey.get(stepId) || null;
export const fromTaskKey = taskKey => keyToStep.get(taskKey) || null;
export const toEntryKey = entryId => entryToKey.get(entryId) || null;
export const fromEntryKey = entryKey => keyToEntry.get(entryKey) || null;
export const taskKeysReady = () => stepToKey.size > 0;

/* ---------------- 错误文案归一 ---------------- */

const NEUTRAL_MESSAGE = {
  400: '提交内容有误，请检查后重试',
  404: '内容不存在或已更新',
  429: '当前判卷排队中，请稍后重试',
  500: '内容加载失败，请稍后重试',
  503: '内容正在准备中，请稍后重试'
};

/** 面向学习者的中性错误文案；未登记状态码回退通用文案。 */
export const neutralMessage = status => NEUTRAL_MESSAGE[status] || '操作未完成，请稍后重试';

/* ---------------- 字段白名单投影 ---------------- */

/** 仅保留白名单字段（值非 undefined 时），用于构造「视图就绪模型」。 */
export function pick(source, keys) {
  const out = {};
  if (!source) return out;
  for (const k of keys) {
    if (source[k] !== undefined) out[k] = source[k];
  }
  return out;
}
/* ---------------- 面向学习者的文本净化 ---------------- */

/* Lean 形式化陈述特征：类型表达式、命名空间引用、量词符号、策略关键字等。
   这类文本面向开发/形式化验证，对普通学习者无意义，不下发。 */
const LEAN_SYNTAX = /[∀∃]|\bIs[A-Z]\w*|\bComplex\.[A-Za-z]|\bTendsto\b|\bContinuousOn\b|\bHasPrimitivesOn\b|\bIsPreconnected\b|\bAnalyticAt\b|: ℂ|: ℝ|:=|\bby\b|↔|∧|∨|¬|\bsorry\b/;

/** 将库名替换为面向学习者的教学表述（保留句子可读性）。 */
export function stripLibNames(s) {
  return String(s ?? '')
    .replace(/ComplexToolkit\.\w+/g, '本课程的证明库')
    .replace(/Mathlib\.\w+/g, '标准数学库')
    .replace(/\bComplexToolkit\b/g, '本课程的证明库')
    .replace(/\bMathlib\b/g, '标准数学库')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 净化面向学习者的陈述文本：形式化类型表达式一律不下发（返回空串）；其余剥离库名。 */
export function learnerText(s) {
  const t = String(s ?? '').trim();
  if (!t) return '';
  if (LEAN_SYNTAX.test(t)) return '';
  return stripLibNames(t);
}