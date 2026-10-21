import Mathlib
set_option maxHeartbeats 1000000


open Complex Metric Set Filter
open scoped Topology

namespace ComplexToolkit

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

end ComplexToolkit



open Complex Metric Set Filter MeasureTheory
open scoped Topology BigOperators

namespace ComplexToolkit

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

end ComplexToolkit



open Complex Metric Set Filter
open scoped Topology

namespace ComplexToolkit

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

end ComplexToolkit



open Complex Metric Set Filter
open scoped Topology BigOperators

namespace ComplexToolkit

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

end ComplexToolkit



open Complex Metric Set Filter
open scoped Topology BigOperators

namespace ComplexToolkit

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

end ComplexToolkit


namespace ComplexToolkit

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

end ComplexToolkit



open Set

namespace ComplexToolkit.LaurentSupport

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

end ComplexToolkit.LaurentSupport


namespace ComplexToolkit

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
  exact ⟨a, ha, ComplexToolkit.LaurentSupport.principal_part_trichotomy a⟩

end ComplexToolkit
