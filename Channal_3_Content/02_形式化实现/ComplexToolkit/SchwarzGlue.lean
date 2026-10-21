import Mathlib
import ComplexToolkit.RectangleSplit

namespace ComplexToolkit

open Complex Metric Set MeasureTheory Filter
open scoped Topology Interval

lemma rectIntegral_zero_one_half {f : ℂ → ℂ} {z w : ℂ}
    (hc : ContinuousOn f (Rectangle z w))
    (hd : ∀ x ∈ Rectangle z w, x.im ≠ 0 → DifferentiableAt ℂ f x)
    (hside : 0 ≤ min z.im w.im ∨ max z.im w.im ≤ 0) :
    rectIntegral f z w = 0 := by
  simpa only [rectIntegral, smul_eq_mul] using
    Complex.integral_boundary_rect_eq_zero_of_continuousOn_of_differentiableOn f z w hc
      (by
        intro x hx
        have hx' : x ∈ Rectangle z w := by
          simpa only [Rectangle, mem_reProdIm, Set.uIcc, mem_Icc] using
            And.intro (And.intro (le_of_lt hx.1.1) (le_of_lt hx.1.2))
              (And.intro (le_of_lt hx.2.1) (le_of_lt hx.2.2))
        apply (hd x hx' ?_).differentiableWithinAt
        rcases hside with h | h
        · exact ne_of_gt (lt_of_le_of_lt h hx.2.1)
        · exact ne_of_lt (lt_of_lt_of_le hx.2.2 h))

lemma rectIntegral_zero_off_axis {f : ℂ → ℂ} {z w : ℂ}
    (hc : ContinuousOn f (Rectangle z w))
    (hd : ∀ x ∈ Rectangle z w, x.im ≠ 0 → DifferentiableAt ℂ f x) :
    rectIntegral f z w = 0 := by
  by_cases hpos : 0 ≤ min z.im w.im
  · exact rectIntegral_zero_one_half hc hd (Or.inl hpos)
  by_cases hneg : max z.im w.im ≤ 0
  · exact rectIntegral_zero_one_half hc hd (Or.inr hneg)
  have ht : (0 : ℝ) ∈ uIcc z.im w.im := ⟨(lt_of_not_ge hpos).le, (lt_of_not_ge hneg).le⟩
  have hsub₁ : Rectangle z (w.re : ℂ) ⊆ Rectangle z w := by
    intro x hx
    simp only [Rectangle, mem_reProdIm, ofReal_re, ofReal_im] at hx ⊢
    exact ⟨hx.1, uIcc_subset_uIcc_left ht hx.2⟩
  have hsub₂ : Rectangle (z.re : ℂ) w ⊆ Rectangle z w := by
    intro x hx
    simp only [Rectangle, mem_reProdIm, ofReal_re, ofReal_im] at hx ⊢
    exact ⟨hx.1, uIcc_subset_uIcc_right ht hx.2⟩
  have hside₁ : 0 ≤ min z.im (w.re : ℂ).im ∨ max z.im (w.re : ℂ).im ≤ 0 := by
    simp only [ofReal_im]
    rcases le_total 0 z.im with h | h
    · exact Or.inl (le_min h le_rfl)
    · exact Or.inr (max_le h le_rfl)
  have hside₂ : 0 ≤ min (z.re : ℂ).im w.im ∨ max (z.re : ℂ).im w.im ≤ 0 := by
    simp only [ofReal_im]
    rcases le_total 0 w.im with h | h
    · exact Or.inl (le_min le_rfl h)
    · exact Or.inr (max_le le_rfl h)
  have H₁ := rectIntegral_zero_one_half (hc.mono hsub₁)
    (fun x hx => hd x (hsub₁ hx)) hside₁
  have H₂ := rectIntegral_zero_one_half (hc.mono hsub₂)
    (fun x hx => hd x (hsub₂ hx)) hside₂
  have H := rectIntegral_vertical_split hc ht
  simpa only [Complex.ofReal_zero, zero_mul, add_zero, H₁, H₂] using H

theorem differentiableOn_of_continuousOn_off_real_axis
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hc : ContinuousOn f Ω)
    (hd : ∀ z ∈ Ω, z.im ≠ 0 → DifferentiableAt ℂ f z) :
    DifferentiableOn ℂ f Ω := by
  apply (Complex.isConservativeOn_and_continuousOn_iff_isDifferentiableOn hΩ).mp
  refine ⟨?_, hc⟩
  intro z w hzw
  apply (add_eq_zero_iff_eq_neg).mp
  rw [Complex.wedgeIntegral_add_wedgeIntegral_eq]
  simpa only [rectIntegral, smul_eq_mul] using
    rectIntegral_zero_off_axis (hc.mono hzw) (fun x hx => hd x (hzw hx))

end ComplexToolkit

