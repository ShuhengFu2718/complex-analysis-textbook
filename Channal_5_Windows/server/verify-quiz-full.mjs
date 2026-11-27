/* verify-quiz-full.mjs —— quiz-bank 全量批量自验（内容验证工具，不改服务行为）
 *
 * 读取 quiz-bank 全部 yaml（拿答案/候选/口径）+ proof-ir（拿全部步骤全集与章归属），
 * 对每条登记条目串行执行：
 *   正向：所有孔填参考答案（exact.answer / candidates[0]）→ ok=true 且 level.passed=true
 *   反向：目标孔填 NEG 中"可编译但不匹配"的用例（其余孔填对）
 *         → ok=true 且 level.passed=false、reason='mismatch'、failedHoles 定位该孔
 * 另做静态自检：章归属、stepId 唯一、占位符对齐、无 import/set_option/sorry、防泄露启发式。
 *
 * 用法：
 *   node verify-quiz-full.mjs            # 全量（含覆盖率报告；期望总步数取自 v15-registry.json）
 *   node verify-quiz-full.mjs ch01       # 仅跑某一章（分章验收门）
 *   EXHAUSTIVE_CANDIDATES=1 node verify-quiz-full.mjs   # 逐个候选都做正向编译（默认关，本地批处理已覆盖）
 *
 * 判卷单并发 1：本脚本严格串行；遇 429 / 网络错误退避重试。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/* 内容根：优先 C5_CONTENT_DIR，使泳道工位（server 副本位于 <lane>/server）也能定位共享内容根
   （QA-01-formal-011 同源问题）；登记表同理，允许从工位根读取。 */
const CONTENT_ROOT = process.env.C5_CONTENT_DIR
  ? path.resolve(process.env.C5_CONTENT_DIR)
  : path.resolve(__dirname, '../../Channal_3_Content');
const QUIZ_DIR = path.join(CONTENT_ROOT, '03_步骤元数据/quiz-bank');
const PIR_DIR = path.join(CONTENT_ROOT, '03_步骤元数据/proof-ir');
const BASE = process.env.C5_BASE_URL || process.env.BASE || 'http://localhost:5175';
const ONLY = (process.argv[2] || '').toLowerCase().replace(/^ch/, 'ch');
/* 候选逐个正向编译：**默认开启**（QA-02-formal-002）。
   旧实现默认关闭（需 EXHAUSTIVE_CANDIDATES=1）⇒ 必跑回归**从不覆盖**「题库列出的候选是否真的可编译」，
   于是 `ch03-ml-est-01` 孔 2 的候选 "simp"（编译报 `simp made no progress`）长期漏网。
   代价：多约 180 次编译（工作池下约 1–2 分钟）；收益：题库候选的可编译性成为硬门禁。
   ⚠ 开启后本脚本会因**内容层**的坏候选而报红（QA-01-formal-006 / U-002），这是真实信号，不予掩盖。 */
const EXHAUSTIVE = process.env.EXHAUSTIVE_CANDIDATES !== '0';

/* ── 反向用例表：stepId → { holeKey: 可编译但不匹配的填答 }（取材 proof-ir distractors / 大锤 / 包裹写法）── */
const NEG = {
  // Ch00（章级 L2 关闭，无 l2check）
  'ch00-add-comm-01': { '1': 'exact?' },
  'ch00-mul-distrib-01': { '1': 'exact?' },
  'ch00-mul-conj-01': { '1': 'exact?' },
  'ch00-mul-conj-02': { '1': 'simp [Complex.mul_re, Complex.star_def, Complex.conj_re, Complex.conj_im, Complex.normSq_apply, Complex.ofReal_re]' },
  'ch00-mul-conj-03': { '1': 'exact by simp only [Complex.mul_im, Complex.star_def, Complex.conj_re, Complex.conj_im, Complex.ofReal_im]; ring' },
  'ch00-ext-crit-01': { '1': 'exact?' },
  'ch00-normsq-add-01': { '1': 'exact by simp only [Complex.normSq_apply, Complex.add_re, Complex.add_im]; ring' },
  'ch00-norm-num-01': { '1': 'exact by norm_num [Complex.normSq_apply, Complex.add_re, Complex.add_im, Complex.mul_re, Complex.mul_im, Complex.ofReal_re, Complex.ofReal_im, Complex.I_re, Complex.I_im]' },
  'ch00-field-simp-01': { '1': 'have h := hz; field_simp [h]' },
  'ch00-linarith-01': { '1': 'nlinarith' },
  'ch00-conj-conj-01': { '1': 'exact?' },
  'ch00-normsq-nonneg-01': { '1': 'exact?' },
  'ch00-rw-01': { '1': 'simp' },
  'ch00-calc-01': { '1': 'exact?' },
  'ch00-exercise-mul-comm-01': { '1': 'exact?' },
  'ch00-exercise-frac-mul-01': { '1': 'have h := hz; field_simp [h, hw]' },
  // Ch01（L2 启用；符号/引理型孔用 exact?，coercion 代数恒等孔交 fallback）
  'ch01-normSq-mul-01': { '1': 'exact?' },
  'ch01-normSq-nonneg-01': { '1': 'exact?' },
  'ch01-star-add-01': { '1': 'exact?' },
  'ch01-star-star-01': { '1': 'exact?' },
  'ch01-triangle-ineq-01': { '1': 'exact?' },
  'ch01-reverse-triangle-ineq-01': { '1': 'exact?' },
  'ch01-compact-closed-01': { '1': 'exact?' },
  'ch01-euler-01': { '1': 'exact?' },
  // Ch02（term wrapper / 兄弟引理；无 by，; 落在外层）
  'ch02-holomorphic-ctd-01': { '1': 'have hc : ContinuousAt f z := h.continuousAt; exact hc' },
  'ch02-holomorphic-real-diff-01': { '1': 'exact DifferentiableAt.real_of_complex h' },
  'ch02-holomorphicOn-real-diffOn-01': { '1': 'exact DifferentiableOn.real_of_complex h' },
  'ch02-diff-of-real-cr-01': { '1': 'have hp : P := hiff.mpr ⟨hq, hr⟩; exact hp' },
  'ch02-diff-add-01': { '1': 'exact (DifferentiableAt.fun_add_iff_right hf).mpr hg' },
  'ch02-diff-mul-01': { '1': 'have hm : DifferentiableAt ℂ (fun w => f w * g w) z := hf.mul hg; exact hm' },
  'ch02-diff-comp-01': { '1': 'exact DifferentiableAt.fun_comp\' z hf hg' },
  'ch02-diff-div-01': { '1': 'have hd : DifferentiableAt ℂ (fun w => f w / g w) z := hf.div hg hz; exact hd' },
  'ch02-diff-sq-01': { '1': 'exact differentiable_pow 2' },
  'ch02-diff-exp-01': { '1': 'have he : Differentiable ℂ Complex.exp := Complex.differentiable_exp; exact he' },
  'ch02-diff-inv-01': { '1': 'have hi : DifferentiableAt ℂ (fun w => w⁻¹) z := differentiableAt_inv hz; exact hi' },
  // Ch03（既有 3 条示范：数值孔用 ring；新增 7 条 exact?/ring）
  'ch03-ml-est-01': { '1': 'ring', '2': 'ring' },
  'ch03-goursat-rect-04': { '1': 'exact id h' },
  'ch03-cauchy-rect-01': { '1': 'ring' },
  'ch03-primitive-02': { '1': 'exact?', '2': 'ring' },
  'ch03-path-independence-01': { '1': 'exact?' },
  'ch03-goursat-tri-03': { '1': 'exact?' },
  'ch03-disk-hasPrimitives-05': { '1': 'exact?' },
  'ch03-cauchy-disk-05': { '1': 'exact?' },
  'ch03-circle-inv-06': { '1': 'ring' },
  'ch03-log-branch-01': { '1': 'exact?' },
  // Ch04（5 登记；exact by 包裹 / rw+field_simp）
  'ch04-cauchy-formula-01': { '1': 'exact by exact Complex.circleIntegral_div_sub_of_differentiable_on_off_countable hs hz hc (fun x hx => hd x ⟨Metric.ball_subset_closedBall hx.1, hx.2⟩)' },
  'ch04-cauchy-formula-02': { '1': 'rw [h, smul_eq_mul]; field_simp' },
  'ch04-cauchy-estimate-07': { '1': 'exact by exact Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le n hR (hd.diffContOnCl_ball subset_rfl) hbound' },
  'ch04-liouville-04': { '1': 'exact by exact Differentiable.exists_const_forall_eq_of_bounded hf (isBounded_iff_forall_norm_le.2 ⟨M, Set.forall_mem_range.2 fun z => hM z⟩)' },
  'ch04-morera-09': { '1': 'exact by exact ComplexToolkit.morera_rectangle Ω hΩ f hcont hint' },
  // Ch05（9 登记；term wrapper / exact? / ring / simp）
  'ch05-power-series-analytic-01': { '1': 'have hc : { f : ℕ → ℂ // f = a } := ⟨a, rfl⟩; exact hc' },
  'ch05-power-series-analytic-02': { '1': 'exact?' },
  'ch05-power-series-analytic-03': { '1': 'exact?' },
  'ch05-analytic-iff-taylor-01': { '1': 'exact?' },
  'ch05-analytic-iff-taylor-02': { '1': 'ring' },
  'ch05-analytic-iff-taylor-03': { '1': 'exact?' },
  'ch05-isolated-zeros-01': { '1': 'exact?' },
  'ch05-isolated-zeros-02': { '1': 'simp' },
  'ch05-identity-thm-01': { '1': 'exact?' },
  // Ch06（3 登记；exact? / by exact / simpa）
  'ch06-residue-thm-01': { '1': 'exact?' },
  'ch06-residue-thm-01b': { '1': 'by exact inv_mul_cancel₀ h' },
  'ch06-pole-order-01': { '1': 'simpa' },
  // Ch10（引理型孔用 exact?；若未闭合/未达 mismatch 则由保底 exact by 兜底）
  'ch10-fourier-def-01': { '1': 'exact?' },
  'ch10-fourier-def-02': { '1': 'exact?' },
  'ch10-fourier-inversion-01': { '1': 'exact?' },
  'ch10-fourier-inversion-02': { '1': 'exact?' },
  'ch10-poisson-summation-01': { '1': 'exact?' },
  'ch10-poisson-summation-02': { '1': 'exact?' },
  'ch10-poisson-summation-03': { '1': 'exact?' },
  'ch10-zeta-funeq-01': { '1': 'exact?' },
  'ch10-heat-equation-01': { '1': 'exact?' },
  'ch10-heat-equation-02': { '1': 'exact?' },
  'ch10-heat-equation-03': { '1': 'exact?' }
};

/* ── 跳过清单（仅填最终确实不登记的步骤）：stepId → 原因分类 ──
 * 原因须具体（勿用笼统的"元数据不足"，否则闭合校验视为未知）：
 * statement-only / L3缓开 / 折叠子步 / L2章不启用 / 实测未过 */
const SKIPS = {
  'ch01-field-nonzero-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch01-inv-conj-01': '折叠子步（role: substep，并入 ch01-field-nonzero-01）',
  'ch01-triangle-ineq-02': '折叠子步（等号条件步未单独形式化，无独立 Lean）',
  'ch02-diff-iff-real-cr-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-fderiv-real-01': '折叠子步（并入 cr-coords，ContinuousLinearMap.comp_fderiv 本 pin 无）',
  'ch02-fderiv-imag-01': '折叠子步（虚部投影子步，证明体 sorry）',
  'ch02-cr-coords-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-not-diff-conj-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-not-diff-normSq-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-amplitwist-conformal-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-higher-deriv-03': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-fta-05': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-max-mod-06': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-max-mod-region-08': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-uniform-conv-10': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-parametric-int-11': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-schwarz-reflect-12': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-cauchy-hadamard-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-radius-ratio-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-taylor-coeff-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-identity-thm-seq-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-identity-thm-02': '折叠子步（role: substep，并入 identity-thm-01）',
  'ch05-order-zero-02': '折叠子步（role: substep，并入 isolated-zeros-02）',
  'ch05-removable-sing-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-order-mul-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-residue-def-01': 'L3缓开（定义步 rfl 已桥接，proof-ir 明示不设关卡）',
  'ch06-simple-pole-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-argument-principle-02': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-real-rational-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-trig-rational-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  // Ch08（阻塞条目：标准库无对应结论，只开放 L1–L2 纸笔层）
  'ch08-mobius-group-01': '阻塞条目（blocked_declaration_absent：Möbius 群结构与不动点分类无现成结论，只开放 L1–L2）',
  'ch08-mobius-group-02': '阻塞条目（blocked_declaration_absent：Möbius 群结构与不动点分类无现成结论，只开放 L1–L2）',
  'ch08-riemann-map-01': '阻塞条目（blocked_declaration_absent：Riemann 映射定理超出当前形式化能力，只开放 L1–L2）',
  'ch08-riemann-map-02': '阻塞条目（blocked_declaration_absent：Riemann 映射定理超出当前形式化能力，只开放 L1–L2）',
  'ch08-sc-formula-01': '阻塞条目（blocked_declaration_absent：Schwarz–Christoffel 公式无现成结论，只开放 L1–L2）',
  'ch08-sc-formula-02': '阻塞条目（blocked_declaration_absent：Schwarz–Christoffel 公式无现成结论，只开放 L1–L2）',
  // Ch09（阻塞条目：Jensen / Hadamard / Gamma 乘积形式）
  'ch09-jensen-01': '阻塞条目（blocked_declaration_absent：Jensen 公式需对数模平均值定理，只开放 L1–L2）',
  'ch09-jensen-02': '阻塞条目（blocked_declaration_absent：Jensen 公式需 Blaschke 因子极限论证，只开放 L1–L2）',
  'ch09-hadamard-01': '阻塞条目（blocked_declaration_absent：Hadamard 分解需阶估计，只开放 L1–L2）',
  'ch09-hadamard-02': '阻塞条目（blocked_declaration_absent：Hadamard 分解需阶估计，只开放 L1–L2）',
  'ch09-gamma-product-01': '阻塞条目（blocked_declaration_absent：Gamma 乘积形式需无穷乘积收敛论证，只开放 L1–L2）',
  'ch09-gamma-product-02': '阻塞条目（blocked_declaration_absent：Gamma 乘积形式需无穷乘积收敛论证，只开放 L1–L2）',
  // Ch10（阻塞条目：Paley–Wiener 与 Theta 模变换）
  'ch10-paley-wiener-01': '阻塞条目（blocked_declaration_absent：复频率解析延拓需 Morera 应用，只开放 L1–L2）',
  'ch10-paley-wiener-02': '阻塞条目（blocked_declaration_absent：逆向结论需指数型增长估计，只开放 L1–L2）',
  'ch10-theta-modular-01': '阻塞条目（blocked_declaration_absent：高斯函数自对偶性无现成结论，只开放 L1–L2）',
  'ch10-theta-modular-02': '阻塞条目（blocked_declaration_absent：Theta 模变换无现成结论，只开放 L1–L2）',

  // Ch11（阻塞条目：仅纸笔层）
  'ch11-asymptotic-01': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-asymptotic-02': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-laplace-01': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-laplace-02': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-bessel-01': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-bessel-02': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-airy-01': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-airy-02': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-partition-01': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  'ch11-partition-02': '阻塞条目（blocked_declaration_absent：渐近方法/Bessel/Airy/分拆渐近无现成结论，只开放 L1–L2）',
  // Ch12（阻塞条目：仅纸笔层）
  'ch12-elliptic-01': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-elliptic-02': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-liouville-01': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-liouville-02': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-addition-01': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-addition-02': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-eisenstein-01': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  'ch12-eisenstein-02': '阻塞条目（blocked_declaration_absent：椭圆函数定义/Liouville 版本/加法定理/Eisenstein 无现成结论，只开放 L1–L2）',
  // Ch13（阻塞条目：仅纸笔层）
  'ch13-product-01': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-product-02': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-generating-01': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-generating-02': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-four-squares-01': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-four-squares-02': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-physics-01': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  'ch13-physics-02': '阻塞条目（blocked_declaration_absent：乘积公式/表示数定理/物理应用无现成结论，只开放 L1–L2）',
  // appB（阻塞条目：仅纸笔层）
  'appb-simply-01': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-simply-02': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-winding-01': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-winding-02': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-jordan-01': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-jordan-02': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-cauchy-01': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-cauchy-02': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-residue-01': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
  'appb-residue-02': '阻塞条目（blocked_declaration_absent：阅读材料，标准库无对应声明，只开放 L1–L2）',
};

/* ── 加载 proof-ir：章 → 步骤全集 + 章级 L2 开关 ── */
function loadProofIR() {
  const chapters = new Map(); // key -> { key, l2enabled, steps:[{id,kind}] }
  for (const f of fs.readdirSync(PIR_DIR).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = yaml.load(fs.readFileSync(path.join(PIR_DIR, f), 'utf8'));
    // Ch01/Ch02 proof-ir 为旧 schema（无 chapter_key，用 chapter/namespace）；从 namespace/文件名派生，不改 proof-ir。
    const key = doc.chapter_key
      || (isStr(doc.namespace) ? String(doc.namespace).toLowerCase() : f.replace(/\.yaml$/, '').toLowerCase());
    const steps = [];
    for (const t of doc.theorems || [])
      for (const s of t.steps || []) steps.push({ id: s.id, kind: s.kind || null });
    chapters.set(key, { key, l2enabled: doc.layers?.L2?.enabled !== false, steps });
  }
  return chapters;
}

/* ── 加载 quiz-bank 原始 yaml：章 → 原始条目（含答案/口径），并做静态自检 ── */
const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const isStr = v => typeof v === 'string' && v.trim() !== '';
function loadQuizBank(staticIssues) {
  const byChapter = new Map(); // key -> [rawEntry]
  const seenId = new Map();    // stepId -> file
  for (const f of fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort()) {
    const file = f;
    let doc;
    try { doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8')); }
    catch (e) { staticIssues.push(`${f}: yaml 解析失败（整文件会被跳过）：${e.message}`); continue; }
    const ck = doc.chapter_key;
    if (!byChapter.has(ck)) byChapter.set(ck, []);
    for (const raw of doc.steps || []) {
      const sid = raw.stepId;
      /* 静态自检：与 quiz.js 校验口径对齐，提前暴露会被丢弃/回退的条目 */
      const err = m => staticIssues.push(`${file} / ${sid || '?'}: ${m}`);
      if (!isStr(sid)) { err('stepId 缺失'); continue; }
      if (seenId.has(sid)) err(`stepId 跨文件重复（另见 ${seenId.get(sid)}）`);
      seenId.set(sid, file);
      if (!isStr(raw.skeleton)) err('skeleton 缺失（整条会被丢弃）');
      const holes = Array.isArray(raw.holes) ? raw.holes : [];
      if (!holes.length) err('holes 缺失/为空（整条会被丢弃）');
      const hkeys = new Set();
      for (const h of holes) {
        if (!isStr(h.key)) { err('hole 缺 key'); continue; }
        if (hkeys.has(h.key)) err(`hole key 重复：${h.key}`);
        hkeys.add(h.key);
        if (h.match === 'candidates') {
          if (!Array.isArray(h.candidates) || !h.candidates.some(isStr)) err(`hole ${h.key} candidates 非法`);
        } else if (!isStr(h.answer)) err(`hole ${h.key} 缺 answer`);
        if (h.match && h.match !== 'exact' && h.match !== 'candidates') err(`hole ${h.key} match 越界：${h.match}`);
      }
      const inSkel = isStr(raw.skeleton) ? [...String(raw.skeleton).matchAll(HOLE_RE)].map(m => m[1]) : [];
      if (inSkel.length !== holes.length || inSkel.some(k => !hkeys.has(k)))
        err('骨架占位与 holes 声明不一致（整条会被丢弃）');
      for (const banned of ['sorry', 'admit', 'adaptive']) {
        if (isStr(raw.skeleton) && raw.skeleton.includes(banned)) err(`skeleton 含 ${banned}`);
        if (raw.reference?.code && String(raw.reference.code).includes(banned)) err(`reference.code 含 ${banned}`);
      }
      for (const banned of ['import ', 'set_option ']) {
        if (isStr(raw.skeleton) && raw.skeleton.includes(banned)) err(`skeleton 含 '${banned.trim()}'`);
        if (raw.reference?.code && String(raw.reference.code).includes(banned)) err(`reference.code 含 '${banned.trim()}'`);
      }
      /* 防泄露启发式：answer/candidates 字面不得出现在下发字段（title/skeleton 含注释/hole.prompt/blank.prompt）*/
      const leakFace = [raw.title, raw.skeleton, ...holes.map(h => h.prompt), ...(raw.blanks || []).map(b => b.prompt)]
        .filter(isStr).join('\n');
      for (const h of holes) {
        const answers = h.match === 'candidates' ? (h.candidates || []) : [h.answer];
        for (const a of answers.filter(isStr)) {
          const token = a.trim();
          // 仅对"足够具体、长度≥4"的答案做子串泄露检测，避免短 tactic 名误伤
          if (token.length >= 4 && leakFace.includes(token)) err(`下发字段疑似泄露答案：${token.slice(0, 24)}…`);
        }
      }
      byChapter.get(ck).push(raw);
    }
  }
  return byChapter;
}

/* ── 判卷会话：串行 + 429/网络错误退避重试 ── */
const me = await fetch(`${BASE}/api/me`).then(r => r.json()).catch(() => null);
if (!me) { console.error(`无法连接 ${BASE}/api/me，请先在 server/ 下 node index.js`); process.exit(2); }
const hdr = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };
async function judge(body) {
  for (let attempt = 0; ; attempt++) {
    let resp;
    try { resp = await fetch(`${BASE}/api/judge`, { method: 'POST', headers: hdr, body: JSON.stringify(body) }); }
    catch (e) { if (attempt >= 6) throw e; await sleep(4000); continue; }
    if (resp.status === 429) { await sleep(5000); continue; }
    return resp.json();
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ── 组装某条目"全对"fills ── */
function correctFills(entry) {
  const fills = {};
  for (const h of entry.holes)
    fills[h.key] = h.match === 'candidates' ? h.candidates.find(isStr) : h.answer;
  return fills;
}

/* ── 主流程 ── */
const pir = loadProofIR();
const staticIssues = [];
const bank = loadQuizBank(staticIssues);

let pass = 0, fail = 0;
const failures = [];
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; }
  else { fail++; failures.push(`${name} ${extra}`); console.log(`FAIL ${name} ${extra}`); }
};

const chapterKeys = [...pir.keys()].filter(k => !ONLY || k === ONLY);
const report = [];

for (const ck of chapterKeys) {
  const chap = pir.get(ck);
  const entries = (bank.get(ck) || []);
  const entryIds = new Set(entries.map(e => e.stepId));

  /* 章归属断言：本章每条 stepId 必须属于该章 proof-ir */
  const chapStepIds = new Set(chap.steps.map(s => s.id));
  for (const e of entries)
    ok(`[${ck}] 章归属 ${e.stepId}`, chapStepIds.has(e.stepId), '（stepId 不属于本章 proof-ir）');

  let nRef = 0, nL1 = 0, nL2 = 0; const l2types = new Set();
  for (const e of entries) {
    const sid = e.stepId;
    console.log(`· [${ck}] ${sid}（${e.holes.length} 孔）`);
    const base = correctFills(e);

    /* 正向：全对 → ok=true & passed */
    const jp = await judge({ stepId: sid, fills: { ...base } });
    ok(`[${sid}] 正向 ok+passed`, jp.ok === true && jp.level?.passed === true,
      `got ok=${jp.ok} passed=${jp.level?.passed} reason=${jp.level?.reason} ${(jp.output || '').slice(-160)}`);

    /* （可选）逐个候选正向 */
    if (EXHAUSTIVE) {
      for (const h of e.holes) {
        if (h.match !== 'candidates') continue;
        for (const c of h.candidates.filter(isStr)) {
          const f = { ...base, [h.key]: c };
          const jc = await judge({ stepId: sid, fills: f });
          ok(`[${sid}] 候选 ${h.key}=${c.slice(0, 16)}`, jc.ok === true && jc.level?.passed === true,
            `${(jc.output || '').slice(-120)}`);
        }
      }
    }

    /* 反向：逐孔填"可编译但不匹配"用例（其余对）→ ok=true & passed=false & mismatch & 定位该孔
     * 优先 NEG 表的教学性错误；若它未闭合/未达 mismatch，则用保底 `exact by <答案>`
     * （与答案字面不同、且只要正向能过它就必编译，保证反向断言不会误红）。*/
    for (const h of e.holes) {
      const preferred = NEG[sid]?.[h.key];
      const fallback = `exact by ${base[h.key]}`;
      const wrongs = [preferred, fallback].filter(isStr);
      let matched = null, last = null;
      for (const wrong of wrongs) {
        const jn = await judge({ stepId: sid, fills: { ...base, [h.key]: wrong } });
        last = jn;
        const located = jn.level?.failedHoles?.some(x => x.key === h.key);
        if (jn.ok === true && jn.level?.passed === false && jn.level?.reason === 'mismatch' && located) { matched = wrong; break; }
      }
      const tag = matched === fallback ? '（保底 exact by）' : '';
      ok(`[${sid}] 反向 mismatch 定位 hole ${h.key}${tag}`, matched !== null,
        `got ok=${last?.ok} reason=${last?.level?.reason} failed=${JSON.stringify(last?.level?.failedHoles)} ${(last?.output || '').slice(-120)}`);
    }

    if (e.reference?.code) nRef++;
    for (const b of e.blanks || []) { if (b.layer === 'L1') nL1++; if (b.layer === 'L2') nL2++; }
    if (e.l2check) l2types.add(e.l2check.type);
  }

  /* 跳过清单：proof-ir 有、题库无（或 SKIPS 显式声明）*/
  const skipped = [];
  for (const s of chap.steps) {
    if (entryIds.has(s.id)) continue;
    let reason = SKIPS[s.id];
    if (!reason) reason = s.kind === 'statement-only' ? 'statement-only' : (ONLY ? '未登记（本章进行中）' : '元数据不足');
    skipped.push({ id: s.id, reason });
  }

  report.push({ ck, total: chap.steps.length, registered: entries.length, nRef, nL1, nL2, l2types: [...l2types], skipped });
}

/* ── 覆盖率报告 ── */
console.log('\n================ 覆盖率报告 ================');
let gReg = 0, gSkip = 0, gTotal = 0;
for (const r of report) {
  gReg += r.registered; gSkip += r.skipped.length; gTotal += r.total;
  console.log(`\n[${r.ck}] 步骤 ${r.total}｜登记 ${r.registered}（reference ${r.nRef} / L1槽 ${r.nL1} / L2槽 ${r.nL2} / l2check {${r.l2types.join(',')}}）｜跳过 ${r.skipped.length}`);
  for (const s of r.skipped) console.log(`    - ${s.id}  （${s.reason}）`);
}
console.log('\n-------------------------------------------');
console.log(`合计：步骤 ${gTotal}｜登记 ${gReg}｜跳过 ${gSkip}｜登记+跳过=${gReg + gSkip}`);

console.log(`\n静态自检问题：${staticIssues.length}`);
staticIssues.forEach(x => console.log(`  ! ${x}`));

console.log(`\n${pass} passed, ${fail} failed`);

/* 全量模式下 DoD 闭合校验 */
if (!ONLY) {
  /* 期望总步数取自登记表（新增章节时随之更新，避免硬编码失效） */
  const REG = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../v15-registry.json'), 'utf8'));
  const EXPECTED = REG.quizBank?.expectedTotalSteps ?? gTotal;
  const closed = gReg + gSkip === gTotal && gTotal === EXPECTED;
  console.log(`闭合校验（登记+跳过=${EXPECTED}）：${closed ? 'PASS' : 'FAIL'}`);
  const allSkipReasonsKnown = report.every(r => r.skipped.every(s => s.reason !== '元数据不足' && !s.reason.includes('进行中')));
  process.exit(fail || staticIssues.length || !closed || !allSkipReasonsKnown ? 1 : 0);
} else {
  process.exit(fail || staticIssues.length ? 1 : 0);
}
