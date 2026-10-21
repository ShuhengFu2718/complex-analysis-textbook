import ComplexToolkit.GlobalTheory
namespace ComplexToolkit
open Complex Metric Set
theorem argument_principle
    (f : Complex → Complex) (z w : Complex)
    (hz : z.re < w.re) (hw : z.im < w.im)
    (hf : MeromorphicOn f (rectangle z w))
    (hb : ∀ c ∈ frontier (rectangle z w), AnalyticAt Complex f c ∧ f c ≠ 0) :
    boundaryRectIntegral (logDeriv f) z w =
      2 * Real.pi * I * ((∑ᶠ c ∈ rectangle z w, MeromorphicOn.divisor f (rectangle z w) c : Int) : Complex) := by
  -- @step:ch06-argument-principle-01
  exact ComplexToolkit.GlobalProofSupport.argument_principle_signed_divisor f z w hz hw hf hb

theorem rouche
    (f g : Complex → Complex) (z w : Complex) (V : Set Complex) (hV : IsOpen V)
    (hz : z.re < w.re) (hw : z.im < w.im) (hKV : rectangle z w ⊆ V)
    (hf : DifferentiableOn Complex f V) (hg : DifferentiableOn Complex g V)
    (hsmall : ∀ p ∈ frontier (rectangle z w), norm (g p) < norm (f p)) :
    ComplexToolkit.zeroCount f z w = ComplexToolkit.zeroCount (fun p => f p + g p) z w := by
  -- @step:ch06-rouche-01
  exact ComplexToolkit.GlobalProofSupport.rouche_corrected f g z w V hV hz hw hKV hf hg hsmall
end ComplexToolkit
