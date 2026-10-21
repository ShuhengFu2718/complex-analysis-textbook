import Mathlib

namespace ComplexToolkit

open Complex Metric Set MeasureTheory AffineMap
open scoped Interval Topology

noncomputable def form (f : ℂ → ℂ) (z : ℂ) : ℂ →L[ℂ] ℂ :=
  (1 : ℂ →L[ℂ] ℂ).smulRight (f z)

noncomputable def edgeIntegral (f : ℂ → ℂ) (a b : ℂ) : ℂ :=
  ∫ᶜ z in Path.segment a b, form f z

/-- Finite piecewise differentiable paths and their integrals. The constructors explicitly
restrict each elementary piece to Ω; reversal and concatenation are the usual path operations. -/
inductive AdmissiblePath (Ω : Set ℂ) (f : ℂ → ℂ) : ℂ → ℂ → ℂ → Prop
  | refl {a : ℂ} (ha : a ∈ Ω) : AdmissiblePath Ω f a a 0
  | segment {a b : ℂ} (hs : segment ℝ a b ⊆ Ω) :
      AdmissiblePath Ω f a b (edgeIntegral f a b)
  | curve (γ : ℝ → ℂ) (a b : ℝ)
      (hm : MapsTo γ (uIcc a b) Ω)
      (hd : ∀ t ∈ uIcc a b, HasDerivAt γ (deriv γ t) t)
      (hi : IntervalIntegrable (fun t => f (γ t) * deriv γ t) volume a b) :
      AdmissiblePath Ω f (γ a) (γ b) (∫ t in a..b, f (γ t) * deriv γ t)
  | trans {a b c v w : ℂ} (p : AdmissiblePath Ω f a b v)
      (q : AdmissiblePath Ω f b c w) : AdmissiblePath Ω f a c (v + w)
  | symm {a b v : ℂ} (p : AdmissiblePath Ω f a b v) : AdmissiblePath Ω f b a (-v)

def ClosedIntegralsVanish (Ω : Set ℂ) (f : ℂ → ℂ) : Prop :=
  ∀ a v, AdmissiblePath Ω f a a v → v = 0

lemma AdmissiblePath.endpoints {Ω : Set ℂ} {f : ℂ → ℂ} {a b v : ℂ}
    (p : AdmissiblePath Ω f a b v) : a ∈ Ω ∧ b ∈ Ω := by
  induction p with
  | refl ha => exact ⟨ha, ha⟩
  | segment hs => exact ⟨hs (left_mem_segment ℝ _ _), hs (right_mem_segment ℝ _ _)⟩
  | curve γ a b hm hd hi => exact ⟨hm left_mem_uIcc, hm right_mem_uIcc⟩
  | trans p q hp hq => exact ⟨hp.1, hq.2⟩
  | symm p hp => exact hp.symm

lemma AdmissiblePath.value_unique {Ω : Set ℂ} {f : ℂ → ℂ}
    (hclosed : ClosedIntegralsVanish Ω f) {a b v w : ℂ}
    (p : AdmissiblePath Ω f a b v) (q : AdmissiblePath Ω f a b w) : v = w := by
  have H := hclosed a (v + -w) (p.trans q.symm)
  exact sub_eq_zero.mp (by simpa only [sub_eq_add_neg] using H)

lemma exists_admissiblePath
    {Ω : Set ℂ} {f : ℂ → ℂ} (ho : IsOpen Ω) (hc : IsPreconnected Ω)
    {a b : ℂ} (ha : a ∈ Ω) (hb : b ∈ Ω) :
    ∃ v, AdmissiblePath Ω f a b v := by
  let R : Set ℂ := {z | ∃ v, AdmissiblePath Ω f a z v}
  have hRΩ : R ⊆ Ω := by
    rintro z ⟨v, p⟩
    exact p.endpoints.2
  have hRopen : IsOpen R := by
    apply Metric.isOpen_iff.mpr
    rintro z ⟨v, p⟩
    obtain ⟨r, hr, hball⟩ := Metric.isOpen_iff.mp ho z p.endpoints.2
    refine ⟨r, hr, ?_⟩
    intro w hw
    exact ⟨v + edgeIntegral f z w, p.trans (.segment
      (((convex_ball z r).segment_subset (mem_ball_self hr) hw).trans hball))⟩
  have hcomopen : IsOpen (Ω \ R) := by
    apply Metric.isOpen_iff.mpr
    intro z hz
    obtain ⟨r, hr, hball⟩ := Metric.isOpen_iff.mp ho z hz.1
    refine ⟨r, hr, ?_⟩
    intro w hw
    refine ⟨hball hw, ?_⟩
    rintro ⟨v, p⟩
    apply hz.2
    exact ⟨v + edgeIntegral f w z, p.trans (.segment
      (((convex_ball z r).segment_subset hw (mem_ball_self hr)).trans hball))⟩
  have hcover : Ω ⊆ R ∪ (Ω \ R) := by intro z hz; by_cases h : z ∈ R <;> simp_all
  have hdis : Disjoint R (Ω \ R) := disjoint_sdiff_right
  rcases hc.subset_or_subset hRopen hcomopen hdis hcover with H | H
  · exact H hb
  · exact False.elim ((H ha).2 ⟨0, AdmissiblePath.refl ha⟩)

end ComplexToolkit

