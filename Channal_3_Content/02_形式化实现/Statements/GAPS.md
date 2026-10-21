# Statements · 形式化缺口决策记录（GAPS / ADR）

> 对应 Channel 2 Stream 的 S1 产出"缺口 ADR"。本文件以 **Channel 1 大纲 5.2 的 Mathlib 现状口径为准**
> （该口径与前期调研报告存在差异，已按大纲结论执行；见 Stream 待确认 Q2）。

## 决策一览

| 缺口项 | 所在章 | Mathlib 现状 | 决策 | 责任产出 |
|---|---|---|---|---|
| **留数（residue）** | Ch6 | 未合并（PR #29588 简单极点 / #39232 矩形围道） | **自研** `ComplexToolkit.SimplePole` + `RectangleResidue` | 第 6 章 |
| **辐角原理 / Rouché** | Ch6 | 未形式化 | **自研** `ComplexToolkit.ArgumentPrinciple`；证明后可获 | 第 6 章 |
| **Morera 定理** | Ch4 | 大纲口径"已有"，但调研报告称未合并 | **默认自研** `ComplexToolkit.Morera`；若 S1 在 pin 版本发现现成引理则改引用 | 第 4 章 |
| **复对数分支积分** | Ch3, Ch9 | `Complex.log` 已有，分支积分引理零散 | **自研最小补丁** `ComplexToolkit.LogBranch` | 第 3 章 |
| **Weierstrass 无穷乘积分解（复分析版）** | Ch8 | 未形式化 | **仅陈述 + 收敛性练习**（不进本轮） | 第 8 章 |
| **Riemann 映射定理** | Ch12 | PR #33505 进行中 | **仅陈述 + 可视化**（不进本轮） | 第 12 章 |
| **Möbius 变换 / 黎曼球面** | Ch1, Ch12 | 独立项目未整合 | 第 1 章仅用 `OnePoint`/球极投影陈述；完整变换留待评估 | 第 1 章 |

## 处理原则

1. **能陈述即进 S1**：所有核心定理先在 `Statements/` 给出陈述（允许 `sorry`），再决定证明深度。
2. **缺口自研仅限 ROI 高者**：Morera、留数、辐角原理三项必须自研；其余缺口降级为"陈述级 + 正文讲解"。
3. **不臆造引理名**：形式化代码中凡不确定的 Mathlib 引理，一律写 `-- TODO: 核验 <命题描述>`，待 pin 环境就绪后由 `exact?`/Loogle 补齐。
4. **statement-only 标记**：未完成证明的定理，在 `Chapters/ChN.lean` 中以注释 `-- statement-only: <理由>` 显式标注，并在正文相应位置注明"形式化待社区/自研"。
5. **版本 pin**：本决策基于 `lean-toolchain = v4.26.0`；升级窗口须重跑本 ADR 的核验项。
   > **2026-10-07 口径注记**：工程实际工具链已为 **v4.34.1**（`lean-toolchain` 与《验证报告.md》为准），本文件的 v4.26.0 为历史决策记录；各章 proof-ir 头部 `lean_toolchain` 已同步改 v4.34.1。