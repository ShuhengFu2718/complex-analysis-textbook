/* qa-content-coverage-claims.mjs —— chapter-tasks 声明覆盖率 vs 实际覆盖率
 *
 * 目标（ideas.md「内容」段第 4 条）：
 *   「chapter-tasks 声明 vs 实际覆盖率 | 声明 100% 的章实际必须 100%（ch04 42% 为重点核查对象）」
 *
 * 三类「声明值」来源（全部以机器可读的方式落地，不靠人工誊抄）：
 *   D1 登记表 v15-registry.json → quizBank._note 的文字声明
 *      · 「全课程 151/233=0.65」
 *      · 「已形式化章均为 100%」
 *      · 「最低章 ch04 为 0.42」
 *   D2 round-00 基线快照（ledger/round-01.md §3 表）——用于漂移检测
 *   D3 登记下限 quizBank.minQuizCoverageOfSteps
 *
 * 实际覆盖率口径与 tools/verify-content.mjs 完全一致：
 *   分母 = 该章「已形式化的正式步骤」（排除 role≠∅ 的折叠子步骤、
 *           排除 generic_formal_status=blocked_declaration_absent 的阻塞条目）
 *   分子 = 该章 chapter-tasks 中带题库的证明任务数
 */
import path from 'node:path';
import fs from 'node:fs';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { buildIndexes, coverageByChapter, REGISTRY, pct, SERVER_DIR } from './qa-content-lib.mjs';

const A = makeAsserter();
const idx = buildIndexes();

/* ---------- 实际覆盖率 ---------- */
const rows = coverageByChapter(idx);
for (const r of rows) {
  /* 与 tools/verify-content.mjs 完全同一约定：
   *   cov = formalSteps ? plannedQuizHit / formalSteps : 1   （分母为 0 ⇒ 记 1，即 100%）
   *   展示口径 = (cov*100).toFixed(0)                          （整数百分比）
   * 记 notApplicable = true 以便与「真空 100%」区分。 */
  r.cov = r.formal ? r.withQuiz / r.formal : 1;
  r.actualPct = Math.round(r.cov * 100);
  r.actualPct1 = pct(r.withQuiz, r.formal);
  r.notApplicable = r.formal === 0;
  r.noQuizTasks = [...idx.ctSteps.values()].filter(v => v.chapterKey === r.chapterKey && !idx.qbSteps.has(v.task.stepId)).length;
  r.formalized = r.blocked === 0;   // 「已形式化章」= 无阻塞声明的章
}

/* ---------- D1：登记表文字声明 ---------- */
const note = REGISTRY.quizBank?._note || '';
const claimAllFormalizedHundred = /已形式化章均为\s*100%/.test(note);
const claimLowestCh04 = /最低章\s*ch04\s*为\s*([0-9.]+)%/.exec(note);
const claimGlobal = /全课程\s*(\d+)\/(\d+)\s*=\s*([0-9.]+)/.exec(note);
const claimFloor = REGISTRY.quizBank?.minQuizCoverageOfSteps ?? 0;

/* 全局口径：全部步骤 vs 已形式化正式步骤 */
const totalSteps = rows.reduce((n, r) => n + r.total, 0);
const registeredSteps = rows.reduce((n, r) => n + r.withQuiz, 0);
const formalSteps = rows.reduce((n, r) => n + r.formal, 0);
const blockedSteps = rows.reduce((n, r) => n + r.blocked, 0);
const substepSteps = rows.reduce((n, r) => n + r.substep, 0);

/* 逐章：声明值 vs 实际值 */
const perChapter = rows.map(r => {
  let declared = null;
  let declaredFrom = null;
  let verdict = '未声明';
  if (claimAllFormalizedHundred && r.formalized) {
    declared = 100; declaredFrom = 'v15-registry.quizBank._note「已形式化章均为 100%」';
    verdict = r.actualPct === 100 ? '声明与事实相符' : '声明与事实不符';
  }
  if (claimLowestCh04 && r.chapterKey === 'ch04') {
    declared = Number(claimLowestCh04[1]);
    declaredFrom = `v15-registry.quizBank._note「最低章 ch04 为 ${declared}%」`;
    verdict = r.actualPct === declared ? '已知缺口（登记已如实声明）' : '声明与事实不符';
  }
  return {
    chapterKey: r.chapterKey, declared, declaredFrom, actualPct: r.actualPct,
    delta: declared === null ? null : Math.round((r.actualPct - declared) * 10) / 10,
    verdict, ...r
  };
});

/* ---------- D2：round-00 基线快照 ---------- */
const BASELINE = {
  appB: 100, ch00: 100, ch01: 93, ch02: 69, ch03: 100, ch04: 42, ch05: 73, ch06: 90,
  ch07: 100, ch08: 100, ch09: 100, ch10: 100, ch11: 100, ch12: 100, ch13: 100
};
const drift = perChapter.filter(r => BASELINE[r.chapterKey] !== undefined && BASELINE[r.chapterKey] !== r.actualPct)
  .map(r => `${r.chapterKey}: 基线 ${BASELINE[r.chapterKey]}% → 实测 ${r.actualPct}%`);
const baselineHundredViolations = perChapter
  .filter(r => BASELINE[r.chapterKey] === 100 && r.actualPct !== 100)
  .map(r => `${r.chapterKey}: 基线声明 100%，实测 ${r.actualPct}%`);
/* 基线表中的 100% 行是否都是「真实覆盖」：分母为 0 时 verify-content 约定记 1（100%），
   该行不构成覆盖率证据，须显式区分。 */
const vacuousHundred = perChapter
  .filter(r => BASELINE[r.chapterKey] === 100 && r.notApplicable)
  .map(r => `${r.chapterKey}: 基线记 100%，但该章已形式化正式步骤为 0（全部为 blocked_declaration_absent），覆盖率不适用`);

/* ---------- 缺口可解释性与分子分母总体一致性 ----------
 * 分母 formal 已剔除「阻塞声明」与「折叠子步骤」。
 *   · 缺口（分母内未出题的已形式化步骤）必须逐条登记为 noQuiz 纸笔任务；
 *   · 分子（带题库的证明任务）必须全部落在分母总体内，
 *     否则该比率不是「分母总体的覆盖率」，而是两个总体的混合比。 */
const unexplainedGap = [];
const populationMismatch = [];
for (const r of rows) {
  const formalizedIds = r.formalIds;
  const noQuizFormalized = [...formalizedIds].filter(id => !idx.qbSteps.has(id));
  const registeredAsTask = noQuizFormalized.filter(id => idx.ctSteps.has(id) && idx.ctSteps.get(id).task.noQuiz === true);
  const gap = r.formal - r.hitInDenominator;
  if (gap !== noQuizFormalized.length || noQuizFormalized.length !== registeredAsTask.length) {
    unexplainedGap.push(`${r.chapterKey}: 分母内缺口 ${gap}，已形式化但无题库 ${noQuizFormalized.length}，登记为 noQuiz 任务 ${registeredAsTask.length}（未登记：${noQuizFormalized.filter(id => !registeredAsTask.includes(id)).join(',') || '无'}）`);
  }
  r.noQuizFormalized = noQuizFormalized.length;
  r.trueCoveragePct = r.formal ? Math.round((r.hitInDenominator / r.formal) * 100) : null;
  if (r.hitOutsideDenominator.length) {
    populationMismatch.push(`${r.chapterKey}: 分子 ${r.withQuiz} 中有 ${r.hitOutsideDenominator.length} 个带题库任务落在分母之外（blocked/折叠子步）：${r.hitOutsideDenominator.join(',')}；登记口径报 ${r.actualPct}%，分母总体实际覆盖 ${r.trueCoveragePct}%`);
  }
}
const belowFloor = rows.filter(r => r.formal > 0 && r.cov < claimFloor - 1e-9)
  .map(r => `${r.chapterKey}: ${r.actualPct}% < 下限 ${(claimFloor * 100).toFixed(0)}%`);

/* 题库审查工具（server/quiz-review-lib.mjs）的覆盖率闭合判据：必须与内容规模解耦
   （QA-01-content-013）。修复前的判据是 `gReg + gSkip === gTotal && gTotal === 110`，
   内容扩到 233 后第二个条件恒不成立 ⇒ 闭合校验恒 FAIL 并向台账写入一条假的「阻断」记录。
   现在判据只保留「登记 + 跳过 === 总数」，**不得**再写死步骤总数 —— 故此处检测「写死」的存在性。 */
const libSrc = fs.readFileSync(path.join(SERVER_DIR, 'quiz-review-lib.mjs'), 'utf8');
const thresholdMatch = libSrc.match(/gTotal\s*===\s*(\d+)/);
const auditThreshold = thresholdMatch ? Number(thresholdMatch[1]) : null;
const auditThresholdMismatch = thresholdMatch
  ? [`闭合判据写死步骤总数 ${auditThreshold}，实测总步骤数 ${totalSteps} → 闭合校验恒为 FAIL`]
  : [];

dumpEvidence('coverage-claims.json', {
  registryNote: note,
  claims: {
    allFormalizedChaptersAreHundred: claimAllFormalizedHundred,
    lowestChapter: claimLowestCh04 ? { chapter: 'ch04', pct: Number(claimLowestCh04[1]) } : null,
    global: claimGlobal ? { registered: Number(claimGlobal[1]), total: Number(claimGlobal[2]), ratio: Number(claimGlobal[3]) } : null,
    floor: claimFloor
  },
  measured: { totalSteps, registeredSteps, formalSteps, blockedSteps, substepSteps },
  auditClosureThreshold: { threshold: auditThreshold, actualTotal: totalSteps, mismatch: auditThresholdMismatch },
  perChapter, drift, baselineHundredViolations, vacuousHundred, unexplainedGap, populationMismatch, belowFloor
});

/* ---------- 断言 ---------- */
A.ok('登记表声明的「全课程 登记数/步骤总数」与实测一致',
  !!claimGlobal && Number(claimGlobal[1]) === registeredSteps && Number(claimGlobal[2]) === totalSteps,
  `声明 ${claimGlobal ? `${claimGlobal[1]}/${claimGlobal[2]}` : '(无)'}，实测 ${registeredSteps}/${totalSteps}`);

A.ok('登记表声明的全局比率与逐章覆盖率同分母（已形式化正式步骤）',
  !!claimGlobal && formalSteps === Number(claimGlobal[2]),
  `声明分母 ${claimGlobal ? claimGlobal[2] : '(无)'}；逐章口径分母（已形式化正式步骤）=${formalSteps}；按逐章口径实测全局比率 ${pct(registeredSteps, formalSteps)}%`);

const formalizedChapters = perChapter.filter(r => r.formalized);
const formalizedNotHundred = formalizedChapters.filter(r => r.actualPct !== 100)
  .map(r => `${r.chapterKey} 实测 ${r.actualPct}%`);
A.ok('登记表声明「已形式化章均为 100%」与逐章实测一致',
  !claimAllFormalizedHundred || formalizedNotHundred.length === 0,
  `已形式化章 ${formalizedChapters.length} 个，其中非 100% 者 ${formalizedNotHundred.length} 个：${formalizedNotHundred.join('、')}`);

A.ok('登记表声明的「最低章 ch04」百分比与实测一致',
  !claimLowestCh04 || perChapter.find(r => r.chapterKey === 'ch04')?.actualPct === Number(claimLowestCh04[1]),
  `声明 ${claimLowestCh04 ? claimLowestCh04[1] + '%' : '(无)'}，实测 ${perChapter.find(r => r.chapterKey === 'ch04')?.actualPct}%`);

A.ok('各章实测覆盖率不低于登记下限', belowFloor.length === 0, belowFloor.join('; '));
A.ok('各章实测覆盖率与 round-00 基线快照一致（无漂移）', drift.length === 0, drift.join('; '));
A.ok('基线声明 100% 的章实际确为 100%', baselineHundredViolations.length === 0, baselineHundredViolations.join('; '));
A.ok('基线/登记表中的 100% 均为真实覆盖（分母非 0）', vacuousHundred.length === 0, vacuousHundred.join('; '));
A.ok('每章覆盖率缺口均可解释（已形式化但无题库的步骤均登记为 noQuiz 纸笔任务）', unexplainedGap.length === 0, unexplainedGap.join('; '));
A.ok('覆盖率分子（带题库的证明任务）全部落在分母（已形式化正式步骤）总体内', populationMismatch.length === 0, populationMismatch.join('; '));
A.ok('题库审查工具的覆盖率闭合判据阈值与实测总步骤数一致', auditThresholdMismatch.length === 0, auditThresholdMismatch.join('; '));

console.log('[coverage-claims] 章 | 声明 | 实测 | 差 | 判定');
for (const r of perChapter) {
  console.log(`  ${r.chapterKey} | ${r.declared === null ? '—' : r.declared + '%'} | ${r.actualPct}% | ${r.delta === null ? '—' : r.delta} | ${r.verdict}`);
}
console.log(`[coverage-claims] 全课程：登记 ${registeredSteps} / 全部步骤 ${totalSteps} / 已形式化正式步骤 ${formalSteps}（阻塞 ${blockedSteps}，折叠子步 ${substepSteps}）`);
console.log(`[coverage-claims] 证据：${path.join(EVIDENCE_DIR, 'coverage-claims.json')}`);
A.finish();
