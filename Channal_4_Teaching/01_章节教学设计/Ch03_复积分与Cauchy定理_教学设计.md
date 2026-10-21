# 第 3 章 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写（结构与文风对齐 Ch04 试点范本）。
>
> **版本**：v1.0 · **日期**：2026-10-06
>
> **上游**：`Channal_3_Content\01_教材正文\Ch03_复积分与Cauchy定理.qmd` ／ `02_形式化实现\Statements\Ch03.lean` ／ `02_形式化实现\Chapters\Ch03.lean` ／ `03_步骤元数据\proof-ir\Ch03.yaml`
>
> **章属性**：核心层 · 非 `lean-optional` · 层深 L1–L4（受就绪度收缩：已桥接 3 ／ 待回填 1 ／ statement-only 6，见 §1 总表）· 下游依赖：`Ch04.yaml` 的 `depends` 引用本章 step `ch03-ml-est-01`、`ch03-goursat-rect-04`、`ch03-cauchy-disk-05`，三者在 §2 对应卡完整覆盖
>
> **术语口径**：层名一律 L1–L4。正文 3.5 节名"B 层"= L2 句型填空、"C 层"= L3 Lean 关卡（Channel 1 A/B/C 旧口径映射：A=L1、B=L2、C=L3；引用节名时照实并加映射注记）；qmd 3.5.2 关卡标题"（L1）（L2）"实为难度标注（R-03）；本章 yaml `difficulty` 字段已为数字标度 2–4（无 R-01 的 L1/L2 字符串混用）；学习目标编号 C0–C2 为 Channel 1 目标编号（非层名，README §2.1 口径）。qmd 节号采用"3.0 章首导航 / 3.1 正文论述"式版式号，引用节名照实。

---

## 1. 内容清单与教学方式总表

<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
历史就绪度判定（2026-10-07，非当前验收）依据 `Chapters/Ch03.lean`（总纲 §1.4）：**已桥接** = goursat_rect（定理 3.4，桥接 Mathlib 矩形 Cauchy–Goursat）、cauchy_disk（定理 3.7，桥接圆周引理）、cauchy_rect（定理 3.8，复用定理 3.4）；**待回填**（`sorry`）= path_independence（定理 3.3；lean 注释自标 statement-only，三态歧义登记 §6 口径问题 6）；**statement-only**（`ComplexToolkit.Hole`）= ml_estimate（3.1）、ftc_of_hasDerivAt（3.2）、disk_hasPrimitives（3.6）、circleIntegral_inv（3.9）、logBranch_integral（3.10）；goursat_triangle（定理 3.5）已恢复真实陈述（三边积分和为零，2026-10-07 R-18 修复），证明体为 `ComplexToolkit.Hole` 占位，仍按 statement-only 口径教学。

| 载体（qmd/lean） | 名称 | 类型 | 教学方式 | 层深（裁剪后） | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| 定义 3.1/3.2/3.3、命题 3.1 | 曲线/分段 C¹/围道、复积分、原函数；积分基本性质 | T1（命题 3.1 为 T2 陈述级） | M1（辅 M7） | L1 | —（无 proof-ir 条目，登记 §6 口径问题 11） | 易错卡第 3/4 条辨析 |
| 定理 3.1 | 积分估值（ML 不等式） | T2/T3 | M2+M3（辅 M4/M6） | L1–L2（L3/L4 缓开） | statement-only | 填空 3.1〔L1〕；正文 3.5.1 句型填空（=L2）；关卡 C1（预置） |
| 定理 3.2 | 复积分的微积分基本定理 | T2 | M2+M3 | L1–L2（L3/L4 缓开） | statement-only | 填空 3.2〔L1〕（绑 `ch03-path-independence-01`；定理 3.2 证明骨架锚 `ch03-primitive-02`，2026-10-07 R-19 闭环） |
| 定理 3.3 | 路径无关 ⇔ 原函数 ⇔ 闭围道积分为零 | T2 | M2+M3（辅 M5） | L1–L2（L3/L4 缓开） | 待回填（`sorry`，2026-10-07 R-17 三态口径统一为待回填） | — |
| 定理 3.4 | Goursat 定理（矩形版） | T2 | M2+M3 | L1–L4 | 已桥接 | 填空 3.3〔L2〕（绑 `ch03-goursat-rect-04`，2026-10-07 R-19 闭环）；关卡 C2；习题 3.24 |
| 定理 3.5 | Goursat 定理（三角形版） | T2 | M2 | L1–L2（L3/L4 缓开） | statement-only（真实陈述 + Hole 占位，2026-10-07 R-18 修复） | 证明思路段锚 `ch03-goursat-tri-03`（2026-10-07 补锚） |
| 定理 3.6 | 圆盘内原函数存在性 | T2 | M2+M3 | L1–L2（L3/L4 缓开） | statement-only | 填空 3.4〔L2〕（绑 `ch03-disk-hasPrimitives-05`，2026-10-07 R-16 拆分后正绑） |
| 定理 3.7 / 3.8 | Cauchy 定理（圆盘版 / 矩形版）——本章主定理 | T2 | M2+M3（辅 M5） | L1–L4 | 已桥接（3.8 复用 3.4） | 填空 3.5〔L3〕；关卡 C3；3.8 填 `exact goursat_rect …` |
| 定理 3.9 | 基本积分 ∮dz/(z−a)=2πi | T2 | M2+M4 | L1–L2（L3 预置"填引理名"型） | statement-only | 关卡 C4（预置） |
| 定理 3.10 | 对数分支积分（陈述级） | T2 | M2 | L1–L2（L3/L4 缓开） | statement-only（依赖 LogBranch 待实现） | — |
| 例 3.1–3.5 | 计算/辨析/物理/综合×2 | T4 | M4 | L1 | — | 同型习题：3.2、3.11/3.15、3.18/3.19、3.6/3.10、3.7/3.14 |
| 物理锚点 3.1 | 保守场与路径无关 | T5 | M5（辅 M1） | L1 | — | 可复用结论 2 条 |
| 知识卡片 | 12 术语 + 4 易错 | T8 | M7 | L1 | — | 自测 |
| 习题 3.1–3.24 | 10 计算 / 7 概念 / 5 物理 / 2 形式化 | T6 | M4（自主练习） | L1；形式化题 L3 | — | 3.23 绑关卡 C1、3.24 绑关卡 C2 |
| 正文 3.5.1（节名"B 层"，=L2） | ML 证明受控自然语言填空【A】【B】 | T7 | M6 | L2 | — | 候选 (a)–(d) |
| 正文 3.5.2（节名"C 层"，=L3） | 关卡 C1–C4 | T7 | M6 | L3 | C2/C3 正式可开；C1/C4 预置待回填 | 标题"（L1）（L2）"为难度标注（R-03） |
| 可视化/结构 | 章首全景（文字）、问题引入、学习目标、知识地图（mermaid）、延伸阅读 | T9/T10 | M1/M7 | L1 | — | 学习目标操作化按 R-05（§5） |

> 覆盖核对：qmd 全部定理（3.1–3.10）、定义（3.1–3.3）与命题（3.1）、例题（例 3.1–3.5）、物理锚点（1）、习题（3.1–3.24，共 24）、知识卡片（12 术语 + 4 易错）、正文 3.5 的 L2/L3 各 1 篇均已入表，无遗漏。

---

## 2. 逐定理教学设计卡

每卡四块：定位（proof-ir 定理 id / steps 完整 id / 就绪度）→ 步骤序列（对齐 T2 卡 S1–S7，总纲 §2.2）→ 四层规格与预期结果（统一 `exit_check` 形态，总纲 §3.3；原 `criterion` 文字保留为 L1 判据）→ L1 自足性 checklist（章级汇总见 §3）。同型且同就绪度的定理 3.7/3.8 合并一卡（2.7），两定理的四层预期结果与 step id 分别给全。

### 2.1 定理 3.1　积分估值（ML 不等式）

`ch03-ml-estimate`（`Ch03.ml_estimate`）· step：`ch03-ml-est-01`（estimate·用区间积分的常界估计将 |∫| 压到 M·(b−a)；lemma `norm_integral_le_of_norm_le_const`）· 就绪度：**statement-only**（证明为 `ComplexToolkit.Hole`）→ 层深 L1–L2，L3/L4 缓开

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | 章首之问"沿分段 C¹ 曲线的复积分怎么定义、怎么**估计**？"（qmd 3.0）；实分析"积分的模 ≤ 最大值 × 长度"的旧知迁移（qmd 3.1.2 引言） |
| S2 直观预演 | "只要 \|f\| 有界、曲线够短，积分就小"的图像；为 3.1.4 四等分"挤死"误差与例 3.5 大圆极限预埋（qmd 3.1.2 末段） |
| S3 陈述精读 | 条件清单：f 在 γ 上连续；M 是 \|f\| 在 γ 上的**上界**而非最大值（对照易错卡第 4 条）；L(γ) 为弧长（圆周为 2πr） |
| S4 骨架通读 | 两步路线（= step intent）：模积分不等式 \|∫h\|≤∫\|h\| → 被积函数模拆因子 \|AB\|=\|A\|\|B\| → 常界代入 M∫\|γ′\|dt = M·L(γ) |
| S5 填空参与 | 填空 3.1〔L1〕（step `ch03-ml-est-01`：右端模不等式是否需要连续性？把被积函数模拆成两个因子用什么不等式？） |
| S6 例题巩固 | 例 3.5（ML 估计求极限：\|∫dz/(z²+1)\| ≤ πR/(R²−1) → 0，第 6 章 Jordan 引理雏形）→ 习题 3.7、3.14 同型模仿 |
| S7 选学深化 | L2 = 正文 3.5.1（节名"B 层"，=L2）句型填空【A】【B】；L3 = 关卡 C1（预置，见下表）；L4 缓开 |

**四层规格与预期结果**：

| 层 | 规格 | 预期结果（统一 exit_check 形态） |
|---|---|---|
| L1 | 选择题：『积分模的上界怎么由逐点界推出？』✓ M·(b−a)；✗ M；✗ (b−a)；✗ 0（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『直接用三角不等式逐点求和（过弱）』『忘记乘以区间长度 (b−a)』；填空 3.1〔L1〕为纸笔证据 | 能说出『积分模 ≤ 被积函数模的积分 ≤ M·(b−a)』即通过（= 原 `criterion`） |
| L2 | 句型填空（正文 3.5.1）：『逐点 ≤ M，积分模 ≤ 区间长 × M』；【A】= ‖∫h‖≤∫‖h‖、【B】= 假设"∀z∈γ, ‖f(z)‖≤M" | 能补全【A】【B】两空并用规范句式复述 ML 证明，且指认对应 step（= `exit_check.L2`） |
| L3 | 缓开 + 理由：statement-only。关卡 C1 预置"填引理名"型（`norm_integral_le_of_norm_le_const` 系），题面标注"规范证明待回填"；编译通过计入练习，正式 L3 待 Mathlib 桥接定型后重开 | — |
| L4 | 缓开（同上）；预告提示链：①模积分不等式 ②逐点上界代入 ③常数提出积分 | — |

**L1 自足性 checklist**：✓ 正文两步证明骨架 + 填空 3.1 覆盖 step（无孤儿）· ✓ intent 可纯文字讲 · ✓ `exit_check.L1` 纸笔可达成 · ✓ 术语合规（积分估值/围道等均出 SSOT）· ✓ 复述可行。**通过**。

### 2.2 定理 3.2　复积分的微积分基本定理（FTC）

<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
`ch03-ftc`（`Ch03.ftc_of_hasDerivAt`）· step：`ch03-primitive-02`（rewrite·链式法则把 (F∘γ)′ 化为 f(γ)γ′，再用实 FTC；lemma `HasDerivAt.scomp` + `intervalIntegral.integral_deriv_eq_sub`）· 就绪度：**statement-only**（`ComplexToolkit.Hole`）→ L1–L2，L3/L4 缓开

**步骤序列**：S1 "什么样的函数 f 能像实分析里那样拥有原函数 F 使 F′=f？"（qmd 3.0 问题引入）→ S2 "把复积分拉回实参数 t 上再回收"的图像（正文注记：γ 是实参数曲线，全纯 ⇒ 实可微，链式法则在实参数上用）→ S3 条件清单：F 在区域 Ω 全纯、F′=f、γ 为 Ω 内分段 C¹ 曲线；闭围道特例 ∮f dz=0 → S4 路线图（= step intent）：令 φ(t)=F(γ(t))，链式法则 φ′(t)=f(γ(t))γ′(t) → 实区间 FTC 得端点差 → 分段逐段相加、中间项相消 → S5 填空 3.2〔L1〕（名义绑定本定理 step `ch03-primitive-02`；正文锚位在定理 3.3 骨架之后、题面实考 (3)⇒(1) 的差商估计——锚位/绑定错位登记 §6 口径问题 8）→ S6 例 3.4 后半（原函数 z³/3 沿闭曲线回到起点解释积分为零）→ 习题 3.1、3.6 → S7 L2 句型深化（L3/L4 缓开，题面预告）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『复合函数的积分怎么用原函数求？』✓ 链式法则+FTC；✗ 直接积分；✗ ML 估计（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『跳过链式法则直接用 FTC（复合函数不满足条件）』『把复积分当作实部+虚部分别处理（可行但冗余）』 | 能说明『先对 F∘γ 求导再用实 FTC』即通过（= 原 `criterion`） |
| L2 | 句型填空：『由**链式法则**得 (F∘γ)′ = f(γ)·γ′，再用**实区间 FTC**得端点差 F(γb)−F(γa)』 | 能补全句式并说明"全纯 ⇒ 实可微"是链式法则可用的原因（= `exit_check.L2`） |
<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
| L3 | 缓开 + 理由：`ftc_of_hasDerivAt` 为 `ComplexToolkit.Hole`（statement-only；lean TODO 标注待核验 `HasDerivAt.scomp` 与区间 FTC 引理） | — |
| L4 | 缓开（同上） | — |

**L1 自足性 checklist**：✓ 证明骨架覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.3 定理 3.3　路径无关 ⇔ 原函数存在 ⇔ 闭围道积分为零

<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
`ch03-path-independence`（`Ch03.path_independence`）· step：`ch03-path-independence-01`（conceptual·路径无关 ⇔ 原函数存在，需区域内折线连通拓扑；lemma `IsPreconnected` + 折线连通）· 就绪度：**待回填**（证明体为 `sorry`；lean 注释自标 statement-only、yaml `layers.L3` 亦写 statement-only——三态歧义登记 §6 口径问题 6）→ L1–L2，L3/L4 缓开（两种口径下层深结论一致）

**步骤序列**：S1 "在什么条件下积分**独立于路径**？"（qmd 3.0）→ S2 物理锚点 3.1 先行：静电场做功只依赖起终点 ⇔ 存在标量势 φ（= 实分析的"原函数"）→ S3 条件清单：f 在**区域** Ω（连通开集）上连续、三条等价命题；对照 distractor"把『路径无关』与『积分恒为零』混淆"（路径无关是条件 2，闭围道积分为零是条件 3）→ S4 路线图：⇒ 由定理 3.2 两边都等于端点差；⇒ 把闭围道拆成两条同端点曲线；⇐（核心）固定 z₀ 沿折线定义 F(z)=∫f → 路径无关保证良定义 → 差商估计（连续性 + ML）得 F′=f → S5 填空 3.2〔L1〕（题面实考本定理 (3)⇒(1)：f 在 z 连续把 \|f(ζ)−f(z)\| 压到 ε，对线段 [z,z+h] 用 ML 得 ≤ε\|h\| 再除以 \|h\|→0；名义绑定 `ch03-primitive-02`，§6 口径问题 8）→ S6 例 3.2（1/z 在 ℂ∖{0} 全纯却无原函数、∮=2πi）→ 习题 3.11、3.15 → S7 L2 句型（L3/L4 缓开）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『路径无关与原函数存在的关系？』✓ 等价；✗ 路径无关更强；✗ 原函数更强（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『忽略区域连通性条件』『把「路径无关」与「积分恒为零」混淆』 | 能区分两个方向并各用一句话说明证明思路即通过（= 原 `criterion`） |
| L2 | 句型填空：『⇒ **构造 F 用 FTC**；⇐ **固定基点定义 F**（折线连通保证良定义），差商估计得 F′=f』 | 能补全双向句式并说出"区域连通性"在哪一步起作用（= `exit_check.L2`） |
| L3 | 缓开 + 理由：证明体为 `sorry` 且无"可填引理名"的现成 Mathlib 引理（需折线连通拓扑引理）；lean 注释自标 statement-only | — |
| L4 | 缓开（同上）；预告提示链：①⇒ 用 FTC ②⇐ 固定基点 + 路径无关保证良定义 ③连续性 + ML 压差商 | — |

**L1 自足性 checklist**：✓ 正文三方向证明骨架覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.4 定理 3.4　Goursat 定理（矩形版）

`ch03-goursat-rect`（`Ch03.goursat_rect`）· step：`ch03-goursat-rect-04`（proof·四等分 + ML 估计，由 Mathlib 矩形 Cauchy–Goursat 桥接；lemma `Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable`；deps: `ch03-ml-est-01`）· 就绪度：**已桥接**（零 `sorry`/`Hole`）→ 层深 L1–L4 全开

**步骤序列**：

| 步 | 本章落实 |
|---|---|
| S1 问题引入 | "Cauchy 定理的早期证明额外假设 f′ 连续，Goursat 的关键贡献是去掉这条假设"（qmd 3.1.4 引言）——呼应章首之问"当 γ 内部'没有奇点'时，为什么积分必然为零？" |
| S2 直观预演 | 四等分"挤死"图像：嵌套矩形列收缩到一点 z₀，4^k 与 4⁻ᵏ 两种幂相消使误差归零（M2+M1） |
| S3 陈述精读 | 条件清单：f 全纯于开集 Ω、闭矩形 R⊂Ω（边与坐标轴平行）、∂R 正向；对照 Mathlib 接口的可数例外集 s（对照 distractor"忘记处理可数个奇点"） |
| S4 骨架通读 | 路线图（= step intent）：四等分 → 内部公共边两两抵消 η₀=Ση⁽ʲ⁾ → 取**积分模最大**子矩形得 \|η₀\|≤4^k\|η_k\| → z₀ 处线性主部 + 可控误差 \|ρ\|≤ε_k\|z−z₀\| → 常数项/线性项由定理 3.2 积分为零 → ML 估计 \|η_k\|≤ε_kL²/4^k → \|η₀\|≤ε_kL²→0 |
| S5 填空参与 | 填空 3.3〔L2〕（正文锚位于本定理证明思路后；名义绑定 `ch03-goursat-tri-03`、题面问"子矩形"——锚位/绑定错位登记 §6 口径问题 8；教学上按本定理四等分步骤使用） |
| S6 例题巩固 | 例 3.4（矩形围道多项式积分为零 + z² 逐边验证）→ 习题 3.6、3.10、3.12 |
| S7 选学深化 | L2 句型『四等分 + ML 估计 + 迭代至零』→ L3 关卡 C2（习题 3.24）→ L4 独立桥接证明 |

**四层规格与预期结果**：

| 层 | 规格 | 预期结果（统一 exit_check 形态） |
|---|---|---|
| L1 | 选择题：『矩形围道积分为何为零？』✓ 四等分迭代；✗ 直接 FTC；✗ 三角不等式（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『直接用三角形 Goursat（本定理是矩形版）』『忘记处理可数个奇点』；填空 3.3〔L2〕对 L1 学生折叠兜底 | 能说明四等分迭代的思路并指出 ML 估计的作用即通过（= 原 `criterion`） |
| L2 | 句型填空：『**四等分** → 公共边**抵消** → 取**积分模最大**子矩形 → **ML 估计**迭代至零』 | 能补全句式并说出 \|η₀\|≤4^k\|η_k\| 与 ε_kL²/4^k 两处 4 的幂的来历（= `exit_check.L2`） |
| L3 | 关卡 C2（正文 3.5.2）：填 `Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable`（yaml `layers.L3`：`simpa only [smul_eq_mul] using …`；骨架对齐 `Chapters/Ch03.lean` `goursat_rect`：矩形集改写为 `reProdIm` + 内部开方块收缩 `DifferentiableAt` + 桥接）；qmd 题面骨架与 Chapters 的签名差异登记 §6 口径问题 10，判卷以 Chapters 为准 | 编译通过，且能对出 `ContinuousOn` 与 `DifferentiableAt` 两条假设各自对应正文哪一句（习题 3.24） |
| L4 | 提示链：①`ComplexToolkit.rectangle z w` 改写为 `Set.uIcc ×ℂ Set.uIcc` ②内部开方块 \ s 上收缩可微性 ③`simpa only [smul_eq_mul] using …` 桥接 | 独立给出与 `Chapters/Ch03.lean` 同构的桥接证明（陈述类型匹配、零 `sorry`/`Hole`） |

**L1 自足性 checklist**：✓ 正文"证明思路"段逐步覆盖 step 路线 · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.5 定理 3.5　Goursat 定理（三角形版）

<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
`ch03-goursat-triangle`（`Ch03.goursat_triangle`）· step：`ch03-goursat-tri-03`（proof·三边中点四等分取最大子三角形迭代（statement-only）；lemma 矩形化归（Goursat 思路）；deps: `ch03-goursat-rect-04`）· 就绪度：**statement-only**（2026-10-07 R-18 后陈述已恢复为三边积分等式，证明体为 `ComplexToolkit.Hole` 占位）→ L1–L2，L3/L4 缓开

**步骤序列**：S1 "教科书为什么从三角形出发？"（注 3.1：四等分最自然 vs 本教程与 Mathlib 接口一律用矩形版）→ S2 三边中点四等分图像（嵌套三角形直径以 1/2 缩小、面积以 1/4 缩小）→ S3 条件清单：闭三角形 T⊂Ω、f 全纯；显式声明"陈述已恢复（R-18），证明体为 Hole 占位，仅教学陈述级" → S4 路线图：与矩形版同构——中点四等分取最大 → 4^k 因子 → 线性主部 + ML 估计；yaml 化归路线：三角形内接矩形，由矩形 Goursat 推出（两路线分歧登记 §6 历史记录口径 9）→ S5 L1 参与以选择题承担（qmd 证明思路段锚 `ch03-goursat-tri-03`，2026-10-07 补锚）→ S6 习题 3.17（Morera 三角形版，预告第 4 章）→ S7 L2 句型（L3/L4 缓开）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『三角形围道积分怎么化归到矩形？』✓ 内接矩形；✗ 直接计算；✗ 三角不等式（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『直接用矩形版（需先化归）』『忽略三角形围道的定向』 | 能说明三角形→矩形的化归思路即通过（= 原 `criterion`） |
| L2 | 句型填空：『**内接矩形** + **矩形 Goursat**』（yaml 规范句式；正文"三边中点四等分"路线录入 §4 等价表述列） | 能补全句式并说明与矩形版同构的迭代结构（= `exit_check.L2`） |
| L3 | 缓开 + 理由：statement-only（证明体 `ComplexToolkit.Hole` 占位，无可判卷骨架） | — |
| L4 | 缓开（同上） | — |

**L1 自足性 checklist**：✓ 正文"证明思路"段覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**（R-18 恢复真实陈述后不影响 L1 纸笔自足）。

### 2.6 定理 3.6　圆盘内原函数存在性

`ch03-disk-hasPrimitives`（`Ch03.disk_hasPrimitives`）· step：`ch03-disk-hasPrimitives-05`（construction·用矩形 Goursat 建立路径无关，再定义 F 并求导；deps: `ch03-goursat-rect-04`）· 就绪度：**statement-only**（`ComplexToolkit.Hole`）→ L1–L2，L3/L4 缓开。（2026-10-07 R-16：原与定理 3.7 共用的 `ch03-cauchy-disk-05` 已拆分，本卡使用构造义专属 id。）

**步骤序列**：S1 "圆盘内的全纯函数一定有原函数吗？环形区域为何不行？"（对照易错卡第 3 条：还需圆盘/星形）→ S2 轴平行折线图像（从 z₀ 竖直走到 Re z 再水平走到 z；物理锚点：像求电位一样定义势函数）→ S3 条件清单：f 在开圆盘 D(z₀,r) 全纯；圆盘折线连通（对照 distractor"忽略单连通性"）→ S4 路线图（= step intent 三步）：轴平行折线定义 F(z)=∫_{Γ_z}f → 两条折线围成阶梯形区域、切成有限个小矩形，逐块用矩形 Goursat 后公共边两两抵消 ⇒ F 良定义 → 水平段差商 F(z+h)−F(z)=∫[z,z+h]f + 连续性/ML ⇒ F′=f → S5 填空 3.4〔L2〕（step `ch03-disk-hasPrimitives-05`，2026-10-07 R-16/R-19 拆分正绑）→ S6 习题 3.9（左半平面折线原函数 F′=1/z、求 F(−1)）→ S7 L2 句型；本定理是定理 3.7（圆盘版 Cauchy）的直接前提（L3/L4 缓开，题面预告）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『圆盘内怎么构造原函数？』✓ 固定基点积分；✗ 直接猜；✗ 引用 FTC（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『直接用 Cauchy 定理（循环论证）』『忽略单连通性』 | 能说明构造 F 的三步思路即通过（= 原 `criterion`） |
| L2 | 句型填空：『**固定基点定义 F** + **Goursat 证路径无关** + **求导**』（填空 3.4〔L2〕承担主证据） | 能补全句式并解释"逐块矩形相消"为什么需要矩形 Goursat（= `exit_check.L2`） |
| L3 | 缓开 + 理由：`disk_hasPrimitives` 为 `ComplexToolkit.Hole`（statement-only；lean TODO 标注待核验 `Complex.hasPrimitivesOn_ball` 或经矩形 Goursat 化归） | — |
| L4 | 缓开（同上）；预告提示链：①折线定义 F ②矩形化路径无关 ③差商估计 | — |

**L1 自足性 checklist**：✓ 正文三步证明骨架覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.7 定理 3.7 / 定理 3.8　Cauchy 定理（圆盘版 / 矩形版）——本章主定理

同型（reference 类单步）且同就绪度，合并一卡；两定理的定理级 id、step id 与四层预期结果分别给全。

- 定理 3.7：`ch03-cauchy-disk`（`Ch03.cauchy_disk`）· step：`ch03-cauchy-disk-05`（reference·桥接圆周 Cauchy 定理；lemma `Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable`）· 就绪度：**已桥接**（2026-10-07 R-16 拆分后 `ch03-cauchy-disk-05` 为本定理桥接步的专属 id，`Ch04.yaml` 的 `depends` 引用即此步）
- 定理 3.8：`ch03-cauchy-rect`（`Ch03.cauchy_rect`）· step：`ch03-cauchy-rect-01`（reference·复用矩形版；lemma `goursat_rect`；deps: `ch03-goursat-rect-04`）· 就绪度：**已桥接**（2026-10-07 口径 4 修复后 lean `@step` 注释与 yaml 一致）

**步骤序列**：S1 "当 γ 内部'没有奇点'时，为什么积分必然为零？"（qmd 3.0 之问——**核心口号**∮_γ f dz=0 落地）→ S2 物理锚点 3.1 对应表：闭路径做功为零 ⇔ Cauchy 定理；环量/通量同时为零（提案术语）→ S3 条件清单：圆盘版 f 全纯于**含闭圆盘**的开集、矩形版含闭矩形；对照易错卡第 1 条（"对任何闭曲线都成立"是错的——本书只在圆盘/矩形围道使用）；Mathlib 接口含可数例外集（distractor）→ S4 路线图：圆盘版 = 定理 3.6 原函数 → 闭围道上原函数积分相消（定理 3.2）→ 边界 ρ↗r 极限过渡（逼近法/直接法，正文两路并举，共同点是"把边界上的积分化归为内部圆上的积分 + 极限"）；矩形版 = 定理 3.4 的重述 → S5 填空 3.5〔L3〕（step `ch03-cauchy-disk-05`：①∮_{∂D(z₀,ρ)}=____　②令 ρ→r⁻ 后 ∮_{∂D(z₀,r)}=____；〔L3〕对 L1/L2 学生折叠兜底，细则 §1.6）→ S6 例 3.2（1/z 反例辨析：全纯 + 有洞 ⇒ 积分 2πi≠0）→ 习题 3.5、3.8、3.12 → S7 L2 句型 → L3 关卡 C3（圆盘版）/ 定理 3.8 填 `exact goursat_rect …` → L4 独立证明。

**四层规格与预期结果（定理 3.7）**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『圆周上积分为零的条件？』✓ 圆盘内解析；✗ 圆盘内连续；✗ 圆盘内有界（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『用矩形版（本定理是圆周版）』『忘记可数个奇点的条件』；填空 3.5〔L3〕折叠兜底 | 能说出『圆盘内解析 ⇒ 圆周积分为零』即通过（= 原 `criterion`） |
| L2 | 句型填空：『**圆盘内解析** → **圆周积分为零**』；展开版『定理 3.6 原函数 → 定理 3.2 闭围道相消 → ρ↗r 极限过渡』 | 能补全句式并复述"边界上的积分 = 内部圆上的积分 + 极限"的化归（= `exit_check.L2`） |
| L3 | 关卡 C3（正文 3.5.2）：填 `exact Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable …` | 编译通过，且能说明可数例外集 s 与 `ContinuousOn`（闭圆盘）两条假设的作用 |
| L4 | 提示链：①定理 3.6 圆盘内原函数存在 ②定理 3.2 闭围道积分为零 ③f 连续 + 积分对半径连续依赖 ⇒ ρ↗r 极限保持为零 | 独立完成证明（陈述类型匹配、零 `sorry`/`Hole`） |

**四层规格与预期结果（定理 3.8）**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『Cauchy 矩形版与 Goursat 矩形版的关系？』✓ 等价；✗ 更强；✗ 更弱（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『重新证明（冗余）』 | 能指出两者等价即通过（= 原 `criterion`） |
| L2 | 句型填空：『**等价于 Goursat 矩形版**，直接复用』 | 能补全句式并说明"闭矩形含于开集"与定理 3.4 条件的一致性（= `exit_check.L2`） |
| L3 | 填 `exact goursat_rect f z w s hs hc hd`（封装复用；lean 侧 `@step` 注释名分裂见 §6 口径问题 4 映射表） | 编译通过 |
| L4 | 独立完成封装（= 定理 3.4 桥接 + 透传参数） | 独立完成 |

**L1 自足性 checklist**：✓ 正文两定理的骨架/重述覆盖两个 step（定理 3.8 的一句话重述即其"复用"义）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**（id 共用与 lean 注释分裂已在 §6 登记，不影响 L1 纸笔层）。

### 2.8 定理 3.9　基本积分 ∮dz/(z−a)=2πi（导出形式）

`ch03-circle-inv`（`Ch03.circleIntegral_inv`）· step：`ch03-circle-inv-06`（computation·参数化 z = a + r e^{iθ} 直接计算）· 就绪度：**statement-only**（`ComplexToolkit.Hole`；lean TODO 标注核验 `circleIntegral_sub_inv_smul` 系签名）→ L1–L2；L3 预置"填引理名"型，L4 缓开

**步骤序列**：S1 "n=−1 为什么是唯一的例外？"（注 3.2：1/(z−a) 在 a 有奇点，Cauchy 定理不适用，留下 2πi 的"非零净贡献"，第 6 章留数的种子）→ S2 单位圆上 e^{iθ} 旋转图像；物理锚点尾段：2πi 是"最小环量量子" → S3 条件清单：a∈ℂ、r>0（圆周正向）、n∈ℤ；分情形 n=−1 / n≠−1 → S4 路线图（= step intent）：参数化 z=a+re^{iθ} → dz=ire^{iθ}dθ → ir^{n+1}∫₀^{2π}e^{i(n+1)θ}dθ → n≠−1 时 m=n+1≠0 积分为 0、n=−1 时 ∫₀^{2π}i dθ=2πi → S5 无正文填空，以 L1 选择题承担参与（T2 卡合法变体，同 Ch04 定理 4.3 处理）→ S6 习题 3.2、3.3、3.4（n 分情形与奇点位置判断）→ S7 L2 句型 → 关卡 C4（预置）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『∮1/(z−a) 绕正向圆周 = ？』✓ 2πi；✗ 0；✗ πi；✗ 4πi（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『忘记 dz 的因子』『参数化方向取反（得 −2πi）』 | 能写出参数化并算出 2πi 即通过（= 原 `criterion`） |
| L2 | 句型填空：『**参数化** + **化简** + **积分**』 | 能补全句式并写出 dz 的因子 ire^{iθ} 的来历（= `exit_check.L2`） |
| L3 | 预置（statement-only）：关卡 C4 按"填引理名/填值"型开（`circleIntegral_sub_inv_smul` 系，lean TODO 待核验签名），题面标注"规范证明待回填"；编译通过计入练习，正式 L3 待 Mathlib 桥接定型后重开 | 缓开 + 理由：`circleIntegral_inv` 为 `ComplexToolkit.Hole` |
| L4 | 缓开（同上）；预告提示链：①参数化 ②复指数积分 ∫e^{imθ}dθ ③m=0 情形分离 | — |

**L1 自足性 checklist**：✓ 正文完整证明覆盖 step · ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规 · ✓ 复述可行。**通过**。

### 2.9 定理 3.10　对数分支积分（陈述级）

<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
`ch03-log-branch`（`Ch03.logBranch_integral`）· step：`ch03-log-branch-01`（reference·引用 ComplexToolkit.LogBranch（内部包，S1 statement-only）；lemma `ComplexToolkit.LogBranch.integral_inv_eq_two_pi_I`；deps: `ch03-circle-inv-06`）· 就绪度：**statement-only**（`ComplexToolkit.Hole`；LogBranch 待实现）→ L1–L2，L3/L4 缓开

**步骤序列**：S1 "形式上做原函数计算 [log(z−a)] 会多出什么？"（正文"与对数分支的联系"段：绕一圈多出 2πi）→ S2 辐角多值性图像（第 1 章回顾）→ S3 条件清单：陈述级说明，依赖自研包 `ComplexToolkit.LogBranch`（见 GAPS.md），正文不作证明 → S4 路线图（= step intent）：本质是定理 3.9 基本积分的参数化版本，引用 LogBranch → S5 L1 选择题承担参与 → S6 习题 3.22（第 6 章留数定性讨论）→ S7 L2 句型（L3/L4 缓开）。

**四层规格与预期结果**：

| 层 | 规格 | 预期结果 |
|---|---|---|
| L1 | 选择题：『对数分支积分与基本积分的关系？』✓ 相同（参数化版本）；✗ 不同；✗ 无关（= yaml `layers.L1`）；干扰项取 yaml `distractors`：『直接用基本积分（参数化不同）』『忽略分支切割』 | 能说明对数分支积分是基本积分的参数化版本即通过（= 原 `criterion`） |
| L2 | 句型填空：『**引用 LogBranch 内部包**』；展开版『绕一圈多出 2πi = 辐角多值性在积分层面的体现』 | 能补全句式并说出 2πi 的多值性来源（= `exit_check.L2`） |
<!-- 历史接口记录：当前本条已证接口及验证范围见文末同步说明。 -->
| L3 | 缓开 + 理由：`logBranch_integral` 为 `ComplexToolkit.Hole`，依赖 `ComplexToolkit.LogBranch`（S1 待实现） | — |
| L4 | 缓开（同上） | — |

**L1 自足性 checklist**：✓ 正文"与对数分支的联系"段陈述级覆盖 step（单 reference 步，无孤儿）· ✓ intent 可讲 · ✓ 纸笔可达成 · ✓ 术语合规（辐角出 SSOT）· ✓ 复述可行。**通过**（陈述级条目，L1 判据为概念性说明）。

---

## 3. L1 自足性验证记录（章级汇总）

| 定理 | 正文载体（无孤儿步骤） | 逐步 intent 可讲 | exit_check.L1 纸笔可达成 | 术语合规 | 可复述证明链 | 结论 |
|---|---|---|---|---|---|---|
| 3.1 | ✓ 两步骨架 + 填空 3.1 = step `ch03-ml-est-01` | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.2 | ✓ 证明骨架 = step `ch03-primitive-02` | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.3 | ✓ 三方向骨架 = step `ch03-path-independence-01` | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.4 | ✓ 证明思路段 = step `ch03-goursat-rect-04` | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.5 | ✓ 证明思路段 = step `ch03-goursat-tri-03` | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.6 | ✓ 三步骨架 = step `ch03-disk-hasPrimitives-05`（构造义，R-16 拆分后专属） | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.7 | ✓ 逼近法/直接法骨架 = step `ch03-cauchy-disk-05`（桥接义，R-16 拆分后专属） | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.8 | ✓ 一句话重述 = step `ch03-cauchy-rect-01`（2026-10-07 口径 4 闭环，lean 同名） | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.9 | ✓ 完整证明 = step `ch03-circle-inv-06` | ✓ | ✓ | ✓ | ✓ | **通过** |
| 3.10 | ✓ 一句话段（陈述级）= step `ch03-log-branch-01` | ✓ | ✓ | ✓ | ✓ | **通过** |

说明：①〔L2〕填空（3.3、3.4）与〔L3〕填空（3.5）对 L1 学生以折叠示范兜底，不计入 L1 必做证据（细则 §1.6）；②L1 必做集 = 全部〔L1〕填空（3.1、3.2）+ §2 各卡 L1 选择题规格；③填空 3.2/3.3/3.4 的 step 绑定已于 2026-10-07 按实际考查内容改正（R-19 闭环）；④评审签核待学科顾问完成（Stream S3 验证标准：作者 + 教学设计师 + 学科顾问）。

---

## 4. L2 句型模板与等价表述表（本章实例）

规范短语取自 `Ch03.yaml` 各定理 `layers.L2`；等价表述为教学设计补充（判分按细则 §2.3：表内命中 → 规则判分；未命中 → 降级）。

| # | 规范短语（模板答案） | 可接受等价表述 | 对应引理/定理 | step id |
|---|---|---|---|---|
| 1 | 『逐点 ≤ M，积分模 ≤ 区间长 × M』 | 由 `norm_integral_le_of_norm_le_const` 直接给出；先 \|∫h\|≤∫\|h\| 再代入上界 M | ML 不等式（`norm_integral_le_of_norm_le_const`） | ch03-ml-est-01 |
| 2 | 『链式法则 + 实 FTC』 | (F∘γ)′=f(γ)·γ′，端点差 F(γb)−F(γa)；分段逐段相消 | `HasDerivAt.scomp` + `intervalIntegral.integral_deriv_eq_sub` | ch03-primitive-02 |
| 3 | 『⇒ 构造 F 用 FTC；⇐ 固定基点定义 F』 | 三条件等价；⇐ 需折线连通保证 F 良定义，差商用连续性 + ML | `IsPreconnected` + 折线连通 | ch03-path-independence-01 |
| 4 | 『四等分 + ML 估计 + 迭代至零』 | 选积分模最大子矩形使 \|η_k\|≤4\|η_{k+1}\|；线性主部误差 ε_kL²/4^k 与 4^k 相消 | `Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable` | ch03-goursat-rect-04 |
| 5 | 『内接矩形 + 矩形 Goursat』（yaml；正文另给"三边中点四等分取最大子三角形"路线，录入等价列） | 三边中点四等分迭代与矩形版同构；嵌套三角形直径减半 | 矩形化归（Goursat 思路） | ch03-goursat-tri-03 |
| 6 | 『固定基点定义 F + Goursat 证路径无关 + 求导』 | 沿轴平行折线积分定义 F；两折线围矩形逐块相消；F(z+h)−F(z)=∫[z,z+h]f | 矩形 Goursat → 路径无关 → 定义 F 并求导 | ch03-disk-hasPrimitives-05 |
| 7 | 『圆盘内解析 → 圆周积分为零』 | 圆盘内原函数存在 + 闭围道积分为零 + 边界 ρ↗r 极限过渡 | `Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable` | ch03-cauchy-disk-05 |
| 8 | 『等价于 Goursat 矩形版』 | 封装复用定理 3.4，供第 4 章统一引用 | `goursat_rect` | ch03-cauchy-rect-01 |
| 9 | 『参数化 + 化简 + 积分』 | z=a+re^{iθ}，dz=ire^{iθ}dθ；n≠−1 时 ∫₀^{2π}e^{i(n+1)θ}dθ=0，n=−1 时 2πi | 参数化直接计算（`circleIntegral_sub_inv_smul` 系待核验） | ch03-circle-inv-06 |
| 10 | 『引用 LogBranch 内部包』 | 对数分支积分是基本积分的参数化版本；辐角多值性的积分体现 | `ComplexToolkit.LogBranch.integral_inv_eq_two_pi_I`（S1 待实现） | ch03-log-branch-01 |

说明：①正文 3.5.1（节名"B 层"，=L2）的【A】【B】两空即 #1 的训练（【A】= ‖∫h‖≤∫‖h‖、【B】= 逐点上界假设），候选 (a)–(d) 中 (a) 三角不等式、(c) 逆三角不等式为干扰项；②#6/#7 共用同一 step id（§6 口径问题 5），判分引擎落地时须先拆分；③#8 的 lean 侧 `@step` 名分裂见 §6 口径问题 4。

---

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 章级目标（qmd 3.0，引号内为原文概括语，按 R-05 操作化） | 支撑的定理级 `exit_check` | 题目级证据（操作化） |
|---|---|---|
| **A1–A2**（必达）："掌握沿分段 C¹ 曲线复积分的定义与基本性质；会用**积分估值**（ML）；理解并会陈述**原函数—路径无关—闭围道积分为零**三者等价；理解并会证明**Goursat 定理**与**Cauchy 定理**（圆盘/矩形版）；会算 ∮dz/z、∮dz/(z−a) 等基本积分" → 操作化：写出复积分定义与四条基本性质（定义 3.1/3.2、命题 3.1）；给定 M 与 L 能写出并使用 ML 上界（定理 3.1）；对比三条等价命题并各给一句话证明思路（定理 3.3）；说明/证明四等分迭代（定理 3.4、3.5）；说明/证明圆盘与矩形版（定理 3.6、3.7、3.8）；计算基本积分并判断 n=−1 例外（定理 3.9） | 定理 3.1–3.10 的 `exit_check.L1`（已桥接定理另有 L2–L4） | 填空 3.1、3.2〔L1〕；L1 选择题规格 ×10（§2 各卡）；习题 A 组 3.1–3.10、B 组 3.11–3.17 |
| **B1**（必达）："建立'复积分 = 环量 + i 通量'的解读，把 Cauchy 定理与保守场/路径无关打通" | 非定理级——物理锚点 T5 卡预期（S2 指认 + S4 复述可复用结论 2 条） | 物理锚点 3.1；例 3.3；习题 3.18–3.22 |
| **C0**（全体）："读得懂本章证明骨架（纸笔填空）" | 定理 3.1、3.2 的 `exit_check.L1`（各定理骨架复述判据共同支撑） | 填空 3.1〔L1〕、3.2〔L1〕；3.3/3.4〔L2〕、3.5〔L3〕折叠兜底 |
| **C1**（选学）："能在 B 层用受控自然语言补全定理引用型证明"（"B 层"=L2） | 定理 3.1–3.10 的 `exit_check.L2` | 正文 3.5.1 句型填空【A】【B】；各卡 L2 句型规格（§4 表） |
| **C2**（选学）："能用 `apply`/`exact`/`calc` 等 tactic 补全 C 层 Lean 关卡"（"C 层"=L3） | 定理 3.4、3.7、3.8 的 `exit_check.L3`（正式可开）；定理 3.1、3.9 预置待回填 | 关卡 C1–C4；习题 3.23、3.24 |

聚合核对：A1–A2 由定理 3.1–3.10 的 L1 判据聚合覆盖（十/十；定义 3.1/3.2/3.3 与命题 3.1 无 IR 条目，由 T1 卡与习题承担，登记 §6 口径问题 11）；C0–C2 由对应层判据覆盖（C2 正式可开仅 C2/C3 两关 + C1/C4 预置，已如实登记）；B1 无定理级判据，由 T5 卡预期承担——矩阵设计的预期行为（总纲 §1.2），不是覆盖缺口。章级原文"掌握/理解"按 R-05 保留为概括语，操作化描述已在箭头后给出。

---

## 6. 规范符合性自检

- [x] 内容清单覆盖 qmd 全部定理/例题/锚点/习题组，无遗漏（§1 末核对行）；
- [x] 每条 T2 定理完成设计卡与四层预期结果（statement-only/待回填定理按总纲 §1.4 收缩并显式登记缓开理由）；
- [x] 引用的 step id（10 个）与 `Ch03.yaml` 全量一致（10/10，2026-10-07 复核，含 R-16 拆分后的 `ch03-disk-hasPrimitives-05`）；lean `@step` 注释已与 yaml 对齐（口径 4 闭环）；四方追溯 `verify-trace.ps1` 五维校验 ALL PASS；
- [x] L1 自足性 checklist 逐定理通过（§3，评审签核留待学科顾问）；
- [x] 章级目标能被定理级 `exit_check` 聚合支撑（§5，B1 按 T5 承担的设计说明）；
- [x] 术语、符号来自 SSOT（《术语中英对照表》；"环量/通量"已于 2026-10-07 录入 SSOT，R-23 闭环）；层名统一 L1–L4，难度不与层混用（本章 yaml `difficulty` 已为数字标度；qmd 关卡标题的难度标注 R-03 闭环）。

**本章发现的口径问题**（只登记，不修改上游；编号续 Ch00 教学设计已用的 R-15 之后，待 README §4 注册表统一裁定并入）：

> **✅ 修复销项（2026-10-07）**：本节登记问题已由上游口径修复执行完毕（方案与执行记录见 Channel 4 工作区底稿；状态总览见 README §4 修复状态段）。以下登记按 2026-10-07 重组分为**历史记录（已闭环）**与**仍开放的登记**。本章要点：口径 1（exit_check 四层化）、2（关卡难度标注）、3（entry_layer 统一）、4（映射表，lean 现挂全部 yaml id）、5/6/7（R-16 id 拆分、R-17 三态歧义、R-18 陈述恢复）、8（填空 3.2–3.4 改绑）、12（环量/通量入 SSOT）均已闭环。遗留：Statements/Ch03 的 `goursat_triangle` 陈述同步（工作区执行记录遗留 1）；口径 9/10/11 为保留登记。

**历史记录（已闭环，2026-10-07）**

1. **（R-02）exit_check 形态待回写**：全部 10 条 `exit_check` 为旧形态 `{is_L1_self_contained, criterion}`；本文已按总纲 §3.3 统一四层形态改写（L1 保留原 `criterion` 文字，L2 取自 `layers.L2`，L3/L4 按就绪度收缩），待下一轮回写 proof-ir。
2. **（R-03）关卡标题难度标注**：qmd 3.5.2 关卡 C1/C4 标"（L1）"、C2/C3 标"（L2）"，实为难度标注、非交互层；本文按层名 L3 表述全部关卡。
3. **（R-04）yaml 头部 `entry_layer` 旧值 C**：A/B/C 旧口径（=L3 入口）；2026-10-07 已统一改为 L3。
4. **（R-08 主题）yaml↔lean step 命名分裂映射表**：本文一律引用 yaml id；lean 侧 6 条 `@step` id 全部真实存在。映射与归因：

| yaml step id | lean `@step` 对应 | 归因 |
|---|---|---|
| ch03-path-independence-01 | `path_independence` 证明体无 `@step` 注释 | lean 缺注释（`sorry`/statement-only 无放置点） |
| ch03-cauchy-rect-01 | `cauchy_rect` 处 `@step` 误标为 `ch03-goursat-rect-04` | 命名分裂（复用步骤误用源定理的 step id） |
| ch03-log-branch-01 | `logBranch_integral` 证明体无 `@step` 注释 | lean 缺注释（statement-only 无放置点） |

   自检数量解释：文档 9 / yaml 9 / lean 6，差 3 条全部来自本表，无凭空 id。
5. **（R-16）step id `ch03-cauchy-disk-05` 双重占用**：yaml 中同时作为 `ch03-disk-hasPrimitives`（kind: construction）与 `ch03-cauchy-disk`（kind: reference）的步骤 id，lean 中亦在 `disk_hasPrimitives` 与 `cauchy_disk` 两处出现且 intent 不同；Ch04.yaml `depends` 引用该 id 时无法区分所指。建议随 R-02 拆分为两个 id（后缀区分或按定理前缀重编）；本文以"构造义/桥接义"行文区分。
6. **（R-17）定理 3.3 就绪度三态歧义**：lean 证明体为 `sorry`（机械判定 = 待回填），但 lean 注释自标 statement-only、yaml `layers.L3` 亦写"（statement-only）"。本文按"待回填"登记并收缩 L1–L2——两种口径下层深结论一致。另 yaml `lean_toolchain: v4.26.0` 与 lean 注释所引"Mathlib v4.34.1"版本口径不一致，一并核验。
7. **（R-18）定理 3.5 陈述弱化**：lean `goursat_triangle` 结论为 `trivial`（陈述弱化为 `True`），yaml `statement` 同为"→ True"——机械判定（零 `sorry`/`Hole`）会误报"已桥接"，实际为 statement-only 占位。本文按 statement-only 处理；建议随 R-02 显式标注其状态。
8. **（R-19）正文填空与 step id 绑定错位（三处）**：填空 3.2 绑 `ch03-primitive-02`（定理 3.2 的 FTC 步）但题面考定理 3.3 (3)⇒(1) 的差商估计；填空 3.3 绑 `ch03-goursat-tri-03`（三角形版步）但位于定理 3.4（矩形版）段落且题面问"子矩形"；填空 3.4 绑 `ch03-goursat-rect-04`（矩形版步）但位于定理 3.6（圆盘原函数）路径无关段。教学处理：各卡按实际考查内容归位使用；建议 R-02 校正绑定或题面。
**仍开放的登记（保留，2026-10-07 重组）**

9. **（R-20）定理 3.5 的 L2 句式与正文路线分歧**：yaml `layers.L2` 为『内接矩形 + 矩形 Goursat』，正文证明思路为"三边中点四等分"（两者数学上均成立）；L2 判分以 yaml 句式为准，正文路线录入 §4 等价表述列。
10. **（R-21）qmd 关卡骨架与 Chapters 规范骨架签名差异**：关卡 C2 用 `Complex.rectangle` 且假设 `DifferentiableAt ℝ`（Chapters 为 `ComplexToolkit.rectangle`、`DifferentiableAt ℂ`；lean TODO 已标注核验 `ℂ` vs `ℝ`）；关卡 C1 结论 `M * |b - a|`（Chapters 为 `M * (b - a)` 并加 `a ≤ b` 假设）。判卷骨架以 `Chapters/Ch03.lean` 为准。
11. **（R-22）定义/命题类条目无 proof-ir 记录**：定义 3.1/3.2/3.3、命题 3.1 无 yaml 条目，L1 判据由正文 T1 卡与习题承担（同 Ch01 教学设计口径问题 8 性质）；建议随 R-02 明确定义类条目的收录范围或显式豁免。
12. **（R-23）"环量/通量"未入 SSOT**：例 3.3、物理锚点 3.1 使用的"环量（circulation）/通量（flux）"为正文"提案"术语，SSOT 未收录；本文引用时保留"提案"标注，待汇总校验录入后生效。


## 2026-10-11 局部形式接口同步候选（无验收解锁）

FTC 的形式接口显式要求被积函数可积，教材分段 C¹ 曲线逐段满足该条件。路径等价对区域内全部合法有限分段闭曲线成立，不固定零长度区间；不需额外单连通假设。三条三角形边积分各自加括号。对数积分使用正向单位圆，原 rectangle 0 1 退化陈述为假。

- `ch03-primitive-02`：当前真实接口见 `Chapters/Ch03.lean#ftc_of_hasDerivAt`；完整示例按正式 SSOT 输出，题库模板与已证声明分开。
- `ch03-path-independence-01`：当前真实接口见 `Chapters/Ch03.lean#path_independence`；完整示例按正式 SSOT 输出，题库模板与已证声明分开。
- `ch03-goursat-tri-03`：当前真实接口见 `Chapters/Ch03.lean#goursat_triangle`；完整示例按正式 SSOT 输出，题库模板与已证声明分开。
- `ch03-log-branch-01`：当前真实接口见 `Chapters/Ch03.lean#logBranch_integral`；完整示例按正式 SSOT 输出，题库模板与已证声明分开。

原表中的历史待回填/占位披露保留为历史；正式发布时由根代理依据最终全声明公理审计更新对应状态，其他条目不受本候选解锁。
