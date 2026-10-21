/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit
import ComplexToolkit.EntireFunctions

/-!
# Statements.Ch09 —— 第 9 章 整函数（S1 陈述集）

本章的 Laurent 展开、零点分布取自本项目自研工具模块
（`ComplexToolkit.GlobalSeriesSupport`、`ComplexToolkit.GlobalPowerSupport`）；
Weierstrass 初等因子与 Mittag–Leffler 主部取自本章自研的 `ComplexToolkit.EntireFunctions`。

**未形式化的部分**（按 `blocked_declaration_absent` 登记，见 `03_步骤元数据/proof-ir/Ch09.yaml`）：
Jensen 公式、Hadamard 因子分解定理、Gamma 函数的 Weierstrass 乘积形式——这三项
需要标准库中不存在的收敛性论证（无穷乘积的收敛、Jensen 不等式的积分论证、
Hadamard 分解中的阶估计），本章只保留纸笔方法卡。
-/

namespace Statements.Ch09

open Complex Filter Topology

/-! ## 一、整函数的增长阶与最大模原理回顾 -/

/-- 9.1 Laurent 展开的存在性。
step `ch09-laurent-expansion-01`。 -/
theorem laurent_expansion_exists {f : ℂ → ℂ} {c : ℂ} {r R : ℝ}
    (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) :
    ∃ a : ℤ → ℂ,
      (∀ z ∈ {w | r < dist w c ∧ dist w c < R},
        HasSum (fun n : ℕ => a n * (z - c) ^ n +
          a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) (f z)) ∧
        (∀ K : Set ℂ, K ⊆ {w | r < dist w c ∧ dist w c < R} → IsCompact K →
          TendstoUniformlyOn (fun N : ℕ => fun z =>
            (∑ n ∈ Finset.range N, a n * (z - c) ^ n) +
            ∑ n ∈ Finset.range N, a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ))
            f atTop K) := by
  -- @step:ch09-laurent-expansion-01 展开的存在性
  exact ComplexToolkit.laurent_expansion hr hR hf

/-- 9.2 Laurent 展开的唯一性。
step `ch09-laurent-expansion-02`。 -/
theorem laurent_expansion_unique {f : ℂ → ℂ} {c : ℂ} {r R : ℝ}
    (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R})
    {a b : ℤ → ℂ}
    (ha : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun m : ℕ => a m * (z - c) ^ m +
        a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z))
    (hb : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun m : ℕ => b m * (z - c) ^ m +
        b (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z)) :
    a = b := by
  -- @step:ch09-laurent-expansion-02 展开的唯一性
  exact ComplexToolkit.laurent_unique hr hR hf ha hb

/-- 9.3 Laurent 系数由围道积分给出。
step `ch09-laurent-expansion-03`。 -/
theorem laurent_coeff_by_integral {f : ℂ → ℂ} {c : ℂ} {r R : ℝ}
    (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R})
    {a : ℤ → ℂ}
    (ha : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun m : ℕ => a m * (z - c) ^ m +
        a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z))
    (n : ℤ) {ρ : ℝ} (hρ1 : r < ρ) (hρ2 : ρ < R) :
    a n = (2 * ↑Real.pi * I)⁻¹ * circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c ρ := by
  -- @step:ch09-laurent-expansion-03 系数公式
  exact ComplexToolkit.laurent_coeff_formula hr hR hf a ha n hρ1 hρ2

/-! ## 三、无穷乘积与 Weierstrass 乘积定理 -/

/-- 9.4 Weierstrass 初等因子的零点：在单位圆上只有 `w = 1`。
step `ch09-weierstrass-01`。 -/
theorem weierstrass_zero_iff {p : ℕ} {w : ℂ} (hw : ‖w‖ = 1) :
    ComplexToolkit.weierstrassFactor p w = 0 ↔ w = 1 := by
  -- @step:ch09-weierstrass-01 初等因子的零点唯一
  exact ComplexToolkit.weierstrassFactor_eq_zero_iff hw

/-- 9.5 初等因子在 `w = 1` 处取零。
step `ch09-weierstrass-02`。 -/
theorem weierstrass_one (p : ℕ) : ComplexToolkit.weierstrassFactor p 1 = 0 := by
  -- @step:ch09-weierstrass-02 初等因子在 1 处取零
  exact ComplexToolkit.weierstrassFactor_one p

/-- 9.6 初等因子的模：`|E_p(w)| = |1 − w|·e^{Re Σ}`。
step `ch09-weierstrass-03`。 -/
theorem weierstrass_norm {p : ℕ} {w : ℂ} :
    ‖ComplexToolkit.weierstrassFactor p w‖
      = ‖1 - w‖ * Real.exp ((∑ k ∈ Finset.range p, (w ^ (k + 1)) / (k + 1 : ℂ)).re) := by
  -- @step:ch09-weierstrass-03 收敛因子的模控制
  exact ComplexToolkit.norm_weierstrass_on_unit_circle

/-! ## 五、整函数的零点分布与增长 -/

/-- 9.7 紧集上的零点有限。
step `ch09-zero-distribution-01`。 -/
theorem zeros_finite_on_compact {f : ℂ → ℂ} {K : Set ℂ}
    (hK : IsCompact K) (hconn : IsConnected K) (hf : AnalyticOnNhd ℂ f K)
    {x : ℂ} (hx : x ∈ K) (hfx : f x ≠ 0) :
    {z | z ∈ K ∧ f z = 0}.Finite := by
  -- @step:ch09-zero-distribution-01 零点不会在紧集上聚集
  exact ComplexToolkit.GlobalSeriesSupport.finite_zeros_on_compact_connected hK hconn hf hx hfx

/-- 9.8 零点的阶与因子分解一致。
step `ch09-zero-distribution-02`。 -/
theorem divisor_eq_order {f : ℂ → ℂ} {K : Set ℂ}
    (hf : AnalyticOnNhd ℂ f K) {z : ℂ} (hz : z ∈ K) :
    (MeromorphicOn.divisor f K) z = ↑(analyticOrderNatAt f z) := by
  -- @step:ch09-zero-distribution-02 零点阶 ↔ 因子次数
  exact ComplexToolkit.GlobalSeriesSupport.analytic_divisor_eq_nat_order hf hz

/-- 9.9 零点的阶给出局部分解 `f(z) = (z − z₀)^m·g(z)`。
step `ch09-zero-distribution-03`。 -/
theorem order_gives_factor {f : ℂ → ℂ} {Ω : Set ℂ}
    (hΩ : IsOpen Ω) (hconn : IsPreconnected Ω) (hf : AnalyticOn ℂ f Ω)
    (z₀ : ℂ) (hz₀ : z₀ ∈ Ω) (hfz₀ : f z₀ = 0)
    (hnot : ∃ z ∈ Ω, f z ≠ 0) :
    ∃ m g, 0 < m ∧ ∃ r > 0,
      Metric.ball z₀ r ⊆ Ω ∧
        (∀ z ∈ Metric.ball z₀ r, f z = (z - z₀) ^ m * g z) ∧
          AnalyticOn ℂ g (Metric.ball z₀ r) ∧ g z₀ ≠ 0 := by
  -- @step:ch09-zero-distribution-03 零点的阶 ↔ 局部因子分解
  exact ComplexToolkit.order_of_zero_connected hΩ hconn hf z₀ hz₀ hfz₀ hnot

/-! ## 六、Mittag–Leffler 定理与亚纯函数部分分式 -/

/-- 9.10 减去主部后的余项恒等式。
step `ch09-mittag-leffler-01`。 -/
theorem mittag_leffler_remainder {a z : ℂ} {n : ℕ} (ha : a ≠ 0) (hz : z ≠ a) :
    1 / (z - a) - ComplexToolkit.principalPart a n z
      = z ^ (n + 1) / (a ^ (n + 1) * (z - a)) := by
  -- @step:ch09-mittag-leffler-01 余项恒等式
  exact ComplexToolkit.principalPart_remainder ha hz

/-- 9.11 主部的递推：多减一项，余项多一个幂次。
step `ch09-mittag-leffler-02`。 -/
theorem mittag_leffler_succ (a : ℂ) (n : ℕ) (z : ℂ) :
    ComplexToolkit.principalPart a (n + 1) z
      = ComplexToolkit.principalPart a n z - z ^ (n + 1) / a ^ (n + 2) := by
  -- @step:ch09-mittag-leffler-02 主部递推
  exact ComplexToolkit.principalPart_succ a n z

end Statements.Ch09
