/* purity-lexicon.js —— 禁止清单词表（tasks §2.2，对应规格 §6.6 十项禁止项）
 *
 * 用途：供 tools/verify-purity.mjs 三重扫描（源码文案 / 构建产物 / 渲染快照）消费，
 *       检出面向学习者的可见内容中是否泄漏内部术语。违规即非零退出。
 *
 * 说明：本文件属工程侧文件，其条目名不得出现在学习者视图。
 *       词表可持续补充；每条规则给出 id、禁止项描述与可扫描正则。
 *
 * ---------------- 两个面：可见文案 vs 代码标识符（QA-01-frontend-006） ----------------
 * 内部术语在源码里有两种出现形态，二者口径不同：
 *   · 可见文案面：出现在面向学习者的文字里（界面文案、正文、图注）—— 一律违规。
 *   · 代码标识符面：出现在代码标识符、接口字段名、对象键位置（如 api.viewQuiz(taskKey)
 *     中的 taskKey、字段登记表里的 unitId）—— 属工程侧，不构成违规。
 * 因此本词表的每一项都标注了 codeExempt 标记：
 *   · codeExempt: true  —— 该规则的词同时是代码标识符面术语：源码扫描时跳过纯代码
 *     标识符位置，可见文案面仍然生效（见 scanCode / scanText 的分工）。
 *   · 未标注 —— 该规则只针对可见文案面，任何位置出现都按可见文案判定。
 * 源码扫描的实际实现（tools/verify-purity.mjs）采取「只扫描字符串字面量与 JSX 文本」
 * 的口径：裸标识符天然不进入候选集，故源码层天然满足标识符豁免；
 * scanCode() 把这一豁免显式化，供需要扫描整段源码的调用方使用。
 *
 * 词表项的边界：只登记「面向学习者的可见文案中不得出现的词」。字段登记表
 * （web/src/content/purify.js 的 ALLOW/ALIAS）属代码标识符面，白名单只登记视图
 * 字段名，线格式字段名收拢在别名表中（QA-01-frontend-018）。
 */

export const PURITY_RULES = [
  {
    id: 'P01',
    desc: '步骤主键与步骤标识',
    patterns: [/\bch\d{2}-[a-z0-9][a-z0-9-]*\b/gi, /\bstep\s*id\b/gi, /\bstepId\b/g, /\bstep\s*\{/g]
  },
  {
    id: 'P02',
    desc: '文件名与目录名',
    patterns: [/\.qmd\b/gi, /proof-ir/gi, /quiz-bank/gi, /Channal_\d+[A-Za-z_]*/g, /server\/data/gi, /Ch\d{2}_[\w\u4e00-\u9fa5]+/g]
  },
  {
    id: 'P03',
    desc: 'Lean 路径 / 引理名 / 库名 / 工具链名',
    patterns: [/\blemma\s*:/gi, /\blake\s+env\b/gi, /\bMathlib\b/g, /ComplexToolkit/g, /\.lean\b/gi, /Chapters\//g, /\bsorry\b/g]
  },
  {
    id: 'P04',
    desc: '锚点标识',
    patterns: [/\btext[_ ]anchor\b/gi, /textAnchor/g, /锚点\s*（/g]
  },
  {
    id: 'P05',
    desc: '判定环境技术参数',
    patterns: [/并发\s*1/g, /120s/g, /exit_check\.L\d/gi, /\bexitCheck\b/g, /\bdistractors\b/gi, /yaml\s+distractors/gi]
  },
  {
    id: 'P06',
    desc: '内部规范文档名与章节号',
    patterns: [/衔接对照说明/g, /撰写规范/g, /章节任务书/g, /术语中英对照表/g]
  },
  {
    id: 'P07',
    desc: '内部元数据字段名',
    codeExempt: true,
    patterns: [/\bentryRefs\b/g, /\bsupportLayers\b/g, /\bslotKey\b/g, /\bgradable\b/g, /\bchapterKey\b/g, /\bunitId\b/g, /\bgate\b\s*[:：]/g]
  },
  {
    id: 'P08',
    desc: '内容组织实现说明',
    patterns: [/\bSSOT\b/gi, /\bproof-ir\b/gi, /四层投影/g, /学习模式前置屏/g, /\bL[1-4]\s*层任务\b/g]
  },
  {
    id: 'P09',
    desc: '过程性与占位内容',
    patterns: [/待回填/g, /后续补充/g, /本文档正在/g, /项目文档/g, /工程侧/g]
  },
  {
    id: 'P10',
    desc: '面向需求方 / 维护者的确认性文字',
    patterns: [/请确认/g, /请评审/g, /需求方/g, /我已完成/g, /任务已完成/g, /按您的要求/g]
  },
  {
    id: 'P11',
    desc: '发布与更新实现术语（不得出现在面向使用者的说明中）',
    patterns: [
      /checksums/gi, /\bsha-?256\b/gi, /\bjournal\.json\b/gi, /\.update-state/gi,
      /apply-update/gi, /pack-release/gi, /publish\.ps1/gi, /\bselfcheck\b/gi,
      /\.lake\b/gi, /lakefile/gi, /\bnode_modules\b/gi, /\bpackage\.json\b/gi,
      /server\/data/gi, /Channel5-Local\.prev/gi, /\.sha256\b/gi
    ]
  },
  {
    id: 'P12',
    desc: '发布过程性文字',
    patterns: [/待发布/g, /草稿版本/g, /请维护者/g, /内部编号/g, /构建标识/g]
  },
  {
    id: 'P13',
    desc: '不透明内部键名（线格式字段面：代码标识符豁免，可见文案面禁止）',
    codeExempt: true,
    patterns: [/\bentryId\b/g, /\btaskKey\b/g, /\bunitKey\b/g, /\bentryKey\b/g, /\bscopeKey\b/g]
  }
];

/* ---------------- 答案面豁免维度（U-008/U-014；QA-04-content-005 档位「属答案本身不可消」） ----------------
 * 判卷口径的字面载体（答案 / 候选 / L2 判定词表 / 参考代码行 / 下发指令行）与判卷答案逐字同源，
 * 改写即改坏判卷基准（checkFills 字面全等、samesource 守卫「下发写法==判卷答案」不变式、
 * L2 关键词原始字面量）。这些字段按「文件 glob + 字段路径」登记在 EXEMPT_FACES：
 * verify-purity.mjs 扫描内容根时，命中若落在豁免面（且规则号在豁免范围内）则不计违规，
 * 但输出豁免命中计数 —— 门禁绿得诚实，豁免本身留痕可审计。
 *
 * 字段语义：
 *   file   —— 文件 glob（相对 03_步骤元数据/<kind>/）：'quiz-bank/**' 全题库、'quiz-bank/Ch05.yaml' 单文件。
 *   fields —— 字段路径模式：段与段以 . 分隔；「裸键名」匹配任意深度的同名键（可带 [i] 下标）；
 *             「key[i]」精确匹配下标；「key[]」匹配任意下标；模式作为整条字段路径的**后缀**匹配。
 *   rules  —— 本豁免面适用的规则号；'*' = 全部规则。
 *
 * 依据：round-05 content 泳道定级底稿（tmp/qa-harness/05/content/evidence/purity-violations.json；
 *       round-02 定级清单 tmp/qa-harness/02/ 已清理，按 C1 台账 §一.3 口径以其逐处
 *       answerOwners / disposition 重建等价清单）+ release_v161 研判台账 ADJ-C1-ANS / ADJ-C1-07 / ADJ-C2-03。
 */
export const EXEMPT_FACES = [
  /* 判卷答案与候选（holes[].answer / holes[].candidates / blanks[].answer）：
     checkFills 字面全等的基准串，串内任何 token 都是答案本身的组成部分。 */
  {
    id: 'ANS-quiz-answer',
    file: 'quiz-bank/**',
    fields: ['answer', 'candidates'],
    rules: ['P01', 'P02', 'P03', 'P05', 'P08'],
    reason: '判卷答案/候选（checkFills 字面全等基准），改写即改坏判卷'
  },
  /* L2 判定词表（l2check.mustInclude / mustExclude）：checkL2 按字面消费的关键词
     （引擎侧另有 libAlias 双侧归一 —— 词表本身必须保持原始字面量）。 */
  {
    id: 'ANS-quiz-l2check',
    file: 'quiz-bank/**',
    fields: ['mustInclude', 'mustExclude'],
    rules: ['P01', 'P02', 'P03', 'P05', 'P08'],
    reason: 'L2 判定词表原始字面量（checkL2 消费），改写即改坏 L2 口径'
  },
  /* 参考解析的代码行（reference.code）：学习者要看的证明原文，代码行逐字保留
     （下发层 learnerReference 也只净化注释行、代码行原样）；代码中的库名/引理名属答案面。 */
  {
    id: 'ANS-quiz-reference-code',
    file: 'quiz-bank/**',
    fields: ['reference.code'],
    rules: ['P03', 'P05'],
    reason: '参考解析代码行（逐字保留的教学原文，samesource 同源不变式依赖）'
  },
  /* 参考解析散文中与判卷答案逐字内嵌同源的句子（ADJ-C1-ANS；round-05 定级「属答案本身不可消」）：
     quiz-bank/Ch05.yaml steps[13]（ch05-singularity-class-01）walkthrough[1] 含
     ComplexToolkit.essential_singularity_dense_image（该步判卷答案组成部分），
     与 proof-ir Ch05 theorems[12].steps[0].hints[1] 互为逐字孪生串，单侧改写即失同步。 */
  {
    id: 'ANS-quiz-walkthrough-embedded',
    file: 'quiz-bank/Ch05.yaml',
    fields: ['steps[13].reference.walkthrough'],
    rules: ['P03'],
    reason: 'ch05-singularity-class-01 判卷答案逐字内嵌的参考解析（ADJ-C1-ANS；答案面失同步红线）'
  },
  /* proof-ir 下发指令行（定理级与 per-step 的 layers.L3）：L3 是 quiz 题面 taskText 的取值源
     （server/index.js），其中反引号指令行 = 该步判卷答案的逐字载体
     （qa-e2e-samesource-guard 依赖「下发写法==判卷答案」不变式）。 */
  {
    id: 'ANS-proofir-instruction-L3',
    file: 'proof-ir/**',
    fields: ['layers.L3'],
    rules: ['P03'],
    reason: '下发指令行（quiz taskText 源），反引号行=判卷答案逐字载体（ADJ-C1-05/-06/-07）'
  },
  /* proof-ir 步骤提示中与 quiz-bank walkthrough 逐字内嵌同源的句子（ADJ-C1-ANS）：
     proof-ir/Ch05.yaml theorems[12].steps[0].hints[1] 与 quiz-bank Ch05
     steps[13].reference.walkthrough[1] 逐字孪生。 */
  {
    id: 'ANS-proofir-hints-embedded',
    file: 'proof-ir/Ch05.yaml',
    fields: ['theorems[12].steps[0].hints'],
    rules: ['P03'],
    reason: '与 quiz-bank walkthrough 逐字内嵌同源的教师提示（ADJ-C1-ANS）'
  }
];

/* 扫描文本，返回命中项（{ ruleId, desc, matches }[]）。排除规则：本文件与门禁脚本自身按调用方处理。
 *
 * 口径：可见文案面（严格）—— 词表全量生效。凡是交给学习者看的文字（界面文案、教材正文、
 *       接口响应体中的字段名）都用本函数判定。 */
export function scanText(text) {
  const hits = [];
  for (const rule of PURITY_RULES) {
    const matches = [];
    for (const re of rule.patterns) {
      const found = String(text).match(re);
      if (found) matches.push(...found);
    }
    if (matches.length) hits.push({ ruleId: rule.id, desc: rule.desc, matches: [...new Set(matches)] });
  }
  return hits;
}

/* 代码标识符面：仅 codeExempt 规则适用豁免 —— 纯代码标识符位置的命中不计违规，
 * 出现在文字语境中的命中仍然计违规。用于扫描整段源码而非字符串字面量的场合。 */
export function scanCode(text) {
  const s = String(text);
  const hits = [];
  for (const rule of PURITY_RULES) {
    const matches = [];
    for (const re of rule.patterns) {
      if (!rule.codeExempt) {
        const found = s.match(re);
        if (found) matches.push(...found);
        continue;
      }
      /* codeExempt：跳过纯代码标识符位置 */
      const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
      let m;
      while ((m = rx.exec(s)) !== null) {
        if (!isCodeIdentifierAt(s, m.index, m[0].length)) matches.push(m[0]);
        if (m[0] === '') break;
      }
    }
    if (matches.length) hits.push({ ruleId: rule.id, desc: rule.desc, matches: [...new Set(matches)] });
  }
  return hits;
}

/* 命中位置是否属于「纯代码标识符」：整段文本即该标识符（字段登记表 / 标识符列表），
   或紧邻代码符号（成员访问、对象键、实参等）。

   ⚠ 修正（QA-02-frontend-04）：旧实现只看「相邻字符是否属于代码符号集」，而
   **半角逗号/分号也在该集合里** —— 中文句子里「见 taskKey, 另见 unitId」这种
   散文写法会让命中被误判为「代码标识符位置」而**豁免**，导致 6 条真违规逃逸。
   故：(a) 把 `,` `;` 移出代码符号集（它们在中文散文里极常见，区分力太低）；
       (b) 命中**紧邻中文字符**时一律**不豁免**（中文语境 ⇒ 散文，不是标识符）。 */
const CODE_SYMBOL = /[.$:()[\]{}<>=+\-*/|!?'"`]/;
const CJK = /[一-鿿]/;
function isCodeIdentifierAt(text, index, len) {
  if (text.trim() === text.slice(index, index + len)) return true;
  const before = index > 0 ? text[index - 1] : '';
  const after = index + len < text.length ? text[index + len] : '';
  /* 紧邻中文字符 ⇒ 散文语境，不豁免（否则中文句子里的真违规会逃逸） */
  if (CJK.test(before) || CJK.test(after)) return false;
  return CODE_SYMBOL.test(before) || CODE_SYMBOL.test(after);
}
