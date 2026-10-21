import Mathlib
namespace ComplexToolkit
set_option backward.isDefEq.respectTransparency false
open Complex MeasureTheory Set Real
open scoped FourierTransform

noncomputable def laplaceKernel (x : ℝ) : ℂ := Complex.exp (-2 * Real.pi * |x|)
noncomputable def laplaceOsc (w x : ℝ) : ℂ :=
  Complex.exp (-2 * Real.pi * (|x| : ℝ) - 2 * Real.pi * x * w * I)

theorem laplaceOsc_pos (w x : ℝ) (hx : 0 ≤ x) :
    laplaceOsc w x = Complex.exp ((-2 * Real.pi - 2 * Real.pi * w * I) * x) := by
  simp only [laplaceOsc, abs_of_nonneg hx]
  congr 1
  push_cast
  ring

theorem laplaceOsc_neg (w x : ℝ) (hx : x ≤ 0) :
    laplaceOsc w x = Complex.exp ((2 * Real.pi - 2 * Real.pi * w * I) * x) := by
  simp only [laplaceOsc, abs_of_nonpos hx]
  congr 1
  push_cast
  ring

theorem integrable_laplaceOsc (w : ℝ) : Integrable (laplaceOsc w) := by
  have hl : IntegrableOn (laplaceOsc w) (Iic (0 : ℝ)) := by
    refine (integrableOn_exp_mul_complex_Iic (a := 2 * Real.pi - 2 * Real.pi * w * I)
      (by simp; positivity) 0).congr_fun ?_ measurableSet_Iic
    intro x hx
    exact (laplaceOsc_neg w x hx).symm
  have hr : IntegrableOn (laplaceOsc w) (Ioi (0 : ℝ)) := by
    refine (integrableOn_exp_mul_complex_Ioi (a := -2 * Real.pi - 2 * Real.pi * w * I)
      (by simp; linarith [Real.pi_pos]) 0).congr_fun ?_ measurableSet_Ioi
    intro x hx
    exact (laplaceOsc_pos w x hx.le).symm
  have h := hl.union hr
  simpa only [Iic_union_Ioi, integrableOn_univ] using h

theorem integral_laplaceOsc (w : ℝ) :
    (∫ x : ℝ, laplaceOsc w x) = ((Real.pi * (1 + w ^ 2)) : ℂ)⁻¹ := by
  rw [← integral_add_compl measurableSet_Iic (integrable_laplaceOsc w), compl_Iic]
  have hl : (∫ x : ℝ in Iic 0, laplaceOsc w x) =
      1 / (2 * Real.pi - 2 * Real.pi * w * I) := by
    rw [setIntegral_congr_fun measurableSet_Iic (fun x hx => laplaceOsc_neg w x hx),
      integral_exp_mul_complex_Iic (by simp; positivity)]
    simp
  have hr : (∫ x : ℝ in Ioi 0, laplaceOsc w x) =
      -1 / (-2 * Real.pi - 2 * Real.pi * w * I) := by
    rw [setIntegral_congr_fun measurableSet_Ioi (fun x hx => laplaceOsc_pos w x hx.le),
      integral_exp_mul_complex_Ioi (by simp; linarith [Real.pi_pos])]
    simp
  rw [hl, hr]
  have hp : (Real.pi : ℂ) ≠ 0 := by exact_mod_cast Real.pi_ne_zero
  have hq : (1 + (w : ℂ) ^ 2) ≠ 0 := by
    exact_mod_cast (ne_of_gt (by positivity : (0 : ℝ) < 1 + w ^ 2))
  have hlne : (2 * Real.pi - 2 * Real.pi * w * I : ℂ) ≠ 0 := by
    intro h
    have := congrArg Complex.re h
    simp at this
  have hrne : (-2 * Real.pi - 2 * Real.pi * w * I : ℂ) ≠ 0 := by
    intro h
    have := congrArg Complex.re h
    simp at this
  push_cast
  have hn1 : (1 - (w : ℂ) * I) ≠ 0 := by
    intro h
    have := congrArg Complex.re h
    simp at this
  have hn2 : (-1 - (w : ℂ) * I) ≠ 0 := by
    intro h
    have := congrArg Complex.re h
    simp at this
  field_simp [hp, hq, hlne, hrne, hn1, hn2]
  ring_nf
  simp [Complex.I_sq]
  <;> ring

theorem fourier_laplaceKernel (w : ℝ) :
    𝓕 laplaceKernel w = ((Real.pi * (1 + w ^ 2)) : ℂ)⁻¹ := by
  rw [Real.fourier_real_eq_integral_exp_smul]
  simp only [smul_eq_mul, laplaceKernel, ← Complex.exp_add]
  convert integral_laplaceOsc w using 1
  congr 1
  funext x
  unfold laplaceOsc
  congr 1
  push_cast
  ring

theorem integrable_laplaceKernel : Integrable laplaceKernel := by
  convert integrable_laplaceOsc 0 using 1
  funext x
  simp [laplaceOsc, laplaceKernel]

theorem integrable_fourier_laplaceKernel : Integrable (𝓕 laplaceKernel) := by
  have h := integrable_inv_one_add_sq.ofReal.const_mul (Real.pi : ℂ)⁻¹
  convert h using 1
  funext w
  rw [fourier_laplaceKernel]
  push_cast
  rw [mul_inv_rev, mul_comm]
  rfl



open scoped RealInnerProductSpace

-- @step:ch06-jordan-01
theorem integral_cos_inv_one_add_sq :
    (∫ x : ℝ, Real.cos x * (1 + x ^ 2)⁻¹) = Real.pi / Real.exp 1 := by
  have hp : (Real.pi : ℂ) ≠ 0 := by exact_mod_cast Real.pi_ne_zero
  have hi := integrable_laplaceKernel.fourierInv_fourier_eq
    integrable_fourier_laplaceKernel
    (show ContinuousAt laplaceKernel (1 / (2 * Real.pi)) by unfold laplaceKernel; fun_prop)
  have hphase (x : ℝ) : 2 * Real.pi * inner ℝ x (1 / (2 * Real.pi)) = x := by
    simp only [Real.inner_apply]
    field_simp
  have hinv : 𝓕⁻ (𝓕 laplaceKernel) (1 / (2 * Real.pi)) =
      (Real.pi : ℂ)⁻¹ * (∫ x : ℝ, Complex.exp ((x : ℂ) * I) *
        (((1 + x ^ 2) : ℝ) : ℂ)⁻¹) := by
    rw [Real.fourierInv_eq', ← integral_const_mul]
    apply integral_congr_ae
    filter_upwards [] with x
    rw [hphase, fourier_laplaceKernel]
    simp only [smul_eq_mul]
    push_cast
    rw [mul_inv_rev]
    ring
  have heval : laplaceKernel (1 / (2 * Real.pi)) = Complex.exp (-1) := by
    unfold laplaceKernel
    rw [abs_of_pos (by positivity : (0 : ℝ) < 1 / (2 * Real.pi))]
    congr 1
    push_cast
    field_simp
  rw [hinv, heval] at hi
  have hvalue : (∫ x : ℝ, Complex.exp ((x : ℂ) * I) *
      (((1 + x ^ 2) : ℝ) : ℂ)⁻¹) = (Real.pi : ℂ) * Complex.exp (-1) := by
    calc
      _ = (Real.pi : ℂ) * ((Real.pi : ℂ)⁻¹ * (∫ x : ℝ,
          Complex.exp ((x : ℂ) * I) * (((1 + x ^ 2) : ℝ) : ℂ)⁻¹)) := by
        rw [← mul_assoc, mul_inv_cancel₀ hp, one_mul]
      _ = _ := by rw [hi]
  have hq : Integrable (fun x : ℝ => Complex.exp ((x : ℂ) * I) *
      (((1 + x ^ 2) : ℝ) : ℂ)⁻¹) := by
    have hh : Integrable (fun x : ℝ => (((1 + x ^ 2) : ℝ) : ℂ)⁻¹) := by
      have hh' := integrable_inv_one_add_sq.ofReal (𝕜 := ℂ)
      apply hh'.congr
      filter_upwards [] with x
      exact RCLike.ofReal_inv (K := ℂ) (1 + x ^ 2)
    refine hh.bdd_mul (c := 1) (by fun_prop) (Filter.Eventually.of_forall fun x => ?_)
    exact le_of_eq (by simp [Complex.norm_exp])
  have hre := congrArg Complex.re hvalue
  have hre' : (∫ x : ℝ,
      (Complex.exp ((x : ℂ) * I) * (((1 + x ^ 2) : ℝ) : ℂ)⁻¹).re) =
      ((Real.pi : ℂ) * Complex.exp (-1)).re := by
    calc
      _ = (∫ x : ℝ, Complex.exp ((x : ℂ) * I) *
        (((1 + x ^ 2) : ℝ) : ℂ)⁻¹).re := by
          simpa using (_root_.integral_re (𝕜 := ℂ) hq)
      _ = _ := hre
  have hinvcast (x : ℝ) : (((1 + x ^ 2) : ℝ) : ℂ)⁻¹ =
      Complex.ofReal ((1 + x ^ 2)⁻¹) := by
    exact (RCLike.ofReal_inv (K := ℂ) _).symm
  have hpoint (x : ℝ) :
      (Complex.exp ((x : ℂ) * I) * (((1 + x ^ 2) : ℝ) : ℂ)⁻¹).re =
      Real.cos x * (1 + x ^ 2)⁻¹ := by
    rw [hinvcast]
    simp only [Complex.mul_re, Complex.ofReal_re, Complex.ofReal_im, mul_zero,
      sub_zero, Complex.exp_ofReal_mul_I_re]
  have hre'' : (∫ x : ℝ, Real.cos x * (1 + x ^ 2)⁻¹) =
      ((Real.pi : ℂ) * Complex.exp (-1)).re := by
    simpa only [hpoint] using hre'
  simpa [Complex.mul_re, Complex.exp_re, Real.exp_neg, div_eq_mul_inv] using hre''

end ComplexToolkit
