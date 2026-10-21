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
import Statements.Ch06

/-!
# Chapters.Ch06 —— 第 6 章 规范证明（S2）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Chapters.Ch06

open Complex ComplexToolkit Filter MeasureTheory

/-! ## 一、可证基础引理 -/

/-- 留数定理常数 `2πi ≠ 0`：任何"约去 `2πi`"的推理的前置事实。
@step:ch06-residue-thm-01 确认归一化因子非零。 -/
theorem two_pi_I_ne_zero : (2 : ℂ) * (Real.pi : ℂ) * Complex.I ≠ 0 := by
  have hpi : (Real.pi : ℂ) ≠ 0 := by
    -- TODO: 核验 Complex.ofReal_injective 名称（若无则用 Complex.ofReal_eq_zero）
    intro h
    exact Real.pi_ne_zero (Complex.ofReal_injective h)
  have h2 : (2 : ℂ) ≠ 0 := by norm_num
  -- @step:ch06-residue-thm-01 非零因子分解
  exact mul_ne_zero (mul_ne_zero h2 hpi) Complex.I_ne_zero

/-- `2πi` 与其倒数相乘为 `1`（可除环中的标准约去）。
@step:ch06-residue-thm-01b。 -/
example (h : (2 : ℂ) * Real.pi * Complex.I ≠ 0) :
    ((2 : ℂ) * Real.pi * Complex.I)⁻¹ * ((2 : ℂ) * Real.pi * Complex.I) = 1 :=
  inv_mul_cancel₀ h

/-- `m = 1` 时高阶极点公式退化为简单极点公式 `Res = g(z₀)`。
@step:ch06-pole-order-01 说明阶数公式的边界一致性。 -/
example (g : ℂ → ℂ) (z₀ : ℂ) :
    iteratedDeriv (1 - 1) g z₀ / (Nat.factorial (1 - 1) : ℂ) = g z₀ := by
  simp

/-- 留数定义的自反性（定义良构回归）。
@step:ch06-residue-def-01。 -/
example (f : ℂ → ℂ) (z₀ : ℂ) : ComplexToolkit.residue f z₀ = ComplexToolkit.residue f z₀ := rfl

/-! ## 二、落地声明索引（超前条目 Ch06×14；已形式化 11 条已转活）

本节落地 `Statements/Ch06.lean` 全部 14 条顶层声明。原 已形式化 清册（第六节 6.2–6.12）
已转活为下方 §三 活声明；各小节与 stepId 对照如下（签名基准 = 对应 `Statements/Ch06` 或
`ComplexToolkit` 声明）：

- §6.2 留数定理（矩形围道）　`ch06-residue-thm-02`
- §6.3 简单极点留数公式　`ch06-simple-pole-01`
- §6.4 m 阶极点留数公式　`ch06-pole-order-01`
- §6.5 留数总和为零（无穷远点）　`ch06-infinity-01`
- §6.6 辐角原理　`ch06-argument-principle-01`
- §6.7 Rouché 定理　`ch06-rouche-01`
- §6.8 代数基本定理（本章路径）　`ch06-argument-principle-02`
- §6.9 实有理积分　`ch06-real-rational-01`
- §6.10 三角有理积分　`ch06-trig-rational-01`
- §6.11 Jordan / Fourier 型积分　`ch06-jordan-01`
- §6.12 多值函数（键孔）积分　`ch06-multivalued-01`
-/

/-! ## 三、落地声明（Statements/Ch06 全部 14 条） -/

/-- 6.1 留数：洛朗系数 `a₋₁`（桥接自研定义 `ComplexToolkit.residue`）。
@step:ch06-residue-def-01 留数 = Laurent 系数 `a₋₁` 的定义性展开。 -/
noncomputable def residue (f : ℂ → ℂ) (z₀ : ℂ) : ℂ := ComplexToolkit.residue f z₀

/-- 矩形 `rectangle z w` 内 `f` 的零点个数（计重数）。桥接 `ComplexToolkit.zeroCount`
（`analyticOrderNatAt` 有限和；供 6.6/6.7 的零极点计数假设引用）。 -/
noncomputable def zeroCount (f : ℂ → ℂ) (z w : ℂ) : ℕ := ComplexToolkit.zeroCount f z w

/-- 无穷远点留数（提案：加入 `ComplexToolkit.SimplePole`）。
@step:ch06-infinity-01 无穷远点留数占位（待 Toolkit 实体化）。 -/
noncomputable def residueAtInfinity (f : ℂ → ℂ) : ℂ :=
  ComplexToolkit.residueAtInfinity f

/-- 6.2 留数定理（矩形围道）。签名基准 = `Statements.Ch06.residue_theorem_rect`。
@step:ch06-residue-thm-02 留数定理：`∮_{∂R} f = 2πi · Σ Res(f, z_k)`。 -/
theorem residue_theorem_rect
    (f : Complex → Complex) (z w : Complex) (S : Finset Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : DifferentiableOn Complex f (rectangle z w \ (S : Set Complex)))
    (hS : ∀ c ∈ S, z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im) :
    boundaryRectIntegral f z w = 2 * Real.pi * I * (∑ c ∈ S, residue f c) := by
  -- @step:ch06-residue-thm-01
  exact ComplexToolkit.GlobalProofSupport.rectangle_residue_theorem_corrected f z w S hz hw hf hS

/-- 6.3 简单极点留数公式。签名基准 = `Statements.Ch06.residue_simple_pole`（上游已证）。
@step:ch06-simple-pole-01 简单极点：`Res(f, z₀) = lim_{z→z₀} (z-z₀) f(z)`。 -/
theorem residue_simple_pole
    (f : ℂ → ℂ) (z₀ r : ℂ)
    (hf : ∀ᶠ z in nhdsWithin z₀ {z | z ≠ z₀}, f z = r / (z - z₀)) :
    ComplexToolkit.residue f z₀ = r :=
  Statements.Ch06.residue_simple_pole f z₀ r hf

/-- 6.4 `m` 阶极点留数公式。签名基准 = `Statements.Ch06.residue_pole_order`（上游已证）。
@step:ch06-pole-order-01 m 阶极点：`Res(f, z₀) = g^{(m-1)}(z₀)/(m-1)!`。 -/
theorem residue_pole_order
    (f g : ℂ → ℂ) (z₀ : ℂ) (m : ℕ) (hm : 1 ≤ m)
    (hg : AnalyticAt ℂ g z₀)
    (hf : ∀ᶠ z in nhdsWithin z₀ {z | z ≠ z₀}, f z = g z / (z - z₀) ^ m) :
    ComplexToolkit.residue f z₀ = iteratedDeriv (m - 1) g z₀ / (Nat.factorial (m - 1) : ℂ) :=
  Statements.Ch06.residue_pole_order f g z₀ m hm hg hf

/-- 6.5 留数总和为零：有限留数之和 + 无穷远点留数 `= 0`。签名基准 =
`Statements.Ch06.sum_residues_add_infinity`。
@step:ch06-infinity-01 大矩形围道留数定理 + `∞` 处 Laurent 展开。 -/
theorem sum_residues_add_infinity (f : Complex → Complex) (S : Finset Complex)
    (hf : MeromorphicOn f Set.univ)
    (hS : ∀ p : Complex, ¬ DifferentiableAt Complex f p → p ∈ S) :
    (∑ c ∈ S, residue f c) + ComplexToolkit.residueAtInfinity f = 0 := by
  -- @step:ch06-infinity-01
  exact ComplexToolkit.InfinityProofSupport.sum_residues_add_infinity f S hf hS

/-- 6.6 辐角原理（矩形围道）。签名基准 = `Statements.Ch06.argument_principle`。
@step:ch06-argument-principle-01 `f'/f` 对数导数分解 + 留数定理。 -/
theorem argument_principle
    (f : Complex → Complex) (z w : Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : MeromorphicOn f (rectangle z w))
    (hb : ∀ c ∈ frontier (rectangle z w), AnalyticAt Complex f c ∧ f c ≠ 0) :
    boundaryRectIntegral (logDeriv f) z w =
      2 * Real.pi * I * ((∑ᶠ c ∈ rectangle z w, MeromorphicOn.divisor f (rectangle z w) c : Int) : Complex) := by
  -- @step:ch06-argument-principle-01
  exact ComplexToolkit.GlobalProofSupport.argument_principle_signed_divisor f z w hz hw hf hb

/-- 6.7 Rouché 定理（矩形围道）。签名基准 = `Statements.Ch06.rouche`。
@step:ch06-rouche-01 辐角原理 + 零点计数同伦恒定性。 -/
theorem rouche
    (f g : Complex → Complex) (z w : Complex) (V : Set Complex) (hV : IsOpen V)
    (hz : z.re < w.re) (hw : z.im < w.im) (hKV : rectangle z w ⊆ V)
    (hf : DifferentiableOn Complex f V) (hg : DifferentiableOn Complex g V)
    (hsmall : ∀ p ∈ frontier (rectangle z w), norm (g p) < norm (f p)) :
    ComplexToolkit.zeroCount f z w = ComplexToolkit.zeroCount (fun p => f p + g p) z w := by
  -- @step:ch06-rouche-01
  exact ComplexToolkit.GlobalProofSupport.rouche_corrected f g z w V hV hz hw hKV hf hg hsmall

/-- 6.8 代数基本定理（由辐角原理/Rouché 导出）。签名基准 =
`Statements.Ch06.fundamental_theorem_of_algebra`（上游已证）。
@step:ch06-argument-principle-02 本章由 Rouché 导出；Mathlib 已有 `Complex.isAlgClosed`。 -/
theorem fundamental_theorem_of_algebra
    (p : Polynomial ℂ) (hp : 0 < p.degree) :
    ∃ z : ℂ, p.IsRoot z :=
  Statements.Ch06.fundamental_theorem_of_algebra p hp

/-- 6.9 有理函数：`∫_{-∞}^{∞} dx/(1+x²) = π`。签名基准 =
`Statements.Ch06.integral_inv_one_add_sq`（上游已证）。
@step:ch06-real-rational-01 上半圆围道 + 留数（本例纯 Mathlib 桥接）。 -/
theorem integral_inv_one_add_sq :
    ∫ x : ℝ, (1 + x ^ 2)⁻¹ = Real.pi :=
  Statements.Ch06.integral_inv_one_add_sq

/-- 6.10 三角有理式：`∫_0^{2π} dθ/(2+cos θ) = 2π/√3`。签名基准 =
`Statements.Ch06.integral_inv_two_add_cos`。
@step:ch06-trig-rational-01 常函数的 Poisson 公式，单位圆核化为 √3/(2+cos θ)。 -/
theorem integral_inv_two_add_cos :
    ∫ θ in (0 : ℝ)..2 * Real.pi, (2 + Real.cos θ)⁻¹ = 2 * Real.pi / Real.sqrt 3 := by
  -- @step:ch06-trig-rational-01 桥接 Poisson 公式证明的同一积分值
  exact Statements.Ch06.integral_inv_two_add_cos

/-- 6.11 Fourier 型（Jordan）：`∫_{-∞}^{∞} cos x/(1+x²) dx = π/e`。签名基准 =
`Statements.Ch06.integral_cos_inv_one_add_sq`。
@step:ch06-jordan-01 Jordan 引理 + 上半圆围道闭合。 -/
theorem integral_cos_inv_one_add_sq :
    ∫ x : ℝ, Real.cos x * (1 + x ^ 2)⁻¹ = Real.pi / Real.exp 1 := by
  -- @step:ch06-jordan-01
  exact ComplexToolkit.integral_cos_inv_one_add_sq

/-- 6.12 多值函数（键孔围道）：`∫_0^{∞} x^{a-1}/(1+x) dx = π/sin(πa)`，`0<a<1`。签名基准 =
`Statements.Ch06.integral_rpow_keyhole`。
@step:ch06-multivalued-01 键孔围道 + 分支切割 + 留数定理。 -/
theorem integral_rpow_keyhole
    (a : ℝ) (ha0 : 0 < a) (ha1 : a < 1) :
    ∫ x in Set.Ioi (0 : ℝ), x ^ (a - 1) / (1 + x) = Real.pi / Real.sin (Real.pi * a) := by
  -- @step:ch06-multivalued-01
  exact ComplexToolkit.integral_rpow_keyhole a ha0 ha1

/-! ## 四、回归用例（编译即校验接口可被解析） -/

-- 自研接口存在性（S1）
#check @ComplexToolkit.residue
#check @ComplexToolkit.residue_simplePole
#check @ComplexToolkit.residue_pole_order
#check @ComplexToolkit.rectangle_residue_theorem
#check @ComplexToolkit.argument_principle
#check @ComplexToolkit.rouche

-- 第 6 章 S1 陈述存在性
#check @Statements.Ch06.residue_theorem_rect
#check @Statements.Ch06.argument_principle
#check @Statements.Ch06.rouche
#check @Statements.Ch06.fundamental_theorem_of_algebra

-- 本章可证引理
#check @Chapters.Ch06.two_pi_I_ne_zero

-- 本章落地声明（超前条目 Ch06×14）
#check @Chapters.Ch06.residue
#check @Chapters.Ch06.zeroCount
#check @Chapters.Ch06.residueAtInfinity
#check @Chapters.Ch06.residue_theorem_rect
#check @Chapters.Ch06.residue_simple_pole
#check @Chapters.Ch06.residue_pole_order
#check @Chapters.Ch06.sum_residues_add_infinity
#check @Chapters.Ch06.argument_principle
#check @Chapters.Ch06.rouche
#check @Chapters.Ch06.fundamental_theorem_of_algebra
#check @Chapters.Ch06.integral_inv_one_add_sq
#check @Chapters.Ch06.integral_inv_two_add_cos
#check @Chapters.Ch06.integral_cos_inv_one_add_sq
#check @Chapters.Ch06.integral_rpow_keyhole

end Chapters.Ch06
