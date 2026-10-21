import Mathlib
import ComplexToolkit
import Statements
import Chapters

/-!
# Check —— 教材形式化自检入口

`lean_exe check` 的根。用于 CI：编译即校验，任何 `sorry`（经 `set_option`) 视为失败。
运行：`lake exe check`。
-/

open Complex ComplexToolkit

-- S1 陈述可被解析（此处仅示例，各章 #check 由 Statements/ChN.lean 内提供）
-- 2026-10-07 勘误：`circleIntegral` 位于根命名空间（非 `Complex.` 前缀），
-- 依据 `Mathlib/MeasureTheory/Integral/CircleIntegral.lean`。
#check circleIntegral
#check Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable
#check Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable
#check Differentiable.apply_eq_apply_of_bounded
#check Differentiable.exists_const_forall_eq_of_bounded
#check Complex.norm_le_of_forall_mem_frontier_norm_le

def main : IO Unit :=
  IO.println "ComplexAnalysisTextbook: statements & proofs loaded."
