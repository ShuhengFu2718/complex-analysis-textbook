import Mathlib

open Complex Metric Set Filter MeasureTheory
open scoped Topology BigOperators

namespace ComplexToolkit

/-- The actual ML estimate: bound f itself, integrate the speed to obtain curve length. -/
theorem contour_ml_of_integrable
    {f : ℂ → ℂ} {γ : ℝ → ℂ} {a b M : ℝ} (hab : a ≤ b)
    (hint : IntervalIntegrable (fun t => f (γ t) * deriv γ t) volume a b)
    (hderiv : IntervalIntegrable (deriv γ) volume a b)
    (hbound : ∀ t ∈ Icc a b, ‖f (γ t)‖ ≤ M) :
    ‖∫ t in a..b, f (γ t) * deriv γ t‖ ≤
      M * ∫ t in a..b, ‖deriv γ t‖ := by
  calc
    _ ≤ ∫ t in a..b, ‖f (γ t) * deriv γ t‖ :=
      intervalIntegral.norm_integral_le_integral_norm hab
    _ ≤ ∫ t in a..b, M * ‖deriv γ t‖ := by
      apply intervalIntegral.integral_mono_on hab hint.norm (hderiv.norm.const_mul M)
      intro t ht
      rw [norm_mul]
      exact mul_le_mul_of_nonneg_right (hbound t ht) (norm_nonneg _)
    _ = _ := intervalIntegral.integral_const_mul M _

/-- A continuously differentiable finite curve and continuous f satisfy textbook ML. -/
theorem contour_ml_c1
    {f : ℂ → ℂ} {γ : ℝ → ℂ} {a b M : ℝ} (hab : a ≤ b)
    (hγ : ContDiffOn ℝ 1 γ Set.univ)
    (hf : ContinuousOn f (γ '' Icc a b))
    (hbound : ∀ z ∈ γ '' Icc a b, ‖f z‖ ≤ M) :
    ‖∫ t in a..b, f (γ t) * deriv γ t‖ ≤
      M * ∫ t in a..b, ‖deriv γ t‖ := by
  have hcγ : ContDiff ℝ 1 γ := contDiffOn_univ.mp hγ
  have hderiv : IntervalIntegrable (deriv γ) volume a b :=
    hcγ.continuous_deriv_one.intervalIntegrable a b
  have hcomp : ContinuousOn (fun t => f (γ t)) (Icc a b) :=
    hf.comp hcγ.continuous.continuousOn (fun t ht => mem_image_of_mem γ ht)
  have hint : IntervalIntegrable (fun t => f (γ t) * deriv γ t) volume a b :=
    (hcomp.mul hcγ.continuous_deriv_one.continuousOn).intervalIntegrable_of_Icc hab
  exact contour_ml_of_integrable hab hint hderiv
    (fun t ht => hbound (γ t) (mem_image_of_mem γ ht))

/-- Finite piecewise C1 contours satisfy the same bound with total arc length,
the sum of the speed integrals of all pieces. -/
theorem finite_piecewise_contour_ml
    {ι : Type*} (s : Finset ι) {f : ℂ → ℂ} {γ : ι → ℝ → ℂ}
    {a b : ι → ℝ} {M : ℝ}
    (hab : ∀ i ∈ s, a i ≤ b i)
    (hγ : ∀ i ∈ s, ContDiffOn ℝ 1 (γ i) Set.univ)
    (hf : ∀ i ∈ s, ContinuousOn f (γ i '' Icc (a i) (b i)))
    (hbound : ∀ i ∈ s, ∀ z ∈ γ i '' Icc (a i) (b i), ‖f z‖ ≤ M) :
    ‖∑ i ∈ s, ∫ t in a i..b i, f (γ i t) * deriv (γ i) t‖ ≤
      M * (∑ i ∈ s, ∫ t in a i..b i, ‖deriv (γ i) t‖) := by
  calc
    _ ≤ ∑ i ∈ s, ‖∫ t in a i..b i, f (γ i t) * deriv (γ i) t‖ :=
      norm_sum_le _ _
    _ ≤ ∑ i ∈ s, M * ∫ t in a i..b i, ‖deriv (γ i) t‖ := by
      apply Finset.sum_le_sum
      intro i hi
      exact contour_ml_c1 (hab i hi) (hγ i hi) (hf i hi) (hbound i hi)
    _ = _ := (Finset.mul_sum _ _ _).symm

end ComplexToolkit

