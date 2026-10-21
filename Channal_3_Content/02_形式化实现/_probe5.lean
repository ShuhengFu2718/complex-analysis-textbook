import Mathlib
import Mathlib.Analysis.SpecialFunctions.Gaussian.GaussianIntegral
import Mathlib.Analysis.SpecialFunctions.Stirling
import Mathlib.Analysis.SpecialFunctions.Elliptic.Weierstrass
import Mathlib.NumberTheory.ModularForms.JacobiTheta.OneVariable

open Filter Real Topology Asymptotics
open scoped Topology

#check @integral_gaussian
#check @Stirling.factorial_isEquivalent_stirling
#check @PeriodPair.order_weierstrassP
#check @jacobiTheta_eq_tsum_nat
#check @hasSum_nat_jacobiTheta

example (b : ℝ) : ∫ x : ℝ, Real.exp (-b * x ^ 2) = Real.sqrt (Real.pi / b) := by
  exact integral_gaussian b

example : ((fun n : ℕ => (n.factorial : ℝ)) ~[atTop] fun n : ℕ => Real.sqrt (2 * (n : ℝ) * Real.pi) * ((n : ℝ) / Real.exp 1) ^ n) := by
  exact Stirling.factorial_isEquivalent_stirling

example (L : PeriodPair) (l₀ : ℂ) (hl₀ : l₀ ∈ (L.lattice : Set ℂ)) :
    meromorphicOrderAt L.weierstrassP l₀ = -2 := by
  exact L.order_weierstrassP l₀ hl₀

example {τ : ℂ} (hτ : 0 < τ.im) :
    jacobiTheta τ = 1 + 2 * ∑' (n : ℕ), Complex.exp (Real.pi * Complex.I * ((n : ℝ) + 1) ^ 2 * τ) := by
  exact jacobiTheta_eq_tsum_nat hτ
