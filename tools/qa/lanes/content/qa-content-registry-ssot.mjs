/* qa-content-registry-ssot.mjs —— 登记表口径的单一事实源（round-02 · C-02）
 *
 * 目标（ideas.md「Content」段 ★ C-02）：
 *   覆盖率口径的**单一事实源** —— round-01 发现分子分母不同总体（ch06 高报 20 个百分点）、
 *   全局比率与逐章分母不同源（233 vs 171）。
 *   期望：覆盖率由一个函数计算，登记表与门禁读同一口径。
 *
 * 本脚本对 v15-registry.json 的三处口径问题各自给出**可判定判据**：
 *   ① 「已形式化章均为 100%」—— 逐章实测是否真的 100%；
 *   ② 全局比率分母（233 vs 171）—— 登记值是否与逐章覆盖率同分母、可相互换算；
 *   ③ appB 的 100%（分母为 0）—— 该行是否代表真实覆盖。
 * 另外核对登记表是否把关键口径登记为**机读字段**（而不是只能靠人读的自由文本）。
 *
 * 口径来源：tools/verify-content.mjs（唯一计算口径）与 v15-registry.json（唯一事实源）。
 */
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { REGISTRY, buildIndexes, coverageByChapter } from './qa-content-lib.mjs';

const A = makeAsserter();

const idx = buildIndexes();
const cov = coverageByChapter(idx);
const byCh = new Map(cov.map(r => [r.chapterKey, r]));

/* 「已形式化章」= 该章无 blocked_declaration_absent 条目（与登记表 _note 的口径一致） */
const formalizedChapters = cov.filter(r => r.blocked === 0);
const vacuous = cov.filter(r => r.formal === 0);          /* 分母为 0 的章 */

/* 全局比率：两种分母 */
const sum = (arr, k) => arr.reduce((n, r) => n + r[k], 0);
const totalSteps = sum(cov, 'total');                      /* 审计口径分母：全部步骤 */
const formalSteps = sum(cov, 'formal');                    /* 核验口径分母：已形式化正式步骤 */
const hitsAll = sum(cov, 'withQuiz');                      /* 分子（不筛总体，verify-content 旧口径） */
const hitsInScope = sum(cov, 'hitInDenominator');          /* 分子（与分母同总体，verify-content 现口径） */

/* ---------------- ① 「已形式化章均为 100%」 ---------------- */
const formalizedRows = formalizedChapters.map(r => ({
  chapterKey: r.chapterKey, formal: r.formal, withQuiz: r.withQuiz,
  hitInDenominator: r.hitInDenominator,
  coverage: r.formal ? r.hitInDenominator / r.formal : null,
  hitOutsideDenominator: r.hitOutsideDenominator
}));
const notFull = formalizedRows.filter(r => r.formal > 0 && r.coverage < 1);
const claimAllFull = /已形式化章均为\s*100\s*%/.test(REGISTRY.quizBank?._note || '');

/* ---------------- ② 全局比率分母 ---------------- */
const note = REGISTRY.quizBank?._note || '';
const ratioClaims = [...note.matchAll(/(\d+)\s*\/\s*(\d+)\s*=\s*(0?\.\d+|\d+\s*%)/g)].map(m => ({
  raw: m[0], numerator: Number(m[1]), denominator: Number(m[2]), value: m[3]
}));
/* 登记表的分母口径声明：_note 自称分母为「该章已形式化的正式步骤」 */
const declaresFormalDenominator = /分母口径为[^。]*已形式化的正式步骤/.test(note);
/* 单一事实源判据：登记表声明了分母口径，则该口径下的比率必须用**该分母**；
   若声明的分母与实际写出的比率分母不是同一个数，即为口径不同源（QA-01-content-008）。 */
const ratioConsistent = ratioClaims.length > 0 && ratioClaims.every(c => {
  if (declaresFormalDenominator) {
    /* 声明口径 = 已形式化正式步骤 ⇒ 分子分母都必须是该总体 */
    return c.denominator === formalSteps && c.numerator === hitsInScope;
  }
  return (c.denominator === totalSteps && c.numerator === hitsAll)
    || (c.denominator === formalSteps && c.numerator === hitsInScope);
});

/* ---------------- ③ 分母为 0 的章（appB） ---------------- */
const vacuousRows = vacuous.map(r => ({
  chapterKey: r.chapterKey, formal: r.formal, blocked: r.blocked, total: r.total,
  conventionCoverage: r.formal ? r.hitInDenominator / r.formal : 1,
  quizFileExists: false
}));
/* 分母为 0 时 verify-content.mjs 约定记 1（即 100%）——需在登记/输出中可区分「不适用」 */
const distinguishesVacuous = /N\/A|不适用|分母\s*0|无形式化/.test(note);

/* ---------------- ④ 机读性：关键口径是否为结构化字段 ---------------- */
const structured = {
  hasPerChapterCoverage: !!REGISTRY.quizBank?.perChapterCoverage,
  hasMeasuredGlobalRatio: !!REGISTRY.quizBank?.measuredGlobalRatio,
  hasDenominatorDefinition: !!REGISTRY.quizBank?.coverageDenominator,
  hasVacuousMarker: !!REGISTRY.quizBank?.vacuousCoverageMarker
};
const machineReadable = Object.values(structured).every(Boolean);

/* ---------------- ⑤ 登记表其余数值口径与实测一致 ---------------- */
const expectedTotalSteps = REGISTRY.quizBank?.expectedTotalSteps;
const stepsRegistryOk = expectedTotalSteps === undefined || expectedTotalSteps === totalSteps;
const minCov = REGISTRY.quizBank?.minQuizCoverageOfSteps ?? 0;
const belowFloor = cov.filter(r => r.formal > 0 && (r.hitInDenominator / r.formal) < minCov - 1e-9)
  .map(r => `${r.chapterKey}:${((r.hitInDenominator / r.formal) * 100).toFixed(0)}%`);

dumpEvidence('registry-ssot.json', {
  note,
  claimAllFull, formalizedRows, notFull,
  ratioClaims, declaresFormalDenominator, ratioConsistent,
  totals: { totalSteps, formalSteps, hitsAll, hitsInScope, auditRatio: hitsAll / totalSteps, verifyRatio: hitsInScope / formalSteps },
  vacuousRows, distinguishesVacuous, structured, machineReadable,
  stepsRegistryOk, expectedTotalSteps, minCov, belowFloor,
  perChapter: cov.map(r => ({
    chapterKey: r.chapterKey, total: r.total, formal: r.formal, blocked: r.blocked,
    withQuiz: r.withQuiz, hitInDenominator: r.hitInDenominator,
    hitOutsideDenominator: r.hitOutsideDenominator,
    coverage: r.formal ? r.hitInDenominator / r.formal : null
  }))
});

/* ---------------- 断言 ---------------- */
A.ok('登记表声明的「已形式化章均为 100%」与逐章实测一致',
  !claimAllFull || notFull.length === 0,
  `声明命中；实测未达 100% 的已形式化章：${notFull.map(r => `${r.chapterKey}=${(r.coverage * 100).toFixed(0)}%`).join('、')}`);
A.ok('登记表声明的全局比率与逐章覆盖率同分母（可相互换算）',
  ratioClaims.length > 0 && ratioConsistent,
  `登记比率 ${JSON.stringify(ratioClaims.map(c => c.raw))}；审计口径 ${hitsAll}/${totalSteps}，核验口径 ${hitsInScope}/${formalSteps}`);
A.ok('分母为 0 的章（appB）不被记为真实 100%（须可区分「不适用」）',
  !vacuous.length || distinguishesVacuous,
  `分母为 0 的章：${vacuous.map(r => r.chapterKey).join('、')}；登记表未给出「不适用」标记`);
A.ok('登记表把覆盖率口径登记为机读字段（可被脚本直接比对，而非自由文本）',
  machineReadable,
  `缺失字段：${Object.entries(structured).filter(([, v]) => !v).map(([k]) => k).join('、')}`);
A.ok('登记表的 expectedTotalSteps 与实测步骤总数一致',
  stepsRegistryOk, `登记 ${expectedTotalSteps} / 实测 ${totalSteps}`);
A.ok('各章题库覆盖率均不低于登记下限 minQuizCoverageOfSteps',
  belowFloor.length === 0, `低于下限：${belowFloor.join('、')}`);

console.log(`[registry-ssot] 已形式化章 ${formalizedChapters.length} 个，其中未达 100% 的 ${notFull.length} 个：${notFull.map(r => r.chapterKey).join('、')}`);
console.log(`[registry-ssot] 全局：审计口径 ${hitsAll}/${totalSteps}=${(hitsAll / totalSteps * 100).toFixed(1)}%，核验口径 ${hitsInScope}/${formalSteps}=${(hitsInScope / formalSteps * 100).toFixed(1)}%`);
console.log(`[registry-ssot] 登记表声明的比率：${JSON.stringify(ratioClaims.map(c => c.raw))}`);
console.log(`[registry-ssot] 证据：${path.join(EVIDENCE_DIR, 'registry-ssot.json')}`);
A.finish();
