import Mathlib

namespace ComplexToolkit
open Real Set MeasureTheory
open scoped Interval

/-- The first half of Jordan's angular exponential estimate. -/
theorem jordan_half_exponential_bound (a R : ℝ) (ha : 0 < a) (hR : 0 < R) :
    (∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-a * R * Real.sin θ)) ≤
      Real.pi / (2 * a * R) := by
  let k : ℝ := 2 * a * R / Real.pi
  have hk : 0 < k := by dsimp [k]; positivity
  have hs : (∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-a * R * Real.sin θ)) ≤
      ∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-k * θ) := by
    apply intervalIntegral.integral_mono_on Real.pi_div_two_pos.le
      ((show Continuous (fun θ : ℝ => Real.exp (-a * R * Real.sin θ)) from by fun_prop).intervalIntegrable _ _)
      ((show Continuous (fun θ : ℝ => Real.exp (-k * θ)) from by fun_prop).intervalIntegrable _ _)
    intro θ hθ
    apply Real.exp_le_exp.mpr
    have h := Real.mul_le_sin hθ.1 hθ.2
    have hh := mul_le_mul_of_nonneg_left h (show 0 ≤ a * R by positivity)
    have he : a * R * (2 / Real.pi * θ) = k * θ := by dsimp [k]; ring
    rw [he] at hh
    calc
      _ = -(a * R * Real.sin θ) := by ring
      _ ≤ -(k * θ) := neg_le_neg hh
      _ = _ := by ring
  have hi : (∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-k * θ)) =
      (1 - Real.exp (-k * (Real.pi / 2))) / k := by
    have hd : ∀ θ ∈ Set.uIcc (0 : ℝ) (Real.pi / 2),
        HasDerivAt (fun θ : ℝ => -k⁻¹ * Real.exp (-k * θ)) (Real.exp (-k * θ)) θ := by
      intro θ hθ
      have h := ((hasDerivAt_id θ).const_mul (-k)).exp.const_mul (-k⁻¹)
      dsimp only [id_eq] at h
      convert h using 1 <;> field_simp [hk.ne'] <;> ring
    rw [intervalIntegral.integral_eq_sub_of_hasDerivAt
      (f := fun θ : ℝ => -k⁻¹ * Real.exp (-k * θ)) hd ((show Continuous (fun θ : ℝ => Real.exp (-k * θ)) from by fun_prop).intervalIntegrable _ _)]
    simp only [mul_zero, Real.exp_zero, mul_one]
    ring
  calc
    _ ≤ (1 - Real.exp (-k * (Real.pi / 2))) / k := hs.trans_eq hi
    _ ≤ 1 / k := (div_le_div_iff_of_pos_right hk).mpr (by linarith [Real.exp_pos (-k * (Real.pi / 2))])
    _ = _ := by dsimp [k]; field_simp <;> ring

/-- The uniform bound that makes Jordan's lemma require no polynomial decay rate. -/
theorem jordan_exponential_bound (a R : ℝ) (ha : 0 < a) (hR : 0 < R) :
    R * (∫ θ in (0 : ℝ)..Real.pi, Real.exp (-a * R * Real.sin θ)) ≤ Real.pi / a := by
  have hsym : (∫ θ in Real.pi / 2..Real.pi, Real.exp (-a * R * Real.sin θ)) =
      ∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-a * R * Real.sin θ) := by
    have h := intervalIntegral.integral_comp_sub_left
      (fun θ : ℝ => Real.exp (-a * R * Real.sin θ)) Real.pi
      (a := 0) (b := Real.pi / 2)
    have hp : Real.pi - Real.pi / 2 = Real.pi / 2 := by ring
    simpa only [Real.sin_pi_sub, hp, sub_zero] using h.symm
  have hsplit : (∫ θ in (0 : ℝ)..Real.pi, Real.exp (-a * R * Real.sin θ)) =
      2 * (∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-a * R * Real.sin θ)) := by
    rw [← intervalIntegral.integral_add_adjacent_intervals
      (show IntervalIntegrable (fun θ : ℝ => Real.exp (-a * R * Real.sin θ)) volume 0 (Real.pi / 2) by exact (show Continuous (fun θ : ℝ => Real.exp (-a * R * Real.sin θ)) from by fun_prop).intervalIntegrable _ _)
      (show IntervalIntegrable (fun θ : ℝ => Real.exp (-a * R * Real.sin θ)) volume (Real.pi / 2) Real.pi by exact (show Continuous (fun θ : ℝ => Real.exp (-a * R * Real.sin θ)) from by fun_prop).intervalIntegrable _ _), hsym]
    ring
  rw [hsplit]
  have h := mul_le_mul_of_nonneg_left (jordan_half_exponential_bound a R ha hR)
    (show 0 ≤ 2 * R by positivity)
  calc
    _ = (2 * R) * (∫ θ in (0 : ℝ)..Real.pi / 2, Real.exp (-a * R * Real.sin θ)) := by ring
    _ ≤ (2 * R) * (Real.pi / (2 * a * R)) := h
    _ = _ := by field_simp <;> ring

end ComplexToolkit


namespace ComplexToolkit
open Complex Real Metric Set Filter MeasureTheory
open scoped Topology Interval

/-- The actual positively oriented upper semicircle integrand, including dz/dθ. -/
noncomputable def jordanArcIntegrand (f : ℂ → ℂ) (a R θ : ℝ) : ℂ :=
  deriv (circleMap 0 R) θ * (f (circleMap 0 R θ) *
    Complex.exp ((a : ℂ) * I * circleMap 0 R θ))

noncomputable def jordanUpperArcIntegral (f : ℂ → ℂ) (a R : ℝ) : ℂ :=
  ∫ θ in (0 : ℝ)..Real.pi, jordanArcIntegrand f a R θ

theorem jordan_circleMap_im (R θ : ℝ) :
    (circleMap 0 R θ).im = R * Real.sin θ := by
  simp [circleMap, Complex.mul_im, Complex.exp_ofReal_mul_I_im]

theorem norm_jordanArcIntegrand (f : ℂ → ℂ) (a R θ : ℝ) (hR : 0 < R) :
    ‖jordanArcIntegrand f a R θ‖ =
      R * ‖f (circleMap 0 R θ)‖ * Real.exp (-a * R * Real.sin θ) := by
  have hr : ((a : ℂ) * I * circleMap 0 R θ).re = -a * R * Real.sin θ := by
    simp only [Complex.mul_re, Complex.mul_im, Complex.ofReal_re, Complex.ofReal_im,
      Complex.I_re, Complex.I_im, mul_zero, zero_mul, sub_zero, zero_add,
      jordan_circleMap_im]
    ring
  simp only [jordanArcIntegrand, deriv_circleMap, norm_mul, Complex.norm_I,
    norm_circleMap_zero, abs_of_pos hR, mul_one, Complex.norm_exp, hr]
  ring

/-- The Jordan bound for an arbitrary function bounded on the upper arc. -/
theorem jordan_upper_arc_bound (f : ℂ → ℂ) (a R M : ℝ)
    (ha : 0 < a) (hR : 0 < R) (hM : 0 ≤ M)
    (hf : ∀ θ ∈ Icc (0 : ℝ) Real.pi, ‖f (circleMap 0 R θ)‖ ≤ M) :
    ‖jordanUpperArcIntegral f a R‖ ≤ M * Real.pi / a := by
  have hbound : ‖jordanUpperArcIntegral f a R‖ ≤
      ∫ θ in (0 : ℝ)..Real.pi, M * R * Real.exp (-a * R * Real.sin θ) := by
    apply intervalIntegral.norm_integral_le_of_norm_le Real.pi_pos.le
    · filter_upwards [] with θ hθ
      rw [norm_jordanArcIntegrand f a R θ hR]
      have h := mul_le_mul_of_nonneg_left (hf θ (Ioc_subset_Icc_self hθ)) hR.le
      have hh := mul_le_mul_of_nonneg_right h (Real.exp_pos (-a * R * Real.sin θ)).le
      nlinarith
    · exact (show Continuous (fun θ : ℝ => M * R * Real.exp (-a * R * Real.sin θ)) from by fun_prop).intervalIntegrable _ _
  rw [intervalIntegral.integral_const_mul] at hbound
  have h := mul_le_mul_of_nonneg_left (jordan_exponential_bound a R ha hR) hM
  calc
    _ ≤ (M * R) * (∫ θ in (0 : ℝ)..Real.pi, Real.exp (-a * R * Real.sin θ)) := hbound
    _ = M * (R * (∫ θ in (0 : ℝ)..Real.pi, Real.exp (-a * R * Real.sin θ))) := by ring
    _ ≤ M * (Real.pi / a) := h
    _ = _ := by ring

/-- Uniform decay in the closed upper half-plane gives the actual general Jordan limit. -/
theorem jordan_lemma_uniform_decay (f : ℂ → ℂ) (a : ℝ) (ha : 0 < a)
    (hdecay : ∀ ε : ℝ, 0 < ε → ∃ B : ℝ, 0 < B ∧
      ∀ z : ℂ, B ≤ ‖z‖ → 0 ≤ z.im → ‖f z‖ ≤ ε) :
    Tendsto (jordanUpperArcIntegral f a) atTop (𝓝 0) := by
  apply Metric.tendsto_atTop.mpr
  intro ε hε
  let δ : ℝ := ε * a / (2 * Real.pi)
  have hδ : 0 < δ := by dsimp [δ]; positivity
  obtain ⟨B, hB, hfB⟩ := hdecay δ hδ
  refine ⟨max B 1, fun R hR => ?_⟩
  have hRp : 0 < R := lt_of_lt_of_le zero_lt_one ((le_max_right B 1).trans hR)
  have hb : ‖jordanUpperArcIntegral f a R‖ ≤ δ * Real.pi / a := by
    apply jordan_upper_arc_bound f a R δ ha hRp hδ.le
    intro θ hθ
    apply hfB
    · simpa only [norm_circleMap_zero, abs_of_pos hRp] using (le_max_left B 1).trans hR
    · change 0 ≤ (circleMap 0 R θ).im
      rw [jordan_circleMap_im]
      exact mul_nonneg hRp.le (Real.sin_nonneg_of_nonneg_of_le_pi hθ.1 hθ.2)
  have hvalue : δ * Real.pi / a = ε / 2 := by
    dsimp [δ]
    field_simp
    <;> ring
  rw [dist_zero_right]
  rw [hvalue] at hb
  exact hb.trans_lt (by linarith)

/-- Continuity outside finitely many exceptional points makes the contour integrals genuine. -/
theorem jordan_arc_eventually_integrable (f : ℂ → ℂ) (a : ℝ) (S : Finset ℂ)
    (hc : ContinuousOn f ({z : ℂ | 0 ≤ z.im} \ (S : Set ℂ))) :
    ∀ᶠ R : ℝ in atTop,
      IntervalIntegrable (jordanArcIntegrand f a R) volume 0 Real.pi := by
  obtain ⟨B, hB, hSB⟩ := S.finite_toSet.isCompact.isBounded.subset_closedBall_lt (0 : ℝ) (0 : ℂ)
  filter_upwards [eventually_ge_atTop (B + 1)] with R hR
  have hRp : 0 < R := by linarith
  have hmaps : MapsTo (circleMap 0 R) (Icc (0 : ℝ) Real.pi)
      ({z : ℂ | 0 ≤ z.im} \ (S : Set ℂ)) := by
    intro θ hθ
    refine ⟨?_, ?_⟩
    · change 0 ≤ (circleMap 0 R θ).im
      rw [jordan_circleMap_im]
      exact mul_nonneg hRp.le (Real.sin_nonneg_of_nonneg_of_le_pi hθ.1 hθ.2)
    · intro hs
      have hh := mem_closedBall.mp (hSB hs)
      rw [dist_zero_right, norm_circleMap_zero, abs_of_pos hRp] at hh
      linarith
  have hfarc : ContinuousOn (fun θ => f (circleMap 0 R θ)) (Icc (0 : ℝ) Real.pi) :=
    hc.comp (continuous_circleMap 0 R).continuousOn hmaps
  apply ContinuousOn.intervalIntegrable
  rw [uIcc_of_le Real.pi_pos.le]
  change ContinuousOn (fun θ => deriv (circleMap 0 R) θ *
    (f (circleMap 0 R θ) * Complex.exp ((a : ℂ) * I * circleMap 0 R θ))) (Icc (0 : ℝ) Real.pi)
  apply ContinuousOn.mul
  · have he : deriv (circleMap 0 R) = fun θ => circleMap 0 R θ * I := by
      funext θ
      exact deriv_circleMap 0 R θ
    rw [he]
    fun_prop
  · exact hfarc.mul (by fun_prop)

/-- Textbook Jordan lemma: finite exceptional set, upper half-plane continuity,
uniform decay to zero, and positive Fourier frequency. -/
theorem jordan_lemma (f : ℂ → ℂ) (a : ℝ) (S : Finset ℂ) (ha : 0 < a)
    (hc : ContinuousOn f ({z : ℂ | 0 ≤ z.im} \ (S : Set ℂ)))
    (hdecay : ∀ ε : ℝ, 0 < ε → ∃ B : ℝ, 0 < B ∧
      ∀ z : ℂ, B ≤ ‖z‖ → 0 ≤ z.im → ‖f z‖ ≤ ε) :
    (∀ᶠ R : ℝ in atTop, IntervalIntegrable (jordanArcIntegrand f a R) volume 0 Real.pi) ∧
      Tendsto (jordanUpperArcIntegral f a) atTop (𝓝 0) :=
  ⟨jordan_arc_eventually_integrable f a S hc, jordan_lemma_uniform_decay f a ha hdecay⟩

end ComplexToolkit

