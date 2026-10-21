import Mathlib

namespace ComplexToolkit

open Complex Set Filter
open scoped Topology

/-- qmd theorem4.8 includes the locally uniform derivative conclusion. -/
theorem locally_uniform_holomorphic_derivatives
    {F : ℕ → ℂ → ℂ} {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω)
    (hF : ∀ n, DifferentiableOn ℂ (F n) Ω)
    (hlim : TendstoLocallyUniformlyOn F f atTop Ω) :
    DifferentiableOn ℂ f Ω ∧
      TendstoLocallyUniformlyOn (fun n => deriv (F n)) (deriv f) atTop Ω := by
  exact ⟨hlim.differentiableOn (Eventually.of_forall hF) hΩ,
    hlim.deriv (Eventually.of_forall hF) hΩ⟩

/-- Every fixed derivative order converges locally uniformly, with all orders
actually differentiable on the original open domain. -/
theorem locally_uniform_iteratedDeriv
    {F : ℕ → ℂ → ℂ} {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω)
    (hF : ∀ n, DifferentiableOn ℂ (F n) Ω)
    (hlim : TendstoLocallyUniformlyOn F f atTop Ω) (k : ℕ) :
    TendstoLocallyUniformlyOn (fun n => iteratedDeriv k (F n))
      (iteratedDeriv k f) atTop Ω := by
  induction k with
  | zero => simpa only [iteratedDeriv_zero] using hlim
  | succ k ih =>
      have hd : ∀ n, DifferentiableOn ℂ (iteratedDeriv k (F n)) Ω := by
        intro n
        rw [iteratedDeriv_eq_iterate]
        exact ((hF n).analyticOnNhd hΩ).iterated_deriv k |>.differentiableOn
      have H := ih.deriv (Eventually.of_forall hd) hΩ
      simpa only [iteratedDeriv_succ, Function.comp_def] using H

end ComplexToolkit

