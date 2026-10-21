import Mathlib

/-! The higher Cauchy formula at any interior point, obtained by differentiating
the circle kernel and using local equality to differentiate each induction step. -/

namespace ComplexToolkit

open Complex Metric Set Filter
open scoped Topology

theorem higher_deriv_formula
    (f : ℂ → ℂ) (z₀ z : ℂ) {R : ℝ} (hR : 0 < R) (hz : z ∈ ball z₀ R) (n : ℕ)
    (s : Set ℂ) (hs : s.Countable)
    (hd : ∀ ζ ∈ closedBall z₀ R \ s, DifferentiableAt ℂ f ζ)
    (hc : ContinuousOn f (closedBall z₀ R)) :
    iteratedDeriv n f z = ((Nat.factorial n : ℂ) / (2 * Real.pi * I)) •
      ∮ ζ in C(z₀, R), f ζ / (ζ - z) ^ (n + 1) := by
  have hcircle : CircleIntegrable f z₀ R :=
    (hc.mono sphere_subset_closedBall).circleIntegrable hR.le
  have hbase : ∀ w ∈ ball z₀ R,
      (2 * Real.pi * I : ℂ)⁻¹ • (∮ ζ in C(z₀, R), (ζ - w)⁻¹ • f ζ) = f w := by
    intro w hw
    exact Complex.two_pi_I_inv_smul_circleIntegral_sub_inv_smul_of_differentiable_on_off_countable
      hs hw hc (fun ζ hζ => hd ζ ⟨ball_subset_closedBall hζ.1, hζ.2⟩)
  have hrec : ∀ k : ℕ, ∀ w ∈ ball z₀ R,
      iteratedDeriv k f w = ((Nat.factorial k : ℂ) / (2 * Real.pi * I)) *
        ∮ ζ in C(z₀, R), (ζ - w) ^ (-((k : ℤ) + 1)) • f ζ := by
    intro k
    induction k with
    | zero =>
      intro w hw
      simpa [smul_eq_mul] using (hbase w hw).symm
    | succ k ih =>
      intro w hw
      have hws : w ∉ sphere z₀ |R| := by
        rw [abs_of_pos hR]
        exact fun h => sphere_disjoint_ball.ne_of_mem h hw rfl
      have hkernel := Complex.hasDerivAt_circleIntegral_sub_zpow_smul
        (n := -((k : ℤ) + 1)) hcircle hws
      have heq : iteratedDeriv k f =ᶠ[𝓝 w]
          (fun v => ((Nat.factorial k : ℂ) / (2 * Real.pi * I)) *
            ∮ ζ in C(z₀, R), (ζ - v) ^ (-((k : ℤ) + 1)) • f ζ) := by
        filter_upwards [isOpen_ball.mem_nhds hw] with v hv
        exact ih v hv
      have hderiv := (hkernel.const_mul ((Nat.factorial k : ℂ) / (2 * Real.pi * I))).congr_of_eventuallyEq heq
      rw [iteratedDeriv_succ, hderiv.deriv]
      have hexp : -((k : ℤ) + 1) - 1 = -(((k + 1 : ℕ) : ℤ) + 1) := by omega
      rw [hexp]
      simp only [Int.cast_neg, Int.cast_add, Int.cast_natCast, Int.cast_one, neg_neg,
        smul_eq_mul, Nat.factorial_succ, Nat.cast_mul, Nat.cast_add, Nat.cast_one]
      ring
  have H := hrec n z hz
  have hexp_nat : (n : ℤ) + 1 = ((n + 1 : ℕ) : ℤ) := by omega
  rw [hexp_nat] at H
  simpa only [smul_eq_mul, zpow_neg, zpow_natCast, div_eq_mul_inv, mul_comm (f _) ] using H

end ComplexToolkit
