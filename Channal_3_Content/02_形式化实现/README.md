# 形式化实现（Lean 4）

对应 Channel 2 Stream 的 **S1（陈述级验证）** 与 **S2（规范证明）**。

## 构建

```bash
# 首次：拉取 Mathlib 并生成 lake-manifest.json（pin 版本）
lake update
# 编译
lake build
```

> 当前工作目录尚无 Lean 工具链；`lake-manifest.json` 由 `lake update` 自动生成，
> 不入库手工维护。所有 `.lean` 产出以"未本地编译验证"状态交付，待环境就绪后统一 `lake build` 校验。

## 目录

| 目录 | 内容 | 阶段 |
|---|---|---|
| `ComplexToolkit/` | 内部包：留数、辐角原理、Morera、对数分支等 Mathlib 缺口 | S2 |
| `Statements/` | 逐章 statement-first 陈述（允许 `sorry`） | S1 |
| `Chapters/` | 逐章规范证明（应零 `sorry`） | S2 |
| `Check.lean` | 汇总自检入口（`#check` 关键陈述、`example` 回归） | S1–S2 |

## 约定

- 定理命名对齐 Mathlib；复用 `Complex.*`、`Mathlib.Analysis.Complex.*`；
- 缺口定理置于 `ComplexToolkit` 命名空间，doc-string 注明参考 PR；
- 学生填空位用自定义 `Hole` 标记，不用 `sorry`（Statement 文件除外）；
- 每个规范证明配 `example` 回归用例。