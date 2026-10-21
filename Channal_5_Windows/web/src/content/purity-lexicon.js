/* purity-lexicon.js —— 禁止清单词表（tasks §2.2，对应规格 §6.6 十项禁止项）
 *
 * 用途：供 tools/verify-purity.mjs 三重扫描（源码文案 / 构建产物 / 渲染快照）消费，
 *       检出面向学习者的可见内容中是否泄漏内部术语。违规即非零退出。
 *
 * 说明：本文件属工程侧文件，其条目名不得出现在学习者视图。
 *       词表可持续补充；每条规则给出 id、禁止项描述与可扫描正则。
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
  }
];

/** 扫描文本，返回命中项（{ ruleId, desc, matches }[]）。排除规则：本文件与门禁脚本自身按调用方处理。 */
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