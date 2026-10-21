/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# 第 0 章 · 陈述集（S1 · statement-first）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch00Statement

open Complex

/-! ## 一、本章核心恒等式（statement-first） -/

/-- 定理 0.1（复数加法交换律）。 `-- @step:ch00-add-comm-01` -/
theorem add_comm_c (z w : ℂ) : z + w = w + z := by ring

/-- 定理 0.2（复数乘法对加法的分配律）。 `-- @step:ch00-mul-distrib-01` -/
theorem mul_add_c (z w u : ℂ) : (z + w) * u = z * u + w * u := by ring

/-- 定理 0.3（共轭与模平方）：`z * conj z = |z|²`。
    `-- @step:ch00-mul-conj-01` -/
theorem mul_conj_eq_normSq (z : ℂ) : z * star z = (normSq z : ℂ) := by
  exact Complex.mul_conj z

/-- 定理 0.4（复数相等判据，`Complex.ext` 的用法）。 `-- @step:ch00-ext-crit-01` -/
theorem ext_criterion (z w : ℂ) (hr : z.re = w.re) (hi : z.im = w.im) : z = w := by
  exact Complex.ext hr hi

/-- 定理 0.5（叠加强度的干涉分解，物理锚点）：
    `|z+w|² = |z|² + |w|² + 2(Re z Re w + Im z Im w)`。
    `-- @step:ch00-normsq-add-01` -/
-- 2026-10-07 P2 对齐：与 Chapters 规范陈述一致（normSq 显式限定为 Complex.normSq）
theorem normSq_add (z w : ℂ) :
    Complex.normSq (z + w) = Complex.normSq z + Complex.normSq w + 2 * (z.re * w.re + z.im * w.im) := by
  simp [Complex.normSq, Complex.add_re, Complex.add_im]
  ring

/-! ## 二、可本地验证的练习（`example`，无需 `sorry`） -/

/-- `ring`：复数加法交换律。 `-- @step:ch00-add-comm-01` -/
example (z w : ℂ) : z + w = w + z := by ring

/-- `ring`：复数乘法对加法的分配律。 `-- @step:ch00-mul-distrib-01` -/
example (z w u : ℂ) : (z + w) * u = z * u + w * u := by ring

/-- `Complex.ext` + `simp`：共轭的对合性 `conj (conj z) = z`。
    `-- @step:ch00-conj-conj-01` -/
example (z : ℂ) : star (star z) = z := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im]

/-- `norm_num` 验模：`|3 + 4i|² = 25`。 `-- @step:ch00-norm-num-01` -/
example : normSq (3 + 4 * I) = 25 := by
  -- TODO: 核验 Mathlib 引理名（normSq_apply / re / im 各版本可能略有差异）
  norm_num [normSq_apply, add_re, add_im, mul_re, mul_im,
    ofReal_re, ofReal_im, I_re, I_im]

/-- `field_simp` + `ring`：分式化简 `(z+w)/z = 1 + w/z`（`z ≠ 0`）。
    `-- @step:ch00-field-simp-01` -/
example (z w : ℂ) (hz : z ≠ 0) : (z + w) / z = 1 + w / z := by
  field_simp [hz]

/-- `field_simp` + `ring`：`(1/z) * (1/w) = 1/(z*w)`（`z,w ≠ 0`）。 -/
example (z w : ℂ) (hz : z ≠ 0) (hw : w ≠ 0) : (1 / z) * (1 / w) = 1 / (z * w) := by
  field_simp [hz, hw]

/-- `linarith`：实数线性等式组。 `-- @step:ch00-linarith-01` -/
example (x y : ℝ) (h1 : x + y = 3) (h2 : x = 1) : y = 2 := by linarith

/-- `rw`：用 `zero_add` 重写目标的一部分。 `-- @step:ch00-rw-01` -/
example (z : ℂ) : (0 + z).re = z.re := by rw [zero_add]

/-- `calc`：等式链。 `-- @step:ch00-calc-01` -/
example (z w : ℂ) : (z + w).re = z.re + w.re := by
  calc (z + w).re = z.re + w.re := Complex.add_re z w

/-- `exact`：模平方的非负性。 `-- @step:ch00-normsq-nonneg-01` -/
example (z : ℂ) : 0 ≤ normSq z := Complex.normSq_nonneg z

end Ch00Statement
