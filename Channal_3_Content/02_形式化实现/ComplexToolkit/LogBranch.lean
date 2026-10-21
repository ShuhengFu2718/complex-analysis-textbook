/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.Basic

/-!
# ComplexToolkit.LogBranch

复对数分支（**自研**；配合第 3 章对数积分与第 9 章 Gamma/Zeta）。

## 数学内容
在割裂平面 `ℂ \ (−∞, 0]` 上定义主对数 `Log`，满足 `exp (Log z) = z`
且 `Log` 全纯。给出沿线段/矩形围道的辐角变化引理。

## 状态
2026-10-09 T段：`differentiableOn_log` 已证（桥接 `Complex.differentiableAt_log`）。
2026-10-10 T段：`integral_inv_eq_two_pi_I` 经诊断为**陈述缺陷**（围道 `rectangle 0 1` 退化），
按 spec §5.1.3 异常 1 处置为「**不适用**」——**移除定理声明（不挂证明占位）**，
原陈述与 Lean 事实问题清单见文末「陈述缺陷记录」。
-/

namespace ComplexToolkit

open Complex

/-- 主对数在割裂平面 `ℂ \ (−∞,0]`（即 `Complex.slitPlane`）上全纯。
桥接 Mathlib `Complex.differentiableAt_log`（要求 `z ∈ slitPlane`）。

2026-10-09 T段修正：原定义域 `{z | 0 ≤ z.re ∨ z.im ≠ 0}` 含 `z = 0`（`0 ≤ 0` 成立），
但 `Complex.log` 在 `0` 处不可微，命题为假；按模块文档「割裂平面」修正为
`Complex.slitPlane = {z | 0 < z.re ∨ z.im ≠ 0}`。 -/
theorem differentiableOn_log :
    DifferentiableOn ℂ Complex.log Complex.slitPlane := by
  intro z hz
  exact (Complex.differentiableAt_log hz).differentiableWithinAt

/-!
## 陈述缺陷记录：`integral_inv_eq_two_pi_I`（台账终态 = 不适用）

原拟陈述（**不立**，本模块不再将其声明为定理；按 spec §5.1.3 异常 1「不挂证明占位」处置）：

```
theorem integral_inv_eq_two_pi_I :
    ComplexToolkit.boundaryRectIntegral (fun z => z⁻¹) 0 1
      = 2 * Real.pi * I
```

**Lean 事实问题清单**（供内容侧 / proof-ir 修订；2026-10-10 T 段）：

- **围道退化**：`rectangle 0 1` 的虚部上下界同为 `0`，即 `rectangle 0 1 = [0,1] × {0}`，不包围原点。
- **左端恒为 0**：`boundaryRectIntegral (fun z => z⁻¹) 0 1` 四段积分中，前两段（下/上边）为同一被积式相减抵消；后两段（左/右边）积分区间为空（`z.im..w.im = 0..0`）⇒ 恒等于 `0`。
- **可复现证据**（探针 `_attempt_tmp/probe-t-1.lean`，`lake env lean` 退出码 0）：
  - `boundaryRectIntegral (fun z => z⁻¹) 0 1 = 0`；
  - `(2 * Real.pi * I : ℂ) ≠ 0`。
- **结论**：原陈述为**假命题**（`0 ≠ 2πi`），不可证、亦不应保留证明占位。
- **修订建议（方案乙，内容侧）**：改用非退化围道（如 `boundaryRectIntegral (fun z => z⁻¹) (-1 - I) (1 + I)`），或直接桥接 `Complex.circleIntegral`（`∮_{|z|=1} z⁻¹ = 2πi`）。改陈述 = 声明签名变更 → 触发三处同步义务（spec §2.1.3.11）。
- **同型缺陷**：`Statements/Ch03.lean#logBranch_integral`、`Chapters/Ch03.lean#logBranch_integral`（同一假陈述），建议一并修订。
-/

end ComplexToolkit
