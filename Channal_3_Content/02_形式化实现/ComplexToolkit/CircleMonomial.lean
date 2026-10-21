import Mathlib

namespace ComplexToolkit
open Complex

/-- Full integer-power circle integral, including every Laurent monomial. -/
theorem circleIntegral_integer_monomial (c : ℂ) {R : ℝ} (hR : R ≠ 0) (k : ℤ) :
    circleIntegral (fun z => (z - c) ^ k) c R =
      if k = -1 then 2 * Real.pi * I else 0 := by
  by_cases hk : k = -1
  · rw [if_pos hk, hk]
    simpa only [zpow_neg_one] using circleIntegral.integral_sub_center_inv c hR
  · rw [if_neg hk]
    exact circleIntegral.integral_sub_zpow_of_ne hk c c R

end ComplexToolkit

