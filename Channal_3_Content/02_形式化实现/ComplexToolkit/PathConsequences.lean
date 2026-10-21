import Mathlib
import ComplexToolkit.PathCore

namespace ComplexToolkit

open Complex Set MeasureTheory
open scoped Interval

/-- The finite-piece criterion includes every domain-contained regular closed curve. -/
theorem closed_curve_integral_eq_zero
    {f : ℂ → ℂ} {Ω : Set ℂ} (hclosed : ClosedIntegralsVanish Ω f)
    (γ : ℝ → ℂ) (a b : ℝ) (hm : MapsTo γ (uIcc a b) Ω)
    (hd : ∀ t ∈ uIcc a b, HasDerivAt γ (deriv γ t) t)
    (hi : IntervalIntegrable (fun t => f (γ t) * deriv γ t) volume a b)
    (hends : γ a = γ b) :
    (∫ t in a..b, f (γ t) * deriv γ t) = 0 := by
  have p := AdmissiblePath.curve (f := f) γ a b hm hd hi
  rw [← hends] at p
  exact hclosed (γ a) _ p

/-- Same endpoints give the same integral for arbitrary finite-piece paths. -/
theorem path_integrals_eq
    {f : ℂ → ℂ} {Ω : Set ℂ} (hclosed : ClosedIntegralsVanish Ω f)
    {a b v w : ℂ} (p : AdmissiblePath Ω f a b v) (q : AdmissiblePath Ω f a b w) :
    v = w := p.value_unique hclosed q

end ComplexToolkit

