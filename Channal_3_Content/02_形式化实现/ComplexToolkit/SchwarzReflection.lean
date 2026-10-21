import Mathlib
import ComplexToolkit.SchwarzGlue

namespace ComplexToolkit

open Complex Metric Set Filter
open scoped Topology ComplexConjugate

noncomputable def reflect (f : ℂ → ℂ) : ℂ → ℂ := fun z =>
  if 0 ≤ z.im then f z else conj (f (conj z))

lemma reflect_eq_upper {f : ℂ → ℂ} {z : ℂ} (hz : 0 ≤ z.im) : reflect f z = f z := by simp [reflect, hz]

lemma reflect_eq_lower {f : ℂ → ℂ} {z : ℂ} (hz : z.im < 0) : reflect f z = conj (f (conj z)) := by simp [reflect, hz.not_ge]

lemma continuousOn_reflect
    {f : ℂ → ℂ} {Ω : Set ℂ} (hsym : ∀ z ∈ Ω, conj z ∈ Ω)
    (hc : ContinuousOn f (Ω ∩ {z | 0 ≤ z.im}))
    (hr : ∀ z ∈ Ω ∩ {z | z.im = 0}, (f z).im = 0) :
    ContinuousOn (reflect f) Ω := by
  have hupper : ContinuousOn f (Ω ∩ closure {z : ℂ | 0 ≤ z.im}) := by
    simpa only [(isClosed_le continuous_const continuous_im).closure_eq] using hc
  have hlower : ContinuousOn (fun z => conj (f (conj z)))
      (Ω ∩ closure {z : ℂ | ¬ 0 ≤ z.im}) := by
    have H : ContinuousOn (fun z => conj (f (conj z))) (Ω ∩ {z : ℂ | z.im ≤ 0}) := by
      apply (hc.comp continuous_conj.continuousOn ?_).star
      intro z hz
      exact ⟨hsym z hz.1, by simpa only [mem_setOf_eq, conj_im, neg_nonneg] using hz.2⟩
    simpa only [not_le, closure_setOfPred_im_lt] using H
  have hboundary : ∀ z ∈ Ω ∩ frontier {z : ℂ | 0 ≤ z.im},
      f z = conj (f (conj z)) := by
    intro z hz
    have him : z.im = 0 := by simpa only [frontier_setOfPred_le_im, mem_setOf_eq] using hz.2
    have hzreal : conj z = z := conj_eq_iff_im.mpr him
    have hfreal : conj (f z) = f z := conj_eq_iff_im.mpr (hr z ⟨hz.1, him⟩)
    rw [hzreal, hfreal]
  exact hupper.if hboundary hlower

lemma differentiableOn_reflect_off_axis
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hsym : ∀ z ∈ Ω, conj z ∈ Ω)
    (hh : DifferentiableOn ℂ f (Ω ∩ {z | 0 < z.im})) :
    ∀ z ∈ Ω, z.im ≠ 0 → DifferentiableAt ℂ (reflect f) z := by
  intro z hz hne
  by_cases h : 0 < z.im
  · apply (hh.differentiableAt ((hΩ.inter (isOpen_lt continuous_const continuous_im)).mem_nhds ⟨hz, h⟩)).congr_of_eventuallyEq
    filter_upwards [isOpen_lt continuous_const continuous_im |>.mem_nhds h] with w hw
    simp [reflect, le_of_lt hw]
  · have hneg : z.im < 0 := by
      rcases lt_or_gt_of_ne hne with hn | hp
      · exact hn
      · exact False.elim (h hp)
    have hconj : conj z ∈ Ω ∩ {z | 0 < z.im} := by
      exact ⟨hsym z hz, by simp [conj_im, hneg]⟩
    have hd := hh.differentiableAt ((hΩ.inter (isOpen_lt continuous_const continuous_im)).mem_nhds hconj)
    have hdc : DifferentiableAt ℂ (conj ∘ f ∘ conj) z := by simpa using hd.conj_conj
    apply hdc.congr_of_eventuallyEq
    filter_upwards [(isOpen_lt continuous_im continuous_const).mem_nhds hneg] with w hw
    simp [reflect, hw.not_ge, Function.comp_def]

-- @step:ch04-schwarz-reflect-12 跨轴矩形分割、Morera与共轭延拓
theorem schwarz_reflection
    (f : ℂ → ℂ) (Ω : Set ℂ) (hΩ : IsOpen Ω)
    (hsym : ∀ z ∈ Ω, star z ∈ Ω)
    (h_holo : DifferentiableOn ℂ f (Ω ∩ {z | 0 < z.im}))
    (h_cont : ContinuousOn f (Ω ∩ {z | 0 ≤ z.im}))
    (h_real : ∀ z ∈ Ω ∩ {z | z.im = 0}, (f z).im = 0) :
    ∃ F : ℂ → ℂ,
      (∀ z ∈ Ω ∩ {z | 0 ≤ z.im}, F z = f z) ∧
      (∀ z ∈ Ω ∩ {z | z.im < 0}, F z = star (f (star z))) ∧
      DifferentiableOn ℂ F Ω := by
  let F := reflect f
  have hsym' : ∀ z ∈ Ω, conj z ∈ Ω := hsym
  have hc := continuousOn_reflect hsym' h_cont h_real
  have hoff := differentiableOn_reflect_off_axis hΩ hsym' h_holo
  have hdiff := differentiableOn_of_continuousOn_off_real_axis hΩ hc hoff
  refine ⟨F, ?_, ?_, ?_⟩
  · intro z hz; exact reflect_eq_upper hz.2
  · intro z hz; exact reflect_eq_lower hz.2
  · exact hdiff

end ComplexToolkit

