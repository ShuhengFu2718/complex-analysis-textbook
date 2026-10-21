import Mathlib
import ComplexToolkit.Laurent
import ComplexToolkit.LaurentCoefficients
import ComplexToolkit.PowerSeries



open Filter Set
open scoped Topology

namespace ComplexToolkit

/-- The coefficient ML estimate on arbitrarily small circles forces a coefficient to vanish. -/
theorem eq_zero_of_norm_le_positive_rpow
    {d : ℂ} {M R p : ℝ} (hR : 0 < R) (hp : 0 < p)
    (hbound : ∀ ρ : ℝ, 0 < ρ → ρ < R → ‖d‖ ≤ M * ρ ^ p) : d = 0 := by
  have hc : ContinuousAt (fun ρ : ℝ => M * ρ ^ p) 0 :=
    continuousAt_const.mul (continuousAt_id.rpow_const (Or.inr hp.le))
  have ht : Tendsto (fun ρ : ℝ => M * ρ ^ p) (𝓝[>] 0) (𝓝 0) := by
    simpa only [Real.zero_rpow hp.ne', mul_zero] using hc.tendsto.mono_left nhdsWithin_le_nhds
  have hb : ∀ᶠ ρ : ℝ in 𝓝[>] 0, ‖d‖ ≤ M * ρ ^ p := by
    filter_upwards [self_mem_nhdsWithin,
      mem_nhdsWithin_of_mem_nhds (gt_mem_nhds hR)] with ρ hρ hρR
    exact hbound ρ hρ hρR
  exact norm_eq_zero.mp (le_antisymm (ge_of_tendsto ht hb) (norm_nonneg _))

end ComplexToolkit



open Complex Metric Set
open scoped Topology

namespace ComplexToolkit

theorem norm_circle_laurent_coefficient_le
    {f : ℂ → ℂ} {c : ℂ} {ρ M : ℝ} (hρ : 0 < ρ)
    (hf : ∀ w ∈ sphere c ρ, ‖f w‖ ≤ M) (n : ℤ) :
    ‖(2 * Real.pi * I)⁻¹ *
      circleIntegral (fun w => f w / (w - c) ^ (n + 1)) c ρ‖ ≤
      ρ * (M / ρ ^ (n + 1)) := by
  apply circleIntegral.norm_two_pi_i_inv_smul_integral_le_of_norm_le_const hρ.le
  intro w hw
  have he : ‖w - c‖ = ρ := mem_sphere_iff_norm.mp hw
  simp only [norm_div, norm_zpow, he]
  exact div_le_div_of_nonneg_right (hf w hw) (zpow_nonneg hρ.le _)

theorem polynomial_growth_coefficient_bound
    {f : ℂ → ℂ} {c : ℂ} {ρ M : ℝ} (hρ : 0 < ρ)
    (hf : ∀ w ∈ sphere c ρ, ‖f w‖ ≤ M / ‖w - c‖ ^ M) (k : ℕ) :
    ‖(2 * Real.pi * I)⁻¹ *
      circleIntegral (fun w => f w / (w - c) ^ (-(k : ℤ) + 1)) c ρ‖ ≤
        M * ρ ^ ((k : ℝ) - M) := by
  have hbound : ∀ w ∈ sphere c ρ, ‖f w‖ ≤ M / ρ ^ M := by
    intro w hw
    simpa only [mem_sphere_iff_norm.mp hw] using hf w hw
  have h := norm_circle_laurent_coefficient_le hρ hbound (-(k : ℤ))
  have he : ρ * ((M / ρ ^ M) / ρ ^ (-(k : ℤ) + 1)) =
      M * ρ ^ ((k : ℝ) - M) := by
    rw [← Real.rpow_intCast]
    have hcast : ((-(k : ℤ) + 1 : ℤ) : ℝ) = -(k : ℝ) + 1 := by norm_num
    rw [hcast, div_div, ← Real.rpow_add hρ, div_eq_mul_inv,
      ← Real.rpow_neg hρ.le]
    calc
      _ = M * (ρ ^ (1 : ℝ) * ρ ^ (-(M + (-(k : ℝ) + 1)))) := by
        rw [Real.rpow_one]
        ring
      _ = _ := by
        rw [← Real.rpow_add hρ]
        congr 2
        ring
  rwa [he] at h

end ComplexToolkit


namespace ComplexToolkit

theorem principal_coeff_zero_of_growth
    {f : ℂ → ℂ} {c : ℂ} {R M : ℝ} (hR : 0 < R) (hM : 0 < M)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (hbound : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      ‖f z‖ ≤ M / ‖z - c‖ ^ M)
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun m : ℕ => a m * (z - c) ^ m +
        a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z))
    {k : ℕ} (hMk : M < (k : ℝ)) : a (-(k : ℤ)) = 0 := by
  apply eq_zero_of_norm_le_positive_rpow hR (sub_pos.mpr hMk)
  intro ρ hρ hρR
  rw [laurent_coeff_formula (r := 0) le_rfl hR hf a ha (-(k : ℤ)) hρ hρR]
  apply polynomial_growth_coefficient_bound hρ
  intro w hw
  have he := mem_sphere.mp hw
  exact hbound w ⟨by simpa only [he] using hρ, by simpa only [he] using hρR⟩

theorem finite_principal_part_of_growth
    {f : ℂ → ℂ} {c : ℂ} {R M : ℝ} (hR : 0 < R) (hM : 0 < M)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (hbound : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      ‖f z‖ ≤ M / ‖z - c‖ ^ M)
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      HasSum (fun m : ℕ => a m * (z - c) ^ m +
        a (-(m + 1)) * (z - c) ^ (-(m + 1) : ℤ)) (f z)) :
    ∃ N : ℕ, ∀ n : ℤ, n < -(N : ℤ) → a n = 0 := by
  obtain ⟨N, hMN⟩ := exists_nat_gt M
  refine ⟨N, ?_⟩
  intro n hn
  let k : ℕ := (-n).toNat
  have hnneg : n < 0 := hn.trans_le (neg_nonpos.mpr (Int.natCast_nonneg N))
  have hk : (k : ℤ) = -n := Int.toNat_of_nonneg (by omega)
  have hNk : N < k := by omega
  have hMk : M < (k : ℝ) := hMN.trans (by exact_mod_cast hNk)
  have hz := principal_coeff_zero_of_growth hR hM hf hbound a ha hMk
  have he : -(k : ℤ) = n := by omega
  rwa [he] at hz

end ComplexToolkit


namespace ComplexToolkit

/-- Polynomial upper growth plus an actual pole supplies a positive pole order.
The added infinity limit excludes removable singularities allowed by the original signature. -/
theorem order_of_pole_nonremovable
    {f : ℂ → ℂ} {c : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f {z | 0 < dist z c ∧ dist z c < R})
    (h_pole : ∃ M > 0, ∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
      ‖f z‖ ≤ M / ‖z - c‖ ^ M)
    (h_infty : Tendsto (fun z => ‖f z‖) (𝓝[≠] c) atTop) :
    ∃ (m : ℕ) (a : ℤ → ℂ), 0 < m ∧
      (∀ z ∈ {z | 0 < dist z c ∧ dist z c < R},
        HasSum (fun n : ℕ => a n * (z - c) ^ n +
          a (-(n + 1)) * (z - c) ^ (-(n + 1) : ℤ)) (f z)) ∧
      a (-(m : ℤ)) ≠ 0 ∧ ∀ n < -(m : ℤ), a n = 0 := by
  classical
  obtain ⟨a, ha⟩ := laurent_expansion_separate (r := 0) le_rfl hR hf
  have ha' := fun z hz => (ha z hz).2.2
  obtain ⟨M, hM, hbound⟩ := h_pole
  obtain ⟨N, hN⟩ := finite_principal_part_of_growth hR hM hf hbound a ha'
  have hnonzero : ¬ ∀ n < 0, a n = 0 := by
    intro hzero
    let A : ℂ → ℂ := fun z => ∑' n : ℕ, a n * (z - c) ^ n
    have hposball : ∀ z ∈ ball c R, Summable (fun n : ℕ => a n * (z - c) ^ n) := by
      intro z hz
      by_cases he : z = c
      · subst z
        simpa +contextual [zero_pow_eq] using
          (hasSum_ite_eq (0 : ℕ) (a 0)).summable
      · exact (ha z ⟨dist_pos.mpr he, mem_ball.mp hz⟩).1
    have hA : AnalyticOnNhd ℂ A (ball c R) :=
      ComplexToolkit.power_series_analyticOnNhd hposball
    have hfeq : ∀ z ∈ {w | 0 < dist w c ∧ dist w c < R}, f z = A z := by
      intro z hz
      have hzeros (n : ℕ) : a (-(n + 1)) = 0 := hzero _ (by omega)
      have hsum := (ha z hz).2.2.tsum_eq
      rw [Summable.tsum_add (ha z hz).1 (ha z hz).2.1] at hsum
      simp only [hzeros, zero_mul, tsum_zero, add_zero] at hsum
      exact hsum.symm
    have heq : f =ᶠ[𝓝[≠] c] A := by
      filter_upwards [nhdsWithin_le_nhds (ball_mem_nhds c hR),
        self_mem_nhdsWithin] with z hz hzc
      exact hfeq z ⟨dist_pos.mpr hzc, mem_ball.mp hz⟩
    have hnormeq : (fun z => ‖A z‖) =ᶠ[𝓝[≠] c] (fun z => ‖f z‖) :=
      heq.symm.mono (fun z hz => congrArg norm hz)
    have htA : Tendsto (fun z => ‖A z‖) (𝓝[≠] c) (𝓝 ‖A c‖) :=
      (hA c (mem_ball_self hR)).continuousAt.norm.tendsto.mono_left nhdsWithin_le_nhds
    have ht : Tendsto (fun z => ‖f z‖) (𝓝[≠] c) (𝓝 ‖A c‖) :=
      htA.congr' hnormeq
    exact not_tendsto_nhds_of_tendsto_atTop h_infty _ ht
  have hfinite : Set.Finite {n : ℤ | n < 0 ∧ a n ≠ 0} := by
    apply (Set.finite_Icc (-(N : ℤ)) (-1)).subset
    intro n hn
    constructor
    · by_contra hlow
      exact hn.2 (hN n (lt_of_not_ge hlow))
    · have hnneg : n < 0 := hn.1
      omega
  rcases ComplexToolkit.LaurentSupport.principal_part_trichotomy a with hzero | hpole | hinfinite
  · exact (hnonzero hzero).elim
  · obtain ⟨m, hm, hcoeff, htail⟩ := hpole
    exact ⟨m, a, hm, ha', hcoeff, htail⟩
  · exact (hinfinite hfinite).elim

end ComplexToolkit
