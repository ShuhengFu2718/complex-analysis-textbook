import Mathlib
import Mathlib.Analysis.SpecialFunctions.Gaussian.GaussianIntegral
import Mathlib.Analysis.SpecialFunctions.Stirling
import Mathlib.Analysis.SpecialFunctions.Elliptic.Weierstrass
import Mathlib.NumberTheory.ModularForms.JacobiTheta.OneVariable

open Filter Real Topology Asymptotics
open scoped Topology

#check @Real.integral_gaussian
#check @meromorphicOrderAt
#check @Real.Gamma_one_half_eq
#check @Complex.Gamma_one_half_eq

example : ((fun n : ℕ => (n.factorial : ℝ)) ~[atTop] fun n : ℝ => Real.sqrt (2 * n * Real.pi) * (n / Real.exp 1) ^ n) := by
  exact Stirling.factorial_isEquivalent_stirling

example (b : ℝ) (hb : 0 < b) : ∫ x : ℝ, Real.exp (-b * x ^ 2) = Real.sqrt (Real.pi / b) := by
  exact Real.integral_gaussian b

example (L : PeriodPair) (l₀ : ↥L.lattice) : meromorphicOrderAt L.weierstrassP l₀ = -2 := by
  exact L.order_weierstrassP l₀
