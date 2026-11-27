/* qa-content-candidate-variant-scan.mjs —— 题库候选的语义等价性自动扫描（round-03 · C-05 / C-06）
 *
 * 目标（ideas.md round-03 候选 ★ N-25 / ○ C-05）：
 *   · 自动生成参数变体，**编译通过且不在候选表**者逐条登记（带可定位提示）；
 *   · 候选两两语义等价（同一目标下每个候选都能闭合）。
 *
 * 与 round-02 的 `qa-content-candidate-equivalence.mjs` 的差别（**关键**）：
 *   round-02 的「等价但不在候选表」是**从 walkthrough/prompt 文本里抽取** tactic 片段
 *   （16 个探针，命中 1 个 `field_simp`）。本轮改为**机械生成参数变体**：
 *   对每个候选 `tactic [a, b, …]`，若括号内每一项都是骨架里的假设名，则生成
 *   ① 全排列 ② 去掉任意一项 ③ 去掉整个括号（裸 tactic）。
 *   ⇒ 变体空间与人工枚举无关，覆盖面由内容本身决定。
 *
 * 判定口径（与 round-02 §7.3 一致，此处复述以便复核）：
 *   · 语义有效性：把写法填进该洞的骨架（其余洞用其首个答案/候选填满），
 *     用 Lean 4.34.1 实编译 ⇒ 能闭合同一目标即为「对该目标等价的答案」；
 *   · 两两等价：同洞全部候选都能闭合 ⇒ 两两等价；任一候选不能闭合 ⇒ 存在不等价对；
 *   · 等价但漏写：自动变体中能闭合、而候选表里没有的写法 ⇒ 学习者写了它会被判错。
 *
 * 自检（防止检查器恒真）：
 *   · `__control__bad`（写不闭合目标的写法）必须判为无效；
 *   · `__control__sorry`（含 sorry 的写法）必须判为无效。
 *
 * 工具链：本机 Lean 4.34.1；LEAN_PATH 只读引用内容根 `02_形式化实现/.lake` 的已构建 olean
 *   （不写内容根、不开第二个 Lean 工作池；探针 .lean 写在泳道工位临时目录，结束即删）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { QB_DIR, SERVER_DIR } from './qa-content-lib.mjs';
import {
  collectCandidateHoles, variantsForHole, renderSkeleton,
  resolveLeanToolchain, compileBatch
} from './qa-content-candidate-kit.mjs';

const A = makeAsserter();

/* ---------------- 0. 工具链 ---------------- */
const toolchain = resolveLeanToolchain(CONTENT);

/* ---------------- 1. 收集挖空位 + 生成变体 ---------------- */
const holes = collectCandidateHoles(QB_DIR);
const variantPlan = holes.map(h => ({ hole: h, variants: variantsForHole(h) }));

/* ---------------- 2. 构造探针 ---------------- */
const probes = [];
for (const { hole, variants } of variantPlan) {
  /* 2.1 候选表内的每个候选（语义有效性） */
  hole.candidates.forEach((cand, idx) => {
    probes.push({
      id: `CAND|${hole.stepId}|${hole.key}|${idx}`,
      kind: 'candidate', hole, code: cand,
      source: renderSkeleton(hole, cand)
    });
  });
  /* 2.2 自动生成的参数变体 */
  for (const v of variants) {
    probes.push({
      id: `VAR|${hole.stepId}|${hole.key}|${v.variant}`,
      kind: 'variant', hole, code: v.variant, generatedFrom: v.generatedFrom,
      source: renderSkeleton(hole, v.variant)
    });
  }
}
/* 2.3 对照组（自检：检查器不得恒真） */
probes.push({
  id: '__control__bad', kind: 'control', hole: null, code: 'exact z',
  source: 'example (z : ℂ) : z = 0 := by\n  exact z\n'
});
probes.push({
  id: '__control__sorry', kind: 'control', hole: null, code: 'sorry',
  source: 'example (z : ℂ) : z = z := by\n  sorry\n'
});

/* ---------------- 3. 一次编译 ---------------- */
const tmpDir = path.join(LANE_ROOT, 'tmp-lean-variant-scan');
const { compile, diags, batchSource, attempts, envBlocked } = compileBatch({
  leanExe: toolchain.leanExe, LEAN_PATH: toolchain.LEAN_PATH, tmpDir, probes
});

/* ---------------- 4. 判定 ---------------- */
const candidateResults = [];
for (const { hole, variants } of variantPlan) {
  const cands = probes.filter(p => p.kind === 'candidate' && p.hole === hole);
  const vars = probes.filter(p => p.kind === 'variant' && p.hole === hole);
  const invalidCandidates = cands.filter(p => !p.valid);
  const newValidVariants = vars.filter(p => p.valid);
  candidateResults.push({
    file: hole.file, stepId: hole.stepId, key: hole.key, title: hole.title,
    prompt: hole.prompt,
    candidates: hole.candidates,
    candidateResults: cands.map(p => ({ code: p.code, valid: p.valid, errors: p.errors })),
    invalidCandidates: invalidCandidates.map(p => ({ code: p.code, errors: p.errors })),
    pairwiseEquivalent: invalidCandidates.length === 0,
    generatedVariants: variants.map(v => ({ variant: v.variant, generatedFrom: v.generatedFrom })),
    missingEquivalents: newValidVariants.map(p => ({
      file: hole.file, stepId: hole.stepId, holeKey: hole.key,
      variant: p.code, generatedFrom: p.generatedFrom,
      candidateTable: hole.candidates,
      hint: `${hole.file} → ${hole.stepId} → 挖空位 ${hole.key}：写法「${p.code}」可闭合同一目标但不在候选表 ${JSON.stringify(hole.candidates)} 中（学习者照写会被判错）`
    }))
  });
}
const notEquivalent = candidateResults.filter(r => !r.pairwiseEquivalent);
const missingEquivalents = candidateResults.flatMap(r => r.missingEquivalents);

/* 4.1 判卷口径对照：等价但不在候选表的写法，真实 checkFills 是否判对 */
const { checkFills } = await import(new URL('file://' + path.join(SERVER_DIR, 'verify-engine.js').split(path.sep).join('/')).href);
const gradingProbes = [];
for (const m of missingEquivalents) {
  const hole = holes.find(h => h.stepId === m.stepId && h.key === m.holeKey);
  if (!hole) continue;
  const quiz = { holes: [{ key: hole.key, match: 'candidates', candidates: hole.candidates }] };
  const listed = hole.candidates[0];
  const rListed = checkFills(quiz, { [hole.key]: listed });
  const rAlt = checkFills(quiz, { [hole.key]: m.variant });
  gradingProbes.push({
    stepId: hole.stepId, holeKey: hole.key,
    listed, alternative: m.variant,
    listedPassed: rListed.passed, alternativePassed: rAlt.passed
  });
}

/* 4.2 判卷接受集合：候选表里未被接受但能闭合的写法 = 缺口 */
const acceptedGap = gradingProbes.filter(g => g.listedPassed === true && g.alternativePassed === false);

/* 4.3 内容声明「等效写法皆可」的位置（与候选表完备性相互印证） */
const equivalencePromises = [];
for (const hole of holes) {
  const all = [hole.prompt, ...hole.walkthrough].join(' ');
  if (/等效.{0,6}皆可|等价写法皆可|等效候选皆可|写法皆可/.test(all)) {
    equivalencePromises.push({ file: hole.file, stepId: hole.stepId, key: hole.key, prompt: hole.prompt });
  }
}

/* ---------------- 5. 落证据 ---------------- */
dumpEvidence('candidate-variant-scan.json', {
  toolchain: {
    lean: toolchain.leanExe, leanPathDirs: toolchain.leanPathDirs,
    available: compile.available, exitCode: compile.exitCode,
    elapsedMs: compile.elapsedMs, diagnostics: diags.length,
    probeCount: probes.length, attempts, envBlocked
  },
  totals: {
    holes: holes.length,
    candidatesProbed: probes.filter(p => p.kind === 'candidate').length,
    variantsGenerated: probes.filter(p => p.kind === 'variant').length,
    invalidCandidates: notEquivalent.length,
    missingEquivalents: missingEquivalents.length,
    equivalencePromises: equivalencePromises.length,
    acceptedGap: acceptedGap.length
  },
  candidateResults, notEquivalent, missingEquivalents, gradingProbes, acceptedGap,
  equivalencePromises,
  controls: probes.filter(p => p.kind === 'control').map(p => ({ id: p.id, valid: p.valid, errors: p.errors })),
  rawDiagnostics: diags.slice(0, 200),
  batchSource
});

try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }

/* ---------------- 6. 断言 ---------------- */
A.ok('Lean 工具链可用且变体批次编译完成（只读使用内容根的已构建产物）',
  compile.available && compile.exitCode !== null,
  `lean=${toolchain.leanExe || '未找到'}，探针 ${probes.length} 个，退出码 ${compile.exitCode}，耗时 ${compile.elapsedMs}ms`);

A.ok('等价性检查器自检有效（对照组：写不闭合目标的写法必须判为无效）',
  probes.find(p => p.id === '__control__bad')?.valid === false,
  `对照组 valid=${probes.find(p => p.id === '__control__bad')?.valid}`);

A.ok('等价性检查器自检有效（对照组：含 sorry 的写法不算有效证明）',
  probes.find(p => p.id === '__control__sorry')?.valid === false,
  `对照组 valid=${probes.find(p => p.id === '__control__sorry')?.valid}`);

A.ok('每个 candidates 挖空位的候选都能闭合同一目标（候选两两语义等价）',
  notEquivalent.length === 0,
  `不等价挖空位 ${notEquivalent.length} 个：${notEquivalent.map(r => `${r.stepId}#${r.key}(${r.invalidCandidates.map(i => i.code).join('|')})`).join('；')}`);

A.ok('自动生成的参数变体全部经过编译裁决（无未裁决变体）',
  probes.filter(p => p.kind === 'variant').every(p => typeof p.valid === 'boolean'),
  `变体 ${probes.filter(p => p.kind === 'variant').length} 个`);

A.ok('「等价但不在候选表」的写法逐条登记且带可定位提示（文件 + 步骤 + 挖空位 + 写法）',
  missingEquivalents.every(m =>
    m.file && m.stepId && m.holeKey && m.variant && m.hint && m.hint.includes(m.stepId) && m.hint.includes(m.variant)),
  `登记 ${missingEquivalents.length} 条；缺定位信息 ${missingEquivalents.filter(m => !(m.file && m.stepId && m.holeKey && m.variant)).length} 条`);

A.ok('「等价但不在候选表」的判定口径与判卷一致（checkFills 字面全等 ⇒ 等价写法被判错）',
  acceptedGap.length === missingEquivalents.length && missingEquivalents.length > 0,
  `缺口 ${missingEquivalents.length} 条，其中 checkFills 判错 ${acceptedGap.length} 条`);

A.ok('内容声明「等效写法皆可」的挖空位全部经过变体扫描（承诺点无遗漏扫描）',
  equivalencePromises.length > 0 &&
  equivalencePromises.every(p => candidateResults.some(r => r.stepId === p.stepId && r.key === p.key)),
  `声明 ${equivalencePromises.length} 处；已扫描 ${equivalencePromises.filter(p => candidateResults.some(r => r.stepId === p.stepId && r.key === p.key)).length} 处`);

A.ok('Lean 批次编译未因环境内存抖动而失败（重试后成功读入全部 olean）',
  envBlocked !== true && attempts.length > 0 && attempts[attempts.length - 1].mmapFailure !== true,
  `尝试 ${attempts.length} 次；最后一次 mmap 失败=${attempts[attempts.length - 1]?.mmapFailure}`);

console.log(`[candidate-variant-scan] candidates 挖空位 ${holes.length} 个；候选 ${probes.filter(p => p.kind === 'candidate').length} 条；自动变体 ${probes.filter(p => p.kind === 'variant').length} 条`);
console.log(`[candidate-variant-scan] 语义不等价的挖空位 ${notEquivalent.length} 个：${notEquivalent.map(r => `${r.stepId}#${r.key}`).join('、') || '无'}`);
console.log(`[candidate-variant-scan] 等价但不在候选表的写法 ${missingEquivalents.length} 条：${missingEquivalents.map(m => `${m.stepId}#${m.holeKey}:${m.variant}`).join('；') || '无'}`);
console.log(`[candidate-variant-scan] 证据：${path.join(EVIDENCE_DIR, 'candidate-variant-scan.json')}`);
A.finish();
