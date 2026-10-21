/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import Statements.Ch11

/-!
# Chapters.Ch11 —— 第 11 章 渐近方法（规范证明）

本章全部声明均有完整证明，零 `sorry`；教学步骤与证明关键行通过 `@step` 对齐。

Stirling 公式与 Gauss 积分取自标准库的 `Analysis/SpecialFunctions/Stirling`
与 `Analysis/SpecialFunctions/Gaussian/GaussianIntegral`。

**未形式化的部分**：Laplace 方法的一般模板、Bessel 函数、Airy 函数与分拆函数的渐近——
这四项在 `03_步骤元数据/proof-ir/Ch11.yaml` 中按 `blocked_declaration_absent` 登记，
本章只保留纸笔方法卡。
-/

namespace Chapters.Ch11

open Filter Real Topology Asymptotics
open scoped Topology

/-! ## 一、Stirling 公式 -/

/-- Stirling 公式：阶乘与其主导渐近等价。
@step:ch11-stirling-01 -/
theorem factorial_asymptotic :
    ((fun n : ℕ => (n.factorial : ℝ)) ~[atTop] fun n : ℕ =>
      Real.sqrt (2 * (n : ℝ) * Real.pi) * ((n : ℝ) / Real.exp 1) ^ n) := by
  -- @step:ch11-stirling-01 Stirling 公式
  exact Stirling.factorial_isEquivalent_stirling

/-- Stirling 序列的极限为 $\sqrt\pi$。
@step:ch11-stirling-02 -/
theorem stirling_seq_limit : Tendsto Stirling.stirlingSeq atTop (𝓝 (Real.sqrt Real.pi)) := by
  -- @step:ch11-stirling-02 Stirling 序列的极限
  exact Stirling.tendsto_stirlingSeq_sqrt_pi

/-- Stirling 序列的下界：$\sqrt\pi\le \mathrm{stirlingSeq}\,n$（$n\ne0$）。
@step:ch11-stirling-03 -/
theorem stirling_lower_bound {n : ℕ} (hn : n ≠ 0) : Real.sqrt Real.pi ≤ Stirling.stirlingSeq n := by
  -- @step:ch11-stirling-03 Stirling 下界
  exact Stirling.sqrt_pi_le_stirlingSeq hn

/-- Stirling 序列的极限存在且为正。
@step:ch11-stirling-04 -/
theorem stirling_limit_pos : ∃ a : ℝ, 0 < a ∧ Tendsto Stirling.stirlingSeq atTop (𝓝 a) := by
  -- @step:ch11-stirling-04 极限的存在性
  exact Stirling.stirlingSeq_has_pos_limit_a

/-! ## 二、Laplace 方法的典范 -/

/-- Gauss 积分：$\int_{-\infty}^{\infty}e^{-bx^2}dx=\sqrt{\pi/b}$（$b>0$）。
@step:ch11-gaussian-01 -/
theorem gaussian_integral (b : ℝ) (hb : 0 < b) :
    ∫ x : ℝ, Real.exp (-b * x ^ 2) = Real.sqrt (Real.pi / b) := by
  -- @step:ch11-gaussian-01 Gauss 积分
  exact integral_gaussian b

end Chapters.Ch11
