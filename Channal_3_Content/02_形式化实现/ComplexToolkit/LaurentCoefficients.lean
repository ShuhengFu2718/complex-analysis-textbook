import Mathlib
set_option maxHeartbeats 200000
set_option backward.isDefEq.respectTransparency true


open Complex Metric Set Filter
open scoped Topology BigOperators

namespace ComplexToolkit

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

end ComplexToolkit



open Complex Filter
open scoped BigOperators

namespace ComplexToolkit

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

end ComplexToolkit


namespace ComplexToolkit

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

end ComplexToolkit



open Complex Metric Set
open scoped Topology

namespace ComplexToolkit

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

end ComplexToolkit



open Complex Metric Set Filter MeasureTheory
open scoped Topology BigOperators

namespace ComplexToolkit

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

end ComplexToolkit


namespace ComplexToolkit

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

end ComplexToolkit
