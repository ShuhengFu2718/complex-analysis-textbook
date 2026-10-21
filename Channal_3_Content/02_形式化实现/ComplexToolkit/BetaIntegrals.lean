import Mathlib

namespace ComplexToolkit
open MeasureTheory Set Complex
open scoped Interval

/-- The real beta integral, evaluated using Mathlib's complex beta theorem. -/
theorem beta_real_reflection (a : Real) (ha0 : 0 < a) (ha1 : a < 1) :
    (∫ t in Set.Ioo (0 : Real) 1, t ^ (a - 1) * (1 - t) ^ (-a)) =
      Real.pi / Real.sin (Real.pi * a) := by
  apply Complex.ofReal_injective
  rw [← _root_.integral_complex_ofReal
    (μ := volume.restrict (Set.Ioo (0 : Real) 1))
    (f := fun t : Real => t ^ (a - 1) * (1 - t) ^ (-a))]
  have hbeta : (∫ t in Set.Ioo (0 : Real) 1,
      ((t ^ (a - 1) * (1 - t) ^ (-a) : Real) : Complex)) =
      Complex.betaIntegral (a : Complex) (1 - a) := by
    rw [Complex.betaIntegral, intervalIntegral.integral_of_le (by norm_num),
      integral_Ioc_eq_integral_Ioo]
    apply setIntegral_congr_fun measurableSet_Ioo
    intro t ht
    dsimp only
    rw [Complex.ofReal_mul, Complex.ofReal_cpow (le_of_lt ht.1),
      Complex.ofReal_cpow (by linarith [ht.2] : 0 ≤ 1 - t)]
    push_cast
    congr 2 <;> ring
  rw [hbeta, Complex.betaIntegral_eq_Gamma_mul_div _ _ (by simpa using ha0)
    (by simpa using (sub_pos.mpr ha1)), add_sub_cancel, Complex.Gamma_one,
    div_one, Complex.Gamma_mul_Gamma_one_sub]
  push_cast
  rfl

/-- The substitution sends the unit interval bijectively onto the positive ray. -/
theorem beta_substitution_image :
    (fun t : Real => t / (1 - t)) '' Set.Ioo 0 1 = Set.Ioi 0 := by
  ext x
  constructor
  · rintro ⟨ t, ht, rfl⟩
    exact div_pos ht.1 (sub_pos.mpr ht.2)
  · intro hx
    have hx0 : 0 < x := hx
    have hx1 : 0 < 1 + x := by linarith
    refine ⟨ x / (1 + x), ⟨ div_pos hx0 hx1, (div_lt_one hx1).mpr (by linarith)⟩, ?_⟩
    field_simp
    <;> ring

/-- Jacobian form of the beta substitution; both integrability cases are handled. -/
theorem beta_substitution (g : Real → Real) :
    (∫ x in Set.Ioi (0 : Real), g x) =
      ∫ t in Set.Ioo (0 : Real) 1, (1 - t)⁻¹ ^ 2 * g (t / (1 - t)) := by
  rw [← beta_substitution_image]
  have hd : ∀ t ∈ Set.Ioo (0 : Real) 1,
      HasDerivWithinAt (fun t : Real => t / (1 - t)) ((1 - t)⁻¹ ^ 2) (Set.Ioo 0 1) t := by
    intro t ht
    have hn : 1 - t ≠ 0 := ne_of_gt (sub_pos.mpr ht.2)
    have h := (hasDerivAt_id t).div ((hasDerivAt_const t 1).sub (hasDerivAt_id t)) hn
    dsimp only [Pi.div_apply, Pi.sub_apply, id_eq] at h
    convert h.hasDerivWithinAt using 1 <;> first | rfl | (field_simp; ring)
  have hi : Set.InjOn (fun t : Real => t / (1 - t)) (Set.Ioo 0 1) := by
    intro s hs t ht heq
    have hsn : 1 - s ≠ 0 := ne_of_gt (sub_pos.mpr hs.2)
    have htn : 1 - t ≠ 0 := ne_of_gt (sub_pos.mpr ht.2)
    have he := (div_eq_div_iff hsn htn).mp heq
    nlinarith
  rw [integral_image_eq_integral_abs_deriv_smul measurableSet_Ioo hd hi]
  apply setIntegral_congr_fun measurableSet_Ioo
  intro t ht
  dsimp only
  rw [abs_of_nonneg (sq_nonneg _), smul_eq_mul]

/-- Pointwise cancellation of the substitution Jacobian. -/
theorem beta_substitution_integrand (a t : Real) (ht : t ∈ Set.Ioo (0 : Real) 1) :
    (1 - t)⁻¹ ^ 2 * ((t / (1 - t)) ^ (a - 1) / (1 + t / (1 - t))) =
      t ^ (a - 1) * (1 - t) ^ (-a) := by
  have hp : 0 < 1 - t := sub_pos.mpr ht.2
  have hn : 1 - t ≠ 0 := ne_of_gt hp
  rw [Real.div_rpow (le_of_lt ht.1) hp.le, Real.rpow_sub hp, Real.rpow_one,
    Real.rpow_neg hp.le]
  have hr : (1 - t) ^ a ≠ 0 := ne_of_gt (Real.rpow_pos_of_pos hp a)
  field_simp
  <;> ring

/-- Euler's keyhole integral from beta substitution and reflection. -/
-- @step:ch06-multivalued-01
theorem integral_rpow_keyhole (a : Real) (ha0 : 0 < a) (ha1 : a < 1) :
    (∫ x in Set.Ioi (0 : Real), x ^ (a - 1) / (1 + x)) =
      Real.pi / Real.sin (Real.pi * a) := by
  rw [beta_substitution]
  calc
    _ = ∫ t in Set.Ioo (0 : Real) 1, t ^ (a - 1) * (1 - t) ^ (-a) := by
      apply setIntegral_congr_fun measurableSet_Ioo
      intro t ht
      exact beta_substitution_integrand a t ht
    _ = _ := beta_real_reflection a ha0 ha1

end ComplexToolkit
