import Mathlib

namespace ComplexToolkit

open Complex Metric Set MeasureTheory AffineMap

lemma segment_integral_eq_sub
    {s : Set ℂ} (hs : Convex ℝ s) {f F : ℂ → ℂ}
    (hf : ContinuousOn f s) (hF : ∀ z ∈ s, HasDerivWithinAt F (f z) s z)
    {a b : ℂ} (ha : a ∈ s) (hb : b ∈ s) :
    (∫ t in (0 : ℝ)..1, f (a + (t : ℂ) * (b - a)) * (b - a)) = F b - F a := by
  let γ : ℝ → ℂ := lineMap a b
  have hmaps : MapsTo γ (Icc 0 1) s := fun t ht => hs.lineMap_mem ha hb ht
  have hγ : ∀ t : ℝ, HasDerivAt γ (b - a) t := fun t => hasDerivAt_lineMap
  have hchain : ∀ t ∈ Icc (0 : ℝ) 1,
      HasDerivWithinAt (F ∘ γ) ((b - a) * f (γ t)) (Icc 0 1) t := by
    intro t ht
    simpa only [smul_eq_mul] using (hF (γ t) (hmaps ht)).scomp t
      ((hγ t).hasDerivWithinAt) hmaps
  have hcont : ContinuousOn (F ∘ γ) (Icc (0 : ℝ) 1) :=
    fun t ht => (hchain t ht).continuousWithinAt
  have hint : IntervalIntegrable (fun t => (b - a) * f (γ t)) volume 0 1 :=
    (show ContinuousOn (fun t => (b - a) * f (γ t)) (uIcc 0 1) from by
      rw [uIcc_of_le (by norm_num : (0 : ℝ) ≤ 1)]
      exact continuousOn_const.mul (hf.comp (by fun_prop) hmaps)).intervalIntegrable
  have H := intervalIntegral.integral_eq_sub_of_hasDerivAt_of_le (by norm_num : (0 : ℝ) ≤ 1)
    hcont (fun t ht => (hchain t (Ioo_subset_Icc_self ht)).hasDerivAt
      (Icc_mem_nhds ht.1 ht.2)) hint
  simpa [γ, Function.comp_def, lineMap_apply_module', real_smul, add_comm, mul_comm] using H

theorem goursat_triangle (f : ℂ → ℂ) (Ω : Set ℂ) (p q r : ℂ)
    (hΩ : IsOpen Ω)
    (hT : convexHull ℝ ({p, q, r} : Set ℂ) ⊆ Ω)
    (hd : DifferentiableOn ℂ f Ω) :
    (∫ t in (0 : ℝ)..1, f (p + (t : ℂ) * (q - p)) * (q - p)) +
    (∫ t in (0 : ℝ)..1, f (q + (t : ℂ) * (r - q)) * (r - q)) +
    (∫ t in (0 : ℝ)..1, f (r + (t : ℂ) * (p - r)) * (p - r)) = 0 := by
  let T := convexHull ℝ ({p, q, r} : Set ℂ)
  have hcv : Convex ℝ T := convex_convexHull ℝ _
  have hdT : DifferentiableOn ℂ f T := hd.mono hT
  obtain ⟨F, hF⟩ := hcv.exists_forall_hasDerivWithinAt hdT
  have hp : p ∈ T := subset_convexHull ℝ _ (by simp)
  have hq : q ∈ T := subset_convexHull ℝ _ (by simp)
  have hr : r ∈ T := subset_convexHull ℝ _ (by simp)
  rw [segment_integral_eq_sub hcv hdT.continuousOn hF hp hq,
    segment_integral_eq_sub hcv hdT.continuousOn hF hq hr,
    segment_integral_eq_sub hcv hdT.continuousOn hF hr hp]
  ring

end ComplexToolkit
