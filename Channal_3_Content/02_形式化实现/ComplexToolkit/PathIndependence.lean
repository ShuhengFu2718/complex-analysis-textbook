import Mathlib
import ComplexToolkit.PathCore
import ComplexToolkit.Primitives

namespace ComplexToolkit

open Complex Metric Set MeasureTheory AffineMap Filter
open scoped Topology Interval

lemma edgeIntegral_eq_interval (f : ℂ → ℂ) (a b : ℂ) :
    edgeIntegral f a b = ∫ t in (0 : ℝ)..1, f (a + (t : ℂ) * (b - a)) * (b - a) := by
  simp only [edgeIntegral, curveIntegral_segment, form, ContinuousLinearMap.smulRight_apply,
    one_apply_eq_self, smul_eq_mul, lineMap_apply_module', real_smul, add_comm, mul_comm]

lemma admissiblePath_integral_eq_sub
    {Ω : Set ℂ} {f F : ℂ → ℂ} (hc : ContinuousOn f Ω)
    (hF : ∀ z ∈ Ω, HasDerivAt F (f z) z)
    {a b v : ℂ} (p : AdmissiblePath Ω f a b v) : v = F b - F a := by
  induction p with
  | refl ha => simp
  | segment hs =>
      rw [edgeIntegral_eq_interval]
      exact segment_integral_eq_sub (convex_segment (𝕜 := ℝ) _ _) (hc.mono hs)
        (fun z hz => (hF z (hs hz)).hasDerivWithinAt)
        (left_mem_segment ℝ _ _) (right_mem_segment ℝ _ _)
  | curve γ a b hm hd hi =>
      apply intervalIntegral.integral_eq_sub_of_hasDerivAt _ hi
      intro t ht
      simpa only [Function.comp_def, smul_eq_mul, mul_comm] using
        (hF (γ t) (hm ht)).scomp t (hd t ht)
  | trans p q hp hq => rw [hp, hq]; ring
  | symm p hp => rw [hp]; ring

set_option backward.isDefEq.respectTransparency false in
-- @step:ch03-path-independence-01 完整分段路径积分唯一性构造原函数
theorem path_independence
    (f : ℂ → ℂ) (Ω : Set ℂ) (ho : IsOpen Ω) (hconn : IsPreconnected Ω)
    (hc : ContinuousOn f Ω) :
    Complex.IsExactOn f Ω ↔ ClosedIntegralsVanish Ω f := by
  constructor
  · rintro ⟨F, hF⟩ a v p
    simpa using admissiblePath_integral_eq_sub hc hF p
  · intro hclosed
    classical
    by_cases hne : Ω.Nonempty
    · obtain ⟨a, ha⟩ := hne
      let F : ℂ → ℂ := fun z => if hz : z ∈ Ω then
        Classical.choose (exists_admissiblePath (f := f) ho hconn ha hz) else 0
      have hpF : ∀ z (hz : z ∈ Ω), AdmissiblePath Ω f a z (F z) := by
        intro z hz
        simpa only [F, dite_eq_left hz] using
          Classical.choose_spec (exists_admissiblePath (f := f) ho hconn ha hz)
      refine ⟨F, ?_⟩
      intro z hz
      obtain ⟨r, hr, hball⟩ := Metric.isOpen_iff.mp ho z hz
      have heq : F =ᶠ[𝓝 z] (fun w => F z + edgeIntegral f z w) := by
        filter_upwards [ball_mem_nhds z hr] with w hw
        have p := (hpF z hz).trans (AdmissiblePath.segment
          (((convex_ball z r).segment_subset (mem_ball_self hr) hw).trans hball))
        exact (p.value_unique hclosed (hpF w (hball hw))).symm
      have hform : ContinuousOn (form f) (ball z r) := by
        exact ((ContinuousLinearMap.smulRightL ℂ ℂ ℂ
          (1 : ℂ →L[ℂ] ℂ)).continuous.comp_continuousOn (hc.mono hball))
      have hedgeF := HasFDerivWithinAt.curveIntegral_segment_source
        (a := z) (convex_ball z r) hform (mem_ball_self hr)
      have hedge : HasDerivAt (edgeIntegral f z) (f z) z := by
        rw [hasDerivAt_iff_isLittleO]
        have H := (hedgeF.hasFDerivAt (ball_mem_nhds z hr)).hasDerivAt.isLittleO
        simpa only [edgeIntegral, form, ContinuousLinearMap.smulRight_apply,
          one_apply_eq_self, one_smul, smul_eq_mul, one_mul] using H
      exact (hedge.const_add (F z)).congr_of_eventuallyEq heq
    · have hempty : Ω = ∅ := not_nonempty_iff_eq_empty.mp hne
      rw [hempty]
      exact ⟨fun _ => 0, by simp⟩

end ComplexToolkit

