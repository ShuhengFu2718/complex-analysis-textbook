import Mathlib
import Statements.Ch02

namespace ComplexToolkit

open Complex Set Filter
open scoped Topology ComplexConjugate

/-- qmd proposition2.2, with an arbitrary source filter. -/
theorem complex_limit_components_iff {α : Type*} {l : Filter α} {f : α → ℂ} {L : ℂ} :
    Tendsto f l (𝓝 L) ↔
      Tendsto (fun x => (f x).re) l (𝓝 L.re) ∧
      Tendsto (fun x => (f x).im) l (𝓝 L.im) := by
  constructor
  · intro h
    exact ⟨continuous_re.tendsto L |>.comp h, continuous_im.tendsto L |>.comp h⟩
  · rintro ⟨hr, hi⟩
    have H := hr.ofReal.add (hi.ofReal.mul_const I)
    simpa only [Complex.re_add_im] using H

/-- qmd theorem2.5's derivative value, not just the two C-R equalities. -/
theorem derivative_eq_real_imag_x {f : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) :
    deriv f z =
      (fderiv ℝ (fun w => (f w).re) z 1 : ℂ) +
        (fderiv ℝ (fun w => (f w).im) z 1 : ℂ) * I := by
  have hr := hf.restrictScalars ℝ
  have H := (hf.hasDerivAt.hasFDerivAt.restrictScalars ℝ).fderiv
  have hx : fderiv ℝ f z 1 = deriv f z := by
    rw [H]
    change 1 * deriv f z = deriv f z
    exact one_mul _
  have hreal := ComplexToolkit.Chapter2.fderiv_realPart hr
  have himag := ComplexToolkit.Chapter2.fderiv_imagPart hr
  change deriv f z =
    (fderiv ℝ (ComplexToolkit.Chapter2.realPart f) z 1 : ℂ) +
      (fderiv ℝ (ComplexToolkit.Chapter2.imagPart f) z 1 : ℂ) * I
  rw [hreal, himag]
  simp only [ContinuousLinearMap.comp_apply, reCLM_apply, imCLM_apply, hx, re_add_im]

/-- The concrete C-R directional derivatives yield orthogonal gradients in the
standard real basis; this is qmd Q20's dot-product computation. -/
theorem cauchyRiemann_directional_dot_zero {f : ℂ → ℂ} {z : ℂ}
    (hr : DifferentiableAt ℝ f z) (hcr : ComplexToolkit.Chapter2.CauchyRiemannAt f z) :
    fderiv ℝ (fun w => (f w).re) z 1 * fderiv ℝ (fun w => (f w).im) z 1 +
      fderiv ℝ (fun w => (f w).re) z I * fderiv ℝ (fun w => (f w).im) z I = 0 := by
  have H := ComplexToolkit.Chapter2.cauchyRiemann_coordinates hr hcr
  change _ ∧ _ at H
  change fderiv ℝ (ComplexToolkit.Chapter2.realPart f) z 1 *
      fderiv ℝ (ComplexToolkit.Chapter2.imagPart f) z 1 +
    fderiv ℝ (ComplexToolkit.Chapter2.realPart f) z I *
      fderiv ℝ (ComplexToolkit.Chapter2.imagPart f) z I = 0
  rw [H.1, H.2]
  ring

/-- qmd Q15: the double conjugate is holomorphic on the reflected domain. -/
theorem holomorphic_double_conjugate {f : ℂ → ℂ} {Ω : Set ℂ}
    (hΩ : IsOpen Ω) (hf : DifferentiableOn ℂ f Ω) :
    DifferentiableOn ℂ (fun z => conj (f (conj z))) (conj ⁻¹' Ω) := by
  intro z hz
  have H := hf.differentiableAt (hΩ.mem_nhds hz)
  have hc : DifferentiableAt ℂ (conj ∘ f ∘ conj) z := by simpa using H.conj_conj
  simpa only [Function.comp_def] using hc.differentiableWithinAt

end ComplexToolkit

