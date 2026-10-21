/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.PoleOrder
import ComplexToolkit.LaurentCoefficients
import ComplexToolkit.PowerSeriesIntegral
import ComplexToolkit.PowerSeries
import ComplexToolkit.Laurent
import ComplexToolkit.ZeroOrder
import ComplexToolkit
import Statements.Ch05

/-!
# Chapters/Ch05 —— 第 5 章　幂级数、Taylor 与 Laurent 展开（S2 · 规范证明）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch05Proof

open Complex Metric Set MeasureTheory Filter
open scoped BigOperators ENNReal NNReal Topology
-- （Topology scoped：2026-10-07 P2 修复所需——`𝓝[≠]` 为 scoped[Topology] 记号）

/-! ## 1. 收敛半径与 Cauchy–Hadamard 公式 -/

/-- Cauchy–Hadamard 公式：收敛半径 R = 1 / limsup |aₙ|^{1/n}。
    证明：根值判别法 + limsup 性质。
    Mathlib 桥接：`FormalMultilinearSeries.radius` 用 liminf 定义，
    此处用 limsup 等价形式。 -/
theorem cauchy_hadamard
    {a : ℕ → ℂ} {z₀ : ℂ} :
    let R : ENNReal := (⨆ n : ℕ, ENNReal.ofReal (norm (a n) ^ (1 / (n : ℝ))))⁻¹
    ∀ z : ℂ, ENNReal.ofReal (norm (z - z₀)) < R → Summable fun n => a n * (z - z₀) ^ n := by
  -- @step:ch05-cauchy-hadamard-01 用根值判别法证明收敛半径公式
  -- 桥接 FormalMultilinearSeries.ofScalars + radius_inv_eq_limsup + limsup≤iSup + p.summable
  intro R z hz
  set p : FormalMultilinearSeries ℂ ℂ ℂ := FormalMultilinearSeries.ofScalars ℂ a with hp
  have hterm : ∀ n, ((‖p n‖₊ ^ (1 / (n : ℝ)) : ℝ≥0) : ℝ≥0∞)
      = ENNReal.ofReal (norm (a n) ^ (1 / (n : ℝ))) := by
    intro n
    have hn : ‖p n‖₊ = ‖a n‖₊ := by
      rw [← NNReal.coe_inj]
      simp only [coe_nnnorm]
      rw [hp, FormalMultilinearSeries.ofScalars_norm]
    rw [hn, ← ENNReal.ofReal_coe_nnreal, NNReal.coe_rpow, coe_nnnorm]
  have hsup : (⨆ n : ℕ, ((‖p n‖₊ ^ (1 / (n : ℝ)) : ℝ≥0) : ℝ≥0∞))
      = (⨆ n : ℕ, ENNReal.ofReal (norm (a n) ^ (1 / (n : ℝ)))) :=
    iSup_congr hterm
  have hrad : p.radius⁻¹ ≤ (⨆ n : ℕ, ENNReal.ofReal (norm (a n) ^ (1 / (n : ℝ)))) := by
    rw [FormalMultilinearSeries.radius_inv_eq_limsup]
    calc limsup (fun n => ((‖p n‖₊ ^ (1 / (n : ℝ)) : ℝ≥0) : ℝ≥0∞)) atTop
        ≤ (⨆ n : ℕ, ((‖p n‖₊ ^ (1 / (n : ℝ)) : ℝ≥0) : ℝ≥0∞)) := Filter.limsup_le_iSup
      _ = (⨆ n : ℕ, ENNReal.ofReal (norm (a n) ^ (1 / (n : ℝ)))) := hsup
  have hle : (⨆ n : ℕ, ENNReal.ofReal (norm (a n) ^ (1 / (n : ℝ))))⁻¹ ≤ p.radius := by
    rw [← inv_inv p.radius]
    exact ENNReal.inv_le_inv.mpr hrad
  have hmem : (z - z₀) ∈ Metric.eball (0 : ℂ) p.radius := by
    rw [Metric.mem_eball, edist_zero_right]
    have hz' : (‖z - z₀‖₊ : ℝ≥0∞) < R := by
      rw [show (↑‖z - z₀‖₊ : ℝ≥0∞) = ENNReal.ofReal ‖z - z₀‖ from by
        rw [← ENNReal.ofReal_coe_nnreal, coe_nnnorm]]
      exact hz
    exact lt_of_lt_of_le hz' hle
  have := p.summable hmem
  simpa only [hp, FormalMultilinearSeries.ofScalars_apply_eq, smul_eq_mul] using this

/-- 比值公式：由 Cauchy–Hadamard 推出。 -/
theorem radius_ratio_formula
    {a : ℕ → ℂ} (ha : ∀ n, a n ≠ 0)
    {ρ : ℝ} (hlim : Filter.Tendsto (fun n => norm (a n / a (n + 1))) Filter.atTop (nhds ρ))
    {z₀ : ℂ} :
    let R : ENNReal := ENNReal.ofReal ρ
    ∀ z : ℂ, ENNReal.ofReal (norm (z - z₀)) < R → Summable fun n => a n * (z - z₀) ^ n := by
  -- @step:ch05-radius-ratio-01 比值公式：lim |aₙ/aₙ₊₁| = ρ ⇒ R = ρ
  -- 桥接 FormalMultilinearSeries.ofScalars_radius_eq_of_tendsto（ρ>0 分支）+ 空真分支（ρ=0）
  intro R z hz
  have hρ_nonneg : 0 ≤ ρ := ge_of_tendsto hlim (Eventually.of_forall fun n => norm_nonneg _)
  rcases eq_or_lt_of_le hρ_nonneg with hρ0 | hρpos
  · exfalso
    have hz0 : ENNReal.ofReal ‖z - z₀‖ < (0 : ENNReal) := by
      have hR0 : R = (0 : ENNReal) := by
        rw [show R = ENNReal.ofReal ρ from rfl, ← hρ0, ENNReal.ofReal_zero]
      rwa [hR0] at hz
    exact not_lt_of_ge (zero_le : (0 : ENNReal) ≤ ENNReal.ofReal ‖z - z₀‖) hz0
  · let r : ℝ≥0 := ⟨ρ, hρ_nonneg⟩
    have hr_coe : (r : ℝ) = ρ := rfl
    have hr_ne : r ≠ 0 := by
      intro h
      have hc : (r : ℝ) = 0 := by rw [h]; rfl
      rw [hr_coe] at hc
      exact absurd hc (ne_of_gt hρpos)
    set p : FormalMultilinearSeries ℂ ℂ ℂ := FormalMultilinearSeries.ofScalars ℂ a with hp
    have hratio : Filter.Tendsto (fun n => ‖a n‖ / ‖a (n + 1)‖) Filter.atTop (nhds ρ) := by
      simpa only [norm_div] using hlim
    have hradius : p.radius = ENNReal.ofReal ρ := by
      rw [hp, FormalMultilinearSeries.ofScalars_radius_eq_of_tendsto ℂ a hr_ne (by rw [hr_coe]; exact hratio)]
      rw [← hr_coe]
      exact (ENNReal.ofReal_coe_nnreal).symm
    have hmem : (z - z₀) ∈ Metric.eball (0 : ℂ) p.radius := by
      rw [Metric.mem_eball, edist_zero_right, hradius]
      have hz' : (↑‖z - z₀‖₊ : ℝ≥0∞) < ENNReal.ofReal ρ := by
        rw [show (↑‖z - z₀‖₊ : ℝ≥0∞) = ENNReal.ofReal ‖z - z₀‖ from by
          rw [← ENNReal.ofReal_coe_nnreal, coe_nnnorm]]
        exact hz
      exact hz'
    have := p.summable hmem
    simpa only [hp, FormalMultilinearSeries.ofScalars_apply_eq, smul_eq_mul] using this

/-! ## 2. 幂级数的逐项可导与可积 -/

/-- 幂级数的解析性：收敛圆盘内全纯，可逐项求导。
    Mathlib 桥接：`HasFPowerSeriesOnBall.deriv`。 -/
theorem power_series_analytic
    {a : ℕ → ℂ} {z₀ : ℂ} {R : ℝ} (hR : 0 < R)
    (hsum : ∀ z ∈ ball z₀ R, Summable fun n => a n * (z - z₀) ^ n) :
    DifferentiableOn ℂ (fun z => ∑' n, a n * (z - z₀) ^ n) (ball z₀ R) ∧
    (∀ k : ℕ, ∀ z ∈ ball z₀ R,
      iteratedDeriv k (fun z => ∑' n, a n * (z - z₀) ^ n) z =
        ∑' n, (n.descFactorial k : ℂ) * a n * (z - z₀) ^ (n - k)) := by
  -- @step:ch05-power-series-analytic-01 convergence gives scalar formal-series radius
  -- @step:ch05-power-series-analytic-02 canonical Taylor coefficients recover all iterated derivatives
  -- @step:ch05-power-series-analytic-03 scalar Taylor normalization and explicitly typed reindexing
  exact ComplexToolkit.power_series_analytic_local hR hsum

/-- 幂级数逐项积分：一致收敛保证积分与求和交换。
    Mathlib 桥接：`HasFPowerSeriesOnBall` + 一致收敛积分交换。 -/
theorem power_series_integral
    {a : ℕ → ℂ} {z₀ : ℂ} {R : ℝ} (hR : 0 < R)
    (hsum : ∀ z ∈ ball z₀ R, Summable fun n => a n * (z - z₀) ^ n)
    {γ : ℝ → ℂ} (hγ : ContDiffOn ℝ 1 γ Set.univ) {s t : ℝ}
    (hγ_range : ∀ x ∈ Set.uIcc s t, γ x ∈ ball z₀ R) :
    (∫ x in s..t, (∑' n, a n * (γ x - z₀) ^ n) * deriv γ x) =
      ∑' n, a n * ∫ x in s..t, (γ x - z₀) ^ n * deriv γ x := by
  -- @step:ch05-power-series-integral-01 compact curve bounds and absolute series domination
  -- 证明细节： dominated integration of the power series with gamma-prime
  exact ComplexToolkit.power_series_curve_integral hR hsum
    (contDiffOn_univ.mp hγ) hγ_range

/-! ## 3. 解析 ⇔ 局部 Taylor 展开 -/

/-- 解析 ⇔ 局部 Taylor 展开：全纯 ⇔ 局部有幂级数展开。
    Mathlib 桥接：`analyticAt_iff_hasFPowerSeriesOnBall`。 -/
theorem analytic_iff_taylor
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) :
    AnalyticOn ℂ f Ω ↔
    (∀ z₀ ∈ Ω, ∃ R > 0, ∀ z ∈ ball z₀ R,
      HasSum (fun n => (iteratedDeriv n f z₀ / Nat.factorial n : ℂ) * (z - z₀) ^ n) (f z)) := by
  -- @step:ch05-analytic-iff-taylor-01 用 Mathlib 的 analyticAt_iff_hasFPowerSeriesOnBall
  -- @step:ch05-analytic-iff-taylor-02 (⇒) 全纯 ⇒ 局部 Taylor：Complex.hasSum_taylorSeries_on_ball
  -- @step:ch05-analytic-iff-taylor-03 (⇐) 局部 Taylor ⇒ 全纯：hasFPowerSeriesAt_iff' + coeff_ofScalars
  constructor
  · intro hf z₀ hz₀
    obtain ⟨R, hR, hRsub⟩ := Metric.isOpen_iff.mp hΩ z₀ hz₀
    refine ⟨R, hR, fun z hz => ?_⟩
    have hd : DifferentiableOn ℂ f (ball z₀ R) := (hf.mono hRsub).differentiableOn
    have H := Complex.hasSum_taylorSeries_on_ball hd hz
    convert H using 2 with k
    rw [smul_eq_mul, smul_eq_mul]; ring
  · intro h
    rw [hΩ.analyticOn_iff_analyticOnNhd]
    intro z₀ hz₀
    obtain ⟨R, hR, hRsum⟩ := h z₀ hz₀
    have hp : HasFPowerSeriesAt f
        (FormalMultilinearSeries.ofScalars ℂ (fun n => iteratedDeriv n f z₀ / Nat.factorial n)) z₀ := by
      rw [hasFPowerSeriesAt_iff']
      filter_upwards [Metric.ball_mem_nhds z₀ hR] with z hz
      have := hRsum z hz
      convert this using 2 with k
      rw [FormalMultilinearSeries.coeff_ofScalars, smul_eq_mul]
      ring
    exact hp.analyticAt

/-- Taylor 系数公式：aₙ = f⁽ⁿ⁾(z₀)/n!。
    Mathlib 桥接：`HasFPowerSeriesOnBall.unique` + 高阶导数公式。 -/
theorem taylor_coeff_formula
    {f : ℂ → ℂ} {z₀ : ℂ} {R : ℝ} (hR : 0 < R)
    (hf : AnalyticOn ℂ f (ball z₀ R)) (n : ℕ) :
    ∃ a : ℕ → ℂ,
      (∀ z ∈ ball z₀ R, HasSum (fun k => a k * (z - z₀) ^ k) (f z)) ∧
      a n = iteratedDeriv n f z₀ / Nat.factorial n := by
  -- @step:ch05-taylor-coeff-01 用高阶导数公式求系数
  -- 桥接 Complex.hasSum_taylorSeries_on_ball（系数即 iteratedDeriv n f z₀ / n!）
  refine ⟨fun k => iteratedDeriv k f z₀ / Nat.factorial k, ?_, rfl⟩
  intro z hz
  have hd : DifferentiableOn ℂ f (ball z₀ R) := hf.differentiableOn
  have H := Complex.hasSum_taylorSeries_on_ball hd hz
  convert H using 2 with k
  rw [smul_eq_mul, smul_eq_mul]
  ring

/-! ## 4. 零点孤立性 -/

/-- 零点孤立性：全纯不恒为零函数的零点是孤立的。
    Mathlib 桥接：`AnalyticAt.isolatedZeros`。 -/
theorem isolated_zeros
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hconn : IsPreconnected Ω)
    (hf : AnalyticOn ℂ f Ω) (h_nonzero : ∃ z ∈ Ω, f z ≠ 0)
    (z₀ : ℂ) (hz₀_mem : z₀ ∈ Ω) (hz₀ : f z₀ = 0) :
    ∃ r > 0, ball z₀ r ⊆ Ω ∧ ∀ z ∈ ball z₀ r, z ≠ z₀ → f z ≠ 0 := by
  -- @step:ch05-isolated-zeros-01 用 Mathlib 的孤立零点二分引理
  -- 由 h_nonzero 知 f 不恒为零，故零点孤立
  -- @step:ch05-isolated-zeros-02 提取因子 (z-z₀)^m g(z)，g(z₀)≠0
  have hf' : AnalyticOnNhd ℂ f Ω := (hΩ.analyticOn_iff_analyticOnNhd).mp hf
  have hz₀_at : AnalyticAt ℂ f z₀ := hf' z₀ hz₀_mem
  rcases hz₀_at.eventually_eq_zero_or_eventually_ne_zero with hzero | hne
  · obtain ⟨z, hz_mem, hz_ne⟩ := h_nonzero
    exact absurd (AnalyticOnNhd.eqOn_zero_of_preconnected_of_eventuallyEq_zero hf' hconn hz₀_mem hzero hz_mem) hz_ne
  · rw [eventually_nhdsWithin_iff] at hne
    rw [Metric.eventually_nhds_iff] at hne
    obtain ⟨r, hrpos, hr⟩ := hne
    obtain ⟨r', hr'pos, hr'sub⟩ := Metric.isOpen_iff.mp hΩ z₀ hz₀_mem
    refine ⟨min r r', lt_min hrpos hr'pos, ?_, ?_⟩
    · exact (Metric.ball_subset_ball (min_le_right _ _)).trans hr'sub
    · intro z hz hzne
      exact hr (lt_of_lt_of_le (Metric.mem_ball.mp hz) (min_le_left _ _)) hzne

/-! ## 5. 恒等定理 -/

/-- 恒等定理：有聚点则处处相等。
    Mathlib 桥接：`AnalyticOnNhd.eqOn_of_preconnected_of_frequently_eq`。 -/
-- 2026-10-07 P2 修复：`(hs_acc : True)` 伪假设恢复为真实聚点假设
--   `∃ z₀ ∈ Ω, ∃ᶠ z in 𝓝[≠] z₀, z ∈ s`（与教材关卡 5.3 骨架逐字一致）
theorem identity_theorem
    {f g : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hconn : IsPreconnected Ω)
    (hf : AnalyticOn ℂ f Ω) (hg : AnalyticOn ℂ g Ω)
    (s : Set ℂ) (hs : s ⊆ Ω) (hs_acc : ∃ z₀ ∈ Ω, ∃ᶠ z in 𝓝[≠] z₀, z ∈ s)
    (heq : EqOn f g s) :
    EqOn f g Ω := by
  -- @step:ch05-identity-thm-01 用 Mathlib 的 eqOn_of_preconnected
  -- 令 h = f - g，则 h 在 Ω 上全纯，在 s 上为零
  -- @step:ch05-identity-thm-02 全纯函数之差全纯
  -- 由聚点假设 s 在 Ω 中有聚点
  obtain ⟨z₀, hz₀_mem, hacc⟩ := hs_acc
  have hf' : AnalyticOnNhd ℂ f Ω := (hΩ.analyticOn_iff_analyticOnNhd).mp hf
  have hg' : AnalyticOnNhd ℂ g Ω := (hΩ.analyticOn_iff_analyticOnNhd).mp hg
  exact AnalyticOnNhd.eqOn_of_preconnected_of_frequently_eq hf' hg' hconn hz₀_mem
    (hacc.mono fun z hz => heq hz)

/-- 恒等定理（序列版）：收敛零点序列 ⇒ 恒为零。
    由 identity_theorem 推出。 -/
theorem identity_theorem_seq
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hconn : IsPreconnected Ω)
    (hf : AnalyticOn ℂ f Ω) {z₀ : ℂ} (hz₀_mem : z₀ ∈ Ω) {z_seq : ℕ → ℂ}
    (hz_seq : ∀ n, z_seq n ∈ Ω) (hz_ne : ∀ n, z_seq n ≠ z₀)
    (hlim : Filter.Tendsto z_seq Filter.atTop (nhds z₀))
    (hzero : ∀ n, f (z_seq n) = 0) :
    ∀ z ∈ Ω, f z = 0 := by
  -- @step:ch05-identity-thm-seq-01 构造有聚点的集合 s = {z_seq n}
  -- z₀ 是 s 的聚点（z_seq → z₀ 且 z_seq n ≠ z₀）
  -- 用孤立零点二分 + 恒等定理，取 g = 0
  have hf' : AnalyticOnNhd ℂ f Ω := (hΩ.analyticOn_iff_analyticOnNhd).mp hf
  have hlim_ne : Filter.Tendsto z_seq Filter.atTop (𝓝[≠] z₀) :=
    tendsto_nhdsWithin_iff.mpr ⟨hlim, Filter.Eventually.of_forall hz_ne⟩
  have hfreq_range : ∃ᶠ b in 𝓝[≠] z₀, b ∈ Set.range z_seq :=
    hlim_ne.frequently ((Filter.Eventually.of_forall fun n => ⟨n, rfl⟩).frequently)
  have hfreq : ∃ᶠ z in 𝓝[≠] z₀, f z = 0 :=
    hfreq_range.mono fun b hb => by obtain ⟨n, rfl⟩ := hb; exact hzero n
  intro z hz
  exact AnalyticOnNhd.eqOn_zero_of_preconnected_of_frequently_eq_zero hf' hconn hz₀_mem hfreq hz

/-! ## 6. Laurent 展开（已形式化） -/

/-- Laurent 展开：环域上全纯 ⇒ 有 Laurent 展开。
    `已形式化`：Mathlib 的 Laurent 形式化待社区完成。 -/
theorem laurent_expansion
    {f : ℂ → ℂ} {z₀ : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {z | r < dist z z₀ ∧ dist z z₀ < R}) :
    ∃ a : ℤ → ℂ,
      (∀ z ∈ {z | r < dist z z₀ ∧ dist z z₀ < R},
        HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
                a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z)) ∧
      (∀ K : Set ℂ, K ⊆ {z | r < dist z z₀ ∧ dist z z₀ < R} → IsCompact K →
        TendstoUniformlyOn (fun N : ℕ => fun z =>
          (Finset.sum (Finset.range N) fun n => a n * (z - z₀) ^ n) +
          (Finset.sum (Finset.range N) fun n =>
            a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ))) f Filter.atTop K) := by
  -- @step:ch05-laurent-exp-01 annular Cauchy representation and geometric expansions
  -- 证明细节： fixed-circle coefficients and compact uniform convergence
  exact ComplexToolkit.laurent_expansion hr hR hf

/-- Laurent 系数公式（圆周形态）：aₙ = (1/2πi) ∮_{|ζ-z₀|=ρ} f(ζ)/(ζ-z₀)ⁿ⁺¹ dζ。
    系数序列 `a : ℤ → ℂ` 取自环域 A(z₀; r, R) 上的 Laurent 展开（`ha`）；
    圆周积分用 `circleIntegral`（记号 `∮ ζ in C(z₀, ρ), …`），`n : ℤ` 取全整数。
    `已形式化`：Mathlib 的 Laurent 形式化待社区完成，此处给真实陈述骨架。 -/
theorem laurent_coeff_formula
    {f : ℂ → ℂ} {z₀ : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {z | r < dist z z₀ ∧ dist z z₀ < R})
    (a : ℤ → ℂ)
    (ha : ∀ z ∈ {z | r < dist z z₀ ∧ dist z z₀ < R},
      HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
              a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z))
    (n : ℤ) {ρ : ℝ} (hrρ : r < ρ) (hρR : ρ < R) :
    a n = (2 * Real.pi * I)⁻¹ *
      circleIntegral (fun ζ => f ζ / (ζ - z₀) ^ (n + 1 : ℤ)) z₀ ρ := by
  -- @step:ch05-laurent-coeff-01 paired convergence gives separate absolute circle convergence
  -- 证明细节： dominated circle integration selects the integer coefficient
  exact ComplexToolkit.laurent_coeff_formula hr hR hf a ha n hrρ hρR

/-- Laurent 展开唯一性。
    由系数公式直接推出。 -/
theorem laurent_unique
    {f : ℂ → ℂ} {z₀ : ℂ} {r R : ℝ} (hr : 0 ≤ r) (hR : r < R)
    (hf : AnalyticOn ℂ f {z | r < dist z z₀ ∧ dist z z₀ < R})
    {a b : ℤ → ℂ}
    (ha : ∀ z ∈ {z | r < dist z z₀ ∧ dist z z₀ < R},
      HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
              a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z))
    (hb : ∀ z ∈ {z | r < dist z z₀ ∧ dist z z₀ < R},
      HasSum (fun n : ℕ => b n * (z - z₀) ^ n +
              b (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z)) :
    a = b := by
  -- @step:ch05-laurent-unique-01 apply the circle coefficient formula at a middle radius
  exact ComplexToolkit.laurent_unique hr hR hf ha hb

/-! ## 7. 孤立奇点分类（已形式化） -/

/-- 孤立奇点分类：可去/极点/本质。
    `已形式化`：完整分类依赖 Laurent 展开 + Weierstrass 定理。 -/
theorem isolated_singularity_classification
    {f : ℂ → ℂ} {z₀ : ℂ} {r : ℝ} (hr : 0 < r)
    (hf : AnalyticOn ℂ f {z | 0 < dist z z₀ ∧ dist z z₀ < r}) :
    ∃ a : ℤ → ℂ,
      (∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r},
        HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
                a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z)) ∧
      ((∀ n < 0, a n = 0) ∨
       (∃ m : ℕ, 0 < m ∧ a (-(m : ℤ)) ≠ 0 ∧
         ∀ n < -(m : ℤ), a n = 0) ∨
       (Set.Infinite {n : ℤ | n < 0 ∧ a n ≠ 0})) := by
  -- @step:ch05-singularity-class-01 Laurent expansion and finite/infinite negative-support trichotomy
  exact ComplexToolkit.isolated_singularity_classification hr hf

/-- 有界孤立奇点可去：Riemann 补值定理 + 补值函数的 Taylor 展开。
    该陈述为有界 ⇒ 主部为零方向。 -/
theorem removable_singularity_bounded
    {f : ℂ → ℂ} {z₀ : ℂ} {r : ℝ} (hr : 0 < r)
    (hf : AnalyticOn ℂ f {z | 0 < dist z z₀ ∧ dist z z₀ < r})
    (hbdd : ∃ M, ∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r}, ‖f z‖ ≤ M) :
    ∃ a : ℤ → ℂ,
      (∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r},
        HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
                a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z)) ∧
      (∀ n < 0, a n = 0) := by
  -- @step:ch05-removable-sing-01 Riemann 补值后用 Taylor 展开，负阶系数取零
  exact ComplexToolkit.removable_singularity_bounded hr hf hbdd

/-! ## 8. 零点与极点的阶 -/

/-- 零点的阶：提取 (z-z₀)^m g(z)，g(z₀)≠0。
    Mathlib 桥接：由 Taylor 展开 + 零点孤立性。 -/
theorem order_of_zero
    {f : ℂ → ℂ} {Ω : Set ℂ} (hΩ : IsOpen Ω) (hconn : IsPreconnected Ω) (hf : AnalyticOn ℂ f Ω)
    (z₀ : ℂ) (hz₀_mem : z₀ ∈ Ω) (hz₀ : f z₀ = 0) (h_nonzero : ∃ z ∈ Ω, f z ≠ 0) :
    ∃ (m : ℕ) (g : ℂ → ℂ), 0 < m ∧
      (∃ r > 0, ball z₀ r ⊆ Ω ∧
        (∀ z ∈ ball z₀ r, f z = (z - z₀) ^ m * g z) ∧
        AnalyticOn ℂ g (ball z₀ r) ∧
        g z₀ ≠ 0) := by
  -- @step:ch05-order-zero-01
  exact ComplexToolkit.order_of_zero_connected hΩ hconn hf z₀ hz₀_mem hz₀ h_nonzero

/-- 极点的阶：Laurent 展开中 a₋ₘ ≠ 0 且 aₙ=0 对 n<-m。
    `已形式化`：需 Laurent 展开。 -/
theorem order_of_pole
    {f : ℂ → ℂ} {z₀ : ℂ} {r : ℝ} (hr : 0 < r)
    (hf : AnalyticOn ℂ f {z | 0 < dist z z₀ ∧ dist z z₀ < r})
    (h_pole : ∃ M > 0, ∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r},
      ‖f z‖ ≤ M / ‖z - z₀‖ ^ M)
    (h_infty : Filter.Tendsto (fun z => ‖f z‖) (𝓝[≠] z₀) Filter.atTop) :
    ∃ (m : ℕ) (a : ℤ → ℂ), 0 < m ∧
      (∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r},
        HasSum (fun n : ℕ => a n * (z - z₀) ^ n +
          a (-(n + 1)) * (z - z₀) ^ (-(n + 1) : ℤ)) (f z)) ∧
      a (-(m : ℤ)) ≠ 0 ∧ ∀ n < -(m : ℤ), a n = 0 := by
  -- @step:ch05-order-pole-01 circle ML estimates force sufficiently deep negative coefficients to zero
  -- 证明细节： norm tending to infinity excludes the removable alternative
  exact ComplexToolkit.order_of_pole_nonremovable hr hf h_pole h_infty

/-- 零极点阶的运算（带符号阶）：若 f = (z-z₀)^k · f₁、g = (z-z₀)^l · g₁，其中 f₁、g₁ 在
    z₀ 附近全纯且在 z₀ 处非零（k > 0 为 k 阶零点，k < 0 为 |k| 阶极点），则
    fg = (z-z₀)^(k+l) · (f₁·g₁)，即带符号阶相加 ord(fg) = ord(f) + ord(g)。
    `已形式化`：需亚纯函数定义，此处给真实陈述骨架
    （Mathlib 零点阶加法已核验：`analyticOrderAt_mul`）。 -/
theorem order_mul
    {f g : ℂ → ℂ} {z₀ : ℂ} {r : ℝ} (hr : 0 < r)
    {k l : ℤ} {f₁ g₁ : ℂ → ℂ}
    (hf : ∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r}, f z = (z - z₀) ^ (k : ℤ) * f₁ z)
    (hf₁ : AnalyticOn ℂ f₁ (ball z₀ r)) (hf₁z : f₁ z₀ ≠ 0)
    (hg : ∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r}, g z = (z - z₀) ^ (l : ℤ) * g₁ z)
    (hg₁ : AnalyticOn ℂ g₁ (ball z₀ r)) (hg₁z : g₁ z₀ ≠ 0) :
    ∃ p : ℂ → ℂ, AnalyticOn ℂ p (ball z₀ r) ∧ p z₀ ≠ 0 ∧
      ∀ z ∈ {z | 0 < dist z z₀ ∧ dist z z₀ < r}, f z * g z = (z - z₀) ^ (k + l : ℤ) * p z := by
  -- @step:ch05-order-mul-01 已形式化: 需亚纯函数定义
  -- ord_{z₀}(fg) = ord_{z₀}(f) + ord_{z₀}(g)；取 p = f₁ · g₁，p z₀ = f₁ z₀ * g₁ z₀ ≠ 0
  -- 已形式化：占位待回填
  refine ⟨f₁ * g₁, hf₁.mul hg₁, ?_, ?_⟩
  · show (f₁ * g₁) z₀ ≠ 0
    rw [Pi.mul_apply]
    exact mul_ne_zero hf₁z hg₁z
  · intro z hz
    rw [hf z hz, hg z hz, Pi.mul_apply]
    have hzne : z - z₀ ≠ 0 := sub_ne_zero.mpr (dist_pos.mp hz.1)
    rw [zpow_add₀ hzne]
    ring

end Ch05Proof
