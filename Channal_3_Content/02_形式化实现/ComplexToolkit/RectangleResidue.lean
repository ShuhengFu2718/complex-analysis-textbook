import ComplexToolkit.GlobalTheory
namespace ComplexToolkit
open Complex Metric Set
theorem rectangle_residue_theorem
    (f : Complex → Complex) (z w : Complex) (S : Finset Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : DifferentiableOn Complex f (rectangle z w \ (S : Set Complex)))
    (hS : ∀ c ∈ S, z.re < c.re ∧ c.re < w.re ∧ z.im < c.im ∧ c.im < w.im) :
    boundaryRectIntegral f z w = 2 * Real.pi * I * (∑ c ∈ S, residue f c) := by
  -- @step:ch06-residue-thm-01
  exact ComplexToolkit.GlobalProofSupport.rectangle_residue_theorem_corrected f z w S hz hw hf hS
end ComplexToolkit
