import Mathlib

/-! A bounded isolated singularity has a Laurent expansion with zero principal part.
We first extend the function by Riemann's theorem, then use its Taylor series. -/

namespace ComplexToolkit

open Complex Metric Set Filter
open scoped Topology

theorem removable_singularity_bounded
    {f : ℂ → ℂ} {z₀ : ℂ} {r : ℝ} (hr : 0 < r)
    (hf : AnalyticOn ℂ f {z | 0 < dist z z₀ ∧ dist z z₀ < r})
    (hbdd : ∃ M, ∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r}, ‖f z‖ ≤ M) :
    ∃ a : ℤ → ℂ,
      (∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r},
        HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
          a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z)) ∧
      (∀ n < 0, a n = 0) := by
  have hpunc : ball z₀ r \ {z₀} = {z | 0 < dist z z₀ ∧ dist z z₀ < r} := by
    ext z
    simp only [Set.mem_sdiff, mem_ball, mem_singleton_iff, Set.mem_ofPred_eq, dist_pos]
    tauto
  have hd : DifferentiableOn ℂ f (ball z₀ r \ {z₀}) := by
    rw [hpunc]
    exact hf.differentiableOn
  obtain ⟨M, hM⟩ := hbdd
  have hb : BddAbove ((norm ∘ f) '' (ball z₀ r \ {z₀})) := by
    refine ⟨M, ?_⟩
    rintro y ⟨z, hz, rfl⟩
    rw [hpunc] at hz
    exact hM z hz
  let F : ℂ → ℂ := Function.update f z₀ (limUnder (𝓝[≠] z₀) f)
  have hF : DifferentiableOn ℂ F (ball z₀ r) :=
    Complex.differentiableOn_update_limUnder_of_bddAbove (ball_mem_nhds z₀ hr) hd hb
  let a : ℤ → ℂ := fun n =>
    if 0 ≤ n then iteratedDeriv n.toNat F z₀ / (Nat.factorial n.toNat : ℂ) else 0
  refine ⟨a, ?_, ?_⟩
  · intro z hz
    have hzne : z ≠ z₀ := dist_pos.mp hz.1
    have ht : HasSum (fun n : ℕ =>
        (iteratedDeriv n F z₀ / (Nat.factorial n : ℂ)) * (z - z₀) ^ n) (F z) := by
      have H := Complex.hasSum_taylorSeries_on_ball hF hz.2
      convert H using 2 with k
      rw [smul_eq_mul, smul_eq_mul]
      ring
    have hterms : (fun n : ℕ => a n * (z - z₀) ^ n +
        a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) =
        (fun n : ℕ => (iteratedDeriv n F z₀ / (Nat.factorial n : ℂ)) * (z - z₀) ^ n) := by
      funext n
      have hn : ¬ (0 : ℤ) ≤ -(n + 1 : ℤ) := by omega
      have ha_neg : a (-(n + 1)) = 0 := by
        dsimp only [a]
        exact ite_eq_right hn
      rw [ha_neg]
      simp only [a, Int.natCast_nonneg, ite_eq_left, Int.toNat_natCast, zero_mul, add_zero]
    rw [hterms]
    simpa only [F, Function.update_of_ne hzne] using ht
  · intro n hn
    simp only [a, ite_eq_right (not_le.mpr hn)]

end ComplexToolkit
