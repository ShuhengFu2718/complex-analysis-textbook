import Mathlib
import ComplexToolkit.Basic
namespace ComplexToolkit
noncomputable def zeroCount (f : ℂ → ℂ) (z w : ℂ) : ℕ :=
  ∑ᶠ s ∈ rectangle z w, analyticOrderNatAt f s

end ComplexToolkit
