/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.HarmonicConformal
import Statements.Ch02

/-!
 # Chapters/Ch02 —— 第 2 章　全纯性与 Cauchy–Riemann 方程（S2 · 规范证明）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch02

open Complex
open ComplexToolkit.Chapter2

/-! ## 1. 复可微 ⇒ 连续 / 实可微 -/

-- @step:ch02-holomorphic-ctd-01 直接桥接 Mathlib：复可微 ⇒ 连续
/-- 复可微 ⇒ 在点连续（Mathlib: `DifferentiableAt.continuousAt`）。 -/
theorem holomorphic_continuousAt {f : ℂ → ℂ} {z : ℂ} (h : DifferentiableAt ℂ f z) :
    ContinuousAt f z :=
  h.continuousAt

-- @step:ch02-holomorphic-real-diff-01 用 restrictScalars 把 ℂ-可微降为 ℝ-可微
/-- 复可微 ⇒ 实可微（Mathlib: `DifferentiableAt.restrictScalars`）。 -/
theorem holomorphic_real_differentiableAt {f : ℂ → ℂ} {z : ℂ}
    (h : DifferentiableAt ℂ f z) : DifferentiableAt ℝ f z :=
  h.restrictScalars ℝ

-- @step:ch02-holomorphicOn-real-diffOn-01 逐点应用 restrictScalars
/-- 区域版本。 -/
theorem holomorphicOn_real_differentiableOn {f : ℂ → ℂ} {s : Set ℂ}
    (h : DifferentiableOn ℂ f s) : DifferentiableOn ℝ f s :=
  fun z hz => (h z hz).restrictScalars ℝ

/-! ## 2. C-R 主定理（等价性） -/

/-! 辅助引理：fderiv 与实/虚部投影的关系。
    `realPart f = re ∘ f`，故 `fderiv ℝ (realPart f) z = reClm ∘ fderiv ℝ f z`。
    D-04 静态核验：Mathlib 实名为 `Complex.reCLM` / `Complex.imCLM`
    （`Mathlib/Analysis/Complex/Basic.lean`，注意大小写 CLM，非 `reClm`）；
    复合用 `fderiv_comp`（`Mathlib/Analysis/Calculus/FDeriv/Comp.lean`），
    `ContinuousLinearMap.comp_fderiv` 本 pin 不存在（最近为 `ContinuousLinearEquiv.comp_fderiv`）。 -/
-- @step:ch02-fderiv-real-01 实部是 reClm 与 f 的复合，用链式法则导出 fderiv 关系（锚位待回填后核对）
-- 2026-10-07 P2 修复：恢复真实陈述（原结论为 `True` 占位；对应 yaml `ch02-fderiv-real-01`
--   「fderiv ℝ (realPart f) z = reCLM ∘ fderiv ℝ f z」，Mathlib 实名 `Complex.reCLM`，
--   复合用 `ContinuousLinearMap.comp`；证明体保持占位 `sorry`）
lemma fderiv_realPart {f : ℂ → ℂ} {z : ℂ} (hf : DifferentiableAt ℝ f z) :
    fderiv ℝ (realPart f) z = (Complex.reCLM).comp (fderiv ℝ f z) := by
  have h1 : HasFDerivAt f (fderiv ℝ f z) z := hf.hasFDerivAt
  have h2 : HasFDerivAt Complex.re Complex.reCLM (f z) := Complex.reCLM.hasFDerivAt
  have h3 : HasFDerivAt (Complex.re ∘ f) ((Complex.reCLM).comp (fderiv ℝ f z)) z :=
    h2.comp z h1
  exact h3.fderiv

/-! 虚部类似：`imagPart f = im ∘ f`，`fderiv ℝ (imagPart f) z = imCLM ∘ fderiv ℝ f z`。 -/
-- @step:ch02-fderiv-imag-01 虚部是 imClm 与 f 的复合，同上（锚位待回填后核对）
-- 2026-10-07 P2 修复：恢复真实陈述（原结论为 `True` 占位；对应 yaml `ch02-fderiv-imag-01`，
--   Mathlib 实名 `Complex.imCLM`；证明体保持占位 `sorry`）
lemma fderiv_imagPart {f : ℂ → ℂ} {z : ℂ} (hf : DifferentiableAt ℝ f z) :
    fderiv ℝ (imagPart f) z = (Complex.imCLM).comp (fderiv ℝ f z) := by
  have h1 : HasFDerivAt f (fderiv ℝ f z) z := hf.hasFDerivAt
  have h2 : HasFDerivAt Complex.im Complex.imCLM (f z) := Complex.imCLM.hasFDerivAt
  have h3 : HasFDerivAt (Complex.im ∘ f) ((Complex.imCLM).comp (fderiv ℝ f z)) z :=
    h2.comp z h1
  exact h3.fderiv

/-- **复可微 ⇔ 实可微 + Cauchy–Riemann 方程**（本机核心陈述）。
 Mathlib 对应：`Complex.differentiableAt_iff_hasStrictFDerivAt` 一族（`CauchyRiemann.lean`）。
 D-04 核验结论（静态）：本仓 pin 的 Mathlib（lean-toolchain v4.34.1）**不存在**
 `Complex.differentiableAt_iff_hasStrictFDerivAt`，亦无 `Mathlib/Analysis/Complex/CauchyRiemann.lean`；
 最近候选（均非「复可微 ⇔ 实可微 + ℂ-线性 fderiv」的等价刻画）：
 `differentiableAt_iff_restrictScalars`（`Mathlib/Analysis/Calculus/FDeriv/RestrictScalars.lean`，
 语义为 restrictScalars 的 iff）、`Complex.differentiable_re / differentiable_im / differentiable_conj`
 与 `DifferentiableAt.real_of_complex`（`Mathlib/Analysis/Complex/RealDeriv.lean`，单向蕴含，
 全名以编译为准）。等价刻画需自证，或升级 Mathlib 后回填。 -/
-- @step:ch02-diff-iff-real-cr-01 桥接 Mathlib 复可微 ⇔ ℂ-线性 fderiv 的等价定理，再展开 ℂ-线性为 C-R（锚位待回填后核对）
theorem differentiableAt_iff_real_and_cauchyRiemann {f : ℂ → ℂ} {z : ℂ} :
    DifferentiableAt ℂ f z ↔ DifferentiableAt ℝ f z ∧ CauchyRiemannAt f z := by
  refine' ⟨fun h => ⟨h.restrictScalars ℝ, _⟩, fun ⟨hr, hcr⟩ => ?_⟩
  · -- 前向: ℂ-可微 ⇒ C-R
    intro w
    have key : fderiv ℝ f z = (fderiv ℂ f z).restrictScalars ℝ :=
      DifferentiableAt.fderiv_restrictScalars ℝ h
    rw [key]
    simpa using (fderiv ℂ f z).map_smul I w
  · -- 反向: ℝ-可微 + C-R ⇒ ℂ-可微
    set f'_re : ℂ →L[ℝ] ℂ := fderiv ℝ f z with hf'_re
    have hlin : ∀ (c : ℂ) (w : ℂ), f'_re (c * w) = c * f'_re w := by
      intro c w
      have hre : ∀ (r : ℝ) (x : ℂ), f'_re (r • x) = r • f'_re x :=
        fun r x => f'_re.map_smul r x
      have hI : ∀ (x : ℂ), f'_re (I * x) = I * f'_re x := hcr
      have decomp : c * w = (c.re : ℝ) • w + (c.im : ℝ) • (I * w) := by
        apply Complex.ext <;> simp [Complex.add_re, Complex.add_im, Complex.mul_re, Complex.mul_im] <;> ring
      rw [decomp, f'_re.map_add, hre c.re w, hre c.im (I * w), hI w]
      apply Complex.ext <;> simp [Complex.add_re, Complex.add_im] <;> ring
    let f'_clm : ℂ →L[ℂ] ℂ :=
      { toFun := f'_re
        map_add' := f'_re.map_add
        map_smul' := fun c w => hlin c w }
    have hfd' : HasFDerivAt f f'_clm z :=
      hasFDerivAt_of_restrictScalars ℝ hr.hasFDerivAt rfl
    exact hfd'.differentiableAt


/-- **C-R 逆定理**：实可微 + C-R ⇒ 复可微（定理 2.6）。
 依赖说明：桥接行调用 `differentiableAt_iff_real_and_cauchyRiemann.mpr`，
 该主定理当前为 `sorry`（待回填）——本定理证明体本身零 `sorry`，主定理回填后即全绿。 -/
theorem differentiableAt_of_real_and_cauchyRiemann {f : ℂ → ℂ} {z : ℂ}
    (hr : DifferentiableAt ℝ f z) (hcr : CauchyRiemannAt f z) :
    DifferentiableAt ℂ f z := by
  -- @step:ch02-diff-of-real-cr-01 由等价定理的反向直接得
  exact (differentiableAt_iff_real_and_cauchyRiemann.mpr ⟨hr, hcr⟩)

-- @step:ch02-cr-coords-01 把 C-R 作用于 1 与 I 两个基向量，读出 u_x/u_y/v_x/v_y 的关系（锚位待回填后核对）
/-- 坐标无关 C-R ⇒ 经典坐标形式 `u_x = v_y, u_y = -v_x`。 -/
theorem cauchyRiemann_coordinates {f : ℂ → ℂ} {z : ℂ}
    (hr : DifferentiableAt ℝ f z) (h : ComplexToolkit.Chapter2.CauchyRiemannAt f z) :
    ComplexToolkit.Chapter2.CRCoordinatesAt f z := by
  have h1 : (fderiv ℝ f z) I = I * (fderiv ℝ f z) 1 := by simpa using h 1
  simp only [ComplexToolkit.Chapter2.CRCoordinatesAt]
  rw [ComplexToolkit.Chapter2.fderiv_realPart hr, ComplexToolkit.Chapter2.fderiv_imagPart hr]
  constructor
  · have hi : ((fderiv ℝ f z) I).im = ((fderiv ℝ f z) 1).re := by
      rw [h1]
      simp [Complex.mul_re, Complex.mul_im]
    exact hi.symm
  · have hre : ((fderiv ℝ f z) I).re = -((fderiv ℝ f z) 1).im := by
      rw [h1]
      simp [Complex.mul_re, Complex.mul_im]
    exact hre

/-! ## 3. 运算封闭性 -/

-- @step:ch02-diff-add-01 Mathlib 已有 `DifferentiableAt.add`
/-- 全纯函数对加法封闭。 -/
theorem differentiableAt_add {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z) :
    DifferentiableAt ℂ (fun w => f w + g w) z :=
  hf.add hg

-- @step:ch02-diff-mul-01 Mathlib 已有 `DifferentiableAt.mul`
/-- 全纯函数对乘法封闭。 -/
theorem differentiableAt_mul {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z) :
    DifferentiableAt ℂ (fun w => f w * g w) z :=
  hf.mul hg

-- @step:ch02-diff-comp-01 Mathlib 已有 `DifferentiableAt.comp`
/-- 全纯函数的复合全纯（链式法则）。 -/
theorem differentiableAt_comp {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f (g z)) (hg : DifferentiableAt ℂ g z) :
    DifferentiableAt ℂ (fun w => f (g w)) z :=
  hf.comp z hg

-- @step:ch02-diff-div-01 Mathlib 已有 `DifferentiableAt.div`
/-- 全纯函数的商全纯（分母非零）。 -/
theorem differentiableAt_div {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z) (hz : g z ≠ 0) :
    DifferentiableAt ℂ (fun w => f w / g w) z :=
  hf.div hg hz

/-! ## 4. 示例验证 -/

-- @step:ch02-diff-sq-01 由幂函数可微性得
/-- `z ↦ z^2` 全纯。 -/
theorem differentiable_sq : Differentiable ℂ (fun z : ℂ => z ^ 2) :=
  differentiable_id.pow 2

-- @step:ch02-diff-exp-01 Mathlib 已有 `differentiable_exp`
/-- 复指数 `exp` 全纯（整函数）。 -/
theorem differentiable_exp : Differentiable ℂ Complex.exp := by
  exact Complex.differentiable_exp

-- @step:ch02-diff-inv-01 Mathlib 已有 `differentiableAt_inv`
/-- `z ↦ 1/z` 在非零点全纯。 -/
theorem differentiableAt_inv {z : ℂ} (hz : z ≠ 0) :
    DifferentiableAt ℂ (fun w : ℂ => w⁻¹) z := by
  exact differentiableAt_id.inv hz

-- @step:ch02-not-diff-conj-01 fderiv conj 不满足 ℂ-线性，导出矛盾（原异名 not-diff-star-01 已废弃，A-01）
/-- 共轭 `z ↦ z̄` 处处不全纯。 -/
theorem not_differentiableAt_conj (z : ℂ) :
    ¬ DifferentiableAt ℂ (fun w : ℂ => star w) z := by
  intro h
  have ⟨_, hcr⟩ := (differentiableAt_iff_real_and_cauchyRiemann.mp h)
  -- 共轭作为实线性映射的 CLM
  let starCLM : ℂ →L[ℝ] ℂ :=
    { toFun := star
      map_add' := by intro x y; apply Complex.ext <;> simp [Complex.add_re, Complex.add_im]
      map_smul' := by intro r x; apply Complex.ext <;> simp [Complex.mul_re, Complex.mul_im] }
  have hfd : fderiv ℝ (fun w : ℂ => star w) z = starCLM :=
    starCLM.hasFDerivAt.fderiv
  simp only [CauchyRiemannAt] at hcr
  rw [hfd] at hcr
  have h1 := hcr 1
  simp [starCLM, Complex.ext_iff] at h1
  <;> norm_num at h1

-- @step:ch02-not-diff-normSq-01 normSq 的 fderiv 是实值，不满足 ℂ-线性
/-- `z ↦ |z|^2` 除原点外处处不全纯。 -/
theorem not_differentiableAt_normSq {z : ℂ} (hz : z ≠ 0) :
    ¬ DifferentiableAt ℂ (fun w : ℂ => (Complex.normSq w : ℂ)) z := by
  -- 归约：`normSq w = w * star w`；若复可微则 `star` 复可微，与 `conj` 不全纯矛盾
  intro h
  have h_eq : (fun w : ℂ => (Complex.normSq w : ℂ)) =ᶠ[nhds z] (fun w => w * star w) := by
    filter_upwards with w
    rw [← Complex.mul_conj]
    rfl
  have h2 : DifferentiableAt ℂ (fun w : ℂ => w * star w) z :=
    h.congr_of_eventuallyEq h_eq.symm
  have h3 : DifferentiableAt ℂ (fun w : ℂ => (w * star w) / w) z :=
    h2.div differentiableAt_id hz
  have h4 : DifferentiableAt ℂ (fun w : ℂ => star w) z := by
    refine h3.congr_of_eventuallyEq ?_
    filter_upwards [Metric.ball_mem_nhds z (norm_pos_iff.mpr hz)] with w hw
    have hw' : w ≠ 0 := by
      intro hw0; rw [hw0] at hw; simp at hw
    rw [mul_comm w (star w), mul_div_assoc, div_self hw', mul_one]
  exact not_differentiableAt_conj z h4

/-! ## 5. 保角、保定向与调和性

以下声明覆盖正文保角和调和性结论；本轮补证既保留 ConformalAt，
也保留正 Jacobian 与实际尺度因子，不以反全纯保角代替保定向。
-/

theorem amplitwist_conformal {f : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hn : deriv f z ≠ 0) :
    ConformalAt f z ∧
      (0 < (fderiv ℝ f z 1).re * (fderiv ℝ f z I).im -
        (fderiv ℝ f z I).re * (fderiv ℝ f z 1).im) ∧
      (∀ w : ℂ, ‖fderiv ℝ f z w‖ = ‖deriv f z‖ * ‖w‖) := by
  -- @step:ch02-amplitwist-conformal-01
  exact ComplexToolkit.amplitwist_conformal hf hn

theorem holomorphic_real_imag_harmonic {f : ℂ → ℂ} {Ω : Set ℂ}
    (hΩ : IsOpen Ω) (hf : DifferentiableOn ℂ f Ω) :
    InnerProductSpace.HarmonicOnNhd (fun z => (f z).re) Ω ∧
      InnerProductSpace.HarmonicOnNhd (fun z => (f z).im) Ω := by
  exact ComplexToolkit.holomorphic_real_imag_harmonic hΩ hf

end Ch02
