import Mathlib
import ComplexToolkit.GlobalTheory
import ComplexToolkit.InfinityResidue


set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex ComplexToolkit ComplexToolkit.GlobalProofSupport Metric Filter Set
open scoped Topology

/-- Punctured holomorphy supplies all sufficiently small circle integrability. -/
theorem circleIntegrable_eventually_of_punctured (f : Complex → Complex) (p : Complex)
    (hf : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex f z) :
    ∀ᶠ e in 𝓝[>] (0 : Real), CircleIntegrable f p e := by
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at hf
  obtain ⟨ d, hd, hfd⟩ := hf
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
  refine ⟨ d, hd, fun e hed hep => ?_⟩
  have he : 0 < e := hep
  have helt : e < d := by
    simpa only [Real.dist_eq, sub_zero, abs_of_pos he] using hed
  apply ContinuousOn.circleIntegrable he.le
  intro z hz
  have hzp : z ≠ p := by
    intro heq
    subst z
    have hs := Metric.mem_sphere.mp hz
    simp at hs
    linarith
  exact (hfd (by rw [Metric.mem_sphere.mp hz]; exact helt) hzp).continuousAt.continuousWithinAt

/-- Linearity of local residues for arbitrary isolated singularities. -/
theorem residue_add (f g : Complex → Complex) (p : Complex)
    (hf : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex f z)
    (hg : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex g z) :
    residue (fun z => f z + g z) p = residue f p + residue g p := by
  have hfg : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex (fun z => f z + g z) z := by
    filter_upwards [hf, hg] with z hfd hgd
    exact hfd.add hgd
  have h2pi : (2 * Real.pi * I : Complex) ≠ 0 := by simp [Real.pi_ne_zero, I_ne_zero]
  have hE : ∀ᶠ e in 𝓝[>] (0 : Real),
      residue (fun z => f z + g z) p = residue f p + residue g p := by
    filter_upwards [circleIntegral_eventually_eq_residue f p hf,
      circleIntegral_eventually_eq_residue g p hg,
      circleIntegral_eventually_eq_residue (fun z => f z + g z) p hfg,
      circleIntegrable_eventually_of_punctured f p hf,
      circleIntegrable_eventually_of_punctured g p hg] with e hcf hcg hcs hif hig
    have hsum := circleIntegral.integral_add hif hig
    rw [hcf, hcg, hcs] at hsum
    apply mul_left_cancel₀ h2pi
    rw [mul_add]
    exact hsum
  obtain ⟨ e, he⟩ := hE.exists
  exact he

/-- Scalar multiplication of local residues for arbitrary isolated singularities. -/
theorem residue_const_mul (f : Complex → Complex) (p a : Complex)
    (hf : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex f z) :
    residue (fun z => a * f z) p = a * residue f p := by
  have hfg : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex (fun z => a * f z) z := by
    filter_upwards [hf] with z hz
    exact hz.const_mul a
  have h2pi : (2 * Real.pi * I : Complex) ≠ 0 := by simp [Real.pi_ne_zero, I_ne_zero]
  have hE : ∀ᶠ e in 𝓝[>] (0 : Real),
      residue (fun z => a * f z) p = a * residue f p := by
    filter_upwards [circleIntegral_eventually_eq_residue f p hf,
      circleIntegral_eventually_eq_residue (fun z => a * f z) p hfg] with e hcf hcg
    have hmul := circleIntegral.integral_const_mul a f p e
    rw [hcf, hcg] at hmul
    apply mul_left_cancel₀ h2pi
    calc
      _ = a * (2 * Real.pi * I * residue f p) := hmul
      _ = _ := by ring
  obtain ⟨ e, he⟩ := hE.exists
  exact he

end ComplexToolkit.InfinityProofSupport


namespace ComplexToolkit.InfinityProofSupport
open Complex ComplexToolkit ComplexToolkit.GlobalProofSupport Filter Set
open scoped Topology

/-- Finite sums preserve the punctured holomorphic germ. -/
theorem residue_sum {J : Type*} (S : Finset J) (F : J → Complex → Complex) (p : Complex)
    (hf : ∀ j ∈ S, ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex (F j) z) :
    residue (fun z => ∑ j ∈ S, F j z) p = ∑ j ∈ S, residue (F j) p := by
  classical
  induction S using Finset.induction_on with
  | empty =>
    simp only [Finset.sum_empty]
    apply residue_simplePole
    filter_upwards [] with z
    simp
  | @insert a S ha ih =>
    have hfa := hf a (Finset.mem_insert_self a S)
    have hfs : ∀ j ∈ S, ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex (F j) z :=
      fun j hj => hf j (Finset.mem_insert_of_mem hj)
    have hsum : ∀ᶠ z in 𝓝[≠] p, DifferentiableAt Complex (fun z => ∑ j ∈ S, F j z) z := by
      have he := (eventually_all_finset S).mpr hfs
      filter_upwards [he] with z hz
      exact DifferentiableAt.fun_sum hz
    have heq : (fun z => ∑ j ∈ insert a S, F j z) =
        (fun z => F a z + ∑ j ∈ S, F j z) := by
      funext z
      rw [Finset.sum_insert ha]
    rw [heq, residue_add _ _ p hfa hsum, ih hfs, Finset.sum_insert ha]

end ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
open Complex ComplexToolkit ComplexToolkit.GlobalProofSupport Metric Set Filter
open scoped Topology

/-- Residues depend only on the punctured holomorphic germ. -/
theorem residue_congr_punctured (f g : Complex → Complex) (c : Complex)
    (hf : ∀ᶠ z in 𝓝[≠] c, DifferentiableAt Complex f z)
    (hg : ∀ᶠ z in 𝓝[≠] c, DifferentiableAt Complex g z)
    (heq : f =ᶠ[𝓝[≠] c] g) : residue f c = residue g c := by
  change ∀ᶠ z in 𝓝[≠] c, f z = g z at heq
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at heq
  obtain ⟨ d, hd, heq⟩ := heq
  have hcirceq : ∀ᶠ e in 𝓝[>] (0 : Real), circleIntegral f c e = circleIntegral g c e := by
    rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
    refine ⟨ d, hd, fun e hed hep => ?_⟩
    have he : 0 < e := hep
    have helt : e < d := by
      simpa only [Real.dist_eq, sub_zero, abs_of_pos he] using hed
    apply circleIntegral.integral_congr he.le
    intro z hz
    have hzne : z ≠ c := by
      intro heq
      subst z
      have hh := Metric.mem_sphere.mp hz
      simp at hh
      linarith
    exact heq (by rw [Metric.mem_sphere.mp hz]; exact helt) hzne
  have h2pi : (2 * Real.pi * I : Complex) ≠ 0 := by simp [Real.pi_ne_zero, I_ne_zero]
  have he : ∀ᶠ e in 𝓝[>] (0 : Real), residue f c = residue g c := by
    filter_upwards [hcirceq, circleIntegral_eventually_eq_residue f c hf,
      circleIntegral_eventually_eq_residue g c hg] with e heq hcf hcg
    apply mul_left_cancel₀ h2pi
    rw [← hcf, ← hcg]
    exact heq
  obtain ⟨ e, he⟩ := he.exists
  exact he

end ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
open Filter Set Metric Bornology
open scoped Topology

/-- Near the inverse-coordinate origin, a finite exceptional set is avoided. -/
theorem inverse_eventually_avoids_finset (S : Finset Complex) :
    ∀ᶠ z in 𝓝[≠] (0 : Complex), z⁻¹ ∉ S := by
  have hbounded : Bornology.IsBounded (S : Set Complex) := S.finite_toSet.isCompact.isBounded
  have hev : ∀ᶠ z in cobounded Complex, z ∉ S := Bornology.isBounded_def.mp hbounded
  exact (tendsto_inv₀_nhdsNE_zero (α := Complex)).eventually hev

end ComplexToolkit.InfinityProofSupport


namespace ComplexToolkit.InfinityProofSupport
open Complex Filter Set
open scoped Topology

/-- A function holomorphic away from a finite set has a holomorphic infinity-coordinate germ. -/
theorem infinity_pullback_punctured_differentiable
    (f : Complex → Complex) (S : Finset Complex)
    (hf : ∀ p : Complex, p ∉ S → DifferentiableAt Complex f p) :
    ∀ᶠ z in 𝓝[≠] (0 : Complex),
      DifferentiableAt Complex (fun z => z⁻¹ ^ 2 * f z⁻¹) z := by
  filter_upwards [inverse_eventually_avoids_finset S, self_mem_nhdsWithin] with z hz hz0
  have hzne : z ≠ 0 := hz0
  have hdInv : DifferentiableAt Complex (fun z : Complex => z⁻¹) z :=
    differentiableAt_inv hzne
  exact (hdInv.pow 2).mul ((hf z⁻¹ hz).comp z hdInv)

end ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex Metric Filter Set
open scoped Topology

/-- Entire functions have zero residue at infinity, including essential infinity singularities. -/
theorem residueAtInfinity_entire_formula (f : Complex → Complex)
    (hf : Differentiable Complex f) :
    -ComplexToolkit.residue (fun z : Complex => z⁻¹ ^ 2 * f z⁻¹) 0 = 0 := by
  obtain ⟨ P, hP⟩ := hf.isExactOn_univ
  have hderiv : ∀ z : Complex, z ≠ 0 →
      HasDerivAt (fun z : Complex => -P z⁻¹) (z⁻¹ ^ 2 * f z⁻¹) z := by
    intro z hz
    have hc := ((hP z⁻¹ (mem_univ _)).comp z (hasDerivAt_inv hz)).neg
    convert hc using 1
    · rfl
    · simp only [neg_mul_neg, inv_pow]
      ring
  have hres : ComplexToolkit.residue (fun z : Complex => z⁻¹ ^ 2 * f z⁻¹) 0 = 0 := by
    rw [ComplexToolkit.residue]
    apply Tendsto.limUnder_eq
    refine Filter.Tendsto.congr' ?_ tendsto_const_nhds
    change ∀ᶠ e in 𝓝[>] (0 : Real), (0 : Complex) =
      (2 * Real.pi * I)⁻¹ * circleIntegral (fun z : Complex => z⁻¹ ^ 2 * f z⁻¹) 0 e
    filter_upwards [self_mem_nhdsWithin] with e he
    have hep : 0 < e := he
    have hc : circleIntegral (fun z : Complex => z⁻¹ ^ 2 * f z⁻¹) 0 e = 0 := by
      apply circleIntegral.integral_eq_zero_of_hasDerivWithinAt hep.le
      intro z hz
      have hzne : z ≠ 0 := by
        intro heq
        subst z
        have h := Metric.mem_sphere.mp hz
        simp at h
        linarith
      exact (hderiv z hzne).hasDerivWithinAt
    rw [hc, mul_zero]
  rw [hres, neg_zero]

end ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex Filter
open scoped Topology

/-- A global inverse-coordinate Laurent tail contributes the negative residue coefficient
at infinity; its finite singularity may be essential. -/
theorem residueAtInfinity_inverseTail_formula (H : Complex → Complex) (c : Complex)
    (hH : AnalyticAt Complex H 0) :
    -ComplexToolkit.residue
      (fun z : Complex => z⁻¹ ^ 2 *
        ((z⁻¹ - c)⁻¹ * H ((z⁻¹ - c)⁻¹))) 0 = -H 0 := by
  let G : Complex → Complex := fun z => (1 - c * z)⁻¹ * H (z / (1 - c * z))
  have hden : AnalyticAt Complex (fun z : Complex => 1 - c * z) 0 := by fun_prop
  have hn0 : (1 - c * (0 : Complex)) ≠ 0 := by simp
  have harg : AnalyticAt Complex (fun z : Complex => z / (1 - c * z)) 0 :=
    analyticAt_id.div hden hn0
  have hg : AnalyticAt Complex G 0 := by
    exact (hden.inv hn0).mul (hH.comp_of_eq harg (by simp))
  have hde : ∀ᶠ z in 𝓝 (0 : Complex), 1 - c * z ≠ 0 :=
    hden.continuousAt.eventually_ne hn0
  have heq : ∀ᶠ z in 𝓝[≠] (0 : Complex),
      z⁻¹ ^ 2 * ((z⁻¹ - c)⁻¹ * H ((z⁻¹ - c)⁻¹)) = G z / (z - 0) ^ (1 : Nat) := by
    filter_upwards [eventually_nhdsWithin_of_eventually_nhds hde,
      self_mem_nhdsWithin] with z hd hz
    have hz0 : z ≠ 0 := hz
    have hm : z * (z⁻¹ - c) = 1 - c * z := by
      field_simp
      <;> ring
    have hmc : z⁻¹ - c ≠ 0 := by
      intro hc
      rw [hc, mul_zero] at hm
      exact hd hm.symm
    have hinv : (z⁻¹ - c)⁻¹ = z / (1 - c * z) := by
      field_simp [hz0, hd, hmc]
      <;> ring
    rw [hinv]
    dsimp only [G]
    simp only [sub_zero, pow_one]
    field_simp [hz0, hd]
    <;> ring
  have hres := ComplexToolkit.residue_pole_order
    (fun z : Complex => z⁻¹ ^ 2 * ((z⁻¹ - c)⁻¹ * H ((z⁻¹ - c)⁻¹)))
    G 0 1 (by norm_num) hg heq
  have hvalue : ComplexToolkit.residue
      (fun z : Complex => z⁻¹ ^ 2 * ((z⁻¹ - c)⁻¹ * H ((z⁻¹ - c)⁻¹))) 0 = H 0 := by
    simpa [G] using hres
  rw [hvalue]

end ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
open Complex ComplexToolkit ComplexToolkit.GlobalProofSupport Set Filter
open scoped Topology

/-- A global entire remainder plus arbitrary entire inverse tails gives the infinity sum.
This is the exact structural consequence used after Laurent construction and finite gluing. -/
theorem infinity_sum_from_global_tails
    (f F : Complex → Complex) (S : Finset Complex) (H : Complex → Complex → Complex)
    (hF : Differentiable Complex F) (hH : ∀ c ∈ S, Differentiable Complex (H c))
    (hf : ∀ p : Complex, p ∉ S → DifferentiableAt Complex f p)
    (heq : ∀ p : Complex, p ∉ S →
      f p = F p + ∑ c ∈ S, (p - c)⁻¹ * H c ((p - c)⁻¹))
    (hcoeff : ∀ c ∈ S, H c 0 = residue f c) :
    (∑ c ∈ S, residue f c) - residue (fun z : Complex => z⁻¹ ^ 2 * f z⁻¹) 0 = 0 := by
  classical
  let TF : Complex → Complex := fun z => z⁻¹ ^ 2 * F z⁻¹
  let TC : Complex → Complex → Complex := fun c z =>
    z⁻¹ ^ 2 * ((z⁻¹ - c)⁻¹ * H c ((z⁻¹ - c)⁻¹))
  have hdF : ∀ᶠ z in 𝓝[≠] (0 : Complex), DifferentiableAt Complex TF z := by
    apply infinity_pullback_punctured_differentiable F (∅ : Finset Complex)
    intro p hp
    exact hF p
  have hdC : ∀ c ∈ S, ∀ᶠ z in 𝓝[≠] (0 : Complex), DifferentiableAt Complex (TC c) z := by
    intro c hc
    apply infinity_pullback_punctured_differentiable
      (fun p : Complex => (p - c)⁻¹ * H c ((p - c)⁻¹)) ({c} : Finset Complex)
    intro p hp
    have hn : p - c ≠ 0 := sub_ne_zero.mpr (by simpa using hp)
    have hi : DifferentiableAt Complex (fun p : Complex => (p - c)⁻¹) p :=
      (differentiableAt_id.sub_const c).inv hn
    exact hi.mul ((hH c hc ((p - c)⁻¹)).comp p hi)
  have hdsum : ∀ᶠ z in 𝓝[≠] (0 : Complex),
      DifferentiableAt Complex (fun z => TF z + ∑ c ∈ S, TC c z) z := by
    filter_upwards [hdF, (eventually_all_finset S).mpr hdC] with z hzF hzC
    exact hzF.add (DifferentiableAt.fun_sum hzC)
  have hdactual := infinity_pullback_punctured_differentiable f S hf
  have hgeq : (fun z : Complex => z⁻¹ ^ 2 * f z⁻¹) =ᶠ[𝓝[≠] (0 : Complex)]
      (fun z => TF z + ∑ c ∈ S, TC c z) := by
    filter_upwards [inverse_eventually_avoids_finset S] with z hz
    rw [heq z⁻¹ hz]
    dsimp only [TF, TC]
    rw [mul_add, Finset.mul_sum]
  have hres := residue_congr_punctured _ _ 0 hdactual hdsum hgeq
  rw [residue_add _ _ 0 hdF (by
    filter_upwards [(eventually_all_finset S).mpr hdC] with z hz
    exact DifferentiableAt.fun_sum hz), residue_sum S TC 0 hdC] at hres
  have hFr : residue TF 0 = 0 := by
    have hh := residueAtInfinity_entire_formula F hF
    simpa only [neg_eq_zero] using hh
  have hCr : ∀ c ∈ S, residue (TC c) 0 = H c 0 := by
    intro c hc
    have hh := residueAtInfinity_inverseTail_formula (H c) c
      ((Complex.analyticOnNhd_univ_iff_differentiable.mpr (hH c hc)) 0 (mem_univ _))
    exact neg_injective hh
  rw [hFr, zero_add] at hres
  calc
    _ = (∑ c ∈ S, H c 0) - (∑ c ∈ S, residue (TC c) 0) := by
      rw [hres]
      congr 1
      exact Finset.sum_congr rfl (fun c hc => (hcoeff c hc).symm)
    _ = 0 := by
      have hh : (∑ c ∈ S, residue (TC c) 0) = ∑ c ∈ S, H c 0 := Finset.sum_congr rfl hCr
      rw [hh, sub_self]

end ComplexToolkit.InfinityProofSupport

set_option backward.isDefEq.respectTransparency true
set_option maxRecDepth 10000
set_option maxHeartbeats 200000


namespace ComplexToolkit.InfinityProofSupport
set_option backward.isDefEq.respectTransparency false
open Complex ComplexToolkit ComplexToolkit.GlobalProofSupport Filter Metric Set
open scoped Topology

/-- Genuine punctured holomorphy produces the entire singular tail and actual residue coefficient. -/
theorem isolated_germ_entire_tail_split (f : Complex → Complex) (c : Complex)
    (hpunct : ∀ᶠ p in 𝓝[≠] c, DifferentiableAt Complex f p) :
    ∃ A H : Complex → Complex, AnalyticAt Complex A c ∧ Differentiable Complex H ∧
      (f =ᶠ[𝓝[≠] c] fun p => A p + (p - c)⁻¹ * H ((p - c)⁻¹)) ∧
      H 0 = residue f c := by
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at hpunct
  obtain ⟨ R, hR, hpunct⟩ := hpunct
  let V : Set Complex := {p | 0 < dist p c ∧ dist p c < R}
  have hV : IsOpen V :=
    (isOpen_lt continuous_const (continuous_id.dist continuous_const)).inter
      (isOpen_lt (continuous_id.dist continuous_const) continuous_const)
  have hdiff : DifferentiableOn Complex f V := by
    intro p hp
    exact (hpunct hp.2 (dist_pos.mp hp.1)).differentiableWithinAt
  have han : AnalyticOn Complex f V := (Complex.analyticOn_iff_differentiableOn hV).mpr hdiff
  obtain ⟨ A, H, hA, hH, heq, hcoeff⟩ := ComplexToolkit.GlobalSeriesSupport.punctured_disk_entire_tail_split hR han
  have hAgerm : AnalyticAt Complex A c := hA c (mem_ball_self hR)
  have heqgerm : f =ᶠ[𝓝[≠] c] fun p => A p + (p - c)⁻¹ * H ((p - c)⁻¹) := by
    change ∀ᶠ p in 𝓝[≠] c, f p = A p + (p - c)⁻¹ * H ((p - c)⁻¹)
    rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
    refine ⟨ R, hR, fun p hp hpc => ?_⟩
    exact heq p ⟨ dist_pos.mpr hpc, hp⟩
  have hres : residue f c = H 0 := residue_eq_of_small_circle_coefficient f c (H 0) R hR hcoeff
  exact ⟨ A, H, hAgerm, hH, heqgerm, hres.symm⟩

/-- The actual sum including infinity, preserving the original finite exceptional-set hypothesis.
No meromorphic or rational growth assumption is added at infinity. -/
theorem sum_residues_add_infinity (f : Complex → Complex) (S : Finset Complex)
    (hf : MeromorphicOn f Set.univ)
    (hS : ∀ p : Complex, ¬ DifferentiableAt Complex f p → p ∈ S) :
    (∑ c ∈ S, residue f c) + ComplexToolkit.residueAtInfinity f = 0 := by
  classical
  have hfdiff : ∀ p : Complex, p ∉ S → DifferentiableAt Complex f p := by
    intro p hp
    by_contra hn
    exact hp (hS p hn)
  have hlocal : ∀ c ∈ S, ∃ A H : Complex → Complex,
      AnalyticAt Complex A c ∧ Differentiable Complex H ∧
      (f =ᶠ[𝓝[≠] c] fun p => A p + (p - c)⁻¹ * H ((p - c)⁻¹)) ∧ H 0 = residue f c := by
    intro c hc
    apply isolated_germ_entire_tail_split
    filter_upwards [(hf c (mem_univ _)).eventually_analyticAt] with p hp
    exact hp.differentiableAt
  choose! A H hA hH heq hcoeff using hlocal
  let T : Complex → Complex → Complex := fun c p => (p - c)⁻¹ * H c ((p - c)⁻¹)
  have hT : ∀ c ∈ S, AnalyticOnNhd Complex (T c) {c}ᶜ := by
    intro c hc p hp
    have hn : p - c ≠ 0 := sub_ne_zero.mpr (by simpa using hp)
    have hInv : AnalyticAt Complex (fun p : Complex => (p - c)⁻¹) p :=
      (analyticAt_id.sub analyticAt_const).inv hn
    have hHn : AnalyticAt Complex (H c) ((p - c)⁻¹) :=
      (Complex.analyticOnNhd_univ_iff_differentiable.mpr (hH c hc)) _ (mem_univ _)
    exact hInv.mul (hHn.comp (f := fun p : Complex => (p - c)⁻¹) hInv)
  have hfOn : DifferentiableOn Complex f (Set.univ \ (S : Set Complex)) := by
    intro p hp
    exact (hfdiff p hp.2).differentiableWithinAt
  obtain ⟨ F, hF, hFeq⟩ := finite_tail_subtraction_extension f Set.univ S T A hfOn hT hA heq
  have hFentire : Differentiable Complex F := differentiableOn_univ.mp hF
  have hrepr : ∀ p : Complex, p ∉ S →
      f p = F p + ∑ c ∈ S, (p - c)⁻¹ * H c ((p - c)⁻¹) := by
    intro p hp
    rw [hFeq p ⟨ mem_univ _, hp⟩]
    dsimp only [T]
    ring
  have hsum := infinity_sum_from_global_tails f F S H hFentire hH hfdiff hrepr hcoeff
  simpa only [ComplexToolkit.residueAtInfinity, sub_eq_add_neg] using hsum

end ComplexToolkit.InfinityProofSupport


namespace ComplexToolkit
open Complex Set
theorem sum_residues_add_infinity (f : Complex → Complex) (S : Finset Complex)
    (hf : MeromorphicOn f Set.univ)
    (hS : ∀ p : Complex, ¬ DifferentiableAt Complex f p → p ∈ S) :
    (∑ c ∈ S, residue f c) + ComplexToolkit.residueAtInfinity f = 0 := by
  -- @step:ch06-infinity-01
  exact ComplexToolkit.InfinityProofSupport.sum_residues_add_infinity f S hf hS
end ComplexToolkit
