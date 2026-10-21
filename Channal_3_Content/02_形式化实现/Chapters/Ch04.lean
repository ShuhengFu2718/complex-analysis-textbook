/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.SchwarzReflection
import ComplexToolkit.ParametricIntegral
import ComplexToolkit
import ComplexToolkit.Morera
import Statements.Ch04

/-!
# Chapters/Ch04 —— 第 4 章　Cauchy 积分公式及其推论（S2 · 规范证明）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch04Proof

open Complex Metric Set Filter MeasureTheory
open scoped Interval

/-! ## 1. Cauchy 积分公式 -/

/-- Cauchy 积分公式：见正文定理 4.1。
证明骨架：挖洞圆环 → Cauchy 定理 → 误差项趋于零。
Mathlib 桥接：`Complex.circleIntegral_sub_inv_smul_of_differentiable_on_off_countable`。
`-- TODO: 核验 Mathlib 引理签名（参数顺序、• vs *）`。 -/
theorem cauchy_integral_formula
    (f : ℂ → ℂ) (z₀ z : ℂ) {R : ℝ} (hR : 0 < R) (hz : z ∈ ball z₀ R)
    (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ ζ ∈ closedBall z₀ R \ s, DifferentiableAt ℂ f ζ)
    (hc : ContinuousOn f (closedBall z₀ R)) :
    f z = (1 / (2 * Real.pi * I)) • ∮ ζ in C(z₀, R), f ζ / (ζ - z) := by
  -- @step:ch04-cauchy-formula-01 挖洞圆环：用 Cauchy 定理把外圆积分转移到内圆
  -- 桥接 Mathlib 的 Cauchy 积分公式（div 形式）
  -- TODO: 已核验 Mathlib 引理 `Complex.circleIntegral_div_sub_of_differentiable_on_off_countable`
  have h := Complex.circleIntegral_div_sub_of_differentiable_on_off_countable hs hz hc
    (fun x hx => hd x ⟨Metric.ball_subset_closedBall hx.1, hx.2⟩)
  -- @step:ch04-cauchy-formula-02 解出 f(z)
  rw [h, smul_eq_mul, one_div, ← mul_assoc, inv_mul_cancel₀ Complex.two_pi_I_ne_zero, one_mul]

/-! ## 2. 高阶导数公式 -/

/-- 高阶导数公式：见正文定理 4.2。
由 Cauchy 积分公式含参求导得到。
实现见 `ComplexToolkit.CauchyHigher`，保持任意内点版本。 -/
theorem higher_deriv_formula
    (f : ℂ → ℂ) (z₀ z : ℂ) {R : ℝ} (hR : 0 < R) (hz : z ∈ ball z₀ R) (n : ℕ)
    (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ ζ ∈ closedBall z₀ R \ s, DifferentiableAt ℂ f ζ)
    (hc : ContinuousOn f (closedBall z₀ R)) :
    iteratedDeriv n f z = ((Nat.factorial n : ℂ) / (2 * Real.pi * I)) • ∮ ζ in C(z₀, R), f ζ / (ζ - z) ^ (n + 1) := by
  -- @step:ch04-higher-deriv-03 对 Cauchy 公式关于 z 求 n 阶导数
  -- 用含参积分求导定理（一致收敛保证积分号内求导合法）
  exact ComplexToolkit.higher_deriv_formula f z₀ z hR hz n s hs hd hc

/-! ## 3. Cauchy 估计 -/

/-- Cauchy 估计：见正文定理 4.3。
Mathlib 桥接：`Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le`。 -/
theorem cauchy_estimate
    (f : ℂ → ℂ) (z₀ : ℂ) {R M : ℝ} (hR : 0 < R)
    (hd : DifferentiableOn ℂ f (closedBall z₀ R))
    (hbound : ∀ z ∈ sphere z₀ R, ‖f z‖ ≤ M) (n : ℕ) :
    ‖iteratedDeriv n f z₀‖ ≤ Nat.factorial n * M / R ^ n := by
  -- @step:ch04-cauchy-estimate-07 用高阶导数公式 + ML 不等式
  -- 桥接 Mathlib 的 Cauchy 估计（DiffContOnCl 版本）
  exact Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le n hR
    (hd.diffContOnCl_ball subset_rfl) hbound

/-! ## 4. Liouville 定理 -/

/-- Liouville 定理：见正文定理 4.4。
Mathlib 桥接：`Differentiable.exists_const_forall_eq_of_bounded`。 -/
theorem liouville
    (f : ℂ → ℂ) (hf : Differentiable ℂ f)
    (hbdd : ∃ M, ∀ z, ‖f z‖ ≤ M) :
    ∃ c, ∀ z, f z = c := by
  -- @step:ch04-liouville-04 有界整函数是常数
  -- 桥接 Mathlib 的 Liouville 定理
  obtain ⟨M, hM⟩ := hbdd
  exact Differentiable.exists_const_forall_eq_of_bounded hf
    (isBounded_iff_forall_norm_le.2 ⟨M, Set.forall_mem_range.2 fun z => hM z⟩)

/-! ## 5. 代数基本定理 -/

/-- 代数基本定理：见正文定理 4.5。
证明：反证法 + Liouville。 -/
theorem fundamental_theorem_algebra
    {n : ℕ} (hn : 0 < n) (a : Fin (n + 1) → ℂ) (ha : a ⟨n, by omega⟩ ≠ 0) :
    ∃ z : ℂ, (∑ i : Fin (n + 1), a i * z ^ (i : ℕ)) = 0 := by
  -- @step:ch04-fta-05 反证法：假设无零点，1/P 是有界整函数，由 Liouville 得矛盾
  -- 复用 Statements/Ch04 已证实现（Polynomial 桥接 + Complex.exists_root）
  exact Ch04.fundamental_theorem_algebra hn a ha

/-! ## 6. 最大模原理 -/

/-- 最大模原理（圆盘版）：见正文定理 4.6。
Mathlib 桥接：`Complex.norm_le_of_forall_mem_frontier_norm_le`。 -/
theorem maximum_modulus
    (f : ℂ → ℂ) (z₀ : ℂ) {R : ℝ} (hR : 0 ≤ R)
    (hd : DifferentiableOn ℂ f (closedBall z₀ R)) :
    ‖f z₀‖ ≤ ⨆ (z ∈ sphere z₀ R), ‖f z‖ := by
  -- @step:ch04-max-mod-06 闭圆盘上的最大值在边界上
  have hd' : DiffContOnCl ℂ f (closedBall z₀ R) :=
    (show DifferentiableOn ℂ f (closure (closedBall z₀ R)) from by
      rw [isClosed_closedBall.closure_eq]; exact hd).diffContOnCl
  have hne : (sphere z₀ R).Nonempty := NormedSpace.sphere_nonempty.mpr hR
  obtain ⟨w, hw, hwmax⟩ := (isCompact_sphere z₀ R).exists_isMaxOn hne
    (hd.continuousOn.norm.mono sphere_subset_closedBall)
  have hle : ‖f z₀‖ ≤ ‖f w‖ :=
    Complex.norm_le_of_forall_mem_frontier_norm_le Metric.isBounded_closedBall hd'
      (fun z hz => hwmax (frontier_closedBall_subset_sphere hz))
      (subset_closure (mem_closedBall_self hR))
  have hbdd : BddAbove (Set.range fun i : sphere z₀ R => ‖f i‖) := by
    have hc : IsCompact ((fun z => ‖f z‖) '' sphere z₀ R) :=
      (isCompact_sphere z₀ R).image_of_continuousOn
        (hd.continuousOn.norm.mono sphere_subset_closedBall)
    simpa only [Set.image_eq_range] using hc.bddAbove
  have hf' : sSup (∅ : Set ℝ) ≤ ⨆ i : sphere z₀ R, ‖f i‖ := by
    rw [Real.sSup_empty]
    obtain ⟨i, hi⟩ := hne
    exact (norm_nonneg _).trans (le_ciSup hbdd ⟨i, hi⟩)
  calc ‖f z₀‖ ≤ ‖f w‖ := hle
    _ ≤ ⨆ (z ∈ sphere z₀ R), ‖f z‖ := by
        rw [← csSup_image (f := fun z => ‖f z‖) hbdd hf']
        refine le_csSup ?_ ⟨w, hw, rfl⟩
        simpa only [Set.image_eq_range] using hbdd

/-- 最大模原理（区域版）：见正文定理 4.6。
由圆盘版 + 连通性推出。 -/
theorem maximum_modulus_region
    (f : ℂ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω) (hconn : IsConnected Ω)
    (hd : DifferentiableOn ℂ f Ω) {z₀ : ℂ} (hz₀ : z₀ ∈ Ω)
    (hmax : ∀ z ∈ Ω, ‖f z‖ ≤ ‖f z₀‖) :
    ∃ c, ∀ z ∈ Ω, f z = c := by
  -- @step:ch04-max-mod-region-08 由圆盘版 + 连通性推出 f 为常数
  have hmax' : IsMaxOn (fun z => ‖f z‖) Ω z₀ := hmax
  have h := Complex.eqOn_of_isPreconnected_of_isMaxOn_norm (E := ℂ) (F := ℂ)
    hconn.isPreconnected hΩ hd hz₀ hmax'
  exact ⟨f z₀, fun z hz => h hz⟩

/-! ## 7. Morera 定理 -/

/-- Morera 定理：见正文定理 4.7。
桥接 `ComplexToolkit.Morera.morera_rectangle`（内部桥接 Mathlib Morera）。 -/
theorem morera
    (f : ℂ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (hcont : ContinuousOn f Ω)
    (hint : ∀ z w : ℂ, ComplexToolkit.rectangle z w ⊆ Ω →
      ComplexToolkit.boundaryRectIntegral f z w = 0) :
    DifferentiableOn ℂ f Ω := by
  -- @step:ch04-morera-09 由矩形围道积分为零推出原函数存在，再推出全纯
  exact ComplexToolkit.morera_rectangle Ω hΩ f hcont hint

/-! ## 8. 一致收敛保持全纯性 -/

/-- 一致收敛保持全纯性：见正文定理 4.8。
`已形式化`：完整证明需 Morera + 一致收敛积分交换。 -/
theorem uniform_convergence_holomorphic
    {f_seq : ℕ → ℂ → ℂ} {f : ℂ → ℂ} (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (h_holo : ∀ n, DifferentiableOn ℂ (f_seq n) Ω)
    (h_unif : TendstoUniformlyOn f_seq f atTop Ω) :
    DifferentiableOn ℂ f Ω := by
  -- @step:ch04-uniform-conv-10 用 Morera + 一致收敛下积分与极限交换
  exact (h_unif.tendstoLocallyUniformlyOn).differentiableOn (Eventually.of_forall h_holo) hΩ

/-! ## 9. 含参积分的全纯性 -/

/-- 含参积分的全纯性：见正文定理 4.9。
`已形式化`：完整证明需 Bochner 积分 + 控制收敛。 -/
theorem parametric_integral_holomorphic
    (f : ℂ → ℝ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (h_holo : ∀ x, Differentiable ℂ (fun z => f z x))
    (h_int : ∀ z, Integrable (f z) volume)
    (h_dom : ∃ g : ℝ → ℝ, Integrable g volume ∧
      ∀ z ∈ Ω, ∀ x, ‖f z x‖ ≤ g x) :
    DifferentiableOn ℂ (fun z => ∫ x, f z x) Ω := by
  -- @step:ch04-parametric-int-11
  exact ComplexToolkit.parametric_integral_holomorphic f Ω hΩ h_holo h_int h_dom

/-! ## 10. Schwarz 反射原理 -/

/-- Schwarz 反射原理：见正文定理 4.10。
`已形式化`：完整证明需 Morera + 共轭的保调和性。 -/
theorem schwarz_reflection
    (f : ℂ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (hsym : ∀ z ∈ Ω, star z ∈ Ω)
    (h_holo : DifferentiableOn ℂ f (Ω ∩ {z | 0 < z.im}))
    (h_cont : ContinuousOn f (Ω ∩ {z | 0 ≤ z.im}))
    (h_real : ∀ z ∈ Ω ∩ {z | z.im = 0}, (f z).im = 0) :
    ∃ F : ℂ → ℂ,
      (∀ z ∈ Ω ∩ {z | 0 ≤ z.im}, F z = f z) ∧
      (∀ z ∈ Ω ∩ {z | z.im < 0}, F z = star (f (star z))) ∧
      DifferentiableOn ℂ F Ω := by
  -- @step:ch04-schwarz-reflect-12 连续拼接、跨轴矩形分割与 Morera
  exact ComplexToolkit.schwarz_reflection f Ω hΩ hsym h_holo h_cont h_real

end Ch04Proof
