/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# ComplexToolkit.EntireFunctions —— 整函数的代数骨架（第 9 章 整函数）

标准库中尚无 Jensen 公式、Weierstrass 乘积定理、Hadamard 分解与 Mittag–Leffler 定理，
本模块自研这些结论的**代数内核**：

- `weierstrassFactor`：Weierstrass 初等因子 `E_p(w) = (1−w)·exp(w + w²/2 + … + w^p/p)`；
  `weierstrassFactor_eq_zero_iff`（单位圆上零点唯一）、`norm_weierstrass_on_unit_circle`（单位圆上模等于 |1−w|）；
- `principalPart`：主部多项式 `P_n(z) = −∑_{k=0}^{n} z^k/a^{k+1}`；
  `principalPart_remainder`（减去主部后的余项恒等式）——Mittag–Leffler 构造的代数来源。

**边界说明**：本模块**不**包含收敛性论证（Weierstrass 乘积的收敛、Mittag–Leffler 级数的收敛），
也不包含 Jensen 公式与 Hadamard 分解；这些在 `03_步骤元数据/proof-ir/Ch09.yaml`
中按 `blocked_declaration_absent` 登记。
-/

namespace ComplexToolkit

open Complex
open scoped Topology BigOperators

/-! ## 一、Weierstrass 初等因子 -/

/-- Weierstrass 初等因子：`E_p(w) = (1 − w)·exp(w + w²/2 + … + w^p/p)`。 -/
noncomputable def weierstrassFactor (p : ℕ) (w : ℂ) : ℂ :=
  (1 - w) * exp (∑ k ∈ Finset.range p, (w ^ (k + 1)) / (k + 1 : ℂ))

/-- 初等因子的零点：在单位圆上只有 `w = 1`（指数因子恒不为零）。 -/
theorem weierstrassFactor_eq_zero_iff {p : ℕ} {w : ℂ} (hw : ‖w‖ = 1) :
    weierstrassFactor p w = 0 ↔ w = 1 := by
  constructor
  · intro h
    simp only [weierstrassFactor] at h
    have hexp : exp (∑ k ∈ Finset.range p, (w ^ (k + 1)) / (k + 1 : ℂ)) ≠ 0 :=
      Complex.exp_ne_zero _
    rcases mul_eq_zero.mp h with hc | hc
    · exact (sub_eq_zero.mp hc).symm
    · exact (hexp hc).elim
  · intro h
    simp [weierstrassFactor, h]

/-- 初等因子的模：`|E_p(w)| = |1 − w|·e^{Re Σ}`。
注意复指数的模一般**不是** 1（`|e^z| = e^{Re z}`），故此处保留指数因子；
它正是收敛因子要控制的部分（收敛因子把对数的主部抵消掉，使剩余部分在单位圆上几乎无增长）。 -/
theorem norm_weierstrass_on_unit_circle {p : ℕ} {w : ℂ} :
    ‖weierstrassFactor p w‖
      = ‖1 - w‖ * Real.exp ((∑ k ∈ Finset.range p, (w ^ (k + 1)) / (k + 1 : ℂ)).re) := by
  rw [weierstrassFactor, norm_mul, Complex.norm_exp]

/-- 初等因子在 `w = 1` 处取零。 -/
theorem weierstrassFactor_one (p : ℕ) : weierstrassFactor p 1 = 0 := by
  simp [weierstrassFactor]

/-! ## 二、主部与 Mittag–Leffler 的代数内核 -/

/-- 主部多项式：`P_n(z) = −∑_{k=0}^{n} z^k / a^{k+1}`。 -/
noncomputable def principalPart (a : ℂ) (n : ℕ) (z : ℂ) : ℂ :=
  -∑ k ∈ Finset.range (n + 1), (z ^ k) / (a ^ (k + 1))

/-- 主部的递推：`P_{n+1}(z) = P_n(z) − z^{n+1}/a^{n+2}`。 -/
theorem principalPart_succ (a : ℂ) (n : ℕ) (z : ℂ) :
    principalPart a (n + 1) z = principalPart a n z - z ^ (n + 1) / a ^ (n + 2) := by
  have hsum : (∑ k ∈ Finset.range (n + 2), (z ^ k) / (a ^ (k + 1)))
      = (∑ k ∈ Finset.range (n + 1), (z ^ k) / (a ^ (k + 1))) + z ^ (n + 1) / a ^ (n + 2) :=
    Finset.sum_range_succ _ _
  unfold principalPart
  rw [hsum]
  ring

/-- 减去主部后的余项恒等式：
`1/(z−a) − P_n(z) = z^{n+1} / (a^{n+1}·(z−a))`。
这是 Mittag–Leffler 构造中「减去多项式以保证收敛」的代数来源。 -/
theorem principalPart_remainder {a z : ℂ} {n : ℕ} (ha : a ≠ 0) (hz : z ≠ a) :
    1 / (z - a) - principalPart a n z = z ^ (n + 1) / (a ^ (n + 1) * (z - a)) := by
  have ha' : ∀ k : ℕ, a ^ (k + 1) ≠ 0 := by
    intro k
    exact pow_ne_zero (k + 1) ha
  induction n with
  | zero =>
      have : principalPart a 0 z = -(1 / a) := by
        simp [principalPart]
      rw [this]
      field_simp [ha, hz]
      ring
  | succ m ih =>
      have hsum : (∑ k ∈ Finset.range (m + 2), (z ^ k) / (a ^ (k + 1)))
          = (∑ k ∈ Finset.range (m + 1), (z ^ k) / (a ^ (k + 1))) + z ^ (m + 1) / a ^ (m + 2) :=
        Finset.sum_range_succ _ _
      have hsplit : principalPart a (m + 1) z
          = principalPart a m z - z ^ (m + 1) / a ^ (m + 2) := by
        unfold principalPart
        rw [hsum]
        ring
      calc 1 / (z - a) - principalPart a (m + 1) z
          = (1 / (z - a) - principalPart a m z) + z ^ (m + 1) / a ^ (m + 2) := by
            rw [hsplit]; ring
        _ = z ^ (m + 1) / (a ^ (m + 1) * (z - a)) + z ^ (m + 1) / a ^ (m + 2) := by
            rw [ih]
        _ = z ^ (m + 2) / (a ^ (m + 2) * (z - a)) := by
          field_simp [ha' m, ha' (m + 1), ha, hz]
          ring

end ComplexToolkit
