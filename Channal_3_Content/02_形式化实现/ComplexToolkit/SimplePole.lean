/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.Basic

/-!
# ComplexToolkit.SimplePole

简单和高阶极点留数计算（自研；参考 mathlib4 PR #29588）。

## 数学内容
设 f 在 z0 有 m 阶极点，g = (z - z0)^m * f 在 z0 全纯，则
Res(f, z0) = 1/(m-1)! * g^{(m-1)}(z0)。
特别地，m = 1 时 Res(f, z0) = g(z0) = lim_{z->z0} (z - z0) f(z)。

## 状态
2026-10-10 T段：`residue` 由 `ComplexToolkit.Hole` 占位实体化为
**半径趋于 0 的圆周积分极限**（局部定义，与 Laurent a₋₁ 系数一致）；
`residue_simplePole` / `residue_pole_order` 均已真证闭合（#print axioms 仅标准三件套）。
-/

namespace ComplexToolkit

open Complex Metric Filter

/-- 留数 `Res(f, z0)`：以半径趋于 0 的圆周积分极限定义
`Res(f, z0) = lim_{ε→0⁺} (2πi)⁻¹ ∮_{|z-z0|=ε} f(z) dz`。
这是**局部**定义（仅依赖 f 在 z0 附近的行为），与 Laurent 展开的 a₋₁ 系数一致。 -/
noncomputable def residue (f : ℂ → ℂ) (z0 : ℂ) : ℂ :=
  limUnder (nhdsWithin (0 : ℝ) (Set.Ioi 0)) fun ε => (2 * Real.pi * I)⁻¹ * ∮ z in C(z0, ε), f z

/-- 简单极点留数公式：Res(f, z0) = lim_{z->z0} (z - z0) f(z)。
由 Cauchy 积分公式 `∮ (z-z0)⁻¹ = 2πi` 沿半径趋于 0 的圆周取极限得到。 -/
theorem residue_simplePole
    (f : ℂ → ℂ) (z0 r : ℂ)
    (hf : ∀ᶠ z in nhdsWithin z0 {z | z ≠ z0}, f z = r / (z - z0)) :
    residue f z0 = r := by
  rw [residue]
  apply Tendsto.limUnder_eq
  have h2pi : (2 * Real.pi * I : ℂ) ≠ 0 := by
    simp [Real.pi_ne_zero, I_ne_zero]
  rw [eventually_nhdsWithin_iff] at hf
  rw [Metric.eventually_nhds_iff] at hf
  obtain ⟨δ, hδpos, hδ⟩ := hf
  refine Filter.Tendsto.congr' ?_ tendsto_const_nhds
  change ∀ᶠ ε in nhdsWithin (0 : ℝ) (Set.Ioi 0),
    r = (2 * Real.pi * I)⁻¹ * ∮ z in C(z0, ε), f z
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
  refine ⟨δ, hδpos, fun ε hεd hεpos => ?_⟩
  rw [Set.mem_Ioi] at hεpos
  have hεlt : ε < δ := by
    rw [Real.dist_eq, sub_zero, abs_of_pos hεpos] at hεd; exact hεd
  have hEq : (2 * Real.pi * I)⁻¹ * ∮ z in C(z0, ε), f z = r := by
    have hcongr : (∮ z in C(z0, ε), f z) = ∮ z in C(z0, ε), r / (z - z0) := by
      apply circleIntegral.integral_congr hεpos.le
      intro z hz
      have hzd : dist z z0 = ε := Metric.mem_sphere.mp hz
      have hzne : z ≠ z0 := by
        rintro rfl; rw [dist_self] at hzd; linarith
      have hdist : dist z z0 < δ := by rw [hzd]; exact hεlt
      exact hδ hdist hzne
    rw [hcongr]
    have hcauchy : (∮ z in C(z0, ε), r / (z - z0)) = 2 * Real.pi * I * r := by
      have := circleIntegral_sub_inv_smul_of_differentiable_on_off_countable (c := z0) (w := z0)
        (R := ε) (f := fun _ : ℂ => r) (s := ∅) Set.countable_empty
        (Metric.mem_ball_self hεpos) continuousOn_const
        (fun x _ => differentiableAt_const r)
      simpa [smul_eq_mul, div_eq_inv_mul, mul_comm] using this
    rw [hcauchy, ← mul_assoc, inv_mul_cancel₀ h2pi, one_mul]
  exact hEq.symm

/-- m 阶极点留数公式（高阶导数版）：
若 `f = g/(z-z0)^m`（g 在 z0 全纯），则 `Res(f, z0) = g^{(m-1)}(z0)/(m-1)!`。
由 Cauchy 高阶导数积分公式 `∮ (z-z0)^{-m} g = 2πi/(m-1)! · g^{(m-1)}(z0)` 取极限得到。 -/
theorem residue_pole_order
    (f g : ℂ → ℂ) (z0 : ℂ) (m : ℕ) (hm : 1 ≤ m)
    (hg : AnalyticAt ℂ g z0)
    (hf : ∀ᶠ z in nhdsWithin z0 {z | z ≠ z0}, f z = g z / (z - z0) ^ m) :
    residue f z0 = (iteratedDeriv (m - 1) g z0) / (Nat.factorial (m - 1) : ℂ) := by
  rw [residue]
  apply Tendsto.limUnder_eq
  have h2pi : (2 * Real.pi * I : ℂ) ≠ 0 := by
    simp [Real.pi_ne_zero, I_ne_zero]
  rw [eventually_nhdsWithin_iff] at hf
  rw [Metric.eventually_nhds_iff] at hf
  obtain ⟨δ, hδpos, hδ⟩ := hf
  have hg_ev : ∀ᶠ z in nhds z0, DifferentiableAt ℂ g z :=
    (analyticAt_iff_eventually_differentiableAt).mp hg
  rw [Metric.eventually_nhds_iff] at hg_ev
  obtain ⟨δg, hδgpos, hδg⟩ := hg_ev
  refine Filter.Tendsto.congr' ?_ tendsto_const_nhds
  change ∀ᶠ ε in nhdsWithin (0 : ℝ) (Set.Ioi 0),
    (iteratedDeriv (m - 1) g z0) / (Nat.factorial (m - 1) : ℂ)
      = (2 * Real.pi * I)⁻¹ * ∮ z in C(z0, ε), f z
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
  refine ⟨min δ δg, lt_min hδpos hδgpos, fun ε hεd hεpos => ?_⟩
  rw [Set.mem_Ioi] at hεpos
  have hεd' : ε < min δ δg := by
    rw [Real.dist_eq, sub_zero, abs_of_pos hεpos] at hεd; exact hεd
  have hεδ : ε < δ := lt_of_lt_of_le hεd' (min_le_left _ _)
  have hεδg : ε < δg := lt_of_lt_of_le hεd' (min_le_right _ _)
  have hEq : (2 * Real.pi * I)⁻¹ * ∮ z in C(z0, ε), f z
      = (iteratedDeriv (m - 1) g z0) / (Nat.factorial (m - 1) : ℂ) := by
    have hcongr : (∮ z in C(z0, ε), f z) = ∮ z in C(z0, ε), g z / (z - z0) ^ m := by
      apply circleIntegral.integral_congr hεpos.le
      intro z hz
      have hzd : dist z z0 = ε := Metric.mem_sphere.mp hz
      have hzne : z ≠ z0 := by
        rintro rfl; rw [dist_self] at hzd; linarith
      have hdist : dist z z0 < δ := by rw [hzd]; exact hεδ
      exact hδ hdist hzne
    rw [hcongr]
    have hcauchy : (∮ z in C(z0, ε), g z / (z - z0) ^ m)
        = 2 * Real.pi * I / (Nat.factorial (m - 1) : ℂ) * iteratedDeriv (m - 1) g z0 := by
      have hdiffOn : DifferentiableOn ℂ g (closedBall z0 ε) :=
        fun z hz => (hδg (lt_of_le_of_lt (Metric.mem_closedBall.mp hz) hεδg)).differentiableWithinAt
      have hcont : ContinuousOn g (closedBall z0 ε) := hdiffOn.continuousOn
      have hd : ∀ z ∈ ball z0 ε \ (∅ : Set ℂ), DifferentiableAt ℂ g z := by
        intro z hz; exact hδg (lt_of_lt_of_le (Metric.mem_ball.mp hz.1) hεδg.le)
      have := circleIntegral_one_div_sub_center_pow_smul_of_differentiable_on_off_countable
        (c := z0) (f := g) (s := ∅) hεpos (m - 1) Set.countable_empty hcont hd
      rw [Nat.sub_add_cancel hm] at this
      simpa [smul_eq_mul, div_eq_mul_inv, mul_comm, mul_left_comm, mul_assoc] using this
    rw [hcauchy]
    field_simp
  exact hEq.symm

/-! ## 主部拆分铺垫（自研攻坚 S4）

`m` 阶极点的主部系数来自 Taylor 多项式 `T = Σ_{j<m} (j!)⁻¹·g^{(j)}(z0)·(z-z0)^j`；
其 `i` 阶导数在 `z0` 处的求值需要单项式 `i` 阶导数公式。 -/

/-- **单项式 i 阶导数（函数等式，i ≤ j）**：
`d^i/dz^i (z-y)^j = (j!/(j-i)!) · (z-y)^{j-i}`。
特别地 `i = j` 时给出 `j!`，`i < j` 时在 `z = y` 处为零——Taylor 多项式
`T^{(i)}(z0) = g^{(i)}(z0)（i < m）` 的求值核心件。 -/
theorem iteratedDeriv_pow_sub_const_eq (j : ℕ) (y : ℂ) :
    ∀ i : ℕ, i ≤ j →
      iteratedDeriv i (fun z : ℂ => (z - y : ℂ) ^ j)
        = fun z : ℂ => (((Nat.factorial j / Nat.factorial (j - i) : ℕ) : ℂ)) * (z - y) ^ (j - i) := by
  intro i
  induction i with
  | zero =>
    intro _
    have h1 : ((Nat.factorial j / Nat.factorial (j - 0) : ℕ) : ℂ) = 1 := by
      have hz : Nat.factorial (j - 0) = Nat.factorial j := by simp
      rw [hz]
      exact Nat.cast_eq_one.mpr (Nat.div_self (Nat.factorial_pos j))
    rw [iteratedDeriv_zero, h1]
    simp only [one_mul, Nat.sub_zero]
  | succ i IH =>
    intro hij
    have hid : i ≤ j - 1 := by omega
    have hIH := IH (by omega : i ≤ j)
    have hge : (j - i : ℕ) ≥ 1 := by omega
    set c := ((Nat.factorial j / Nat.factorial (j - i) : ℕ) : ℂ) with hc
    have hderiv : ∀ p : ℂ, HasDerivAt (fun z : ℂ => c * (z - y) ^ (j - i))
        (c * (((j - i : ℕ) : ℂ) * (p - y) ^ (j - i - 1))) p := by
      intro p
      have hsub : HasDerivAt (fun z : ℂ => z - y) 1 p := (hasDerivAt_id p).sub_const y
      have hpow := hsub.fun_pow (j - i)
      simpa [pow_succ] using hpow.const_mul c
    have hfun : iteratedDeriv (i + 1) (fun z : ℂ => (z - y) ^ j)
        = fun z : ℂ => c * (((j - i : ℕ) : ℂ) * (z - y) ^ (j - i - 1)) := by
      rw [iteratedDeriv_succ, hIH]
      funext p
      exact (hderiv p).deriv
    have hfact : c * ((j - i : ℕ) : ℂ) = ((Nat.factorial j / Nat.factorial (j - i - 1) : ℕ) : ℂ) := by
      rw [hc]
      set d := j - i with hdd
      have hdvd : Nat.factorial d * (Nat.factorial j / Nat.factorial d) = Nat.factorial j :=
        Nat.mul_div_cancel' (Nat.factorial_dvd_factorial (by omega : d ≤ j))
      have hde : Nat.factorial d = d * Nat.factorial (d - 1) := by
        rw [show d = (d - 1) + 1 from by omega, Nat.factorial_succ]; simp
      have hkey : Nat.factorial j = (d * (Nat.factorial j / Nat.factorial d)) * (d - 1).factorial := by
        rw [Nat.mul_right_comm, ← hde, hdvd]
      have hdiv : Nat.factorial j / Nat.factorial (d - 1) = d * (Nat.factorial j / Nat.factorial d) :=
        Nat.div_eq_of_eq_mul_left (Nat.factorial_pos (d - 1)) hkey
      rw [hdiv, Nat.cast_mul, mul_comm]
    rw [hfun]
    funext z
    rw [show (j - (i + 1) : ℕ) = j - i - 1 from by omega, ← mul_assoc, hfact]

end ComplexToolkit
