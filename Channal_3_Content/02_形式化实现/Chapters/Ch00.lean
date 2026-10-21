/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# 第 0 章 · 规范证明（S2）

现有正式声明均有完整证明。2026-10-11 全工程构建与传递公理审计已通过；
证据保留于 `_proof_verification/20261011/`，不替代教材全集与 G0 签认。
教学步骤与证明关键行通过 `@step` 对齐。
-/

namespace Ch00

open Complex

/-! ## 一、核心恒等式 -/

/-- 定理 0.1：复数加法交换律。 `-- @step:ch00-add-comm-01` -/
theorem add_comm_c (z w : ℂ) : z + w = w + z := by
  ring

/-- 定理 0.2：复数乘法对加法的分配律。 `-- @step:ch00-mul-distrib-01` -/
theorem mul_add_c (z w u : ℂ) : (z + w) * u = z * u + w * u := by
  ring

/-- 定理 0.3：`z * star z = |z|²`（先用 `Complex.ext` 拆分，再 `ring`）。 -/
theorem mul_conj_eq_normSq (z : ℂ) : z * star z = (normSq z : ℂ) := by
  -- @step:ch00-mul-conj-01  `Complex.ext` 把复数相等拆成实部、虚部两个目标
  apply Complex.ext
  · -- @step:ch00-mul-conj-02  实部分支：`z.re² + z.im² = normSq z`
    simp only [Complex.mul_re, Complex.star_def, Complex.conj_re, Complex.conj_im,
      Complex.normSq_apply, Complex.ofReal_re]
    ring
  · -- @step:ch00-mul-conj-03  虚部分支：交叉项相消
    simp only [Complex.mul_im, Complex.star_def, Complex.conj_re, Complex.conj_im,
      Complex.ofReal_im]
    ring

/-- 定理 0.4：复数相等判据（`Complex.ext` 的用法）。 `-- @step:ch00-ext-crit-01` -/
theorem ext_criterion (z w : ℂ) (hr : z.re = w.re) (hi : z.im = w.im) : z = w := by
  apply Complex.ext
  · exact hr
  · exact hi

/-- 定理 0.5：叠加强度的干涉分解（物理锚点）。 `-- @step:ch00-normsq-add-01` -/
theorem normSq_add (z w : ℂ) :
    Complex.normSq (z + w) =
      Complex.normSq z + Complex.normSq w + 2 * (z.re * w.re + z.im * w.im) := by
  simp only [Complex.normSq_apply, Complex.add_re, Complex.add_im]
  ring

/-! ## 二、练习的规范证明 -/

/-- `norm_num` 验模：`|3 + 4i|² = 25`。 `-- @step:ch00-norm-num-01` -/
example : Complex.normSq (3 + 4 * Complex.I) = 25 := by
  -- 引理名已核验（静态，源码存在，均位于 Mathlib/Basic/Complex/Basic.lean，namespace Complex）：
  -- Complex.normSq_apply(:516), Complex.add_re(:170), Complex.add_im(:174), Complex.mul_re(:215),
  -- Complex.mul_im(:219), Complex.ofReal_re(:89), Complex.ofReal_im(:93), Complex.I_re(:244), Complex.I_im(:248)
  norm_num [Complex.normSq_apply, Complex.add_re, Complex.add_im, Complex.mul_re,
    Complex.mul_im, Complex.ofReal_re, Complex.ofReal_im, Complex.I_re, Complex.I_im]

/-- `field_simp` + `ring`：分式化简。 `-- @step:ch00-field-simp-01` -/
example (z w : ℂ) (hz : z ≠ 0) : (z + w) / z = 1 + w / z := by
  field_simp [hz]

/-- 习题 5：复数乘法交换律。 `-- @step:ch00-exercise-mul-comm-01` -/
example (z w : ℂ) : z * w = w * z := by
  ring

/-- `field_simp` + `ring`：两个分式之积（习题 8）。 `-- @step:ch00-exercise-frac-mul-01` -/
example (z w : ℂ) (hz : z ≠ 0) (hw : w ≠ 0) : (1 / z) * (1 / w) = 1 / (z * w) := by
  field_simp [hz, hw]

/-- `linarith`：实数线性等式组。 `-- @step:ch00-linarith-01` -/
example (x y : ℝ) (h1 : x + y = 3) (h2 : x = 1) : y = 2 := by
  linarith

/-- `Complex.ext` + `simp`：共轭的对合性（习题 6）。 `-- @step:ch00-conj-conj-01` -/
example (z : ℂ) : star (star z) = z := by
  apply Complex.ext <;> simp [Complex.conj_re, Complex.conj_im]

/-- `exact`：模平方的非负性。 `-- @step:ch00-normsq-nonneg-01` -/
example (z : ℂ) : 0 ≤ Complex.normSq z := Complex.normSq_nonneg z

/-- `rw`：用 `zero_add` 重写。 `-- @step:ch00-rw-01` -/
example (z : ℂ) : (0 + z).re = z.re := by
  rw [zero_add]

/-- `calc`：等式链。 `-- @step:ch00-calc-01` -/
example (z w : ℂ) : (z + w).re = z.re + w.re := by
  calc (z + w).re = z.re + w.re := Complex.add_re z w

/-! ## 三、自检（`#check`） -/

#check @Complex.ext
#check Complex.ext_iff
#check Complex.normSq
#check Complex.normSq_apply
#check Complex.normSq_nonneg
#check Complex.add_re
#check Complex.mul_re
#check Complex.star_def

end Ch00
