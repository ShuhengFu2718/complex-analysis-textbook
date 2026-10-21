import Mathlib
import ComplexToolkit.PoleOrder
set_option maxHeartbeats 200000


open Complex Metric Set Filter Function
open scoped Topology

namespace ComplexToolkit

/-- Omitting a complex value's whole neighborhood makes a punctured analytic germ
meromorphic: the bounded reciprocal extends analytically. -/
theorem meromorphicAt_of_omits_value_ball
    {f : ℂ → ℂ} {c w : ℂ} {R ε : ℝ} (hR : 0 < R) (hε : 0 < ε)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (homit : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R}, ε ≤ dist (f z) w) :
    MeromorphicAt f c := by
  classical
  let V : Set ℂ := {z | 0 < dist z c ∧ dist z c < R}
  have hV : IsOpen V :=
    (isOpen_lt continuous_const (continuous_id.dist continuous_const)).inter
      (isOpen_lt (continuous_id.dist continuous_const) continuous_const)
  let g : ℂ → ℂ := fun z => (f z - w)⁻¹
  have hne : ∀ z ∈ V, f z - w ≠ 0 := by
    intro z hz
    exact norm_pos_iff.mp (hε.trans_le (by simpa only [dist_eq_norm] using homit z hz))
  have hd : DifferentiableOn ℂ g (ball c R \ {c}) := by
    intro z hz
    have hzV : z ∈ V := ⟨dist_pos.mpr hz.2, mem_ball.mp hz.1⟩
    exact (((hf.differentiableOn.differentiableAt (hV.mem_nhds hzV)).sub_const w).inv
      (hne z hzV)).differentiableWithinAt
  have hb : BddAbove ((norm ∘ g) '' (ball c R \ {c})) := by
    refine ⟨ε⁻¹, ?_⟩
    rintro _ ⟨z, hz, rfl⟩
    have hzV : z ∈ V := ⟨dist_pos.mpr hz.2, mem_ball.mp hz.1⟩
    have hnorm : ε ≤ ‖f z - w‖ := by simpa only [dist_eq_norm] using homit z hzV
    dsimp [g, Function.comp_def]
    rw [norm_inv]
    exact (inv_le_inv₀ (hε.trans_le hnorm) hε).mpr hnorm
  let G : ℂ → ℂ := Function.update g c (limUnder (𝓝[≠] c) g)
  have hG : AnalyticOnNhd ℂ G (ball c R) :=
    (Complex.differentiableOn_update_limUnder_of_bddAbove (ball_mem_nhds c hR) hd hb).analyticOnNhd isOpen_ball
  have hm : MeromorphicAt (fun z => (G z)⁻¹ + w) c :=
    (hG c (mem_ball_self hR)).meromorphicAt.inv.add analyticAt_const.meromorphicAt
  apply hm.congr
  filter_upwards [nhdsWithin_le_nhds (ball_mem_nhds c hR), self_mem_nhdsWithin]
    with z hz hzc
  change (Function.update g c (limUnder (𝓝[≠] c) g) z)⁻¹ + w = f z
  rw [Function.update_of_ne hzc]
  dsimp [g]
  rw [inv_inv, sub_add_cancel]

/-- Casorati-Weierstrass approximation for an actual nonmeromorphic isolated germ.
Connecting the textbook's infinite Laurent-support definition remains a separate obligation. -/
theorem nonmeromorphic_value_approximation
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (hessential : ¬ MeromorphicAt f c) :
    ∀ w : ℂ, ∀ ε δ : ℝ, 0 < ε → 0 < δ →
      ∃ z : ℂ, 0 < dist z c ∧ dist z c < min δ R ∧ dist (f z) w < ε := by
  intro w ε δ hε hδ
  by_contra hnone
  apply hessential
  have hsmall : 0 < min δ R := lt_min hδ hR
  apply meromorphicAt_of_omits_value_ball hsmall hε
  · apply hf.mono
    intro z hz
    exact ⟨hz.1, hz.2.trans_le (min_le_right _ _)⟩
  · intro z hz
    apply le_of_not_gt
    intro hdist
    exact hnone ⟨z, hz.1, hz.2, hdist⟩

end ComplexToolkit






open Complex Metric Set Filter Function
open scoped Topology

namespace ComplexToolkit

/-- A meromorphic germ has a local polynomial upper growth bound with a real exponent. -/
theorem meromorphicAt_local_polynomial_growth
    {f : ℂ → ℂ} {c : ℂ} (hm : MeromorphicAt f c) :
    ∃ S M : ℝ, 0 < S ∧ 0 < M ∧ ∀ z : ℂ,
      0 < dist z c → dist z c < S → ‖f z‖ ≤ M / ‖z - c‖ ^ M := by
  obtain ⟨n, han⟩ := hm
  let g : ℂ → ℂ := fun z => (z - c) ^ n • f z
  let C : ℝ := ‖g c‖ + 1
  have hC : 0 < C := by dsimp [C]; positivity
  have hc : ContinuousAt g c := han.continuousAt
  have hCg : ‖g c‖ < C := by dsimp [C]; linarith
  have hevent : ∀ᶠ z in 𝓝 c, ‖g z‖ < C :=
    hc.norm (gt_mem_nhds hCg)
  obtain ⟨S, hS, hSb⟩ := Metric.eventually_nhds_iff.mp hevent
  let M : ℝ := max C (n : ℝ) + 1
  have hM : 0 < M := by dsimp [M]; linarith [le_max_left C (n : ℝ)]
  have hCM : C ≤ M := by dsimp [M]; linarith [le_max_left C (n : ℝ)]
  have hnM : (n : ℝ) ≤ M := by dsimp [M]; linarith [le_max_right C (n : ℝ)]
  refine ⟨min S 1, M, lt_min hS zero_lt_one, hM, ?_⟩
  intro z hz0 hzS
  have hx : 0 < ‖z - c‖ := by simpa only [dist_eq_norm] using hz0
  have hx1 : ‖z - c‖ ≤ 1 := by
    have hxlt : ‖z - c‖ < 1 := by
      simpa only [dist_eq_norm] using hzS.trans_le (min_le_right S 1)
    exact hxlt.le
  have hg : ‖z - c‖ ^ n * ‖f z‖ ≤ C := by
    have hb := (hSb (hzS.trans_le (min_le_left S 1))).le
    simpa only [g, norm_smul, norm_pow] using hb
  have hpow : ‖z - c‖ ^ M ≤ ‖z - c‖ ^ n := by
    simpa only [Real.rpow_natCast] using Real.rpow_le_rpow_of_exponent_ge hx hx1 hnM
  apply (le_div_iff₀ (Real.rpow_pos_of_pos hx M)).mpr
  calc
    ‖f z‖ * ‖z - c‖ ^ M ≤ ‖f z‖ * ‖z - c‖ ^ n :=
      mul_le_mul_of_nonneg_left hpow (norm_nonneg _)
    _ ≤ C := by simpa only [mul_comm] using hg
    _ ≤ M := hCM

/-- Infinite actual Laurent negative support is incompatible with meromorphicity. -/
theorem nonmeromorphicAt_of_infinite_laurent_support
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun n : ℕ => a n * (z-c)^n +
        a (-(n+1)) * (z-c)^(-(n+1) : ℤ)) (f z))
    (hessential : Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0}) :
    ¬ MeromorphicAt f c := by
  intro hm
  obtain ⟨S, M, hS, hM, hbound⟩ := meromorphicAt_local_polynomial_growth hm
  have hsmall : 0 < min S R := lt_min hS hR
  have hsub : {z : ℂ | 0 < dist z c ∧ dist z c < min S R} ⊆
      {z : ℂ | 0 < dist z c ∧ dist z c < R} :=
    fun z hz => ⟨hz.1, hz.2.trans_le (min_le_right _ _)⟩
  obtain ⟨N, hN⟩ := ComplexToolkit.finite_principal_part_of_growth hsmall hM
    (hf.mono hsub) (fun z hz => hbound z hz.1 (hz.2.trans_le (min_le_left _ _)))
    a (fun z hz => ha z (hsub hz))
  apply hessential
  apply (Set.finite_Icc (-(N : ℤ)) (-1)).subset
  intro n hn
  refine ⟨?_, ?_⟩
  · by_contra hlow
    exact hn.2 (hN n (lt_of_not_ge hlow))
  · have hnneg : n < 0 := hn.1
    omega

/-- The textbook's infinite negative Laurent support implies Casorati-Weierstrass approximation. -/
theorem essential_singularity_value_approximation
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun n : ℕ => a n * (z-c)^n +
        a (-(n+1)) * (z-c)^(-(n+1) : ℤ)) (f z))
    (hessential : Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0}) :
    ∀ w : ℂ, ∀ ε δ : ℝ, 0 < ε → 0 < δ →
      ∃ z : ℂ, 0 < dist z c ∧ dist z c < min δ R ∧ dist (f z) w < ε :=
  nonmeromorphic_value_approximation hR hf
    (nonmeromorphicAt_of_infinite_laurent_support hR hf a ha hessential)

end ComplexToolkit



namespace ComplexToolkit

/-- The optional textbook sequence formulation of essential-singularity density,
derived from the arbitrary epsilon/delta approximation theorem. -/
theorem essential_singularity_value_sequence
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun n : ℕ => a n * (z-c)^n +
        a (-(n+1)) * (z-c)^(-(n+1) : ℤ)) (f z))
    (hessential : Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0}) (w : ℂ) :
    ∃ z : ℕ → ℂ,
      (∀ k, 0 < dist (z k) c ∧ dist (z k) c < R) ∧
      Tendsto z atTop (𝓝 c) ∧ Tendsto (fun k => f (z k)) atTop (𝓝 w) := by
  classical
  have hchoice : ∀ k : ℕ, ∃ z : ℂ,
      0 < dist z c ∧ dist z c < min (1 / ((k : ℝ) + 1)) R ∧
        dist (f z) w < 1 / ((k : ℝ) + 1) := by
    intro k
    have hk : 0 < 1 / ((k : ℝ) + 1) := by positivity
    exact essential_singularity_value_approximation hR hf a ha hessential w _ _ hk hk
  choose z hz0 hzr hzw using hchoice
  have hsmall : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 1)) atTop (𝓝 0) :=
    tendsto_one_div_add_atTop_nhds_zero_nat
  refine ⟨z, fun k => ⟨hz0 k, (hzr k).trans_le (min_le_right _ _)⟩, ?_, ?_⟩
  · apply tendsto_iff_dist_tendsto_zero.mpr
    exact squeeze_zero (fun k => dist_nonneg)
      (fun k => ((hzr k).trans_le (min_le_left _ _)).le) hsmall
  · apply tendsto_iff_dist_tendsto_zero.mpr
    exact squeeze_zero (fun k => dist_nonneg) (fun k => (hzw k).le) hsmall

end ComplexToolkit



namespace ComplexToolkit

/-- An essential Laurent germ cannot have a finite punctured limit. -/
theorem essential_singularity_no_finite_limit
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun n : ℕ => a n * (z-c)^n +
        a (-(n+1)) * (z-c)^(-(n+1) : ℤ)) (f z))
    (hessential : Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0}) :
    ∀ L : ℂ, ¬ Tendsto f (𝓝[≠] c) (𝓝 L) := by
  intro L hL
  obtain ⟨z, hz, hzc, hfw⟩ := essential_singularity_value_sequence hR hf a ha
    hessential (L + 1)
  have hzne : ∀ k : ℕ, z k ≠ c := fun k => dist_pos.mp (hz k).1
  have hpunct : Tendsto z atTop (𝓝[≠] c) :=
    tendsto_nhdsWithin_iff.mpr ⟨hzc, Eventually.of_forall hzne⟩
  have he : L = L + 1 := tendsto_nhds_unique (hL.comp hpunct) hfw
  have hzero : (0 : ℂ) = 1 := by
    have h := congrArg (fun q : ℂ => q - L) he
    simpa only [sub_self, add_sub_cancel_left] using h
  exact zero_ne_one hzero

end ComplexToolkit



namespace ComplexToolkit

/-- Every punctured neighborhood of an essential Laurent singularity has dense image. -/
theorem essential_singularity_dense_image
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun n : ℕ => a n * (z-c)^n +
        a (-(n+1)) * (z-c)^(-(n+1) : ℤ)) (f z))
    (hessential : Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0})
    {δ : ℝ} (hδ : 0 < δ) :
    Dense (f '' {z : ℂ | 0 < dist z c ∧ dist z c < min δ R}) := by
  intro w
  apply Metric.mem_closure_iff.mpr
  intro ε hε
  obtain ⟨z, hz0, hzr, hfw⟩ := essential_singularity_value_approximation hR hf a ha
    hessential w ε δ hε hδ
  exact ⟨f z, ⟨z, ⟨hz0, hzr⟩, rfl⟩, by simpa only [dist_comm] using hfw⟩

end ComplexToolkit

