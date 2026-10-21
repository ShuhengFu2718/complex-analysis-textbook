import Mathlib

open Complex Metric Set Filter MeasureTheory
open scoped Topology BigOperators

namespace ComplexToolkit

/-- Termwise contour integration on a finite continuously differentiable parametrized curve. -/
theorem power_series_curve_integral
    {a : ℕ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hsum : ∀ z ∈ ball c R, Summable fun n => a n * (z - c) ^ n)
    {γ : ℝ → ℂ} (hγ : ContDiff ℝ 1 γ) {s t : ℝ}
    (hrange : ∀ x ∈ uIcc s t, γ x ∈ ball c R) :
    (∫ x in s..t, (∑' n, a n * (γ x - c) ^ n) * deriv γ x) =
      ∑' n, a n * ∫ x in s..t, (γ x - c) ^ n * deriv γ x := by
  have hcont : Continuous (fun x => ‖γ x - c‖) :=
    (hγ.continuous.sub continuous_const).norm
  obtain ⟨xmax, hxmax, hmax⟩ := isCompact_uIcc.exists_isMaxOn
    (nonempty_uIcc : (uIcc s t).Nonempty) hcont.continuousOn
  have hmR : ‖γ xmax - c‖ < R := mem_ball_iff_norm.mp (hrange xmax hxmax)
  obtain ⟨q, hmq, hqR⟩ := exists_between hmR
  have hq : 0 < q := (norm_nonneg _).trans_lt hmq
  have hbound : ∀ x ∈ uIcc s t, ‖γ x - c‖ ≤ q := by
    intro x hx
    exact (hmax hx).trans hmq.le
  have hdcont : Continuous (deriv γ) := hγ.continuous_deriv_one
  obtain ⟨dmax, hdmax, hdmaximal⟩ := isCompact_uIcc.exists_isMaxOn
    (nonempty_uIcc : (uIcc s t).Nonempty) hdcont.norm.continuousOn
  let C : ℝ := ‖deriv γ dmax‖
  have hC : 0 ≤ C := norm_nonneg _
  have hdbound : ∀ x ∈ uIcc s t, ‖deriv γ x‖ ≤ C := hdmaximal
  have habs : Summable (fun n => ‖a n‖ * q ^ n) := by
    have hz : c + (q : ℂ) ∈ ball c R := by
      simpa [mem_ball_iff_norm, Complex.norm_real, abs_of_pos hq] using hqR
    have hs := (hsum (c + (q : ℂ)) hz).norm
    simpa only [add_sub_cancel_left, norm_mul, norm_pow,
      Complex.norm_real, Real.norm_eq_abs, abs_of_pos hq] using hs
  have hlim : HasSum
      (fun n => ∫ x in s..t, (a n * (γ x - c) ^ n) * deriv γ x)
      (∫ x in s..t, (∑' n, a n * (γ x - c) ^ n) * deriv γ x) := by
    apply intervalIntegral.hasSum_integral_of_dominated_convergence
      (fun n _ => (‖a n‖ * q ^ n) * C)
    · intro n
      exact ((continuous_const.mul ((hγ.continuous.sub continuous_const).pow n)).mul
        hdcont).aestronglyMeasurable
    · intro n
      filter_upwards [] with x hx
      rw [norm_mul, norm_mul, norm_pow]
      have hx' : x ∈ uIcc s t := uIoc_subset_uIcc hx
      exact mul_le_mul
        (mul_le_mul_of_nonneg_left (pow_le_pow_left₀ (norm_nonneg _) (hbound x hx') n)
          (norm_nonneg _)) (hdbound x hx') (norm_nonneg _) (mul_nonneg (norm_nonneg _) (pow_nonneg hq.le n))
    · exact Eventually.of_forall fun _ _ => habs.mul_right C
    · simpa only [tsum_mul_right] using
        (intervalIntegrable_const : IntervalIntegrable
          (fun _ : ℝ => (∑' n, ‖a n‖ * q ^ n) * C) volume s t)
    · refine Eventually.of_forall fun x hx => ?_
      exact (hsum (γ x) (hrange x (uIoc_subset_uIcc hx))).hasSum.mul_right (deriv γ x)
  rw [← hlim.tsum_eq]
  apply tsum_congr
  intro n
  simpa only [mul_assoc] using
    intervalIntegral.integral_const_mul (a n)
      (fun x => (γ x - c) ^ n * deriv γ x)

end ComplexToolkit
