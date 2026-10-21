/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# 第 2 章　全纯性与 Cauchy–Riemann 方程 · 陈述集（S1 · statement-first）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

noncomputable section

open Complex

namespace ComplexToolkit
namespace Chapter2

/-! ## 0. 本地记号桥接 -/

/-- 局部全纯的别名（= Mathlib 的复可微）。 -/
abbrev HolomorphicAt (f : ℂ → ℂ) (z : ℂ) : Prop := DifferentiableAt ℂ f z

/-- 区域上全纯的别名（= Mathlib 的复可微 on set）。 -/
abbrev HolomorphicOn (f : ℂ → ℂ) (s : Set ℂ) : Prop := DifferentiableOn ℂ f s

/-- 实部：`realPart f z = Re (f z)`。 -/
def realPart (f : ℂ → ℂ) : ℂ → ℝ := fun z => (f z).re

/-- 虚部：`imagPart f z = Im (f z)`。 -/
def imagPart (f : ℂ → ℂ) : ℂ → ℝ := fun z => (f z).im

/-! ## 1. Cauchy–Riemann 方程的坐标无关形式 -/

/-- **Cauchy–Riemann 方程**（坐标无关形式）：
实导数 `fderiv ℝ f z` 与"乘 `i`"可交换，即它是 `ℂ`-线性的。
等价于经典坐标形式 `u_x = v_y, u_y = -v_x`（见 `CRCoordinatesAt`）。 -/
def CauchyRiemannAt (f : ℂ → ℂ) (z : ℂ) : Prop :=
  ∀ w : ℂ, fderiv ℝ f z (Complex.I * w) = Complex.I * fderiv ℝ f z w

/-- 区域上的 C-R（逐点）。 -/
def CauchyRiemannOn (f : ℂ → ℂ) (s : Set ℂ) : Prop := ∀ z ∈ s, CauchyRiemannAt f z

/-- C-R 的坐标形式（经典 `u_x = v_y, u_y = -v_x`），
用 `fderiv ℝ` 作用于 `1`（实方向 / `x`）与 `Complex.I`（虚方向 / `y`）。 -/
def CRCoordinatesAt (f : ℂ → ℂ) (z : ℂ) : Prop :=
  fderiv ℝ (realPart f) z (1 : ℂ) = fderiv ℝ (imagPart f) z Complex.I ∧
  fderiv ℝ (realPart f) z Complex.I = - fderiv ℝ (imagPart f) z (1 : ℂ)

/-! ## 2. 复极限 / 连续 -/

/-- 复可微 ⇒ 在点连续（对应 Mathlib `DifferentiableAt.continuousAt`）。 -/
theorem holomorphic_continuousAt {f : ℂ → ℂ} {z : ℂ} (h : DifferentiableAt ℂ f z) :
    ContinuousAt f z :=
  h.continuousAt

/-! ## 3. 全纯 ⇒ 实可微 -/

/-- 复可微 ⇒ 实可微（对应 Mathlib `DifferentiableAt.restrictScalars`）。 -/
theorem holomorphic_real_differentiableAt {f : ℂ → ℂ} {z : ℂ}
    (h : DifferentiableAt ℂ f z) : DifferentiableAt ℝ f z :=
  h.restrictScalars ℝ

/-- 区域版本。 -/
theorem holomorphicOn_real_differentiableOn {f : ℂ → ℂ} {s : Set ℂ}
    (h : DifferentiableOn ℂ f s) : DifferentiableOn ℝ f s :=
  fun z hz => (h z hz).restrictScalars ℝ

/-! ## 4. C-R 主定理（充分必要） -/

/-! 辅助引理：fderiv 与实/虚部投影的关系（镜像自 Chapters/Ch02.lean §2）。 -/

-- 2026-10-07 P2 镜像：与 Chapters/Ch02.lean 规范陈述一致
lemma fderiv_realPart {f : ℂ → ℂ} {z : ℂ} (hf : DifferentiableAt ℝ f z) :
    fderiv ℝ (realPart f) z = (Complex.reCLM).comp (fderiv ℝ f z) := by
  have h1 : HasFDerivAt f (fderiv ℝ f z) z := hf.hasFDerivAt
  have h2 : HasFDerivAt Complex.re Complex.reCLM (f z) := Complex.reCLM.hasFDerivAt
  have h3 : HasFDerivAt (Complex.re ∘ f) ((Complex.reCLM).comp (fderiv ℝ f z)) z :=
    h2.comp z h1
  exact h3.fderiv

-- 2026-10-07 P2 镜像：与 Chapters/Ch02.lean 规范陈述一致
lemma fderiv_imagPart {f : ℂ → ℂ} {z : ℂ} (hf : DifferentiableAt ℝ f z) :
    fderiv ℝ (imagPart f) z = (Complex.imCLM).comp (fderiv ℝ f z) := by
  have h1 : HasFDerivAt f (fderiv ℝ f z) z := hf.hasFDerivAt
  have h2 : HasFDerivAt Complex.im Complex.imCLM (f z) := Complex.imCLM.hasFDerivAt
  have h3 : HasFDerivAt (Complex.im ∘ f) ((Complex.imCLM).comp (fderiv ℝ f z)) z :=
    h2.comp z h1
  exact h3.fderiv

/-- **复可微 ⇔ 实可微 + Cauchy–Riemann 方程**（本机核心陈述）。
Mathlib 对应：`Complex.differentiableAt_iff_hasStrictFDerivAt` 一族（`CauchyRiemann.lean`）。
-- TODO: 核验 Mathlib 引理名 `Complex.differentiableAt_iff_hasStrictFDerivAt`；
--       若以要求 `fderiv ℂ f z` 的 ℂ-线性写作，应改用 `Complex.differentiableAt_iff_...`。 -/
theorem differentiableAt_iff_real_and_cauchyRiemann {f : ℂ → ℂ} {z : ℂ} :
    DifferentiableAt ℂ f z ↔ DifferentiableAt ℝ f z ∧ CauchyRiemannAt f z := by
  refine' ⟨fun h => ⟨h.restrictScalars ℝ, _⟩, fun ⟨hr, hcr⟩ => ?_⟩
  · intro w
    have key : fderiv ℝ f z = (fderiv ℂ f z).restrictScalars ℝ :=
      DifferentiableAt.fderiv_restrictScalars ℝ h
    rw [key]
    simpa using (fderiv ℂ f z).map_smul I w
  · set f'_re : ℂ →L[ℝ] ℂ := fderiv ℝ f z with hf'_re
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

/-- **C-R 逆定理**：实可微 + C-R ⇒ 复可微（定理 2.6）。 -/
theorem differentiableAt_of_real_and_cauchyRiemann {f : ℂ → ℂ} {z : ℂ}
    (hr : DifferentiableAt ℝ f z) (hcr : CauchyRiemannAt f z) :
    DifferentiableAt ℂ f z := by
  exact (differentiableAt_iff_real_and_cauchyRiemann.mpr ⟨hr, hcr⟩)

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

/-! ## 5. 运算封闭性 -/

/-- 全纯函数对加法封闭。 -/
theorem differentiableAt_add {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z) :
    DifferentiableAt ℂ (fun w => f w + g w) z :=
  hf.add hg

/-- 全纯函数对乘法封闭。 -/
theorem differentiableAt_mul {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z) :
    DifferentiableAt ℂ (fun w => f w * g w) z :=
  hf.mul hg

/-- 全纯函数的复合全纯（链式法则）。 -/
theorem differentiableAt_comp {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f (g z)) (hg : DifferentiableAt ℂ g z) :
    DifferentiableAt ℂ (fun w => f (g w)) z :=
  hf.comp z hg

/-- 全纯函数的商全纯（分母非零）。 -/
theorem differentiableAt_div {f g : ℂ → ℂ} {z : ℂ}
    (hf : DifferentiableAt ℂ f z) (hg : DifferentiableAt ℂ g z) (hz : g z ≠ 0) :
    DifferentiableAt ℂ (fun w => f w / g w) z :=
  hf.div hg hz

/-! ## 6. 示例验证 -/

/-- `z ↦ z^2` 全纯。 -/
theorem differentiable_sq : Differentiable ℂ (fun z : ℂ => z ^ 2) :=
  differentiable_id.pow 2

/-- 复指数 `exp` 全纯（整函数）。 -/
theorem differentiable_exp : Differentiable ℂ Complex.exp := by
  exact Complex.differentiable_exp

/-- `z ↦ 1/z` 在非零点全纯。 -/
theorem differentiableAt_inv {z : ℂ} (hz : z ≠ 0) :
    DifferentiableAt ℂ (fun w : ℂ => w⁻¹) z := by
  exact differentiableAt_id.inv hz

/-- 共轭 `z ↦ z̄` 处处不全纯。 -/
theorem not_differentiableAt_conj (z : ℂ) :
    ¬ DifferentiableAt ℂ (fun w : ℂ => star w) z := by
  intro h
  have ⟨_, hcr⟩ := differentiableAt_iff_real_and_cauchyRiemann.mp h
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

/-- `z ↦ |z|^2` 除原点外处处不全纯。 -/
theorem not_differentiableAt_normSq {z : ℂ} (hz : z ≠ 0) :
    ¬ DifferentiableAt ℂ (fun w : ℂ => (Complex.normSq w : ℂ)) z := by
  -- 归约：`normSq w = w * conj w = w * star w`；若 `normSq` 复可微，则 `(w*star w)/w = star w` 复可微，与 `conj` 不全纯矛盾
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

/-! ## 7. 已形式化：本章仅引入、形式化待后续章节

以下内容不在第 2 章证明（属第 5/12 章），此处仅登记陈述方向，
以注释形式保留，避免依赖不确定的 Mathlib API。

- **保角**（2.1.6）：`f` 在 `z₀` 复可导且 `deriv f z₀ ≠ 0` ⇒ `f` 在 `z₀` 保角且保定向。
  对应 Mathlib `Mathlib/Analysis/Calculus/Conformal/Basic.lean` 的 `ConformalAt`
  与 `Mathlib/Analysis/Complex/OpenMapping.lean`。-- TODO: 核验 `ConformalAt` 命名。
- **调和**（2.1.7 / 定理 2.8）：全纯函数实部、虚部调和（`Δu = 0`），即 `HarmonicOn`。
  对应 Mathlib `Mathlib/Analysis/InnerProductSpace/Harmonic.lean`（`HarmonicAt` / `HarmonicOn`）。
  -- TODO: 核验 `HarmonicOn` 命名；第 4 章 Morera 之后再补证明。
- **幂级数**（2.1.7）：全纯 ⇒ 局部可展为幂级数（`HasFPowerSeriesOnBall`），
  见 `Mathlib/Analysis/Analytic/`；严格化在第 5 章。
- **共轭调和存在性**：给定调和的 `u`，可由 C-R 解出共轭 `v`，使 `u + i v` 全纯。
  第 12 章共形映射处实现。
-/

end Chapter2
end ComplexToolkit
