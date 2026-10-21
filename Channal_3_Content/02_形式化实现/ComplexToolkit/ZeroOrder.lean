import Mathlib

open Complex Metric Set Filter
open scoped Topology

namespace ComplexToolkit

/-- Corrected zero-order theorem: preconnectedness propagates local vanishing to the domain. -/
theorem order_of_zero_connected
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hconn : IsPreconnected Ω)
    (hf : AnalyticOn ℂ f Ω)
    (z₀ : ℂ) (hz₀_mem : z₀ ∈ Ω) (hz₀ : f z₀ = 0)
    (h_nonzero : ∃ z ∈ Ω, f z ≠ 0) :
    ∃ (m : ℕ) (g : ℂ → ℂ), 0 < m ∧
      (∃ r > 0, ball z₀ r ⊆ Ω ∧
        (∀ z ∈ ball z₀ r, f z = (z - z₀) ^ m * g z) ∧
        AnalyticOn ℂ g (ball z₀ r) ∧ g z₀ ≠ 0) := by
  have hf' : AnalyticOnNhd ℂ f Ω := hΩ.analyticOn_iff_analyticOnNhd.mp hf
  have hlocal : ¬ ∀ᶠ z in 𝓝 z₀, f z = 0 := by
    intro hzero
    obtain ⟨z, hz, hnz⟩ := h_nonzero
    exact hnz (hf'.eqOn_zero_of_preconnected_of_eventuallyEq_zero hconn hz₀_mem hzero hz)
  obtain ⟨m, g, hg, hgnz, heq⟩ :=
    (hf' z₀ hz₀_mem).exists_eventuallyEq_pow_smul_nonzero_iff.mpr hlocal
  have hm : 0 < m := by
    by_contra h
    have hm0 : m = 0 := Nat.eq_zero_of_not_pos h
    have hz := Filter.EventuallyEq.eq_of_nhds heq
    simp only [hm0, pow_zero, one_smul, hz₀] at hz
    exact hgnz hz.symm
  obtain ⟨re, hre, he⟩ := Metric.eventually_nhds_iff.mp heq
  obtain ⟨rg, hrg, hga⟩ := hg.exists_ball_analyticOnNhd
  obtain ⟨ro, hro, hrosub⟩ := Metric.isOpen_iff.mp hΩ z₀ hz₀_mem
  let r := min (min re rg) ro
  have hr : 0 < r := lt_min (lt_min hre hrg) hro
  refine ⟨m, g, hm, r, hr, ?_, ?_, ?_, hgnz⟩
  · intro z hz
    exact hrosub ((Metric.ball_subset_ball (min_le_right _ _)) hz)
  · intro z hz
    simpa only [smul_eq_mul] using he (lt_of_lt_of_le (mem_ball.mp hz)
      ((min_le_left (min re rg) ro).trans (min_le_left re rg)))
  · apply AnalyticOnNhd.analyticOn
    exact hga.mono (Metric.ball_subset_ball
      ((min_le_left (min re rg) ro).trans (min_le_right re rg)))

end ComplexToolkit
