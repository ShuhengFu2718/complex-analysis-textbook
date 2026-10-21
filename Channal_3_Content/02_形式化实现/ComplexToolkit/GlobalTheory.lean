import Mathlib
import ComplexToolkit.RectangleResidueCore
import ComplexToolkit.ZeroCount



set_option maxHeartbeats 200000
set_option backward.isDefEq.respectTransparency false


open Complex Metric Set Filter
open scoped Topology BigOperators NNReal ENNReal

namespace ComplexToolkit.GlobalPowerSupport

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

end ComplexToolkit.GlobalPowerSupport

set_option maxHeartbeats 1000000


open Complex Metric Set Filter
open scoped Topology


namespace ComplexToolkit.GlobalSeriesSupport

set_option maxHeartbeats 10000

theorem inverse_laurent_monomial (t : ℂ) (n : ℕ) :
    (t⁻¹) ^ (-(n + 1) : ℤ) = t ^ (n + 1) := by
  have he : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
  rw [inv_zpow', neg_neg, he, zpow_natCast]

end ComplexToolkit.GlobalSeriesSupport
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalSeriesSupport

theorem annulus_dslope_integral
    {f : ℂ → ℂ} {c z : ℂ} {r R u v : ℝ}
    (hr : 0 ≤ r) (hru : r < u) (huv : u ≤ v) (hvR : v < R)
    (hz : z ∈ {w | r < dist w c ∧ dist w c < R})
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) :
    circleIntegral (dslope f z) c v = circleIntegral (dslope f z) c u := by
  let A : Set ℂ := {w | r < dist w c ∧ dist w c < R}
  have hA : IsOpen A :=
    (isOpen_lt continuous_const (continuous_id.dist continuous_const)).inter
      (isOpen_lt (continuous_id.dist continuous_const) continuous_const)
  have hd : DifferentiableOn ℂ (dslope f z) A :=
    (Complex.differentiableOn_dslope (hA.mem_nhds hz)).mpr hf.differentiableOn
  have hsub : closedBall c v \ ball c u ⊆ A := by
    intro w hw
    have hwu : u ≤ dist w c := le_of_not_gt hw.2
    exact ⟨hru.trans_le hwu, (mem_closedBall.mp hw.1).trans_lt hvR⟩
  apply Complex.circleIntegral_eq_of_differentiable_on_annulus_off_countable
    (hr.trans_lt hru) huv Set.countable_empty
  · exact hd.continuousOn.mono hsub
  · intro w hw
    have hwA : w ∈ A := hsub ⟨(mem_ball.mp hw.1.1).le,
      fun hw' => hw.1.2 (mem_closedBall.mpr (mem_ball.mp hw').le)⟩
    exact hd.differentiableAt (hA.mem_nhds hwA)

/-- The inverse Cauchy kernel integrates to zero when its singularity is outside the disk. -/
theorem circleIntegral_sub_inv_of_exterior
    {c z : ℂ} {u : ℝ} (hu : 0 ≤ u) (hz : u < dist z c) :
    circleIntegral (fun w => (w - z)⁻¹) c u = 0 := by
  have hne : ∀ w ∈ closedBall c u, w ≠ z := by
    intro w hw heq
    subst w
    exact (not_le_of_gt hz) (mem_closedBall.mp hw)
  apply Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable hu
    Set.countable_empty
  · exact (continuousOn_id.sub continuousOn_const).inv₀
      (fun w hw => sub_ne_zero.mpr (hne w hw))
  · intro w hw
    exact (differentiableAt_id.sub_const z).inv
      (sub_ne_zero.mpr (hne w (ball_subset_closedBall hw.1)))

/-- Cauchy's representation on an annulus; the inner integral is subtracted. -/
theorem annulus_cauchy_formula
    {f : ℂ → ℂ} {c z : ℂ} {r R u v : ℝ}
    (hr : 0 ≤ r) (hru : r < u) (huz : u < dist z c)
    (hzv : dist z c < v) (hvR : v < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) :
    f z = (2 * Real.pi * I)⁻¹ *
      (circleIntegral (fun w => (w - z)⁻¹ * f w) c v -
       circleIntegral (fun w => (w - z)⁻¹ * f w) c u) := by
  have hu : 0 < u := hr.trans_lt hru
  have hv : 0 < v := hu.trans (huz.trans hzv)
  have hzA : z ∈ {w | r < dist w c ∧ dist w c < R} :=
    ⟨hru.trans huz, hzv.trans hvR⟩
  have hboundary (t : ℝ) (ht : 0 ≤ t) (hrt : r < t) (htR : t < R)
      (hne : z ∉ sphere c t) :
      circleIntegral (dslope f z) c t =
        circleIntegral (fun w => (w - z)⁻¹ * f w) c t -
        circleIntegral (fun w => (w - z)⁻¹) c t * f z := by
    have hs : sphere c t ⊆ {w | r < dist w c ∧ dist w c < R} := by
      intro w hw
      rw [mem_sphere] at hw
      exact ⟨by simpa only [hw] using hrt, by simpa only [hw] using htR⟩
    have hneq : ∀ w ∈ sphere c t, w ≠ z := by
      intro w hw h
      exact hne (h ▸ hw)
    have hk : ContinuousOn (fun w : ℂ => (w - z)⁻¹) (sphere c t) :=
      (continuousOn_id.sub continuousOn_const).inv₀
        (fun w hw => sub_ne_zero.mpr (hneq w hw))
    calc
      circleIntegral (dslope f z) c t =
          circleIntegral (fun w => (w - z)⁻¹ * f w - (w - z)⁻¹ * f z) c t := by
        apply circleIntegral.integral_congr ht
        intro w hw
        rw [dslope_of_ne f (hneq w hw), slope_def_module, smul_eq_mul, mul_sub]
      _ = circleIntegral (fun w => (w - z)⁻¹ * f w) c t -
          circleIntegral (fun w => (w - z)⁻¹ * f z) c t :=
        circleIntegral.integral_sub
          ((hk.mul (hf.continuousOn.mono hs)).circleIntegrable ht)
          ((hk.mul continuousOn_const).circleIntegrable ht)
      _ = _ := by
        simp only [← smul_eq_mul, circleIntegral.integral_smul_const]
  have hznotu : z ∉ sphere c u := by
    intro h
    exact (ne_of_gt huz) (mem_sphere.mp h)
  have hznotv : z ∉ sphere c v := by
    intro h
    exact (ne_of_lt hzv) (mem_sphere.mp h)
  have hd := annulus_dslope_integral hr hru (huz.trans hzv).le hvR hzA hf
  rw [hboundary v hv.le (hru.trans (huz.trans hzv)) hvR hznotv,
    hboundary u hu.le hru (huz.trans (hzv.trans hvR)) hznotu,
    circleIntegral.integral_sub_inv_of_mem_ball hzv,
    circleIntegral_sub_inv_of_exterior hu.le huz, zero_mul, sub_zero] at hd
  have hpi : (2 * Real.pi * I : ℂ) ≠ 0 := by
    exact mul_ne_zero (mul_ne_zero (by norm_num) (by exact_mod_cast Real.pi_ne_zero))
      Complex.I_ne_zero
  calc
    f z = (2 * Real.pi * I)⁻¹ * ((2 * Real.pi * I) * f z) := by
      rw [inv_mul_cancel_left₀ hpi]
    _ = _ := by
      congr 1
      linear_combination -hd

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set Filter MeasureTheory
open scoped Topology BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

/-- The inner Cauchy transform has a convergent series of negative powers outside its circle. -/
theorem hasSum_inner_cauchy_kernel
    {f : ℂ → ℂ} {c z : ℂ} {u : ℝ}
    (hu : 0 < u) (hf : CircleIntegrable f c u) (hz : u < ‖z - c‖) :
    HasSum
      (fun n : ℕ => circleIntegral
        (fun w => ((w - c) / (z - c)) ^ n * (z - c)⁻¹ * f w) c u)
      (circleIntegral (fun w => -(w - z)⁻¹ * f w) c u) := by
  have hd : 0 < ‖z - c‖ := hu.trans hz
  have hzne : z - c ≠ 0 := norm_pos_iff.mp hd
  have hq : u / ‖z - c‖ ∈ Ico (0 : ℝ) 1 :=
    ⟨div_nonneg hu.le hd.le, (div_lt_one hd).mpr hz⟩
  refine intervalIntegral.hasSum_integral_of_dominated_convergence
    (fun n θ => ‖f (circleMap c u θ)‖ * (u / ‖z - c‖) ^ n * (u / ‖z - c‖))
    (fun n => ?_) (fun n => ?_) ?_ ?_ ?_
  · simp only [deriv_circleMap]
    apply_rules [AEStronglyMeasurable.mul, hf.def'.1]
    all_goals exact Measurable.aestronglyMeasurable (by fun_prop)
  · filter_upwards [] with θ hθ
    simp only [smul_eq_mul, deriv_circleMap, norm_mul, norm_pow, norm_inv,
      norm_I, norm_div, circleMap_sub_center, norm_circleMap_zero, abs_of_pos hu]
    exact le_of_eq (by ring)
  · exact Eventually.of_forall fun θ _ =>
      ((summable_geometric_of_lt_one hq.1 hq.2).mul_left
        ‖f (circleMap c u θ)‖).mul_right _
  · simpa only [tsum_mul_right, tsum_mul_left, tsum_geometric_of_lt_one hq.1 hq.2]
      using (hf.norm.mul_continuousOn continuousOn_const).mul_continuousOn
        continuousOn_const
  · refine Eventually.of_forall fun θ _ => ?_
    have hgeom : ‖(circleMap c u θ - c) / (z - c)‖ < 1 := by
      simpa only [norm_div, circleMap_sub_center, norm_circleMap_zero, abs_of_pos hu]
        using hq.2
    have hs := ((hasSum_geometric_of_norm_lt_one hgeom).mul_right
      ((z - c)⁻¹ * f (circleMap c u θ))).mul_left (deriv (circleMap c u) θ)
    convert hs using 1
    · funext n
      simp only [smul_eq_mul]
      ring
    · simp only [smul_eq_mul]
      congr 1
      have he : (1 - (circleMap c u θ - c) / (z - c)) * (z - c) =
          -(circleMap c u θ - z) := by
        rw [sub_mul, one_mul, div_mul_cancel₀ _ hzne]
        ring
      have hk : (1 - (circleMap c u θ - c) / (z - c))⁻¹ *
          ((z - c)⁻¹ * f (circleMap c u θ)) =
            -(circleMap c u θ - z)⁻¹ * f (circleMap c u θ) := by
        calc
          _ = ((1 - (circleMap c u θ - c) / (z - c)) * (z - c))⁻¹ *
              f (circleMap c u θ) := by simp only [mul_inv_rev]; ring
          _ = _ := by rw [he, inv_neg]
      exact hk.symm

/-- Scalar coefficient form of the inner kernel expansion. -/
theorem hasSum_inner_cauchy_coefficients
    {f : ℂ → ℂ} {c z : ℂ} {u : ℝ}
    (hu : 0 < u) (hf : CircleIntegrable f c u) (hz : u < ‖z - c‖) :
    HasSum
      (fun n : ℕ =>
        (circleIntegral (fun w => (w - c) ^ n * f w) c u) *
          (z - c) ^ (-(n + 1) : ℤ))
      (circleIntegral (fun w => -(w - z)⁻¹ * f w) c u) := by
  apply (hasSum_inner_cauchy_kernel hu hf hz).congr_fun
  intro n
  symm
  simp only [div_eq_mul_inv, mul_pow]
  have hterm : (fun w => ((w - c) ^ n * (z - c)⁻¹ ^ n) * (z - c)⁻¹ * f w) =
      (fun w => ((z - c)⁻¹ ^ n * (z - c)⁻¹) * ((w - c) ^ n * f w)) := by
    funext w
    ring
  rw [hterm, circleIntegral.integral_const_mul]
  have hpow : (z - c)⁻¹ ^ n * (z - c)⁻¹ =
      (z - c) ^ (-(n + 1) : ℤ) := by
    have he : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
    simp only [zpow_neg, he, zpow_natCast, pow_succ, mul_inv_rev, inv_pow]
    ring
  rw [← hpow]
  ring

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set Filter
open scoped Topology

namespace ComplexToolkit.GlobalSeriesSupport

/-- Every Laurent coefficient integral is unchanged when its circle moves inside the annulus. -/
theorem laurent_circle_integral_independent
    {f : ℂ → ℂ} {c : ℂ} {r R u v : ℝ}
    (hr : 0 ≤ r) (hru : r < u) (hrv : r < v) (huR : u < R) (hvR : v < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) (n : ℤ) :
    circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c u =
      circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c v := by
  let A : Set ℂ := {w | r < dist w c ∧ dist w c < R}
  have hA : IsOpen A :=
    (isOpen_lt continuous_const (continuous_id.dist continuous_const)).inter
      (isOpen_lt (continuous_id.dist continuous_const) continuous_const)
  have hne : ∀ w ∈ A, w - c ≠ 0 := by
    intro w hw
    exact sub_ne_zero.mpr (dist_pos.mp (hr.trans_lt hw.1))
  have hd : DifferentiableOn ℂ (fun w => f w / (w - c) ^ (n + 1)) A := by
    intro w hw
    exact ((hf.differentiableOn.differentiableAt (hA.mem_nhds hw)).div
      ((differentiableAt_id.sub_const c).zpow (Or.inl (hne w hw)))
      (zpow_ne_zero _ (hne w hw))).differentiableWithinAt
  have hordered (s t : ℝ) (hrs : r < s) (hst : s ≤ t) (htR : t < R) :
      circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c t =
        circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c s := by
    have hsub : closedBall c t \ ball c s ⊆ A := by
      intro w hw
      exact ⟨hrs.trans_le (le_of_not_gt hw.2), (mem_closedBall.mp hw.1).trans_lt htR⟩
    apply Complex.circleIntegral_eq_of_differentiable_on_annulus_off_countable
      (hr.trans_lt hrs) hst Set.countable_empty
    · exact hd.continuousOn.mono hsub
    · intro w hw
      have hwA : w ∈ A := hsub ⟨(mem_ball.mp hw.1.1).le,
        fun hw' => hw.1.2 (mem_closedBall.mpr (mem_ball.mp hw').le)⟩
      exact hd.differentiableAt (hA.mem_nhds hwA)
  rcases le_total u v with huv | hvu
  · exact (hordered u v hru huv hvR).symm
  · exact hordered v u hrv hvu huR

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set Filter
open scoped Topology BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

theorem cauchyPowerSeries_scalar_term
    {f : ℂ → ℂ} {c w : ℂ} {v : ℝ} (n : ℕ) :
    (cauchyPowerSeries f c v n fun _ => w) =
      ((2 * Real.pi * I)⁻¹ *
        circleIntegral (fun ζ => f ζ / (ζ - c) ^ ((n : ℤ) + 1)) c v) * w ^ n := by
  rw [cauchyPowerSeries_apply]
  have hterm :
      (fun ζ => (w / (ζ - c)) ^ n • (ζ - c)⁻¹ • f ζ) =
      (fun ζ => w ^ n * (f ζ / (ζ - c) ^ ((n : ℤ) + 1))) := by
    funext ζ
    have he : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
    rw [he, zpow_natCast]
    simp only [div_eq_mul_inv, mul_pow, pow_succ, mul_inv_rev, inv_pow, smul_eq_mul]
    ring
  rw [hterm, circleIntegral.integral_const_mul]
  simp only [smul_eq_mul]
  ring

theorem hasSum_outer_cauchy_coefficients
    {f : ℂ → ℂ} {c z : ℂ} {v : ℝ}
    (hf : CircleIntegrable f c v) (hz : ‖z - c‖ < v) :
    HasSum
      (fun n : ℕ => ((2 * Real.pi * I)⁻¹ *
        circleIntegral (fun ζ => f ζ / (ζ - c) ^ ((n : ℤ) + 1)) c v) * (z - c) ^ n)
      ((2 * Real.pi * I)⁻¹ * circleIntegral (fun ζ => (ζ - z)⁻¹ * f ζ) c v) := by
  have hs := hasSum_cauchyPowerSeries_integral hf hz
  simp only [add_sub_cancel, smul_eq_mul] at hs
  exact hs.congr_fun (fun n => (cauchyPowerSeries_scalar_term n).symm)

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set Filter
open scoped Topology BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

/-- Laurent partial sums converge uniformly whenever the two coefficient tails have
summable norm majorants on a closed subannulus. -/
theorem laurent_uniform_of_summable_norm
    {a : ℤ → ℂ} {c : ℂ} {K : Set ℂ} {u v : ℝ}
    (hu : 0 < u) (hv : 0 ≤ v)
    (hK : ∀ z ∈ K, u ≤ ‖z - c‖ ∧ ‖z - c‖ ≤ v)
    (hpos : Summable (fun n : ℕ => ‖a n‖ * v ^ n))
    (hneg : Summable (fun n : ℕ => ‖a (-(n + 1))‖ * u⁻¹ ^ (n + 1))) :
    TendstoUniformlyOn
      (fun N z => (∑ n ∈ Finset.range N, a n * (z - c) ^ n) +
        ∑ n ∈ Finset.range N, a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ))
      (fun z => ∑' n : ℕ, (a n * (z - c) ^ n +
        a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ))) atTop K := by
  have hnorm : ∀ n : ℕ, ∀ z ∈ K,
      ‖a n * (z - c) ^ n + a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)‖ ≤
        ‖a n‖ * v ^ n + ‖a (-(n + 1))‖ * u⁻¹ ^ (n + 1) := by
    intro n z hz
    have hd : 0 < ‖z - c‖ := hu.trans_le (hK z hz).1
    have hinv : ‖z - c‖⁻¹ ≤ u⁻¹ := (inv_le_inv₀ hd hu).mpr (hK z hz).1
    calc
      _ ≤ ‖a n * (z - c) ^ n‖ +
          ‖a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)‖ := norm_add_le _ _
      _ ≤ _ := by
        have he : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
        simp only [norm_mul, zpow_neg, he, zpow_natCast, norm_inv, norm_pow, ← inv_pow]
        apply add_le_add
        · exact mul_le_mul_of_nonneg_left
            (pow_le_pow_left₀ (norm_nonneg _) (hK z hz).2 n) (norm_nonneg _)
        · exact mul_le_mul_of_nonneg_left
            (pow_le_pow_left₀ (inv_nonneg.mpr hd.le) hinv (n + 1)) (norm_nonneg _)
  have ht := tendstoUniformlyOn_tsum_nat (hpos.add hneg) hnorm
  simpa only [Finset.sum_add_distrib] using ht

end ComplexToolkit.GlobalSeriesSupport


namespace ComplexToolkit.GlobalSeriesSupport

noncomputable def laurentCoeffAt (f : ℂ → ℂ) (c : ℂ) (ρ : ℝ) (n : ℤ) : ℂ :=
  (2 * Real.pi * I)⁻¹ * circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c ρ

/-- Actual Laurent coefficients on one middle circle expand f at every point of the annulus. -/
theorem laurent_expansion_separate
    {f : ℂ → ℂ} {c : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) :
    ∃ a : ℤ → ℂ, ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      Summable (fun n : ℕ => a n * (z - c) ^ n) ∧
      Summable (fun n : ℕ => a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) ∧
      HasSum (fun n : ℕ => a n * (z - c) ^ n +
        a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) (f z) := by
  let q : ℝ := (r + R) / 2
  have hrq : r < q := by dsimp [q]; linarith
  have hqR : q < R := by dsimp [q]; linarith
  let a : ℤ → ℂ := laurentCoeffAt f c q
  have ha (ρ : ℝ) (hrρ : r < ρ) (hρR : ρ < R) (n : ℤ) :
      a n = laurentCoeffAt f c ρ n := by
    exact congrArg (fun x : ℂ => (2 * Real.pi * I)⁻¹ * x)
      (laurent_circle_integral_independent hr hrq hrρ hqR hρR hf n)
  refine ⟨a, ?_⟩
  intro z hz
  obtain ⟨u, hru, huz⟩ := exists_between hz.1
  obtain ⟨v, hzv, hvR⟩ := exists_between hz.2
  have hu : 0 < u := hr.trans_lt hru
  have hv : 0 < v := hu.trans (huz.trans hzv)
  have hci (ρ : ℝ) (hρ : 0 ≤ ρ) (hrρ : r < ρ) (hρR : ρ < R) :
      CircleIntegrable f c ρ := by
    apply ContinuousOn.circleIntegrable hρ
    apply hf.continuousOn.mono
    intro w hw
    have he := mem_sphere.mp hw
    exact ⟨by simpa only [he] using hrρ, by simpa only [he] using hρR⟩
  have hp : HasSum (fun n : ℕ => a n * (z - c) ^ n)
      ((2 * Real.pi * I)⁻¹ * circleIntegral (fun w => (w - z)⁻¹ * f w) c v) := by
    apply (hasSum_outer_cauchy_coefficients
      (hci v hv.le (hru.trans (huz.trans hzv)) hvR)
      (by simpa only [dist_eq_norm] using hzv)).congr_fun
    intro n
    rw [ha v (hru.trans (huz.trans hzv)) hvR]
    rfl
  have hn : HasSum (fun n : ℕ => a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ))
      ((2 * Real.pi * I)⁻¹ * circleIntegral (fun w => -(w - z)⁻¹ * f w) c u) := by
    apply ((hasSum_inner_cauchy_coefficients hu
      (hci u hu.le hru (huz.trans (hzv.trans hvR)))
      (by simpa only [dist_eq_norm] using huz)).mul_left
        ((2 * Real.pi * I)⁻¹)).congr_fun
    intro n
    rw [ha u hru (huz.trans (hzv.trans hvR))]
    dsimp [laurentCoeffAt]
    have he : (-(n + 1) : ℤ) + 1 = -(n : ℤ) := by omega
    rw [he]
    simp only [zpow_neg, zpow_natCast, div_eq_mul_inv, inv_inv]
    have hcomm : (fun w => f w * (w - c) ^ n) =
        (fun w => (w - c) ^ n * f w) := by funext w; ring
    rw [hcomm]
    ring
  have heq :
      (2 * Real.pi * I)⁻¹ * circleIntegral (fun w => (w - z)⁻¹ * f w) c v +
      (2 * Real.pi * I)⁻¹ * circleIntegral (fun w => -(w - z)⁻¹ * f w) c u = f z := by
    have hneg : (fun w => -(w - z)⁻¹ * f w) =
        (fun w => (-1 : ℂ) * ((w - z)⁻¹ * f w)) := by funext w; ring
    rw [hneg, circleIntegral.integral_const_mul]
    simp only [neg_one_mul]
    simp only [mul_neg, ← sub_eq_add_neg]
    rw [← mul_sub]
    exact (annulus_cauchy_formula hr hru huz hzv hvR hf).symm
  exact ⟨hp.summable, hn.summable, heq ▸ hp.add hn⟩

theorem laurent_expansion_pointwise
    {f : ℂ → ℂ} {c : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) :
    ∃ a : ℤ → ℂ, ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun n : ℕ => a n * (z - c) ^ n +
        a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) (f z) := by
  obtain ⟨a, ha⟩ := laurent_expansion_separate hr hR hf
  exact ⟨a, fun z hz => (ha z hz).2.2⟩

theorem laurent_expansion
    {f : ℂ → ℂ} {c : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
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
  obtain ⟨a, ha⟩ := laurent_expansion_separate hr hR hf
  refine ⟨a, fun z hz => (ha z hz).2.2, ?_⟩
  intro K hKA hK
  rcases K.eq_empty_or_nonempty with rfl | hKne
  · intro V hV
    exact Eventually.of_forall (fun N z hz => False.elim hz)
  have hcont : Continuous (fun z : ℂ => ‖z - c‖) :=
    (continuous_id.sub continuous_const).norm
  obtain ⟨zmin, hzmin, hmin⟩ := hK.exists_isMinOn hKne hcont.continuousOn
  obtain ⟨zmax, hzmax, hmax⟩ := hK.exists_isMaxOn hKne hcont.continuousOn
  let u : ℝ := ‖zmin - c‖
  let v : ℝ := ‖zmax - c‖
  have hru : r < u := by simpa only [u, dist_eq_norm] using (hKA hzmin).1
  have huR : u < R := by simpa only [u, dist_eq_norm] using (hKA hzmin).2
  have hrv : r < v := by simpa only [v, dist_eq_norm] using (hKA hzmax).1
  have hvR : v < R := by simpa only [v, dist_eq_norm] using (hKA hzmax).2
  have hu : 0 < u := hr.trans_lt hru
  have hv : 0 < v := hr.trans_lt hrv
  have hpoint (x : ℝ) (hx : 0 < x) (hrx : r < x) (hxR : x < R) :
      c + (x : ℂ) ∈ {w | r < dist w c ∧ dist w c < R} := by
    simpa [dist_eq_norm, Complex.norm_real, abs_of_pos hx] using And.intro hrx hxR
  have hpos : Summable (fun n : ℕ => ‖a n‖ * v ^ n) := by
    simpa only [add_sub_cancel_left, norm_mul, norm_pow,
      Complex.norm_real, Real.norm_eq_abs, abs_of_pos hv] using
        (ha (c + (v : ℂ)) (hpoint v hv hrv hvR)).1.norm
  have hneg : Summable (fun n : ℕ => ‖a (-(n + 1))‖ * u⁻¹ ^ (n + 1)) := by
    have he : (fun n : ℕ => ‖a (-(n + 1))‖ * u⁻¹ ^ (n + 1)) =
        (fun n : ℕ => ‖a (-(n + 1)) * ((u : ℂ) ^ (-(n + 1) : ℤ))‖) := by
      funext n
      have hcast : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
      simp only [norm_mul, zpow_neg, hcast, zpow_natCast, norm_inv, norm_pow,
        Complex.norm_real, Real.norm_eq_abs, abs_of_pos hu, ← inv_pow]
    rw [he]
    simpa only [add_sub_cancel_left] using
      (ha (c + (u : ℂ)) (hpoint u hu hru huR)).2.1.norm
  have hb : ∀ z ∈ K, u ≤ ‖z - c‖ ∧ ‖z - c‖ ≤ v :=
    fun z hz => ⟨hmin hz, hmax hz⟩
  exact (laurent_uniform_of_summable_norm hu hv.le hb hpos hneg).congr_right
    (fun z hz => (ha z (hKA hz)).2.2.tsum_eq)

end ComplexToolkit.GlobalSeriesSupport



open Set

namespace ComplexToolkit.GlobalPowerSupport

/-- The algebraic trichotomy of the negative support; the analytic part remains Laurent existence. -/
theorem principal_part_trichotomy (a : ℤ → ℂ) :
    (∀ n < 0, a n = 0) ∨
    (∃ m : ℕ, 0 < m ∧ a (-(m : ℤ)) ≠ 0 ∧ ∀ n < -(m : ℤ), a n = 0) ∨
    Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0} := by
  classical
  let S : Set ℤ := {n | n < 0 ∧ a n ≠ 0}
  by_cases hzero : ∀ n < 0, a n = 0
  · exact Or.inl hzero
  right
  by_cases hfinite : S.Finite
  · left
    have hne : S.Nonempty := by
      push_neg at hzero
      obtain ⟨n, hn, ha⟩ := hzero
      exact ⟨n, hn, ha⟩
    obtain ⟨n, hn, hmin⟩ := Set.exists_min_image S id hfinite hne
    have hnneg : n < 0 := hn.1
    let m := (-n).toNat
    have hmcast : (m : ℤ) = -n := Int.toNat_of_nonneg (by omega)
    have hmpos : 0 < m := by omega
    have hmn : -(m : ℤ) = n := by omega
    refine ⟨m, hmpos, ?_, ?_⟩
    · rw [hmn]
      exact hn.2
    · intro k hk
      by_contra hak
      have hkmem : k ∈ S := ⟨by have := hn.1; omega, hak⟩
      have hle : n ≤ k := hmin k hkmem
      omega
  · exact Or.inr hfinite

end ComplexToolkit.GlobalPowerSupport


namespace ComplexToolkit.GlobalSeriesSupport

theorem isolated_singularity_classification
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R}) :
    ∃ a : ℤ → ℂ,
      (∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
        HasSum (fun n : ℕ => a n * (z - c) ^ n +
          a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) (f z)) ∧
      ((∀ n < 0, a n = 0) ∨
       (∃ m : ℕ, 0 < m ∧ a (-(m : ℤ)) ≠ 0 ∧ ∀ n < -(m : ℤ), a n = 0) ∨
       Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0}) := by
  obtain ⟨a, ha, _⟩ := laurent_expansion (r := 0) le_rfl hR hf
  exact ⟨a, ha, ComplexToolkit.GlobalPowerSupport.principal_part_trichotomy a⟩

end ComplexToolkit.GlobalSeriesSupport


set_option maxHeartbeats 200000
set_option backward.isDefEq.respectTransparency true


open Complex Metric Set Filter
open scoped Topology BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

set_option backward.isDefEq.respectTransparency true

/-- Bounded paired terms at a positive radius bound each Laurent half separately.
Using both +rho and -rho prevents cancellation between the two halves. -/
theorem paired_laurent_norm_bounds
    {a : ℤ → ℂ} {ρ : ℝ} (hρ : 0 < ρ)
    (hplus : Summable (fun n : ℕ => a n * (ρ : ℂ) ^ n +
      a (-(n + 1)) * (ρ : ℂ) ^ (-(n + 1) : ℤ)))
    (hminus : Summable (fun n : ℕ => a n * (-ρ : ℂ) ^ n +
      a (-(n + 1)) * (-ρ : ℂ) ^ (-(n + 1) : ℤ))) :
    ∃ C : ℝ, 0 ≤ C ∧ ∀ n : ℕ,
      ‖a n‖ * ρ ^ n ≤ C ∧ ‖a (-(n + 1))‖ * ρ⁻¹ ^ (n + 1) ≤ C := by
  let A : ℕ → ℂ := fun n => a n * (ρ : ℂ) ^ n
  let B : ℕ → ℂ := fun n => a (-(n + 1)) * (ρ : ℂ) ^ (-(n + 1) : ℤ)
  have hparity (n : ℕ) :
      a n * (-ρ : ℂ) ^ n + a (-(n + 1)) * (-ρ : ℂ) ^ (-(n + 1) : ℤ) =
        (-1 : ℂ) ^ n * (A n - B n) := by
    have he : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
    dsimp [A, B]
    simp only [zpow_neg, he, zpow_natCast]
    rcases n.even_or_odd with hn | hn
    · rw [hn.neg_pow, hn.add_one.neg_pow, hn.neg_one_pow, inv_neg]
      ring
    · rw [hn.neg_pow, hn.add_one.neg_pow, hn.neg_one_pow]
      ring
  obtain ⟨Cp, hCp⟩ := hplus.tendsto_atTop_zero.norm.bddAbove_range
  obtain ⟨Cm, hCm⟩ := hminus.tendsto_atTop_zero.norm.bddAbove_range
  have hplusbound (n : ℕ) : ‖A n + B n‖ ≤ Cp := hCp (mem_range_self n)
  have hminusbound (n : ℕ) : ‖A n - B n‖ ≤ Cm := by
    have h := hCm (mem_range_self n)
    rw [hparity n, norm_mul, norm_pow] at h
    simpa only [norm_neg, norm_one, one_pow, one_mul] using h
  let C : ℝ := (max Cp 0 + max Cm 0) / 2
  have hC : 0 ≤ C := by dsimp [C]; positivity
  refine ⟨C, hC, ?_⟩
  intro n
  have habound : ‖A n‖ ≤ C := by
    have he : (2 : ℂ) * A n = (A n + B n) + (A n - B n) := by ring
    have hn := norm_add_le (A n + B n) (A n - B n)
    rw [← he, norm_mul] at hn
    norm_num at hn
    have hp := hplusbound n
    have hm := hminusbound n
    dsimp [C]
    linarith [le_max_left Cp 0, le_max_left Cm 0]
  have hbbound : ‖B n‖ ≤ C := by
    have he : (2 : ℂ) * B n = (A n + B n) - (A n - B n) := by ring
    have hn := norm_sub_le (A n + B n) (A n - B n)
    rw [← he, norm_mul] at hn
    norm_num at hn
    have hp := hplusbound n
    have hm := hminusbound n
    dsimp [C]
    linarith [le_max_left Cp 0, le_max_left Cm 0]
  constructor
  · simpa only [A, norm_mul, norm_pow, Complex.norm_real,
      Real.norm_eq_abs, abs_of_pos hρ] using habound
  · have he : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
    simpa only [B, norm_mul, zpow_neg, he, zpow_natCast, norm_inv, norm_pow,
      Complex.norm_real, Real.norm_eq_abs, abs_of_pos hρ, ← inv_pow] using hbbound

end ComplexToolkit.GlobalSeriesSupport



open Complex Filter
open scoped BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

theorem summable_weighted_norm_of_bound
    {b : ℕ → ℂ} {x y C : ℝ} (hx : 0 ≤ x) (hy : 0 < y) (hxy : x < y)
    (hbound : ∀ n : ℕ, ‖b n‖ * y ^ n ≤ C) :
    Summable (fun n => ‖b n‖ * x ^ n) := by
  have hq0 : 0 ≤ x / y := div_nonneg hx hy.le
  have hq1 : x / y < 1 := (div_lt_one hy).mpr hxy
  apply Summable.of_nonneg_of_le
    (fun n => mul_nonneg (norm_nonneg _) (pow_nonneg hx n))
    _ ((summable_geometric_of_lt_one hq0 hq1).mul_left C)
  intro n
  have he : ‖b n‖ * x ^ n = (‖b n‖ * y ^ n) * (x / y) ^ n := by
    rw [div_pow]
    field_simp [pow_ne_zero n hy.ne']
    <;> ring
  rw [he]
  exact mul_le_mul_of_nonneg_right (hbound n) (pow_nonneg hq0 n)

theorem summable_shifted_weighted_norm_of_bound
    {b : ℕ → ℂ} {x y C : ℝ} (hx : 0 ≤ x) (hy : 0 < y) (hxy : x < y)
    (hbound : ∀ n : ℕ, ‖b n‖ * y ^ (n + 1) ≤ C) :
    Summable (fun n => ‖b n‖ * x ^ (n + 1)) := by
  have hbound' : ∀ n : ℕ, ‖b n‖ * y ^ n ≤ C / y := by
    intro n
    apply (le_div_iff₀ hy).mpr
    simpa only [pow_succ, mul_assoc] using hbound n
  have hs := (summable_weighted_norm_of_bound hx hy hxy hbound').mul_right x
  simpa only [pow_succ, mul_assoc] using hs

end ComplexToolkit.GlobalSeriesSupport


namespace ComplexToolkit.GlobalSeriesSupport

/-- The original paired Laurent convergence already implies separate absolute convergence
on every smaller closed annulus; no extra hypothesis is needed. -/
theorem laurent_separate_norm_summable_of_paired
    {a : ℤ → ℂ} {f : ℂ → ℂ} {c : ℂ} {r R u v : ℝ}
    (hr : 0 ≤ r) (hru : r < u) (huv : u ≤ v) (hvR : v < R)
    (ha : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun n : ℕ => a n * (z - c) ^ n +
        a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) (f z)) :
    Summable (fun n : ℕ => ‖a n‖ * v ^ n) ∧
      Summable (fun n : ℕ => ‖a (-(n + 1))‖ * u⁻¹ ^ (n + 1)) := by
  have hu : 0 < u := hr.trans_lt hru
  have hv : 0 < v := hu.trans_le huv
  have hbounds (x : ℝ) (hrx : r < x) (hxR : x < R) :
      ∃ C : ℝ, 0 ≤ C ∧ ∀ n : ℕ,
        ‖a n‖ * x ^ n ≤ C ∧ ‖a (-(n + 1))‖ * x⁻¹ ^ (n + 1) ≤ C := by
    have hx : 0 < x := hr.trans_lt hrx
    have hzplus : c + (x : ℂ) ∈ {w | r < dist w c ∧ dist w c < R} := by
      simpa [dist_eq_norm, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hx]
        using And.intro hrx hxR
    have hzminus : c - (x : ℂ) ∈ {w | r < dist w c ∧ dist w c < R} := by
      simpa [dist_eq_norm, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hx]
        using And.intro hrx hxR
    apply paired_laurent_norm_bounds hx
    · simpa only [add_sub_cancel_left] using (ha (c + (x : ℂ)) hzplus).summable
    · simpa [sub_eq_add_neg] using (ha (c - (x : ℂ)) hzminus).summable
  obtain ⟨v', hvv', hv'R⟩ := exists_between hvR
  obtain ⟨Cp, hCp, hp⟩ := hbounds v' (hru.trans_le huv |>.trans hvv') hv'R
  obtain ⟨u', hru', hu'u⟩ := exists_between hru
  obtain ⟨Cn, hCn, hn⟩ := hbounds u' hru' (hu'u.trans_le huv |>.trans hvR)
  have hu' : 0 < u' := hr.trans_lt hru'
  constructor
  · exact summable_weighted_norm_of_bound hv.le (hv.trans hvv') hvv'
      (fun n => (hp n).1)
  · exact summable_shifted_weighted_norm_of_bound (inv_nonneg.mpr hu.le)
      (inv_pos.mpr hu') ((inv_lt_inv₀ hu hu').mpr hu'u) (fun n => (hn n).2)

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set
open scoped Topology

namespace ComplexToolkit.GlobalSeriesSupport

/-- Circle integration selects one Laurent monomial coefficient. -/
theorem circleIntegral_laurent_monomial
    (c : ℂ) {ρ : ℝ} (hρ : 0 < ρ) (k n : ℤ) :
    circleIntegral (fun w => (w - c) ^ k / (w - c) ^ (n + 1)) c ρ =
      if k = n then 2 * Real.pi * I else 0 := by
  have heq : circleIntegral (fun w => (w - c) ^ k / (w - c) ^ (n + 1)) c ρ =
      circleIntegral (fun w => (w - c) ^ (k - (n + 1))) c ρ := by
    apply circleIntegral.integral_congr hρ.le
    intro w hw
    have hne : w - c ≠ 0 := by
      apply sub_ne_zero.mpr
      intro h
      subst w
      have he : (0 : ℝ) = ρ := by simpa using hw
      exact hρ.ne' he.symm
    exact (zpow_sub₀ hne k (n + 1)).symm
  rw [heq]
  by_cases hkn : k = n
  · rw [if_pos hkn, hkn]
    have he : n - (n + 1) = -1 := by omega
    simp only [he, zpow_neg_one]
    exact circleIntegral.integral_sub_center_inv c hρ.ne'
  · rw [if_neg hkn]
    apply circleIntegral.integral_sub_zpow_of_ne
    omega

theorem circleIntegral_scalar_laurent_monomial
    (c d : ℂ) {ρ : ℝ} (hρ : 0 < ρ) (k n : ℤ) :
    circleIntegral (fun w => d * (w - c) ^ k / (w - c) ^ (n + 1)) c ρ =
      if k = n then (2 * Real.pi * I) * d else 0 := by
  have he : (fun w => d * (w - c) ^ k / (w - c) ^ (n + 1)) =
      (fun w => d * ((w - c) ^ k / (w - c) ^ (n + 1))) := by
    funext w
    exact mul_div_assoc d _ _
  rw [he, circleIntegral.integral_const_mul, circleIntegral_laurent_monomial c hρ]
  split_ifs <;> ring

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set Filter MeasureTheory
open scoped Topology BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

/-- Absolute norm convergence of the two Laurent tails justifies their circle coefficient integral. -/
theorem hasSum_circleIntegral_laurent
    {a : ℤ → ℂ} {f : ℂ → ℂ} {c : ℂ} {ρ : ℝ} (hρ : 0 < ρ)
    (hpos : Summable (fun m : ℕ => ‖a m‖ * ρ ^ m))
    (hneg : Summable (fun m : ℕ => ‖a (-(m + 1))‖ * ρ⁻¹ ^ (m + 1)))
    (ha : ∀ w ∈ sphere c ρ,
      HasSum (fun m : ℕ => a m * (w - c) ^ m +
        a (-(m + 1)) * (w - c) ^ (-(m + 1) : ℤ)) (f w)) (n : ℤ) :
    HasSum
      (fun m : ℕ => circleIntegral
        (fun w => (a m * (w - c) ^ m +
          a (-(m + 1)) * (w - c) ^ (-(m + 1) : ℤ)) /
            (w - c) ^ (n + 1)) c ρ)
      (circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c ρ) := by
  have hd : 0 < ρ ^ (n + 1) := zpow_pos hρ _
  refine intervalIntegral.hasSum_integral_of_dominated_convergence
    (fun m _ => ρ * (‖a m‖ * ρ ^ m + ‖a (-(m + 1))‖ * ρ⁻¹ ^ (m + 1)) /
      ρ ^ (n + 1)) (fun m => ?_) (fun m => ?_) ?_ ?_ ?_
  · exact Measurable.aestronglyMeasurable (by fun_prop)
  · filter_upwards [] with θ hθ
    have he : (m : ℤ) + 1 = ((m + 1 : ℕ) : ℤ) := by omega
    have hn := norm_add_le
      (a m * (circleMap c ρ θ - c) ^ m)
      (a (-(m + 1)) * (circleMap c ρ θ - c) ^ (-(m + 1) : ℤ))
    simp only [norm_mul, zpow_neg, he, zpow_natCast, norm_inv, norm_pow,
      circleMap_sub_center, norm_circleMap_zero, abs_of_pos hρ, ← inv_pow] at hn
    simp only [norm_smul, deriv_circleMap, norm_mul, norm_I, norm_circleMap_zero,
      abs_of_pos hρ, mul_one, norm_div, norm_zpow, circleMap_sub_center]
    simpa only [zpow_neg, he, zpow_natCast, inv_pow, mul_div_assoc] using
      div_le_div_of_nonneg_right (mul_le_mul_of_nonneg_left hn hρ.le) hd.le
  · exact Eventually.of_forall fun _ _ => ((hpos.add hneg).mul_left ρ).div_const _
  · exact intervalIntegrable_const
  · refine Eventually.of_forall fun θ _ => ?_
    exact ((ha (circleMap c ρ θ) (circleMap_mem_sphere c hρ.le θ)).div_const
      ((circleMap c ρ θ - c) ^ (n + 1))).const_smul (deriv (circleMap c ρ) θ)

end ComplexToolkit.GlobalSeriesSupport


namespace ComplexToolkit.GlobalSeriesSupport

theorem laurent_coeff_formula
    {f : ℂ → ℂ} {c : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun m : ℕ => a m * (z - c) ^ m +
        a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z))
    (n : ℤ) {ρ : ℝ} (hrρ : r < ρ) (hρR : ρ < R) :
    a n = (2 * Real.pi * I)⁻¹ *
      circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c ρ := by
  classical
  have hρ : 0 < ρ := hr.trans_lt hrρ
  obtain ⟨hpos, hneg⟩ := laurent_separate_norm_summable_of_paired
    hr hrρ le_rfl hρR ha
  have hcircle : ∀ w ∈ sphere c ρ,
      HasSum (fun m : ℕ => a m * (w - c) ^ m +
        a (-(m + 1)) * (w - c) ^ (-(m + 1) : ℤ)) (f w) := by
    intro w hw
    have he := mem_sphere.mp hw
    exact ha w ⟨by simpa only [he] using hrρ, by simpa only [he] using hρR⟩
  have hs := hasSum_circleIntegral_laurent hρ hpos hneg hcircle n
  have hne : ∀ w ∈ sphere c ρ, w - c ≠ 0 := by
    intro w hw h
    have he := mem_sphere_iff_norm.mp hw
    rw [h, norm_zero] at he
    exact hρ.ne' he.symm
  have hc (d : ℂ) (k : ℤ) :
      CircleIntegrable (fun w => d * (w - c) ^ k / (w - c) ^ (n + 1)) c ρ := by
    apply ContinuousOn.circleIntegrable hρ.le
    exact (continuousOn_const.mul
      ((continuousOn_id.sub continuousOn_const).zpow₀ k
        (fun w hw => Or.inl (hne w hw)))).div
      ((continuousOn_id.sub continuousOn_const).zpow₀ (n + 1)
        (fun w hw => Or.inl (hne w hw)))
      (fun w hw => zpow_ne_zero (n + 1) (hne w hw))
  have hterm (m : ℕ) :
      circleIntegral (fun w => (a m * (w - c) ^ m +
        a (-(m + 1)) * (w - c) ^ (-(m + 1) : ℤ)) / (w - c) ^ (n + 1)) c ρ =
      (if (m : ℤ) = n then (2 * Real.pi * I) * a m else 0) +
      (if (-(m + 1) : ℤ) = n then (2 * Real.pi * I) * a (-(m + 1)) else 0) := by
    have he : (fun w => (a m * (w - c) ^ m +
        a (-(m + 1)) * (w - c) ^ (-(m + 1) : ℤ)) / (w - c) ^ (n + 1)) =
        (fun w => a m * (w - c) ^ (m : ℤ) / (w - c) ^ (n + 1) +
          a (-(m + 1)) * (w - c) ^ (-(m + 1) : ℤ) / (w - c) ^ (n + 1)) := by
      funext w
      simp only [zpow_natCast, add_div]
    rw [he, circleIntegral.integral_add (hc (a m) (m : ℤ))
      (hc (a (-(m + 1))) (-(m + 1) : ℤ)),
      circleIntegral_scalar_laurent_monomial c (a m) hρ,
      circleIntegral_scalar_laurent_monomial c (a (-(m + 1))) hρ]
  have hsum : HasSum
      (fun m : ℕ => (if (m : ℤ) = n then (2 * Real.pi * I) * a m else 0) +
        (if (-(m + 1) : ℤ) = n then (2 * Real.pi * I) * a (-(m + 1)) else 0))
      ((2 * Real.pi * I) * a n) := by
    by_cases hn : 0 ≤ n
    · let j : ℕ := n.toNat
      have hj : (j : ℤ) = n := Int.toNat_of_nonneg hn
      apply (hasSum_ite_eq j ((2 * Real.pi * I) * a n)).congr_fun
      intro m
      have hp : ((m : ℤ) = n) ↔ m = j := by omega
      have hn' : (-(m + 1) : ℤ) ≠ n := by omega
      rw [if_neg hn', add_zero]
      by_cases hm : m = j
      · subst m
        simp only [hj, if_pos rfl]
      · rw [if_neg (hp.not.mpr hm), if_neg hm]
    · let j : ℕ := (-n - 1).toNat
      have hj : (j : ℤ) = -n - 1 := Int.toNat_of_nonneg (by omega)
      apply (hasSum_ite_eq j ((2 * Real.pi * I) * a n)).congr_fun
      intro m
      have hp : (m : ℤ) ≠ n := by omega
      have hn' : ((-(m + 1) : ℤ) = n) ↔ m = j := by omega
      rw [if_neg hp, zero_add]
      by_cases hm : m = j
      · subst m
        have he : (-(j + 1) : ℤ) = n := by omega
        simp only [he, if_pos rfl]
      · rw [if_neg (hn'.not.mpr hm), if_neg hm]
  have hi : circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c ρ =
      (2 * Real.pi * I) * a n :=
    hs.unique (hsum.congr_fun (fun m => hterm m))
  rw [hi]
  have hpi : (2 * Real.pi * I : ℂ) ≠ 0 := by
    exact mul_ne_zero (mul_ne_zero (by norm_num) (by exact_mod_cast Real.pi_ne_zero))
      Complex.I_ne_zero
  exact (inv_mul_cancel_left₀ hpi (a n)).symm

theorem laurent_unique
    {f : ℂ → ℂ} {c : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {w | r < dist w c ∧ dist w c < R}) {a b : ℤ → ℂ}
    (ha : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun m : ℕ => a m * (z - c) ^ m +
        a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z))
    (hb : ∀ z ∈ {w | r < dist w c ∧ dist w c < R},
      HasSum (fun m : ℕ => b m * (z - c) ^ m +
        b (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z)) : a = b := by
  obtain ⟨ρ, hrρ, hρR⟩ := exists_between hR
  funext n
  exact (laurent_coeff_formula hr hR hf a ha n hrρ hρR).trans
    (laurent_coeff_formula hr hR hf b hb n hrρ hρR).symm

end ComplexToolkit.GlobalSeriesSupport



open Complex Metric Set Filter
open scoped Topology BigOperators NNReal ENNReal

namespace ComplexToolkit.GlobalSeriesSupport

/-- Convergence at all sufficiently large arguments forces a scalar power series to be entire. -/
theorem entire_of_power_series_converges_large
    {b : ℕ → ℂ} {L : ℝ}
    (hsum : ∀ t : ℂ, L < ‖t‖ → Summable (fun n => b n * t ^ n)) :
    Differentiable ℂ (fun t => ∑' n, b n * t ^ n) := by
  let p := FormalMultilinearSeries.ofScalars ℂ b
  intro z
  let q : ℝ := max L ‖z‖ + 1
  have hqL : L < q := by dsimp [q]; linarith [le_max_left L ‖z‖]
  have hzq : ‖z‖ < q := by dsimp [q]; linarith [le_max_right L ‖z‖]
  have hq : 0 < q := (norm_nonneg z).trans_lt hzq
  have hs : Summable (fun n => b n * (q : ℂ) ^ n) := by
    apply hsum
    simpa only [Complex.norm_real, Real.norm_eq_abs, abs_of_pos hq] using hqL
  let qn : ℝ≥0 := NNReal.mk q hq.le
  have ht : Tendsto (fun n => ‖p n‖ * (qn : ℝ) ^ n) atTop (𝓝 0) := by
    simpa [p, qn, NNReal.coe_mk, FormalMultilinearSeries.ofScalars_norm, norm_mul,
      norm_pow, Complex.norm_real, Real.norm_eq_abs, abs_of_pos hq]
      using hs.tendsto_atTop_zero.norm
  have hrad : ENNReal.ofReal q ≤ p.radius := by
    have h := p.le_radius_of_tendsto ht
    rw [← ENNReal.ofReal_coe_nnreal] at h
    simpa only [qn, NNReal.coe_mk] using h
  have hpos : 0 < p.radius := (ENNReal.ofReal_pos.mpr hq).trans_le hrad
  have hzmem : z ∈ Metric.eball (0 : ℂ) p.radius := by
    rw [Metric.mem_eball, edist_dist, dist_zero_right]
    exact ((ENNReal.ofReal_lt_ofReal_iff hq).mpr hzq).trans_le hrad
  have ha := (p.hasFPowerSeriesOnBall hpos).analyticAt_of_mem hzmem
  have heq : p.sum = (fun t : ℂ => ∑' n, b n * t ^ n) := by
    funext t
    exact tsum_congr (fun n => by
      rw [FormalMultilinearSeries.ofScalars_apply_eq, smul_eq_mul])
  rw [heq] at ha
  exact ha.differentiableAt

/-- The principal part of any punctured-disk Laurent expansion is entire in inverse coordinates. -/
theorem entire_inverse_coordinate_tail
    {b : ℕ → ℂ} {R : ℝ} (hR : 0 < R)
    (hneg : ∀ z : ℂ, 0 < ‖z‖ → ‖z‖ < R →
      Summable (fun n : ℕ => b n * z ^ (-(n + 1) : ℤ))) :
    Differentiable ℂ (fun t => ∑' n, b n * t ^ n) := by
  apply entire_of_power_series_converges_large (L := R⁻¹)
  intro t ht
  have htpos : 0 < ‖t‖ := (inv_pos.mpr hR).trans ht
  have htne : t ≠ 0 := norm_pos_iff.mp htpos
  have hzpos : 0 < ‖t⁻¹‖ := norm_pos_iff.mpr (inv_ne_zero htne)
  have hzR : ‖t⁻¹‖ < R := by
    rw [norm_inv]
    exact (inv_lt_comm₀ htpos hR).mpr ht
  have hs := hneg t⁻¹ hzpos hzR
  have hst : Summable (fun n : ℕ => (b n * t ^ n) * t) := by
    apply hs.congr
    intro n
    rw [ComplexToolkit.GlobalSeriesSupport.inverse_laurent_monomial]
    rw [pow_succ]
    ring
  exact (summable_mul_right_iff htne).mp hst

end ComplexToolkit.GlobalSeriesSupport


namespace ComplexToolkit.GlobalSeriesSupport

/-- A punctured-disk holomorphic function splits into an analytic interior part and
an entire power series in the inverse coordinate, including essential singularities. -/
theorem punctured_disk_entire_tail_split
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R}) :
    ∃ A H : ℂ → ℂ,
      AnalyticOnNhd ℂ A (ball c R) ∧ Differentiable ℂ H ∧
      (∀ z ∈ {w | 0 < dist w c ∧ dist w c < R},
        f z = A z + (z - c)⁻¹ * H ((z - c)⁻¹)) ∧
      (∀ ρ : ℝ, 0 < ρ → ρ < R →
        H 0 = (2 * Real.pi * I)⁻¹ * circleIntegral f c ρ) := by
  classical
  obtain ⟨a, ha⟩ := laurent_expansion_separate (r := 0) le_rfl hR hf
  let A : ℂ → ℂ := fun z => ∑' m : ℕ, a m * (z - c) ^ m
  let H : ℂ → ℂ := fun t => ∑' m : ℕ, a (-(m + 1)) * t ^ m
  have hposball : ∀ z ∈ ball c R, Summable (fun m : ℕ => a m * (z - c) ^ m) := by
    intro z hz
    by_cases he : z = c
    · subst z
      simpa +contextual [zero_pow_eq] using
        (hasSum_ite_eq (0 : ℕ) (a 0)).summable
    · exact (ha z ⟨dist_pos.mpr he, mem_ball.mp hz⟩).1
  have hA : AnalyticOnNhd ℂ A (ball c R) :=
    ComplexToolkit.GlobalPowerSupport.power_series_analyticOnNhd hposball
  have hH : Differentiable ℂ H := by
    apply entire_inverse_coordinate_tail hR
    intro t ht0 htR
    have hz : c + t ∈ {z | 0 < dist z c ∧ dist z c < R} := by
      simpa only [Set.mem_ofPred_eq, dist_eq_norm, add_sub_cancel_left] using And.intro ht0 htR
    simpa only [add_sub_cancel_left] using (ha (c + t) hz).2.1
  have hH0 : H 0 = a (-1) := by
    dsimp [H]
    simpa +contextual [zero_pow_eq] using
      (hasSum_ite_eq (0 : ℕ) (a (-1))).tsum_eq
  refine ⟨A, H, hA, hH, ?_, ?_⟩
  · intro z hz
    have he : (∑' m : ℕ, a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) =
        (z - c)⁻¹ * H ((z - c)⁻¹) := by
      dsimp [H]
      rw [← tsum_mul_left]
      apply tsum_congr
      intro m
      have hcast : (m : ℤ) + 1 = ((m + 1 : ℕ) : ℤ) := by omega
      simp only [zpow_neg, hcast, zpow_natCast, pow_succ, mul_inv_rev, inv_pow]
      ring
    have hsum := (ha z hz).2.2.tsum_eq
    rw [Summable.tsum_add (ha z hz).1 (ha z hz).2.1, he] at hsum
    exact hsum.symm
  · intro ρ hρ hρR
    rw [hH0]
    simpa using laurent_coeff_formula (r := 0) le_rfl hR hf a
      (fun z hz => (ha z hz).2.2) (-1) hρ hρR

end ComplexToolkit.GlobalSeriesSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex Metric Filter Set
open scoped Topology

/-- A holomorphic inverse-coordinate tail has a primitive after removing its residue term.
No finite negative-power assumption is used. -/
theorem inverse_tail_isExactOn (H : Complex → Complex) (c : Complex) (q : Real)
    (hq : 0 < q) (hH : DifferentiableOn Complex H (ball 0 q)) :
    Complex.IsExactOn
      (fun z : Complex => (z - c)⁻¹ * (H ((z - c)⁻¹) - H 0))
      {z : Complex | z ≠ c ∧ (z - c)⁻¹ ∈ ball 0 q} := by
  have hk : DifferentiableOn Complex (dslope H 0) (ball 0 q) :=
    (Complex.differentiableOn_dslope (ball_mem_nhds 0 hq)).mpr hH
  obtain ⟨ P, hP⟩ := hk.isExactOn_ball
  refine ⟨ fun z : Complex => -P ((z - c)⁻¹), ?_⟩
  intro z hz
  have hn : z - c ≠ 0 := sub_ne_zero.mpr hz.1
  have hinv := ((hasDerivAt_id z).sub_const c).inv hn
  dsimp only [Pi.inv_apply, id_eq] at hinv
  have hc := ((hP ((z - c)⁻¹) hz.2).comp z hinv).neg
  have he : -(dslope H 0 ((z - c)⁻¹) * (-1 / (z - c) ^ 2)) =
      (z - c)⁻¹ * (H ((z - c)⁻¹) - H 0) := by
    rw [dslope_of_ne H (inv_ne_zero hn), slope_def_field, sub_zero]
    field_simp
    <;> ring
  simpa only [Function.comp_def, Pi.neg_def, Pi.inv_apply, he] using hc

/-- When the negative tail is entire in the inverse coordinate, its primitive
exists on the entire punctured plane. Essential isolated singularities are included. -/
theorem entire_inverse_tail_isExactOn (H : Complex → Complex) (c : Complex)
    (hH : Differentiable Complex H) :
    Complex.IsExactOn
      (fun z : Complex => (z - c)⁻¹ * (H ((z - c)⁻¹) - H 0))
      {c}ᶜ := by
  have hk : Differentiable Complex (dslope H 0) := by
    have h := (Complex.differentiableOn_dslope (show (Set.univ : Set Complex) ∈ 𝓝 (0 : Complex) from Filter.univ_mem)).mpr hH.differentiableOn
    exact differentiableOn_univ.mp h
  obtain ⟨ P, hP⟩ := hk.isExactOn_univ
  refine ⟨ fun z : Complex => -P ((z - c)⁻¹), ?_⟩
  intro z hz
  have hzc : z ≠ c := by simpa using hz
  have hn : z - c ≠ 0 := sub_ne_zero.mpr hzc
  have hinv := ((hasDerivAt_id z).sub_const c).inv hn
  dsimp only [Pi.inv_apply, id_eq] at hinv
  have hc := ((hP ((z - c)⁻¹) (Set.mem_univ _)).comp z hinv).neg
  have he : -(dslope H 0 ((z - c)⁻¹) * (-1 / (z - c) ^ 2)) =
      (z - c)⁻¹ * (H ((z - c)⁻¹) - H 0) := by
    rw [dslope_of_ne H (inv_ne_zero hn), slope_def_field, sub_zero]
    field_simp
    <;> ring
  simpa only [Function.comp_def, Pi.neg_def, Pi.inv_apply, he] using hc

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
open Complex Set MeasureTheory
open scoped Interval

/-- Exact functions integrate to zero around a rectangle, even when their primitive
is defined only on a domain containing the four edges. -/
theorem boundaryRectIntegral_eq_zero_of_primitive
    (f F : Complex → Complex) (U : Set Complex) (z w : Complex)
    (hf : ContinuousOn f U) (hF : ∀ p ∈ U, HasDerivAt F (f p) p)
    (hx : ∀ t ∈ uIcc z.re w.re,
      (t : Complex) + z.im * I ∈ U ∧ (t : Complex) + w.im * I ∈ U)
    (hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : Complex) + t * I ∈ U ∧ (w.re : Complex) + t * I ∈ U) :
    ComplexToolkit.boundaryRectIntegral f z w = 0 := by
  have hh (y : Real) (hm : ∀ t ∈ uIcc z.re w.re, (t : Complex) + y * I ∈ U) :
      (∫ t : Real in z.re..w.re, f ((t : Complex) + y * I)) =
        F ((w.re : Complex) + y * I) - F ((z.re : Complex) + y * I) := by
    have hi : IntervalIntegrable (fun t : Real => f ((t : Complex) + y * I)) volume z.re w.re :=
      (hf.comp (by fun_prop) hm).intervalIntegrable
    apply intervalIntegral.integral_eq_sub_of_hasDerivAt
      (f := fun t : Real => F ((t : Complex) + y * I)) _ hi
    intro t ht
    have hg : HasDerivAt (fun t : Real => (t : Complex) + y * I) 1 t := by
      simpa using (hasDerivAt_id t).ofReal_comp.add_const ((y : Complex) * I)
    simpa only [Function.comp_def, smul_eq_mul, one_mul] using (hF _ (hm t ht)).scomp t hg
  have hv (x : Real) (hm : ∀ t ∈ uIcc z.im w.im, (x : Complex) + t * I ∈ U) :
      I * (∫ t : Real in z.im..w.im, f ((x : Complex) + t * I)) =
        F ((x : Complex) + w.im * I) - F ((x : Complex) + z.im * I) := by
    rw [← intervalIntegral.integral_const_mul]
    have hi : IntervalIntegrable
        (fun t : Real => I * f ((x : Complex) + t * I)) volume z.im w.im :=
      ((hf.comp (by fun_prop) hm).const_mul I).intervalIntegrable
    apply intervalIntegral.integral_eq_sub_of_hasDerivAt
      (f := fun t : Real => F ((x : Complex) + t * I)) _ hi
    intro t ht
    have hg : HasDerivAt (fun t : Real => (x : Complex) + t * I) I t := by
      simpa using (((hasDerivAt_id t).ofReal_comp).mul_const I).const_add (x : Complex)
    simpa only [Function.comp_def, smul_eq_mul] using (hF _ (hm t ht)).scomp t hg
  unfold ComplexToolkit.boundaryRectIntegral
  simp only [smul_eq_mul]
  rw [hh z.im (fun t ht => (hx t ht).1), hh w.im (fun t ht => (hx t ht).2),
    hv w.re (fun t ht => (hy t ht).2), hv z.re (fun t ht => (hy t ht).1)]
  ring

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
open Complex MeasureTheory Set
open scoped Interval

/-- Integrability on precisely the four edges used in boundaryRectIntegral. -/
def RectBoundaryIntegrable (f : Complex → Complex) (z w : Complex) : Prop :=
  IntervalIntegrable (fun x : Real => f (x + z.im * I)) volume z.re w.re ∧
  IntervalIntegrable (fun x : Real => f (x + w.im * I)) volume z.re w.re ∧
  IntervalIntegrable (fun y : Real => f (w.re + y * I)) volume z.im w.im ∧
  IntervalIntegrable (fun y : Real => f (z.re + y * I)) volume z.im w.im

theorem boundaryRectIntegral_add (f g : Complex → Complex) (z w : Complex)
    (hf : RectBoundaryIntegrable f z w) (hg : RectBoundaryIntegrable g z w) :
    ComplexToolkit.boundaryRectIntegral (fun z => f z + g z) z w =
      ComplexToolkit.boundaryRectIntegral f z w + ComplexToolkit.boundaryRectIntegral g z w := by
  unfold ComplexToolkit.boundaryRectIntegral
  rw [intervalIntegral.integral_add hf.1 hg.1,
    intervalIntegral.integral_add hf.2.1 hg.2.1,
    intervalIntegral.integral_add hf.2.2.1 hg.2.2.1,
    intervalIntegral.integral_add hf.2.2.2 hg.2.2.2]
  simp only [smul_eq_mul]
  ring

theorem boundaryRectIntegral_const_mul (f : Complex → Complex) (z w r : Complex) :
    ComplexToolkit.boundaryRectIntegral (fun z => r * f z) z w =
      r * ComplexToolkit.boundaryRectIntegral f z w := by
  unfold ComplexToolkit.boundaryRectIntegral
  simp only [intervalIntegral.integral_const_mul, smul_eq_mul]
  ring

theorem boundaryRectIntegral_sum {J : Type*} (S : Finset J)
    (f : J → Complex → Complex) (z w : Complex)
    (hi : ∀ i ∈ S, RectBoundaryIntegrable (f i) z w) :
    ComplexToolkit.boundaryRectIntegral (fun z => ∑ i ∈ S, f i z) z w =
      ∑ i ∈ S, ComplexToolkit.boundaryRectIntegral (f i) z w := by
  unfold ComplexToolkit.boundaryRectIntegral
  rw [intervalIntegral.integral_finsetSum (fun i hiS => (hi i hiS).1),
    intervalIntegral.integral_finsetSum (fun i hiS => (hi i hiS).2.1),
    intervalIntegral.integral_finsetSum (fun i hiS => (hi i hiS).2.2.1),
    intervalIntegral.integral_finsetSum (fun i hiS => (hi i hiS).2.2.2)]
  simp only [smul_eq_mul, Finset.sum_add_distrib, Finset.sum_sub_distrib, Finset.mul_sum]

theorem boundaryRectIntegral_congr_of_edges (f g : Complex → Complex) (z w : Complex)
    (hx : ∀ t ∈ uIcc z.re w.re,
      f (t + z.im * I) = g (t + z.im * I) ∧ f (t + w.im * I) = g (t + w.im * I))
    (hy : ∀ t ∈ uIcc z.im w.im,
      f (w.re + t * I) = g (w.re + t * I) ∧ f (z.re + t * I) = g (z.re + t * I)) :
    ComplexToolkit.boundaryRectIntegral f z w = ComplexToolkit.boundaryRectIntegral g z w := by
  unfold ComplexToolkit.boundaryRectIntegral
  rw [intervalIntegral.integral_congr (fun t ht => (hx t ht).1),
    intervalIntegral.integral_congr (fun t ht => (hx t ht).2),
    intervalIntegral.integral_congr (fun t ht => (hy t ht).1),
    intervalIntegral.integral_congr (fun t ht => (hy t ht).2)]


/-- Continuous edge values supply exactly the required four interval integrals. -/
theorem rectBoundaryIntegrable_of_continuousOn
    (f : Complex → Complex) (U : Set Complex) (z w : Complex)
    (hf : ContinuousOn f U)
    (hx : ∀ t ∈ uIcc z.re w.re,
      (t : Complex) + z.im * I ∈ U ∧ (t : Complex) + w.im * I ∈ U)
    (hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : Complex) + t * I ∈ U ∧ (w.re : Complex) + t * I ∈ U) :
    RectBoundaryIntegrable f z w := by
  refine ⟨ ?_, ?_, ?_, ?_⟩
  · exact (hf.comp (by fun_prop) (fun t ht => (hx t ht).1)).intervalIntegrable
  · exact (hf.comp (by fun_prop) (fun t ht => (hx t ht).2)).intervalIntegrable
  · exact (hf.comp (by fun_prop) (fun t ht => (hy t ht).2)).intervalIntegrable
  · exact (hf.comp (by fun_prop) (fun t ht => (hy t ht).1)).intervalIntegrable

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex Metric Set
open scoped Topology Interval

/-- Any entire inverse-coordinate singular tail has the textbook rectangle integral.
The tail may have infinitely many negative Laurent coefficients. -/
theorem boundaryRectIntegral_entire_inverse_tail
    (H : Complex → Complex) (z w c : Complex) (hH : Differentiable Complex H)
    (hr1 : z.re < c.re) (hr2 : c.re < w.re) (hi1 : z.im < c.im) (hi2 : c.im < w.im) :
    ComplexToolkit.boundaryRectIntegral
      (fun p : Complex => (p - c)⁻¹ * H ((p - c)⁻¹)) z w =
      2 * Real.pi * I * H 0 := by
  let U : Set Complex := {c}ᶜ
  let E : Complex → Complex := fun p => (p - c)⁻¹ * (H ((p - c)⁻¹) - H 0)
  let K : Complex → Complex := fun p => H 0 * (p - c)⁻¹
  have hE : Complex.IsExactOn E U := entire_inverse_tail_isExactOn H c hH
  have hcE : ContinuousOn E U :=
    (hE.differentiableOn (show IsOpen U from isClosed_singleton.isOpen_compl)).continuousOn
  have hcK : ContinuousOn K U := by
    apply continuousOn_const.mul
    apply (continuousOn_id.sub continuousOn_const).inv₀
    intro p hp
    exact sub_ne_zero.mpr (by simpa only [U, mem_compl_iff, mem_singleton_iff, id_eq] using hp)
  have hx : ∀ t ∈ uIcc z.re w.re,
      (t : Complex) + z.im * I ∈ U ∧ (t : Complex) + w.im * I ∈ U := by
    intro t ht
    constructor
    · simp only [U, mem_compl_iff, mem_singleton_iff]
      intro he
      have hh := congrArg Complex.im he
      simp at hh
      linarith
    · simp only [U, mem_compl_iff, mem_singleton_iff]
      intro he
      have hh := congrArg Complex.im he
      simp at hh
      linarith
  have hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : Complex) + t * I ∈ U ∧ (w.re : Complex) + t * I ∈ U := by
    intro t ht
    constructor
    · simp only [U, mem_compl_iff, mem_singleton_iff]
      intro he
      have hh := congrArg Complex.re he
      simp at hh
      linarith
    · simp only [U, mem_compl_iff, mem_singleton_iff]
      intro he
      have hh := congrArg Complex.re he
      simp at hh
      linarith
  have hzero : ComplexToolkit.boundaryRectIntegral E z w = 0 := by
    obtain ⟨ P, hP⟩ := hE
    exact boundaryRectIntegral_eq_zero_of_primitive E P U z w hcE hP hx hy
  have heq : (fun p : Complex => (p - c)⁻¹ * H ((p - c)⁻¹)) =
      (fun p => K p + E p) := by
    funext p
    dsimp only [K, E]
    ring
  rw [heq, boundaryRectIntegral_add K E z w
    (rectBoundaryIntegrable_of_continuousOn K U z w hcK hx hy)
    (rectBoundaryIntegrable_of_continuousOn E U z w hcE hx hy), hzero, add_zero]
  rw [show K = (fun p => H 0 * (p - c)⁻¹) from rfl,
    boundaryRectIntegral_const_mul, ComplexToolkit.boundaryRectIntegral_inv_sub z w c hr1 hr2 hi1 hi2]
  ring

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Filter Complex Set
open scoped Topology

/-- Finitely many analytic punctured germs glue to a genuine analytic extension.
The closed-domain DifferentiableOn hypothesis is retained at ordinary boundary points. -/
theorem finite_analytic_extension (f : Complex → Complex) (U : Set Complex)
    (S : Finset Complex) (A : Complex → Complex → Complex)
    (hf : DifferentiableOn Complex f (U \ (S : Set Complex)))
    (hA : ∀ c ∈ S, AnalyticAt Complex (A c) c)
    (heq : ∀ c ∈ S, f =ᶠ[𝓝[≠] c] A c) :
    ∃ F : Complex → Complex, DifferentiableOn Complex F U ∧
      ∀ z ∈ U \ (S : Set Complex), F z = f z := by
  classical
  let F : Complex → Complex := fun z => if z ∈ S then A z z else f z
  refine ⟨ F, ?_, ?_⟩
  · intro c hc
    by_cases hcs : c ∈ S
    · have hlocal : F =ᶠ[𝓝 c] A c := by
        have hpunct := heq c hcs
        change ∀ᶠ z in 𝓝[≠] c, f z = A c z at hpunct
        rw [eventually_nhdsWithin_iff] at hpunct
        have havoid : ∀ᶠ z in 𝓝 c, z ∉ S.erase c :=
          (S.erase c).isClosed.isOpen_compl.mem_nhds (by simp)
        filter_upwards [hpunct, havoid] with z hz hzs
        by_cases hzc : z = c
        · subst z
          simp [F, hcs]
        · have hn : z ∉ S := by
            intro hzS
            exact hzs (Finset.mem_erase.mpr ⟨ hzc, hzS⟩)
          simpa [F, hn] using hz hzc
      exact ((hA c hcs).differentiableAt.congr_of_eventuallyEq hlocal).differentiableWithinAt
    · have havoid : ∀ᶠ z in 𝓝 c, z ∉ S :=
          S.isClosed.isOpen_compl.mem_nhds hcs
      have hmem : U \ (S : Set Complex) ∈ 𝓝[U] c :=
        inter_mem self_mem_nhdsWithin (mem_nhdsWithin_of_mem_nhds havoid)
      have hdiff := (hf c ⟨ hc, hcs⟩).mono_of_mem_nhdsWithin hmem
      have hlocal : F =ᶠ[𝓝[U] c] f := by
        filter_upwards [mem_nhdsWithin_of_mem_nhds havoid] with z hz
        simp [F, hz]
      exact hdiff.congr_of_eventuallyEq hlocal (by simp [F, hcs])
  · intro z hz
    have hn : z ∉ S := hz.2
    simp [F, hn]

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex Filter Set
open scoped Topology

/-- Subtracting global singular tails leaves a holomorphic extension through finitely many points.
Only local tail decompositions are assumed here; the Laurent construction provides them. -/
theorem finite_tail_subtraction_extension
    (f : Complex → Complex) (U : Set Complex) (S : Finset Complex)
    (T A : Complex → Complex → Complex)
    (hf : DifferentiableOn Complex f (U \ (S : Set Complex)))
    (hT : ∀ d ∈ S, AnalyticOnNhd Complex (T d) {d}ᶜ)
    (hA : ∀ c ∈ S, AnalyticAt Complex (A c) c)
    (heq : ∀ c ∈ S, f =ᶠ[𝓝[≠] c] fun z => A c z + T c z) :
    ∃ F : Complex → Complex, DifferentiableOn Complex F U ∧
      ∀ z ∈ U \ (S : Set Complex), F z = f z - ∑ d ∈ S, T d z := by
  classical
  let B : Complex → Complex → Complex :=
    fun c z => A c z - ∑ d ∈ S.erase c, T d z
  have hB : ∀ c ∈ S, AnalyticAt Complex (B c) c := by
    intro c hc
    have hs : AnalyticAt Complex (fun z => ∑ d ∈ S.erase c, T d z) c := by
      apply Finset.analyticAt_fun_sum
      intro d hd
      obtain ⟨ hdc, hdS⟩ := Finset.mem_erase.mp hd
      exact hT d hdS c (by simpa using hdc.symm)
    exact (hA c hc).sub hs
  have hBT : ∀ c ∈ S,
      (fun z => f z - ∑ d ∈ S, T d z) =ᶠ[𝓝[≠] c] B c := by
    intro c hc
    filter_upwards [heq c hc] with z hz
    dsimp only [B]
    rw [hz, ← Finset.sum_erase_add S (fun d => T d z) hc]
    ring
  have hdiff : DifferentiableOn Complex (fun z => f z - ∑ d ∈ S, T d z)
      (U \ (S : Set Complex)) := by
    apply hf.sub
    apply DifferentiableOn.fun_sum
    intro d hd
    exact (hT d hd).differentiableOn.mono (fun z hz => by
      simp only [Set.mem_compl_iff, Set.mem_singleton_iff]
      intro he
      subst z
      exact hz.2 hd)
  exact finite_analytic_extension _ U S B hdiff hB hBT

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
open Complex Metric Set Filter
open scoped Topology Interval

/-- The actual four edges lie in the min/max rectangle. -/
theorem rectangle_horizontal_edge_mem (z w : Complex) (t : Real)
    (ht : t ∈ uIcc z.re w.re) :
    (t : Complex) + z.im * I ∈ ComplexToolkit.rectangle z w ∧
      (t : Complex) + w.im * I ∈ ComplexToolkit.rectangle z w := by
  obtain ⟨ ht1, ht2⟩ := ht
  constructor
  · simpa [ComplexToolkit.rectangle] using
      (show min z.re w.re ≤ t ∧ t ≤ max z.re w.re ∧
        min z.im w.im ≤ z.im ∧ z.im ≤ max z.im w.im from
        ⟨ ht1, ht2, min_le_left _ _, le_max_left _ _⟩)
  · simpa [ComplexToolkit.rectangle] using
      (show min z.re w.re ≤ t ∧ t ≤ max z.re w.re ∧
        min z.im w.im ≤ w.im ∧ w.im ≤ max z.im w.im from
        ⟨ ht1, ht2, min_le_right _ _, le_max_right _ _⟩)

theorem rectangle_vertical_edge_mem (z w : Complex) (t : Real)
    (ht : t ∈ uIcc z.im w.im) :
    (z.re : Complex) + t * I ∈ ComplexToolkit.rectangle z w ∧
      (w.re : Complex) + t * I ∈ ComplexToolkit.rectangle z w := by
  obtain ⟨ ht1, ht2⟩ := ht
  constructor
  · simpa [ComplexToolkit.rectangle] using
      (show min z.re w.re ≤ z.re ∧ z.re ≤ max z.re w.re ∧
        min z.im w.im ≤ t ∧ t ≤ max z.im w.im from
        ⟨ min_le_left _ _, le_max_left _ _, ht1, ht2⟩)
  · simpa [ComplexToolkit.rectangle] using
      (show min z.re w.re ≤ w.re ∧ w.re ≤ max z.re w.re ∧
        min z.im w.im ≤ t ∧ t ≤ max z.im w.im from
        ⟨ min_le_right _ _, le_max_right _ _, ht1, ht2⟩)

/-- Strict interior singularities do not meet any of the actual four edges. -/
theorem rectangle_edges_avoid_finite_interior (z w : Complex) (S : Finset Complex)
    (hS : ∀ c ∈ S, z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im) :
    (∀ t ∈ uIcc z.re w.re,
      (t : Complex) + z.im * I ∉ S ∧ (t : Complex) + w.im * I ∉ S) ∧
    (∀ t ∈ uIcc z.im w.im,
      (z.re : Complex) + t * I ∉ S ∧ (w.re : Complex) + t * I ∉ S) := by
  constructor
  · intro t ht
    constructor
    · intro hc
      have hh := (hS _ hc).2.2.1
      simp at hh
    · intro hc
      have hh := (hS _ hc).2.2.2
      simp at hh
  · intro t ht
    constructor
    · intro hc
      have hh := (hS _ hc).1
      simp at hh
    · intro hc
      have hh := (hS _ hc).2.1
      simp at hh

/-- Closed-rectangle punctured holomorphy gives the true isolated-singularity germ. -/
theorem rectangle_punctured_germ
    (f : Complex → Complex) (z w c : Complex) (S : Finset Complex)
    (hcS : c ∈ S)
    (hc : z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im)
    (hf : DifferentiableOn Complex f (ComplexToolkit.rectangle z w \ (S : Set Complex))) :
    ∀ᶠ p in 𝓝[≠] c, DifferentiableAt Complex f p := by
  let V : Set Complex := {p | z.re < p.re ∧ p.re < w.re ∧ z.im < p.im ∧ p.im < w.im}
  have hV : IsOpen V := by
    exact (isOpen_lt continuous_const Complex.continuous_re).inter
      ((isOpen_lt Complex.continuous_re continuous_const).inter
        ((isOpen_lt continuous_const Complex.continuous_im).inter
          (isOpen_lt Complex.continuous_im continuous_const)))
  have hcV : c ∈ V := hc
  have hVS : V \ ((S.erase c : Finset Complex) : Set Complex) ∈ 𝓝 c :=
    inter_mem (hV.mem_nhds hcV) ((S.erase c).isClosed.isOpen_compl.mem_nhds (by simp))
  have hne : ∀ᶠ p in 𝓝[≠] c, p ≠ c := self_mem_nhdsWithin
  filter_upwards [eventually_nhdsWithin_of_eventually_nhds hVS, hne] with p hp hpc
  have hpS : p ∉ S := by
    intro hps
    exact hp.2 (Finset.mem_erase.mpr ⟨ hpc, hps⟩)
  have hopen : IsOpen (V \ (S : Set Complex)) := hV.sdiff S.isClosed
  have hpV : p ∈ V \ (S : Set Complex) := ⟨ hp.1, hpS⟩
  apply hf.differentiableAt
  apply mem_of_superset (hopen.mem_nhds hpV)
  intro q hq
  have hzr : z.re ≤ w.re := le_of_lt (hc.1.trans hc.2.1)
  have hzi : z.im ≤ w.im := le_of_lt (hc.2.2.1.trans hc.2.2.2)
  refine ⟨ ?_, hq.2⟩
  change min z.re w.re ≤ q.re ∧ q.re ≤ max z.re w.re ∧
    min z.im w.im ≤ q.im ∧ q.im ≤ max z.im w.im
  rw [min_eq_left hzr, max_eq_right hzr, min_eq_left hzi, max_eq_right hzi]
  exact ⟨ hq.1.1.le, hq.1.2.1.le, hq.1.2.2.1.le, hq.1.2.2.2.le⟩

end ComplexToolkit.GlobalProofSupport

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex ComplexToolkit Metric Set Filter
open scoped Topology Interval

/-- Finite global tail subtraction evaluates the contour. Local decomposition comes from Laurent.
This statement does not assume any residue or contour identity. -/
theorem rectangle_integral_from_entire_tail_germs
    (f : Complex → Complex) (z w : Complex) (S : Finset Complex)
    (A H : Complex → Complex → Complex)
    (hf : DifferentiableOn Complex f (rectangle z w \ (S : Set Complex)))
    (hS : ∀ c ∈ S, z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im)
    (hA : ∀ c ∈ S, AnalyticAt Complex (A c) c)
    (hH : ∀ c ∈ S, Differentiable Complex (H c))
    (heq : ∀ c ∈ S, f =ᶠ[𝓝[≠] c]
      fun p => A c p + (p - c)⁻¹ * H c ((p - c)⁻¹)) :
    boundaryRectIntegral f z w = 2 * Real.pi * I * (∑ c ∈ S, H c 0) := by
  classical
  let U := rectangle z w \ (S : Set Complex)
  let T : Complex → Complex → Complex := fun c p => (p - c)⁻¹ * H c ((p - c)⁻¹)
  have hT : ∀ c ∈ S, AnalyticOnNhd Complex (T c) {c}ᶜ := by
    intro c hc p hp
    have hn : p - c ≠ 0 := sub_ne_zero.mpr (by simpa using hp)
    have hInv : AnalyticAt Complex (fun p : Complex => (p - c)⁻¹) p :=
      (analyticAt_id.sub analyticAt_const).inv hn
    have hHn : AnalyticAt Complex (H c) ((p - c)⁻¹) :=
      (Complex.analyticOnNhd_univ_iff_differentiable.mpr (hH c hc)) _ (mem_univ _)
    exact hInv.mul (hHn.comp (f := fun p : Complex => (p - c)⁻¹) hInv)
  obtain ⟨ F, hF, hFeq⟩ := finite_tail_subtraction_extension f (rectangle z w) S T A hf hT hA heq
  have hEdges := rectangle_edges_avoid_finite_interior z w S hS
  have hxU : ∀ t ∈ uIcc z.re w.re,
      (t : Complex) + z.im * I ∈ U ∧ (t : Complex) + w.im * I ∈ U := by
    intro t ht
    exact ⟨ ⟨ (rectangle_horizontal_edge_mem z w t ht).1, (hEdges.1 t ht).1⟩,
      ⟨ (rectangle_horizontal_edge_mem z w t ht).2, (hEdges.1 t ht).2⟩⟩
  have hyU : ∀ t ∈ uIcc z.im w.im,
      (z.re : Complex) + t * I ∈ U ∧ (w.re : Complex) + t * I ∈ U := by
    intro t ht
    exact ⟨ ⟨ (rectangle_vertical_edge_mem z w t ht).1, (hEdges.2 t ht).1⟩,
      ⟨ (rectangle_vertical_edge_mem z w t ht).2, (hEdges.2 t ht).2⟩⟩
  have hTc : ∀ c ∈ S, ContinuousOn (T c) U := by
    intro c hc
    apply (hT c hc).continuousOn.mono
    intro p hp
    simp only [mem_compl_iff, mem_singleton_iff]
    intro he
    subst p
    exact hp.2 hc
  have hsumc : ContinuousOn (fun p => ∑ c ∈ S, T c p) U :=
    continuousOn_finsetSum S hTc
  have hsumI := rectBoundaryIntegrable_of_continuousOn _ U z w hsumc hxU hyU
  have hFI := rectBoundaryIntegrable_of_continuousOn F (rectangle z w) z w hF.continuousOn
    (rectangle_horizontal_edge_mem z w) (rectangle_vertical_edge_mem z w)
  have hzero : boundaryRectIntegral F z w = 0 :=
    integral_boundary_rect_eq_zero F z w hF.continuousOn (hF.mono interior_subset)
  have hrepr : ∀ p ∈ U, f p = F p + ∑ c ∈ S, T c p := by
    intro p hp
    rw [hFeq p hp]
    ring
  have hint : boundaryRectIntegral f z w =
      boundaryRectIntegral (fun p => F p + ∑ c ∈ S, T c p) z w := by
    apply boundaryRectIntegral_congr_of_edges
    · intro t ht
      exact ⟨ hrepr _ (hxU t ht).1, hrepr _ (hxU t ht).2⟩
    · intro t ht
      exact ⟨ hrepr _ (hyU t ht).2, hrepr _ (hyU t ht).1⟩
  rw [hint, boundaryRectIntegral_add F _ z w hFI hsumI, hzero, zero_add,
    boundaryRectIntegral_sum S T z w
      (fun c hc => rectBoundaryIntegrable_of_continuousOn _ U z w (hTc c hc) hxU hyU)]
  calc
    _ = ∑ c ∈ S, 2 * Real.pi * I * H c 0 := by
      apply Finset.sum_congr rfl
      intro c hc
      exact boundaryRectIntegral_entire_inverse_tail (H c) z w c (hH c hc)
        (hS c hc).1 (hS c hc).2.1 (hS c hc).2.2.1 (hS c hc).2.2.2
    _ = _ := (Finset.mul_sum S (fun c => H c 0) (2 * Real.pi * I)).symm

end ComplexToolkit.GlobalProofSupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000

namespace ComplexToolkit.GlobalProofSupport
open Complex Filter Metric Set
open scoped Topology

/-- An exact constant small-circle coefficient is the defined residue. -/
theorem residue_eq_of_small_circle_coefficient (f : Complex → Complex) (c r : Complex)
    (R : Real) (hR : 0 < R)
    (hr : ∀ e : Real, 0 < e → e < R →
      r = (2 * Real.pi * I)⁻¹ * circleIntegral f c e) :
    ComplexToolkit.residue f c = r := by
  rw [ComplexToolkit.residue]
  apply Tendsto.limUnder_eq
  refine Filter.Tendsto.congr' ?_ tendsto_const_nhds
  change ∀ᶠ e in 𝓝[>] (0 : Real), r =
    (2 * Real.pi * I)⁻¹ * circleIntegral f c e
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
  refine ⟨ R, hR, fun e hed hep => ?_⟩
  have he : 0 < e := hep
  have helt : e < R := by
    simpa only [Real.dist_eq, sub_zero, abs_of_pos he] using hed
  exact hr e he helt

end ComplexToolkit.GlobalProofSupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000


namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex ComplexToolkit Metric Set Filter
open scoped Topology Interval

/-- Corrected rectangle residue theorem with arbitrary isolated singularities,
strictly interior exceptional set, and positive orientation. -/
theorem rectangle_residue_theorem_corrected
    (f : Complex → Complex) (z w : Complex) (S : Finset Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : DifferentiableOn Complex f (rectangle z w \ (S : Set Complex)))
    (hS : ∀ c ∈ S, z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im) :
    boundaryRectIntegral f z w = 2 * Real.pi * I * (∑ c ∈ S, residue f c) := by
  classical
  have hlocal : ∀ c ∈ S, ∃ A H : Complex → Complex,
      AnalyticAt Complex A c ∧ Differentiable Complex H ∧
      (f =ᶠ[𝓝[≠] c] fun p => A p + (p - c)⁻¹ * H ((p - c)⁻¹)) ∧
      H 0 = residue f c := by
    intro c hc
    have hpunct := rectangle_punctured_germ f z w c S hc (hS c hc) hf
    rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at hpunct
    obtain ⟨ R, hR, hpunct⟩ := hpunct
    let V : Set Complex := {p | 0 < dist p c ∧ dist p c < R}
    have hV : IsOpen V :=
      (isOpen_lt continuous_const (continuous_id.dist continuous_const)).inter
        (isOpen_lt (continuous_id.dist continuous_const) continuous_const)
    have hdiff : DifferentiableOn Complex f V := by
      intro p hp
      exact (hpunct hp.2 (dist_pos.mp hp.1)).differentiableWithinAt
    have han : AnalyticOn Complex f V :=
      (Complex.analyticOn_iff_differentiableOn hV).mpr hdiff
    obtain ⟨ A, H, hA, hH, heq, hcoeff⟩ :=
      ComplexToolkit.GlobalSeriesSupport.punctured_disk_entire_tail_split hR han
    have hAgerm : AnalyticAt Complex A c := hA c (mem_ball_self hR)
    have heqgerm : f =ᶠ[𝓝[≠] c] fun p => A p + (p - c)⁻¹ * H ((p - c)⁻¹) := by
      change ∀ᶠ p in 𝓝[≠] c, f p = A p + (p - c)⁻¹ * H ((p - c)⁻¹)
      rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
      refine ⟨ R, hR, fun p hp hpc => ?_⟩
      exact heq p ⟨ dist_pos.mpr hpc, hp⟩
    have hres : residue f c = H 0 :=
      residue_eq_of_small_circle_coefficient f c (H 0) R hR hcoeff
    exact ⟨ A, H, hAgerm, hH, heqgerm, hres.symm⟩
  choose! A H hA hH heq hres using hlocal
  rw [rectangle_integral_from_entire_tail_germs f z w S A H hf hS hA hH heq]
  congr 1
  apply Finset.sum_congr rfl
  intro c hc
  exact hres c hc

end ComplexToolkit.GlobalProofSupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalProofSupport
open Complex ComplexToolkit Set Metric

/-- Compactness of the actual closed rectangle. -/
theorem rectangle_isCompact (z w : Complex) : IsCompact (rectangle z w) := by
  have he : rectangle z w = uIcc z.re w.re ×ℂ uIcc z.im w.im := by
    ext p
    simp [rectangle, uIcc, Complex.reProdIm, and_assoc]
  rw [he]
  exact isCompact_uIcc.reProdIm isCompact_uIcc

/-- Rectangles are convex, so local meromorphic nontriviality propagates. -/
theorem rectangle_convex (z w : Complex) : Convex Real (rectangle z w) := by
  exact (convex_halfSpace_re_ge (min z.re w.re)).inter
    ((convex_halfSpace_re_le (max z.re w.re)).inter
      ((convex_halfSpace_im_ge (min z.im w.im)).inter
        (convex_halfSpace_im_le (max z.im w.im))))

theorem rectangle_mem_left_corner (z w : Complex) : z ∈ rectangle z w := by
  exact ⟨ min_le_left _ _, le_max_left _ _, min_le_left _ _, le_max_left _ _⟩

/-- Meromorphic order is finite everywhere in the rectangle if an analytic corner is nonzero. -/
theorem rectangle_meromorphic_order_finite (f : Complex → Complex) (z w : Complex)
    (hf : MeromorphicOn f (rectangle z w)) (hz : AnalyticAt Complex f z) (hn : f z ≠ 0) :
    ∀ c ∈ rectangle z w, meromorphicOrderAt f c ≠ ⊤ := by
  intro c hc
  have hord : meromorphicOrderAt f z = 0 := hz.meromorphicNFAt.meromorphicOrderAt_eq_zero_iff.mpr hn
  apply hf.meromorphicOrderAt_ne_top_of_isPreconnected
    (rectangle_convex z w).isPreconnected (rectangle_mem_left_corner z w) hc
  rw [hord]
  simp

end ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex Metric Set Filter
open scoped Topology

/-- Normalize the logarithmic derivative at removable points so arbitrary assigned values
cannot create artificial exceptional points in the argument principle. -/
theorem normalized_logDeriv_analyticAt_off_divisor
    (f : Complex → Complex) (U : Set Complex) (hf : MeromorphicOn f U)
    (c : Complex) (hc : c ∈ U) (ho : meromorphicOrderAt f c = 0) :
    AnalyticAt Complex (toMeromorphicNFOn (logDeriv f) U) c := by
  have hld : MeromorphicOn (logDeriv f) U := hf.logDeriv
  have hn : MeromorphicNFAt (toMeromorphicNFOn (logDeriv f) U) c :=
    meromorphicNFOn_toMeromorphicNFOn (logDeriv f) U hc
  apply hn.meromorphicOrderAt_nonneg_iff_analyticAt.mp
  have heq := hld.toMeromorphicNFOn_eq_self_on_nhdsNE hc
  rw [meromorphicOrderAt_congr heq]
  exact meromorphicOrderAt_logDeriv_nonneg (hf c hc) ho

/-- Boundary analytic nonvanishing makes normalization equal to the actual logarithmic derivative. -/
theorem normalized_logDeriv_boundary_eq
    (f : Complex → Complex) (U : Set Complex) (hf : MeromorphicOn f U)
    (c : Complex) (hc : c ∈ U) (ha : AnalyticAt Complex f c) (hn : f c ≠ 0) :
    toMeromorphicNFOn (logDeriv f) U c = logDeriv f c := by
  have hald : AnalyticAt Complex (logDeriv f) c := ha.deriv.div ha hn
  have hnf : MeromorphicNFAt (logDeriv f) c := hald.meromorphicNFAt
  rw [toMeromorphicNFOn_eq_toMeromorphicNFAt hf.logDeriv hc,
    toMeromorphicNFAt_eq_self.mpr hnf]

end ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalProofSupport
open Complex ComplexToolkit Metric Set Filter
open scoped Topology

/-- Residues depend only on the punctured holomorphic germ. -/
theorem residue_congr_punctured (f g : Complex → Complex) (c : Complex)
    (hf : ∀ᶠ z in 𝓝[≠] c, DifferentiableAt Complex f z)
    (hg : ∀ᶠ z in 𝓝[≠] c, DifferentiableAt Complex g z)
    (heq : f =ᶠ[𝓝[≠] c] g) : residue f c = residue g c := by
  change ∀ᶠ z in 𝓝[≠] c, f z = g z at heq
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at heq
  obtain ⟨ d, hd, heq⟩ := heq
  have hcirceq : ∀ᶠ e in 𝓝[>] (0 : Real), circleIntegral f c e = circleIntegral g c e := by
    rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
    refine ⟨ d, hd, fun e hed hep => ?_⟩
    have he : 0 < e := hep
    have helt : e < d := by
      simpa only [Real.dist_eq, sub_zero, abs_of_pos he] using hed
    apply circleIntegral.integral_congr he.le
    intro z hz
    have hzne : z ≠ c := by
      intro heq
      subst z
      have hh := Metric.mem_sphere.mp hz
      simp at hh
      linarith
    exact heq (by rw [Metric.mem_sphere.mp hz]; exact helt) hzne
  have h2pi : (2 * Real.pi * I : Complex) ≠ 0 := by simp [Real.pi_ne_zero, I_ne_zero]
  have he : ∀ᶠ e in 𝓝[>] (0 : Real), residue f c = residue g c := by
    filter_upwards [hcirceq, circleIntegral_eventually_eq_residue f c hf,
      circleIntegral_eventually_eq_residue g c hg] with e heq hcf hcg
    apply mul_left_cancel₀ h2pi
    rw [← hcf, ← hcg]
    exact heq
  obtain ⟨ e, he⟩ := he.exists
  exact he

end ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalProofSupport
open Complex Metric Set Filter
open scoped Topology

/-- Finite local meromorphic order guarantees a true punctured holomorphic logarithmic derivative. -/
theorem logDeriv_eventually_differentiableAt (f : Complex → Complex) (c : Complex)
    (hf : MeromorphicAt f c) (hn : meromorphicOrderAt f c ≠ ⊤) :
    ∀ᶠ z in 𝓝[≠] c, DifferentiableAt Complex (logDeriv f) z := by
  have he := (meromorphicOrderAt_ne_top_iff_eventually_ne_zero hf).mp hn
  filter_upwards [hf.eventually_analyticAt, he] with z hz hnz
  exact (hz.deriv.div hz hnz).differentiableAt

end ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Filter Complex
open scoped Topology

/-- A signed meromorphic order is the residue of the actual logarithmic derivative.
The factorization is a punctured germ, so the assigned value at the pole is irrelevant. -/
theorem residue_logDeriv_of_order (f : Complex → Complex) (c : Complex) (n : Int)
    (hf : MeromorphicAt f c) (hn : meromorphicOrderAt f c = (n : WithTop Int)) :
    ComplexToolkit.residue (logDeriv f) c = (n : Complex) := by
  obtain ⟨ g, hg, hgc, hfg⟩ := (meromorphicOrderAt_eq_int_iff hf).mp hn
  have hglog : AnalyticAt Complex (logDeriv g) c := by
    exact hg.deriv.div hg hgc
  have hnum : AnalyticAt Complex
      (fun z : Complex => (n : Complex) + (z - c) * logDeriv g z) c := by
    exact analyticAt_const.add ((analyticAt_id.sub analyticAt_const).mul hglog)
  have hgd : ∀ᶠ z in 𝓝 c, DifferentiableAt Complex g z :=
    Complex.analyticAt_iff_eventually_differentiableAt.mp hg
  have hgn : ∀ᶠ z in 𝓝 c, g z ≠ 0 :=
    hg.continuousAt.eventually_ne hgc
  have hlocal : ∀ᶠ z in 𝓝[≠] c,
      logDeriv f z = ((n : Complex) + (z - c) * logDeriv g z) / (z - c) ^ (1 : Nat) := by
    have hfg' : f =ᶠ[𝓝[≠] c] fun z => (z - c) ^ n * g z := by
      change ∀ᶠ z in 𝓝[≠] c, f z = (z - c) ^ n * g z
      filter_upwards [hfg] with z hz
      simpa only [smul_eq_mul] using hz
    filter_upwards [logDeriv_congr_nhdsNE hfg',
      eventually_nhdsWithin_of_eventually_nhds hgd,
      eventually_nhdsWithin_of_eventually_nhds hgn, self_mem_nhdsWithin] with z hz hd hgz hzc
    have hsub : DifferentiableAt Complex (fun z : Complex => z - c) z := by fun_prop
    have hzne : z - c ≠ 0 := sub_ne_zero.mpr hzc
    have hpne : (z - c) ^ n ≠ 0 := zpow_ne_zero n hzne
    rw [hz, logDeriv_fun_mul (f := fun w : Complex => (w - c) ^ n) (g := g)
      z hpne hgz (hsub.zpow (Or.inl hzne)) hd,
      logDeriv_fun_zpow (f := fun w : Complex => w - c) hsub n]
    have hlin : logDeriv (fun z : Complex => z - c) z = 1 / (z - c) := by
      simp [logDeriv_apply]
    rw [hlin, pow_one]
    field_simp
    <;> ring
  have hres := ComplexToolkit.residue_pole_order (logDeriv f)
    (fun z : Complex => (n : Complex) + (z - c) * logDeriv g z) c 1 (by norm_num) hnum hlocal
  simpa using hres

/-- The finite signed local order version, without choosing an integer externally. -/
theorem residue_logDeriv (f : Complex → Complex) (c : Complex)
    (hf : MeromorphicAt f c) (hn : meromorphicOrderAt f c ≠ ⊤) :
    ComplexToolkit.residue (logDeriv f) c = ((meromorphicOrderAt f c).untop₀ : Complex) := by
  apply residue_logDeriv_of_order f c _ hf
  exact (WithTop.coe_untop₀_of_ne_top hn).symm

end ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000

namespace ComplexToolkit.GlobalProofSupport
open Complex ComplexToolkit Metric Set

/-- Membership of the geometric interior is exactly the textbook strict inequalities. -/
theorem rectangle_interior_iff (z w c : Complex) (hz : z.re < w.re) (hw : z.im < w.im) :
    c ∈ interior (rectangle z w) ↔
      z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im := by
  have he : rectangle z w = uIcc z.re w.re ×ℂ uIcc z.im w.im := by
    ext p
    simp [rectangle, uIcc, Complex.reProdIm, and_assoc]
  rw [he, interior_reProdIm, uIcc_of_le hz.le, uIcc_of_le hw.le, interior_Icc, interior_Icc]
  simp [Complex.mem_reProdIm, and_assoc]

/-- Compact divisor support is strictly interior when boundary analytic values do not vanish. -/
theorem divisor_support_strictly_interior
    (f : Complex → Complex) (z w : Complex) (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : MeromorphicOn f (rectangle z w))
    (hb : ∀ c ∈ frontier (rectangle z w), AnalyticAt Complex f c ∧ f c ≠ 0) :
    ∀ c ∈ Function.support (MeromorphicOn.divisor f (rectangle z w)),
      z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im := by
  intro c hc
  have hcK : c ∈ rectangle z w :=
    (MeromorphicOn.divisor f (rectangle z w)).supportWithinDomain hc
  have hcB : c ∉ frontier (rectangle z w) := by
    intro hcb
    have hn := (hb c hcb).1.meromorphicNFAt.meromorphicOrderAt_eq_zero_iff.mpr (hb c hcb).2
    have hd := hf.divisor_apply hcK
    rw [hn] at hd
    have hne : MeromorphicOn.divisor f (rectangle z w) c ≠ 0 := hc
    exact hne (by simpa using hd)
  apply (rectangle_interior_iff z w c hz hw).mp
  exact (mem_interior_iff_notMem_frontier hcK).mpr hcB

end ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalBoundarySupport

open Complex Set
open scoped Interval

theorem rectangle_frontier_horizontal {z w : ℂ}
    (hre : z.re ≤ w.re) (him : z.im ≤ w.im) {t : ℝ} (ht : t ∈ uIcc z.re w.re) :
    (t : ℂ) + z.im * I ∈ frontier (Rectangle z w) ∧
      (t : ℂ) + w.im * I ∈ frontier (Rectangle z w) := by
  simp only [uIcc_of_le hre, mem_Icc] at ht
  simp [Rectangle, uIcc_of_le hre, uIcc_of_le him, frontier_reProdIm,
    frontier_Icc hre, frontier_Icc him, mem_reProdIm, ht]

theorem rectangle_frontier_vertical {z w : ℂ}
    (hre : z.re ≤ w.re) (him : z.im ≤ w.im) {t : ℝ} (ht : t ∈ uIcc z.im w.im) :
    (z.re : ℂ) + t * I ∈ frontier (Rectangle z w) ∧
      (w.re : ℂ) + t * I ∈ frontier (Rectangle z w) := by
  simp only [uIcc_of_le him, mem_Icc] at ht
  simp [Rectangle, uIcc_of_le hre, uIcc_of_le him, frontier_reProdIm,
    frontier_Icc hre, frontier_Icc him, mem_reProdIm, ht]

end ComplexToolkit.GlobalBoundarySupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex ComplexToolkit Set Metric Filter
open scoped Topology Interval

/-- The meromorphic argument principle with actual logarithmic derivative and signed orders.
Boundary hypotheses use the true geometric frontier. -/
theorem argument_principle_signed_divisor
    (f : Complex → Complex) (z w : Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : MeromorphicOn f (rectangle z w))
    (hb : ∀ c ∈ frontier (rectangle z w), AnalyticAt Complex f c ∧ f c ≠ 0) :
    boundaryRectIntegral (logDeriv f) z w =
      2 * Real.pi * I * ((∑ᶠ c ∈ rectangle z w, MeromorphicOn.divisor f (rectangle z w) c : Int) : Complex) := by
  classical
  let K := rectangle z w
  let D := MeromorphicOn.divisor f K
  have hfinite : D.support.Finite := D.finiteSupport (rectangle_isCompact z w)
  let S : Finset Complex := hfinite.toFinset
  let L : Complex → Complex := toMeromorphicNFOn (logDeriv f) K
  have hrect : K = Rectangle z w := by
    ext c
    simp [K, rectangle, Rectangle, uIcc, Complex.reProdIm, and_assoc]
  have hxB : ∀ t ∈ uIcc z.re w.re,
      (t : Complex) + z.im * I ∈ frontier K ∧ (t : Complex) + w.im * I ∈ frontier K := by
    intro t ht
    rw [hrect]
    exact ComplexToolkit.GlobalBoundarySupport.rectangle_frontier_horizontal hz.le hw.le ht
  have hyB : ∀ t ∈ uIcc z.im w.im,
      (z.re : Complex) + t * I ∈ frontier K ∧ (w.re : Complex) + t * I ∈ frontier K := by
    intro t ht
    rw [hrect]
    exact ComplexToolkit.GlobalBoundarySupport.rectangle_frontier_vertical hz.le hw.le ht
  have hzB : z ∈ frontier K := by
    have h := (hxB z.re (left_mem_uIcc)).1
    simpa only [Complex.re_add_im] using h
  have horders : ∀ c ∈ K, meromorphicOrderAt f c ≠ ⊤ :=
    rectangle_meromorphic_order_finite f z w hf (hb z hzB).1 (hb z hzB).2
  have hSinterior : ∀ c ∈ S,
      z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im := by
    intro c hc
    exact divisor_support_strictly_interior f z w hz hw hf hb c (hfinite.mem_toFinset.mp hc)
  have hLd : DifferentiableOn Complex L (K \ (S : Set Complex)) := by
    intro c hc
    have hord : meromorphicOrderAt f c = 0 := by
      have hnot : c ∉ D.support := by
        intro hmem
        exact hc.2 (hfinite.mem_toFinset.mpr hmem)
      have hzero : D c = 0 := by simpa only [Function.mem_support, not_not] using hnot
      have hdc := hf.divisor_apply hc.1
      have hle : meromorphicOrderAt f c ≠ ⊤ := horders c hc.1
      have hi := WithTop.coe_untop₀_of_ne_top hle
      rw [← hdc, hzero] at hi
      simpa using hi.symm
    exact (normalized_logDeriv_analyticAt_off_divisor f K hf c hc.1 hord).differentiableAt.differentiableWithinAt
  have hLres : ∀ c ∈ S, residue L c = (D c : Complex) := by
    intro c hc
    have hcK : c ∈ K := D.supportWithinDomain (hfinite.mem_toFinset.mp hc)
    have hactual := logDeriv_eventually_differentiableAt f c (hf c hcK) (horders c hcK)
    have heq : L =ᶠ[𝓝[≠] c] logDeriv f := hf.logDeriv.toMeromorphicNFOn_eq_self_on_nhdsNE hcK
    have hnorm : ∀ᶠ p in 𝓝[≠] c, DifferentiableAt Complex L p := by
      have hmer := (meromorphicNFOn_toMeromorphicNFOn (logDeriv f) K).meromorphicOn c hcK
      filter_upwards [hmer.eventually_analyticAt] with p hp
      exact hp.differentiableAt
    rw [residue_congr_punctured L (logDeriv f) c hnorm hactual heq, residue_logDeriv f c (hf c hcK) (horders c hcK)]
    rw [hf.divisor_apply hcK]
  have hboundary : boundaryRectIntegral (logDeriv f) z w = boundaryRectIntegral L z w := by
    apply boundaryRectIntegral_congr_of_edges
    · intro t ht
      have hp := (rectangle_horizontal_edge_mem z w t ht).1
      have hq := (rectangle_horizontal_edge_mem z w t ht).2
      exact ⟨ (normalized_logDeriv_boundary_eq f K hf _ hp (hb _ (hxB t ht).1).1 (hb _ (hxB t ht).1).2).symm,
        (normalized_logDeriv_boundary_eq f K hf _ hq (hb _ (hxB t ht).2).1 (hb _ (hxB t ht).2).2).symm⟩
    · intro t ht
      have hp := (rectangle_vertical_edge_mem z w t ht).2
      have hq := (rectangle_vertical_edge_mem z w t ht).1
      exact ⟨ (normalized_logDeriv_boundary_eq f K hf _ hp (hb _ (hyB t ht).2).1 (hb _ (hyB t ht).2).2).symm,
        (normalized_logDeriv_boundary_eq f K hf _ hq (hb _ (hyB t ht).1).1 (hb _ (hyB t ht).1).2).symm⟩
  rw [hboundary, rectangle_residue_theorem_corrected L z w S hz hw hLd hSinterior]
  have hsum : (∑ c ∈ S, residue L c) = ((∑ᶠ c ∈ K, D c : Int) : Complex) := by
    have hsub : (S : Set Complex) ⊆ K := by
      intro c hc
      exact D.supportWithinDomain (hfinite.mem_toFinset.mp hc)
    have hsupp : K ∩ D.support ⊆ (S : Set Complex) := by
      intro c hc
      exact hfinite.mem_toFinset.mpr hc.2
    rw [finsum_mem_eq_sum_of_subset _ hsupp hsub, Int.cast_sum]
    apply Finset.sum_congr rfl
    exact hLres
  rw [hsum]

end ComplexToolkit.GlobalProofSupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalBoundarySupport

open Complex Metric Set Filter
open scoped Topology

/-- Under Rouché's boundary inequality, the quotient (f+g)/f stays in the right
half-plane, so its principal logarithm is single valued along the whole contour. -/
lemma rouche_ratio_slitPlane {a b : ℂ} (h : ‖b‖ < ‖a‖) :
    (a + b) / a ∈ Complex.slitPlane := by
  have ha : a ≠ 0 := norm_pos_iff.mp (lt_of_le_of_lt (norm_nonneg b) h)
  have hnorm : ‖b / a‖ < 1 := by
    rw [norm_div]
    exact (div_lt_one (norm_pos_iff.mpr ha)).mpr h
  have H := Complex.mem_slitPlane_of_norm_lt_one hnorm
  have heq : (a + b) / a = 1 + b / a := by field_simp
  rw [heq]
  exact H

lemma rouche_sum_ne_zero {a b : ℂ} (h : ‖b‖ < ‖a‖) : a + b ≠ 0 := by
  intro he
  have hab : a = -b := eq_neg_of_add_eq_zero_left he
  exact (lt_irrefl ‖b‖) (by simpa only [hab, norm_neg] using h)

/-- Principal log of the ratio is an actual local primitive of the difference
of logarithmic derivatives; it avoids an integer-valued homotopy argument. -/
theorem rouche_hasDerivAt_log_ratio {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z)
    (h : ‖g z‖ < ‖f z‖) :
    HasDerivAt (fun w => Complex.log ((f w + g w) / f w))
      (logDeriv (fun w => f w + g w) z - logDeriv f z) z := by
  have hfne : f z ≠ 0 := norm_pos_iff.mp (lt_of_le_of_lt (norm_nonneg (g z)) h)
  have hsumne : f z + g z ≠ 0 := rouche_sum_ne_zero h
  have hdq : DifferentiableAt ℂ (fun w => (f w + g w) / f w) z := (hf.add hg).div hf hfne
  have hslit : (f z + g z) / f z ∈ Complex.slitPlane := rouche_ratio_slitPlane h
  have H : HasDerivAt (fun w => Complex.log ((f w + g w) / f w))
      (logDeriv (fun w => (f w + g w) / f w) z) z := by
    simpa only [logDeriv_apply] using hdq.hasDerivAt.clog hslit
  have hdiv := logDeriv_fun_div (f := fun w => f w + g w) (g := f)
    z hsumne hfne (hf.add hg) hf
  rw [hdiv] at H
  exact H

end ComplexToolkit.GlobalBoundarySupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalBoundarySupport

open Complex Set MeasureTheory
open scoped Interval

lemma continuousOn_logDeriv {f : ℂ → ℂ} {U : Set ℂ} (hU : IsOpen U)
    (hf : DifferentiableOn ℂ f U) (hn : ∀ z ∈ U, f z ≠ 0) :
    ContinuousOn (logDeriv f) U :=
  (hf.deriv hU).continuousOn.div hf.continuousOn hn

lemma boundaryRectIntegral_sub_on_edges
    {f g : ℂ → ℂ} {U : Set ℂ} {z w : ℂ}
    (hf : ContinuousOn f U) (hg : ContinuousOn g U)
    (hx : ∀ t ∈ uIcc z.re w.re,
      (t : ℂ) + z.im * I ∈ U ∧ (t : ℂ) + w.im * I ∈ U)
    (hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : ℂ) + t * I ∈ U ∧ (w.re : ℂ) + t * I ∈ U) :
    ComplexToolkit.boundaryRectIntegral (fun p => f p - g p) z w =
      ComplexToolkit.boundaryRectIntegral f z w - ComplexToolkit.boundaryRectIntegral g z w := by
  have hfh₁ : IntervalIntegrable (fun t : ℝ => f (t + z.im * I)) volume z.re w.re :=
    (hf.comp (by fun_prop) (fun t ht => (hx t ht).1)).intervalIntegrable
  have hfh₂ : IntervalIntegrable (fun t : ℝ => f (t + w.im * I)) volume z.re w.re :=
    (hf.comp (by fun_prop) (fun t ht => (hx t ht).2)).intervalIntegrable
  have hgh₁ : IntervalIntegrable (fun t : ℝ => g (t + z.im * I)) volume z.re w.re :=
    (hg.comp (by fun_prop) (fun t ht => (hx t ht).1)).intervalIntegrable
  have hgh₂ : IntervalIntegrable (fun t : ℝ => g (t + w.im * I)) volume z.re w.re :=
    (hg.comp (by fun_prop) (fun t ht => (hx t ht).2)).intervalIntegrable
  have hfv₁ : IntervalIntegrable (fun t : ℝ => f (z.re + t * I)) volume z.im w.im :=
    (hf.comp (by fun_prop) (fun t ht => (hy t ht).1)).intervalIntegrable
  have hfv₂ : IntervalIntegrable (fun t : ℝ => f (w.re + t * I)) volume z.im w.im :=
    (hf.comp (by fun_prop) (fun t ht => (hy t ht).2)).intervalIntegrable
  have hgv₁ : IntervalIntegrable (fun t : ℝ => g (z.re + t * I)) volume z.im w.im :=
    (hg.comp (by fun_prop) (fun t ht => (hy t ht).1)).intervalIntegrable
  have hgv₂ : IntervalIntegrable (fun t : ℝ => g (w.re + t * I)) volume z.im w.im :=
    (hg.comp (by fun_prop) (fun t ht => (hy t ht).2)).intervalIntegrable
  simp only [ComplexToolkit.boundaryRectIntegral,
    intervalIntegral.integral_sub hfh₁ hgh₁, intervalIntegral.integral_sub hfh₂ hgh₂,
    intervalIntegral.integral_sub hfv₁ hgv₁, intervalIntegral.integral_sub hfv₂ hgv₂,
    smul_eq_mul]
  ring

/-- Rouché's strict inequality provides a principal-log primitive on a domain
containing all actual four edges, hence the log-derivative contour integrals agree. -/
theorem rouche_logDeriv_rect_integral_eq
    {f g : ℂ → ℂ} {U : Set ℂ} (hU : IsOpen U) (z w : ℂ)
    (hf : DifferentiableOn ℂ f U) (hg : DifferentiableOn ℂ g U)
    (hsmall : ∀ p ∈ U, ‖g p‖ < ‖f p‖)
    (hx : ∀ t ∈ uIcc z.re w.re,
      (t : ℂ) + z.im * I ∈ U ∧ (t : ℂ) + w.im * I ∈ U)
    (hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : ℂ) + t * I ∈ U ∧ (w.re : ℂ) + t * I ∈ U) :
    ComplexToolkit.boundaryRectIntegral (logDeriv (fun p => f p + g p)) z w =
      ComplexToolkit.boundaryRectIntegral (logDeriv f) z w := by
  have hfn : ∀ p ∈ U, f p ≠ 0 := fun p hp =>
    norm_pos_iff.mp (lt_of_le_of_lt (norm_nonneg (g p)) (hsmall p hp))
  have hsn : ∀ p ∈ U, f p + g p ≠ 0 := fun p hp => rouche_sum_ne_zero (hsmall p hp)
  have hcf := continuousOn_logDeriv hU hf hfn
  have hcs : ContinuousOn (logDeriv (fun p => f p + g p)) U :=
    continuousOn_logDeriv hU (hf.add hg) hsn
  have H := ComplexToolkit.GlobalProofSupport.boundaryRectIntegral_eq_zero_of_primitive
    (fun p => logDeriv (fun q => f q + g q) p - logDeriv f p)
    (fun p => Complex.log ((f p + g p) / f p)) U z w (hcs.sub hcf)
    (fun p hp => rouche_hasDerivAt_log_ratio
      (hf.differentiableAt (hU.mem_nhds hp)) (hg.differentiableAt (hU.mem_nhds hp))
      (hsmall p hp)) hx hy
  rw [boundaryRectIntegral_sub_on_edges hcs hcf hx hy] at H
  exact sub_eq_zero.mp H

end ComplexToolkit.GlobalBoundarySupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalBoundarySupport

open Complex Set MeasureTheory
open scoped Interval

/-- Boundary-only Rouché inequality is enough: continuity constructs the open
inequality domain containing the actual contour. Nothing is assumed inside the rectangle. -/
theorem rouche_logDeriv_rect_integral_eq_of_boundary
    {f g : ℂ → ℂ} {V B : Set ℂ} (hV : IsOpen V) (z w : ℂ)
    (hf : DifferentiableOn ℂ f V) (hg : DifferentiableOn ℂ g V)
    (hBV : B ⊆ V) (hsmall : ∀ p ∈ B, ‖g p‖ < ‖f p‖)
    (hx : ∀ t ∈ uIcc z.re w.re,
      (t : ℂ) + z.im * I ∈ B ∧ (t : ℂ) + w.im * I ∈ B)
    (hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : ℂ) + t * I ∈ B ∧ (w.re : ℂ) + t * I ∈ B) :
    ComplexToolkit.boundaryRectIntegral (logDeriv (fun p => f p + g p)) z w =
      ComplexToolkit.boundaryRectIntegral (logDeriv f) z w := by
  let U : Set ℂ := V ∩ {p | ‖g p‖ < ‖f p‖}
  have hopen : IsOpen U := by
    have hpair : ContinuousOn (fun p => (‖g p‖, ‖f p‖)) V :=
      hg.continuousOn.norm.prodMk hf.continuousOn.norm
    exact hpair.isOpen_inter_preimage hV (isOpen_lt continuous_fst continuous_snd)
  have hBU : B ⊆ U := fun p hp => ⟨hBV hp, hsmall p hp⟩
  apply rouche_logDeriv_rect_integral_eq hopen z w (hf.mono inter_subset_left)
    (hg.mono inter_subset_left) (fun p hp => hp.2)
  · intro t ht; exact ⟨hBU (hx t ht).1, hBU (hx t ht).2⟩
  · intro t ht; exact ⟨hBU (hy t ht).1, hBU (hy t ht).2⟩

end ComplexToolkit.GlobalBoundarySupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


open Complex Metric Set Filter Function
open scoped Topology BigOperators

namespace ComplexToolkit.GlobalSeriesSupport

/-- Compatibility of the signed meromorphic divisor and natural analytic zero order,
including the common junk-value convention at locally identically zero germs. -/
theorem analytic_divisor_eq_nat_order
    {f : ℂ → ℂ} {K : Set ℂ} (hf : AnalyticOnNhd ℂ f K) {z : ℂ} (hz : z ∈ K) :
    MeromorphicOn.divisor f K z = (analyticOrderNatAt f z : ℤ) := by
  rw [MeromorphicOn.AnalyticOnNhd.divisor_apply hf hz]
  cases horder : analyticOrderAt f z with
  | top => simp only [horder, ENat.map_top, WithTop.untop₀_top,
      analyticOrderNatAt, ENat.toNat_top, Nat.cast_zero]
  | coe m => simp only [horder, ENat.map_natCast, WithTop.untop₀_coe,
      analyticOrderNatAt, ENat.toNat_coe]

/-- The natural-order support on a compact analytic domain is finite. -/
theorem analytic_nat_order_support_finite
    {f : ℂ → ℂ} {K : Set ℂ} (hK : IsCompact K) (hf : AnalyticOnNhd ℂ f K) :
    (K ∩ Function.support (analyticOrderNatAt f)).Finite := by
  apply ((MeromorphicOn.divisor f K).finiteSupport hK).subset
  intro z hz
  change MeromorphicOn.divisor f K z ≠ 0
  rw [analytic_divisor_eq_nat_order hf hz.1]
  exact_mod_cast hz.2

/-- Signed divisor sum is exactly natural zero count for an analytic compact domain. -/
theorem analytic_divisor_sum_eq_nat_zeroCount
    {f : ℂ → ℂ} {K : Set ℂ} (hK : IsCompact K) (hf : AnalyticOnNhd ℂ f K) :
    (∑ᶠ z ∈ K, MeromorphicOn.divisor f K z) =
      ((∑ᶠ z ∈ K, analyticOrderNatAt f z : ℕ) : ℤ) := by
  classical
  have hs := analytic_nat_order_support_finite hK hf
  let s : Finset ℂ := hs.toFinset
  have hsub : (s : Set ℂ) ⊆ K := by
    intro z hz
    exact (hs.mem_toFinset.mp hz).1
  have hsupportNat : K ∩ Function.support (analyticOrderNatAt f) ⊆ (s : Set ℂ) := by
    intro z hz
    exact hs.mem_toFinset.mpr hz
  have hsupportDiv : K ∩ Function.support (MeromorphicOn.divisor f K) ⊆ (s : Set ℂ) := by
    intro z hz
    apply hs.mem_toFinset.mpr
    refine ⟨hz.1, ?_⟩
    change analyticOrderNatAt f z ≠ 0
    intro he
    have hd := analytic_divisor_eq_nat_order hf hz.1
    rw [he, Nat.cast_zero] at hd
    exact hz.2 hd
  rw [finsum_mem_eq_sum_of_subset _ hsupportDiv hsub,
    finsum_mem_eq_sum_of_subset _ hsupportNat hsub, Nat.cast_sum]
  apply Finset.sum_congr rfl
  intro z hz
  exact analytic_divisor_eq_nat_order hf (hsub hz)

/-- A nontrivial analytic function has only finitely many zeros on a compact connected set. -/
theorem finite_zeros_on_compact_connected
    {f : ℂ → ℂ} {K : Set ℂ} (hK : IsCompact K) (hconn : IsConnected K)
    (hf : AnalyticOnNhd ℂ f K) {x : ℂ} (hx : x ∈ K) (hfx : f x ≠ 0) :
    Set.Finite {z : ℂ | z ∈ K ∧ f z = 0} := by
  have hs := hK.finite_sdiff_of_mem_codiscreteWithin
    (hf.preimage_zero_mem_codiscreteWithin hfx hx hconn)
  convert hs using 1
  ext z
  simp only [Set.mem_ofPred_eq, Set.mem_sdiff, Set.mem_preimage,
    Set.mem_compl_iff, Set.mem_singleton_iff, not_not]

end ComplexToolkit.GlobalSeriesSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


open Complex Set
open scoped Topology Interval

namespace ComplexToolkit.GlobalSeriesSupport

theorem toolkit_rectangle_eq_mathlib (z w : ℂ) :
    ComplexToolkit.rectangle z w = Complex.Rectangle z w := by
  ext p
  simp only [ComplexToolkit.rectangle, Complex.Rectangle, Complex.mem_reProdIm,
    Set.uIcc, Set.mem_Icc, Set.mem_ofPred_eq]
  tauto

theorem isCompact_toolkit_rectangle (z w : ℂ) :
    IsCompact (ComplexToolkit.rectangle z w) := by
  rw [toolkit_rectangle_eq_mathlib, Complex.rectangle_eq_convexHull]
  exact (by simp : Set.Finite {z, z.re + w.im * I, w.re + z.im * I, w}).isCompact_convexHull ℝ

theorem isConnected_toolkit_rectangle (z w : ℂ) :
    IsConnected (ComplexToolkit.rectangle z w) := by
  rw [toolkit_rectangle_eq_mathlib, Complex.rectangle_eq_convexHull]
  apply (convex_convexHull ℝ _).isConnected
  refine ⟨z, subset_convexHull ℝ _ ?_⟩
  simp

end ComplexToolkit.GlobalSeriesSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalBoundarySupport

open Complex ComplexToolkit Set MeasureTheory
open scoped Interval BigOperators

/-- Algebraic last step of Rouché: the argument-principle identities are converted
to equal natural zero counts. The separate contour equality is derived, not assumed. -/
theorem rouche_zeroCount_of_divisor_integral_identities
    (f g : ℂ → ℂ) (z w : ℂ) (V : Set ℂ) (hV : IsOpen V)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hKV : rectangle z w ⊆ V)
    (hf : DifferentiableOn ℂ f V) (hg : DifferentiableOn ℂ g V)
    (hsmall : ∀ p ∈ frontier (rectangle z w), ‖g p‖ < ‖f p‖)
    (hargf : boundaryRectIntegral (logDeriv f) z w =
      2 * Real.pi * I * ((∑ᶠ c ∈ rectangle z w,
        MeromorphicOn.divisor f (rectangle z w) c : ℤ) : ℂ))
    (hargs : boundaryRectIntegral (logDeriv (fun p => f p + g p)) z w =
      2 * Real.pi * I * ((∑ᶠ c ∈ rectangle z w,
        MeromorphicOn.divisor (fun p => f p + g p) (rectangle z w) c : ℤ) : ℂ)) :
    zeroCount f z w = zeroCount (fun p => f p + g p) z w := by
  have heqrect := ComplexToolkit.GlobalSeriesSupport.toolkit_rectangle_eq_mathlib z w
  have hx : ∀ t ∈ uIcc z.re w.re,
      (t : ℂ) + z.im * I ∈ frontier (rectangle z w) ∧
      (t : ℂ) + w.im * I ∈ frontier (rectangle z w) := by
    intro t ht
    rw [heqrect]
    exact rectangle_frontier_horizontal hz.le hw.le ht
  have hy : ∀ t ∈ uIcc z.im w.im,
      (z.re : ℂ) + t * I ∈ frontier (rectangle z w) ∧
      (w.re : ℂ) + t * I ∈ frontier (rectangle z w) := by
    intro t ht
    rw [heqrect]
    exact rectangle_frontier_vertical hz.le hw.le ht
  have hB : frontier (rectangle z w) ⊆ V := by
    intro p hp
    apply hKV
    simpa only [(ComplexToolkit.GlobalSeriesSupport.isCompact_toolkit_rectangle z w).isClosed.closure_eq] using
      (frontier_subset_closure hp)
  have hint := rouche_logDeriv_rect_integral_eq_of_boundary hV z w hf hg hB hsmall hx hy
  have hanf : AnalyticOnNhd ℂ f (rectangle z w) := fun p hp =>
    hf.analyticAt (hV.mem_nhds (hKV hp))
  have hans : AnalyticOnNhd ℂ (fun p => f p + g p) (rectangle z w) := fun p hp =>
    (hf.add hg).analyticAt (hV.mem_nhds (hKV hp))
  have hDf := ComplexToolkit.GlobalSeriesSupport.analytic_divisor_sum_eq_nat_zeroCount
    (ComplexToolkit.GlobalSeriesSupport.isCompact_toolkit_rectangle z w) hanf
  have hDs := ComplexToolkit.GlobalSeriesSupport.analytic_divisor_sum_eq_nat_zeroCount
    (ComplexToolkit.GlobalSeriesSupport.isCompact_toolkit_rectangle z w) hans
  rw [hargf, hargs] at hint
  rw [hDf, hDs] at hint
  have hn : (2 * Real.pi * I : ℂ) ≠ 0 := Complex.two_pi_I_ne_zero
  have hcounts := mul_left_cancel₀ hn hint
  unfold zeroCount
  exact_mod_cast hcounts.symm

end ComplexToolkit.GlobalBoundarySupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.GlobalProofSupport
open Complex ComplexToolkit Set Metric Filter
open scoped Topology Interval

/-- Textbook Rouche theorem on a positively oriented rectangle.
Only the true frontier needs the strict inequality. -/
theorem rouche_corrected
    (f g : Complex → Complex) (z w : Complex) (V : Set Complex) (hV : IsOpen V)
    (hz : z.re < w.re) (hw : z.im < w.im) (hKV : rectangle z w ⊆ V)
    (hf : DifferentiableOn Complex f V) (hg : DifferentiableOn Complex g V)
    (hsmall : ∀ p ∈ frontier (rectangle z w), norm (g p) < norm (f p)) :
    ComplexToolkit.zeroCount f z w = ComplexToolkit.zeroCount (fun p => f p + g p) z w := by
  have hB : frontier (rectangle z w) ⊆ V := by
    intro p hp
    apply hKV
    exact (rectangle_isCompact z w).isClosed.closure_eq ▸ frontier_subset_closure hp
  have hanf : AnalyticOnNhd Complex f (rectangle z w) := fun p hp =>
    hf.analyticAt (hV.mem_nhds (hKV hp))
  have hans : AnalyticOnNhd Complex (fun p => f p + g p) (rectangle z w) := fun p hp =>
    (hf.add hg).analyticAt (hV.mem_nhds (hKV hp))
  have hbf : ∀ p ∈ frontier (rectangle z w), AnalyticAt Complex f p ∧ f p ≠ 0 := by
    intro p hp
    refine ⟨ hf.analyticAt (hV.mem_nhds (hB hp)), ?_⟩
    exact norm_pos_iff.mp ((norm_nonneg (g p)).trans_lt (hsmall p hp))
  have hbs : ∀ p ∈ frontier (rectangle z w),
      AnalyticAt Complex (fun p => f p + g p) p ∧ f p + g p ≠ 0 := by
    intro p hp
    exact ⟨ (hf.add hg).analyticAt (hV.mem_nhds (hB hp)),
      ComplexToolkit.GlobalBoundarySupport.rouche_sum_ne_zero (hsmall p hp)⟩
  have hargf := argument_principle_signed_divisor f z w hz hw hanf.meromorphicOn hbf
  have hargs := argument_principle_signed_divisor (fun p => f p + g p) z w hz hw hans.meromorphicOn hbs
  exact ComplexToolkit.GlobalBoundarySupport.rouche_zeroCount_of_divisor_integral_identities f g z w V hV hz hw hKV hf hg hsmall hargf hargs

end ComplexToolkit.GlobalProofSupport

