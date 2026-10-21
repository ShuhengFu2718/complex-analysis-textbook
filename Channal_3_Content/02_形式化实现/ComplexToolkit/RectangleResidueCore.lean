/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.Basic
import ComplexToolkit.SimplePole

/-!
# ComplexToolkit.RectangleResidue

矩形围道留数定理（自研；参考 PR #39232 的 FTC 路线）。

## 数学内容
设 f 在矩形 R 的闭包上除有限个孤立奇点 S = {z1,...,zk} 外全纯，则
overline{integral}_{dR} f dz = 2*pi*i * sum_j Res(f, z_j)。

## 状态
2026-10-10 T段：`residue` 已由 SimplePole 实体化；本定理（全工程最难条目）
需自研「奇点挖洞 + Cauchy 定理 + 小圆周积分 = 2πi·Res」，本轮受控降级。
已按最细粒度原则保留 4 条**已证**子命题：`residue_eq_zero_of_eventually_differentiableAt`
（可去点留数为 0）、`rectangle_residue_theorem_empty`（`S = ∅` 情形 = Cauchy–Goursat）、
`circleIntegral_eventually_const_of_punctured`（穿孔邻域 ⇒ 小圆周积分最终恒定）、
`circleIntegral_eventually_eq_residue`（小圆周积分 = `2πi·residue`，2026-10-10 自研攻坚新增）。
-/

namespace ComplexToolkit

open Complex Metric Filter
open scoped Topology Interval

/-- **辅助子命题 1**（受控降级保留的最细粒度子命题）：若 `f` 在 `z0` 的一个邻域内复可微
（`z0` 为可去点而非奇点），则 `residue f z0 = 0`。
证明：取足够小的 `ε`，`f` 在闭圆盘 `closedBall z0 ε` 上连续、内部复可微，故由
Cauchy–Goursat 圆盘版 `Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable`
得 `∮_{C(z0,ε)} f = 0`；于是 `residue` 定义中的极限被最终等于 `0` 的常函数控制。 -/
theorem residue_eq_zero_of_eventually_differentiableAt (f : ℂ → ℂ) (z0 : ℂ)
    (hf : ∀ᶠ z in 𝓝 z0, DifferentiableAt ℂ f z) :
    residue f z0 = 0 := by
  rw [residue]
  apply Tendsto.limUnder_eq
  rw [Metric.eventually_nhds_iff] at hf
  obtain ⟨δ, hδpos, hδ⟩ := hf
  refine Filter.Tendsto.congr' ?_ tendsto_const_nhds
  change ∀ᶠ ε in nhdsWithin (0 : ℝ) (Set.Ioi 0),
    (0 : ℂ) = (2 * Real.pi * I)⁻¹ * ∮ z in C(z0, ε), f z
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
  refine ⟨δ, hδpos, fun ε hεd hεpos => ?_⟩
  rw [Set.mem_Ioi] at hεpos
  have hεlt : ε < δ := by
    rw [Real.dist_eq, sub_zero, abs_of_pos hεpos] at hεd; exact hεd
  have hzero : (∮ z in C(z0, ε), f z) = 0 := by
    refine Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable (c := z0) (R := ε) (s := ∅)
      hεpos.le Set.countable_empty ?_ ?_
    · have hdiff : DifferentiableOn ℂ f (closedBall z0 ε) :=
        fun z hz => (hδ (lt_of_le_of_lt (Metric.mem_closedBall.mp hz) hεlt)).differentiableWithinAt
      exact hdiff.continuousOn
    · intro z hz
      exact hδ (lt_of_lt_of_le (Metric.mem_ball.mp hz.1) hεlt.le)
  rw [hzero, mul_zero]

/-- **辅助子命题 2**（受控降级保留的最细粒度子命题）：留数定理在 `S = ∅`（无奇点）情形
退化为 Cauchy–Goursat——`f` 在闭矩形上复可微 ⇒ `∮_{∂R} f = 0`，而右端
`2πi · ∑_{∅} residue = 0`。 -/
theorem rectangle_residue_theorem_empty (f : ℂ → ℂ) (z w : ℂ)
    (hf : DifferentiableOn ℂ f (rectangle z w)) :
    boundaryRectIntegral f z w = 0 :=
  integral_boundary_rect_eq_zero f z w hf.continuousOn (hf.mono interior_subset)

/-- **辅助子命题 3**（受控降级保留的最细粒度子命题）：若 `f` 在 `z0` 的**穿孔邻域**复可微，
则半径趋于 `0` 的小圆周积分 `∮_{C(z0,ε)} f` 最终为常数。由环域 Cauchy 定理
`Complex.circleIntegral_eq_of_differentiable_on_annulus_off_countable`（圆周积分与半径无关）得到。
这是留数定理「小圆周积分 = 2πi·Res」一侧的关键铺垫。 -/
theorem circleIntegral_eventually_const_of_punctured (f : ℂ → ℂ) (z0 : ℂ)
    (hf : ∀ᶠ z in 𝓝[≠] z0, DifferentiableAt ℂ f z) :
    ∃ c : ℂ, ∀ᶠ ε in 𝓝[>] (0 : ℝ), (∮ z in C(z0, ε), f z) = c := by
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff] at hf
  obtain ⟨δ, hδpos, hδ⟩ := hf
  refine ⟨∮ z in C(z0, δ / 2), f z, ?_⟩
  rw [eventually_nhdsWithin_iff, Metric.eventually_nhds_iff]
  refine ⟨δ, hδpos, fun ε hεd hεpos => ?_⟩
  rw [Set.mem_Ioi] at hεpos
  have hεlt : ε < δ := by
    rw [Real.dist_eq, sub_zero, abs_of_pos hεpos] at hεd; exact hεd
  have hε0pos : 0 < δ / 2 := by linarith
  have hε0lt : δ / 2 < δ := by linarith
  set a : ℝ := min ε (δ / 2) with ha
  set b : ℝ := max ε (δ / 2) with hb
  have hapos : 0 < a := lt_min hεpos hε0pos
  have hle : a ≤ b := min_le_max
  have hblt : b < δ := max_lt hεlt hε0lt
  have hdiff : DifferentiableOn ℂ f (ball z0 δ \ {z0}) :=
    fun z hz => (hδ hz.1 hz.2).differentiableWithinAt
  have hne_of : ∀ z, a ≤ dist z z0 → z ≠ z0 := by
    intro z hz h
    rw [h, dist_self] at hz
    linarith [hapos]
  have hsub : closedBall z0 b \ ball z0 a ⊆ ball z0 δ \ {z0} := by
    intro z hz
    refine ⟨lt_of_le_of_lt (Metric.mem_closedBall.mp hz.1) hblt, ?_⟩
    exact hne_of z (by simpa [Metric.mem_ball, not_lt] using hz.2)
  have hc : ContinuousOn f (closedBall z0 b \ ball z0 a) := (hdiff.mono hsub).continuousOn
  have hd : ∀ z ∈ (ball z0 b \ closedBall z0 a) \ (∅ : Set ℂ), DifferentiableAt ℂ f z := by
    intro z hz
    refine hδ (lt_of_lt_of_le (Metric.mem_ball.mp hz.1.1) hblt.le) ?_
    exact hne_of z (le_of_lt (by simpa [Metric.mem_closedBall, not_le] using hz.1.2))
  have hann := circleIntegral_eq_of_differentiable_on_annulus_off_countable
    (c := z0) hapos hle (s := ∅) Set.countable_empty hc hd
  rcases le_total ε (δ / 2) with h | h
  · rw [ha, hb, min_eq_left h, max_eq_right h] at hann; exact hann.symm
  · rw [ha, hb, min_eq_right h, max_eq_left h] at hann; exact hann

/-- **辅助子命题 4**（自研攻坚新增）：半径足够小时，小圆周积分等于 `2πi · residue f z0`。
由 `residue` 定义（`limUnder`）+ 子命题 3（穿孔邻域积分最终恒定）直接得到：
穿孔邻域积分最终等于常数 `c`，而 `residue f z0 = (2πi)⁻¹·c`，故 `∮ = 2πi·residue`。
这是留数定理「小圆周积分 = 2πi·Res」一侧的完整落地。 -/
theorem circleIntegral_eventually_eq_residue (f : ℂ → ℂ) (z0 : ℂ)
    (hf : ∀ᶠ z in 𝓝[≠] z0, DifferentiableAt ℂ f z) :
    ∀ᶠ ε in 𝓝[>] (0 : ℝ),
      (∮ z in C(z0, ε), f z) = 2 * Real.pi * I * residue f z0 := by
  obtain ⟨c, hc⟩ := circleIntegral_eventually_const_of_punctured f z0 hf
  have h2pi : (2 * Real.pi * I : ℂ) ≠ 0 := by simp [Real.pi_ne_zero, I_ne_zero]
  have hres : residue f z0 = (2 * Real.pi * I)⁻¹ * c := by
    rw [residue]
    apply Tendsto.limUnder_eq
    refine Filter.Tendsto.congr' ?_ tendsto_const_nhds
    filter_upwards [hc] with ε hε
    rw [hε]
  filter_upwards [hc] with ε hε
  rw [hε, hres]
  field_simp

/-! ## 矩形绕数（自研攻坚 S2）

`x` 位于矩形内部时 `∮_{∂R} (ζ - x)⁻¹ = 2πI`；这是留数定理「围道变形」一侧的关键件。
四边分别用 `log` 原函数积分，左侧边因穿过负实轴改用 `log(-·)` 分支。 -/

/-- 水平边积分（虚部非零 ⇒ 在 slitPlane）。 -/
theorem edge_horiz (x γ : ℂ) (a b : ℝ) (him : γ.im - x.im ≠ 0) :
    (∫ (t : ℝ) in a..b, (((t : ℂ) + γ) - x)⁻¹)
      = Complex.log (((b : ℂ) + γ) - x) - Complex.log (((a : ℂ) + γ) - x) := by
  have hderiv : ∀ t ∈ Set.uIcc a b,
      HasDerivAt (fun s : ℝ => Complex.log (((s : ℂ) + γ) - x)) (((t : ℂ) + γ) - x)⁻¹ t := by
    intro t ht
    have hmem : (((t : ℂ) + γ) - x) ∈ Complex.slitPlane := by
      rw [Complex.mem_slitPlane_iff]; right
      have h1 : (((t : ℂ) + γ) - x).im = γ.im - x.im := by
        simp [Complex.add_im, Complex.sub_im, Complex.ofReal_im]
      rw [h1]; exact him
    have hinner : HasDerivAt (fun s : ℝ => (((s : ℂ) + γ) - x)) 1 t := by
      have h0 : HasDerivAt (fun s : ℝ => (s : ℂ)) 1 t := by
        simpa using (hasDerivAt_id t).ofReal_comp
      simpa using (h0.add_const γ).sub_const x
    have h := (Complex.hasDerivAt_log hmem).comp t hinner
    simpa only [Function.comp_def, mul_one] using h
  have hint : IntervalIntegrable (fun t : ℝ => (((t : ℂ) + γ) - x)⁻¹) MeasureTheory.volume a b := by
    have hne : ∀ t : ℝ, (((t : ℂ) + γ) - x) ≠ 0 := by
      intro t h
      have h0 : (((t : ℂ) + γ) - x).im = 0 := by rw [h]; simp
      have h1 : (((t : ℂ) + γ) - x).im = γ.im - x.im := by
        simp [Complex.add_im, Complex.sub_im, Complex.ofReal_im]
      rw [h1] at h0; exact him h0
    exact ((by fun_prop : Continuous (fun t : ℝ => ((t : ℂ) + γ) - x)).inv₀ hne).intervalIntegrable a b
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint]

/-- 垂直边积分（实部正 ⇒ 主值 log 可用）。 -/
theorem edge_vert (x δ : ℂ) (c d : ℝ) (hre : 0 < δ.re - x.re) :
    (∫ (t : ℝ) in c..d, ((δ + (t : ℂ) * I) - x)⁻¹)
      = -I * (Complex.log ((δ + (d : ℂ) * I) - x)
              - Complex.log ((δ + (c : ℂ) * I) - x)) := by
  have hderiv : ∀ t ∈ Set.uIcc c d,
      HasDerivAt (fun s : ℝ => -I * Complex.log ((δ + (s : ℂ) * I) - x))
        ((δ + (t : ℂ) * I) - x)⁻¹ t := by
    intro t ht
    have hmem : ((δ + (t : ℂ) * I) - x) ∈ Complex.slitPlane := by
      rw [Complex.mem_slitPlane_iff]; left
      have h1 : ((δ + (t : ℂ) * I) - x).re = δ.re - x.re := by
        simp [Complex.add_re, Complex.sub_re, Complex.mul_re, Complex.ofReal_re, Complex.I_re, Complex.I_im]
      rw [h1]; exact hre
    have hinner : HasDerivAt (fun s : ℝ => ((δ + (s : ℂ) * I) - x)) I t := by
      have h0 : HasDerivAt (fun s : ℝ => (s : ℂ)) 1 t := by
        simpa using (hasDerivAt_id t).ofReal_comp
      have h1 : HasDerivAt (fun s : ℝ => (s : ℂ) * I) I t := by
        simpa using h0.mul_const I
      simpa using (h1.const_add δ).sub_const x
    have h := (Complex.hasDerivAt_log hmem).comp t hinner
    have h2 : HasDerivAt (fun s : ℝ => -I * Complex.log ((δ + (s : ℂ) * I) - x))
        (-I * (((δ + (t : ℂ) * I) - x)⁻¹ * I)) t := h.const_mul (-I)
    have h3 : -I * (((δ + (t : ℂ) * I) - x)⁻¹ * I) = ((δ + (t : ℂ) * I) - x)⁻¹ := by
      rw [← mul_assoc, mul_right_comm, neg_mul, Complex.I_mul_I, neg_neg, one_mul]
    rw [h3] at h2; exact h2
  have hint : IntervalIntegrable (fun t : ℝ => ((δ + (t : ℂ) * I) - x)⁻¹) MeasureTheory.volume c d := by
    have hne : ∀ t : ℝ, ((δ + (t : ℂ) * I) - x) ≠ 0 := by
      intro t h
      have h0 : ((δ + (t : ℂ) * I) - x).re = 0 := by rw [h]; simp
      have h1 : ((δ + (t : ℂ) * I) - x).re = δ.re - x.re := by
        simp [Complex.add_re, Complex.sub_re, Complex.mul_re, Complex.ofReal_re, Complex.I_re, Complex.I_im]
      rw [h1] at h0; linarith [hre]
    exact ((by fun_prop : Continuous (fun t : ℝ => (δ + (t : ℂ) * I) - x)).inv₀ hne).intervalIntegrable c d
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint]
  rw [mul_sub]

/-- 垂直边积分（实部负 ⇒ 用 log(-·) 分支）。 -/
theorem edge_vert_neg (x δ : ℂ) (c d : ℝ) (hre : 0 < x.re - δ.re) :
    (∫ (t : ℝ) in c..d, ((δ + (t : ℂ) * I) - x)⁻¹)
      = -I * (Complex.log (-((δ + (d : ℂ) * I) - x))
              - Complex.log (-((δ + (c : ℂ) * I) - x))) := by
  have hderiv : ∀ t ∈ Set.uIcc c d,
      HasDerivAt (fun s : ℝ => -I * Complex.log (-((δ + (s : ℂ) * I) - x)))
        ((δ + (t : ℂ) * I) - x)⁻¹ t := by
    intro t ht
    have hmem : (-((δ + (t : ℂ) * I) - x)) ∈ Complex.slitPlane := by
      rw [Complex.mem_slitPlane_iff]; left
      have h1 : (-((δ + (t : ℂ) * I) - x)).re = x.re - δ.re := by
        simp [Complex.neg_re, Complex.add_re, Complex.sub_re, Complex.mul_re, Complex.ofReal_re,
          Complex.I_re, Complex.I_im]
      rw [h1]; exact hre
    have hinner : HasDerivAt (fun s : ℝ => ((δ + (s : ℂ) * I) - x)) I t := by
      have h0 : HasDerivAt (fun s : ℝ => (s : ℂ)) 1 t := by
        simpa using (hasDerivAt_id t).ofReal_comp
      have h1 : HasDerivAt (fun s : ℝ => (s : ℂ) * I) I t := by
        simpa using h0.mul_const I
      simpa using (h1.const_add δ).sub_const x
    have hinner' : HasDerivAt (fun s : ℝ => -((δ + (s : ℂ) * I) - x)) (-I) t := by
      simpa only [Pi.neg_def] using hinner.neg
    have h := (Complex.hasDerivAt_log hmem).comp t hinner'
    have h2 : HasDerivAt (fun s : ℝ => -I * Complex.log (-((δ + (s : ℂ) * I) - x)))
        (-I * ((-((δ + (t : ℂ) * I) - x))⁻¹ * (-I))) t := h.const_mul (-I)
    have h3 : -I * ((-((δ + (t : ℂ) * I) - x))⁻¹ * (-I)) = ((δ + (t : ℂ) * I) - x)⁻¹ := by
      rw [inv_neg, neg_mul_neg, ← mul_assoc, mul_right_comm, neg_mul, Complex.I_mul_I, neg_neg, one_mul]
    rw [h3] at h2; exact h2
  have hint : IntervalIntegrable (fun t : ℝ => ((δ + (t : ℂ) * I) - x)⁻¹) MeasureTheory.volume c d := by
    have hne : ∀ t : ℝ, ((δ + (t : ℂ) * I) - x) ≠ 0 := by
      intro t h
      have h0 : ((δ + (t : ℂ) * I) - x).re = 0 := by rw [h]; simp
      have h1 : ((δ + (t : ℂ) * I) - x).re = δ.re - x.re := by
        simp [Complex.add_re, Complex.sub_re, Complex.mul_re, Complex.ofReal_re, Complex.I_re, Complex.I_im]
      rw [h1] at h0; linarith [hre]
    exact ((by fun_prop : Continuous (fun t : ℝ => (δ + (t : ℂ) * I) - x)).inv₀ hne).intervalIntegrable c d
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint]
  rw [mul_sub]

/-- `A.im < 0` 时 `log(-A) = log A + πI`。 -/
theorem log_neg_eq_add (A : ℂ) (him : A.im < 0) :
    Complex.log (-A) = Complex.log A + Real.pi * I := by
  have hA : A ≠ 0 := by intro h; rw [h] at him; simp at him
  have harg : Complex.arg (-1) + Complex.arg A ∈ Set.Ioc (-Real.pi) Real.pi := by
    rw [Complex.arg_neg_one]
    refine ⟨?_, ?_⟩
    · have h1 := Complex.neg_pi_lt_arg A; have h2 := Real.pi_pos; linarith
    · have h1 := (Complex.arg_neg_iff).mpr him; have h2 := Real.pi_pos; linarith
  have h : Complex.log ((-1 : ℂ) * A) = Complex.log (-1) + Complex.log A :=
    (Complex.log_mul_eq_add_log_iff (by norm_num) hA).mpr harg
  rw [Complex.log_neg_one, neg_one_mul, add_comm] at h
  exact h

/-- `0 < C.im` 时 `log(-C) = log C - πI`。 -/
theorem log_neg_eq_sub (C : ℂ) (him : 0 < C.im) :
    Complex.log (-C) = Complex.log C - Real.pi * I := by
  apply Complex.ext
  · rw [Complex.sub_re, Complex.log_re, Complex.log_re, norm_neg]; simp
  · rw [Complex.sub_im, Complex.log_im, Complex.log_im,
      Complex.arg_neg_eq_arg_sub_pi_of_im_pos him]; simp

/-- **矩形绕数（四边直算）**：标准定向矩形（`z.re < x.re < w.re`、`z.im < x.im < w.im`）上
`∮_{∂R} (ζ - x)⁻¹ = 2πI`。 -/
theorem rectangle_winding_raw (x z w : ℂ)
    (hr1 : z.re < x.re) (hr2 : x.re < w.re) (hi1 : z.im < x.im) (hi2 : x.im < w.im) :
    (∫ (t : ℝ) in z.re..w.re, (((t : ℂ) + z.im * I) - x)⁻¹)
      - (∫ (t : ℝ) in z.re..w.re, (((t : ℂ) + w.im * I) - x)⁻¹)
      + I * (∫ (t : ℝ) in z.im..w.im, (((w.re : ℂ) + (t : ℂ) * I) - x)⁻¹)
      - I * (∫ (t : ℝ) in z.im..w.im, (((z.re : ℂ) + (t : ℂ) * I) - x)⁻¹)
      = 2 * Real.pi * I := by
  have hbot := edge_horiz x (z.im * I) z.re w.re (by
    simp only [Complex.mul_I_im, Complex.ofReal_re]; exact ne_of_lt (by linarith [hi1]))
  have htop := edge_horiz x (w.im * I) z.re w.re (by
    simp only [Complex.mul_I_im, Complex.ofReal_re]; exact ne_of_gt (by linarith [hi2]))
  have hright := edge_vert x (w.re : ℂ) z.im w.im (by
    simp only [Complex.ofReal_re]; linarith [hr2])
  have hleft := edge_vert_neg x (z.re : ℂ) z.im w.im (by
    simp only [Complex.ofReal_re]; linarith [hr1])
  rw [hbot, htop, hright, hleft]
  have hImul : ∀ u : ℂ, I * (-I * u) = u := by
    intro u; rw [← mul_assoc, mul_neg, Complex.I_mul_I, neg_neg, one_mul]
  rw [hImul, hImul]
  have hA : (((z.re : ℂ) + z.im * I) - x).im < 0 := by
    simp only [Complex.sub_im, Complex.add_im, Complex.mul_I_im, Complex.ofReal_re, Complex.ofReal_im]
    linarith [hi1]
  have hC : 0 < (((z.re : ℂ) + w.im * I) - x).im := by
    simp only [Complex.sub_im, Complex.add_im, Complex.mul_I_im, Complex.ofReal_re, Complex.ofReal_im]
    linarith [hi2]
  rw [log_neg_eq_add _ hA, log_neg_eq_sub _ hC]
  ring

/-- **矩形绕数**：`c` 在矩形 `rectangle z w` 内部时，`∮_{∂R} (ζ - c)⁻¹ = 2πI`。 -/
theorem boundaryRectIntegral_inv_sub (z w c : ℂ)
    (hr1 : z.re < c.re) (hr2 : c.re < w.re) (hi1 : z.im < c.im) (hi2 : c.im < w.im) :
    boundaryRectIntegral (fun ζ => (ζ - c)⁻¹) z w = 2 * Real.pi * I := by
  simp only [boundaryRectIntegral, smul_eq_mul]
  exact rectangle_winding_raw c z w hr1 hr2 hi1 hi2

/-! ## 矩形负整数幂积分（自研攻坚 S2 第二部分）

k≥2 时 `(ζ−x)^{-k}` 的原函数 `(ζ−x)^{1-k}/(1-k)` 在 `ℂ\{x}` 上**单值**（有理函数，无分支问题），
四边直算后端点相消，积分为零。对应 Stein 书 p76「∮ a_{-k}(z−z0)^{-k} dz = 0（k>1，导数公式）」。 -/

/-- 水平边：k≥2，原函数 `(ζ−x)^{1-k}/(1-k)` 单值。 -/
theorem edge_h_zpow (x γ : ℂ) (a b : ℝ) (k : ℕ) (hk : 2 ≤ k)
    (hne : ∀ t : ℝ, (((t : ℂ) + γ) - x) ≠ 0) :
    (∫ (t : ℝ) in a..b, (((t : ℂ) + γ) - x) ^ (-(k : ℤ)))
      = ((((b : ℂ) + γ) - x) ^ (((1 : ℤ) - k))) / ((1 : ℂ) - (k : ℂ))
        - ((((a : ℂ) + γ) - x) ^ (((1 : ℤ) - k))) / ((1 : ℂ) - (k : ℂ)) := by
  have hc1 : ((1 : ℂ) - (k : ℂ)) ≠ 0 := by
    have h1 : (k : ℂ) ≠ 1 := by
      have : (k : ℕ) ≠ 1 := by omega
      exact_mod_cast this
    exact sub_ne_zero.mpr (Ne.symm h1)
  have hexp : ((1 : ℤ) - k) - 1 = -(k : ℤ) := by omega
  have hderiv : ∀ t ∈ Set.uIcc a b,
      HasDerivAt (fun s : ℝ => ((((s : ℂ) + γ) - x) ^ (((1 : ℤ) - k))) / ((1 : ℂ) - (k : ℂ)))
        ((((t : ℂ) + γ) - x) ^ (-(k : ℤ))) t := by
    intro t ht
    have hne0 : (((t : ℂ) + γ) - x) ≠ 0 := hne t
    have hinner : HasDerivAt (fun s : ℝ => (((s : ℂ) + γ) - x)) 1 t := by
      have h0 : HasDerivAt (fun s : ℝ => (s : ℂ)) 1 t := by
        simpa using (hasDerivAt_id t).ofReal_comp
      simpa using (h0.add_const γ).sub_const x
    have hz : HasDerivAt (fun z : ℂ => z ^ (((1 : ℤ) - k)))
        (((1 : ℂ) - (k : ℂ)) * (((t : ℂ) + γ) - x) ^ (-(k : ℤ))) (((t : ℂ) + γ) - x) := by
      simpa [hexp] using hasDerivAt_zpow (((1 : ℤ) - k)) (((t : ℂ) + γ) - x) (Or.inl hne0)
    have h := hz.comp t hinner
    have h2 : HasDerivAt (fun s : ℝ => ((((s : ℂ) + γ) - x) ^ (((1 : ℤ) - k))) / ((1 : ℂ) - (k : ℂ)))
        ((((1 : ℂ) - (k : ℂ)) * (((t : ℂ) + γ) - x) ^ (-(k : ℤ))) * 1 / ((1 : ℂ) - (k : ℂ))) t :=
      h.div_const ((1 : ℂ) - (k : ℂ))
    rw [mul_one] at h2
    have h3 : ((((1 : ℂ) - (k : ℂ)) * (((t : ℂ) + γ) - x) ^ (-(k : ℤ)))) / ((1 : ℂ) - (k : ℂ))
        = (((t : ℂ) + γ) - x) ^ (-(k : ℤ)) := by
      field_simp
    rw [h3] at h2; exact h2
  have hint : IntervalIntegrable (fun t : ℝ => (((t : ℂ) + γ) - x) ^ (-(k : ℤ)))
      MeasureTheory.volume a b := by
    have hcg : Continuous (fun t : ℝ => ((t : ℂ) + γ) - x) := by fun_prop
    have hfun : (fun t : ℝ => (((t : ℂ) + γ) - x) ^ (-(k : ℤ)))
         = (fun t : ℝ => ((((t : ℂ) + γ) - x) ^ k)⁻¹) := by
      funext t
      rw [zpow_neg, zpow_natCast]
    rw [hfun]
    exact ((hcg.pow k).inv₀ (fun t => pow_ne_zero k (hne t))).intervalIntegrable a b
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint]

/-- 垂直边：k≥2，原函数 `(ζ−x)^{1-k}/((1-k)·I)` 单值。 -/
theorem edge_v_zpow (x δ : ℂ) (c d : ℝ) (k : ℕ) (hk : 2 ≤ k)
    (hne : ∀ t : ℝ, ((δ + (t : ℂ) * I) - x) ≠ 0) :
    (∫ (t : ℝ) in c..d, ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ)))
      = (1 / I) * ((((δ + (d : ℂ) * I) - x) ^ (((1 : ℤ) - k))) / ((1 : ℂ) - (k : ℂ))
        - (((δ + (c : ℂ) * I) - x) ^ (((1 : ℤ) - k))) / ((1 : ℂ) - (k : ℂ))) := by
  have hc1 : ((1 : ℂ) - (k : ℂ)) ≠ 0 := by
    have h1 : (k : ℂ) ≠ 1 := by
      have : (k : ℕ) ≠ 1 := by omega
      exact_mod_cast this
    exact sub_ne_zero.mpr (Ne.symm h1)
  have hexp : ((1 : ℤ) - k) - 1 = -(k : ℤ) := by omega
  have hderiv : ∀ t ∈ Set.uIcc c d,
      HasDerivAt (fun s : ℝ => (((δ + (s : ℂ) * I) - x) ^ (((1 : ℤ) - k))) / (((1 : ℂ) - (k : ℂ)) * I))
        (((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ))) t := by
    intro t ht
    have hne0 : ((δ + (t : ℂ) * I) - x) ≠ 0 := hne t
    have hinner : HasDerivAt (fun s : ℝ => ((δ + (s : ℂ) * I) - x)) I t := by
      have h0 : HasDerivAt (fun s : ℝ => (s : ℂ)) 1 t := by
        simpa using (hasDerivAt_id t).ofReal_comp
      have h1 : HasDerivAt (fun s : ℝ => (s : ℂ) * I) I t := by
        simpa using h0.mul_const I
      simpa using (h1.const_add δ).sub_const x
    have hz : HasDerivAt (fun z : ℂ => z ^ (((1 : ℤ) - k)))
        (((1 : ℂ) - (k : ℂ)) * ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ))) ((δ + (t : ℂ) * I) - x) := by
      simpa [hexp] using hasDerivAt_zpow (((1 : ℤ) - k)) ((δ + (t : ℂ) * I) - x) (Or.inl hne0)
    have h := hz.comp t hinner
    have h2 : HasDerivAt (fun s : ℝ => (((δ + (s : ℂ) * I) - x) ^ (((1 : ℤ) - k))) / (((1 : ℂ) - (k : ℂ)) * I))
        ((((1 : ℂ) - (k : ℂ)) * ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ))) * I / (((1 : ℂ) - (k : ℂ)) * I)) t :=
      h.div_const (((1 : ℂ) - (k : ℂ)) * I)
    have h3 : ((((1 : ℂ) - (k : ℂ)) * ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ)) * I)) / (((1 : ℂ) - (k : ℂ)) * I)
        = ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ)) := by
      field_simp
    rw [h3] at h2; exact h2
  have hint : IntervalIntegrable (fun t : ℝ => ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ)))
      MeasureTheory.volume c d := by
    have hcg : Continuous (fun t : ℝ => (δ + (t : ℂ) * I) - x) := by fun_prop
    have hfun : (fun t : ℝ => ((δ + (t : ℂ) * I) - x) ^ (-(k : ℤ)))
         = (fun t : ℝ => (((δ + (t : ℂ) * I) - x) ^ k)⁻¹) := by
      funext t
      rw [zpow_neg, zpow_natCast]
    rw [hfun]
    exact ((hcg.pow k).inv₀ (fun t => pow_ne_zero k (hne t))).intervalIntegrable c d
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv hint]
  have hI0 : (I : ℂ) ≠ 0 := Complex.I_ne_zero
  field_simp

/-- **矩形上 `(ζ−x)^{-k}` 积分为零**（k≥2，原函数单值，四边相消）。
对应 Stein 书 p76：k>1 时 `∮ a_{-k}(z−z0)^{-k} dz = 0`。 -/
theorem rectangle_integral_zpow_sub_eq_zero (x z w : ℂ) (k : ℕ) (hk : 2 ≤ k)
    (hr1 : z.re < x.re) (hr2 : x.re < w.re) (hi1 : z.im < x.im) (hi2 : x.im < w.im) :
    (∫ (t : ℝ) in z.re..w.re, (((t : ℂ) + z.im * I) - x) ^ (-(k : ℤ)))
      - (∫ (t : ℝ) in z.re..w.re, (((t : ℂ) + w.im * I) - x) ^ (-(k : ℤ)))
      + I * (∫ (t : ℝ) in z.im..w.im, (((w.re : ℂ) + (t : ℂ) * I) - x) ^ (-(k : ℤ)))
      - I * (∫ (t : ℝ) in z.im..w.im, (((z.re : ℂ) + (t : ℂ) * I) - x) ^ (-(k : ℤ)))
      = 0 := by
  have hne1 : ∀ t : ℝ, (((t : ℂ) + z.im * I) - x) ≠ 0 := by
    intro t h
    have h1 : (((t : ℂ) + z.im * I) - x).im = z.im - x.im := by
      simp [Complex.add_im, Complex.sub_im, Complex.ofReal_im]
    have h3 : (((t : ℂ) + z.im * I) - x).im = 0 := by rw [h]; simp
    rw [h1] at h3
    linarith [hi1]
  have hne2 : ∀ t : ℝ, (((t : ℂ) + w.im * I) - x) ≠ 0 := by
    intro t h
    have h1 : (((t : ℂ) + w.im * I) - x).im = w.im - x.im := by
      simp [Complex.add_im, Complex.sub_im, Complex.ofReal_im]
    have h3 : (((t : ℂ) + w.im * I) - x).im = 0 := by rw [h]; simp
    rw [h1] at h3
    linarith [hi2]
  have hne3 : ∀ t : ℝ, (((w.re : ℂ) + (t : ℂ) * I) - x) ≠ 0 := by
    intro t h
    have h1 : (((w.re : ℂ) + (t : ℂ) * I) - x).re = w.re - x.re := by
      simp [Complex.add_re, Complex.sub_re, Complex.mul_re, Complex.ofReal_re, Complex.I_re, Complex.I_im]
    have h3 : (((w.re : ℂ) + (t : ℂ) * I) - x).re = 0 := by rw [h]; simp
    rw [h1] at h3
    linarith [hr2]
  have hne4 : ∀ t : ℝ, (((z.re : ℂ) + (t : ℂ) * I) - x) ≠ 0 := by
    intro t h
    have h1 : (((z.re : ℂ) + (t : ℂ) * I) - x).re = z.re - x.re := by
      simp [Complex.add_re, Complex.sub_re, Complex.mul_re, Complex.ofReal_re, Complex.I_re, Complex.I_im]
    have h3 : (((z.re : ℂ) + (t : ℂ) * I) - x).re = 0 := by rw [h]; simp
    rw [h1] at h3
    linarith [hr1]
  have hbot := edge_h_zpow x (z.im * I) z.re w.re k hk hne1
  have htop := edge_h_zpow x (w.im * I) z.re w.re k hk hne2
  have hright := edge_v_zpow x (w.re : ℂ) z.im w.im k hk hne3
  have hleft := edge_v_zpow x (z.re : ℂ) z.im w.im k hk hne4
  rw [hbot, htop, hright, hleft]
  have hImul : ∀ u : ℂ, I * ((1 / I) * u) = u := by
    intro u; rw [← mul_assoc, one_div, mul_inv_cancel₀ Complex.I_ne_zero, one_mul]
  rw [hImul, hImul]
  ring

/-- **矩形 `(ζ−c)^{-k}` 围道积分为零**（k≥2，`c` 在矩形内部）。 -/
theorem boundaryRectIntegral_zpow_sub_eq_zero (z w c : ℂ) (k : ℕ) (hk : 2 ≤ k)
    (hr1 : z.re < c.re) (hr2 : c.re < w.re) (hi1 : z.im < c.im) (hi2 : c.im < w.im) :
    boundaryRectIntegral (fun ζ => (ζ - c) ^ (-(k : ℤ))) z w = 0 := by
  simp only [boundaryRectIntegral, smul_eq_mul]
  exact rectangle_integral_zpow_sub_eq_zero c z w k hk hr1 hr2 hi1 hi2

end ComplexToolkit
