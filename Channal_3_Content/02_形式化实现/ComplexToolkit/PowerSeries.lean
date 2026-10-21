import Mathlib

open Complex Metric Set Filter
open scoped Topology BigOperators NNReal ENNReal

namespace ComplexToolkit

set_option maxHeartbeats 1000000
set_option backward.isDefEq.respectTransparency false

theorem power_series_on_smaller_ball
    {a : ℕ → ℂ} {c : ℂ} {R q : ℝ} (hq : 0 < q) (hqR : q < R)
    (hsum : ∀ z ∈ ball c R, Summable fun n => a n * (z - c) ^ n) :
    HasFPowerSeriesOnBall (fun z => ∑' n, a n * (z - c) ^ n)
      (FormalMultilinearSeries.ofScalars ℂ a) c (ENNReal.ofReal q) := by
  let p := FormalMultilinearSeries.ofScalars ℂ a
  have hs : Summable (fun n => a n * (q : ℂ) ^ n) := by
    have hz : c + (q : ℂ) ∈ ball c R := by
      simpa [mem_ball_iff_norm, Complex.norm_real, abs_of_pos hq] using hqR
    simpa only [add_sub_cancel_left] using hsum (c + (q : ℂ)) hz
  have hrad : ENNReal.ofReal q ≤ p.radius := by
    let qn : ℝ≥0 := NNReal.mk q hq.le
    have ht : Tendsto (fun n => ‖p n‖ * (qn : ℝ) ^ n) atTop (𝓝 0) := by
      simpa [p, qn, FormalMultilinearSeries.ofScalars_norm, norm_mul, norm_pow,
        Complex.norm_real, abs_of_pos hq] using hs.tendsto_atTop_zero.norm
    have hrad' := p.le_radius_of_tendsto ht
    rw [← ENNReal.ofReal_coe_nnreal] at hrad'
    simpa only [qn, NNReal.coe_mk] using hrad'
  refine ⟨hrad, ENNReal.ofReal_pos.mpr hq, ?_⟩
  intro z hz
  have hzq : ‖z‖ < q := by
    simpa only [Metric.mem_eball, edist_dist, dist_zero_right,
      ENNReal.ofReal_lt_ofReal_iff hq] using hz
  have hzc : c + z ∈ ball c R := by
    simpa only [mem_ball_iff_norm, add_sub_cancel_left] using hzq.trans hqR
  simpa only [FormalMultilinearSeries.ofScalars_apply_eq, smul_eq_mul,
    add_sub_cancel_left] using (hsum (c + z) hzc).hasSum

theorem power_series_analyticOnNhd
    {a : ℕ → ℂ} {c : ℂ} {R : ℝ}
    (hsum : ∀ z ∈ ball c R, Summable fun n => a n * (z - c) ^ n) :
    AnalyticOnNhd ℂ (fun z => ∑' n, a n * (z - c) ^ n) (ball c R) := by
  intro z hz
  obtain ⟨q, hzq, hqR⟩ := exists_between (mem_ball.mp hz)
  have hq : 0 < q := lt_of_le_of_lt dist_nonneg hzq
  apply (power_series_on_smaller_ball hq hqR hsum).analyticAt_of_mem
  simpa only [Metric.mem_eball, edist_dist,
    ENNReal.ofReal_lt_ofReal_iff hq] using hzq

theorem power_series_coefficients
    {a : ℕ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hsum : ∀ z ∈ ball c R, Summable fun n => a n * (z - c) ^ n) (n : ℕ) :
    a n = iteratedDeriv n (fun z => ∑' k, a k * (z - c) ^ k) c / n.factorial := by
  have hp := (power_series_on_smaller_ball (half_pos hR) (half_lt_self hR) hsum)
  have heq := hp.hasFPowerSeriesAt.eq_formalMultilinearSeries
    hp.analyticAt.hasFPowerSeriesAt
  have hc := congrArg (fun p : FormalMultilinearSeries ℂ ℂ ℂ => p.coeff n) heq
  simpa only [FormalMultilinearSeries.coeff_ofScalars] using hc

end ComplexToolkit


open Complex Filter
open scoped BigOperators

namespace ComplexToolkit.PowerSeriesSupport

set_option maxHeartbeats 10000

/-- Explicitly typed reindexing avoids inferring a function from its shifted lambda. -/
theorem hasSum_descFactorial_of_shifted
    {a : ℕ → ℂ} {c z value : ℂ} (k : ℕ)
    (htail : HasSum (fun n : ℕ => ((n + k).descFactorial k : ℂ) *
      a (n + k) * (z - c) ^ ((n + k) - k)) value) :
    HasSum (fun n : ℕ => (n.descFactorial k : ℂ) * a n * (z - c) ^ (n - k)) value := by
  have hsmall : (∑ n ∈ Finset.range k, (n.descFactorial k : ℂ) * a n *
      (z - c) ^ (n - k)) = 0 := by
    apply Finset.sum_eq_zero
    intro n hn
    simp only [Nat.descFactorial_eq_zero_iff_lt.mpr (Finset.mem_range.mp hn),
      Nat.cast_zero, zero_mul]
  have hall : HasSum
      (fun n : ℕ => (n.descFactorial k : ℂ) * a n * (z - c) ^ (n - k))
      (value + ∑ n ∈ Finset.range k, (n.descFactorial k : ℂ) * a n *
        (z - c) ^ (n - k)) :=
    (hasSum_nat_add_iff (f := fun n : ℕ => (n.descFactorial k : ℂ) * a n *
      (z - c) ^ (n - k)) k).mp htail
  simpa only [hsmall, add_zero] using hall

end ComplexToolkit.PowerSeriesSupport


open Complex Metric Set Filter
open scoped Topology BigOperators
namespace ComplexToolkit.PowerSeriesSupport
set_option maxHeartbeats 10000
set_option backward.isDefEq.respectTransparency false
/-- Derivative-series algebra with f as a parameter, avoiding expensive reduction of a tsum lambda. -/
theorem iteratedDeriv_analytic_diagnostic
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ}
    (hf : AnalyticOnNhd ℂ f (ball c R)) (k : ℕ) :
    AnalyticOnNhd ℂ (iteratedDeriv k f) (ball c R) := by
  rw [iteratedDeriv_eq_iterate]
  exact hf.iterated_deriv k

theorem iteratedDeriv_comp_diagnostic (f : ℂ → ℂ) (c : ℂ) (n k : ℕ) :
    iteratedDeriv n (iteratedDeriv k f) c = iteratedDeriv (n + k) f c := by
  rw [iteratedDeriv_eq_iterate, iteratedDeriv_eq_iterate,
    iteratedDeriv_eq_iterate, Function.iterate_add_apply]

theorem taylor_term_descFactorial_diagnostic
    {a : ℕ → ℂ} {f : ℂ → ℂ} {c z : ℂ}
    (hcoeff : ∀ n : ℕ, iteratedDeriv n f c = (n.factorial : ℂ) * a n)
    (n k : ℕ) :
    (n.factorial : ℂ)⁻¹ * (z - c) ^ n *
      iteratedDeriv n (iteratedDeriv k f) c =
    ((n + k).descFactorial k : ℂ) * a (n + k) * (z - c) ^ ((n + k) - k) := by
  rw [iteratedDeriv_comp_diagnostic f c n k, hcoeff]
  have hfac : (n.factorial : ℂ) * ((n + k).descFactorial k : ℂ) =
      ((n + k).factorial : ℂ) := by
    exact_mod_cast (by simpa using Nat.factorial_mul_descFactorial (Nat.le_add_left k n))
  rw [← hfac]
  simp only [Nat.add_sub_cancel]
  have hn : (n.factorial : ℂ) ≠ 0 := by exact_mod_cast n.factorial_ne_zero
  calc
    _ = ((n.factorial : ℂ)⁻¹ * (n.factorial : ℂ)) *
        (((n + k).descFactorial k : ℂ) * a (n + k) * (z - c) ^ n) := by ring
    _ = _ := by rw [inv_mul_cancel₀ hn, one_mul]


set_option maxHeartbeats 50000
/-- Full scalar derivative proof assembled from separately tested 10k helpers. -/
theorem derivative_expansion_scalar
    {a : ℕ → ℂ} {f : ℂ → ℂ} {c : ℂ} {R : ℝ}
    (hf : AnalyticOnNhd ℂ f (ball c R))
    (hcoeff : ∀ n : ℕ, iteratedDeriv n f c = (n.factorial : ℂ) * a n) :
    ∀ k : ℕ, ∀ z ∈ ball c R, iteratedDeriv k f z =
      ∑' n, (n.descFactorial k : ℂ) * a n * (z - c) ^ (n - k) := by
  intro k z hz
  have hk := iteratedDeriv_analytic_diagnostic hf k
  have ht : HasSum (fun n : ℕ =>
      (n.factorial : ℂ)⁻¹ * (z - c) ^ n * iteratedDeriv n (iteratedDeriv k f) c)
      (iteratedDeriv k f z) := by
    have hs := Complex.hasSum_taylorSeries_on_ball hk.differentiableOn hz
    apply hs.congr_fun
    intro n
    rw [smul_eq_mul, smul_eq_mul]
    ring
  have htail : HasSum (fun n : ℕ => ((n + k).descFactorial k : ℂ) *
      a (n + k) * (z - c) ^ ((n + k) - k)) (iteratedDeriv k f z) :=
    ht.congr_fun (fun n => (taylor_term_descFactorial_diagnostic hcoeff n k).symm)
  exact (hasSum_descFactorial_of_shifted k htail).tsum_eq.symm

end ComplexToolkit.PowerSeriesSupport

namespace ComplexToolkit
set_option maxHeartbeats 50000
set_option backward.isDefEq.respectTransparency false
/-- Corrected pointwise derivative formula, restricted to the convergence ball. -/
theorem power_series_analytic_local
    {a : ℕ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hsum : ∀ z ∈ ball c R, Summable fun n => a n * (z - c) ^ n) :
    DifferentiableOn ℂ (fun z => ∑' n, a n * (z - c) ^ n) (ball c R) ∧
    (∀ k : ℕ, ∀ z ∈ ball c R,
      iteratedDeriv k (fun z => ∑' n, a n * (z - c) ^ n) z =
        ∑' n, (n.descFactorial k : ℂ) * a n * (z - c) ^ (n - k)) := by
  have hf := power_series_analyticOnNhd hsum
  refine ⟨hf.differentiableOn, ComplexToolkit.PowerSeriesSupport.derivative_expansion_scalar hf ?_⟩
  intro n
  have h := power_series_coefficients hR hsum n
  have hn : (n.factorial : ℂ) ≠ 0 := by exact_mod_cast n.factorial_ne_zero
  exact (eq_div_iff hn).mp h |>.symm.trans (mul_comm _ _)
end ComplexToolkit