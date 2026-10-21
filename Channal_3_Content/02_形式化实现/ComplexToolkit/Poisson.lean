import Mathlib

namespace ComplexToolkit

open Complex Metric MeasureTheory InnerProductSpace

/-- qmd Ch04 example4.3 / Dirichlet physical anchor: the general harmonic
Poisson formula, with arbitrary boundary data satisfying actual harmonic continuity. -/
theorem harmonic_poisson_formula
    (u : ℂ → ℝ) (c w : ℂ) {R : ℝ}
    (hu : HarmonicContOnCl u (ball c R)) (hw : w ∈ ball c R) :
    Real.circleAverage (fun ζ =>
      ((‖ζ - c‖ ^ 2 - ‖w - c‖ ^ 2) / ‖(ζ - c) - (w - c)‖ ^ 2) * u ζ) c R = u w := by
  have H := hu.circleAverage_poissonKernel_smul hw
  have heq : poissonKernel c w • u = (fun ζ =>
      ((‖ζ - c‖ ^ 2 - ‖w - c‖ ^ 2) / ‖(ζ - c) - (w - c)‖ ^ 2) * u ζ) := by
    funext ζ
    change poissonKernel c w ζ * u ζ = _
    rfl
  rw [heq] at H
  exact H

/-- Explicit θ-integral on the unit circle, matching the printed real kernel. -/
theorem harmonic_poisson_unit_disk
    (u : ℂ → ℝ) (w : ℂ) (hu : HarmonicContOnCl u (ball 0 1)) (hw : w ∈ ball 0 1) :
    (2 * Real.pi)⁻¹ *
      (∫ θ in (0 : ℝ)..2 * Real.pi,
        ((1 - ‖w‖ ^ 2) / ‖circleMap 0 1 θ - w‖ ^ 2) * u (circleMap 0 1 θ)) = u w := by
  have H := harmonic_poisson_formula u 0 w hu hw
  simpa only [Real.circleAverage, sub_zero, norm_circleMap_zero, abs_one, one_pow, smul_eq_mul] using H

end ComplexToolkit

