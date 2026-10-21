/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.InfinitySum
import ComplexToolkit.BetaIntegrals
import ComplexToolkit.FourierIntegrals
import ComplexToolkit.InfinityResidue
import ComplexToolkit

/-!
# Statements.Ch06 —— 第 6 章 留数、辐角原理与实积分计算（S1 陈述集）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Statements.Ch06

open Complex ComplexToolkit Filter Topology MeasureTheory

/-! ## 一、留数定义与留数定理 -/

/-- 6.1 留数：洛朗系数 `a₋₁`（桥接自研定义 `ComplexToolkit.residue`）。
step `ch06-residue-def-01`。 -/
noncomputable def residue (f : ℂ → ℂ) (z₀ : ℂ) : ℂ := ComplexToolkit.residue f z₀

/-- 6.2 留数定理（矩形围道）。对应 `ComplexToolkit.rectangle_residue_theorem`。
step `ch06-residue-thm-01`。 -/
theorem residue_theorem_rect
    (f : Complex → Complex) (z w : Complex) (S : Finset Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : DifferentiableOn Complex f (rectangle z w \ (S : Set Complex)))
    (hS : ∀ c ∈ S, z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im) :
    boundaryRectIntegral f z w = 2 * Real.pi * I * (∑ c ∈ S, residue f c) := by
  -- @step:ch06-residue-thm-01
  exact ComplexToolkit.GlobalProofSupport.rectangle_residue_theorem_corrected f z w S hz hw hf hS

/-! ## 二、留数的计算：简单极点、高阶极点、无穷远点 -/

/-- 6.3 简单极点留数公式。对应 `ComplexToolkit.residue_simplePole`。
step `ch06-simple-pole-01`。 -/
theorem residue_simple_pole
    (f : ℂ → ℂ) (z₀ r : ℂ)
    (hf : ∀ᶠ z in nhdsWithin z₀ {z | z ≠ z₀}, f z = r / (z - z₀)) :
    ComplexToolkit.residue f z₀ = r := by
  exact ComplexToolkit.residue_simplePole f z₀ r hf

/-- 6.4 `m` 阶极点留数公式。对应 `ComplexToolkit.residue_pole_order`。
step `ch06-pole-order-01`。 -/
theorem residue_pole_order
    (f g : ℂ → ℂ) (z₀ : ℂ) (m : ℕ) (hm : 1 ≤ m)
    (hg : AnalyticAt ℂ g z₀)
    (hf : ∀ᶠ z in nhdsWithin z₀ {z | z ≠ z₀}, f z = g z / (z - z₀) ^ m) :
    ComplexToolkit.residue f z₀ = iteratedDeriv (m - 1) g z₀ / (Nat.factorial (m - 1) : ℂ) := by
  exact ComplexToolkit.residue_pole_order f g z₀ m hm hg hf

/-- 无穷远点留数（提案：加入 `ComplexToolkit.SimplePole`）。
step `ch06-infinity-01`。 -/
noncomputable def residueAtInfinity (f : ℂ → ℂ) : ℂ :=
  ComplexToolkit.residueAtInfinity f

/-- 6.5 留数总和为零：有限留数之和 + 无穷远点留数 `= 0`。
step `ch06-infinity-01`。 -/
-- 2026-10-07 P2 修复：`(hS : True)` 伪假设恢复为真实假设——S 覆盖 f 的全部极点
--   （f 在 ℂ 上亚纯 ⇒ 非复可微点即极点；亚纯函数在某点总可去/极点二选一，
--    可去占位点留数为 0，不影响结论真值）
theorem sum_residues_add_infinity (f : Complex → Complex) (S : Finset Complex)
    (hf : MeromorphicOn f Set.univ)
    (hS : ∀ p : Complex, ¬ DifferentiableAt Complex f p → p ∈ S) :
    (∑ c ∈ S, residue f c) + ComplexToolkit.residueAtInfinity f = 0 := by
  -- @step:ch06-infinity-01
  exact ComplexToolkit.InfinityProofSupport.sum_residues_add_infinity f S hf hS

/-! ## 三、辐角原理与 Rouché 定理 -/

/-- 矩形 `rectangle z w` 内 `f` 的零点个数（计重数）。桥接 `ComplexToolkit.zeroCount`
（`analyticOrderNatAt` 有限和；供 6.6/6.7 的零极点计数假设引用）。 -/
noncomputable def zeroCount (f : ℂ → ℂ) (z w : ℂ) : ℕ := ComplexToolkit.zeroCount f z w

/-- 6.6 辐角原理（矩形围道）。对应 `ComplexToolkit.argument_principle`。
step `ch06-argument-principle-01`。
`Z, P` 分别为零点数、极点数（计重数；极点数 = `1/f` 的零点数）。
-- TODO: 核验 `MeromorphicOn` 定义域应取矩形闭包而非仅边界。 -/
-- 2026-10-07 P2 修复：`(hZP : True)` 伪假设恢复为真实计数假设（yaml `ch06-argument-principle-01`）：
--   `Z`/`P` 钉住矩形内零点/极点数（计重数），并要求 `f` 在围道边界像集上无零点
theorem argument_principle
    (f : Complex → Complex) (z w : Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : MeromorphicOn f (rectangle z w))
    (hb : ∀ c ∈ frontier (rectangle z w), AnalyticAt Complex f c ∧ f c ≠ 0) :
    boundaryRectIntegral (logDeriv f) z w =
      2 * Real.pi * I * ((∑ᶠ c ∈ rectangle z w, MeromorphicOn.divisor f (rectangle z w) c : Int) : Complex) := by
  -- @step:ch06-argument-principle-01
  exact ComplexToolkit.GlobalProofSupport.argument_principle_signed_divisor f z w hz hw hf hb

/-- 6.7 Rouché 定理（矩形围道）：`|g| < |f|` 于边界 ⇒ `f` 与 `f + g` 零点数相同。
对应 `ComplexToolkit.rouche`。step `ch06-rouche-01`。 -/
theorem rouche
    (f g : Complex → Complex) (z w : Complex) (V : Set Complex) (hV : IsOpen V)
    (hz : z.re < w.re) (hw : z.im < w.im) (hKV : rectangle z w ⊆ V)
    (hf : DifferentiableOn Complex f V) (hg : DifferentiableOn Complex g V)
    (hsmall : ∀ p ∈ frontier (rectangle z w), norm (g p) < norm (f p)) :
    ComplexToolkit.zeroCount f z w = ComplexToolkit.zeroCount (fun p => f p + g p) z w := by
  -- @step:ch06-rouche-01
  exact ComplexToolkit.GlobalProofSupport.rouche_corrected f g z w V hV hz hw hKV hf hg hsmall

/-- 6.8 代数基本定理（由辐角原理/Rouché 导出）。
step `ch06-argument-principle-02`。
Mathlib 已由 `Complex.isAlgClosed` 覆盖；本条用于演示本章证明路径。
-- TODO: 核验 `Polynomial.IsRoot` / `Polynomial.degree` 名称。 -/
theorem fundamental_theorem_of_algebra
    (p : Polynomial ℂ) (hp : 0 < p.degree) :
    ∃ z : ℂ, p.IsRoot z := by
  exact exists_root hp

/-! ## 四、用留数计算实积分（应用型陈述）

以下四条为正文 §2.5 的代表性实积分结论；证明路径为"围道加闭合 + 留数定理"，
其形式化依赖 `residue`/`residue_theorem_rect` 的实现（自研，待 S2）。
-- TODO: 核验下列积分在 Mathlib 中的对应引理名（如已存在则改为直接引用）。 -/

/-- 有理函数：`∫_{-∞}^{∞} dx/(1+x²) = π`。step `ch06-real-rational-01`。 -/
theorem integral_inv_one_add_sq :
    ∫ x : ℝ, (1 + x ^ 2)⁻¹ = Real.pi := by
  exact integral_univ_inv_one_add_sq

/-- Fourier 型（Jordan）：`∫_{-∞}^{∞} cos x/(1+x²) dx = π/e`。step `ch06-jordan-01`。 -/
theorem integral_cos_inv_one_add_sq :
    ∫ x : ℝ, Real.cos x * (1 + x ^ 2)⁻¹ = Real.pi / Real.exp 1 := by
  -- @step:ch06-jordan-01
  exact ComplexToolkit.integral_cos_inv_one_add_sq

/-- 三角有理式：`∫_0^{2π} dθ/(2+cos θ) = 2π/√3`。step `ch06-trig-rational-01`。 -/
-- 2026-10-11：由常函数的 Poisson 积分公式真证同一积分值，见 ComplexToolkit.RealIntegrals。
theorem integral_inv_two_add_cos :
    ∫ θ in (0 : ℝ)..2 * Real.pi, (2 + Real.cos θ)⁻¹ = 2 * Real.pi / Real.sqrt 3 := by
  exact ComplexToolkit.integral_inv_two_add_cos

/-- 多值函数（键孔围道）：`∫_0^{∞} x^{a-1}/(1+x) dx = π/sin(πa)`，`0<a<1`。
step `ch06-multivalued-01`。 -/
theorem integral_rpow_keyhole
    (a : ℝ) (ha0 : 0 < a) (ha1 : a < 1) :
    ∫ x in Set.Ioi (0 : ℝ), x ^ (a - 1) / (1 + x) = Real.pi / Real.sin (Real.pi * a) := by
  -- @step:ch06-multivalued-01
  exact ComplexToolkit.integral_rpow_keyhole a ha0 ha1

end Statements.Ch06
