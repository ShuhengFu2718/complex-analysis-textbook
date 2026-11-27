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

/* 面向学习者的散文净化（QA-01-content-004 的**服务端**部分）：
   题面（layers.L3 / holes.prompt / blanks.prompt / walkthrough）本身写有内部标识与库名，
   内容侧修改须经研判（U-002），但**下发层**可以先行保证不外泄：
     ① 去掉「（关卡 chXX-…）」这类内部括注
     ② 把残留的内部步骤标识替换为「本题」
     ③ 中性化文件名与目录名（quiz-bank / proof-ir / .lean）

   ⚠ **绝不做**「库名 → 中性说法」的替换（QA-02-content-001 / QA-02-api-*-prose-semantics）：
   判卷口径（`checkFills`）是**对原始题库的字面全等**，而 L2 自然语言题还要求答案含
   特定关键词（如「Mathlib」）—— 一旦下发层改写题面措辞：
     ① `ComplexToolkit` 被换成「本课程的证明库」⇒ 题面既不是答案、也不是合法 Lean（12 题受影响）；
     ② `Mathlib` 被换成「标准数学库」⇒ 学习者照题面作答**必然被判错**（L2 关键词对不上）。
   改写措辞并不能消除「答案结构泄露」（tactic + 全部实参仍在题面里），却**直接破坏学习闭环**。
   ⇒ 下发层只做**不影响判卷**的净化：去内部步骤标识、去内部括注、中性化与判卷无关的文件/目录名。
   库名与答案结构的处置属**内容侧研判 + 词表「答案面豁免」口径**（QA-02-content-002 → U-014）。 */
export function learnerProse(s) {
  if (s == null) return '';
  return String(s)
    .replace(/[（(]\s*关卡\s*ch\d{2}-[a-z0-9-]+\s*[)）]/g, '')
    .replace(/\bch\d{2}-[a-z0-9][a-z0-9-]*\b/g, '本题')
    /* 文件名与目录名：只做「去掉/中性化」，不改写语义（实测不与 L2 必含关键词冲突） */
    .replace(/\bquiz-bank\b/gi, '题库')
    .replace(/\bproof-ir\b/gi, '步骤元数据')
    .replace(/\.lean\b/gi, '')
    /* 其余内部术语（QA-02-api-007：骨架注释行实测漏项） */
    .replace(/\blemma\s*:/gi, '引理：')
    .replace(/Chapters\/\S*/g, '')
    .replace(/待回填/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* 参考解析：散文部分（walkthrough）整体净化；**code 只净化注释行**（代码行逐字保留 ——
   参考代码是学习者要看的原文，改动它会破坏「参考解析」这一教学功能）。
   code 的注释行实测含库名 / `Chapters/` 路径 / 真实步骤标识（QA-02-api-008），故按注释行净化。 */
export function learnerReference(ref) {
  if (!ref) return ref;
  const out = { ...ref };
  if (Array.isArray(ref.walkthrough)) out.walkthrough = ref.walkthrough.map(learnerProse);
  if (typeof ref.code === 'string') out.code = learnerSkeleton(ref.code);
  return out;
}

/* 骨架：**只净化注释行**（整行以 -- 开头），代码行逐字保留。
   理由：骨架是学习者要编辑的代码面，改动代码行会破坏判卷；而注释行里常出现
   库名/引理名等内部术语（例：「-- …（对应 lemma: Complex.normSq_mul）：直接引用 Mathlib 一般引理闭合。」）。
   判卷用的是服务端自己的骨架副本（assembleSkeleton），与下发的展示副本无关；
   自由代码模式下学习者提交的就是他看到的这份 ⇒ 两端一致。 */
export function learnerSkeleton(s) {
  if (s == null) return '';
  return String(s).split('\n')
    .map(line => (/^\s*--/.test(line) ? learnerProse(line) : line))
    .join('\n');
}