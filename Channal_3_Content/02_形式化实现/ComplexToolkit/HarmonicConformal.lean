import Mathlib

namespace ComplexToolkit

open Complex Metric Set Filter InnerProductSpace Laplacian
open scoped Topology

/-- qmd Ch02 §2.1.6: the real derivative is multiplication by the complex derivative. -/
lemma holomorphic_real_linearization {f : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (w : ℂ) :
    fderiv ℝ f z w = deriv f z * w := by
  have H := (hf.hasDerivAt.hasFDerivAt.restrictScalars ℝ).fderiv
  rw [H]
  change w * deriv f z = deriv f z * w
  exact mul_comm _ _

/-- ConformalAt alone permits antiholomorphic maps in Mathlib. We also prove
the positive real Jacobian determinant, retaining the textbook's orientation claim. -/
theorem amplitwist_conformal {f : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hfn : deriv f z ≠ 0) :
    ConformalAt f z ∧
      (0 < (fderiv ℝ f z 1).re * (fderiv ℝ f z I).im -
        (fderiv ℝ f z I).re * (fderiv ℝ f z 1).im) ∧
      (∀ w : ℂ, ‖fderiv ℝ f z w‖ = ‖deriv f z‖ * ‖w‖) := by
  refine ⟨hf.conformalAt hfn, ?_, ?_⟩
  · rw [holomorphic_real_linearization hf 1, holomorphic_real_linearization hf I]
    simpa [Complex.mul_re, Complex.mul_im, Complex.normSq, pow_two] using
      (Complex.normSq_pos.mpr hfn)
  · intro w
    rw [holomorphic_real_linearization hf w, norm_mul]

/-- qmd theorem2.8: real and imaginary parts of a holomorphic function are harmonic. -/
theorem holomorphic_real_imag_harmonic
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hf : DifferentiableOn ℂ f Ω) :
    HarmonicOnNhd (fun z => (f z).re) Ω ∧ HarmonicOnNhd (fun z => (f z).im) Ω := by
  constructor
  · intro z hz
    exact (hf.analyticAt (hΩ.mem_nhds hz)).harmonicAt_re
  · intro z hz
    exact (hf.analyticAt (hΩ.mem_nhds hz)).harmonicAt_im

/-- The Laplacian equations at every point are included, not merely a harmonic label. -/
theorem holomorphic_laplacian_real_imag
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hf : DifferentiableOn ℂ f Ω) :
    ∀ z ∈ Ω, (laplacian (fun w => (f w).re)) z = 0 ∧
      (laplacian (fun w => (f w).im)) z = 0 := by
  obtain ⟨hreal, himag⟩ := holomorphic_real_imag_harmonic hΩ hf
  intro z hz
  exact ⟨(hreal z hz).2.self_of_nhds, (himag z hz).2.self_of_nhds⟩

/-- A precise local conjugate-harmonic existence form, without an invalid
global assertion on domains with holes. -/
theorem harmonic_conjugate_on_ball
    {u : ℂ → ℝ} {c : ℂ} {R : ℝ} (hu : HarmonicOnNhd u (ball c R)) :
    ∃ F : ℂ → ℂ, AnalyticOnNhd ℂ F (ball c R) ∧
      (∀ z ∈ ball c R, (F z).re = u z) ∧
      HarmonicOnNhd (fun z => (F z).im) (ball c R) := by
  obtain ⟨F, hF, heq⟩ := hu.exists_analyticOnNhd_ball_re_eq
  refine ⟨F, hF, heq, ?_⟩
  intro z hz
  exact (hF z hz).harmonicAt_im

/-- qmd Ch04 corollary4.1: holomorphic implies smooth over both scalar fields. -/
theorem holomorphic_contDiffOn
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hf : DifferentiableOn ℂ f Ω) :
    ContDiffOn ℂ ⊤ f Ω ∧ ContDiffOn ℝ ⊤ f Ω := by
  have hc : ContDiffOn ℂ ⊤ f Ω := fun z hz =>
    (hf.analyticAt (hΩ.mem_nhds hz)).contDiffAt.contDiffWithinAt
  exact ⟨hc, hc.restrict_scalars ℝ⟩

end ComplexToolkit

