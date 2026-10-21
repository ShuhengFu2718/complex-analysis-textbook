/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# ComplexToolkit.Basic

基础记号桥接与共用工具。

## 内容
- 学生填空由 quiz-bank 模板标记承载；正式库只提供已证明的声明。
- 圆盘/圆周记号桥接。
- 全纯（复可微）记号桥接。
- 矩形围道积分桥接（Mathlib v4.34.1 API）。
-/

namespace ComplexToolkit

open Complex Metric

/-- 开圆盘记号 `D(c, r)`。 -/
abbrev D (c : ℂ) (r : ℝ) : Set ℂ := Metric.ball c r

/-- 圆周记号 `C(c, r)`。 -/
abbrev C (c : ℂ) (r : ℝ) : Set ℂ := Metric.sphere c r

/-- 全纯（复可微）的局部记号，桥接 Mathlib。 -/
abbrev HolomorphicOn (f : ℂ → ℂ) (s : Set ℂ) : Prop :=
  DifferentiableOn ℂ f s

/-- 矩形区域（闭包）`R(z, w)` = [min re, max re] × [min im, max im]。 -/
abbrev rectangle (z w : ℂ) : Set ℂ :=
  {x | min z.re w.re ≤ x.re ∧ x.re ≤ max z.re w.re ∧
       min z.im w.im ≤ x.im ∧ x.im ≤ max z.im w.im}

/-- 矩形围道正向参数化：分段 C¹ 曲线 `γ: [0, 4] → ℂ`。
  第 0 段：下边 (z.re → w.re, z.im)；第 1 段：右边 (w.re, z.im → w.im)；
  第 2 段：上边 (w.re → z.re, w.im)；第 3 段：左边 (z.re, w.im → z.im)。 -/
noncomputable def boundaryRect (z w : ℂ) (t : ℝ) : ℂ :=
  if t ≤ 1 then
    ⟨z.re + t * (w.re - z.re), z.im⟩
  else if t ≤ 2 then
    ⟨w.re, z.im + (t - 1) * (w.im - z.im)⟩
  else if t ≤ 3 then
    ⟨w.re + (t - 2) * (z.re - w.re), w.im⟩
  else
    ⟨z.re, w.im + (t - 3) * (z.im - w.im)⟩

/-- 矩形围道积分（Mathlib 风格）：直接用四段线积分之和。
  Mathlib 中 `integral_boundary_rect_eq_zero_of_differentiable_on_off_countable`
  已给出此积分为零的定理。
  2026-10-09 修正：垂直边两段补 `I •` 因子（dz = I dy）。
  2026-10-09 T段修正：四段积分各自加括号——先前省略括号时 `∫` 的积分体最大化吸收后续项，
  整体被解析为**单个**积分（`∫ₓ (f - ∫ₓ f + …)`），与 Mathlib LHS（四段之和）不符；
  加括号后与 `Complex.integral_boundary_rect_eq_zero_of_continuousOn_of_differentiableOn`
  的 LHS 逐字对齐。 -/
noncomputable def boundaryRectIntegral (f : ℂ → ℂ) (z w : ℂ) : ℂ :=
  (∫ (x : ℝ) in z.re..w.re, f (x + z.im * Complex.I)) -
  (∫ (x : ℝ) in z.re..w.re, f (x + w.im * Complex.I)) +
  I • (∫ (y : ℝ) in z.im..w.im, f (w.re + y * Complex.I)) -
  I • (∫ (y : ℝ) in z.im..w.im, f (z.re + y * Complex.I))

/-- Cauchy–Goursat 矩形版：Mathlib 桥接。
  2026-10-09 T段：直接桥接 `Complex.integral_boundary_rect_eq_zero_of_continuousOn_of_differentiableOn`
  （假设恰为「闭矩形连续 + 开矩形复可微」），不再需要 DifferentiableOn→DifferentiableAt 转换。 -/
theorem integral_boundary_rect_eq_zero
    (f : ℂ → ℂ) (z w : ℂ)
    (hc : ContinuousOn f (rectangle z w))
    (hd : DifferentiableOn ℂ f (interior (rectangle z w))) :
    boundaryRectIntegral f z w = 0 := by
  -- `rectangle z w`（min/max 集合）与 Mathlib 的 `Set.uIcc z.re w.re ×ℂ Set.uIcc z.im w.im` 同一（仅 ∧ 结合次序不同）
  have hrect : rectangle z w = Set.uIcc z.re w.re ×ℂ Set.uIcc z.im w.im := by
    ext x
    simp [rectangle, Set.uIcc, Complex.reProdIm, Set.mem_Icc, and_assoc]
  rw [hrect] at hc
  -- `interior (rectangle z w) = Ioo(min re,max re) ×ℂ Ioo(min im,max im)`
  have hd' : DifferentiableOn ℂ f
      (Set.Ioo (min z.re w.re) (max z.re w.re) ×ℂ
        Set.Ioo (min z.im w.im) (max z.im w.im)) := by
    rw [hrect] at hd
    simpa only [interior_reProdIm, Set.uIcc, interior_Icc] using hd
  simpa only [boundaryRectIntegral] using
    Complex.integral_boundary_rect_eq_zero_of_continuousOn_of_differentiableOn f z w hc hd'

end ComplexToolkit
