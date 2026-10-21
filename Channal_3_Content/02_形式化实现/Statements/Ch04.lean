/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.SchwarzReflection
import ComplexToolkit.ParametricIntegral
import ComplexToolkit.Morera
import ComplexToolkit.CauchyHigher

/-!
# Statements/Ch04 —— 第 4 章　Cauchy 积分公式及其推论（S1 · statement-first）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch04

open Complex Metric Set Filter MeasureTheory
open scoped Interval

/-! ## 1. Cauchy 积分公式 -/

/-- **Cauchy 积分公式**：设 f 在包含闭圆盘 closedBall z₀ R 的开集上全纯，
z ∈ ball z₀ R。则 f(z) = (1 / 2πi) ∮_{∂D(z₀,R)} f(ζ) / (ζ - z) dζ。
Mathlib 依据：`Complex.circleIntegral_sub_inv_smul_of_differentiable_on_off_countable`。
`-- TODO: 核验 Mathlib 引理签名与参数顺序`。 -/
-- 2026-10-07 P2 对齐：与 Chapters 规范陈述一致（系数写法 `(1 : ℂ) / … → 1 / …`，elaboration 相同）
theorem cauchy_integral_formula
    (f : ℂ → ℂ) (z₀ z : ℂ) {R : ℝ} (hR : 0 < R) (hz : z ∈ ball z₀ R)
    (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ ζ ∈ closedBall z₀ R \ s, DifferentiableAt ℂ f ζ)
    (hc : ContinuousOn f (closedBall z₀ R)) :
    f z = (1 / (2 * Real.pi * I)) • ∮ ζ in C(z₀, R), f ζ / (ζ - z) := by
  have h := Complex.circleIntegral_div_sub_of_differentiable_on_off_countable hs hz hc
    (fun x hx => hd x ⟨Metric.ball_subset_closedBall hx.1, hx.2⟩)
  rw [h, smul_eq_mul, one_div, ← mul_assoc, inv_mul_cancel₀ Complex.two_pi_I_ne_zero, one_mul]

/-! ## 2. 高阶导数公式 -/

/-- **高阶导数公式**：f⁽ⁿ⁾(z) = n! / 2πi ∮ f(ζ) / (ζ - z)ⁿ⁺¹ dζ。
依据：对 circleIntegral 的整数幂核使用含参求导，归纳得 n! 系数。
完整实现见 `ComplexToolkit.CauchyHigher`。 -/
theorem higher_deriv_formula
    (f : ℂ → ℂ) (z₀ z : ℂ) {R : ℝ} (hR : 0 < R) (hz : z ∈ ball z₀ R) (n : ℕ)
    (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ ζ ∈ closedBall z₀ R \ s, DifferentiableAt ℂ f ζ)
    (hc : ContinuousOn f (closedBall z₀ R)) :
    iteratedDeriv n f z = ((Nat.factorial n : ℂ) / (2 * Real.pi * I)) • ∮ ζ in C(z₀, R), f ζ / (ζ - z) ^ (n + 1) := by
  exact ComplexToolkit.higher_deriv_formula f z₀ z hR hz n s hs hd hc

/-! ## 3. Cauchy 估计 -/

/-- **Cauchy 估计**：|f⁽ⁿ⁾(z₀)| ≤ n! M / Rⁿ。
Mathlib 依据：`Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le`。
`-- TODO: 核验 Mathlib 引理签名（iteratedDeriv vs deriv 迭代）`。 -/
theorem cauchy_estimate
    (f : ℂ → ℂ) (z₀ : ℂ) {R M : ℝ} (hR : 0 < R)
    (hd : DifferentiableOn ℂ f (closedBall z₀ R))
    (hbound : ∀ z ∈ sphere z₀ R, ‖f z‖ ≤ M) (n : ℕ) :
    ‖iteratedDeriv n f z₀‖ ≤ Nat.factorial n * M / R ^ n := by
  exact Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le n hR
    (hd.diffContOnCl_ball subset_rfl) hbound

/-! ## 4. Liouville 定理 -/

/-- **Liouville 定理**：有界整函数是常数。
Mathlib 依据：`Differentiable.apply_eq_apply_of_bounded`。 -/
theorem liouville
    (f : ℂ → ℂ) (hf : Differentiable ℂ f)
    (hbdd : ∃ M, ∀ z, ‖f z‖ ≤ M) :
    ∃ c, ∀ z, f z = c := by
  obtain ⟨M, hM⟩ := hbdd
  exact Differentiable.exists_const_forall_eq_of_bounded hf
    (isBounded_iff_forall_norm_le.2 ⟨M, Set.forall_mem_range.2 fun z => hM z⟩)

/-! ## 5. 代数基本定理 -/

/-- **代数基本定理**：非常数复系数多项式在 ℂ 中至少有一个零点。
证明依赖 Liouville 定理（反证法 + 1/P 有界）。 -/
-- 2026-10-07 P2 对齐：与 Chapters 规范陈述一致
-- （多项式载体由 `ℕ → ℂ + Finset.sum (Finset.range)` 改为 `Fin (n+1) → ℂ + ∑ i : Fin (n+1)`，
--   首项系数相应取 `a ⟨n, by omega⟩`；数学内容不变，仅统一形式化载体）
theorem fundamental_theorem_algebra
    {n : ℕ} (hn : 0 < n) (a : Fin (n + 1) → ℂ) (ha : a ⟨n, by omega⟩ ≠ 0) :
    ∃ z : ℂ, (∑ i : Fin (n + 1), a i * z ^ (i : ℕ)) = 0 := by
  let p : Polynomial ℂ := ∑ i : Fin (n + 1), Polynomial.monomial (i : ℕ) (a i)
  have heval : ∀ z, p.eval z = ∑ i : Fin (n + 1), a i * z ^ (i : ℕ) := by
    intro z
    simp only [p, Polynomial.eval_finsetSum, Polynomial.eval_monomial]
  have hcoeff : p.coeff n = a ⟨n, by omega⟩ := by
    simp only [p, Polynomial.finsetSum_coeff]
    rw [Finset.sum_eq_single (⟨n, by omega⟩ : Fin (n + 1))]
    · exact Polynomial.coeff_monomial_same n (a ⟨n, by omega⟩)
    · intro b _ hb
      have hbn : (b : ℕ) ≠ n := fun h => hb (Fin.ext h)
      simp [Polynomial.coeff_monomial, hbn]
    · intro h; exact absurd (Finset.mem_univ _) h
  have hcoeff_ne : p.coeff n ≠ 0 := by rw [hcoeff]; exact ha
  have hle : p.natDegree ≤ n := by
    simp only [p]
    exact Polynomial.natDegree_sum_le_of_forall_le
      (Finset.univ)
      (fun i : Fin (n + 1) => Polynomial.monomial (i : ℕ) (a i))
      (fun i _ => (Polynomial.natDegree_monomial_le (a i)).trans (Nat.lt_succ_iff.mp i.isLt))
  have hnat : p.natDegree = n := Polynomial.natDegree_eq_of_le_of_coeff_ne_zero hle hcoeff_ne
  have hpne : p ≠ 0 := by intro h; rw [h] at hcoeff_ne; simp at hcoeff_ne
  have hdeg : 0 < p.degree := by
    rw [Polynomial.degree_eq_natDegree hpne, hnat]
    exact_mod_cast hn
  obtain ⟨z, hz⟩ := Complex.exists_root hdeg
  exact ⟨z, by rw [← heval z]; exact hz⟩

/-! ## 6. 最大模原理 -/

/-- **最大模原理**：非常数全纯函数的模在区域内没有局部最大值。
等价表述：闭圆盘上的最大值在边界上。
Mathlib 依据：`Complex.norm_le_of_forall_mem_frontier_norm_le`。 -/
theorem maximum_modulus
    (f : ℂ → ℂ) (z₀ : ℂ) {R : ℝ} (hR : 0 ≤ R)
    (hd : DifferentiableOn ℂ f (closedBall z₀ R)) :
    ‖f z₀‖ ≤ ⨆ (z ∈ sphere z₀ R), ‖f z‖ := by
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

/-- **最大模原理（区域版）**：设 f 在区域 Ω 上全纯，
若存在 z₀ ∈ Ω 使 ‖f z₀‖ ≥ ‖f z‖ 对所有 z ∈ Ω 成立，则 f 在 Ω 上是常数。 -/
theorem maximum_modulus_region
    (f : ℂ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω) (hconn : IsConnected Ω)
    (hd : DifferentiableOn ℂ f Ω) {z₀ : ℂ} (hz₀ : z₀ ∈ Ω)
    (hmax : ∀ z ∈ Ω, ‖f z‖ ≤ ‖f z₀‖) :
    ∃ c, ∀ z ∈ Ω, f z = c := by
  have hmax' : IsMaxOn (fun z => ‖f z‖) Ω z₀ := hmax
  have h := Complex.eqOn_of_isPreconnected_of_isMaxOn_norm (E := ℂ) (F := ℂ)
    hconn.isPreconnected hΩ hd hz₀ hmax'
  exact ⟨f z₀, fun z hz => h hz⟩

/-! ## 7. Morera 定理 -/

/-- **Morera 定理**：连续函数若在区域内每个矩形的围道上积分为零，则全纯。
桥接 `ComplexToolkit.morera_rectangle`（其内部桥接 Mathlib 的 Morera，
`Complex.isConservativeOn_and_continuousOn_iff_isDifferentiableOn`）。 -/
theorem morera
    (f : ℂ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (hcont : ContinuousOn f Ω)
    (hint : ∀ z w : ℂ, ComplexToolkit.rectangle z w ⊆ Ω →
      ComplexToolkit.boundaryRectIntegral f z w = 0) :
    DifferentiableOn ℂ f Ω := by
  exact ComplexToolkit.morera_rectangle Ω hΩ f hcont hint

/-! ## 8. 一致收敛保持全纯性 -/

/-- **一致收敛保持全纯性**：全纯函数列在紧致一致收敛下的极限仍全纯。
`-- 已形式化`：完整证明需 Morera + 一致收敛积分交换。 -/
theorem uniform_convergence_holomorphic
    {f_seq : ℕ → ℂ → ℂ} {f : ℂ → ℂ} (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (h_holo : ∀ n, DifferentiableOn ℂ (f_seq n) Ω)
    (h_unif : TendstoUniformlyOn f_seq f atTop Ω) :
    DifferentiableOn ℂ f Ω := by
  exact (h_unif.tendstoLocallyUniformlyOn).differentiableOn (Eventually.of_forall h_holo) hΩ

/-! ## 9. 含参积分的全纯性 -/

/-- **含参积分的全纯性**：满足控制收敛条件时，含参积分全纯。
`-- 已形式化`：完整证明需 Bochner 积分 + 控制收敛。 -/
-- 2026-10-07 P2 对齐：与 Chapters 规范陈述一致（volume 显式限定为 MeasureSpace.volume，同一测度）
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

/-- **Schwarz 反射原理（初步）**：关于实轴对称的区域上，
在实轴上取实值的全纯函数可延拓到整个区域。
`-- 已形式化`：完整证明需 Morera + 共轭的保调和性。 -/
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

/-! ## 11. 引理名核验（供 pin 环境 `exact?` / Loogle 使用） -/

-- Mathlib 桥接目标（应在 pin 版本中可 `#check` 通过）：
#check Complex.circleIntegral_sub_inv_smul_of_differentiable_on_off_countable
#check Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le
#check Differentiable.apply_eq_apply_of_bounded
#check Complex.norm_le_of_forall_mem_frontier_norm_le
-- #check ComplexToolkit.Morera.morera_rectangle  -- 自研 Morera 定理

end Ch04
