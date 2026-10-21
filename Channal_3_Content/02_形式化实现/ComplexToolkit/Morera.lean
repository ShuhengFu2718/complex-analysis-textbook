/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.Basic

/-!
# ComplexToolkit.Morera

Morera 定理（**自研**；参考 PR #38845 思路，三角形→矩形化归）。

## 数学内容
设 `f : ℂ → ℂ` 在区域 `Ω` 上连续，且对 `Ω` 内每个矩形 `R ⊆ Ω` 有
`∮_{∂R} f dz = 0`，则 `f` 在 `Ω` 上全纯。

> 与 Mathlib 的关系：Mathlib 已有 `Complex.cauchyIntegral`（由全纯推积分），
> 但反向的 Morera 尚缺，故自研。

## 状态
S1 陈述（statement-only）。
-/

namespace ComplexToolkit

open Complex

/-- Morera 定理（矩形版）：设 `f` 在开集 `Ω` 上连续，且对 `Ω` 内**每个矩形**
    `R = rectangle z w ⊆ Ω` 沿其边界积分 `∮_{∂R} f dz = 0`，则 `f` 在 `Ω` 上全纯。

    证明：直接桥接 Mathlib `Complex.isConservativeOn_and_continuousOn_iff_isDifferentiableOn`
    （Morera 定理，见 `Mathlib.Analysis.Complex.HasPrimitives`）。`hint`（矩形积分为零）
    恰为 `Complex.IsConservativeOn f Ω`；而 `boundaryRectIntegral f z w` 与
    `wedgeIntegral z w f + wedgeIntegral w z f` 同义（`Complex.wedgeIntegral_add_wedgeIntegral_eq`）。

    2026-10-09 T段修正：原假设 `Set.range (boundaryRect z w) ⊆ Ω` 有误——
    `boundaryRect : ℝ → ℂ` 在 ℝ 上无界（t→±∞ 时仿射分支发散），对有界 `Ω` 该条件空洞、
    命题为假；按模块文档「对 `Ω` 内每个矩形 `R ⊆ Ω`」改为 `rectangle z w ⊆ Ω`。 -/
theorem morera_rectangle
    (Ω : Set ℂ) (hΩ : IsOpen Ω) (f : ℂ → ℂ)
    (hcont : ContinuousOn f Ω)
    (hint : ∀ z w : ℂ, rectangle z w ⊆ Ω →
      boundaryRectIntegral f z w = 0) :
    DifferentiableOn ℂ f Ω := by
  refine (Complex.isConservativeOn_and_continuousOn_iff_isDifferentiableOn hΩ).mp ⟨?_, hcont⟩
  intro z w hzw
  -- Mathlib 的 `Complex.Rectangle z w` 与工具包 `rectangle z w` 是同一集合
  have hrect : Complex.Rectangle z w = rectangle z w := by
    ext x
    simp [Complex.Rectangle, rectangle, Set.uIcc, Complex.reProdIm, Set.mem_Icc, and_assoc]
  have hzw' : rectangle z w ⊆ Ω := by rw [hrect] at hzw; exact hzw
  have hb : boundaryRectIntegral f z w = 0 := hint z w hzw'
  have hsum : Complex.wedgeIntegral z w f + Complex.wedgeIntegral w z f = 0 := by
    rw [Complex.wedgeIntegral_add_wedgeIntegral_eq z w f]
    simpa only [boundaryRectIntegral] using hb
  exact (add_eq_zero_iff_eq_neg).mp hsum

end ComplexToolkit
