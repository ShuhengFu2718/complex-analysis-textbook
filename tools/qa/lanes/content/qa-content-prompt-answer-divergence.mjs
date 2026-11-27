/* qa-content-prompt-answer-divergence.mjs —— 内容层题面 ≠ 判卷答案（round-03 · N-25）
 *
 * 目标（round-02 e2e 泳道遗留项，round-03 派发）：
 *   `proof-ir.layers.L3` 题面与 `quiz-bank.holes[].answer` **本来就不同源**的题目
 *   （round-02 定位到 3 题：ch05-power-series-analytic-02/-03、ch05-isolated-zeros-02）
 *   —— **逐题列出**，并区分「题面该改」与「答案该改」。
 *
 * 「不同源」的可判定定义（本轮口径）：
 *   题面（proof-ir 该步骤所属定理的 layers.L3，服务端 index.js:288 取的就是它）
 *   给出了**一个具体的 Lean 声明**（反引号片段里的被调用常量，如
 *   `ComplexToolkit.power_series_on_smaller_ball` / `ch05TeachingIsolatedZeros`），
 *   而判卷答案调用的是**另一个声明** ⇒ 题面与答案来自两份不同的证明文本。
 *
 * 「题面该改」 vs 「答案该改」的裁定口径（本轮口径，**编译级裁决**）：
 *   把题面所 prescribe 的写法**逐字**填进该步骤的骨架，用 Lean 实编译：
 *     · 能闭合同一目标 ⇒ 题面所述写法本身可用且正确，判卷答案集与题面不一致
 *                          ⇒ **答案该改**（答案表漏收了题面所述的写法）；
 *     · 不能闭合（未知标识 / 类型不匹配 / 编译失败）⇒ 题面所述写法不可用
 *                          ⇒ **题面该改**。
 *   ⇒ 裁定不靠人工判读，附 Lean 诊断可复核。
 *
 * 只测不改：只读内容根 + 只读线上接口；不改任何内容文件。
 * 工具链：本机 Lean 4.34.1，LEAN_PATH 只读引用内容根已构建 olean（不开第二个 Lean 工作池）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { IR_DIR, QB_DIR, SERVER_DIR, listYaml, readYamlFile } from './qa-content-lib.mjs';
import { resolveLeanToolchain, compileBatch } from './qa-content-candidate-kit.mjs';

const A = makeAsserter();

/* ---------------- 1. 建索引 ---------------- */
const stepToTheorem = new Map();     /* stepId → { file, theoremId, L3 } */
for (const f of listYaml(IR_DIR)) {
  const y = readYamlFile(path.join(IR_DIR, f));
  for (const t of (y.theorems || [])) {
    for (const s of (t.steps || [])) {
      stepToTheorem.set(s.id, { file: f, theoremId: t.id, L3: t.layers?.L3 ?? null });
    }
  }
}
const quizSteps = new Map();
for (const f of listYaml(QB_DIR)) {
  const y = readYamlFile(path.join(QB_DIR, f));
  for (const s of (y.steps || [])) quizSteps.set(s.stepId, { file: f, entry: s });
}

/* ---------------- 2. 从一个 tactic 片段里抽取「被调用的声明」 ---------------- */
const TACTIC_HEAD = /^(exact|exact'|apply|simpa?|rw|simp|decide|norm_num|field_simp|linarith|nlinarith|constructor|rcases|rcases'|obtain|have|intro|rfl|calc|refine|by|show|fun)\b/;
/* 骨架里的局部绑定名（`(hz : z ≠ 0)` / `{f : ℂ → ℂ}`）—— 局部假设的投影（`h.continuousAt`）
   不是「被调用的声明」，须排除。 */
function localBinders(skeleton) {
  const names = new Set();
  const src = String(skeleton ?? '');
  for (const m of src.matchAll(/[({]([^(){}]*)[)}]/g)) {
    for (const part of m[1].split(/[,;]/)) {
      const nm = /^\s*\{?([A-Za-z_][A-Za-z0-9_']*)\s*(?::|∈|:=|:=)/.exec(part);
      if (nm) names.add(nm[1]);
    }
  }
  return names;
}
/* 已知 tactic 名（小写裸名）—— 它们是**方法名**而非「被调用的声明」，
   不参与「题面点名了哪个声明」的比对。 */
const KNOWN_TACTICS = new Set([
  'ring', 'ring_nf', 'simp', 'norm_num', 'decide', 'rfl', 'trivial', 'assumption', 'exact',
  'apply', 'rw', 'simp', 'simpa', 'field_simp', 'linarith', 'nlinarith', 'omega', 'positivity',
  'constructor', 'rcases', 'obtain', 'have', 'intro', 'intros', 'calc', 'refine', 'show', 'by',
  'fun', 'funext', 'ext', 'cases', 'induction', 'contradiction', 'aesop', 'tauto', 'dec_trivial',
  'norm_cast', 'push_cast', 'native_decide', 'exact_mod_cast', 'norm_num1', 'simp_all', 'grind',
  'apply_rules', 'peel', 'subst', 'clear', 'rename_i', 'generalize', 'specialize', 'suffices',
  'conv', 'conv_lhs', 'conv_rhs', 'change', 'show', 'unfold', 'delta', 'zeta', 'norm_fin'
]);
/* 是否是「声明引用」：首字母大写、或含点的限定名、或**不是局部绑定**的小写裸名
   （如 `ch05TeachingIsolatedZeros` —— 教学用定理名全小写开头，但不是局部假设，
     也不是 tactic 名）。 */
function isDeclLike(x, locals) {
  if (!x) return false;
  if (/\.(lean|yaml|md|mjs|ps1)$/i.test(x)) return false;   /* 文件路径 */
  if (KNOWN_TACTICS.has(x)) return false;                    /* tactic 名（方法名，非声明） */
  if (/^[A-Z]/.test(x)) return true;                        /* 首字母大写 ⇒ 定理/构造子 */
  if (x.includes('.')) return true;                          /* 限定名（Complex.ext） */
  return !locals.has(x);                                    /* 小写裸名：非局部绑定 ⇒ 声明 */
}
function appliedConstants(frag, locals) {
  const s = String(frag ?? '').trim();
  if (!s) return [];
  const m = TACTIC_HEAD.exec(s);
  let rest = m ? s.slice(m[0].length).trim() : s;
  /* `have h := EXPR` / `obtain ⟨x, y⟩ := EXPR` —— 被调用的是**右侧** */
  const asg = /^(?:⟨[^⟩]*⟩|[^:=]*?)\s*:=\s*(.+)$/.exec(rest);
  if (asg) rest = asg[1].trim();
  const br = /^(?:only\s*)?\[([^\]]*)\]/.exec(rest);
  if (br) {
    return br[1].split(',').map(x => x.trim().split(/\s+/)[0]).filter(x => isDeclLike(x, locals));
  }
  const tok = /^[A-Za-z_][A-Za-z0-9_']*(?:\.[A-Za-z_][A-Za-z0-9_']*)*/.exec(rest);
  return tok && isDeclLike(tok[0], locals) ? [tok[0]] : [];
}
/* 反引号片段 —— 但**语法记号**（`:= by` / `by` / `:=`）不是「填入的写法」，
   须排除（否则会被当成一种填法去编译，恒失败并污染裁定）。 */
const SYNTAX_MARKERS = new Set([':= by', 'by', ':=', 'then', 'else']);
const fragmentsOf = text => [...String(text ?? '').matchAll(/`([^`]+)`/g)]
  .map(m => m[1].trim())
  .filter(s => s && !SYNTAX_MARKERS.has(s));

/* 「写入形式」片段：题面里**要学习者照抄的写法**。
   题面的反引号片段有两类：
     ① 写入形式 —— 以 tactic 关键字开头（`exact …` / `rw […]` / `have h := …` …）；
     ② 说明性文字 —— 「已核验（静态）：`isCompact_closedBall`（`ProperSpace` 类字段…）」
        里的引理名/路径/签名，它们**不是**要填的写法。
   ⇒ 只把 ① 计入「题面点名了什么」。 */
const isWriteForm = frag => TACTIC_HEAD.test(String(frag ?? '').trim());
const writeFormsOf = text => fragmentsOf(text).filter(isWriteForm);
/* 两个声明名是否指同一个（`differentiable_exp` ≡ `Complex.differentiable_exp`） */
const sameDecl = (a, b) => a === b || a.endsWith('.' + b) || b.endsWith('.' + a);

/* ---------------- 3. 逐题比对 ---------------- */
const rows = [];
for (const [stepId, q] of quizSteps) {
  const th = stepToTheorem.get(stepId);
  const L3 = th ? th.L3 : null;
  const holes = (q.entry.holes || []);
  const answerTokens = holes.flatMap(h => h.match === 'candidates' ? (h.candidates || []) : [h.answer]).map(String);
  const frags = fragmentsOf(L3);
  const writeForms = writeFormsOf(L3);
  const locals = localBinders(q.entry.skeleton);
  const promptDecls = [...new Set(writeForms.flatMap(f => appliedConstants(f, locals)))];
  const answerDecls = [...new Set(answerTokens.flatMap(a => appliedConstants(a, locals)))];
  /* 不同源：题面点了某个声明，而判卷答案**一个都没点**它
     （`differentiable_exp` 与 `Complex.differentiable_exp` 视为同一个） */
  const unshared = promptDecls.filter(d => !answerDecls.some(a => sameDecl(a, d)));
  const differentSource = unshared.length > 0;
  rows.push({
    stepId, quizFile: q.file, irFile: th ? th.file : null, theoremId: th ? th.theoremId : null,
    promptL3: L3, promptFragments: frags, promptWriteForms: writeForms,
    promptDecls, answerDecls, unsharedDecls: unshared,
    answers: holes.map(h => ({
      key: h.key, match: h.match,
      answer: h.match === 'candidates' ? null : String(h.answer ?? ''),
      candidates: h.match === 'candidates' ? (h.candidates || []).map(String) : null
    })),
    answerTokens,
    skeleton: String(q.entry.skeleton || ''),
    /* 题面片段是否「可直接照抄」（单个片段、无省略号） */
    promptIsCopyable: frags.length === 1 && !/\.\.\.|…/.test(frags[0]),
    differentSource
  });
}
const divergent = rows.filter(r => r.differentSource);
const sameSource = rows.filter(r => !r.differentSource);

/* ---------------- 4. 编译级裁决：题面所述写法能否闭合目标 ---------------- */
/* 判据（学习者视角，最贴近真实后果）：
     把题面的**写入形式**逐字填进该步骤的骨架，用 Lean 实编译：
       · 能闭合同一目标，但**不在判卷接受集合**里 ⇒ 学习者照题面写会被判错
           ⇒ **答案该改**（判卷接受集合应接受题面所述写法）；
       · 不能闭合（未知标识 / 类型不匹配 / 编译失败）⇒ 题面所述写法不可用
           ⇒ **题面该改**。
   「不在判卷接受集合」用 checkFills 的**真实**判定口径核对（字面全等）。
   ⇒ 裁定不靠人工判读，附 Lean 诊断 + checkFills 结论可复核。 */
const toolchain = resolveLeanToolchain(CONTENT);
const { checkFills } = await import(new URL('file://' + path.join(SERVER_DIR, 'verify-engine.js').split(path.sep).join('/')).href);
const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
function renderWithFill(row, fill) {
  return row.skeleton.replace(HOLE_RE, (_m, k) => {
    if (k === '1') return fill;
    /* 其余洞用其首个答案/候选填满 */
    const hole = row.answers.find(a => a.key === k);
    if (!hole) return '';
    if (hole.match === 'candidates') return (hole.candidates || [])[0] || '';
    return String(hole.answer ?? '');
  });
}
/* 尝试的填法：只取**写入形式**的片段（说明性文字不是可照抄的写法） */
function fillVariants(row) {
  const wf = row.promptWriteForms;
  const out = [];
  for (const f of wf) out.push({ fill: f, form: '单个写入形式' });
  if (wf.length > 1) {
    out.push({ fill: wf.join(' <;> '), form: '多写入形式 <;> 组合' });
    out.push({ fill: wf.join('; '), form: '多写入形式 ; 组合' });
  }
  return out;
}
/* 判卷接受集合：判卷答案 + 候选（真实 checkFills 口径） */
function acceptedByGrading(row, fill) {
  const hole = row.answers.find(a => a.key === '1');
  if (!hole) return null;
  const quiz = hole.match === 'candidates'
    ? { holes: [{ key: '1', match: 'candidates', candidates: hole.candidates || [] }] }
    : { holes: [{ key: '1', match: 'exact', answer: String(hole.answer ?? '') }] };
  return checkFills(quiz, { 1: fill });
}
const probes = [];
for (const r of divergent) {
  for (const v of fillVariants(r)) {
    probes.push({
      id: `PROMPT|${r.stepId}|${v.form}`,
      row: r, form: v.form, fill: v.fill,
      source: renderWithFill(r, v.fill)
    });
  }
}
const tmpDir = path.join(LANE_ROOT, 'tmp-lean-prompt-answer');
const { compile, attempts, envBlocked } = compileBatch({
  leanExe: toolchain.leanExe, LEAN_PATH: toolchain.LEAN_PATH, tmpDir, probes
});
/* 每个不同源题目的裁定 */
const verdicts = [];
for (const r of divergent) {
  const ps = probes.filter(p => p.row === r);
  const closing = ps.filter(p => p.valid);
  /* 能闭合的写法里，哪些判卷不收 */
  const rejected = closing.filter(p => {
    const g = acceptedByGrading(r, p.fill);
    return g ? g.passed === false : false;
  });
  const best = closing[0] || ps[0];
  const verdict = rejected.length ? '答案该改' : '题面该改';
  verdicts.push({
    stepId: r.stepId,
    quizFile: r.quizFile, irFile: r.irFile, theoremId: r.theoremId,
    promptL3: r.promptL3,
    promptFragments: r.promptFragments,
    promptWriteForms: r.promptWriteForms,
    promptDecls: r.promptDecls,
    answerDecls: r.answerDecls,
    unsharedDecls: r.unsharedDecls,
    answerTokens: r.answerTokens,
    verdict,
    reason: rejected.length
      ? `题面所述写法「${rejected[0].fill}」可闭合同一目标（Lean 编译通过），`
        + `但判卷不接受（checkFills 字面全等判错）⇒ 学习者照题面写必被判错，该改答案`
      : `题面所述写法均不能闭合同一目标（${best ? best.errors.slice(0, 2).join('；') : '（无探针）'}）`
        + ` ⇒ 题面指向的写法不可用（题面点的是「${r.unsharedDecls.join('、')}」，判卷答案点的是「${r.answerDecls.join('、') || '（无声明）'}」），该改题面`,
    compileEvidence: ps.map(p => ({
      form: p.form, fill: p.fill, valid: p.valid, errors: p.errors,
      gradingAccepted: p.valid ? (acceptedByGrading(r, p.fill)?.passed ?? null) : null
    })),
    promptIsCopyable: r.promptIsCopyable
  });
}
try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }

/* ---------------- 5. 端到端复核：下发题面 == 内容题面经下发层净化后的形态 ---------------- */
/* 下发层对题面做 learnerProse 净化（去内部括注 / 中性化文件名）⇒ 学习者看到的是
   **净化后**的题面，与内容原文逐字不同属正常。复核口径：下发题面必须等于
   `learnerProse(内容题面)`（取泳道内实际运行的 view-projector.js），
   且**仍含被裁定的那个声明**（否则裁定对象在 learner 侧已消失，裁定无意义）。 */
const { learnerProse } = await import(new URL('file://' + path.join(SERVER_DIR, 'view-projector.js').split(path.sep).join('/')).href);
const delivered = [];
for (const v of verdicts) {
  let body = null, err = null;
  try { body = await (await fetch(`${BASE}/api/quiz/${v.stepId}`)).json(); } catch (e) { err = e.message; }
  const expected = learnerProse(v.promptL3);
  delivered.push({
    stepId: v.stepId,
    quizMode: body ? body.mode : null,
    error: err,
    deliveredTaskText: body ? (body.taskText ?? null) : null,
    expectedDelivered: expected,
    taskTextEqualsSanitizedPrompt: body ? (body.taskText === expected) : null,
    /* 裁定对象（题面点名的声明）在下发后是否仍可见 —— 可见才说明裁定落到了学习者侧 */
    declaredStillVisible: body ? v.unsharedDecls.some(d => String(body.taskText ?? '').includes(d)) : null
  });
}

/* ---------------- 6. 与 round-02 e2e 泳道定位的 3 题对拍 ----------------
   release_v161 预期翻转（C1-5 / ADJ-C1-07）：round-02 定位的 3 个「共享 layers 块下发 -01 答案」的题
   已由 Ch05.yaml 按 step 拆分补齐各自 L3 修复 ⇒ 修复后它们**不再**出现在不同源枚举中（found=false）。 */
const ROUND02_3 = ['ch05-power-series-analytic-02', 'ch05-power-series-analytic-03', 'ch05-isolated-zeros-02'];
const round02Cross = ROUND02_3.map(id => {
  const v = verdicts.find(x => x.stepId === id);
  return { stepId: id, found: !!v, verdict: v ? v.verdict : null };
});

dumpEvidence('prompt-answer-divergence.json', {
  totals: {
    quizSteps: rows.length,
    divergent: divergent.length,
    sameSource: sameSource.length,
    byVerdict: verdicts.reduce((m, v) => { m[v.verdict] = (m[v.verdict] || 0) + 1; return m; }, {}),
    byIrFile: divergent.reduce((m, v) => { m[v.irFile] = (m[v.irFile] || 0) + 1; return m; }, {}),
    promptCopyable: verdicts.filter(v => v.promptIsCopyable).length
  },
  toolchain: { lean: toolchain.leanExe, available: compile.available, exitCode: compile.exitCode, elapsedMs: compile.elapsedMs, attempts, envBlocked, probes: probes.length },
  verdicts, delivered, round02Cross,
  divergentDetail: divergent.map(r => ({
    stepId: r.stepId, quizFile: r.quizFile, irFile: r.irFile, theoremId: r.theoremId,
    promptL3: r.promptL3, promptDecls: r.promptDecls, answerDecls: r.answerDecls, unsharedDecls: r.unsharedDecls
  }))
});

/* ---------------- 7. 断言 ---------------- */
A.ok('题面来源可解析（每个有题库的步骤都能定位到其 proof-ir 题面 layers.L3）',
  rows.filter(r => r.promptL3 === null).length === 0,
  `无题面来源的步骤 ${rows.filter(r => r.promptL3 === null).length} 个（共 ${rows.length} 步）`);

A.ok('「不同源」判定可执行（题面点名的声明与判卷答案点名的声明逐条比对，非人工判读）',
  divergent.every(r => r.promptDecls.length > 0 && r.unsharedDecls.length > 0 && Array.isArray(r.answerDecls)),
  `不同源 ${divergent.length} 题；判据：题面反引号片段的被调用声明 ∉ 判卷答案的被调用声明`);

A.ok('不同源的题目逐题列出（文件 + 步骤 id + 题面原文 + 题面/答案声明对照）',
  verdicts.length === divergent.length &&
  verdicts.every(v => v.stepId && v.quizFile && v.irFile && v.promptL3 && v.promptDecls && v.answerDecls),
  `不同源 ${verdicts.length} 题：${verdicts.map(v => v.stepId).join('、')}`);

A.ok('每题都给出「题面该改」/「答案该改」的裁定，且依据为 Lean 编译级证据',
  verdicts.every(v => ['题面该改', '答案该改'].includes(v.verdict) && v.compileEvidence.length > 0 &&
    v.compileEvidence.every(c => typeof c.valid === 'boolean')),
  `裁定分布 ${JSON.stringify(verdicts.reduce((m, v) => { m[v.verdict] = (m[v.verdict] || 0) + 1; return m; }, {}))}`);

A.ok('裁定口径可复核：每题的裁定都能由「编译结论 + checkFills 结论」重算出来',
  verdicts.every(v => {
    const closing = v.compileEvidence.filter(c => c.valid);
    const rejected = closing.filter(c => c.gradingAccepted === false);
    const expected = rejected.length ? '答案该改' : '题面该改';
    return expected === v.verdict;
  }),
  `裁定分布 ${JSON.stringify(verdicts.reduce((m, v) => { m[v.verdict] = (m[v.verdict] || 0) + 1; return m; }, {}))}；`
  + `不可复核 ${verdicts.filter(v => {
      const closing = v.compileEvidence.filter(c => c.valid);
      const rejected = closing.filter(c => c.gradingAccepted === false);
      return (rejected.length ? '答案该改' : '题面该改') !== v.verdict;
    }).length} 题`);

A.ok('round-02 定位的 3 题在 ADJ-C1-07 修复后不再不同源（预期翻转：全部未命中）',
  round02Cross.every(c => !c.found),
  round02Cross.map(c => `${c.stepId}(${c.found ? '仍不同源:' + c.verdict : '已修复'})`).join('；'));

A.ok('端到端复核：下发题面 == 内容题面经下发层净化后的形态（学习者看到的就是被裁定的题面）',
  delivered.length === verdicts.length &&
  delivered.every(d => d.error === null && d.taskTextEqualsSanitizedPrompt === true),
  `复核 ${delivered.length} 题；一致 ${delivered.filter(d => d.taskTextEqualsSanitizedPrompt === true).length} 题`);

A.ok('端到端复核：被裁定的声明在下发题面中仍可见（裁定确实落在学习者侧）',
  delivered.every(d => d.declaredStillVisible === true),
  `仍可见 ${delivered.filter(d => d.declaredStillVisible === true).length}/${delivered.length} 题；`
  + `不可见：${delivered.filter(d => d.declaredStillVisible === false).map(d => d.stepId).join('、') || '（无）'}`);

A.ok('Lean 批次编译未因环境内存抖动而失败',
  envBlocked !== true && attempts.length > 0 && attempts[attempts.length - 1].mmapFailure !== true,
  `尝试 ${attempts.length} 次；探针 ${probes.length} 个；最后一次 mmap 失败=${attempts[attempts.length - 1]?.mmapFailure}`);

console.log(`[prompt-answer-divergence] 有题库的步骤 ${rows.length} 个；题面与判卷答案不同源 ${divergent.length} 题`);
console.log(`[prompt-answer-divergence] 裁定：题面该改 ${verdicts.filter(v => v.verdict === '题面该改').length} 题，答案该改 ${verdicts.filter(v => v.verdict === '答案该改').length} 题`);
console.log(`[prompt-answer-divergence] 逐题：${verdicts.map(v => `${v.stepId}(${v.verdict})`).join('；')}`);
console.log(`[prompt-answer-divergence] 证据：${path.join(EVIDENCE_DIR, 'prompt-answer-divergence.json')}`);
A.finish();
