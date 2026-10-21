# 第 2 章 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写（结构与 Ch04 试点范本同构）。
>
> **版本**：v1.0 · **日期**：2026-10-06
>
> **上游**：`Channal_3_Content\01_教材正文\Ch02_全纯性与Cauchy-Riemann方程.qmd` ／ `02_形式化实现\Statements\Ch02.lean` ／ `02_形式化实现\Chapters\Ch02.lean` ／ `03_步骤元数据\proof-ir\Ch02.yaml`
>
> **章属性**：核心层 · 非 `lean-optional` · 层深 L1–L4（受就绪度收缩：已桥接 9 条全开；待回填 6 条 L1–L2，L3 限"填引理名"型；仅陈述 3 项 L1，见 §1 总表）· step id 前缀 `ch02-`
>
> **术语口径**：层名一律 L1–L4。qmd §2.5 的"B 层 / C 层"为旧口径（原"B 层"，=L2；原"C 层"，=L3/L4），本篇统一按 L1–L4 表述；qmd §2.5.2 关卡已于 2026-10-07 重编号为 2-1–2-9（原 C1–C3，R-03 闭环）。`Ch02.yaml` 的 `difficulty` 字段取值 `L1/L2/L3`，实为难度标注（R-01），**不是**交互层，本篇不将其用作层深。

---

## 1. 内容清单与教学方式总表

历史就绪度判定（2026-10-07，非当前验收）依据 `Chapters/Ch02.lean`（本章无 `ComplexToolkit.Hole`，故无 statement-only 条目）：

- **已桥接**（证明完整、零 `sorry`）＝ holomorphic_continuousAt、holomorphic_real_differentiableAt、holomorphicOn_real_differentiableOn、differentiableAt_add / mul / comp / div、differentiable_sq，共 9 条；另有 differentiableAt_of_real_and_cauchyRiemann 机械上零 `sorry`（判已桥接），但其桥接行依赖同为 `sorry` 的 C-R 主定理，本篇标注"已桥接（依赖待回填主定理）"（§6 问题 6）；
<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
- **待回填**（含 `sorry`）＝ differentiableAt_iff_real_and_cauchyRiemann（C-R 主定理）、cauchyRiemann_coordinates（连同辅助引理 fderiv_realPart / fderiv_imagPart 两处 `sorry`）、differentiable_exp、differentiableAt_inv、not_differentiableAt_conj、not_differentiableAt_normSq，共 6 条（另含 2 条辅助引理）；
- **仅陈述（正文级）**＝ 保角/amplitwist（2.1.6；已入 yaml 为 statement-only 条目 `ch02-amplitwist-conformal`，2026-10-07 R-02 补录，设计卡 §2.11）、定理 2.8 实虚部调和（2.1.7）、幂级数预告（2.1.7）：Statements/Chapters 仅以注释登记陈述方向，形式化延后至第 4/5/12 章。

| 载体（qmd/lean） | 名称 | 类型 | 教学方式 | 层深（裁剪后） | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| 定义 2.1 + 2.1.1 段 | 复极限 | T1 | M1（辅 M7） | L1 | — | 知识卡片自测 |
| 命题 2.2 | 极限的分量刻画（拆分原则） | T1/T2（命题） | M1+M3 | L1 | 仅陈述（无 proof-ir 条目） | 填空 2.1–2.3 的前置读法 |
| 定义 2.3 | 复导数 | T1 | M2+M1（辅 M7） | L1 | Lean：`DifferentiableAt ℂ f z` | 例 2.2 反派实验 |
| 定义 2.4 | 全纯 / 整函数 | T1 | M1+M7 | L1 | Lean：`Differentiable ℂ f`（别名 `HolomorphicOn`） | 知识卡片自测 |
| 定理 2.5（必要性方向）＋ 命题 2.7 | Cauchy–Riemann 方程（核心推导） | T2 | M2+M3（辅 M1） | L1–L2（L3 出"填引理名"型，标注待回填） | 待回填（对应 C-R 主定理） | 填空 2.1–2.3〔L1〕；2.5.2 关卡 2-2（读代码预备） |
| 定理 2.6 | C-R 的逆定理 | T2 | M2+M3 | L1–L4 | 已桥接（依赖待回填主定理） | 2.5.2 关卡 2-3 |
| 填空 2.4 / 2.1.3 末段 | 复可微 ⇒ 连续 | T2 | M2+M3 | L1–L4 | 已桥接 | 填空 2.4〔L1〕；2.5.1 填空 B1〔L2〕 |
| 2.1.6 | 全纯 = 局部 amplitwist：保角 + 保定向 | T2/T9 | M1（辅 M7） | L1–L2（填空 2.5〔L2〕对 L1 折叠兜底；L3/L4 缓开） | 仅陈述（yaml 条目 `ch02-amplitwist-conformal`，设计卡 §2.11；`ConformalAt` 形式化第 12 章展开） | 填空 2.5〔L2〕 |
| 定理 2.8 | 全纯函数的实虚部调和 | T2/T5 | M2+M5 | L1 | 仅陈述（`HarmonicOn` 延后，第 4 章 Morera 后补） | 物理锚点、例 2.3 |
| 2.1.7 末段 | 幂级数预告 | T1（概念引入） | M1 | L1 | 仅陈述（第 5 章展开） | — |
| yaml 形式化条目 ×9（已桥接） | 连续 / 实可微（点、区域）/ 逆定理 / 四则与链式封闭 / z² | T2（形式化侧） | M3+M6（辅 M4） | L1–L4 | 已桥接 | 2.5.1 填空 B1；关卡 2-1、2-3；正式关卡 2-4～2-9 已于 2026-10-07 收录（R-03 扩关） |
| yaml 形式化条目 ×6（待回填） | C-R 主定理 / 坐标形式 / exp / 1/z / z̄ / \|z\|² | T2（形式化侧） | M3+M6 | L1–L2；L3 限"填引理名"型（exp、inv、主定理；均标注"规范证明待回填"） | 待回填 | 关卡 2-2（读代码预备） |
| 例 2.1–2.5 | 计算（z²）/ 辨析（z̄）/ 物理应用（调和造全纯）/ 综合 ×2（C-R 反推、1/z） | T4 | M4 | L1 | — | 同型习题：Q1/Q2、Q10/Q15、Q17、Q16、Q7 |
| 物理锚点 2.4 | 二维静电场 / 稳态温度场 / 平面流 | T5 | M5（辅 M1） | L1 | — | 可复用结论 2 条（见 §5 B3 行） |
| 知识卡片（模块 2.2） | 11 术语 + 三条铁律 | T8 | M7 | L1 | — | 中英符号三列自测 |
| 习题 Q1–Q22 | 9 计算 / 7 概念 / 4 物理 / 2 形式化 | T6 | M4（自主练习） | L1；Q21 至 L2、Q22 至 L3 预备 | — | Q21 ↔ 2.5.1；Q22 ↔ 关卡 2-2 |
| 形式化深化 2.5 | L2 Verbose Lean 填空 ＋ L3 正式关卡 2-1–2-9（2026-10-07 由 C1–C3 重编号并扩关） | T7 | M6（辅 M4） | L2 ＋ L3 | 混合（逐条见 §2 各卡） | 填空 B1；关卡 2-1–2-9 |
| 知识地图（2.7 mermaid） | 本章概念拓扑 | T9/T10 | M1/M7 | L1 | — | 招牌动画候选：z̄ 差商方向依赖 `e^{-2iθ}` 方向盘 |

> 覆盖核对：qmd 全部定义（2.1/2.3/2.4）、命题（2.2/2.7）、定理（2.5/2.6/2.8）、例题（2.1–2.5）、物理锚点（1）、习题（Q1–Q22）、知识卡片（11＋铁律 3）、形式化深化（2.5.1/2.5.2）、知识地图均已入表，无遗漏。yaml 全部 16 条定理条目与其 18 个 step id 均入 §2 各卡（2026-10-07 R-02 补录 `ch02-amplitwist-conformal`，设计卡 §2.11）。正文填空 2.1–2.5 已于 2026-10-07 改绑 yaml 实名（R-08 闭环，映射表见 §6 历史记录）。

---

## 2. 逐定理教学设计卡

每卡四块：定位（yaml 定理 id / steps 完整 id / 就绪度）→ 步骤序列（对齐 T2 卡 S1–S7）→ 四层规格与预期结果（统一 `exit_check` 四层形态，总纲 §3.3；L1 判据文字保留 yaml 原文）→ L1 自足性 checklist（汇总见 §3）。合并卡内每条定理条目的四层预期结果与 step id 逐一给出。

### 2.1 复可微 ⇒ 连续

yaml 条目 `ch02-holomorphic-continuousAt` · step：`ch02-holomorphic-ctd-01 直接桥接 Mathlib（library-bridge）` · 就绪度：**已桥接**（`DifferentiableAt.continuousAt`）· qmd 对应：填空 2.4〔L1〕（代数变形证明）、命题 2.7 的连续性分支、2.5.1 填空 B1〔L2〕

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 2.1.3 起手之问："复可导这么强的条件，会不会顺手把连续性也给了？"（填空 2.4 的动机） |
| S2 直观预演 | 差商有极限 ⇒ f(z₀+h)−f(z₀)＝差商×h：有界量×无穷小量＝无穷小量；图像：像点位移被 h 压缩 |
| S3 陈述精读 | 条件清单：在点 `DifferentiableAt ℂ f z`（开集内一点即可）；对照知识卡片"复可导 ⇒ 连续，反之不然" |
| S4 骨架通读 | 一步路线图（＝ step intent）：Mathlib 已把"赋范域上可微 ⇒ 连续"收进 `DifferentiableAt` 类的 `continuousAt` 字段；纸笔对应即填空 2.4 的变形论证 |
| S5 填空参与 | 填空 2.4〔L1〕（前因子有极限故有界、h→0 ⇒ 乘积 → **0**）；2.5.1 填空 B1〔L2〕（候选词中选 `h.continuousAt`） |
| S6 例题巩固 | 习题 Q11（判断"全纯函数一定连续"并说明）；例 2.2 反衬（z̄ 在 0 不复可导但显然连续——反向不成立） |
| S7 选学深化 | L2 句型 → L3 `exact h.continuousAt` → L4 一般赋范域版本 |

**四层规格与预期结果**：

| 层 | 规格 | 预期结果（统一 exit_check 形态） |
|---|---|---|
| L1 | 选择题：『"复可微 ⇒ 连续"在形式化中如何达成？』✓ 直接桥接 Mathlib 引理 `DifferentiableAt.continuousAt`；✗ 试图用 ε-δ 定义手动展开（绕路）；✗ 误以为需要先证明实可微（＝ yaml distractors） | 能说明为何可微性比连续性更强，并写出对应的 Mathlib 引理名（＝ yaml `exit_check.L1` 原判据）＋ 填空 2.4 补全正确 |
| L2 | 句型填空（2.5.1 填空 B1）：『由 Mathlib 引理 `DifferentiableAt.continuousAt` 直接得』（＝ yaml layers.L2） | B1 填对，且能说出该引理适用于任意赋范域（衔接 Q21） |
| L3 | 关卡：`exact h.continuousAt`（＝ yaml layers.L3；可由 yaml 骨架生成，qmd 2.5.2 未收录） | 编译通过，且能说出 `DifferentiableAt` 类自带 `continuousAt` 字段 |
| L4 | 一般形式：陈述并证明赋范域上"可微 ⇒ 连续"（＝ yaml layers.L4） | 零 `sorry`、零 `Hole`、命名不与 Mathlib 冲突 |

**L1 自足性 checklist**：✓ 正文填空 2.4 覆盖 step（无孤儿）· ✓ intent 可纯文字讲 · ✓ `exit_check.L1` 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.2 复可微 ⇒ 实可微（点版 / 区域版，合并卡）

yaml 条目 `ch02-holomorphic-real-differentiableAt`（step `ch02-holomorphic-real-diff-01 restrictScalars 降标量域（library-bridge）`）与 `ch02-holomorphicOn-real-differentiableOn`（step `ch02-holomorphicOn-real-diffOn-01 逐点应用（library-bridge）`，deps 指向点版）· 就绪度：两条均**已桥接** · qmd 对应：2.1.3"沿实方向/虚方向取同一极限"段、命题 2.7 的实可微分支、铁律 1

**步骤序列**：S1 "把 ℂ 看成 ℝ²，复可导的函数是实可微的吗？" → S2 图像：ℂ-线性映射自然是 ℝ-线性映射，旋转–伸缩的实矩阵就是 Jacobian；复条件更强在"所有方向共用同一复乘子" → S3 条件清单：同一点；区域版对每点逐点成立；对照知识卡片铁律 1（复可导 ≠ 实可微，前者强）→ S4 路线图：restrictScalars 把 ℂ 视为 ℝ-代数，`fderiv` 不变 ⇒ 实可微；区域版 `DifferentiableOn` 逐点定义，逐点引用点版 → S5 L1 选择题 ×2（点版/区域版各一，见下表）→ S6 习题 Q10（一句话：为什么复可导比实可微强——反向不成立的例子 z̄）→ S7 L2 句型 → L3 → L4（刻画 fderiv 关系）。

**四层规格与预期结果**：

| 定理 | 层 | 规格 | 预期结果 |
|---|---|---|---|
| 点版 | L1 | 选择题：『复可微与实可微的关系？』✓ 由 restrictScalars 把 ℂ-可微降为 ℝ-可微；✗ 误以为复可微与实可微是独立概念；✗ 试图用 C-R 方程推导（循环）（＝ yaml distractors） | 能区分 ℂ-可微与 ℝ-可微，并说明前者更强（＝ yaml `exit_check.L1`） |
| 点版 | L2 | 『由 restrictScalars 把 ℂ-可微降为 ℝ-可微』（＝ yaml layers.L2） | 能补全句式并指出 fderiv 前后是同一个线性映射 |
| 点版 | L3 | `exact h.restrictScalars ℝ`（＝ yaml layers.L3） | 编译通过 |
| 点版 | L4 | 证明"ℂ-可微 ⇒ ℝ-可微"并刻画 fderiv 的关系（＝ yaml layers.L4） | 零 `sorry`、命名不冲突 |
| 区域版 | L1 | 选择题：『区域版如何证明？』✓ 逐点应用 restrictScalars；✗ 试图用集合论的全局论证（不需要）（＝ yaml distractors） | 能说明区域版本与点版本的证明是逐点对应的（＝ yaml `exit_check.L1`） |
| 区域版 | L2 | 『对每个 z ∈ s 由 h z hz 得实可微』（＝ yaml layers.L2） | 能补全句式 |
| 区域版 | L3 | `exact fun z hz => (h z hz).restrictScalars ℝ`（＝ yaml layers.L3） | 编译通过 |
| 区域版 | L4 | 独立证明 `DifferentiableOn` 的 restrictScalars 版本（＝ yaml layers.L4） | 零 `sorry`、命名不冲突 |

**L1 自足性 checklist**：✓ 2.1.3 段的实/虚方向差商计算覆盖两条 step 的数学内容 · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.3 C-R 主定理：复可微 ⇔ 实可微 + C-R

yaml 条目 `ch02-differentiableAt-iff-real-and-cauchyRiemann` · step：`ch02-diff-iff-real-cr-01 桥接复可微 ⇔ ℂ-线性 fderiv 等价定理（library-bridge）` · 就绪度：**待回填**（骨架 `sorry`；Mathlib 对应 `Analysis/Complex/CauchyRiemann.lean` 系，引理名 `Complex.differentiableAt_iff_hasStrictFDerivAt` 在 Statements/Chapters 均标 TODO 核验）· qmd 对应：**定理 2.5 必要性方向（本章核心推导）**、命题 2.7、填空 2.1–2.3〔L1〕（纸笔主线，qmd 侧 step id 见 §6 映射表）

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问 1："复可导到底要求什么？"（qmd 2.0） |
| S2 直观预演 | amplitwist 预告：所有方向共用同一旋转–伸缩 ⇔ fderiv 是 ℂ-线性的；反派实验（z̄ 的差商＝e^{-2iθ} 只依赖方向）演示"一般会失败" |
| S3 陈述精读 | 条件清单：主定理是**等价**——正向"复可微 ⇒ 实可微 + C-R"仅要求复可微；反向"实可微 + C-R ⇒ 复可微"要求全微分存在（纸笔版定理 2.6 用一阶偏导连续保证）；辨析"偏导存在"与"实可微"的差距 |
| S4 骨架通读 | 双线路线图：纸笔线（填空 2.1–2.3：沿 h＝Δx 与 h＝iΔy 取差商 → 比较实虚部 → 得 C-R）；形式化线（step `-01`：桥接 Mathlib"复可微 ⇔ fderiv ℂ-线性"等价定理，ℂ-线性即 C-R 的坐标无关形式） |
| S5 填空参与 | 填空 2.1〔L1〕（实方向极限＝u_x+iv_x）；填空 2.2〔L1〕（虚方向极限＝v_y−iu_y）；填空 2.3〔L1〕（实虚部分别相等得 u_x＝v_y、u_y＝−v_x）；另设 L1 选择题（形式化判据，见下表） |
| S6 例题巩固 | 例 2.1（z²：差商与 C-R 双向验证）；习题 Q5（x+2iy：求 C-R 成立的点集——C-R 是逐点条件） |
| S7 选学深化 | L2 句型 → L3"填引理名"型（标注待回填）→ L4 缓开 |

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『形式化证明为什么绕开 ε-δ 直接展开？』✓ 桥接 Mathlib"复可微 ⇔ fderiv 的 ℂ-线性"等价定理；✗ 试图从 ε-δ 定义直接展开（极繁琐）；✗ 把 ℂ-线性当作 ℝ-线性处理（＝ yaml distractors） | 能复述 C-R 主定理的充分必要两个方向（＝ yaml `exit_check.L1`）＋ 纸笔证据：填空 2.1–2.3 全对，能不看 Lean 复述"沿两个方向取差商、比较实虚部"的推导链 |
| L2 | 句型填空：『由 Mathlib 定理，复可微等价于 fderiv 的 ℂ-线性，即 C-R』（＝ yaml layers.L2） | 能补全句式，并说出"ℂ-线性"与"乘 i 可交换"是同一回事（衔接卡 2.4） |
| L3 | "填引理名"型：给出骨架至 `sorry` 行，填 `Complex.differentiableAt_iff_hasStrictFDerivAt`（**标注：规范证明待回填；引理名待核验**，见 §6 历史记录口径 8） | 填行独立编译即计入；正式 L3 待回填后重开 |
| L4 | 缓开（待回填）；预告提示链：①复可微给出实可微 ②fderiv 的 ℂ-线性 ⇔ C-R ③反向由线性近似拼接 | — |

**L1 自足性 checklist**：✓ 填空 2.1–2.3 覆盖纸笔线、2.5.2 关卡 2-2 注释覆盖形式化线（无孤儿；qmd 填空 2.1–2.3 已于 2026-10-07 改绑 yaml 实名，R-08 闭环）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.4 C-R 的坐标形式（实可微 + CauchyRiemannAt ⇒ CRCoordinatesAt）

yaml 条目 `ch02-cauchyRiemann-coordinates` · steps：`ch02-fderiv-real-01 实部投影引理（lemma-derivation）` → `ch02-fderiv-imag-01 虚部投影引理（lemma-derivation）` → `ch02-cr-coords-01 在 1 与 I 上读出坐标形式（algebraic-manipulation，deps 指向前两条）` · 就绪度：**待回填**（定理与两条辅助引理均为 `sorry`）· qmd 对应：2.5.2 关卡 2-2、习题 Q22

**步骤序列**：S1 "CauchyRiemannAt 的'乘 i 可交换'定义怎么变成教科书上的 u_x＝v_y、u_y＝−v_x？" → S2 图像：I·w 就是把 w 转 90°；C-R 说"先转 90° 再求导＝求导后乘 i"，在 1（x 方向）与 I（y 方向）两个基方向上读表 → S3 条件清单：实可微（`fderiv ℝ` 存在）为前提；对照 `Statements/Ch02.lean` 中 `CRCoordinatesAt` 的两条等式定义 → S4 路线图（＝三步 intent）：realPart f＝re∘f 用链式法则得 fderiv＝reClm∘fderiv → imagPart 同理 → 把 C-R 作用于 1 与 I，用 I·(a+b·I)＝−b+a·I 读出 u_x、u_y、v_x、v_y 关系 → S5 L1 选择题＋Q22（用 reCLM/imCLM 改写四偏导形式，指出链式法则在哪一步进场）→ S6 例 2.1 / 例 2.5 的偏导计算回指（四偏导的真实读数）→ S7 L2 句型 → L3 缓开（读代码预告）→ L4 缓开。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『坐标无关 C-R 如何化为 u_x＝v_y、u_y＝−v_x？』✓ 把 C-R 作用于 1 与 I 两个基向量，取实虚部；✗ 混淆 I·(a+b·I) 的实虚部符号；✗ 忘记取负号（u_y＝−v_x 而非 u_y＝v_x）（＝ yaml distractors） | 能独立从 fderiv(I·w)＝I·fderiv(w) 推导 u_x＝v_y 与 u_y＝−v_x（＝ yaml `exit_check.L1`） |
| L2 | 句型填空：『把 C-R 作用于 1 与 I，取实虚部即得经典形式』（＝ yaml layers.L2） | 能补全句式，并说明两条辅助引理（实/虚部投影）由链式法则而来 |
| L3 | 缓开（定理骨架与辅助引理 `fderiv_realPart`/`fderiv_imagPart` 均待回填；可开"读代码"型：给规范行问数学含义，不计入 L3 达成） | — |
| L4 | 缓开（待回填；预告：从零证明坐标无关 C-R 等价于坐标形式） | — |

**L1 自足性 checklist**：✓ 关卡 2-2 的定义注释＋Q22 覆盖三步路线 · ✓ intent 可讲（投影引理的纸笔对应：u＝Re∘f 的偏导读法）· ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.5 C-R 逆定理：实可微 + C-R ⇒ 复可微

yaml 条目 `ch02-differentiableAt-of-real-and-cauchyRiemann` · step：`ch02-diff-of-real-cr-01 由主定理反向直接推出（direct-inference，deps 指向主定理 step）` · 就绪度：**已桥接（依赖待回填主定理）**（证明体零 `sorry`，桥接行调用 `differentiableAt_iff_real_and_cauchyRiemann.mpr`）· qmd 对应：定理 2.6、2.5.2 关卡 2-3、习题 Q12/Q16

**步骤序列**：S1 "C-R 是必要条件；加上什么就充分？" → S2 图像：实可微给出线性近似，C-R 把实线性近似升级为复线性（同一个旋转–伸缩乘子）→ S3 条件清单：`DifferentiableAt ℝ`（全微分存在，不只是偏导存在）＋ `CauchyRiemannAt`；对照纸笔版定理 2.6 的"一阶偏导连续"技术条件 → S4 路线图（＝ step intent）：主定理是等价，反向即 `.mpr ⟨hr, hcr⟩`，无需重新论证 → S5 L1 选择题（正反方向区分）→ S6 Q12（判断：处处满足 C-R 的 ℝ-**可微**函数一定全纯——真；辨析条件是"实可微"不是"偏导存在"）＋ Q16（纸笔证明定理 2.6，写清 o(\|h\|) 来源）→ S7 L2 句型 → L3 关卡 → L4 独立证明。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『C-R 逆定理在形式化中如何得到？』✓ 由 C-R 主定理的反向（`.mpr`）直接推出；✗ 试图重新用 fderiv 论证（冗余）（＝ yaml distractors） | 能区分 C-R 主定理的正反两个方向（＝ yaml `exit_check.L1`）＋ 能写出纸笔版逆定理需要"一阶偏导连续"的原因 |
| L2 | 句型填空：『由 C-R 主定理的反向，实可微 + C-R ⇒ 复可微』（＝ yaml layers.L2） | 能补全句式并指认 ⟨hr, hcr⟩ 两个组件 |
| L3 | 关卡（qmd 2.5.2 关卡 2-3 同型）：填 `exact differentiableAt_iff_real_and_cauchyRiemann.mpr ⟨hr, hcr⟩`（＝ yaml layers.L3；题面注记主定理规范证明待回填） | 编译通过；类型改写遇阻时按题面指示记录（对应 proof-ir distractors） |
| L4 | 独立证明 C-R 逆定理（用 fderiv 的 ℂ-线性构造复可微；＝ yaml layers.L4） | 零 `sorry`、零 `Hole`、命名不与 Mathlib 冲突 |

**L1 自足性 checklist**：✓ 定理 2.6 段的证明思路覆盖 step 路线 · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.6 运算封闭性四条（加法 / 乘法 / 复合 / 除法，合并卡）

yaml 条目 `ch02-differentiableAt-add`（step `ch02-diff-add-01`）、`ch02-differentiableAt-mul`（step `ch02-diff-mul-01`）、`ch02-differentiableAt-comp`（step `ch02-diff-comp-01`）、`ch02-differentiableAt-div`（step `ch02-diff-div-01`）· 四条均 `library-bridge` · 就绪度：全部**已桥接** · qmd 对应：2.1.5(a) 末段"复导数满足与实导数相同的线性、乘法、除法、链式法则"、2.5.2 关卡 2-1（加法）、习题 Q13

**步骤序列**：S1 "全纯函数在 +、×、∘、÷ 下封闭吗？" → S2 amplitwist 图像：复合＝旋转角相加、伸缩率相乘；除法的"分母非零"对应 1/z 只在 ℂ∖{0} 全纯 → S3 条件清单（逐条）：除法需 g z ≠ 0；复合需 f 在 **g z** 处可微（类型细节，对应 yaml distractor"忘记指定 z 参数导致类型错误"）→ S4 路线图：四条均为 Mathlib 桥接（一步）；纸笔对应＝四则与链式法则逐条 → S5 L1 选择/匹配 ×4（见下表）→ S6 Q13（fg 全纯＋乘积法则，差商与 C-R 两种证法）＋ 例 2.5（1/z 可用除法或 C-R）→ S7 L2 句型 → L3 四连关卡 → L4 一般封闭性。

**四层规格与预期结果**（逐条定理）：

| 定理 | 层 | 规格 | 预期结果 |
|---|---|---|---|
| add | L1 | 选择题：『和的全纯性怎么来？』✓ `hf.add hg` 桥接 Mathlib；✗ 手动用导数加法法则展开（不必要）（＝ yaml distractors） | 能说明全纯函数对加法封闭（＝ yaml `exit_check.L1`） |
| add | L2/L3/L4 | 『由 Mathlib 引理 `DifferentiableAt.add` 得』／`exact hf.add hg`／一般加法封闭性 | 句式补全／编译通过／零 `sorry`（＝ yaml layers.L2/L3/L4） |
| mul | L1 | 选择题：『积的全纯性怎么来？』✓ `hf.mul hg`（Leibniz 法则）；✗ 手动展开乘积的导数（不必要） | 能说明全纯函数对乘法封闭（＝ yaml `exit_check.L1`） |
| mul | L2/L3/L4 | 『由 Mathlib 引理 `DifferentiableAt.mul` 得』／`exact hf.mul hg`／一般乘法封闭性 | 句式补全／编译通过／零 `sorry`（＝ yaml layers.L2/L3/L4） |
| comp | L1 | 选择题：『复合的全纯性怎么来？』✓ `hf.comp z hg`（f 在 g z 处可微）；✗ 忘记指定 z 参数导致类型错误 | 能说明全纯函数的复合仍是全纯的（＝ yaml `exit_check.L1`） |
| comp | L2/L3/L4 | 『由 Mathlib 引理 `DifferentiableAt.comp` 得』／`exact hf.comp z hg`／一般链式法则 | 句式补全／编译通过／零 `sorry`（＝ yaml layers.L2/L3/L4） |
| div | L1 | 选择题：『商的全纯性怎么来？』✓ `hf.div hg hz`（分母非零）；✗ 忘记检查分母非零条件 | 能说明全纯函数在分母非零处对除法封闭（＝ yaml `exit_check.L1`） |
| div | L2/L3/L4 | 『由 Mathlib 引理 `DifferentiableAt.div` 得』／`exact hf.div hg hz`／一般除法封闭性 | 句式补全／编译通过／零 `sorry`（＝ yaml layers.L2/L3/L4） |

**L1 自足性 checklist**：✓ 2.1.5(a) 末段＋Q13 覆盖四条路线（无孤儿）· ✓ 四条 intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行（"复合的 amplitwist 是 amplitwist 的复合"一句串联）。**通过**。

### 2.7 例题形式化侧：z² 全纯

yaml 条目 `ch02-differentiable-sq` · step：`ch02-diff-sq-01 恒等可微＋幂封闭（library-bridge）` · 就绪度：**已桥接**（`differentiable_id.pow 2`）· qmd 对应：例 2.1、2.1.2 的 z² 差商实验、习题 Q1–Q3

**步骤序列**：S1 "第一个'命令行检验'对象：z² 全纯吗？" → S2 平方映射图像（辐角加倍）＋例 2.3 的还原（x²−y²+2ixy＝z²，调和实部造出的正是它）→ S3 陈述精读：`Differentiable ℂ (fun z => z^2)`——**全局**可微（对比 1/z 的逐点条件）→ S4 路线图（＝ step intent）：`differentiable_id` ＋ 幂运算封闭 → S5 L1 选择题＋纸笔 C-R 全过程（例 2.1）→ S6 例 2.1／Q1／Q2／Q3（z³−2z、(z+1)²、差商定义算 zⁿ）→ S7 L2 句型 → L3 → L4 一般 zⁿ。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『z² 的全纯性在形式化中怎么来？』✓ 恒等函数可微＋幂运算封闭（`differentiable_id.pow 2`）；✗ 手动用导数定义展开（不必要）（＝ yaml distractors） | 能说明 z² 是全纯函数（＝ yaml `exit_check.L1`）——操作化：纸笔证据为例 2.1 的四偏导计算（u_x＝2x＝v_y、u_y＝−2y＝−v_x）与 f′＝2z |
| L2 | 句型填空：『恒等函数可微，幂运算封闭』（＝ yaml layers.L2） | 能补全句式并对应到 Q3 的差商计算 f′(z)＝2z |
| L3 | `exact differentiable_id.pow 2`（＝ yaml layers.L3） | 编译通过 |
| L4 | 证明一般幂函数 zⁿ 全纯（＝ yaml layers.L4） | 零 `sorry`、命名不与 Mathlib 冲突 |

**L1 自足性 checklist**：✓ 例 2.1＋2.1.2 差商实验覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.8 例题形式化侧：e^z 与 1/z（合并卡）

yaml 条目 `ch02-differentiable-exp`（step `ch02-diff-exp-01 直接引用 differentiable_exp（library-bridge）`）、`ch02-differentiableAt-inv`（step `ch02-diff-inv-01 直接引用 differentiableAt_inv（library-bridge）`）· 就绪度：两条均**待回填**（Chapters 证明体 `sorry`；引理本身 Mathlib 现成）· qmd 对应：2.1.5(b)/(c)、例 2.5、习题 Q4/Q6/Q7

**步骤序列**：S1 "e^z 与 1/z 的全纯性怎么判？" → S2 图像：e^z 的 C-R 读法（u＝e^x cos y、v＝e^x sin y 逐项对上）；1/z 的极坐标图像（模取倒数、辐角变号）→ S3 条件清单：exp 在全平面（**整函数**）；inv 需 z ≠ 0（对照 yaml distractor"忘记检查分母非零"的家族性易错）→ S4 路线图：两者均为 Mathlib 引理直引；纸笔对应＝2.1.5(b)/(c) 的 C-R 验证与例 2.5 的完整计算 → S5 L1 选择 ×2＋纸笔：Q4（e^{2z} 的 C-R 与 f′＝2e^{2z}）、Q7（补全例 2.5 的四偏导中间步骤）→ S6 例 2.5／Q6（1/(z−i) 的全纯区域）→ S7 L2 句型 → L3"填引理名"型（标注待回填）→ L4 缓开。

**四层规格与预期结果**（逐条定理）：

| 定理 | 层 | 规格 | 预期结果 |
|---|---|---|---|
| exp | L1 | 选择题：『exp 的全纯性在形式化中怎么来？』✓ 引用 Mathlib 引理 `differentiable_exp`；✗ 试图用级数展开证明（绕路，第 5 章才形式化）（＝ yaml distractors） | 能说明 exp 是整函数（＝ yaml `exit_check.L1`）——操作化：纸笔证据为 2.1.5(b) 的 C-R 验证（u_x＝e^x cos y＝v_y、u_y＝−e^x sin y＝−v_x）与 (e^z)′＝e^z |
| exp | L2 | 『由 Mathlib 引理 `differentiable_exp` 得』（＝ yaml layers.L2） | 能补全句式 |
| exp | L3 | "填引理名"型：`exact differentiable_exp`（＝ yaml layers.L3；**标注：规范证明待回填**——填行本身独立编译） | 填行编译通过即计入；正式 L3 待回填后重开 |
| exp | L4 | 缓开（yaml layers.L4 指向幂级数证明，第 5 章展开后开） | — |
| inv | L1 | 选择题：『1/z 在非零点的可微性怎么来？』✓ `differentiableAt_inv hz`；✗ 试图用商法则（需要 exp 与 log，绕路）（＝ yaml distractors） | 能说明 1/z 在非零点全纯（＝ yaml `exit_check.L1`）——操作化：纸笔证据为例 2.5／Q7 的 C-R 推导与 f′＝−1/z² |
| inv | L2 | 『由 Mathlib 引理 `differentiableAt_inv` 得』（＝ yaml layers.L2） | 能补全句式并指出 hz : z ≠ 0 是必需参数 |
| inv | L3 | "填引理名"型：`exact differentiableAt_inv hz`（＝ yaml layers.L3；**标注：规范证明待回填**） | 填行编译通过即计入 |
| inv | L4 | 缓开（"用导数定义证明 1/z"待回填后开） | — |

**L1 自足性 checklist**：✓ 2.1.5(b)/(c)＋例 2.5 覆盖两条 step 的数学内容 · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.9 反例对：z̄ 与 |z|²（合并卡）

yaml 条目 `ch02-not-differentiableAt-conj`（step `ch02-not-diff-conj-01 fderiv conj 不满足 ℂ-线性（contradiction）`；**lean `@step` 注释用异名，见 §6 映射表**）、`ch02-not-differentiableAt-normSq`（step `ch02-not-diff-normSq-01 fderiv normSq 是实值不满足 ℂ-线性（contradiction）`，deps 均指向实可微 step）· 就绪度：两条均**待回填** · qmd 对应：2.1.2 反派段、例 2.2、2.1.5(d)/(e)、习题 Q5/Q8/Q15

**步骤序列**：S1 "反派主角 z̄ 与 |z|²：形式化如何说'不'？" → S2 图像：z̄ 是"镜像翻转"（保角但**反**定向，差商 e^{-2iθ} 只依赖方向）；|z|² 的碗形曲面仅在原点各向同性 → S3 条件清单：conj **处处**不复可导；normSq **仅在 z＝0** 复可导（导数 0）——反例要精确到失效点集 → S4 路线图（反证，＝两条 step intent）：若复可微则 fderiv 须 ℂ-线性 → conj：fderiv(I·1)＝−I ≠ I＝I·fderiv(1)，矛盾 → normSq：fderiv 是实值，ℂ-线性要求 2·Im z＝I·2·Re z ⇒ Re z＝Im z＝0，故 z ≠ 0 时矛盾 → S5 L1 选择 ×2＋纸笔：例 2.2（方向依赖计算）、2.1.5(d)/(e) 的 C-R 失配、Q8（z²z̄ 的全纯点集）→ S6 Q15（\overline{f(\bar z)} 全纯而 f(\bar z) 一般不全纯）→ S7 L2 句型 → L3 缓开 → L4 缓开。

**四层规格与预期结果**（逐条定理）：

| 定理 | 层 | 规格 | 预期结果 |
|---|---|---|---|
| conj | L1 | 选择题：『形式化证"z̄ 不全纯"的主线判据是？』✓ fderiv conj 不满足 ℂ-线性（fderiv(I·1)＝−I ≠ I）；✗ 误以为共轭在实轴上可微意味着复可微；✗ 直接用 C-R 坐标形式验证（在当前形式化状态下绕路——坐标定理本身待回填）（＝ yaml distractors） | 能说明共轭不满足 C-R 方程，故不全纯（＝ yaml `exit_check.L1`）——操作化：纸笔证据为例 2.2 的 e^{-2iθ} 方向依赖与 2.1.5(d) 的 u_x＝1 ≠ −1＝v_y |
| conj | L2 | 『fderiv conj 不满足 ℂ-线性，故复可微不成立』（＝ yaml layers.L2） | 能补全句式并复述 w＝1 处的矛盾计算 |
| conj | L3 | 缓开（yaml layers.L3 片段引用了该定理不存在的假设 hcr，骨架待回填，登记 §6-7；可预告"读代码"型题） | — |
| conj | L4 | 缓开（待回填） | — |
| normSq | L1 | 选择题：『为什么 |z|² 仅在原点复可导？』✓ fderiv 是实值，ℂ-线性要求 2·Im z＝I·2·Re z ⇒ Re z＝Im z＝0；✗ 误以为 \|z\|² 在实轴上可微意味着复可微；✗ 只用 C-R 第一式 u_x＝2x≠0＝v_y（只排除 x≠0，漏掉虚方向）（＝ yaml distractors） | 能说明 \|z\|² 不满足 C-R 方程（除原点外）（＝ yaml `exit_check.L1`）——操作化：纸笔证据为 2.1.5(e)（u_x＝2x、u_y＝2y、v_x＝v_y＝0 ⇒ 仅原点） |
| normSq | L2 | 『fderiv 是实值不满足 ℂ-线性』（＝ yaml layers.L2） | 能补全句式并说明为什么两个方向都要检查 |
| normSq | L3 | 缓开（同 conj；骨架待回填） | — |
| normSq | L4 | 缓开（待回填） | — |

**L1 自足性 checklist**：✓ 2.1.2 反派段＋例 2.2＋2.1.5(d)/(e) 覆盖两条 step · ✓ intent 可讲（fderiv 判据的纸笔对应即方向依赖差商）· ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.10 无 proof-ir 条目的正文定理（命题 2.2 / 2.1.6 保角 / 定理 2.8，精简卡）

三条正文条目在 `Ch02.yaml` 无对应定理条目，`Chapters/Ch02.lean` 仅以注释登记陈述方向（就绪度：**仅陈述**）→ 层深收缩为 L1（总纲 §1.4"仅陈述"行）。

**步骤序列（合并）**：命题 2.2——S1 "复极限怎么判？"→ S2 max{|\mathrm{Re} w|,|\mathrm{Im} w|} ≤ \|w\| ≤ |\mathrm{Re} w|+|\mathrm{Im} w| 的夹逼图 → S5 分量读法（填空 2.1–2.3 的前置）；2.1.6——S1 "全纯的几何面貌是什么？"→ S2 f′(z₀)＝\|f′(z₀)\|e^{iφ} 把 h＝re^{iθ} 映为 r\|f′(z₀)\|e^{i(θ+φ)}（伸缩与旋转均与 θ 无关）→ S5 填空 2.5〔L2〕折叠兜底＋Q14；定理 2.8——S1 "全纯和 Laplace 方程有什么关系？"→ S2 等势线/等温线图像（物理锚点 2.4）→ S5 二阶 C-R 推导＋例 2.3。

**四层规格与预期结果**（逐条）：

| 条目 | 层 | 预期结果 |
|---|---|---|
| 命题 2.2（分量刻画） | L1 | 给定 lim_{z→z₀} f(z)＝L 的 ε-δ 陈述，能写出实、虚两条分量极限等式，并用夹逼不等式说明等价性（复述＋写出） |
| 命题 2.2 | L2–L4 | 缓开＋理由：无 proof-ir 条目，形式化未立项（复极限定义本身未入 Statements） |
| 2.1.6 保角/amplitwist | L1 | 给定 f′(z₀)＝\|f′(z₀)\|e^{iφ}≠0，能说明 h↦f′(z₀)h 把方向 θ 映为 θ+φ、长度乘 \|f′(z₀)\|且均与 θ 无关，从而判断"保角＋保定向"；能举 f′(z₀)＝0 时保角失效例（z² 在 0，Q14） |
| 2.1.6 保角/amplitwist | L2 | 填空 2.5〔L2〕：补全 arg 因子相消论证（arg(f′h₁)−arg(f′h₂)＝arg h₁−arg h₂，与 arg f′(z₀) 无关）；对 L1 学生折叠兜底（细则 §1.6） |
| 2.1.6 保角/amplitwist | L3–L4 | 缓开＋理由：`ConformalAt` 命名待核验，第 12 章共形映射展开 |
| 定理 2.8（实虚部调和） | L1 | 能由 C-R 二阶推导 Δu＝u_xx+u_yy＝v_yx−v_xy＝0（指出"混合偏导可交换"在哪一步进场），并对 e^z 的 u＝e^x cos y 计算验证（Q18）；能指认 u 与 v 互为共轭调和函数 |
| 定理 2.8 | L2–L4 | 缓开＋理由：`HarmonicOn` 形式化延后（第 4 章 Morera 之后补），无 proof-ir 条目 |

**L1 自足性 checklist**：✓ 三条条目的正文叙述完整（无 Lean 步骤故无孤儿问题）· ✓ 纸笔推导完整 · ✓ L1 预期纸笔可达成 · ✓ 术语合规 · ✓ 可复述（调和推导链三步）。**通过**。

### 2.11 保角映射的形式化条目（amplitwist，2026-10-07 R-02 补卡）

`ch02-amplitwist-conformal`（`amplitwist_conformal`，statement-only）· step：`ch02-amplitwist-conformal-01（statement-only）` · 就绪度：**仅陈述**（Mathlib `DifferentiableAt.conformalAt` 静态核验存在、全名待编译核验；形式化第 12 章展开）→ 层深 L1–L2，L3/L4 缓开 · qmd 对应：2.1.6、填空 2.5〔L2〕（qmd 锚 `<!-- step id: ch02-amplitwist-conformal-01 -->`）· 与 §2.10 的分工：纸笔论证（伸缩旋转图像、命题 2.2 等合并内容）在 §2.10，本卡承接其 yaml 条目与四层规格。

**步骤序列（精简）**：S1 "全纯映射在什么意义上'保形状'？"（amplitwist＝旋转 amplitude ＋伸缩 twist）→ S2 图像：f′(z₀) = |f′(z₀)|·e^{iφ} ≠ 0 把 h = re^{iθ} 映为 r|f′(z₀)|·e^{i(θ+φ)}，伸缩与旋转均与 θ 无关 → S3 条件清单：f 复可导且 f′(z₀) ≠ 0 → S4 路线图（＝ step intent）：纸笔对应填空 2.5 的 arg 因子相消论证 → S5 L1 选择题（判断"保角＋保定向"；干扰项 = yaml distractor"f′(z₀) = 0 时仍保角"——z² 在 0 处反例，Q14）→ S6 填空 2.5〔L2〕（arg 因子相消，对 L1 学生折叠兜底）→ S7 回归预告：第 12 章共形映射。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 给定 f′(z₀) = |f′(z₀)|·e^{iφ} ≠ 0，说明 h ↦ f′(z₀)h 把方向 θ 映为 θ+φ、长度乘 |f′(z₀)| 且均与 θ 无关；干扰项 = yaml distractor"f′(z₀) = 0 时仍保角" | 能判断『保角＋保定向』并举 f′(z₀) = 0 时保角失效例（z² 在 0，Q14）（= yaml exit_check.L1） |
| L2 | 补全填空 2.5 的 arg 因子相消论证：arg(f′(z₀)h₁) − arg(f′(z₀)h₂) = arg h₁ − arg h₂，与 arg f′(z₀) 无关 | 能独立完成填空 2.5〔L2〕（= yaml exit_check.L2） |
| L3 | 缓开 + 理由：statement-only（`ConformalAt` 形式化第 12 章立项） | — |
| L4 | 缓开 + 理由：同上 | — |

**L1 自足性 checklist**：✓ 2.1.6 正文叙述＋填空 2.5 覆盖（无孤儿）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

---

## 3. L1 自足性验证记录（章级汇总）

| 单元 | 正文载体（无孤儿步骤） | 逐步 intent 可讲 | exit_check.L1 纸笔可达成 | 术语合规 | 可复述证明链 | 结论 |
|---|---|---|---|---|---|---|
| 复可微⇒连续 | ✓ 填空 2.4＋2.5.1 ＝ step ctd-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ⇒实可微（点） | ✓ 2.1.3 实/虚方向差商段 ＝ step real-diff-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ⇒实可微（区域） | ✓ 同上（逐点）＝ step diffOn-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| C-R 主定理 | ✓ 填空 2.1–2.3（纸笔线）＋关卡 2-2 注释（形式化线）＝ step diff-iff-real-cr-01 | ✓ | ✓ | ✓ | ✓ | **通过**（qmd 填空 2.1–2.3 已于 2026-10-07 改绑 yaml 实名，R-08 闭环） |
| C-R 坐标形式 | ✓ 关卡 2-2＋Q22 ＝ steps fderiv-real-01 / fderiv-imag-01 / cr-coords-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| C-R 逆定理 | ✓ 定理 2.6 证明思路段＋关卡 2-3 ＝ step diff-of-real-cr-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| 加法封闭 | ✓ 2.1.5(a)＋Q13 ＝ step diff-add-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| 乘法封闭 | ✓ 同上 ＝ step diff-mul-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| 复合封闭 | ✓ 同上（链式法则句）＝ step diff-comp-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| 除法封闭 | ✓ 同上＋例 2.5 ＝ step diff-div-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| z² 全纯 | ✓ 例 2.1＋2.1.2 差商实验 ＝ step diff-sq-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| exp 整函数 | ✓ 2.1.5(b) ＝ step diff-exp-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| 1/z 全纯 | ✓ 2.1.5(c)＋例 2.5 ＝ step diff-inv-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| z̄ 不全纯 | ✓ 2.1.2 反派段＋例 2.2＋2.1.5(d) ＝ step not-diff-conj-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| \|z\|² 不全纯 | ✓ 2.1.5(e) ＝ step not-diff-normSq-01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| 命题 2.2 | ✓ 2.1.1（无 proof-ir 条目） | —（无 steps） | ✓ | ✓ | ✓ | **通过**（L1 级设计） |
| 2.1.6 保角 | ✓ 2.1.6＋填空 2.5〔L2〕折叠 ＝ step `ch02-amplitwist-conformal-01`（statement-only） | ✓ | ✓ | ✓ | ✓ | **通过**（设计卡 §2.11，2026-10-07 补录） |
| 定理 2.8 调和 | ✓ 2.1.7 推导段 | —（无 steps） | ✓ | ✓ | ✓ | **通过**（L1 级设计） |

说明：①本章〔L1〕填空（2.1–2.4）与各卡 L1 选择题规格构成 L1 必做集；〔L2〕填空（2.5 与 2.5.1 填空 B1）对 L1 学生以折叠示范兜底，不计入 L1 达成证据（细则 §1.6）。②yaml 六条待回填定理的 L1 判据均为纸笔可达成（C-R 推导、封闭性说明、反例计算），不受 `sorry` 影响；其 L3 受限情况见各卡。③评审签核待学科顾问完成（Stream S3 验证标准：作者＋教学设计师＋学科顾问）。④正文填空 2.1–2.5 已于 2026-10-07 改绑 yaml 实名（R-08 闭环，映射表见 §6 历史记录）。

---

## 4. L2 句型模板与等价表述表（本章实例）

规范短语取自 `Ch02.yaml` 各定理 `layers.L2`；等价表述为教学设计补充（判分按细则 §2.3：表内命中 → 规则判分；未命中 → 降级）。

| # | 规范短语（模板答案） | 可接受等价表述 | 对应引理/定理 | step id |
|---|---|---|---|---|
| 1 | 『由 Mathlib 引理 DifferentiableAt.continuousAt 直接得』 | 可微在点连续；DifferentiableAt 类自带 continuousAt 字段；有界差商乘无穷小增量 | `DifferentiableAt.continuousAt` | ch02-holomorphic-ctd-01 |
| 2 | 『由 restrictScalars 把 ℂ-可微降为 ℝ-可微』 | 复可微蕴含实可微；标量域限制后导数不变 | `DifferentiableAt.restrictScalars` | ch02-holomorphic-real-diff-01 |
| 3 | 『对每个 z ∈ s 由 h z hz 得实可微』 | 区域版本逐点引用点版本；DifferentiableOn 是逐点定义 | `DifferentiableAt.restrictScalars`（逐点） | ch02-holomorphicOn-real-diffOn-01 |
| 4 | 『由 Mathlib 定理，复可微等价于 fderiv 的 ℂ-线性，即 C-R』 | 复可微 ⇔ 实可微且导数乘 i 可交换；ℂ-线性即 C-R 的坐标无关形式 | `Complex.differentiableAt_iff_hasStrictFDerivAt`（名待核验） | ch02-diff-iff-real-cr-01 |
| 5 | 『由 C-R 主定理的反向，实可微 + C-R ⇒ 复可微』 | 等价定理的 .mpr 方向；⟨hr, hcr⟩ 组合即得 | 同上（.mpr） | ch02-diff-of-real-cr-01 |
| 6 | 『把 C-R 作用于 1 与 I，取实虚部即得经典形式』 | I·(a+b·I)＝−b+a·I 的实虚部读出；实/虚部投影由链式法则（reClm/imClm 复合）先行导出 | fderiv_realPart / fderiv_imagPart（自研，待回填） | ch02-cr-coords-01（辅助：ch02-fderiv-real-01、ch02-fderiv-imag-01） |
| 7 | 『由 Mathlib 引理 DifferentiableAt.add 得』 | hf.add hg；导数的线性 | `DifferentiableAt.add` | ch02-diff-add-01 |
| 8 | 『由 Mathlib 引理 DifferentiableAt.mul 得』 | hf.mul hg；Leibniz 乘积法则 | `DifferentiableAt.mul` | ch02-diff-mul-01 |
| 9 | 『由 Mathlib 引理 DifferentiableAt.comp 得』 | hf.comp z hg（f 在 g z 处可微）；链式法则 | `DifferentiableAt.comp` | ch02-diff-comp-01 |
| 10 | 『由 Mathlib 引理 DifferentiableAt.div 得』 | hf.div hg hz；分母非零处商可微 | `DifferentiableAt.div` | ch02-diff-div-01 |
| 11 | 『恒等函数可微，幂运算封闭』 | differentiable_id 的幂；z² 的差商直接算出 2z | `differentiable_id.pow 2` | ch02-diff-sq-01 |
| 12 | 『由 Mathlib 引理 differentiable_exp 得』 | exp 是整函数；(e^z)′＝e^z | `differentiable_exp` | ch02-diff-exp-01 |
| 13 | 『由 Mathlib 引理 differentiableAt_inv 得』 | 非零点倒数可微；(1/z)′＝−1/z² | `differentiableAt_inv` | ch02-diff-inv-01 |
| 14 | 『fderiv conj 不满足 ℂ-线性，故复可微不成立』 | fderiv(I·1)＝−I ≠ I＝I·fderiv(1)；差商 e^{-2iθ} 方向依赖；u_x＝1 ≠ −1＝v_y | C-R 判据（ℂ-线性） | ch02-not-diff-conj-01 |
| 15 | 『fderiv 是实值不满足 ℂ-线性』 | 2·Im z ≠ I·2·Re z（除非原点）；u_x＝2x ≠ 0＝v_y（x≠0），虚方向再排除 y≠0 | C-R 判据（ℂ-线性） | ch02-not-diff-normSq-01 |

说明：①qmd 2.5.1"B 层"（原"B 层"，=L2）填空 B1 对应上表 #1；②正文填空 2.1–2.3（C-R 纸笔推导）与填空 2.5（保角）暂无 yaml `layers.L2` 词条与 step 锚定（R-08），其 L2 句型待 proof-ir 回写后补入本表；③本章 L2 句式以"引用句＋计算句"为主（细则 §2.2 四类句式），收尾句集中出现在反例对（#14、#15 的"故……不成立"）。

---

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 章级目标（qmd 2.0 原文） | 支撑的定理级 `exit_check` | 题目级证据（操作化） |
|---|---|---|
| **A2**（知识）："写出复极限、复导数、全纯/解析的严格定义；陈述并会推导 C-R 方程；理解（操作化：能说明）'全纯 ⇒ 实可微且保角'" | 定义自测（T8）；卡 2.3（主定理）、卡 2.4（坐标形式）、卡 2.10（保角、命题 2.2）的 `exit_check.L1`；卡 2.2（实可微分支）`exit_check.L1` | 填空 2.1–2.4〔L1〕；§2 各卡 L1 选择题；例 2.1/2.2；习题 Q1–Q5、Q10–Q14、Q16 |
| **B3**（物理）："认识'实虚部调和 ⇒ 二维势场'的桥梁，能用一对共轭调和函数表示平面电势" | 非定理级——定理 2.8 的 L1 设计（卡 2.10）＋物理锚点 T5 卡预期（S2 指认＋S4 复述，总纲 §2.5） | 物理锚点 2.4 可复用结论 2 条（①二维 Laplace 方程的解＝全纯函数实/虚部，边界数据问题化为"找全纯函数"；②C-R ⇒ 等势线⊥电场线/等值线正交）；例 2.3；习题 Q17–Q20 |
| **C0**（形式化，全体）："读懂把复可导性拆成实可微 + C-R 的形式化骨架" | 卡 2.1、2.2、2.5 的 `exit_check.L1`（骨架读取与判据辨认） | 填空 2.4〔L1〕；L1 选择题（卡 2.1/2.2/2.5）；2.5.1 骨架通读 |
| **C1**（形式化，选学）："能在 Verbose Lean 中补全关键词" | 卡 2.1、2.2、2.5、2.6、2.7 的 `exit_check.L2` | 2.5.1 填空 B1〔L2〕；§4 等价表述表 #1–#11 的句型训练；Q21 |

聚合核对：A2 由卡 2.1–2.4、2.7–2.10 的 L1 判据聚合覆盖（"写出定义"由 T8 自测承担、"推导 C-R"由填空 2.1–2.3＋卡 2.3 L1 承担、"说明全纯⇒实可微且保角"由卡 2.2＋卡 2.10 承担）；B3 无定理级判据，由 T5 卡＋定理 2.8 的 L1 设计承担——这是矩阵设计的预期行为（总纲 §1.2），不是覆盖缺口；C0/C1 由已桥接卡的 L1/L2 判据覆盖。超出 C1 的 L3/L4（已桥接卡与"填引理名"型受限关卡）为选学深化，不计入章级达标线；qmd 关卡已于 2026-10-07 重编号为 2-1–2-9（原 C1–C3，R-03 闭环），与学习目标 C 编号无关。

---

## 6. 规范符合性自检

- [x] 内容清单覆盖 qmd 全部定义/命题/定理/例题/锚点/习题组/卡片/形式化深化，无遗漏（§1 末核对行）；
- [x] yaml 全部 16 条定理条目完成设计卡与四层预期结果（含 2026-10-07 补录卡 §2.11 amplitwist；按总纲 §1.4 就绪度收缩：待回填 6 条 L3 受限、仅陈述条目缓开，均显式登记）；
- [x] 引用的 18 个 yaml step id 全部存在于 `Ch02.yaml`（2026-10-07 复核，含补录条目 `ch02-amplitwist-conformal-01`；自检"doc 有而 yaml 缺"为空）；与 `Chapters/Ch02.lean` `-- @step:` 注释已于 2026-10-07 对齐（R-08-Ch02 闭环，映射表见下方历史记录）；
- [x] L1 自足性 checklist 逐条通过（§3，评审签核留待学科顾问）；
- [x] 章级目标能被定理级 `exit_check` 聚合支撑（§5，B3 按 T5＋定理 2.8 L1 承担的设计说明）；
- [x] 术语、符号来自 SSOT；层名统一 L1–L4；yaml `difficulty` 不作层名使用。

**本章发现的口径问题**（只登记，不修改上游）：

> **✅ 修复销项（2026-10-07）**：本节登记问题已由上游口径修复执行完毕（方案与执行记录见 Channel 4 工作区底稿；状态总览见 README §4 修复状态段）。以下登记保留为**历史记录**。本章要点：口径 4（R-08-Ch02 三套 id 分裂）已修复——qmd 孤儿 id 清零、填空 2.1–2.5 改绑 yaml 实名、关卡误绑改正、`not-diff-star` 异名废弃；口径 5（编号错位）已按 qmd 对齐；口径 10（文件头失实）已如实化；另补正式关卡 2-4～2-9 覆盖已桥接定理的 L3 规格。

1. **R-01**：`Ch02.yaml` 的 `difficulty` 字段（定理级与 step 级）取值 `L1/L2/L3`，实为难度标注，非交互层；本篇全篇未将其用作层深。
2. **R-02**：`Ch02.yaml` 的 `exit_check` 均为 `{L1: "…"}` 旧形态；本篇按统一四层形态改写（L1 保留原判据文字，L2–L4 按层深与就绪度补写），待回写 proof-ir。
3. **R-03**：qmd §2.5 节标题与正文使用"B 层 / C 层"旧口径（原"B 层"，=L2；原"C 层"，=L3/L4）；§2.5.2 关卡标题 C1–C3 的"C"为难度/层旧标注，且与学习目标 C 编号（C0/C1）字形冲突，易误读。
4. **R-08-Ch02（编号沿用 R-08 主题）三套 step id 体系分裂**，映射表如下（本文档以 yaml 为 step id SSOT；qmd 填空在 §1/§2 以填空号绑定；本行所列 id 仅用于登记）：

| 侧 | id / 现状 | 对应关系 |
|---|---|---|
| yaml ↔ lean | yaml `ch02-not-diff-conj-01` ↔ lean `@step:ch02-not-diff-star-01` | 同一定理（z̄ 反例）两套异名（conj/star） |
| yaml ↔ lean | yaml `ch02-diff-iff-real-cr-01`、`ch02-fderiv-real-01`、`ch02-fderiv-imag-01`、`ch02-cr-coords-01` | lean 对应证明为 `sorry` 占位块，**未挂 `@step` 注释**（lean 共 4 条 yaml step 无锚） |
| qmd ↔ yaml/lean | qmd 填空 2.1/2.2/2.3 标注 `ch02-cr-from-derivative-01`、`ch02-cr-from-derivative-02`、`ch02-cr-from-derivative-03` | yaml/lean 均无此组 id；内容为 C-R 纸笔推导，yaml 最近似条目为 C-R 主定理/坐标形式 |
| qmd ↔ yaml/lean | qmd 填空 2.4 与 2.5.1 标注 `ch02-holomorphic-continuous-01` | yaml/lean 无此 id；对应 yaml 条目 `ch02-holomorphic-continuousAt`（step `ch02-holomorphic-ctd-01`） |
| qmd ↔ yaml/lean | qmd 填空 2.5 标注 `ch02-amplitwist-conformal-01` | yaml/lean 无此 id；保角为仅陈述（Chapters 注释延后） |
| qmd ↔ yaml/lean | qmd 关卡 C1 标注 `ch02-cr-from-derivative-01` | **误绑**：关卡内容是加法封闭，按 yaml 应为 `ch02-diff-add-01` |
| qmd ↔ yaml/lean | qmd 关卡 C2 标注 `ch02-cr-coordinates-01` | yaml 实名 `ch02-cr-coords-01`（coords） |
| qmd ↔ yaml/lean | qmd 关卡 C3 标注 `ch02-cr-to-holomorphic-01` | yaml 实名 `ch02-diff-of-real-cr-01` |

   归因：正文填空围绕经典纸笔推导（方向极限法推 C-R、amplitwist、差商变形），proof-ir 与 lean 围绕形式化命题（Mathlib 桥接＋封闭性＋反例）分两批生成，未做 id 对齐；建议随 R-02 回写时统一（登记为 R-08-Ch02）。
5. yaml 定理级 `source` 编号与 qmd 不一致：yaml 引"定理 2.1/2.2/2.4/2.5/2.6/2.7、例 2.3–2.7"，qmd 实际编号为"定理 2.5（C-R）/2.6（逆定理）/2.8（调和）、命题 2.2/2.7、例 2.1–2.5"；yaml `text_anchor`（填空 2.1–2.6、例 2.1–2.5）与 qmd 填空/例题内容亦不对应（如 yaml"填空 2.1"锚定 continuousAt，qmd 填空 2.1 是 C-R 推导第一步）。本篇以 qmd 编号为准行文，yaml 编号待回写。
6. `differentiableAt_of_real_and_cauchyRiemann`（Chapters）证明体零 `sorry`，按判定规则机械归"已桥接"，但其桥接行依赖同为 `sorry` 的 C-R 主定理——本篇标注"已桥接（依赖待回填主定理）"，建议回写时在 lean 注释补依赖说明。
7. yaml `ch02-not-differentiableAt-conj` 的 `layers.L3` 片段引用了未定义假设 `hcr`（该定理陈述中无此假设，疑自 CauchyRiemannAt 版本复制）——该卡 L3 因此缓开（§2.9）。
8. `Complex.differentiableAt_iff_hasStrictFDerivAt` 在 Statements/Chapters 均标"TODO 核验引理名"（`CauchyRiemann.lean` 系）；卡 2.3 的 L3"填引理名"题面开题前须先核验。另 qmd 2.5.2 现有关卡（C1–C3）未覆盖全部已桥接定理的 yaml `layers.L3` 规格（实可微两条、乘/复合/除法、z²），正式关卡骨架可由 yaml 生成后补入正文（内容缺口建议）。
9. 自检口径说明：`Select-String` 默认大小写不敏感，故含大写字母的 id（如 `ch02-holomorphicOn-real-diffOn-01`）也被计入，三方计数为 PILOT 25 / YAML 17 / LEAN 13——PILOT 25 ＝ yaml 全部 17 个 step id（本文档全量引用）＋ §6-4 映射表登记的 8 个上游分歧 id（qmd 侧 7 个＋lean 侧异名 1 个）；LEAN 13 中 `ch02-not-diff-star-01` 与 yaml `ch02-not-diff-conj-01` 为同一步骤的异名（R-08-Ch02）。
10. `Chapters/Ch02.lean` 文件头声称"零 `sorry`，lake build 全绿"，实际含 8 处 `sorry`（辅助引理 fderiv_realPart / fderiv_imagPart ＋ 6 条定理）——文件头与现状不符，建议随 R-02 一并修正。


## 2026-10-11 局部形式接口同步候选（无验收解锁）

C-R 坐标化需实可微前提；复可微情形先用 restrictScalars 得该前提。否则 fderiv 的默认零值不能代表真实分量偏导。

- `ch02-cr-coords-01`：当前真实接口见 `Chapters/Ch02.lean#cauchyRiemann_coordinates`；完整示例按正式 SSOT 输出，题库模板与已证声明分开。

原表中的历史待回填/占位披露保留为历史；正式发布时由根代理依据最终全声明公理审计更新对应状态，其他条目不受本候选解锁。
