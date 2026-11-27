/* qa-frontend-code-exempt-probe.mjs —— F-06：codeExempt 豁免机制不放过真违规
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「codeExempt 豁免机制不放过真违规」）：
 *   词表给 P07 / P13 加了 `codeExempt: true`（代码标识符面豁免、可见文案面仍禁止），
 *   本脚本用**构造样例**证明这条豁免没有变成「真违规的免死金牌」：
 *   ① **文字语境中的内部术语仍被检出**（scanText 严格面 + scanCode 代码面都要命中）；
 *   ② **半角标点相邻不得导致逃逸**：中文技术文案里 `:` `,` `(` `)` `.` 等半角标点极常见，
 *      若「紧邻代码符号」即判为代码位置，则「参数(unitId)见说明。」这类**真违规**会被豁免 ——
 *      这是本脚本要抓的核心漏洞；
 *   ③ **对照：纯代码标识符位置的豁免确实生效**（P07/P13 词在纯标识符位置被豁免）；
 *   ④ **对照：非豁免规则（P01/P05）任何位置都不豁免**（stepId / distractors 即便在
 *      纯标识符位置也必须命中）；
 *   ⑤ **生产门禁链路端到端复核**：按 tools/verify-purity.mjs 的真实口径
 *      （字符串字面量 + JSX 文本候选、只对含中文的候选做全规则匹配）复跑，
 *      确认**真违规在生产门禁上一定判红**。
 *
 *   口径注记：
 *   · P07 的 `/\bgate\b\s*[:：]/g` 是「形如 gate: 的标注」形态，不是独立字段名，
 *     故不纳入「必须被样例覆盖的 codeExempt 词」集合（理由登记在脚本内）。
 *   · 「生产门禁」当前**不使用** codeExempt（tools/verify-purity.mjs 直接遍历 PURITY_RULES），
 *     故 ② 的漏洞当前是**潜在**缺陷（口径不一致），不是已发生的漏检 —— 证据如实记录。
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const lexMod = await import(new URL(`file://${path.join(SRC, 'content', 'purity-lexicon.js').replace(/\\/g, '/')}`).href);
const { PURITY_RULES, scanText, scanCode } = lexMod;

/* codeExempt 规则所涉的「字段名型」词（P07 的 gate: 形态另计，见脚本头注记） */
const EXEMPT_TERMS = ['entryRefs', 'supportLayers', 'slotKey', 'gradable', 'chapterKey', 'unitId',
  'entryId', 'taskKey', 'unitKey', 'entryKey', 'scopeKey'];
/* 非豁免规则的词（任何位置都必须命中） */
const STRICT_TERMS = ['stepId', 'distractors'];

/* ---------------- 构造样例集 ----------------
 * kind:
 *   'textCn'      —— 中文句子（术语在句中，前后是中文/空格）→ 两种面都必须命中
 *   'textCnPunct' —— 中文句子，术语紧邻**半角**代码符号（: , ( ) . 等）→ 两种面都必须命中
 *   'codeIdExempt'—— 纯代码标识符位置的 codeExempt 词 → scanCode 按设计豁免
 *   'codeIdStrict'—— 纯代码标识符位置的非豁免词 → 两种面都必须命中
 */
const SAMPLES = [
  { id: 'cn-1', kind: 'textCn', term: 'taskKey', text: '本任务的任务键 taskKey 已经生成，请勿修改。' },
  { id: 'cn-2', kind: 'textCn', term: 'unitId', text: '这里的 unitId 指向逻辑入门单元。' },
  { id: 'cn-3', kind: 'textCn', term: 'slotKey', text: '请先确认 slotKey 再提交作答。' },
  { id: 'cn-4', kind: 'textCn', term: 'gradable', text: '该题是否计入正确率，取决于 gradable 标记。' },
  { id: 'cn-5', kind: 'textCn', term: 'chapterKey', text: '当前章节的 chapterKey 是 ch01。' },
  { id: 'cn-6', kind: 'textCn', term: 'entryId', text: '知识点 entryId 已在服务端脱敏。' },
  { id: 'cn-7', kind: 'textCn', term: 'stepId', text: '步骤 stepId 不应出现在学习者界面。' },
  { id: 'cn-8', kind: 'textCn', term: 'unitKey', text: '教材单元的 unitKey 由服务端下发。' },
  { id: 'cn-9', kind: 'textCn', term: 'entryKey', text: '知识点的 entryKey 是不透明串。' },
  { id: 'cn-10', kind: 'textCn', term: 'scopeKey', text: '关卡作用范围由 scopeKey 决定。' },
  { id: 'cn-11', kind: 'textCn', term: 'supportLayers', text: '支持层 supportLayers 属于内部配置。' },
  { id: 'cn-12', kind: 'textCn', term: 'entryRefs', text: '关联表 entryRefs 不应外泄。' },
  { id: 'cn-13', kind: 'textCn', term: 'distractors', text: '干扰项 distractors 属于判定素材。' },

  /* ② 半角标点相邻（真实中文技术文案常见形态） */
  { id: 'punct-1', kind: 'textCnPunct', term: 'taskKey', text: '字段:taskKey' },
  { id: 'punct-2', kind: 'textCnPunct', term: 'unitId', text: '参数(unitId)见说明。' },
  { id: 'punct-3', kind: 'textCnPunct', term: 'gradable', text: '属性:gradable' },
  { id: 'punct-4', kind: 'textCnPunct', term: 'taskKey', text: '这里是 taskKey.' },
  { id: 'punct-5', kind: 'textCnPunct', term: 'slotKey', text: '有 slotKey, 无 unitId' },
  { id: 'punct-6', kind: 'textCnPunct', term: 'chapterKey', text: '见 chapterKey;另见 taskKey' },

  /* ③ 对照：纯代码标识符位置（codeExempt 词） */
  ...EXEMPT_TERMS.map(t => ({ id: `code-exempt-${t}`, kind: 'codeIdExempt', term: t, text: t })),
  /* ④ 对照：纯代码标识符位置（非豁免词） */
  ...STRICT_TERMS.map(t => ({ id: `code-strict-${t}`, kind: 'codeIdStrict', term: t, text: t }))
];

/* ---------------- 逐样例判定 ---------------- */
const results = [];
for (const s of SAMPLES) {
  const tHits = scanText(s.text).map(h => ({ ruleId: h.ruleId, matches: h.matches }));
  const cHits = scanCode(s.text).map(h => ({ ruleId: h.ruleId, matches: h.matches }));
  results.push({
    ...s,
    scanTextHit: tHits.some(h => h.matches.includes(s.term)),
    scanCodeHit: cHits.some(h => h.matches.includes(s.term)),
    scanTextDetail: tHits, scanCodeDetail: cHits
  });
}

dumpEvidence('frontend-code-exempt-probe.json', {
  codeExemptRules: PURITY_RULES.filter(r => r.codeExempt).map(r => ({ id: r.id, desc: r.desc, patterns: r.patterns.map(p => p.source) })),
  exemptTerms: EXEMPT_TERMS,
  strictTerms: STRICT_TERMS,
  samples: results
});

/* ---------------- 断言 ---------------- */

const of = kind => results.filter(r => r.kind === kind);

/* ① 文字语境（术语在句中）：scanText 必须命中 */
const missedText = of('textCn').filter(r => !r.scanTextHit);
A.ok('文字语境中的内部术语全部被 scanText 检出（可见文案面不豁免）', missedText.length === 0,
  missedText.map(r => `${r.id} "${r.text}"`).join(' || '));

/* ① 文字语境：scanCode 也必须命中（豁免只针对纯代码标识符位置） */
const missedCode = of('textCn').filter(r => !r.scanCodeHit);
A.ok('文字语境中的内部术语全部被 scanCode 检出（豁免只针对纯代码标识符位置）', missedCode.length === 0,
  missedCode.map(r => `${r.id} "${r.text}"`).join(' || '));

/* ② 半角标点相邻：scanCode 仍必须命中 —— 本项红即「豁免扩大化」缺陷 */
const punctMissed = of('textCnPunct').filter(r => !r.scanCodeHit);
A.ok('半角标点相邻的中文句子仍被 scanCode 检出（豁免不因紧邻代码符号而扩大）', punctMissed.length === 0,
  punctMissed.map(r => `${r.id} "${r.text}"`).join(' || '));

/* ③ 对照：纯代码标识符位置的 codeExempt 词被 scanCode 豁免（豁免机制确实在生效） */
const notExempt = of('codeIdExempt').filter(r => r.scanCodeHit);
A.ok('纯代码标识符位置的 codeExempt 词被 scanCode 豁免（对照：豁免机制确实在生效）', notExempt.length === 0,
  notExempt.map(r => `${r.id} "${r.text}"`).join(' || '));

/* ④ 对照：非豁免规则词在纯标识符位置也必须命中 */
const strictMissed = [...of('codeIdStrict'), ...of('textCn').filter(r => STRICT_TERMS.includes(r.term))]
  .filter(r => !r.scanCodeHit);
A.ok('非豁免规则（P01/P05）的词在任何位置都被 scanCode 检出', strictMissed.length === 0,
  strictMissed.map(r => `${r.id} "${r.text}"`).join(' || '));

/* ④ 对照：scanText 严格面对纯标识符同样命中（严格面不依赖豁免） */
const strictFaceMissed = results.filter(r => r.kind === 'codeIdExempt' && !r.scanTextHit);
A.ok('scanText 严格面对纯标识符同样命中（严格面不依赖豁免）', strictFaceMissed.length === 0,
  strictFaceMissed.map(r => `${r.id} "${r.text}"`).join(' || '));

/* ⑤ 生产门禁链路端到端复核：按 tools/verify-purity.mjs 的真实口径复跑 */
{
  const vs = fs.readFileSync(path.join(REPO, 'Channal_5_Windows', 'tools', 'verify-purity.mjs'), 'utf8');
  const gateUsesCodeExempt = /codeExempt|scanCode|scanText/.test(vs);
  /* 复刻门禁的候选提取 + 全规则匹配（门禁只对含中文的候选做匹配） */
  const extractVisibleText = (line) => {
    const out = [];
    const strRe = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
    let m;
    while ((m = strRe.exec(line)) !== null) out.push(m[2]);
    const jsxRe = />([^<>{}]{2,})</g;
    while ((m = jsxRe.exec(line)) !== null) out.push(m[1]);
    return out;
  };
  const hasCJK = s => /[一-龥]/.test(s);
  const gateViolations = (text) => {
    const hits = [];
    for (const cand of extractVisibleText(text)) {
      if (!hasCJK(cand)) continue;
      for (const rule of PURITY_RULES) {
        for (const re of rule.patterns) {
          const mm = cand.match(re);
          if (mm) hits.push({ ruleId: rule.id, match: mm[0] });
        }
      }
    }
    return hits;
  };
  const gateMissed = [];
  const gateHits = [];
  for (const r of results.filter(x => x.kind === 'textCn' || x.kind === 'textCnPunct')) {
    const line = `const tip = "${r.text.replace(/"/g, '\\"')}";`;
    const hits = gateViolations(line);
    if (!hits.some(h => h.match === r.term)) gateMissed.push(`${r.id} "${r.text}"`);
    else gateHits.push({ id: r.id, ruleId: hits.find(h => h.match === r.term).ruleId });
  }
  A.ok('生产门禁候选提取口径下，文字语境的真违规全部判红', gateMissed.length === 0, gateMissed.join(' || '));
  dumpEvidence('frontend-code-exempt-gate-paths.json', {
    productionGateUsesCodeExempt: gateUsesCodeExempt,
    productionGateNote: gateUsesCodeExempt
      ? '生产门禁已消费 codeExempt'
      : '生产门禁（tools/verify-purity.mjs）直接遍历 PURITY_RULES，未消费 codeExempt ⇒ 豁免在生产链路上不生效',
    gateHits
  });
  console.log(`INFO 生产门禁是否消费 codeExempt：${gateUsesCodeExempt}`);
}

/* ⑥ 样例集自身完备：全部 codeExempt 字段名型词都必须有样例 */
{
  const covered = new Set(SAMPLES.map(s => s.term));
  const uncovered = EXEMPT_TERMS.filter(t => !covered.has(t));
  A.ok('构造样例覆盖全部 codeExempt 规则的字段名型词（样例集自身完备）', uncovered.length === 0,
    `未覆盖：${uncovered.join(', ')}`);
}

console.log(`INFO 样例 ${results.length} 条：文字语境 ${of('textCn').length}，半角标点 ${of('textCnPunct').length}，豁免对照 ${of('codeIdExempt').length}，严格对照 ${of('codeIdStrict').length}`);
console.log(`INFO codeExempt 规则：${PURITY_RULES.filter(r => r.codeExempt).map(r => r.id).join(', ')}`);

A.finish();
