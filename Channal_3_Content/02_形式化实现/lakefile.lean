import Lake
open Lake DSL

/-!
# 复分析形式化互动教材 · Lean 4 项目

对应 Channel 2 Stream 的 S1（Statements，陈述级）与 S2（Chapters，规范证明）。
- `Statements/`：statement-first 陈述集，允许 `sorry`。
- `Chapters/`：应无 `sorry` 的规范证明（SSOT）。
- `ComplexToolkit/`：Mathlib 缺口部分的内部包（留数、辐角原理、Morera 等）。

版本策略：`lean-toolchain` 与 Mathlib commit 严格 pin；`lake-manifest.json`
由 `lake update` 首次生成，不手工编辑。升级仅在学期窗口进行。
-/

package complexAnalysisTextbook where
  leanOptions := #[
    ⟨`autoImplicit, false⟩,
    ⟨`relaxedAutoImplicit, false⟩,
    ⟨`pp.unicode.fun, true⟩
  ]

require mathlib from git
  "https://github.com/leanprover-community/mathlib4"@"v4.34.1"

/-- 教材形式化库：内部包 + 陈述集 + 规范证明。 -/
lean_lib ComplexAnalysisTextbook where
  roots := #[`ComplexToolkit, `Statements, `Chapters]

@[default_target]
lean_exe check where
  root := `Check
