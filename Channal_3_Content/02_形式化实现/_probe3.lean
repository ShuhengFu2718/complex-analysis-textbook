import Mathlib

open Filter Real Topology Asymptotics
open scoped Topology

#check @Real.integral_exp_neg_mul_sq
#check @Real.integral_gaussian
#check @Real.exp_eq_exp
#check @Stirling.factorial_isEquivalent_stirling
#check @MeromorphicOrderAt
#check @PeriodPair.analyticOnNhd_weierstrassP
#check @PeriodPair.meromorphic_weierstrassP
#check @PeriodPair.deriv_weierstrassP
#check @jacobiTheta_S_smul
#check @jacobiTheta_T_sq_smul
#check @ModularGroup.S
#check @ModularGroup.T
#check @UpperHalfPlane

example : ((fun n => (n.factorial : ℝ)) ~[atTop] fun n => Real.sqrt (2 * n * Real.pi) * (n / Real.exp 1) ^ n) := by
  exact Stirling.factorial_isEquivalent_stirling

example : ∫ x : ℝ, Real.exp (-x ^ 2) = Real.sqrt Real.pi := by
  exact Real.integral_exp_neg_mul_sq
