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
import ComplexToolkit.LogBranch

/-!
# Statements/Ch03 —— 第 3 章　复积分与 Cauchy 定理（S1 · statement-first）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch03

open Complex Metric Set
open scoped Interval

/-! ## 1. 积分估值（ML 不等式） -/

/-- **积分估值（ML 不等式）**，单段 `C¹` 参数化形式：
当 `‖f(γ t)·γ'(t)‖ ≤ M` 时，`‖∫_a^b f(γ t)·γ'(t) dt‖ ≤ M·(b−a)`。
分段曲线的情形对每段求和；`M·(b−a)` 在 `‖γ'‖ ≤ 1` 时对应 `M·L(γ)`。
Mathlib 依据：`norm_integral_le_of_norm_le_const`（区间积分版）。
`-- TODO: 核验 Mathlib 引理名与参数顺序`。 -/
theorem ml_estimate
    (f : ℂ → ℂ) (γ : ℝ → ℂ) {a b M : ℝ} (hab : a ≤ b)
    (hγ : ContDiffOn ℝ 1 γ Set.univ)
    (hf : ContinuousOn f (γ '' Set.Icc a b))
    (hbound : ∀ z ∈ γ '' Set.Icc a b, ‖f z‖ ≤ M) :
    ‖∫ t in a..b, f (γ t) * deriv γ t‖ ≤
      M * ∫ t in a..b, ‖deriv γ t‖ := by
  -- @step:ch03-ml-est-01 norm integral, pointwise f bound, and the actual curve speed integral
  exact ComplexToolkit.contour_ml_c1 hab hγ hf hbound

/-! ## 2. 原函数与复积分基本定理 -/

/-- **复积分的微积分基本定理（FTC）**：若 `F` 在全平面逐点满足 `HasDerivAt F (f z) z`，
则沿曲线 `γ` 的积分等于 `F(γ b) − F(γ a)`。
（正式版本只要求 `F` 在 `γ` 的像的邻域上满足，这里取较宽松的全局形式。）
`-- TODO: 核验 `HasDerivAt` 沿曲线的链式法则 API（`HasDerivAt.scomp` / `HasFDerivAt.comp`）`。 -/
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

/-- **路径无关 ⇔ 原函数存在**（闭围道版，抽象表述）：
若 `f` 在区域 `Ω` 上连续，则 `f` 在 `Ω` 上有原函数，当且仅当沿 `Ω` 内任意闭曲线积分恒为零。
 这里用 `IsExactOn` 表示原函数存在，用 `γ` 的闭性（`γ a = γ b`）与曲线积分表达。 -/
-- 2026-10-07 P2 注记：S1 用 Mathlib 通用谓词 IsExactOn；S2 细化为本地 HasPrimitivesOn（见 Chapters/Ch03.lean），语义对应。
theorem path_independence
    (f : ℂ → ℂ) (Ω : Set ℂ)
    (ho : IsOpen Ω) (hconn : IsPreconnected Ω) (hc : ContinuousOn f Ω) :
    IsExactOn f Ω ↔ ComplexToolkit.ClosedIntegralsVanish Ω f := by
  -- @step:ch03-path-independence-01 以完整分段闭曲线积分构造原函数
  exact ComplexToolkit.path_independence f Ω ho hconn hc

/-! ## 3. Goursat 定理 -/

/-- **Goursat 定理（矩形版）**（桥接 Mathlib）：
`f` 在闭矩形 `ComplexToolkit.rectangle z w` 上连续、除至多可数集 `s` 外复可微，
则矩形四条边的定向积分之和为零。
Mathlib 依据：`Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable`。
`-- TODO: 核验 Mathlib 引理签名（`DifferentiableAt ℂ` vs `DifferentiableAt ℝ`）`。 -/
-- 2026-10-07 P1 修复：与 Chapters 规范陈述对齐（补括号）
theorem goursat_rect (f : ℂ → ℂ) (z w : ℂ) (s : Set ℂ) (hs : s.Countable)
    (hc : ContinuousOn f (ComplexToolkit.rectangle z w))
    (hd : ∀ x ∈ ComplexToolkit.rectangle z w \ s, DifferentiableAt ℂ f x) :
    ((∫ x in z.re..w.re, f (x + z.im * I)) - (∫ x in z.re..w.re, f (x + w.im * I))
      + I * (∫ y in z.im..w.im, f (w.re + y * I))
      - I * (∫ y in z.im..w.im, f (z.re + y * I))) = 0 := by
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

/-- **Goursat 定理（三角形版）**：`f` 在开集 `Ω` 上全纯，闭三角形 `T ⊆ Ω`，
则沿 `∂T` 的积分为零，即三段有向线积分之和为零（正向 `p→q→r→p`）。
三角形用三顶点 `p q r` 的凸包表示。
`-- TODO: 核验 Mathlib 是否有三角形围道积分引理，否则经 `ComplexToolkit.Morera` 中的矩形化归`。
（2026-10-07 与 Chapters/Ch03.lean 规范陈述同步；原 `True` 占位已替换。） -/
theorem goursat_triangle (f : ℂ → ℂ) (Ω : Set ℂ) (p q r : ℂ)
    (hΩ : IsOpen Ω)
    (hT : convexHull ℝ ({p, q, r} : Set ℂ) ⊆ Ω)
    (hd : DifferentiableOn ℂ f Ω) :
    (∫ t in (0 : ℝ)..1, f (p + (t : ℂ) * (q - p)) * (q - p)) +
    (∫ t in (0 : ℝ)..1, f (q + (t : ℂ) * (r - q)) * (r - q)) +
    (∫ t in (0 : ℝ)..1, f (r + (t : ℂ) * (p - r)) * (p - r)) = 0 := by
  -- @step:ch03-goursat-tri-03
  exact ComplexToolkit.goursat_triangle f Ω p q r hΩ hT hd

/-! ## 4. 圆盘内原函数存在性与 Cauchy 定理 -/

/-- **圆盘内原函数存在性**：`f` 在开圆盘 `ball c R` 上全纯，则 `f` 在 `ball c R` 上有原函数。
Mathlib 依据：`DifferentiableOn.isExactOn_ball`（待核验）或经矩形 Goursat 化归。
`-- TODO: 核验 Mathlib 引理名（`IsExactOn` 定义于 `Mathlib.Analysis.Complex.HasPrimitives`）`。 -/
-- 2026-10-07 P2 注记：S1 用 Mathlib 通用谓词 IsExactOn；S2 细化为本地 HasPrimitivesOn（见 Chapters/Ch03.lean），语义对应。
theorem disk_hasPrimitives (f : ℂ → ℂ) (c : ℂ) (R : ℝ)
    (hd : DifferentiableOn ℂ f (ball c R)) :
    IsExactOn f (ball c R) :=
  hd.isExactOn_ball

/-- **Cauchy 定理（圆盘版）**（桥接 Mathlib）：
`f` 在闭圆盘 `closedBall c R` 上连续、除至多可数集外复可微，则沿圆周 `C(c, R)` 积分为零。
Mathlib 依据：`Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable`。 -/
theorem cauchy_disk (f : ℂ → ℂ) (c : ℂ) {R : ℝ} (hR : 0 ≤ R) (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ z ∈ ball c R \ s, DifferentiableAt ℂ f z)
    (hc : ContinuousOn f (closedBall c R)) :
    (∮ z in C(c, R), f z) = 0 := by
  exact Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable hR hs hc hd

/-- **Cauchy 定理（矩形版）**：即 `goursat_rect` 在“闭矩形含于开集”情形下的重述；
此处给出其简化接口，便于第 4 章引用。 -/
-- 2026-10-07 P1 修复：与 Chapters 规范陈述对齐（补括号）
theorem cauchy_rect (f : ℂ → ℂ) (z w : ℂ) (s : Set ℂ) (hs : s.Countable)
    (hc : ContinuousOn f (ComplexToolkit.rectangle z w))
    (hd : ∀ x ∈ ComplexToolkit.rectangle z w \ s, DifferentiableAt ℂ f x) :
    ((∫ x in z.re..w.re, f (x + z.im * I)) - (∫ x in z.re..w.re, f (x + w.im * I))
      + I * (∫ y in z.im..w.im, f (w.re + y * I))
      - I * (∫ y in z.im..w.im, f (z.re + y * I))) = 0 := by
  exact goursat_rect f z w s hs hc hd

/-! ## 5. 基本积分与对数分支 -/

/-- **基本积分**：`∮_{∂D(a,r)} (z−a)⁻¹ dz = 2πi`（单位圆情形 `a = 0, r = 1`）。
Mathlib 依据：`Complex.circleIntegral_sub_inv_smul` 系列（待核验）。
`-- TODO: 核验 `circleIntegral (fun z => (z - a)⁻¹) a r` 的引理名`。 -/
theorem circleIntegral_inv (a : ℂ) (r : ℝ) (hr : 0 < r) :
    (∮ z in C(a, r), (z - a)⁻¹) = 2 * Real.pi * I := by
  have := circleIntegral_sub_inv_smul_of_differentiable_on_off_countable (c := a) (w := a)
    (R := r) (f := fun _ : ℂ => (1 : ℂ)) (s := ∅) Set.countable_empty
    (Metric.mem_ball_self hr) continuousOn_const (fun x _ => differentiableAt_const 1)
  simpa using this

/-- **对数分支积分**（自研 `ComplexToolkit.LogBranch`）：
沿单位圆一周的 `dz/z` 积分为 `2πi`，即辐角增加 `2π` 的积分体现。
直接复用 `ComplexToolkit.LogBranch.integral_inv_eq_two_pi_I`。 -/
theorem circleIntegral_zpow (c : ℂ) {R : ℝ} (hR : 0 < R) (k : ℤ) :
    circleIntegral (fun z => (z - c) ^ k) c R =
      if k = -1 then 2 * Real.pi * I else 0 := by
  -- @step:ch03-circle-inv-06
  exact ComplexToolkit.circleIntegral_integer_monomial c hR.ne' k

theorem logBranch_integral :
    (∮ z in C(0, 1), z⁻¹) = 2 * Real.pi * I := by
  -- @step:ch03-log-branch-01
  simpa only [sub_zero] using circleIntegral.integral_sub_center_inv (0 : ℂ) (by norm_num : (1 : ℝ) ≠ 0)

/-! ## 6. 引理名核验（供 pin 环境 `exact?` / Loogle 使用） -/

-- Mathlib 桥接目标（应在 pin 版本中可 `#check` 通过）：
#check Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable
#check Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable
#check Complex.circleIntegral_sub_inv_smul_of_differentiable_on_off_countable
#check intervalIntegral.norm_integral_le_of_norm_le_const
#check ComplexToolkit.boundaryRectIntegral

end Ch03
