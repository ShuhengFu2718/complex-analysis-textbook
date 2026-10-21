# 第 5 章教学设计 · 2026-10-11 series 同步候选

本页更新范围是已核验的八个 series 定理及既有 Taylor、孤立零点、恒等定理的真实练习。原教学条目、stepId 和层级语义保留，
其余定理及选读断言的最终就绪度由根代理统一映射，本页不将它们自动升级。
课堂引用示例已通过 final-teaching-references-02 / final-all-quiz-references-02 独立编译；
部署前同步 Channel5 的已验 formal 模块。旧“本章零条已桥接”计数仅作历史记录。

## 当前教学目标与规范引用

| proof-ir 定理 ID | 规范证明 | 精确教学结论 | 层深 |
|---|---|---|---|
| ch05-power-series-analytic | `Ch05Proof.power_series_analytic` | 幂级数在收敛开圆盘内解析，且仅在该圆盘内满足任意阶逐项导数公式 | L1–L3；L4 为独立推导 |
| ch05-power-series-integral | `Ch05Proof.power_series_integral` | 幂级数沿有限区间参数化的 C¹ 曲线逐项围道积分，积分体含 γ′ | L1–L3；L4 为独立推导 |
| ch05-laurent-expansion | `Ch05Proof.laurent_expansion` | 环域上全纯函数有 Laurent 展开，两侧分别收敛且配对部分和在任意紧子集上一致收敛 | L1–L3；L4 为独立推导 |
| ch05-laurent-coeff | `Ch05Proof.laurent_coeff_formula` | 对每个整数 n，配对 Laurent 系数由任意环域内圆周积分唯一给出 | L1–L3；L4 为独立推导 |
| ch05-laurent-unique | `Ch05Proof.laurent_unique` | 同一环域内收敛至同一函数的配对 Laurent 展开系数唯一 | L1–L3；L4 为独立推导 |
| ch05-singularity-classification | `Ch05Proof.isolated_singularity_classification` | 实际 Laurent 展开的负幂非零支集为空、有限非空或无限，给出孤立奇点分类 | L1–L3；L4 为独立推导 |
| ch05-order-zero | `Ch05Proof.order_of_zero` | 在连通开区域内，非恒零解析函数的零点有正阶及非零解析剩余因子 | L1–L3；L4 为独立推导 |
| ch05-order-pole | `Ch05Proof.order_of_pole` | 原实指数多项式增长上界加 ‖f‖→∞，推出正极点阶及有限非零 Laurent 主部 | L1–L3；L4 为独立推导 |
| ch05-analytic-iff-taylor | `Ch05Proof.analytic_iff_taylor` | 开区域上的解析性等价于每个中心处具有规范 Taylor 系数的局部实际 HasSum 展开 | L1–L3；L4 为独立推导 |
| ch05-isolated-zeros | `Ch05Proof.isolated_zeros` | 连通开区域内非恒零解析函数的零点孤立，结论在区域内的正半径圆盘成立 | L1–L3；L4 为独立推导 |
| ch05-identity-theorem | `Ch05Proof.identity_theorem` | 连通开区域中两个解析函数在有内部聚点的子集相等，则在整个区域相等 | L1–L3；L4 为独立推导 |

## 适用条件与反馈

1. 任意阶导数：学生必须指出 `hz : z ∈ ball z₀ R`。圆盘外和边界没有全局函数等式。
2. 逐项围道积分：`s..t` 是有限区间，`γ` 为 C¹，像集在圆盘；积分体同时含 `deriv γ`。
   教学先从紧集取得较大半径与 γ′ 的界，再说明绝对可和主控与积分交换。
3. 零点阶：`IsPreconnected Ω` 与区域内的非零点共同排除局部恒零；不得省略连通性。
4. 正极点阶：保留原实指数增长上界，同时保留 `h_infty`。用 f=0 检查为何仅上界不足。
5. Laurent：明确配对 HasSum 的正负项、紧子集上的两段部分和与任意整数系数公式。
   ±ρ 分离配对项给双侧绝对控制，逐项圆周积分只选择指数 −1 的项。
6. 奇点分类：空/有限非空/无限负幂非零支集得到主部三分。
   本质奇点稠密性另由已验 `ComplexToolkit.EssentialDensity` 证明：实际无限负支集排除亚纯性；有界倒数补值给稠密近似、序列形式及无有限极限。

## L1–L4 设计与真实单洞题

L1：辨析上述四处必要假设、正负几何展开方向和系数选择规则。
L2：用“收敛→半径→解析”“紧集主控→积分交换”“圆周系数→唯一性”复述证明。
L3：题库十六题均给出真实数学声明、全部必要假设和一个 `⟦HOLE:1⟧`；
答案为规范定理引用或其实际合取分量，不用命题变量 P/Q 的演示替代数学题面。
L4：要求独立展开规范证明主路线；一行引用只能作为 L3 答案，不能单独满足 L4。

参考证据：`parallel-series-remaining-02` exit 0 / source stability PASS；
九个公开证明的公理仅为 propext、Classical.choice、Quot.sound。
`parallel-laurent-03` 已验证完整 Laurent 存在/紧集一致收敛/分类。
引用示例和填洞题的独立编译证据仍由根代理补入发布清单，形式化和课堂代码验收仍不等同于未登记自然断言的全集覆盖。

## 历史教学设计备查

<details><summary>2026-10-06 原稿（历史就绪度及旧示例不用于当前评分）</summary>

# 第 5 章 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写；结构与文风对齐范本《Ch04_Cauchy积分公式及其推论_教学设计》。
>
> **版本**：v1.0 · **日期**：2026-10-06
>
> **上游**：`Channal_3_Content\01_教材正文\Ch05_幂级数Taylor与Laurent展开.qmd` ／ `02_形式化实现\Statements\Ch05.lean` ／ `02_形式化实现\Chapters\Ch05.lean` ／ `03_步骤元数据\proof-ir\Ch05.yaml`
>
> **章属性**：核心层（第 0–6 章，层深上限 L4）· 非 `lean-optional` · **就绪度收缩后实际层深以 L1–L2 为主**：本章 proof-ir 17 条定理条目中 **0 条已桥接、11 条待回填、6 条 statement-only**——L3 仅以"填引理名 / 读代码"型候选出现并标注"规范证明待回填"，L4 全章缓开（预告提示链保留，见各卡）。
>
> **术语口径**：层名一律 L1–L4；qmd 模块 6 节名"B 层/C 层"仅以"（原"B 层"，=L2）/（原"C 层"，=L3）"式映射出现；qmd 关卡标题的"（L3）"为真实层标注（对照 Ch04 的 R-03 难度标注问题，本章无此问题）；`Ch05.yaml` 的 `difficulty` 为数值标度（2–4），非 L1/L2 字符串，无 R-01 混层问题。物理锚点：Laurent 展开 = 响应函数的奇点结构（极点 = 共振/束缚态）。

---

## 1. 内容清单与教学方式总表

就绪度判定依据 `Chapters/Ch05.lean` 的证明现状（总纲 §1.4）：**待回填**（骨架在、`sorry`，多数带 `-- TODO: 核验` Mathlib 引理注释）= cauchy_hadamard、radius_ratio_formula、power_series_analytic、power_series_integral、analytic_iff_taylor、taylor_coeff_formula、isolated_zeros、identity_theorem、identity_theorem_seq、laurent_unique、order_of_zero（11 条）；**statement-only**（证明体为真实陈述 + `ComplexToolkit.Hole`，Mathlib 缺口）= laurent_expansion、laurent_coeff_formula、isolated_singularity_classification、removable_singularity_bounded、order_of_pole、order_mul（6 条）。

| 载体（qmd/lean） | 名称 | 类型 | 教学方式 | 层深（裁剪后） | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| 定义 5.1 | 幂级数 | T1 | M1+M7 | L1 | — | 术语卡"幂级数"行自测 |
| 定理 5.1 | 收敛半径（Cauchy–Hadamard 公式） | T2 | M2+M3（辅 M1） | L1–L2（L3 缓开占位；L4 预告） | 待回填 | 填空 5.1〔L2〕 |
| 推论 5.1 | 收敛半径的比值公式 | T2/T3 | M2+M4 | L1–L2 | 待回填 | —（并入 §2.1 卡） |
| 定理 5.2 | 幂级数的解析性（逐项可导；yaml 两条目含逐项积分） | T2 | M2+M3 | L1–L2（L3"填引理名"型候选，标注待回填） | 待回填 | 关卡 5.1（qmd；id 待对齐，§6 口径 3） |
| 注 5.1 | 复幂级数的刚性（对比实分析） | T8 | M7 | L1 | — | 回连易错卡 |
| 定义 5.2 | 解析函数 | T1 | M1+M7 | L1 | — | 术语卡"解析"行（第 5 章严格化） |
| 定理 5.3 | 解析 ⇔ 局部 Taylor 展开（含系数公式；yaml 两条目） | T2 | M2+M3 | L1–L2（L3"填关键行"型候选，标注待回填） | 待回填 | 填空 5.2〔L2〕、填空 5.6〔L2〕（qmd 5.5"B 层"节） |
| 定理 5.4 | 零点孤立性 | T2 | M2+M3（辅 M1） | L1–L2（L3"填引理名"型候选，标注待回填） | 待回填 | 关卡 5.2（候选） |
| 定理 5.5 | 恒等定理（集合版/序列版；yaml 两条目） | T2 | M2+M3 | 集合版 L1–L2（L3 候选，标注待回填）；序列版 L1–L2 | 待回填 | 填空 5.3〔L2〕；关卡 5.3（候选） |
| 推论 5.2 | 全纯函数的刚性 | T2（推论） | M2+M5 | L1 | 随定理 5.5（待回填） | 与习题 5.23 对照 |
| 定理 5.6 | Laurent 展开（存在性 + 系数公式；yaml 两条目） | T2 | M2+M3（辅 M5） | L1–L2（L3/L4 缓开：Mathlib Laurent 缺口） | statement-only | 填空 5.4〔qmd 标 L3，见 §6 口径 4〕；关卡 5.4（读代码选读） |
| 推论 5.3 | Laurent 展开的唯一性 | T2 | M2 | L1–L2（L3 缓开：依赖 statement-only 桥接） | 待回填 | — |
| 定义 5.3 | 孤立奇点 | T1 | M1 | L1 | — | 术语卡"孤立奇点"行 |
| 定理 5.7 | 孤立奇点分类（含可去判别与极点阶；yaml 三条目） | T2 | M2+M3+M1 | L1–L2（L3/L4 缓开：statement-only） | statement-only | — |
| 定义 5.4（零点阶） | 零点的阶 | T1/T2 | M2+M3 | L1–L2 | 待回填 | （与定理 5.4 合卡，§2.4） |
| 定义 5.4（极点阶） | 极点的阶 | T1/T2 | M2+M3 | L1–L2 | statement-only | （与定理 5.7 合卡，§2.8） |
| 命题 5.1 | 零极点阶的运算 | T2/T3 | M2+M4 | L1–L2 | statement-only | 填空 5.5〔L2〕 |
| 例 5.1–5.5 | 计算/辨析/物理/综合×2 | T4 | M4 | L1 | — | 对应习题：5.1/5.2、5.4/5.5、5.11、5.7/5.9/5.10、5.6/5.8/5.16 |
| 物理锚点 5.1 | Laurent 展开 = 响应函数的奇点结构 | T5 | M5（辅 M1） | L1 | — | 可复用结论 4 条（极点=共振/束缚态、留数=共振强度、本质奇点=非微扰效应、Kramers–Kronig） |
| 知识卡片 | 16 术语 + 6 易错 | T8 | M7 | L1 | — | 自测 |
| 习题 5.1–5.24 | 9 计算 / 7 概念 / 5 物理 / 3 形式化 | T6 | M4（自主练习） | L1；形式化题 L3 候选（标注待回填） | — | 5.19/5.20 绑关卡 5.3/5.1 候选内容；5.21 绑 L4 预告 |
| 可视化/结构 | 知识地图（mermaid）+ 章首导航 | T9/T10 | M1/M7 | L1 | — | 目标—地图—回顾三点对齐 |

> 覆盖核对：qmd 全部编号条目（定义 5.1–5.4、定理 5.1–5.7、推论 5.1–5.3、命题 5.1、注 5.1）、例题（5）、物理锚点（1）、习题（24）、卡片（16 术语 + 6 易错）均已入表，无遗漏；proof-ir 17 条条目全部落卡（§2 九卡的映射：定理 5.1 + 推论 5.1、定理 5.2 两条目、定理 5.3 两条目、定理 5.4 + 定义 5.4 零点阶、定理 5.5 两版、定理 5.6 两条目、推论 5.3、定理 5.7 三条目、命题 5.1）。定理 5.7 骨架内"选读"的 Weierstrass 定理（本质奇点值域稠密）随 §2.8 卡覆盖，无独立 proof-ir 条目。

---

## 2. 逐定理教学设计卡

每卡四块：定位（proof-ir 定理 id / steps 完整 id / 就绪度）→ 步骤序列（对齐 T2 卡 S1–S7）→ 四层规格与预期结果（统一 `exit_check` 四层形态，总纲 §3.3；每条 yaml 条目单列，不可省略）→ L1 自足性 checklist（章级汇总见 §3）。本章 17 条 yaml 条目按"同型且同就绪度"并为 9 卡，合并理由在各卡注明。

### 2.1 定理 5.1 与推论 5.1　收敛半径（Cauchy–Hadamard 公式与比值公式）

`ch05-cauchy-hadamard`（定理 5.1）· step `ch05-cauchy-hadamard-01 根值判别法 + limsup 性质（proof）`；`ch05-radius-ratio`（推论 5.1）· step `ch05-radius-ratio-01 limsup = lim（极限存在时）（rewrite）` · 就绪度：两条均**待回填**（`cauchy_hadamard`、`radius_ratio_formula` 证明体为 `sorry`，Mathlib `FormalMultilinearSeries.radius` 桥接待核验）。合并理由：同就绪度且同型（收敛半径的计算公式链，推论为定理的特例化）。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问："幂级数在哪些 z 上收敛？收敛半径 R 怎么算？"（qmd 5.0；以例 5.1 的 R=∞/1/0 三例制造认知缺口） |
| S2 直观预演 | 收敛圆盘图像——"最近的奇点卡住半径"（qmd 5.0 的 1/(z(z−1)) 例）；几何级数 R=1 的圆盘边界 |
| S3 陈述精读 | 条件清单：R∈[0,∞] 三段式（内绝对收敛 / 外发散 / **端点不保证**）；对照易错卡第 1 条（端点需单独判别） |
| S4 骨架通读 | 根值判别法 → 提出 w=\|z−z₀\| → L=limsup\|aₙ\|^{1/n} → R=1/L（约定 1/0=∞、1/∞=0）；推论：极限存在时 limsup=lim 直接代入 |
| S5 填空参与 | 填空 5.1〔L2〕（step `ch05-cauchy-hadamard-01`：为什么必须 limsup 而非 lim）；推论部分以 L1 选择题承担参与（关系辨析） |
| S6 例题巩固 | 例 5.1（e^z 的 R=∞、几何级数 R=1、∑n!zⁿ 的 R=0）→ 习题 5.1 同型模仿（4 个级数） |
| S7 选学深化 | L2 句型『limsup 始终存在』→ L3 缓开（占位骨架，标注"规范证明待回填"）→ L4 预告提示链 |

**四层规格与预期结果**：

条目 A　`ch05-cauchy-hadamard`（定理 5.1）：

| 层 | 规格 | 预期结果（统一 exit_check 形态） |
|---|---|---|
| L1 | 选择题：『为什么必须用 limsup 而非 lim？』✓ lim 可能不存在（limsup 始终存在）；✗ lim 更强；✗ lim 更弱（= yaml layers.L1）；另置干扰项：忘记约定 1/0=∞、1/∞=0（= steps distractors） | 能说明 limsup 与 lim 的区别并写出根值判别法的关键不等式即通过（原 criterion 改写为 L1 字段） |
| L2 | 句型填空：『limsup **始终存在**，取所有**聚点的上确界**；收敛当 w·L<1，即 w<1/L』 | 能补全句式，并另举一例说明 lim 失效而 limsup 仍可用的场景（= yaml layers.L2；填空 5.1） |
| L3 | 缓开：yaml layers.L3 为 `exact ComplexToolkit.Hole` 占位，Mathlib 桥接待"TODO: 核验"落地；可出"填引理名"预告，标注"规范证明待回填" | — |
| L4 | 缓开；预告提示链：①令 w=\|z−z₀\| ②根值判别法取 limsup ③R=1/L（含 1/0=∞ 约定） | — |

条目 B　`ch05-radius-ratio`（推论 5.1）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『比值公式与 Cauchy–Hadamard 的关系？』✓ 特例（极限存在时）；✗ 等价；✗ 无关（= yaml layers.L1） | 能说明比值公式是 Cauchy–Hadamard 在极限存在时的特例即通过（原 criterion） |
| L2 | 句型填空：『极限存在 ⇒ **limsup = lim** ⇒ 代入 **Cauchy–Hadamard** 得 R=1/ρ』 | 能补全句式并指出前提"极限存在"（对照 distractor：忘记极限存在的条件） |
| L3 | 缓开（yaml layers.L3 为 Hole 占位，随定理 5.1 桥接一并定型） | — |
| L4 | 缓开；预告提示链：①由 lim\|aₙ/aₙ₊₁\|=ρ 推 lim\|aₙ\|^{1/n}=1/ρ ②代入半径公式 | — |

**L1 自足性 checklist**：✓ 正文证明骨架覆盖 step `ch05-cauchy-hadamard-01`（推论 `ch05-radius-ratio-01` 由正文公式与卡 S4 承担）· ✓ 两 step 的 intent 均可脱离 Lean 讲述 · ✓ `exit_check.L1` 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.2 定理 5.2　幂级数的解析性（逐项可导与可积）

`ch05-power-series-analytic`（定理 5.2 主体）· steps `ch05-power-series-analytic-01 构造 HasFPowerSeriesOnBall 实例（construction）` → `ch05-power-series-analytic-02 HasFPowerSeriesOnBall.analyticAt 得全纯（reference）` → `ch05-power-series-analytic-03 iteratedDeriv 得逐项导数（reference）`；`ch05-power-series-integral`（定理 5.2 第 3 条）· step `ch05-power-series-integral-01 一致收敛 + 积分交换（proof）` · 就绪度：两条均**待回填**（`power_series_analytic`、`power_series_integral` 为 `sorry`；`ofSeqComplex`、`iteratedDeriv` 桥接带"TODO: 核验"）。合并理由：同就绪度且同型（幂级数在收敛圆盘内的分析性质，qmd 定理 5.2 的 1–3 条）。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 注 5.1 之问："为什么幂级数自动无穷次可微，而实分析 C¹ 函数可以停在一阶？"（实幂级数 ∑xⁿ/n² 在端点的反差） |
| S2 直观预演 | 收敛圆盘内"多项式逼近的累加"图像；导数级数与原级数同半径的圆盘图 |
| S3 陈述精读 | 条件清单：R>0、圆盘内收敛（Lean 侧 Summable）；结论三条——全纯 / 逐项 k 阶导（系数 n(n−1)⋯(n−k+1)aₙ、幂次 (z−z₀)^{n−k}）/ 逐项积分 |
| S4 骨架通读 | 形式化路线：构造 HasFPowerSeriesOnBall（把 a:ℕ→ℂ 注册为形式幂级数）→ analyticAt ⇒ 全纯 → iteratedDeriv 给逐项导数（descFactorial 系数）；积分路线：γ 的像紧含于圆盘 → Weierstrass M-判别法给紧子集一致收敛 → 积分与求和交换 |
| S5 填空参与 | 正文无填空位，以 L1 选择题 ×2 承担参与（"无穷次可微的原因""逐项积分合法性"）——T2 卡合法变体（同范本定理 4.3 处理） |
| S6 例题巩固 | 例 5.2 之 1（1/(1−z) 的 Taylor 展开与收敛域）→ 习题 5.2（三个 Taylor 展开与半径） |
| S7 选学深化 | L2 句型『构造 HasFPowerSeriesOnBall → analyticAt → iteratedDeriv』→ L3"填引理名"型候选（qmd 关卡 5.1，标注"规范证明待回填"；qmd 所标 id 待对齐，§6 口径 3）→ L4 缓开 |

**四层规格与预期结果**：

条目 A　`ch05-power-series-analytic`（定理 5.2 主体）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『幂级数为什么自动无穷次可微？』✓ 一致收敛 + 逐项求导；✗ 仅一次可微；✗ 需额外条件（= yaml layers.L1）；干扰项：忘记调整幂次 (z−z₀)^{n−k}、混淆 descFactorial 与阶乘（= steps distractors） | 能说明一致收敛保证逐项求导合法并写出导数级数形式（系数降阶乘、幂次 n−k、半径仍 R）即通过（原 criterion） |
| L2 | 句型填空：『构造 **HasFPowerSeriesOnBall** → **analyticAt** → **iteratedDeriv**』 | 能补全三步句式并说出每步对应的形式化对象（= yaml layers.L2） |
| L3 | "填引理名"型候选（qmd 关卡 5.1，**标注"规范证明待回填"**）：填 HasFPowerSeriesOnBall 构造 / `HasFPowerSeriesOnBall.analyticAt` 引用；引理名以"TODO: 核验"结果为准（yaml layers.L3 给出 `exact HasFPowerSeriesOnBall.iteratedDeriv h_has k` 候选） | 编译通过即计入；正式关卡待回填后重开 |
| L4 | 缓开；预告提示链：①ofSeqComplex 构造形式幂级数 ②analyticAt ③iteratedDeriv 逐阶求导 | — |

条目 B　`ch05-power-series-integral`（定理 5.2 第 3 条）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『逐项积分的合法性由什么保证？』✓ 一致收敛；✗ 逐点收敛；✗ 不需要额外条件（= yaml layers.L1）；干扰项：忘记 γ 的像必须含于收敛圆盘（= steps distractors） | 能说明『一致收敛 ⇒ 积分与求和可交换』即通过（原 criterion） |
| L2 | 句型填空：『幂级数在**紧子集**上一致收敛（Weierstrass M-判别法）⇒ **积分与求和可交换**』 | 能补全句式并指出"γ 的像含于收敛圆盘"这一前提（= yaml layers.L2 + hints） |
| L3 | 缓开（yaml layers.L3 为 Hole 占位，待 Mathlib 逐项积分引理核验落地） | — |
| L4 | 缓开；预告提示链：①γ 像紧含于圆盘 ②M-判别法 ③交换积分与求和 | — |

**L1 自足性 checklist**：✓ 正文证明思路段覆盖两 step 的数学路线（形式化路线由模块 6 兜底）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.3 定理 5.3　解析 ⇔ 局部 Taylor 展开（含系数公式）

`ch05-analytic-iff-taylor`（定理 5.3）· steps `ch05-analytic-iff-taylor-01 analyticAt_iff_hasFPowerSeriesOnBall 桥接（reference）` → `ch05-analytic-iff-taylor-02 (⇒) 系数 = f⁽ⁿ⁾/n!（proof）` → `ch05-analytic-iff-taylor-03 (⇐) 局部 Taylor ⇒ 全纯（proof）`；`ch05-taylor-coeff`（定理 5.3 系数）· step `ch05-taylor-coeff-01 Cauchy 高阶导数公式 + 幂级数唯一性（proof）` · 就绪度：两条均**待回填**（`analytic_iff_taylor`、`taylor_coeff_formula` 为 `sorry`）。合并理由：同就绪度且同型（同一等价定理的两个 yaml 视角——桥接陈述与系数计算）。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问 2："第 2 章把全纯与解析当同义词，现在给出精确等价——凭什么全纯函数必能展开为收敛幂级数？" |
| S2 直观预演 | 第 4 章高阶导数公式"边界采样决定内部各阶导数"→ 系数 aₙ=f⁽ⁿ⁾(z₀)/n! 全部可算 → Taylor 级数"必然"收敛到自身 |
| S3 陈述精读 | 条件清单：Ω 开集、f 全纯；结论含 R ≥ dist(z₀,∂Ω)；辨析"解析"口径——第 2 章同义使用、本章严格化为局部幂级数（术语表备注） |
| S4 骨架通读 | (⇒)：固定 z₀、r<R → 高阶导数公式 → 1/(ζ−z) 几何级数展开 → 逐项积分 → aₙ=f⁽ⁿ⁾/n! → r 任意 ⇒ D(z₀,R) 上收敛；(⇐)：局部幂级数 ⇒（定理 5.2）局部全纯 ⇒ 全纯；Lean 侧由 analyticAt_iff_hasFPowerSeriesOnBall 桥接 |
| S5 填空参与 | 填空 5.2〔L2〕（step `ch05-taylor-coeff-01`：几何级数展开条件与逐项积分合法性）；填空 5.6〔L2〕（qmd 5.5"B 层"节，本章 L2 句型填空主练；qmd 所标 id 待对齐，§6 口径 3） |
| S6 例题巩固 | 习题 5.14（log(1+z) 的展开与半径）承担模仿；习题 5.20 为形式化预告 |
| S7 选学深化 | L2 句型 → L3"填关键行"型候选（`rcases analyticAt_iff_hasFPowerSeriesOnBall.mp …`，标注"规范证明待回填"）→ L4 缓开 |

**四层规格与预期结果**：

条目 A　`ch05-analytic-iff-taylor`（定理 5.3）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『全纯与解析的关系？』✓ 等价（复分析中）；✗ 全纯更强；✗ 解析更强（= yaml layers.L1） | 能说明全纯与解析在复分析中的等价性，并各指认一个方向的关键引理即通过（原 criterion 操作化） |
| L2 | 句型填空：『全纯 ⇔ 局部有幂级数展开 ⇔ 系数 = f⁽ⁿ⁾(z₀)/n!』 | 能补全句式并指认 (⇒)/(⇐) 两方向各用哪条引理（= yaml layers.L2） |
| L3 | "填关键行"型候选（**标注"规范证明待回填"**）：`rcases analyticAt_iff_hasFPowerSeriesOnBall.mp h_analytic with ⟨p, R, hR_pos, hp⟩`（= yaml layers.L3） | 编译通过即计入；正式关卡待回填后重开 |
| L4 | 缓开；预告提示链：①Mathlib 等价定理桥接 ②系数唯一性给 aₙ=f⁽ⁿ⁾/n! ③(⇐) 方向用定理 5.2 | — |

条目 B　`ch05-taylor-coeff`（定理 5.3 系数）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『几何级数展开的条件是什么？』✓ \|z−z₀\|<\|ζ−z₀\|；✗ \|z−z₀\|>\|ζ−z₀\|；✗ 无条件（= yaml layers.L1）；干扰项：忘记 n! 因子、逐项积分不验证一致收敛（= steps distractors） | 能写出几何级数展开条件 \|z−z₀\|<\|ζ−z₀\| 并解释逐项积分的合法性即通过（原 criterion） |
| L2 | 句型填空：『**Cauchy 积分公式** → **几何级数展开** → **逐项积分** → **比较系数**』 | 能补全四步句式（= yaml layers.L2；填空 5.6 即此句式的受控自然语言训练） |
| L3 | 缓开（yaml layers.L3 为 Hole 占位；依赖高阶导数公式桥接定型） | — |
| L4 | 缓开；预告提示链：①高阶导数公式 ②几何级数展开 ③逐项积分比较系数 | — |

**L1 自足性 checklist**：✓ 正文证明骨架覆盖 steps（两方向齐全）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.4 定理 5.4　零点孤立性与定义 5.4（零点的阶）

`ch05-isolated-zeros`（定理 5.4）· steps `ch05-isolated-zeros-01 AnalyticAt.isolatedZeros_or_eq_zero 引理（reference）` → `ch05-isolated-zeros-02 提取 (z−z₀)^m g(z) 因子（construction）`；`ch05-order-zero`（定义 5.4 零点阶）· steps `ch05-order-zero-01 Taylor 展开找第一个非零系数（construction）` → `ch05-order-zero-02 g 连续性 ⇒ 孤立（proof）` · 就绪度：两条均**待回填**（`isolated_zeros`、`order_of_zero` 为 `sorry`；isolatedZeros 引理签名待核验）。合并理由：同就绪度且同型（Taylor 因子提取论证；`ch05-order-zero-01` 依赖 `ch05-isolated-zeros-02`）；正文载体跨 qmd §5.1.4 与 §5.1.6。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问 3："全纯函数的零点为什么不能'挤在一起'？"（对照习题 5.3 之 (1)(2)：1/n 处零点 vs 整数点零点） |
| S2 直观预演 | 非零首项 a_m(z−z₀)^m "压不住"其余项的图像；实分析可造聚零函数、复分析不能的反差 |
| S3 陈述精读 | 条件清单：区域 Ω、全纯、**不恒为零**（对照易错卡第 3 条——漏此条件 f≡0 全体零点皆"非孤立"）；z₀ 为零点 ⇒ 孤立 |
| S4 骨架通读 | Taylor 展开 f=Σaₙ(z−z₀)ⁿ → 取 m=min{n:aₙ≠0} → f=(z−z₀)^m g(z)，g(z₀)=a_m≠0 → g 连续 ⇒ 某邻域内 g≠0 ⇒ 零点孤立；Lean 侧先走 `AnalyticAt.isolatedZeros_or_eq_zero` 排除"邻域内恒为零"分支 |
| S5 填空参与 | L1 选择题 ×2（"零点为何孤立""阶 m 如何定义"）；阶的深化辨析由习题 5.15（f+g 的阶，分情况）承担 |
| S6 例题巩固 | 例 5.5 的对照读法（零点阶记正、极点阶记负，ord₀ f=−2）→ 习题 5.6（三个点的 ord） |
| S7 选学深化 | L2 句型 → L3"填引理名"型候选（qmd 关卡 5.2，标注"规范证明待回填"）→ L4 缓开（习题 5.21 预告） |

**四层规格与预期结果**：

条目 A　`ch05-isolated-zeros`（定理 5.4）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『为什么全纯函数的零点必然孤立？』✓ Taylor 展开首项非零 + 连续性；✗ 实分析也成立；✗ 不需要条件（= yaml layers.L1）；干扰项：忽略"不恒为零"条件（= steps distractors） | 能说明提取 (z−z₀)^m g(z) 因子并用 g 连续性证明孤立性即通过（原 criterion） |
| L2 | 句型填空：『Taylor 展开提取 **(z−z₀)^m g(z)**，g(z₀)≠0，由**连续性**得孤立』 | 能补全句式并说出"不恒为零"用于排除恒为零分支（= yaml layers.L2 + hints） |
| L3 | "填引理名"型候选（qmd 关卡 5.2，**标注"规范证明待回填"**）：`AnalyticAt.isolatedZeros…`（= yaml layers.L3 候选；签名待"TODO: 核验"） | 编译通过即计入；正式关卡待回填后重开 |
| L4 | 缓开；预告提示链（习题 5.21）：①Mathlib IsolatedZeros 引理 ②排除恒为零分支 ③取 m 提取因子 | — |

条目 B　`ch05-order-zero`（定义 5.4 零点阶）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『零点的阶 m 怎么定义？』✓ Taylor 展开第一个非零系数的下标；✗ 零点个数；✗ 导数值（= yaml layers.L1）；干扰项：忘记 m≥1（因 f(z₀)=0）（= steps distractors） | 能写出零点阶的定义（m=min{n:aₙ≠0}≥1）并说明提取因子后 g 连续性的作用即通过（原 criterion 动词操作化） |
| L2 | 句型填空：『Taylor 展开找**第一个非零系数** → 提取 **(z−z₀)^m** → **g 连续性**』 | 能补全句式并对 f(z)=(z−1)²(z+2)³ 指认 ord₁ f=2（填空 5.5 前半） |
| L3 | 缓开（yaml layers.L3 为 Hole 占位；依赖 Taylor 因子提取引理核验落地） | — |
| L4 | 缓开；预告提示链：①m=min{n:aₙ≠0} ②g=a_m+a_{m+1}(z−z₀)+⋯ ③g(z₀)=a_m≠0 | — |

**L1 自足性 checklist**：✓ 正文定理 5.4 骨架 + 定义 5.4 覆盖四步 · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.5 定理 5.5　恒等定理（集合版与序列版）

`ch05-identity-theorem`（定理 5.5 集合版）· steps `ch05-identity-thm-01 AnalyticOn.eqOn_of_preconnected 引理（reference）` → `ch05-identity-thm-02 全纯函数之差全纯（proof）`；`ch05-identity-theorem-seq`（定理 5.5 序列版）· step `ch05-identity-thm-seq-01 构造有聚点的集合 s={z_seq n}（construction）` · 就绪度：三条均**待回填**（`identity_theorem`、`identity_theorem_seq` 为 `sorry`；Accumulate 与 eqOn_of_preconnected 签名待核验）。合并理由：同就绪度且同型（同一恒等定理的集合/序列两个版本，序列版为集合版直接推论）。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问 3 后半："零点集要'大'到什么程度才能强制函数恒为零？"（qmd 5.1.4） |
| S2 直观预演 | "刚性"图像：全纯函数由局部信息完全决定（推论 5.2）；对比实光滑函数的"局部切断"（习题 5.23） |
| S3 陈述精读 | 条件清单：Ω 区域（连通开集）、f=g 于有**聚点**的集合、聚点在**区域内部**（对照易错卡第 4 条——边界聚点不够） |
| S4 骨架通读 | h=f−g 全纯 → 非孤立零点集 S 既闭（零点孤立性）又开（因子提取 + g 连续）→ 连通 ⇒ S=Ω 或 ∅ → S 非空 ⇒ h≡0；Lean 侧走 `AnalyticOn.eqOn_of_preconnected`；序列版构造 s={z_seq n} 并验证 z₀ 为聚点（z_seq n ≠ z₀） |
| S5 填空参与 | 填空 5.3〔L2〕（step `ch05-identity-thm-01`：为什么 S 必须是开集——g 连续 + g(z*)≠0 的邻域论证） |
| S6 例题巩固 | 例 5.4（实轴上 f=sin x ⇒ f=sin z；Kramers–Kronig 预告）→ 习题 5.7（Re f=0 ⇒ 常数）、5.9（圆周上取 cos θ）、5.10（解析延拓拼接） |
| S7 选学深化 | L2 句型 → L3"填引理名"型候选（qmd 关卡 5.3，标注"规范证明待回填"；qmd 所标 step id 与内容错位，§6 口径 3）→ L4 缓开 |

**四层规格与预期结果**：

条目 A　`ch05-identity-theorem`（定理 5.5 集合版）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『恒等定理中聚点必须在区域内部还是边界上？』✓ 内部；✗ 边界；✗ 都可以（= yaml layers.L1）；干扰项：忽略区域连通性条件（= steps distractors） | 能区分内部聚点与边界聚点的不同并说明证明思路即通过（原 criterion） |
| L2 | 句型填空：『令 **h=f−g**，h 全纯且在有聚点的集合上为零 ⇒ **h≡0**』 | 能补全句式并说明 h 的全纯性由减法封闭性保证（= yaml layers.L2；step `ch05-identity-thm-02`） |
| L3 | "填引理名"型候选（qmd 关卡 5.3，**标注"规范证明待回填"**）：`exact AnalyticOn.eqOn_of_preconnected …`（= yaml layers.L3；Accumulate 签名待核验） | 编译通过即计入；正式关卡待回填后重开 |
| L4 | 缓开；预告提示链：①h=f−g ②S 既开又闭 ③连通性二择一 | — |

条目 B　`ch05-identity-theorem-seq`（定理 5.5 序列版）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『序列版与集合版的关系？』✓ 等价（序列版是直接推论）；✗ 序列版更强；✗ 序列版更弱（= yaml layers.L1） | 能说明序列版是集合版的直接推论即通过（原 criterion） |
| L2 | 句型填空：『构造 **s={z_seq n}**，z₀ 是聚点 ⇒ 用**集合版**』 | 能补全句式并指出须验证 z_seq n ≠ z₀（= yaml layers.L2；该易错点来自 steps distractors） |
| L3 | 缓开（yaml layers.L3 为 Hole 占位） | — |
| L4 | 缓开；预告提示链：①取 s=Set.range z_seq ②Accumulate 验证聚点 ③集合版取 g=0 | — |

**L1 自足性 checklist**：✓ 正文证明骨架 + "等价表述"段覆盖两版 · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.6 定理 5.6　Laurent 展开（存在性与系数公式）

`ch05-laurent-expansion`（定理 5.6）· step `ch05-laurent-exp-01 挖洞圆环 + 内外圆周 Cauchy 积分（proof）`；`ch05-laurent-coeff`（定理 5.6 系数）· step `ch05-laurent-coeff-01 围道积分（reference）` · 就绪度：两条均 **statement-only**（`laurent_expansion` 证明体为 `ComplexToolkit.Hole`；`laurent_coeff_formula` 为真实陈述 + `ComplexToolkit.Hole`，按文件内 `statement-only` 注释判定——§6 口径 7；Mathlib 的 Laurent 形式化待社区完成）。合并理由：同就绪度且同型（同一 Laurent 定理的存在性/系数两个 yaml 视角）。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问 4："Taylor 展开被最近的奇点卡住，环域上的行为谁来描述？"（1/z 在 z=0 的例） |
| S2 直观预演 | 物理锚点 5.1：主部 = 响应函数奇点结构（极点=共振/束缚态）；环域分解图像——内外圆各挂一个几何级数 |
| S3 陈述精读 | 条件清单：环域 A(z₀;r,R)（0≤r<R≤∞）、f 全纯于环域；结论含唯一系数序列、紧子集一致收敛、Laurent 系数公式；对照易错卡第 5 条（**不同环域对应不同 Laurent 系数**） |
| S4 骨架通读 | 挖洞圆环（第 4 章定理 4.1 的环域版）：f(z)=外圆积分−内圆积分 → 外圆 \|z−z₀\|<ρ₂ 正幂次几何级数 → 内圆 ρ₁<\|z−z₀\| 负幂次几何级数（**负号来自 ζ−z=−(z−ζ)**）→ 逐项积分；系数公式由 ∮(ζ−z₀)^k dζ=2πi（k=−1）否则 0 |
| S5 填空参与 | 填空 5.4（step `ch05-laurent-exp-01`：负号来源与漏号后果——a₋₁ 反号即留数反号）；qmd 标〔L3〕，本篇按纸笔形态归入 L2 证据并以折叠示范兜底（§6 口径 4） |
| S6 例题巩固 | 例 5.2 之 2（1/(z(z−1)) 的主部 −1/z，简单极点）→ 习题 5.4、5.8、5.24（多环域展开） |
| S7 选学深化 | L2 句型 → L3/L4 缓开（statement-only，题面预告）；关卡 5.4 作"读代码"选读（不计入 L3 达成，细则 §3.5） |

**四层规格与预期结果**：

条目 A　`ch05-laurent-expansion`（定理 5.6）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『负幂次项的负号来自哪里？』✓ ζ−z=−(z−ζ)；✗ 来自积分方向；✗ 无负号（= yaml layers.L1）；干扰项：忘记验证展开条件 \|z−z₀\|<\|ζ−z₀\|（= steps distractors） | 能说明挖洞圆环技巧和正负幂次展开的不同条件即通过（原 criterion） |
| L2 | 句型填空：『**挖洞圆环** → **内外圆积分** → **几何级数展开** → **逐项积分**』 | 能补全句式并区分内外圆的展开方向（= yaml layers.L2） |
| L3 | 缓开（statement-only：Mathlib Laurent 形式化待社区完成；题面可预告"规范证明回填后开"） | — |
| L4 | 缓开（yaml layers.L4"独立证明 Laurent 展开存在性（选读）"待桥接后开） | — |

条目 B　`ch05-laurent-coeff`（定理 5.6 系数）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『Laurent 系数公式与 Cauchy 积分公式的关系？』✓ 推广；✗ 无关；✗ 相同（= yaml layers.L1）；干扰项：混淆 n 与 n+1 的幂次（= steps distractors） | 能说明 Laurent 系数公式是 Cauchy 积分公式的推广即通过（原 criterion） |
| L2 | 句型填空：『**逐项积分** + **圆周积分基本结果**（∮(ζ−z₀)^k dζ=2πi 当且仅当 k=−1）』 | 能补全句式并写出 k=−1 的特殊地位（留数 a₋₁ 预告，第 6 章） |
| L3 | 缓开（statement-only）；关卡 5.4 作"读代码"选读：给骨架与既有行，问其数学含义，不计入 L3 达成（细则 §3.5） | — |
| L4 | 缓开（选读） | — |

**L1 自足性 checklist**：✓ 正文证明骨架 + 推论 5.3 证明覆盖两 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.7 推论 5.3　Laurent 展开的唯一性

`ch05-laurent-unique`（推论 5.3）· step `ch05-laurent-unique-01 系数公式的唯一性（proof）` · 就绪度：**待回填**（`laurent_unique` 证明体为 `sorry`）；但其依赖 `ch05-laurent-coeff` 为 statement-only 占位，L3 因此缓开（见四层表）。

**步骤序列**：S1 问题引入："同一函数在不同环域有不同的 Laurent 展开——那**同一环域**内唯一吗？"（对照易错卡第 5 条）→ S2 直观预演："系数被围道积分锁死"的图像 → S3 条件精读：两个双无穷级数在**同一环域**收敛到同一函数 ⇒ 系数逐项相等 → S4 骨架通读：系数公式 aₙ=(1/2πi)∮f(ζ)/(ζ−z₀)^{n+1}dζ 只依赖 f 与环域 → 两列系数同源 ⇒ 相等 → S5 L1 选择题（唯一性辨析）→ S6 例 5.5（由系数读阶：主部两项 ⇒ 二阶极点）→ S7 L2 句型；L3/L4 缓开（依赖 Laurent 系数公式形式化落地）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『Laurent 展开是否唯一？』✓ 在同一环域内唯一；✗ 不唯一；✗ 仅 Taylor 唯一（= yaml layers.L1） | 能用系数公式说明唯一性即通过（原 criterion） |
| L2 | 句型填空：『**系数公式**唯一决定系数 ⇒ 同环域两展开系数相等』 | 能补全句式并解释"不同环域不同展开"为何不与唯一性矛盾（= yaml layers.L2） |
| L3 | 缓开（依赖 statement-only 的 `ch05-laurent-coeff` 桥接落地；yaml layers.L3 为 Hole 占位） | — |
| L4 | 缓开；预告提示链：①写出两列系数公式 ②被积函数相同 ③逐项相等 | — |

**L1 自足性 checklist**：✓ 推论证明覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.8 定理 5.7 与孤立奇点分类三定理（分类 / 可去判别 / 极点的阶）

`ch05-singularity-classification`（定理 5.7）· step `ch05-singularity-class-01 Laurent 主部项数（proof）`；`ch05-removable-singularity`（定理 5.7 可去）· step `ch05-removable-sing-01 Laurent 系数 + ML 估计（proof）`；`ch05-order-pole`（定义 5.4 极点阶）· step `ch05-order-pole-01 Laurent 展开 + 增长估计（proof）` · 就绪度：三条均 **statement-only**（`Chapters/Ch05.lean` 证明体均为 `ComplexToolkit.Hole`；完整分类依赖 Laurent 展开 + Weierstrass 定理——Mathlib 缺口）。合并理由：同就绪度且同型（Laurent 主部结构的三个侧面——分类表、可去判别、极点阶）。

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问 4 后半："孤立奇点分几类？每一类在 Laurent 系数上留下什么'指纹'？"（qmd 5.1.6） |
| S2 直观预演 | 物理锚点 5.1：极点=共振/束缚态（Breit–Wigner 峰）、本质奇点=非微扰效应（瞬子）；三类奇点的极限行为对照表（qmd 定理 5.7 表） |
| S3 陈述精读 | 条件清单：穿孔圆盘 D*(z₀,r) 全纯；分类按**主部项数**（零/有限/无穷）；极点阶 m 与简单极点；对照易错卡第 6 条（m 阶极点的留数 a₋₁ 可能为零） |
| S4 骨架通读 | 分类由主部项数直接给出；可去：有界 ⇒ \|a₋ₙ\|≤Mρⁿ→0 ⇒ 负幂系数全零（Riemann 可去奇点定理，qmd 标"提案"）；极点：g=(z−z₀)^m f 在 z₀ 可去且 g(z₀)=a₋ₘ≠0 ⇒ \|f\|∼\|a₋ₘ\|/\|z−z₀\|^m→∞；本质：Weierstrass 定理（**选读**）值域稠密 ⇒ 极限不存在 |
| S5 填空参与 | L1 选择题 ×3（主部特征 / 有界函数性质 / 极点阶特征）；习题 5.13（e^{1/z} 本质奇点，双路径极限）承担辨析 |
| S6 例题巩固 | 例 5.3（响应函数的两个简单极点与主部）与例 5.5（e^z−1)/z³ 二阶极点）→ 习题 5.5（三个函数的奇点分类）、5.22 |
| S7 选学深化 | L2 句型 → L3/L4 缓开（statement-only，题面预告） |

**四层规格与预期结果**：

条目 A　`ch05-singularity-classification`（定理 5.7）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『三类孤立奇点的 Laurent 主部分别有什么特征？』✓ 零/有限项/无穷多项；✗ 零/无穷多项/有限项（= yaml layers.L1）；干扰项：忘记极点的阶数定义（= steps distractors） | 能根据 Laurent 主部项数正确分类三类孤立奇点即通过（原 criterion） |
| L2 | 句型填空：『主部项数：**零→可去，有限→极点，无穷→本质**』 | 能补全句式并各配一例（sin z/z 型、1/z² 型、e^{1/z} 型）（= yaml layers.L2） |
| L3 | 缓开（statement-only） | — |
| L4 | 缓开（yaml layers.L4"独立证明孤立奇点分类定理（选读）"待桥接后开） | — |

条目 B　`ch05-removable-singularity`（定理 5.7 可去）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『有界穿孔圆盘上的全纯函数有什么性质？』✓ 可去奇点；✗ 极点；✗ 本质奇点（= yaml layers.L1） | 能用 ML 估计说明有界 ⇒ 主部系数为零即通过（原 criterion） |
| L2 | 句型填空：『**有界** ⇒ 负幂系数**趋于零** ⇒ 主部**恒为零** ⇒ **可去**』 | 能补全句式并写出 \|a₋ₙ\|≤Mρⁿ 的估计来历（= yaml layers.L2 + hints） |
| L3 | 缓开（statement-only；qmd 骨架中"Riemann 可去奇点定理"标"提案"——登记状态随回写核对，§6 口径 10） | — |
| L4 | 缓开（yaml layers.L4"独立证明 Riemann 可去奇点定理（选读）"） | — |

条目 C　`ch05-order-pole`（定义 5.4 极点阶）：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『m 阶极点的 Laurent 特征是什么？』✓ a₋ₘ≠0 且 aₙ=0（n<−m）；✗ aₘ≠0 且 aₙ=0（n>m）；✗ 无穷多项（= yaml layers.L1）；干扰项：混淆零点阶与极点阶的符号约定（= steps distractors） | 能写出极点阶数的定义（主部有限项、最高负幂 m、ord 记 −m）即通过（原 criterion 动词操作化） |
| L2 | 句型填空：『主部**有限项非零**，最高负幂次为 **m**』 | 能补全句式并对 1/(z²+1) 在 z=i 指认 m=1（习题 5.8） |
| L3 | 缓开（statement-only） | — |
| L4 | 缓开（yaml layers.L4"独立证明极点阶数定理（选读）"） | — |

**L1 自足性 checklist**：✓ 定理 5.7 表格 + 证明骨架覆盖三 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.9 命题 5.1　零极点阶的运算

`ch05-order-mul`（命题 5.1）· step `ch05-order-mul-01 亚纯函数阶数运算（proof）` · 就绪度：**statement-only**（证明体为真实陈述 + `ComplexToolkit.Hole`，需亚纯函数定义的形式化——§6 口径 7）。

**步骤序列**：S1 问题引入："阶在乘除法下怎么变？"（qmd 5.1.6）→ S2 直观预演：带符号"零点计数器"——零点计 +m、极点计 −m，乘除即加减 → S3 条件精读：f、g 在 z₀ 附近亚纯（qmd 标"提案"；术语表已收录"亚纯函数"，§6 口径 10）；公式 ord(fg)=ord f+ord g、ord(f/g)=ord f−ord g → S4 骨架通读：由 Taylor/Laurent 展开 f=(z−z₀)^m f₁、g=(z−z₀)^n g₁（f₁,g₁ 在 z₀ 非零）→ fg=(z−z₀)^{m+n}f₁g₁ → 阶相加 → S5 填空参与：填空 5.5〔L2〕（计算 ord₁ f=2、ord₁ g=−1、ord₁(fg)=1 并验证加法公式；qmd 所标 step id 待对齐，§6 口径 3）→ S6 习题 5.6（(z−1)³sin z / (z²(z+2)) 的三个点）→ S7 L2 句型；L3/L4 缓开（statement-only）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『ord(fg) 与 ord(f)、ord(g) 的关系？』✓ 相加；✗ 相乘；✗ 取最大（= yaml layers.L1）；干扰项：忘记极点阶数为负（= steps distractors） | 能用 Laurent/Taylor 展开验证阶数加法公式即通过（原 criterion） |
| L2 | 句型填空：『零极点阶数**带符号相加**（除法相减）』 | 能补全句式并完成填空 5.5 的验算（= yaml layers.L2） |
| L3 | 缓开（statement-only：需亚纯函数定义的形式化落地） | — |
| L4 | 缓开 | — |

**L1 自足性 checklist**：✓ 命题正文 + 填空 5.5 覆盖 step（展开验证一句话可讲）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

---

## 3. L1 自足性验证记录（章级汇总）

| yaml 条目（id · label） | 正文载体（无孤儿步骤） | 逐步 intent 可讲 | exit_check.L1 纸笔可达成 | 术语合规 | 可复述证明链 | 结论 |
|---|---|---|---|---|---|---|
| ch05-cauchy-hadamard · 定理 5.1 | ✓ 证明骨架 + 填空 5.1 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-radius-ratio · 推论 5.1 | ✓* 推论正文公式与说明句覆盖 step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-power-series-analytic · 定理 5.2 | ✓ 证明思路段（数学路线）+ 模块 6（Lean 路线 steps 01–03） | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-power-series-integral · 定理 5.2（积分） | ✓ 思路段末句 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-analytic-iff-taylor · 定理 5.3 | ✓ 证明骨架两方向 = steps 01–03 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-taylor-coeff · 定理 5.3（系数） | ✓ 证明骨架 + 填空 5.2、5.6 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-isolated-zeros · 定理 5.4 | ✓ 证明骨架 = steps 01–02 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-identity-theorem · 定理 5.5 | ✓ 证明骨架（S 开闭 + 连通）+ 填空 5.3 = steps 01–02 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-identity-theorem-seq · 定理 5.5（序列版） | ✓* 正文"等价表述"段给陈述，构造路线由卡 S4 与 L2 句型承担 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-laurent-expansion · 定理 5.6 | ✓ 证明骨架 + 填空 5.4 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-laurent-coeff · 定理 5.6（系数） | ✓ 骨架末段 + 推论 5.3 证明 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-laurent-unique · 推论 5.3 | ✓ 推论证明 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-singularity-classification · 定理 5.7 | ✓ 三类表 + 证明骨架 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-removable-singularity · 定理 5.7（可去） | ✓ 骨架可去条 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-order-zero · 定义 5.4（零点阶） | ✓ 定理 5.4 骨架 + 定义 5.4 = steps 01–02 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-order-pole · 定义 5.4（极点阶） | ✓ 骨架极点条 + 定义 5.4 = step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |
| ch05-order-mul · 命题 5.1 | ✓* 命题正文 + 填空 5.5 验算承担 step -01 | ✓ | ✓ | ✓ | ✓ | **通过** |

说明：①带 \* 的三条（比值公式、序列版、阶数运算）为一行推论，证明细节未在正文展开，其步骤路线由本篇 §2 各卡 S4 与 L1/L2 规格承担，建议随 R-02 回写在正文各补一句证明提示；②本章 yaml steps 混合"数学路线"与"Lean 桥接路线"两类 intent，后者（`ch05-power-series-analytic-01`、`ch05-analytic-iff-taylor-01`、`ch05-isolated-zeros-01`、`ch05-identity-thm-01` 等）在正文以数学思路兜底、在模块 6 选学节展开——判定为可讲、非孤儿，建议回写时在正文思路段加一句形式化路线对照；③全部〔L2〕填空（5.1–5.6）对 L1 学生以折叠示范兜底，不计入 L1 必做证据（细则 §1.6），本章 L1 必做集 = 各卡 L1 选择题规格；④评审签核待学科顾问完成（Stream S3 验证标准：作者 + 教学设计师 + 学科顾问）。

---

## 4. L2 句型模板与等价表述表（本章实例）

规范短语取自 `Ch05.yaml` 各定理 `layers.L2` 与 steps 的 `lemma`/`intent` 字段；等价表述为教学设计补充（判分按细则 §2.3：表内命中 → 规则判分；未命中 → 降级）。逐 step 覆盖（24 行）。

| # | 规范短语（模板答案） | 可接受等价表述 | 对应引理/定理 | step id |
|---|---|---|---|---|
| 1 | 『limsup 始终存在，取所有聚点的上确界』 | 上极限总存在；limsup 是最大聚点 | 根值判别法（实分析）+ limsup 性质 | ch05-cauchy-hadamard-01 |
| 2 | 『极限存在 ⇒ limsup = lim ⇒ 代入 Cauchy–Hadamard』 | 极限存在时上极限等于极限，直接代入半径公式 | limsup = lim（极限存在时） | ch05-radius-ratio-01 |
| 3 | 『构造 HasFPowerSeriesOnBall（把系数序列注册为形式幂级数）』 | 把 a:ℕ→ℂ 转为形式多线性级数 | HasFPowerSeriesOnBall.ofSeqComplex | ch05-power-series-analytic-01 |
| 4 | 『由 HasFPowerSeriesOnBall.analyticAt，幂级数在圆盘内全纯』 | analyticAt 推出 DifferentiableAt；对每点用引理 | HasFPowerSeriesOnBall.analyticAt | ch05-power-series-analytic-02 |
| 5 | 『iteratedDeriv 逐项求导：系数 descFactorial、幂次降 k』 | k 阶导数级数 = Σ n(n−1)⋯(n−k+1)aₙ(z−z₀)^{n−k} | HasFPowerSeriesOnBall.iteratedDeriv | ch05-power-series-analytic-03 |
| 6 | 『紧子集上一致收敛 ⇒ 积分与求和可交换』 | Weierstrass M-判别法给一致收敛，交换积分求和 | 一致收敛 + 积分交换 | ch05-power-series-integral-01 |
| 7 | 『由 analyticAt_iff_hasFPowerSeriesOnBall 桥接全纯与局部幂级数』 | AnalyticAt 的定义即局部 HasFPowerSeriesOnBall | analyticAt_iff_hasFPowerSeriesOnBall | ch05-analytic-iff-taylor-01 |
| 8 | 『系数唯一性给出 aₙ = f⁽ⁿ⁾(z₀)/n!』 | 幂级数系数由高阶导数公式锁定 | 第 4 章高阶导数公式 + 幂级数唯一性 | ch05-analytic-iff-taylor-02 |
| 9 | 『局部 Taylor ⇒（定理 5.2）局部全纯 ⇒ 全纯』 | 幂级数全纯，局部性质拼成全局 | HasFPowerSeriesOnBall.analyticAt | ch05-analytic-iff-taylor-03 |
| 10 | 『高阶导数公式 → 几何级数展开 → 逐项积分 → 比较系数』 | Cauchy 导数公式算系数；展开条件 \|z−z₀\|<\|ζ−z₀\| | Cauchy 高阶导数公式 + 幂级数唯一性 | ch05-taylor-coeff-01 |
| 11 | 『AnalyticAt.isolatedZeros_or_eq_zero：零点孤立或邻域内恒为零』 | 要么孤立要么局部恒为零，由"不恒为零"排除后者 | AnalyticAt.isolatedZeros_or_eq_zero | ch05-isolated-zeros-01 |
| 12 | 『提取 (z−z₀)^m g(z)，g(z₀)≠0，由 g 连续性得孤立』 | 首项非零因子提出，剩余部分在某邻域非零 | Taylor 展开 + 连续性 | ch05-isolated-zeros-02 |
| 13 | 『令 h=f−g，h 全纯且在有聚点的集合上为零 ⇒ h≡0』 | 全纯之差仍全纯；有聚点零点集 ⇒ 恒等 | AnalyticOn.eqOn_of_preconnected | ch05-identity-thm-01 |
| 14 | 『全纯函数之差全纯（减法封闭）』 | h=f−g 的全纯性由 AnalyticOn 对减法封闭保证 | AnalyticOn 减法封闭 | ch05-identity-thm-02 |
| 15 | 『构造 s={z_seq n}，z₀ 是聚点 ⇒ 用集合版』 | 收敛且不取值的零点序列的值集有聚点 | Set.range + Accumulate | ch05-identity-thm-seq-01 |
| 16 | 『挖洞圆环 → 内外圆积分 → 几何级数展开 → 逐项积分』 | 外圆正幂、内圆负幂；负号来自 ζ−z=−(z−ζ) | 第 4 章挖洞圆环版 Cauchy 积分公式 | ch05-laurent-exp-01 |
| 17 | 『逐项积分 + 圆周积分基本结果（k=−1 给 2πi）』 | ∮(ζ−z₀)^k dζ = 2πi 当且仅当 k=−1，其余为 0 | 围道积分基本结果 | ch05-laurent-coeff-01 |
| 18 | 『系数公式唯一决定系数 ⇒ 同环域展开唯一』 | aₙ 由围道积分确定，与展开方式无关 | Laurent 系数公式（推论 5.3 证明） | ch05-laurent-unique-01 |
| 19 | 『主部项数：零→可去，有限→极点，无穷→本质』 | 负幂系数全零 / 最高负幂 m / 无穷多负幂 | Laurent 主部结构 | ch05-singularity-class-01 |
| 20 | 『有界 ⇒ 负幂系数趋于零 ⇒ 主部恒为零 ⇒ 可去』 | \|a₋ₙ\| ≤ Mρⁿ → 0，故 a₋ₙ=0 | Laurent 系数 + ML 估计 | ch05-removable-sing-01 |
| 21 | 『Taylor 展开找第一个非零系数 m=min{n:aₙ≠0}』 | 首个非零系数下标即零点阶 | Taylor 展开 | ch05-order-zero-01 |
| 22 | 『g(z₀)=a_m≠0，由连续性 g 在邻域内非零』 | 提取因子后剩余部分连续且不取零 | 连续性 + 零点孤立性 | ch05-order-zero-02 |
| 23 | 『主部有限项非零，最高负幂次为 m』 | a₋ₘ≠0 且 aₙ=0（n<−m）；(z−z₀)^m f 可去且非零 | Laurent 展开 + 增长估计 | ch05-order-pole-01 |
| 24 | 『零极点阶数带符号相加（除法相减）』 | ord(fg)=ord f+ord g；f/g 相减 | 亚纯函数阶数运算 | ch05-order-mul-01 |

表注：①引理名列以 yaml `lemma` 字段为准，其中 `HasFPowerSeriesOnBall.ofSeqComplex`、`HasFPowerSeriesOnBall.iteratedDeriv`、`analyticAt_iff_hasFPowerSeriesOnBall`、`AnalyticAt.isolatedZeros_or_eq_zero` 等在 `Chapters/Ch05.lean` 中带"TODO: 核验"标记、未编译验证（§6 口径 6）——判分映射以 S4 对 pin 版 Mathlib `#check` 通过者为准（细则 §6）；②填空 5.6（qmd 5.5"B 层"节）即上表 #10（配合 #8）的受控自然语言训练，其三步框架与 yaml layers.L2 句式一致；③与 Ch04 范本 §4 的 Liouville 案例同理，若注释名与编译名不一致，以编译通过者为准并随 R-02 回写。

---

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 章级目标（qmd 5.0） | 操作化（白名单动词，R-05） | 支撑的定理级 `exit_check` | 题目级证据（操作化） |
|---|---|---|---|
| **A3**（数学，必达；原文用"掌握/理解/会写/会分类"，此处操作化） | ①能写出 1/R=limsup\|aₙ\|^{1/n} 并计算给定级数的 R；②能说明一致收敛保证逐项求导/可积并写出导数级数形式；③能复述解析 ⇔ 局部 Taylor 两方向路线，写出 aₙ=f⁽ⁿ⁾(z₀)/n! 与几何级数展开条件；④能说明零点孤立性（因子提取）与恒等定理（内部聚点）并用于刚性命题；⑤能在给定环域写出 Laurent 展开并指认主部；⑥能按主部项数分类奇点并计算零极点阶 | 定理 5.1–5.7、推论 5.1/5.3、定义 5.4（两目）、命题 5.1 共 17 条的 `exit_check.L1`（待回填/statement-only 条目按就绪度开 L1–L2） | 填空 5.1–5.5；各卡 L1 选择题规格 ×17（§2）；例 5.1–5.5；习题 5.1–5.8、5.13–5.16、5.23–5.24 |
| **B2**（物理，必达；原文用"理解/预埋"，此处操作化） | 能指认"Laurent 主部 = 响应函数奇点结构"；能翻译"极点=共振/束缚态、留数=共振强度、本质奇点=非微扰效应"为物理对应陈述；能复述 Breit–Wigner 峰与半高全宽 Δω=γ 的来源 | 非定理级——物理锚点 T5 卡预期（S2 指认 + S3 翻译 + S4 复述） | 物理锚点 5.1 的 4 条可复用结论；例 5.3；习题 5.11、5.12、5.17、5.18、5.22 |
| **C0**（形式化，全体；纸笔） | 能不翻正文复述本章问题清单与知识地图主干；完成全部〔L1〕必做集 | 17 条 `exit_check.L1` | 各卡 L1 选择题；填空 5.1–5.5（〔L2〕标注者以折叠示范兜底，细则 §1.6） |
| **C1**（选学；受控自然语言，原"B 层"，=L2） | 能用受控句式补全定理引用型证明（等价表述表命中） | 17 条 `exit_check.L2`（本篇按就绪度全部开 L2） | 填空 5.6〔L2〕；§4 等价表述表 24 条；各卡 L2 规格 |
| **C2**（选学；Lean 填空，原"C 层"，=L3） | 能用 `apply`/`exact`/`rw`/`calc` 补全 Lean 填空 | —— 就绪度收缩：**本章 0 条已桥接，正式 L3 全线缓开** | 关卡 5.2/5.3 以"填引理名"型候选并标注"规范证明待回填"；关卡 5.1 待 id 对齐（§6 口径 3）；关卡 5.4 为"读代码"选读（不计入达成）；习题 5.19/5.20 登记为预告 |
| **C3**（拔高；独立形式化，=L4） | 能独立形式化一个小定理（陈述类型匹配 + 零 sorry） | —— 缓开（就绪度收缩） | 习题 5.21 预告；各卡"预告提示链"为 L4 降级准备 |

聚合核对：A3 的六个操作化子目标由 17 条 `exit_check.L1` 聚合覆盖（17/17 纸笔可达成）；C0/C1 由对应层判据覆盖；**C2/C3 受就绪度收缩**（0 已桥接 / 11 待回填 / 6 statement-only），以"候选 + 标注"形态预埋——这是总纲 §1.4 优先于 §1.3 的设计行为，不是覆盖缺口，S2 回填后按各卡 L3/L4 规格重开；**B2 无定理级判据**，由 T5 卡预期承担（总纲 §1.2 的预期设计）。A3 原文的黑名单动词（掌握/理解/会）已按 R-05 操作化为白名单动词，章级目标原文语义不变。

---

## 6. 规范符合性自检

- [x] 内容清单覆盖 qmd 全部定义/定理/推论/命题/注（§1 末核对行：定义 5.1–5.4、定理 5.1–5.7、推论 5.1–5.3、命题 5.1、注 5.1）、例题（5）、物理锚点（1）、习题（24）、卡片（16+6），无遗漏；
- [x] 每条 T2 定理（17 条 proof-ir 条目）完成设计卡与四层预期结果（9 卡承载，同型同就绪度合并并注明理由；statement-only/待回填按总纲 §1.4 收缩并显式登记）；
- [x] 引用的 step id：proof-ir 24 个 step id 全部被文档覆盖（YAML 24 = LEAN 24，"yaml 有而 doc 未引"为空）；doc 侧唯一 id 共 24（无孤儿 id，早期 §6 口径 3 登记的 3 个 qmd 侧孤儿 id 已随上游修复清零）；
- [x] L1 自足性 checklist 逐定理通过（§3，17/17；三条一行推论的证明链由卡片承担并登记回写建议，评审签核留待学科顾问）；
- [x] 章级目标能被定理级 `exit_check` 聚合支撑（§5；C2/C3 的收缩为就绪度约束的预期行为，显式登记）；
- [x] 术语、符号来自 SSOT；层名统一 L1–L4（"B 层/C 层"仅以"（原"B 层"，=L2）"式映射出现；qmd 关卡标题"（L3）"为真实层标注）。

**本章发现的口径问题**（只登记，不修改上游）：

> **✅ 修复销项（2026-10-07）**：本节登记问题已由上游口径修复执行完毕（方案与执行记录见 Channel 4 工作区底稿；状态总览见 README §4 修复状态段）。以下登记保留为**历史记录**。本章要点：口径 3（R-08 映射表）已修复——qmd 孤儿 id 清零、关卡 5.3 错位改正、关卡 5.4 骨架与恢复后的规范陈述同步；口径 4/5/6/7/8/10（层标注、跨章引用、文件头、占位陈述改真、骨架 Hole 化、提案标记）与口径 9（G-01/G-02 数学勘误，**待学科顾问复核**）已修复。遗留：Statements/Ch05 两条陈述同步、layers.L3 过渡题面旧引理名（工作区执行记录遗留 1/2）。

1. **exit_check 形态待回写（R-02）**：17 条 `exit_check` 均为 `{is_L1_self_contained, criterion}` 旧形态；本篇已按统一四层形态改写（L1 保留原判据文字、L2–L4 按层深取自 yaml `layers` 与就绪度裁剪），proof-ir 待下一轮回写。
2. `Ch05.yaml` 头部 `entry_layer` 旧值 C，为 A/B/C 旧口径（R-04，同 Ch04）；2026-10-07 已统一改为 L3。

7. `laurent_coeff_formula` 与 `order_mul` 的证明体为真实陈述 + `ComplexToolkit.Hole`（2026-10-07 已由此前的占位陈述 `True := by trivial` 修复）：机械规则"零 `sorry`/`Hole` = 已桥接"对此不适用；本篇按文件内 `statement-only` 注释判定为 statement-only。
8. qmd 模块 6 关卡 5.1–5.3 的骨架以待填位用 `sorry` 占位；按细则 §3.2，骨架占位应使用 `ComplexToolkit.Hole`（学生交付中出现 `sorry` 判为失败）。随骨架定型回写。
9. 正文勘误建议两则：①qmd 定义 5.1"当 z=z₀ 时级数恒为零"疑为笔误（n=0 项给出 a₀，级数和应为 a₀）；②qmd 填空 5.1 的振荡例（aₙ 在 1、2 之间振荡）中 \|aₙ\|^{1/n}→1，普通极限存在，未能例证 limsup 的必要性——建议改为 aₙ 在 1 与 2ⁿ 之间振荡（此时 \|aₙ\|^{1/n} 在 1 与 2 间振荡，lim 不存在而 limsup=2）。
11. 命名风格：部分定理 id 与其 step id 前缀缩写不一致（`ch05-identity-theorem` ↔ `ch05-identity-thm-*`、`ch05-laurent-expansion` ↔ `ch05-laurent-exp-*`、`ch05-singularity-classification` ↔ `ch05-singularity-class-*`）——yaml↔lean 两侧一致，不影响五点追溯，仅登记备查。
12. 对照说明：`Ch05.yaml` 的 `difficulty` 为数值标度（2–4），非 L1/L2 字符串——无 R-01 混层问题，无需按 R-01 处理。

---

### 历史记录（已闭环，2026-10-07）

以下原 §6 登记条目对应的问题已由上游口径修复（2026-10-07）完成，仅作历史留存，不再作为待办：

3. **R-08 映射表（qmd 侧 step id 与 proof-ir 分裂）**：qmd 模块 6 与填空所标 step id 与 yaml 不一致，登记如下（不强行改写上游；正文覆盖一律以定理级 id + yaml step id 描述）：

   | qmd 位置 | qmd 所标 id | 内容对应 yaml 条目 | 归因 |
   |---|---|---|---|
   | 填空 5.5 | `ch05-order-01` | `ch05-order-zero-01`/`ch05-order-zero-02`（单个阶的计算）与 `ch05-order-mul-01`（验证部分） | qmd 先行命名，yaml 定稿拆分为零点阶/极点阶/运算三条，qmd 未回改 |
   | 填空 5.6 | `ch05-verbose-taylor-01` | `ch05-taylor-coeff-01`（其 L2 句式，配合 `ch05-analytic-iff-taylor` 系列） | qmd 为 L2 篇独立编号，yaml 未收此条 |
   | 关卡 5.1 | `ch05-analytic-pseries-01` | `ch05-power-series-analytic-01`/`ch05-power-series-analytic-02` | qmd 命名与 yaml 定稿名不同 |
   | 关卡 5.3 | `ch05-identity-thm-02` | 填空内容（填 `eqOn_of_preconnected`）对应 `ch05-identity-thm-01`；`ch05-identity-thm-02`（之差全纯）为前置已有行 | qmd 标注错位一位 |

   归因补充：本章 **yaml↔lean 无分裂**（两侧 24/24 一致），分裂仅发生在 qmd↔yaml。因此自检命令的预期输出为："doc 有而 yaml 缺"恰为上表前三个 qmd 侧 id（`ch05-order-01`、`ch05-verbose-taylor-01`、`ch05-analytic-pseries-01`）；"yaml 有而 doc 未引"为空。（修复后：qmd 侧孤儿 id 清零，关卡 5.1/5.3 标注已对齐。）

4. 填空 5.4 标注〔L3〕但形态为纸笔填空（负号来源辨析）；按细则 §1.6〔Ln〕=最低交互层的语义应标〔L2〕——其 Lean 侧 `ch05-laurent-exp-01` 为 statement-only，正式 L3 缓开。建议随 R-02 回写更正标注。（修复后：qmd 填空 5.4 已标〔L2〕。）

5. 跨章引用编号：qmd §5.1.2 证明思路引"第 4 章定理 4.7 的推论"支撑逐项求导，但 Ch04 定理 4.7 为 Morera 定理、一致收敛保持全纯性为定理 4.8（qmd §5.1.3 填空 5.2 提示引"定理 4.8"正确）。建议回写更正。（修复后：qmd §5.1.2 已改引"第 4 章定理 4.8"。）

6. `Chapters/Ch05.lean` 文件头声称五组定理"直接桥接 Mathlib"，但对应证明体当前均为 `sorry`（带 `-- TODO: 核验` 注释）。按总纲 §1.4"证明现状"判定，本篇登记为**待回填**；建议回写时同步文件头与实际状态，并随 R-02 处理"TODO: 核验"引理名（涉及 §4 表注①所列各引理）。（修复后：文件头过时表述已删，就绪度口径以 §1 证明现状判定为准。）

10. 术语提案标记滞后：qmd 命题 5.1 标"meromorphic（**提案**）"，但术语表已收录"亚纯函数 meromorphic"（章 5，Lean: `MeromorphicOn`）；"Riemann 可去奇点定理"为定理名、未入术语表（可不录）。建议随 R-02 清理提案标记。（修复后：命题 5.1 的"提案"标记已清，术语表口径已同步。）

</details>
