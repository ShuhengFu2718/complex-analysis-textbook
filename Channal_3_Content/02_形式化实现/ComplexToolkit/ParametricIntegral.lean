import Mathlib

namespace ComplexToolkit

open Complex Metric Set MeasureTheory Filter
open scoped Topology

lemma measurable_complex_deriv_parameter (f : ℂ → ℝ → ℂ)
    (hh : ∀ x, Differentiable ℂ (fun z => f z x))
    (hi : ∀ z, Integrable (f z) volume) (z : ℂ) :
    AEStronglyMeasurable (fun x => deriv (fun w => f w x) z) volume := by
  let d : ℕ → ℂ := fun n => 1 / ((n : ℂ) + 1)
  have hd0 : Tendsto d atTop (𝓝 (0 : ℂ)) := tendsto_one_div_add_atTop_nhds_zero_nat
  have hdne : ∀ n, d n ≠ 0 := by
    intro n
    dsimp [d]
    apply one_div_ne_zero
    exact_mod_cast (by omega : n + 1 ≠ 0)
  have hd : Tendsto d atTop (𝓝[≠] (0 : ℂ)) :=
    tendsto_nhdsWithin_iff.mpr ⟨hd0, Eventually.of_forall hdne⟩
  apply aestronglyMeasurable_of_tendsto_ae atTop
    (f := fun n x => (d n)⁻¹ * (f (z + d n) x - f z x))
  · intro n
    exact ((hi (z + d n)).aestronglyMeasurable.sub (hi z).aestronglyMeasurable).const_mul _
  · exact Eventually.of_forall (fun x => by
      simpa only [smul_eq_mul, Function.comp_def] using ((hh x z).hasDerivAt.tendsto_slope_zero.comp hd))

theorem parametric_integral_holomorphic
    (f : ℂ → ℝ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (h_holo : ∀ x, Differentiable ℂ (fun z => f z x))
    (h_int : ∀ z, Integrable (f z) volume)
    (h_dom : ∃ g : ℝ → ℝ, Integrable g volume ∧
      ∀ z ∈ Ω, ∀ x, ‖f z x‖ ≤ g x) :
    DifferentiableOn ℂ (fun z => ∫ x, f z x) Ω := by
  obtain ⟨g, hg, hbound⟩ := h_dom
  intro z hz
  obtain ⟨r, hr, hball⟩ := Metric.isOpen_iff.mp hΩ z hz
  have hhalf : 0 < r / 2 := by linarith
  have hderbound : ∀ x : ℝ, ∀ w ∈ ball z (r / 2),
      ‖deriv (fun v => f v x) w‖ ≤ g x / (r / 2) := by
    intro x w hw
    apply Complex.norm_deriv_le_of_forall_mem_sphere_norm_le hhalf
      ((h_holo x).differentiableOn.diffContOnCl_ball subset_rfl)
    intro v hv
    apply hbound v (hball ?_) x
    have hsub : closedBall w (r / 2) ⊆ ball z r :=
      closedBall_subset_ball' (by have := mem_ball.mp hw; linarith)
    exact hsub (sphere_subset_closedBall hv)
  have H := hasDerivAt_integral_of_dominated_loc_of_deriv_le
    (F := f) (F' := fun w x => deriv (fun v => f v x) w)
    (bound := fun x => g x / (r / 2)) (ball_mem_nhds z hhalf)
    (Eventually.of_forall (fun w => (h_int w).aestronglyMeasurable)) (h_int z)
    (measurable_complex_deriv_parameter f h_holo h_int z)
    (Eventually.of_forall hderbound) (hg.div_const _)
    (Eventually.of_forall (fun x w _ => (h_holo x w).hasDerivAt))
  exact H.2.differentiableAt.differentiableWithinAt

end ComplexToolkit
