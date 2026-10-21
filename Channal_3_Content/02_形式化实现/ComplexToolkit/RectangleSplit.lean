import Mathlib

namespace ComplexToolkit

open Complex Set MeasureTheory
open scoped Interval

noncomputable def rectIntegral (f : ℂ → ℂ) (z w : ℂ) : ℂ :=
  (∫ x in z.re..w.re, f (x + z.im * I)) -
  (∫ x in z.re..w.re, f (x + w.im * I)) +
  I * (∫ y in z.im..w.im, f (w.re + y * I)) -
  I * (∫ y in z.im..w.im, f (z.re + y * I))

theorem rectIntegral_vertical_split {f : ℂ → ℂ} {z w : ℂ} {t : ℝ}
    (hc : ContinuousOn f (Rectangle z w)) (ht : t ∈ uIcc z.im w.im) :
    rectIntegral f z w = rectIntegral f z (w.re + t * I) +
      rectIntegral f (z.re + t * I) w := by
  have hint (a : ℝ) (ha : a ∈ uIcc z.re w.re) :
      IntervalIntegrable (fun y => f (a + y * I)) volume z.im w.im := by
    apply ContinuousOn.intervalIntegrable
    apply hc.comp (by fun_prop)
    intro y hy
    simpa [Rectangle, mem_reProdIm] using And.intro ha hy
  have hsub₁ : uIcc z.im t ⊆ uIcc z.im w.im := uIcc_subset_uIcc_left ht
  have hsub₂ : uIcc t w.im ⊆ uIcc z.im w.im := uIcc_subset_uIcc_right ht
  have hw := hint w.re (right_mem_uIcc)
  have hz := hint z.re (left_mem_uIcc)
  have hvw := intervalIntegral.integral_add_adjacent_intervals
    (hw.mono_set hsub₁) (hw.mono_set hsub₂)
  have hvz := intervalIntegral.integral_add_adjacent_intervals
    (hz.mono_set hsub₁) (hz.mono_set hsub₂)
  simp only [rectIntegral, add_re, ofReal_re, mul_re, I_re, ofReal_im, I_im,
    mul_zero, zero_mul, sub_zero, add_zero, add_im, mul_im, mul_one, zero_add]
  rw [← hvw, ← hvz]
  ring

end ComplexToolkit

