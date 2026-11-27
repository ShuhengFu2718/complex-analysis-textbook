/* qa-content-registry-caliber.mjs —— 登记表口径的单一事实源（round-03 · C-02）
 *
 * 目标（ideas.md round-03 派发；round-02 的 C-02 在本轮补齐「可判定判据」）：
 *   「已形式化章均为 100%」、全局比率分母（233 vs 171）、appB 的 100%（分母为 0）
 *   三处口径问题**各自的可判定判据**；**登记表与门禁读同一口径**。
 *
 * 与 round-02 `qa-content-registry-ssot.mjs` 的差别（**关键**）：
 *   round-02 用**脚本自己复算**的覆盖率与登记表文本比对 —— 那是「第三个口径」，
 *   无法回答「登记表与门禁是否读同一口径」。
 *   本轮改为**直接跑真门禁** `tools/verify-content.mjs`，解析它**自己打印**的
 *   逐章覆盖率，再与登记表文本比对 ⇒ 判据落在「门禁实际输出的口径」上。
 *
 * 三处口径问题各自的可判定判据（本轮固化）：
 *   ① 「已形式化章均为 100%」：对每个**已形式化**章（blocked_declaration_absent = 0），
 *      门禁实际输出必须等于 100%；任一章 < 100% ⇒ 登记文字与事实不符。
 *   ② 全局比率分母：登记表自称的分母口径必须与它写出的比率**同源** ——
 *      若自称「该章已形式化的正式步骤」（171），则分子也必须落在同一总体（149），
 *      写成 151/233 即混用两个总体，两个数不可比。
 *   ③ appB 的 100%（分母为 0）：分母为 0 的章必须可区分于「真实 100%」——
 *      门禁输出该章时须带「不适用」标记，登记文字亦须标明。
 *
 * 附加：登记表的关键口径须为**机读字段**（脚本可直接比对），而非只存在于自由文本 `_note`。
 *
 * 只测不改：本脚本只读登记表与内容根；真门禁在**工位副本**上跑（读共享内容根，不写）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { REGISTRY, buildIndexes, coverageByChapter } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 1. 跑真门禁，解析它自己打印的逐章覆盖率 ---------------- */
const gateScript = path.join(LANE_ROOT, 'tools', 'verify-content.mjs');
const gate = spawnSync(process.execPath, [gateScript], {
  cwd: LANE_ROOT, env: { ...process.env, C5_CONTENT_DIR: CONTENT }, encoding: 'utf8'
});
const gateOut = String(gate.stdout || '') + String(gate.stderr || '');
/* 门禁输出行：`[content] 章节任务清单： appB(10任务 L5/L5/L0 题库100%) ch00(16任务 ... 题库100%) …` */
const planLine = gateOut.split(/\r?\n/).find(l => l.includes('章节任务清单')) || '';
const gateCoverage = [];
for (const m of planLine.matchAll(/([A-Za-z0-9]+)\((\d+)任务\s+L\d\/L\d\/L\d\s+题库(\d+)%\)/g)) {
  gateCoverage.push({ chapterKey: m[1], tasks: Number(m[2]), coverage: Number(m[3]) / 100 });
}

/* ---------------- 2. 独立复算（用于确认门禁口径与登记表口径的关系） ---------------- */
const idx = buildIndexes();
const cov = coverageByChapter(idx);
const byCh = new Map(cov.map(r => [r.chapterKey, r]));
const sum = (arr, k) => arr.reduce((n, r) => n + r[k], 0);
const totalSteps = sum(cov, 'total');
const formalSteps = sum(cov, 'formal');
const hitsAll = sum(cov, 'withQuiz');
const hitsInScope = sum(cov, 'hitInDenominator');

/* 已形式化章（blocked = 0）：登记文字声称它们「均为 100%」 */
const formalizedChapters = cov.filter(r => r.blocked === 0);
/* 分母为 0 的章（appB）：覆盖率按约定记 1，不代表任何覆盖证据 */
const vacuousChapters = cov.filter(r => r.formal === 0);

/* ---------------- 3. 登记表文本解析 ---------------- */
const note = String(REGISTRY.quizBank?._note || '');
/* 声明 1：「已形式化章均为 100%」 */
const claimAllFull = /已形式化章均为\s*100\s*%/.test(note);
/* 声明 2：全局比率（分子/分母） */
const ratioClaims = [...note.matchAll(/(\d+)\s*\/\s*(\d+)\s*=\s*(0?\.\d+|\d+\s*%)/g)].map(m => ({
  raw: m[0], numerator: Number(m[1]), denominator: Number(m[2]), value: m[3]
}));
/* 声明 2 的口径来源：note 自称的分母口径 */
const declaresFormalDenominator = /分母口径为[^。]*已形式化的正式步骤/.test(note);
/* 声明 3：分母为 0 的章 */
const declaresVacuous = /N\/A|不适用|分母\s*0|无形式化/.test(note);

/* ---------------- 4. 三处口径问题各自的可判定判据 ---------------- */

/* ① 「已形式化章均为 100%」 —— 用**门禁实际输出**逐章核对 */
const formalizedRows = formalizedChapters.map(r => {
  const g = gateCoverage.find(x => x.chapterKey === r.chapterKey) || null;
  return {
    chapterKey: r.chapterKey,
    formalSteps: r.formal,
    gateCoverage: g ? g.coverage : null,
    recomputedCoverage: r.formal ? r.hitInDenominator / r.formal : null,
    isHundred: g ? Math.abs(g.coverage - 1) < 1e-9 : null
  };
});
const notFull = formalizedRows.filter(r => r.gateCoverage !== null && r.isHundred === false);
/* 门禁输出与独立复算必须一致（证明两者读同一口径；否则下面的比对没有意义）
   ⚠ 门禁打印的是**整数百分比**（`(cov * 100).toFixed(0)`），复算是精确分数 ——
     比对必须复刻门禁的**同一个格式化口径**，否则 14/15=93.33% 会被误判成
     「口径不一致」（round-02 的 93% 正是这么来的）。 */
const gateVsRecompute = formalizedRows
  .filter(r => r.gateCoverage !== null && r.recomputedCoverage !== null)
  .map(r => {
    /* 与 tools/verify-content.mjs 完全相同的格式化：`(cov * 100).toFixed(0)` */
    const recomputedPrinted = (r.recomputedCoverage * 100).toFixed(0) + '%';
    const gatePrinted = (r.gateCoverage * 100).toFixed(0) + '%';
    return {
      chapterKey: r.chapterKey,
      gatePrinted, recomputedPrinted,
      recomputedExact: +(r.recomputedCoverage * 100).toFixed(4),
      same: recomputedPrinted === gatePrinted
    };
  });

/* ② 全局比率分母 —— 登记表自称口径 vs 实际写出的比率 */
const ratioSameCaliber = ratioClaims.map(c => {
  const declared = declaresFormalDenominator;
  const expectedNumerator = declared ? hitsInScope : hitsAll;
  const expectedDenominator = declared ? formalSteps : totalSteps;
  return {
    ...c,
    declaredDenominatorCaliber: declared ? '该章已形式化的正式步骤' : '（未声明）',
    expected: { numerator: expectedNumerator, denominator: expectedDenominator },
    sameCaliber: c.numerator === expectedNumerator && c.denominator === expectedDenominator,
    /* 写成的那对数在另一个总体下也成立吗？——成立即混用了两个口径 */
    matchesOtherCaliber: (c.numerator === hitsAll && c.denominator === totalSteps) ||
                         (c.numerator === hitsInScope && c.denominator === formalSteps)
  };
});

/* ③ 分母为 0 的章 —— 必须可区分于「真实 100%」 */
const vacuousRows = vacuousChapters.map(r => {
  const g = gateCoverage.find(x => x.chapterKey === r.chapterKey) || null;
  const line = planLine;
  /* 门禁输出该章时是否带「不适用」标记 */
  const seg = (line.match(new RegExp(`${r.chapterKey}\\([^)]*\\)`)) || [])[0] || '';
  return {
    chapterKey: r.chapterKey,
    formalSteps: r.formal,
    blockedSteps: r.blocked,
    gateCoverage: g ? g.coverage : null,
    gateSegment: seg,
    gateMarksNotApplicable: /N\/A|不适用|分母\s*0/.test(seg),
    registryMarksNotApplicable: declaresVacuous
  };
});

/* ④ 机读字段：关键口径必须是结构化字段，脚本可直接比对 */
const structured = {
  perChapterCoverage: !!REGISTRY.quizBank?.perChapterCoverage,
  measuredGlobalRatio: !!REGISTRY.quizBank?.measuredGlobalRatio,
  coverageDenominator: !!REGISTRY.quizBank?.coverageDenominator,
  vacuousCoverageMarker: !!REGISTRY.quizBank?.vacuousCoverageMarker
};
const machineReadable = Object.values(structured).every(Boolean);

/* ⑤ 登记表声明的其余数值口径与实测一致 */
const expectedTotalSteps = REGISTRY.quizBank?.expectedTotalSteps;
const stepsRegistryOk = expectedTotalSteps === undefined || expectedTotalSteps === totalSteps;
const minCov = REGISTRY.quizBank?.minQuizCoverageOfSteps ?? 0;
const belowFloor = cov.filter(r => r.formal > 0 && (r.hitInDenominator / r.formal) < minCov - 1e-9)
  .map(r => `${r.chapterKey}:${((r.hitInDenominator / r.formal) * 100).toFixed(0)}%`);

dumpEvidence('registry-caliber.json', {
  gate: { exitCode: gate.status, script: 'tools/verify-content.mjs', planLine: planLine.trim() },
  gateCoverage,
  totals: { totalSteps, formalSteps, hitsAll, hitsInScope,
    auditRatio: hitsAll / totalSteps, verifyRatio: hitsInScope / formalSteps },
  note,
  claimAllFull, ratioClaims, declaresFormalDenominator, declaresVacuous,
  formalizedRows, notFull, gateVsRecompute,
  ratioSameCaliber, vacuousRows,
  structured, machineReadable,
  stepsRegistryOk, expectedTotalSteps, minCov, belowFloor
});

/* ---------------- 5. 断言 ---------------- */
A.ok('真门禁可运行且退出码为 0（内容核验通过）',
  gate.status === 0, `门禁退出码 ${gate.status}`);

A.ok('真门禁的逐章覆盖率可解析（判据落在门禁自己的输出口径上）',
  gateCoverage.length === cov.length && gateCoverage.length > 0,
  `解析到 ${gateCoverage.length} 章 / 内容根 ${cov.length} 章`);

A.ok('门禁输出与独立复算逐章一致（两者读同一口径，比对才有意义）',
  gateVsRecompute.every(r => r.same),
  `不一致 ${gateVsRecompute.filter(r => !r.same).length} 章：${gateVsRecompute.filter(r => !r.same).map(r => r.chapterKey).join('、')}`);

A.ok('口径①「已形式化章均为 100%」与门禁实际输出逐章一致',
  !claimAllFull || notFull.length === 0,
  claimAllFull
    ? `声明命中；门禁实测未达 100% 的已形式化章：${notFull.map(r => `${r.chapterKey}=${(r.gateCoverage * 100).toFixed(0)}%`).join('、')}`
    : '登记表未作此声明（不适用）');

A.ok('口径② 全局比率与其自称的分母口径同源（分子分母出自同一总体）',
  ratioSameCaliber.length > 0 && ratioSameCaliber.every(r => r.sameCaliber),
  `登记比率 ${JSON.stringify(ratioClaims.map(c => c.raw))}；自称口径「${declaresFormalDenominator ? '已形式化的正式步骤' : '未声明'}」；`
  + `同总体应为 ${hitsInScope}/${formalSteps}（核验口径）或 ${hitsAll}/${totalSteps}（审计口径）；`
  + `写成的那对数在另一口径下成立=${ratioSameCaliber.some(r => r.matchesOtherCaliber) ? '是（混用两个总体）' : '否'}`);

A.ok('口径③ 分母为 0 的章（appB）在门禁输出与登记文字中均可区分于「真实 100%」',
  vacuousRows.length === 0 || (vacuousRows.every(v => v.gateMarksNotApplicable) && vacuousRows.every(v => v.registryMarksNotApplicable)),
  vacuousRows.length
    ? `分母为 0 的章：${vacuousRows.map(v => `${v.chapterKey}(门禁段「${v.gateSegment}」标不适用=${v.gateMarksNotApplicable}，登记标不适用=${v.registryMarksNotApplicable})`).join('；')}`
    : '无分母为 0 的章');

A.ok('登记表把覆盖率关键口径登记为机读字段（脚本可直接比对，而非自由文本）',
  machineReadable,
  `缺失字段：${Object.entries(structured).filter(([, v]) => !v).map(([k]) => k).join('、')}`);

A.ok('登记表的 expectedTotalSteps 与实测步骤总数一致',
  stepsRegistryOk, `登记 ${expectedTotalSteps} / 实测 ${totalSteps}`);

A.ok('各章题库覆盖率均不低于登记下限 minQuizCoverageOfSteps',
  belowFloor.length === 0, `低于下限：${belowFloor.join('、')}`);

console.log(`[registry-caliber] 门禁逐章覆盖率 ${gateCoverage.length} 章；已形式化章 ${formalizedChapters.length} 个，未达 100% 的 ${notFull.length} 个：${notFull.map(r => `${r.chapterKey}=${(r.gateCoverage * 100).toFixed(0)}%`).join('、') || '无'}`);
console.log(`[registry-caliber] 登记比率 ${JSON.stringify(ratioClaims.map(c => c.raw))}；核验口径 ${hitsInScope}/${formalSteps}；审计口径 ${hitsAll}/${totalSteps}`);
console.log(`[registry-caliber] 分母为 0 的章：${vacuousRows.map(v => `${v.chapterKey}(门禁标不适用=${v.gateMarksNotApplicable})`).join('、') || '无'}`);
console.log(`[registry-caliber] 证据：${path.join(EVIDENCE_DIR, 'registry-caliber.json')}`);
A.finish();
