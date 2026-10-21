/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit

/-!
# Statements.Ch10 —— 第 10 章 Fourier 分析（S1 陈述集）

本章的 Fourier 变换性质、Poisson 求和公式与反演定理直接取自标准库的 `Analysis/Fourier/`
（`PoissonSummation.lean`、`Inversion.lean`、`LpSpace.lean`、`RiemannLebesgueLemma.lean`）；
热核相关的积分事实取自本项目自研的 `ComplexToolkit.FourierIntegrals`；
Zeta 函数方程沿用第 7 章已证的结论。

**未形式化的部分**（按 `blocked_declaration_absent` 登记，见 `03_步骤元数据/proof-ir/Ch10.yaml`）：
Paley–Wiener 定理与 Theta 函数的模变换——前者需要复频率平面的解析性论证，
后者需要高斯函数的 Fourier 变换（标准库中无现成结论），本章只保留纸笔方法卡。
-/

namespace Statements.Ch10

open Complex Filter Topology MeasureTheory
open scoped FourierTransform Topology

/-! ## 一、Fourier 变换的定义与基本性质 -/

/-- 10.1 Riemann–Lebesgue 引理：频谱在无穷远处趋于零。
step `ch10-fourier-def-01`。 -/
theorem riemann_lebesgue {E : Type*} [NormedAddCommGroup E] [NormedSpace ℂ E] (f : ℝ → E) :
    Tendsto (𝓕 f) (Filter.cocompact ℝ) (𝓝 0) := by
  -- @step:ch10-fourier-def-01 Riemann–Lebesgue 引理
  exact Real.zero_at_infty_fourier f

/-- 10.2 逼近恒等：Fourier 核族在无穷远处集中。
step `ch10-fourier-def-02`。 -/
theorem approximate_identity {E : Type*} [NormedAddCommGroup E] [NormedSpace ℂ E] (f : ℝ → E) :
    Tendsto (fun w => ∫ v, 𝐞 (-(v * w)) • f v) (Filter.cocompact ℝ) (𝓝 0) := by
  -- @step:ch10-fourier-def-02 逼近恒等（反演公式的证明工具）
  exact Real.tendsto_integral_exp_smul_cocompact f

/-! ## 二、Fourier 变换的反演与 Parseval 恒等式 -/

/-- 10.4 反演公式：`𝓕⁻(𝓕 f) = f`。
step `ch10-fourier-inversion-01`。 -/
theorem inversion {f : ℝ → ℂ} (hc : Continuous f)
    (hi : Integrable f volume) (hf : Integrable (𝓕 f) volume) :
    𝓕⁻ (𝓕 f) = f := by
  -- @step:ch10-fourier-inversion-01 反演公式
  exact Continuous.fourierInv_fourier_eq hc hi hf

/-- 10.5 二次变换：`𝓕(𝓕⁻ f) = f`。
step `ch10-fourier-inversion-02`。 -/
theorem double_transform {f : ℝ → ℂ} (hc : Continuous f)
    (hi : Integrable f volume) (hf : Integrable (𝓕 f) volume) :
    𝓕 (𝓕⁻ f) = f := by
  -- @step:ch10-fourier-inversion-02 二次变换
  exact Continuous.fourier_fourierInv_eq hc hi hf

/-! ## 四、Poisson 求和公式 -/

/-- 10.7 Poisson 求和公式（最一般形式）。
step `ch10-poisson-summation-01`。 -/
theorem poisson_summation {f : C(ℝ, ℂ)}
    (hf : ∀ K : TopologicalSpace.Compacts ℝ,
      Summable fun n : ℤ => ‖(f.comp (ContinuousMap.addRight n)).restrict K‖)
    (h_sum : Summable fun n : ℤ => 𝓕 (f : ℝ → ℂ) n) (x : ℝ) :
    ∑' n : ℤ, f (x + n) = ∑' n : ℤ, 𝓕 (f : ℝ → ℂ) n * fourier n (x : UnitAddCircle) := by
  -- @step:ch10-poisson-summation-01 周期化 + Fourier 系数即变换值
  exact Real.tsum_eq_tsum_fourier hf h_sum x

/-- 10.8 Poisson 求和公式（Schwartz 空间版本）。
step `ch10-poisson-summation-02`。 -/
theorem poisson_summation_schwartz (f : SchwartzMap ℝ ℂ) (x : ℝ) :
    ∑' n : ℤ, f (x + n) = ∑' n : ℤ, 𝓕 f n * fourier n (x : UnitAddCircle) := by
  -- @step:ch10-poisson-summation-02 Schwartz 版本：无需额外可和性假设
  exact SchwartzMap.tsum_eq_tsum_fourier f x

/-- 10.9 取 x = 0 得「整数点处的值之和 = 频谱在整数点处的值之和」。
step `ch10-poisson-summation-03`。 -/
theorem poisson_summation_at_zero {f : C(ℝ, ℂ)}
    (hf : ∀ K : TopologicalSpace.Compacts ℝ,
      Summable fun n : ℤ => ‖(f.comp (ContinuousMap.addRight n)).restrict K‖)
    (h_sum : Summable fun n : ℤ => 𝓕 (f : ℝ → ℂ) n) :
    ∑' n : ℤ, f n = ∑' n : ℤ, 𝓕 (f : ℝ → ℂ) n * fourier n (0 : UnitAddCircle) := by
  -- @step:ch10-poisson-summation-03 x = 0 的特例
  simpa using (Real.tsum_eq_tsum_fourier hf h_sum 0)

/-! ## 五、Theta 函数与 Zeta 函数方程 -/

/-- 10.10 Zeta 函数方程（沿用第 7 章已证结论）。
step `ch10-zeta-funeq-01`。 -/
theorem zeta_functional_equation {s : ℂ} (hs : ∀ n : ℕ, s ≠ -(n : ℂ)) (hs' : s ≠ 1) :
    riemannZeta (1 - s)
      = 2 * (2 * (Real.pi : ℂ)) ^ (-s) * Complex.Gamma s
        * Complex.cos ((Real.pi : ℂ) * s / 2) * riemannZeta s := by
  -- @step:ch10-zeta-funeq-01 Zeta 函数方程
  exact riemannZeta_one_sub hs hs'

/-! ## 六、用复分析方法解热方程与 Laplace 方程 -/

/-- 10.11 指数核的可积性。
step `ch10-heat-equation-01`。 -/
theorem kernel_integrable : Integrable ComplexToolkit.laplaceKernel := by
  -- @step:ch10-heat-equation-01 指数核可积
  exact ComplexToolkit.integrable_laplaceKernel

/-- 10.12 指数核的 Fourier 变换。
step `ch10-heat-equation-02`。 -/
theorem kernel_fourier (w : ℝ) :
    𝓕 ComplexToolkit.laplaceKernel w = ((Real.pi * (1 + w ^ 2)) : ℂ)⁻¹ := by
  -- @step:ch10-heat-equation-02 核的频谱：洛伦兹型
  exact ComplexToolkit.fourier_laplaceKernel w

/-- 10.13 指数核频谱的可积性（保证热核卷积有意义）。
step `ch10-heat-equation-03`。 -/
theorem kernel_fourier_integrable : Integrable (𝓕 ComplexToolkit.laplaceKernel) := by
  -- @step:ch10-heat-equation-03 频谱可积
  exact ComplexToolkit.integrable_fourier_laplaceKernel

end Statements.Ch10
