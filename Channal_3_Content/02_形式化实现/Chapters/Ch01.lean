/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit

/-!
# Chapters · 第 1 章　复数与复平面（S2 · 规范证明）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

open Complex
open Filter
open scoped Topology

namespace Ch01

/-! ## 一、模与模平方 -/

-- @step:ch01-normSq-mul-01 直接引用 Mathlib 的模平方乘法性
/-- 模平方的乘法性：`|zw|² = |z|²|w|²`。 -/
theorem normSq_mul (z w : ℂ) : Complex.normSq (z * w) = Complex.normSq z * Complex.normSq w :=
  Complex.normSq_mul z w

-- @step:ch01-normSq-nonneg-01 模平方是非负实数
/-- 模平方非负。 -/
theorem normSq_nonneg (z : ℂ) : 0 ≤ Complex.normSq z :=
  Complex.normSq_nonneg z

/-- 模平方为零当且仅当复数为零。 -/
theorem normSq_eq_zero (z : ℂ) : Complex.normSq z = 0 ↔ z = 0 := by
  -- @step:ch01-field-nonzero-01 把逆元存在性归约为模平方非零，再由域公理排除零因子。（锚位待回填后核对）
  exact Complex.normSq_eq_zero

-- @step:ch01-normSq-star-01 展开定义后比较
/-- 模平方对共轭不变：`|z̄|² = |z|²`。 -/
theorem normSq_conj (z : ℂ) : Complex.normSq (star z) = Complex.normSq z := by
  exact Complex.normSq_conj z

-- @step:ch01-mul-conj-01 拆实虚部，实部得 x²+y²、虚部得 0
/-- 模平方分解：`z z̄ = |z|²`。 -/
theorem mul_conj (z : ℂ) : z * star z = (↑(Complex.normSq z) : ℂ) := by
  apply Complex.ext <;>
    simp [Complex.conj_re, Complex.conj_im, Complex.mul_re, Complex.mul_im,
      Complex.normSq_apply] <;>
    ring

/-- 模的乘法性：`|zw| = |z||w|`（一般引理）。 -/
theorem norm_mul (z w : ℂ) : ‖z * w‖ = ‖z‖ * ‖w‖ := _root_.norm_mul z w

/-! ## 二、共轭性质 -/

-- @step:ch01-star-add-01 拆实虚部
/-- 共轭对加法分配。 -/
theorem conj_add (z w : ℂ) : star (z + w) = star z + star w := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im]

-- @step:ch01-conj-mul-01 拆实虚部（实部）
-- @step:ch01-conj-mul-02 拆实虚部（虚部）
/-- 共轭对乘法分配。 -/
theorem conj_mul (z w : ℂ) : star (z * w) = star z * star w := by
  apply Complex.ext <;>
    simp [Complex.conj_re, Complex.conj_im, Complex.mul_re, Complex.mul_im] <;>
    ring

-- @step:ch01-star-star-01 共轭两次还原
/-- 共轭是对合的。 -/
theorem conj_conj (z : ℂ) : star (star z) = z := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im]

-- @step:ch01-add-conj-01 实部翻倍、虚部抵消
/-- 共轭和提取实部：`z + z̄ = 2 Re z`。 -/
theorem add_conj (z : ℂ) : z + star z = (↑(2 * z.re) : ℂ) := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im] <;> ring

-- @step:ch01-sub-conj-01 实部抵消、虚部翻倍×i
/-- 共轭差提取虚部：`z - z̄ = 2i Im z`。 -/
theorem sub_conj (z : ℂ) : z - star z = (↑(2 * z.im) : ℂ) * Complex.I := by
  apply Complex.ext <;>
    simp [Complex.conj_re, Complex.conj_im, Complex.mul_re, Complex.mul_im,
      Complex.I_re, Complex.I_im] <;>
    ring

/-! ## 三、三角不等式与实虚部估计 -/

-- @step:ch01-triangle-ineq-01 调用 Mathlib 一般三角不等式
/-- 三角不等式。 -/
theorem triangle_ineq (z w : ℂ) : ‖z + w‖ ≤ ‖z‖ + ‖w‖ := norm_add_le z w

-- @step:ch01-reverse-triangle-ineq-01 调用 Mathlib 一般逆三角不等式
/-- 逆三角不等式。 -/
theorem reverse_triangle_ineq (z w : ℂ) : |‖z‖ - ‖w‖| ≤ ‖z - w‖ :=
  abs_norm_sub_norm_le z w

/-- 实部估计。 -/
theorem abs_re_le_norm (z : ℂ) : |z.re| ≤ ‖z‖ := Complex.abs_re_le_norm z

/-- 虚部估计。 -/
theorem abs_im_le_norm (z : ℂ) : |z.im| ≤ ‖z‖ := Complex.abs_im_le_norm z

/-! ## 四、极坐标、欧拉公式与 de Moivre（超前条目落地）

以下命题在 `Statements/Ch01.lean` 已陈述并证明，本节按 Statements 陈述为签名基准
在章节层落地活声明（超前条目 Ch01×8）。

-- @step:ch01-inv-conj-01 由 mul_conj 与域除法构造逆元公式 -/
/-- 非零复数的乘法逆元公式 `z⁻¹ = z̄ / |z|²`。 -/
theorem inv_eq_conj_div_normSq (z : ℂ) (hz : z ≠ 0) :
    z⁻¹ = (star z) / (Complex.normSq z : ℂ) := by
  have hns : (↑(Complex.normSq z) : ℂ) ≠ 0 := by
    exact_mod_cast ne_of_gt (Complex.normSq_pos.mpr hz)
  rw [eq_div_iff hns, ← mul_conj z]
  field_simp [hz]


-- @step:ch01-euler-01 由欧拉公式验证 |e^{iθ}| = 1，理解单位圆。 -/
/-- 欧拉公式 `e^{iθ} = cos θ + i sin θ`。 -/
theorem euler_formula (θ : ℝ) :
    Complex.exp ((θ : ℂ) * Complex.I)
      = (Real.cos θ : ℂ) + (Real.sin θ : ℂ) * Complex.I :=
  Complex.exp_ofReal_mul_I θ

/-- 欧拉相落在单位圆上：`|e^{iθ}| = 1`。 -/
theorem norm_exp_mul_I (θ : ℝ) : ‖Complex.exp ((θ : ℂ) * Complex.I)‖ = 1 := by
  simp [Complex.exp_ofReal_mul_I]

/-- de Moivre 公式 `(cos θ + i sin θ)^n = cos(nθ) + i sin(nθ)`。 -/
theorem de_moivre (θ : ℝ) (n : ℕ) :
    ((Real.cos θ : ℂ) + (Real.sin θ : ℂ) * Complex.I) ^ n
      = (Real.cos (n * θ) : ℂ) + (Real.sin (n * θ) : ℂ) * Complex.I := by
  have h : (Real.cos θ : ℂ) + (Real.sin θ : ℂ) * Complex.I = Complex.exp ((θ : ℂ) * Complex.I) := by
    rw [Complex.exp_ofReal_mul_I]
  rw [h, ← Complex.exp_nat_mul]
  have key : (↑n * ((θ : ℂ) * Complex.I)) = ((↑(n * θ) : ℝ) : ℂ) * Complex.I := by push_cast; ring
  rw [key, Complex.exp_ofReal_mul_I]

/-- 极坐标分解 `z = |z| e^{i arg z}`（`z ≠ 0`）。 -/
theorem polar_decomposition (z : ℂ) (hz : z ≠ 0) :
    z = (‖z‖ : ℂ) * Complex.exp ((Complex.arg z : ℂ) * Complex.I) :=
  Eq.symm (Complex.norm_mul_exp_arg_mul_I z)

-- @step:ch01-compact-closed-01 辨析『闭』与『紧』：闭集可无界，故未必紧。 -/
/-- 闭圆盘是紧集（Heine–Borel）。 -/
theorem closedBall_isCompact (c : ℂ) {r : ℝ} (hr : 0 ≤ r) :
    IsCompact (Metric.closedBall c r) :=
  isCompact_closedBall c r

/-- 开圆盘连通（实为凸集）。 -/
theorem ball_isConnected (c : ℂ) {r : ℝ} (hr : 0 < r) :
    IsConnected (Metric.ball c r) :=
  (convex_ball c r).isConnected (Metric.nonempty_ball.mpr hr)

/-- ℂ 完备：Cauchy 列收敛。 -/
theorem cauchySeq_tendsto (u : ℕ → ℂ) (hu : CauchySeq u) :
    ∃ z : ℂ, Filter.Tendsto u atTop (𝓝 z) :=
  cauchySeq_tendsto_of_complete hu

end Ch01
