/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# Statements · 第 1 章　复数与复平面（S1 · statement-first）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

open Complex Filter Topology

namespace Ch01

/-! ## 一、域结构 -/

/-- 复数非零 ⟺ 模平方非零（域结构：无零因子的等价形式）。
Mathlib 对应：`Complex.normSq_eq_zero`。 -/
theorem normSq_eq_zero (z : ℂ) : Complex.normSq z = 0 ↔ z = 0 := by
  exact Complex.normSq_eq_zero

/-- 非零复数的乘法逆元公式 `z⁻¹ = z̄ / |z|²` 的分子——模平方分解的推论。 -/
theorem inv_eq_conj_div_normSq (z : ℂ) (hz : z ≠ 0) :
    z⁻¹ = (star z) / (Complex.normSq z : ℂ) := by
  have hns : (↑(Complex.normSq z) : ℂ) ≠ 0 := by
    exact_mod_cast ne_of_gt (Complex.normSq_pos.mpr hz)
  rw [eq_div_iff hns, ← mul_conj z]
  field_simp [hz]
  rfl

/-! ## 二、共轭性质 -/

/-- 共轭对加法分配。Mathlib 视角：`star_add`（`conj = star`）。 -/
theorem conj_add (z w : ℂ) : star (z + w) = star z + star w := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im]

/-- 共轭对乘法分配。Mathlib 视角：`star_mul`（`conj = star`）。 -/
theorem conj_mul (z w : ℂ) : star (z * w) = star z * star w := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im, Complex.mul_re, Complex.mul_im] <;> ring

/-- 共轭是对合的。Mathlib 视角：`star_star`。 -/
theorem conj_conj (z : ℂ) : star (star z) = z := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im]

/-- 共轭和提取实部。 -/
theorem add_conj (z : ℂ) : z + star z = (↑(2 * z.re) : ℂ) := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im] <;> ring

/-- 共轭差提取虚部。 -/
theorem sub_conj (z : ℂ) : z - star z = (↑(2 * z.im) : ℂ) * Complex.I := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im, Complex.mul_re, Complex.mul_im,
    Complex.I_re, Complex.I_im] <;> ring

/-! ## 三、模与模平方 -/

/-- 模平方分解 `z z̄ = |z|²`。Mathlib 对应：`Complex.normSq_eq_conj_mul_self`（TODO: 核验）。 -/
theorem mul_conj (z : ℂ) : z * star z = (↑(Complex.normSq z) : ℂ) := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im, Complex.mul_re, Complex.mul_im,
    Complex.normSq_apply] <;> ring

/-- 模平方对共轭不变。 -/
theorem normSq_conj (z : ℂ) : Complex.normSq (star z) = Complex.normSq z := by
  exact Complex.normSq_conj z

/-- 模平方的乘法性。Mathlib 对应：`Complex.normSq_mul`。 -/
theorem normSq_mul (z w : ℂ) : Complex.normSq (z * w) = Complex.normSq z * Complex.normSq w := by
  exact Complex.normSq_mul z w

/-- 模平方非负。Mathlib 对应：`Complex.normSq_nonneg`。 -/
theorem normSq_nonneg (z : ℂ) : 0 ≤ Complex.normSq z := by
  exact Complex.normSq_nonneg z

/-- 模的乘法性 `|zw| = |z||w|`。Mathlib 视角：一般引理 `norm_mul`。 -/
theorem norm_mul (z w : ℂ) : ‖z * w‖ = ‖z‖ * ‖w‖ := by
  exact _root_.norm_mul z w

/-! ## 四、三角不等式 -/

/-- 三角不等式 `|z+w| ≤ |z|+|w|`。Mathlib 视角：一般引理 `norm_add_le`。 -/
theorem triangle_ineq (z w : ℂ) : ‖z + w‖ ≤ ‖z‖ + ‖w‖ := by
  exact norm_add_le z w

/-- 逆三角不等式 `||z|-|w|| ≤ |z-w|`。Mathlib 视角：一般引理 `abs_norm_sub_norm_le`。 -/
theorem reverse_triangle_ineq (z w : ℂ) : |‖z‖ - ‖w‖| ≤ ‖z - w‖ := by
  exact abs_norm_sub_norm_le z w

/-- 实部估计 `|Re z| ≤ |z|`。Mathlib 对应：`Complex.abs_re_le_norm`。 -/
theorem abs_re_le_norm (z : ℂ) : |z.re| ≤ ‖z‖ := by
  exact Complex.abs_re_le_norm z

/-- 虚部估计 `|Im z| ≤ |z|`。Mathlib 对应：`Complex.abs_im_le_norm`。 -/
theorem abs_im_le_norm (z : ℂ) : |z.im| ≤ ‖z‖ := by
  exact Complex.abs_im_le_norm z

/-! ## 五、极坐标、欧拉公式与 de Moivre -/

/-- 欧拉公式 `e^{iθ} = cos θ + i sin θ`。
Mathlib 对应：`Complex.exp_ofReal_mul_I`（TODO: 核验 Mathlib 引理名）。 -/
theorem euler_formula (θ : ℝ) :
    Complex.exp ((θ : ℂ) * Complex.I)
      = (Real.cos θ : ℂ) + (Real.sin θ : ℂ) * Complex.I := by
  exact Complex.exp_ofReal_mul_I θ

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

/-- 极坐标分解 `z = |z| e^{i arg z}`（`z ≠ 0`）。
Mathlib 对应：`Complex.abs_mul_exp_arg_mul_I`（TODO: 核验）。 -/
theorem polar_decomposition (z : ℂ) (hz : z ≠ 0) :
    z = (‖z‖ : ℂ) * Complex.exp ((Complex.arg z : ℂ) * Complex.I) := by
  exact Eq.symm (Complex.norm_mul_exp_arg_mul_I z)

/-! ## 六、复平面拓扑与完备性（陈述级） -/

/-- 闭圆盘是紧集（Heine–Borel）。Mathlib 视角：一般引理 `isCompact_closedBall`。 -/
theorem closedBall_isCompact (c : ℂ) {r : ℝ} (hr : 0 ≤ r) :
    IsCompact (Metric.closedBall c r) := by
  exact isCompact_closedBall c r

/-- 开圆盘连通（实为凸集）。Mathlib 视角：`convex_ball` + `Convex.isConnected`。 -/
theorem ball_isConnected (c : ℂ) {r : ℝ} (hr : 0 < r) :
    IsConnected (Metric.ball c r) := by
  exact (convex_ball c r).isConnected (Metric.nonempty_ball.mpr hr)

/-- ℂ 完备：Cauchy 列收敛。Mathlib 视角：`cauchySeq_tendsto_of_complete`。 -/
theorem cauchySeq_tendsto (u : ℕ → ℂ) (hu : CauchySeq u) :
    ∃ z : ℂ, Tendsto u atTop (𝓝 z) := by
  exact cauchySeq_tendsto_of_complete hu

/-! ## 七、扩充复平面（陈述级）

扩充复平面 `ℂ̂ = ℂ ∪ {∞}` 在 Mathlib 中以 `OnePoint ℂ` 表示；球极投影、
球面拓扑等在第 12 章展开。本处仅登记类型与记号，不单独陈述定理。 -/

-- #check OnePoint ℂ  -- ℂ̂ 的类型（TODO: 核验 OnePoint 记法与拓扑实例）

end Ch01
