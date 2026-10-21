/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit
import ComplexToolkit.Mobius
import Statements.Ch08

/-!
# Chapters.Ch08 —— 第 8 章 共形映射（规范证明）

本章全部声明均有完整证明，零 `sorry`；教学步骤与证明关键行通过 `@step` 对齐。

保角性、反射原理、调和性与 Poisson 公式取自标准库与本项目自研工具模块；
Möbius 变换的**代数骨架**（交比及其不变性）为本章自研，见 `ComplexToolkit/Mobius.lean`。

**未形式化的部分**：Möbius 变换的群结构与不动点分类、Riemann 映射定理、Schwarz–Christoffel 公式——
这三项在 `03_步骤元数据/proof-ir/Ch08.yaml` 中按 `blocked_declaration_absent` 登记，本章只保留纸笔方法卡。
-/

namespace Chapters.Ch08

open Complex Filter Topology

/-! ## 一、保角映射与全纯映射的几何性质 -/

/-- 全纯且导数非零 ⇒ 保角且保定向（伸缩率与旋转角的量化形式）。
@step:ch08-conformal-def-01 -/
theorem conformal_amplitwist {f : ℂ → ℂ} {z : ℂ}
    (h : DifferentiableAt ℂ f z) (h0 : deriv f z ≠ 0) :
    ConformalAt f z ∧ 0 < ((fderiv ℝ f z) 1).re * ((fderiv ℝ f z) I).im - ((fderiv ℝ f z) I).re * ((fderiv ℝ f z) 1).im
      ∧ ∀ (w : ℂ), ‖(fderiv ℝ f z) w‖ = ‖deriv f z‖ * ‖w‖ := by
  -- @step:ch08-conformal-def-01 保角 + 保定向 + 伸缩率：伸缩率与方向无关正是保角的本质
  exact ComplexToolkit.amplitwist_conformal h h0

/-- 非零的复线性映射是共形映射。
@step:ch08-conformal-def-02 -/
theorem conformal_complex_linear {E : Type*} [NormedAddCommGroup E] [NormedSpace ℝ E] [NormedSpace ℂ E]
    {map : ℂ →L[ℂ] E} (h : map ≠ 0) :
    IsConformalMap (map.restrictScalars ℝ) := by
  -- @step:ch08-conformal-def-02 复线性映射把 ℝ² 看作 ℂ 的线性结构，故保角
  exact isConformalMap_complex_linear h

/-! ## 二、Möbius 变换与交比 -/

/-- 交比在 Möbius 变换下不变（四点的完全不变量）。
@step:ch08-mobius-crossratio-01
@step:ch08-mobius-crossratio-02 -/
theorem mobius_crossratio {a b c d z1 z2 z3 z4 : ℂ}
    (hdet : ComplexToolkit.mobiusDet a b c d ≠ 0)
    (h1 : c * z1 + d ≠ 0) (h2 : c * z2 + d ≠ 0) (h3 : c * z3 + d ≠ 0) (h4 : c * z4 + d ≠ 0)
    (h13 : z1 - z3 ≠ 0) (h24 : z2 - z4 ≠ 0) (h14 : z1 - z4 ≠ 0) (h23 : z2 - z3 ≠ 0) :
    ComplexToolkit.crossRatio (ComplexToolkit.mobius a b c d z1) (ComplexToolkit.mobius a b c d z2)
        (ComplexToolkit.mobius a b c d z3) (ComplexToolkit.mobius a b c d z4)
      = ComplexToolkit.crossRatio z1 z2 z3 z4 := by
  -- @step:ch08-mobius-crossratio-02 交比不变性：差的基本恒等式 mobius_sub 使所有因子相消
  exact ComplexToolkit.crossRatio_mobius hdet h1 h2 h3 h4 h13 h24 h14 h23

/-! ## 五、边界对应与共形映射的延拓 -/

/-- Schwarz 反射原理：上半平面上取实值的全纯函数可反射延拓为全纯函数。
@step:ch08-schwarz-reflection-02 -/
theorem schwarz_reflection (f : ℂ → ℂ) (Ω : Set ℂ)
    (hΩ : IsOpen Ω) (hconj : ∀ z ∈ Ω, star z ∈ Ω)
    (hder : DifferentiableOn ℂ f (Ω ∩ {z | 0 < z.im}))
    (hcont : ContinuousOn f (Ω ∩ {z | 0 ≤ z.im}))
    (hreal : ∀ z ∈ Ω ∩ {z | z.im = 0}, (f z).im = 0) :
    ∃ F : ℂ → ℂ,
      (∀ z ∈ Ω ∩ {z | 0 ≤ z.im}, F z = f z) ∧
        (∀ z ∈ Ω ∩ {z | z.im < 0}, F z = star (f (star z))) ∧ DifferentiableOn ℂ F Ω := by
  -- @step:ch08-schwarz-reflection-02 反射延拓：下半平面用共轭镜像拼接，全纯性由可微性延拓得到
  exact ComplexToolkit.schwarz_reflection f Ω hΩ hconj hder hcont hreal

/-- 反射构造在上半平面上与原函数一致。
@step:ch08-schwarz-reflection-01 -/
theorem reflect_eq_upper {f : ℂ → ℂ} {z : ℂ} (hz : 0 ≤ z.im) :
    ComplexToolkit.reflect f z = f z := by
  -- @step:ch08-schwarz-reflection-01 反射构造在上半平面保持原值
  exact ComplexToolkit.reflect_eq_upper hz

/-! ## 七、共形映射的应用（Dirichlet 问题与流体力学） -/

/-- 全纯函数的实部与虚部都是调和函数。
@step:ch08-harmonic-conformal-01 -/
theorem holomorphic_real_imag_harmonic {f : ℂ → ℂ} {Ω : Set ℂ}
    (hΩ : IsOpen Ω) (hf : DifferentiableOn ℂ f Ω) :
    InnerProductSpace.HarmonicOnNhd (fun z => (f z).re) Ω ∧
      InnerProductSpace.HarmonicOnNhd (fun z => (f z).im) Ω := by
  -- @step:ch08-harmonic-conformal-01 Cauchy–Riemann 方程正是「无旋 + 不可压」的解析写法
  exact ComplexToolkit.holomorphic_real_imag_harmonic hΩ hf

/-- 圆盘上的调和函数存在全纯的共轭调和函数。
@step:ch08-harmonic-conformal-02 -/
theorem harmonic_conjugate_on_ball {u : ℂ → ℝ} {c : ℂ} {R : ℝ}
    (hu : InnerProductSpace.HarmonicOnNhd u (Metric.ball c R)) :
    ∃ F : ℂ → ℂ,
      AnalyticOnNhd ℂ F (Metric.ball c R) ∧
        (∀ z ∈ Metric.ball c R, (F z).re = u z) ∧
          InnerProductSpace.HarmonicOnNhd (fun z => (F z).im) (Metric.ball c R) := by
  -- @step:ch08-harmonic-conformal-02 共轭调和函数：调和函数的「伙伴」由 Schwarz 积分给出
  exact ComplexToolkit.harmonic_conjugate_on_ball hu

/-- 圆盘上的 Poisson 公式：调和函数由其边界值唯一决定。
@step:ch08-poisson-dirichlet-01 -/
theorem poisson_unit_disk (u : ℂ → ℝ) (w : ℂ)
    (hu : InnerProductSpace.HarmonicContOnCl u (Metric.ball 0 1)) (hw : w ∈ Metric.ball 0 1) :
    (2 * Real.pi)⁻¹ * ∫ (θ : ℝ) in 0..2 * Real.pi,
        (1 - ‖w‖ ^ 2) / ‖circleMap 0 1 θ - w‖ ^ 2 * u (circleMap 0 1 θ) = u w := by
  -- @step:ch08-poisson-dirichlet-01 Poisson 核是圆盘上「边界的影子」
  exact ComplexToolkit.harmonic_poisson_unit_disk u w hu hw

/-- 一般圆上的 Poisson 公式。
@step:ch08-poisson-dirichlet-02 -/
theorem poisson_disk (u : ℂ → ℝ) (c w : ℂ) {R : ℝ}
    (hu : InnerProductSpace.HarmonicContOnCl u (Metric.ball c R)) (hw : w ∈ Metric.ball c R) :
    Real.circleAverage (fun ζ => (‖ζ - c‖ ^ 2 - ‖w - c‖ ^ 2) / ‖ζ - c - (w - c)‖ ^ 2 * u ζ) c R = u w := by
  -- @step:ch08-poisson-dirichlet-02 圆盘公式平移到任意圆心
  exact ComplexToolkit.harmonic_poisson_formula u c w hu hw

/-! ## 八、回归用例（编译即校验接口可被解析） -/

/-- 回归：反射构造在上半平面上不改变函数值。 -/
example {f : ℂ → ℂ} {z : ℂ} (hz : 0 ≤ z.im) : ComplexToolkit.reflect f z = f z :=
  ComplexToolkit.reflect_eq_upper hz

/-- 回归：交比在恒等变换下不变。 -/
example (z1 z2 z3 z4 : ℂ) :
    ComplexToolkit.crossRatio z1 z2 z3 z4 = ComplexToolkit.crossRatio z1 z2 z3 z4 := rfl

end Chapters.Ch08
