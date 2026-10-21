import Mathlib

namespace ComplexToolkit

open Complex Metric Set MeasureTheory Filter
open scoped Topology

def LocallyDominated {X : Type*} [MeasurableSpace X] (μ : Measure X)
    (Ω : Set ℂ) (f : ℂ → X → ℂ) : Prop :=
  ∀ z ∈ Ω, ∃ r : ℝ, 0 < r ∧ ball z r ⊆ Ω ∧ ∃ g : X → ℝ,
    Integrable g μ ∧ ∀ w ∈ ball z r, ∀ x, ‖f w x‖ ≤ g x

lemma measurable_deriv_parameter_on {X : Type*} [MeasurableSpace X] (μ : Measure X)
    {f : ℂ → X → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω)
    (hf : ∀ x, DifferentiableOn ℂ (fun z => f z x) Ω)
    (hi : ∀ z ∈ Ω, Integrable (f z) μ) {z : ℂ} (hz : z ∈ Ω) :
    AEStronglyMeasurable (fun x => deriv (fun w => f w x) z) μ := by
  classical
  let d : ℕ → ℂ := fun n => 1 / ((n : ℂ) + 1)
  have hd0 : Tendsto d atTop (𝓝 (0 : ℂ)) := tendsto_one_div_add_atTop_nhds_zero_nat
  have hdne : ∀ n, d n ≠ 0 := by
    intro n
    dsimp [d]
    apply one_div_ne_zero
    exact_mod_cast (by omega : n + 1 ≠ 0)
  have hd : Tendsto d atTop (𝓝[≠] (0 : ℂ)) :=
    tendsto_nhdsWithin_iff.mpr ⟨hd0, Eventually.of_forall hdne⟩
  have hmem : ∀ᶠ n in atTop, z + d n ∈ Ω := by
    have H : Tendsto (fun n => z + d n) atTop (𝓝 z) := by
      simpa only [add_zero] using tendsto_const_nhds.add hd0
    exact H.eventually (hΩ.mem_nhds hz)
  let q : ℕ → X → ℂ := fun n x => if z + d n ∈ Ω then
    (d n)⁻¹ * (f (z + d n) x - f z x) else 0
  apply aestronglyMeasurable_of_tendsto_ae atTop (f := q)
  · intro n
    by_cases hn : z + d n ∈ Ω
    · simpa only [q, ite_eq_left hn, Pi.sub_apply] using
        ((hi (z + d n) hn).aestronglyMeasurable.sub (hi z hz).aestronglyMeasurable).const_mul ((d n)⁻¹)
    · simpa only [q, ite_eq_right hn] using (aestronglyMeasurable_const : AEStronglyMeasurable (fun _ : X => (0 : ℂ)) μ)
  · apply Eventually.of_forall
    intro x
    have H := ((hf x).differentiableAt (hΩ.mem_nhds hz)).hasDerivAt.tendsto_slope_zero.comp hd
    apply H.congr'
    filter_upwards [hmem] with n hn
    simp only [q, ite_eq_left hn, smul_eq_mul, Function.comp_def]

theorem parametric_generic_first_derivative {X : Type*} [MeasurableSpace X]
    (μ : Measure X) (Ω : Set ℂ) (hΩ : IsOpen Ω) (f : ℂ → X → ℂ)
    (hf : ∀ x, DifferentiableOn ℂ (fun z => f z x) Ω)
    (hi : ∀ z ∈ Ω, Integrable (f z) μ) (hdom : LocallyDominated μ Ω f) :
    (∀ z ∈ Ω, Integrable (fun x => deriv (fun w => f w x) z) μ ∧
      HasDerivAt (fun w => ∫ x, f w x ∂μ)
        (∫ x, deriv (fun w => f w x) z ∂μ) z) ∧
    LocallyDominated μ Ω (fun z x => deriv (fun w => f w x) z) := by
  have hbound : ∀ z ∈ Ω, ∃ r : ℝ, 0 < r ∧ ball z r ⊆ Ω ∧ ∃ g : X → ℝ,
      Integrable g μ ∧ ∀ w ∈ ball z r, ∀ x, ‖deriv (fun v => f v x) w‖ ≤ g x := by
    intro z hz
    obtain ⟨r, hr, hb, g, hg, hfg⟩ := hdom z hz
    have hh : 0 < r / 2 := by linarith
    refine ⟨r / 2, hh, (ball_subset_ball (by linarith)).trans hb,
      (fun x => g x / (r / 2)), hg.div_const _, ?_⟩
    intro w hw x
    have hsub : closedBall w (r / 2) ⊆ ball z r :=
      closedBall_subset_ball' (by have := mem_ball.mp hw; linarith)
    apply Complex.norm_deriv_le_of_forall_mem_sphere_norm_le hh
      (((hf x).mono (hsub.trans hb)).diffContOnCl_ball subset_rfl)
    intro v hv
    exact hfg v (hsub (sphere_subset_closedBall hv)) x
  constructor
  · intro z hz
    obtain ⟨r, hr, hb, g, hg, hfg⟩ := hbound z hz
    apply hasDerivAt_integral_of_dominated_loc_of_deriv_le
      (F := f) (F' := fun w x => deriv (fun v => f v x) w)
      (bound := g) (ball_mem_nhds z hr)
    · filter_upwards [hΩ.mem_nhds hz] with w hw
      exact (hi w hw).aestronglyMeasurable
    · exact hi z hz
    · exact measurable_deriv_parameter_on μ hΩ hf hi hz
    · exact Eventually.of_forall (fun x w hw => hfg w hw x)
    · exact hg
    · exact Eventually.of_forall (fun x w hw =>
        ((hf x).differentiableAt (hΩ.mem_nhds (hb hw))).hasDerivAt)
  · exact hbound

/-- The full fixed-order differentiation-under-integral statement of qmd4.9,
for an arbitrary measure and the original locally dominated analytic family. -/
theorem parametric_generic_all_orders {X : Type*} [MeasurableSpace X]
    (μ : Measure X) (Ω : Set ℂ) (hΩ : IsOpen Ω) (f : ℂ → X → ℂ)
    (hf : ∀ x, DifferentiableOn ℂ (fun z => f z x) Ω)
    (hi : ∀ z ∈ Ω, Integrable (f z) μ) (hdom : LocallyDominated μ Ω f) (n : ℕ) :
    (∀ z ∈ Ω, Integrable (fun x => iteratedDeriv n (fun w => f w x) z) μ) ∧
    LocallyDominated μ Ω (fun z x => iteratedDeriv n (fun w => f w x) z) ∧
    (∀ z ∈ Ω, iteratedDeriv n (fun w => ∫ x, f w x ∂μ) z =
      ∫ x, iteratedDeriv n (fun w => f w x) z ∂μ) := by
  induction n with
  | zero =>
      simp only [iteratedDeriv_zero]
      exact ⟨hi, hdom, fun _ _ => True.intro⟩
  | succ n ih =>
      let F : ℂ → X → ℂ := fun z x => iteratedDeriv n (fun w => f w x) z
      have hFn : ∀ x, DifferentiableOn ℂ (fun z => F z x) Ω := by
        intro x
        dsimp only [F]
        rw [iteratedDeriv_eq_iterate]
        exact ((hf x).analyticOnNhd hΩ).iterated_deriv n |>.differentiableOn
      have H := parametric_generic_first_derivative μ Ω hΩ F hFn ih.1 ih.2.1
      refine ⟨?_, ?_, ?_⟩
      · intro z hz
        simpa only [F, iteratedDeriv_succ] using (H.1 z hz).1
      · simpa only [F, iteratedDeriv_succ] using H.2
      · intro z hz
        have heq : iteratedDeriv n (fun w => ∫ x, f w x ∂μ) =ᶠ[𝓝 z]
            (fun w => ∫ x, F w x ∂μ) := by
          filter_upwards [hΩ.mem_nhds hz] with w hw
          exact ih.2.2 w hw
        have hd := (H.1 z hz).2.congr_of_eventuallyEq heq
        rw [iteratedDeriv_succ, hd.deriv]
        simp only [F, iteratedDeriv_succ]

end ComplexToolkit

