/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib

/-!
# ComplexToolkit.Mobius —— Möbius 变换与交比（第 8 章 共形映射）

标准库中尚无 Möbius 变换理论，本模块自研其**代数骨架**：

- `mobius`：分式线性变换 `z ↦ (a·z+b)/(c·z+d)`；
- `mobiusDet`：系数矩阵的行列式；
- `mobius_sub`：差的基本恒等式 `w(x) − w(y) = (ad−bc)(x−y)/((cx+d)(cy+d))`；
- `crossRatio`：交比；`crossRatio_mobius`：交比在 Möbius 变换下不变（四点完全不变量）。

**边界说明**：本模块**不**包含圆/直线的保持性、不动点分类与共圆判定——那些需要几何内容，
本章相应条目按 `blocked_declaration_absent` 登记（见 `03_步骤元数据/proof-ir/Ch08.yaml`）。
注意：`c·z+d` 允许为零（此时变换把该点送到无穷远），故本模块的陈述一律带分母非零的前提。
-/

namespace ComplexToolkit

open Complex

/-- Möbius 变换：$z \mapsto (a z+b)/(c z+d)$。 -/
noncomputable def mobius (a b c d : ℂ) (z : ℂ) : ℂ := (a * z + b) / (c * z + d)

/-- 系数矩阵的行列式 $ad-bc$。 -/
noncomputable def mobiusDet (a b c d : ℂ) : ℂ := a * d - b * c

/-- 两个 Möbius 变换之差的基本恒等式：
$w(x) − w(y) = (ad−bc)(x−y) / ((cx+d)(cy+d))$。 -/
theorem mobius_sub {a b c d x y : ℂ} (hx : c * x + d ≠ 0) (hy : c * y + d ≠ 0) :
    mobius a b c d x - mobius a b c d y
      = mobiusDet a b c d * (x - y) / ((c * x + d) * (c * y + d)) := by
  have hxy : (c * x + d) * (c * y + d) ≠ 0 := mul_ne_zero hx hy
  have h1 : (a * x + b) / (c * x + d) - (a * y + b) / (c * y + d)
      = ((a * x + b) * (c * y + d) - (a * y + b) * (c * x + d)) / ((c * x + d) * (c * y + d)) := by
    rw [div_sub_div (a * x + b) (a * y + b) hx hy]
    ring
  show (a * x + b) / (c * x + d) - (a * y + b) / (c * y + d)
      = mobiusDet a b c d * (x - y) / ((c * x + d) * (c * y + d))
  rw [h1]
  unfold mobiusDet
  ring

/-- 交比：$[z_1,z_2;z_3,z_4] = \dfrac{(z_1-z_3)(z_2-z_4)}{(z_1-z_4)(z_2-z_3)}$。 -/
noncomputable def crossRatio (z1 z2 z3 z4 : ℂ) : ℂ :=
  ((z1 - z3) * (z2 - z4)) / ((z1 - z4) * (z2 - z3))

/-- 交比在 Möbius 变换下不变（四点的完全不变量）。 -/
theorem crossRatio_mobius {a b c d z1 z2 z3 z4 : ℂ}
    (hdet : mobiusDet a b c d ≠ 0)
    (h1 : c * z1 + d ≠ 0) (h2 : c * z2 + d ≠ 0) (h3 : c * z3 + d ≠ 0) (h4 : c * z4 + d ≠ 0)
    (h13 : z1 - z3 ≠ 0) (h24 : z2 - z4 ≠ 0) (h14 : z1 - z4 ≠ 0) (h23 : z2 - z3 ≠ 0) :
    crossRatio (mobius a b c d z1) (mobius a b c d z2) (mobius a b c d z3) (mobius a b c d z4)
      = crossRatio z1 z2 z3 z4 := by
  have hd13 : (c * z1 + d) * (c * z3 + d) ≠ 0 := mul_ne_zero h1 h3
  have hd24 : (c * z2 + d) * (c * z4 + d) ≠ 0 := mul_ne_zero h2 h4
  have hd14 : (c * z1 + d) * (c * z4 + d) ≠ 0 := mul_ne_zero h1 h4
  have hd23 : (c * z2 + d) * (c * z3 + d) ≠ 0 := mul_ne_zero h2 h3
  have hn13 : mobiusDet a b c d * (z1 - z3) ≠ 0 := mul_ne_zero hdet h13
  have hn24 : mobiusDet a b c d * (z2 - z4) ≠ 0 := mul_ne_zero hdet h24
  have hn14 : mobiusDet a b c d * (z1 - z4) ≠ 0 := mul_ne_zero hdet h14
  have hn23 : mobiusDet a b c d * (z2 - z3) ≠ 0 := mul_ne_zero hdet h23
  have hw13 : mobius a b c d z1 - mobius a b c d z3 ≠ 0 := by
    rw [mobius_sub h1 h3]; exact div_ne_zero hn13 hd13
  have hw24 : mobius a b c d z2 - mobius a b c d z4 ≠ 0 := by
    rw [mobius_sub h2 h4]; exact div_ne_zero hn24 hd24
  have hw14 : mobius a b c d z1 - mobius a b c d z4 ≠ 0 := by
    rw [mobius_sub h1 h4]; exact div_ne_zero hn14 hd14
  have hw23 : mobius a b c d z2 - mobius a b c d z3 ≠ 0 := by
    rw [mobius_sub h2 h3]; exact div_ne_zero hn23 hd23
  have hden : (z1 - z4) * (z2 - z3) ≠ 0 := mul_ne_zero h14 h23
  unfold crossRatio
  apply (div_eq_iff (mul_ne_zero hw14 hw23)).2
  rw [mobius_sub h1 h3, mobius_sub h2 h4, mobius_sub h1 h4, mobius_sub h2 h3]
  field_simp

end ComplexToolkit
