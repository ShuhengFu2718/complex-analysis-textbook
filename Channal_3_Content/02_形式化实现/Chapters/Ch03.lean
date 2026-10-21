/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.CircleMonomial
import ComplexToolkit.ContourML
import ComplexToolkit.PathIndependence
import ComplexToolkit.PathConsequences
import ComplexToolkit.Primitives
import ComplexToolkit
import Statements.Ch03

/-!
# Chapters/Ch03 —— 第 3 章　复积分与 Cauchy 定理（S2 · 规范证明）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch03Proof

open Complex Metric Set
open scoped Interval

/-! ## 1. 积分估值（ML 不等式） -/

/-- ML 估值。数学证明见正文 §3.1.2：模积分不等式 + 常数上界提出。
Mathlib 区间积分版为 `norm_integral_le_of_norm_le_const`。
`-- TODO: 核验 Mathlib 引理名与参数顺序后改为桥接`。 -/
theorem ml_estimate
    (f : ℂ → ℂ) (γ : ℝ → ℂ) {a b M : ℝ} (hab : a ≤ b)
    (hγ : ContDiffOn ℝ 1 γ Set.univ)
    (hf : ContinuousOn f (γ '' Set.Icc a b))
    (hbound : ∀ z ∈ γ '' Set.Icc a b, ‖f z‖ ≤ M) :
    ‖∫ t in a..b, f (γ t) * deriv γ t‖ ≤
      M * ∫ t in a..b, ‖deriv γ t‖ := by
  -- @step:ch03-ml-est-01 norm integral, pointwise f bound, and the actual curve speed integral
  exact ComplexToolkit.contour_ml_c1 hab hγ hf hbound

/-! ## 2. 原函数与基本定理 -/

/-- 复积分 FTC：见正文定理 3.2。链式法则 + 实区间 FTC。
`-- TODO: 核验 `HasDerivAt.scomp` 及区间 FTC 引理 `intervalIntegral.integral_deriv_eq_sub``。 -/
theorem ftc_of_hasDerivAt
    (F f : ℂ → ℂ) (γ : ℝ → ℂ) {a b : ℝ}
    (hF : ∀ z, HasDerivAt F (f z) z)
    (hγ : ∀ t, HasDerivAt γ (deriv γ t) t)
    (hint : IntervalIntegrable (fun t => f (γ t) * deriv γ t) MeasureTheory.volume a b) :
    (∫ t in a..b, f (γ t) * deriv γ t) = F (γ b) - F (γ a) := by
  -- @step:ch03-primitive-02
  apply intervalIntegral.integral_eq_sub_of_hasDerivAt _ hint
  intro t _
  simpa only [Function.comp_def, smul_eq_mul, mul_comm] using (hF (γ t)).scomp t (hγ t)

/-- 原函数存在性谓词：Mathlib v4.34.1 已移除 `Complex.HasPrimitivesOn`，
此处按其原语义在 `Ch03Proof` 内本地定义，仅作下方定理陈述的载体。 -/
-- 2026-10-07 P2 注记：本谓词为 S2 本地细化版，对应 Statements 层的 IsExactOn。
def HasPrimitivesOn (f : ℂ → ℂ) (R : Set ℂ) : Prop :=
  ∃ F : ℂ → ℂ, ∀ z ∈ R, HasDerivAt F (f z) z

/-- 路径无关 ⇔ 原函数存在（见正文定理 3.3）。
完整证明需要区域内的折线连通/单连通拓扑，待回填（骨架在，含 sorry；待补拓扑引理）。 -/
theorem path_independence
    (f : ℂ → ℂ) (Ω : Set ℂ)
    (ho : IsOpen Ω) (hconn : IsPreconnected Ω) (hc : ContinuousOn f Ω) :
    HasPrimitivesOn f Ω ↔ ComplexToolkit.ClosedIntegralsVanish Ω f := by
  -- @step:ch03-path-independence-01 以完整分段闭曲线积分构造原函数
  exact ComplexToolkit.path_independence f Ω ho hconn hc

/-! ## 3. Goursat 定理 -/

/-- Goursat 矩形版：桥接 Mathlib 的
`Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable`。
`-- TODO: 核验 Mathlib 引理签名（`DifferentiableAt ℂ` vs `DifferentiableAt ℝ`）与 `•`/`*` 记法`。 -/
theorem goursat_rect (f : ℂ → ℂ) (z w : ℂ) (s : Set ℂ) (hs : s.Countable)
    (hc : ContinuousOn f (ComplexToolkit.rectangle z w))
    (hd : ∀ x ∈ ComplexToolkit.rectangle z w \ s, DifferentiableAt ℂ f x) :
    ((∫ x in z.re..w.re, f (x + z.im * I)) - (∫ x in z.re..w.re, f (x + w.im * I))
      + I * (∫ y in z.im..w.im, f (w.re + y * I))
      - I * (∫ y in z.im..w.im, f (z.re + y * I))) = 0 := by
  -- @step:ch03-goursat-rect-04 四等分 + ML 估计，由 Mathlib 矩形 Cauchy–Goursat 桥接
  have hrect : ComplexToolkit.rectangle z w =
      Set.uIcc z.re w.re ×ℂ Set.uIcc z.im w.im := by
    ext x
    simp only [ComplexToolkit.rectangle, Set.mem_setOf, Complex.mem_reProdIm, Set.uIcc,
      Set.mem_Icc, and_assoc]
  rw [hrect] at hc
  have hd' : ∀ x ∈ Set.Ioo (min z.re w.re) (max z.re w.re) ×ℂ
      Set.Ioo (min z.im w.im) (max z.im w.im) \ s, DifferentiableAt ℂ f x := by
    intro x hx
    refine hd x ?_
    simp only [Set.mem_sdiff, Complex.mem_reProdIm, Set.mem_Ioo, Set.uIcc, Set.mem_Icc,
      Set.mem_setOf, and_assoc] at hx ⊢
    exact ⟨le_of_lt hx.1, le_of_lt hx.2.1, le_of_lt hx.2.2.1, le_of_lt hx.2.2.2.1, hx.2.2.2.2⟩
  simpa only [smul_eq_mul] using
    Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable f z w s hs hc hd'

/-- Goursat 三角形版：沿三顶点 `p q r` 的三角形有向边界 `∂T`（正向 `p→q→r→p`）
的积分为零，即三段有向线积分之和为零。
`-- 已形式化`：Mathlib 无现成三角形围道积分引理，需经矩形化归（`ComplexToolkit.Morera` 思路）。 -/
theorem goursat_triangle (f : ℂ → ℂ) (Ω : Set ℂ) (p q r : ℂ)
    (hΩ : IsOpen Ω)
    (hT : convexHull ℝ ({p, q, r} : Set ℂ) ⊆ Ω)
    (hd : DifferentiableOn ℂ f Ω) :
    (∫ t in (0 : ℝ)..1, f (p + (t : ℂ) * (q - p)) * (q - p)) +
    (∫ t in (0 : ℝ)..1, f (q + (t : ℂ) * (r - q)) * (r - q)) +
    (∫ t in (0 : ℝ)..1, f (r + (t : ℂ) * (p - r)) * (p - r)) = 0 := by
  -- @step:ch03-goursat-tri-03
  exact ComplexToolkit.goursat_triangle f Ω p q r hΩ hT hd

/-! ## 4. 圆盘内原函数与 Cauchy 定理 -/

/-- 圆盘内原函数存在性：Mathlib 从矩形 Goursat 构造 wedgeIntegral 原函数。 -/
-- 2026-10-07 P2 注记：本谓词为 S2 本地细化版，对应 Statements 层的 IsExactOn。
theorem disk_hasPrimitives (f : ℂ → ℂ) (c : ℂ) (R : ℝ)
    (hd : DifferentiableOn ℂ f (ball c R)) :
    HasPrimitivesOn f (ball c R) := by
  -- @step:ch03-disk-hasPrimitives-05 用矩形 Goursat 建立路径无关，再定义 F 并求导
  exact hd.isExactOn_ball

/-- Cauchy 定理圆盘版：桥接 Mathlib
`Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable`。 -/
theorem cauchy_disk (f : ℂ → ℂ) (c : ℂ) {R : ℝ} (hR : 0 ≤ R) (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ z ∈ ball c R \ s, DifferentiableAt ℂ f z)
    (hc : ContinuousOn f (closedBall c R)) :
    (∮ z in C(c, R), f z) = 0 := by
  -- @step:ch03-cauchy-disk-05 桥接圆周 Cauchy 定理
  exact Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable hR hs hc hd

/-- Cauchy 定理矩形版：等价于 `goursat_rect`，供第 4 章统一引用。 -/
theorem cauchy_rect (f : ℂ → ℂ) (z w : ℂ) (s : Set ℂ) (hs : s.Countable)
    (hc : ContinuousOn f (ComplexToolkit.rectangle z w))
    (hd : ∀ x ∈ ComplexToolkit.rectangle z w \ s, DifferentiableAt ℂ f x) :
    ((∫ x in z.re..w.re, f (x + z.im * I)) - (∫ x in z.re..w.re, f (x + w.im * I))
      + I * (∫ y in z.im..w.im, f (w.re + y * I))
      - I * (∫ y in z.im..w.im, f (z.re + y * I))) = 0 := by
  -- @step:ch03-cauchy-rect-01 复用矩形版
  exact goursat_rect f z w s hs hc hd

/-! ## 5. 基本积分与对数分支 -/

/-- 基本积分 `∮_{∂D(a,r)} (z−a)⁻¹ dz = 2πi`。
`-- TODO: 核验 `Complex.circleIntegral_sub_inv_smul_of_differentiable_on_off_countable` 系列签名`。 -/
theorem circleIntegral_inv (a : ℂ) (r : ℝ) (hr : 0 < r) :
    (∮ z in C(a, r), (z - a)⁻¹) = 2 * Real.pi * I := by
  -- @step:ch03-circle-inv-06 参数化 z = a + r e^{iθ} 直接计算
  exact circleIntegral.integral_sub_center_inv a (ne_of_gt hr)

/-- 对数分支积分。`-- 已形式化`：依赖 `ComplexToolkit.LogBranch.integral_inv_eq_two_pi_I`（S1 待实现）。 -/
theorem circleIntegral_zpow (c : ℂ) {R : ℝ} (hR : 0 < R) (k : ℤ) :
    circleIntegral (fun z => (z - c) ^ k) c R =
      if k = -1 then 2 * Real.pi * I else 0 := by
  -- @step:ch03-circle-inv-06
  exact ComplexToolkit.circleIntegral_integer_monomial c hR.ne' k

theorem logBranch_integral :
    (∮ z in C(0, 1), z⁻¹) = 2 * Real.pi * I := by
  -- @step:ch03-log-branch-01
  simpa only [sub_zero] using circleIntegral.integral_sub_center_inv (0 : ℂ) (by norm_num : (1 : ℝ) ≠ 0)

end Ch03Proof
