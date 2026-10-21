import Mathlib

/-!
Real integral calculations with no dependency on the unfinished residue theorem.
The trigonometric integral is the constant-function case of the Poisson formula.
-/

namespace ComplexToolkit

open Complex Metric MeasureTheory

theorem integral_inv_two_add_cos :
    ∫ θ in (0 : ℝ)..2 * Real.pi, (2 + Real.cos θ)⁻¹ =
      2 * Real.pi / Real.sqrt 3 := by
  let s : ℝ := Real.sqrt 3
  have hs : 0 ≤ s := Real.sqrt_nonneg 3
  have hs_sq : s ^ 2 = 3 := Real.sq_sqrt (by norm_num)
  have hs_one : 1 < s := by nlinarith
  have hs_two : s < 2 := by nlinarith
  let q : ℝ := s - 2
  have hq_neg : q < 0 := by dsimp [q]; linarith
  have hq_lower : -1 < q := by dsimp [q]; linarith
  have hq_mem : (q : ℂ) ∈ ball 0 1 := by
    simp only [mem_ball, dist_zero_right, Complex.norm_real, Real.norm_eq_abs,
      abs_of_neg hq_neg]
    linarith
  have hkernel : ∀ θ : ℝ,
      poissonKernel 0 (q : ℂ) (circleMap 0 1 θ) = s * (2 + Real.cos θ)⁻¹ := by
    intro θ
    have hden : ‖circleMap 0 1 θ - (q : ℂ)‖ ^ 2 =
        1 + q ^ 2 - 2 * q * Real.cos θ := by
      rw [← Complex.normSq_eq_norm_sq]
      simp [Complex.normSq, circleMap, Complex.exp_mul_I, Complex.cos_ofReal_re,
        Complex.sin_ofReal_re]
      nlinarith [Real.sin_sq_add_cos_sq θ]
    have hcos : 0 < 2 + Real.cos θ := by linarith [Real.neg_one_le_cos θ]
    have hden_ne : 1 + q ^ 2 - 2 * q * Real.cos θ ≠ 0 := by
      have hfactor : 1 + q ^ 2 - 2 * q * Real.cos θ = -2 * q * (2 + Real.cos θ) := by
        dsimp [q]
        nlinarith
      rw [hfactor]
      exact mul_ne_zero (mul_ne_zero (by norm_num) (ne_of_lt hq_neg)) (ne_of_gt hcos)
    simp only [poissonKernel, sub_zero, norm_circleMap_zero, abs_one, one_pow,
      Complex.norm_real, Real.norm_eq_abs, sq_abs, hden]
    rw [← div_eq_mul_inv]
    apply (div_eq_div_iff hden_ne (ne_of_gt hcos)).mpr
    dsimp [q]
    nlinarith
  have hconst : DiffContOnCl ℂ (fun _ : ℂ => (1 : ℂ)) (ball 0 1) :=
    ⟨differentiableOn_const 1, continuousOn_const⟩
  have havg := hconst.circleAverage_poissonKernel_smul hq_mem
  simp only [Real.circleAverage, Pi.smul_apply', hkernel, real_smul, mul_one,
    ← Complex.ofReal_mul, intervalIntegral.integral_ofReal] at havg
  have havg_real : (2 * Real.pi)⁻¹ *
      (∫ θ in (0 : ℝ)..2 * Real.pi, s * (2 + Real.cos θ)⁻¹) = 1 := by
    exact Complex.ofReal_injective (by simpa only [Complex.ofReal_mul, Complex.ofReal_one]
      using havg)
  rw [intervalIntegral.integral_const_mul] at havg_real
  have hpi : 2 * Real.pi ≠ 0 := mul_ne_zero (by norm_num) Real.pi_ne_zero
  have hs_ne : s ≠ 0 := ne_of_gt (lt_trans zero_lt_one hs_one)
  apply (eq_div_iff hs_ne).mpr
  have := (inv_mul_eq_iff_eq_mul₀ hpi).mp havg_real
  nlinarith

end ComplexToolkit
