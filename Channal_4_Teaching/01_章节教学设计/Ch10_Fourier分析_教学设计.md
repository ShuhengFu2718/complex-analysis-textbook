# 第 10 章 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写；结构与文风对齐既有范本 `Ch09_整函数_教学设计.md`。
>
> **版本**：v1.0 · **日期**：2026-10-21
>
> **上游**：`Channal_3_Content\01_教材正文\_units\ch10\`（6 个教材单元）／ `02_形式化实现\Statements\Ch10.lean` ／ `02_形式化实现\Chapters\Ch10.lean` ／ `03_步骤元数据\proof-ir\Ch10.yaml` ／ `03_步骤元数据\quiz-bank\Ch10.yaml` ／ `03_步骤元数据\chapter-tasks\ch10.yaml`
>
> **章属性**：核心层 · 非 `lean-optional` · **单元制正文结构**（本章正文为单元制 `ch10-u01`–`ch10-u06`，无旧格式章级 qmd）。
>
> **术语口径**：层名一律 L1–L4；难度独立标度（`difficulty` 为数值 1–5，不作交互层引用）。
>
> **形式化来源说明**：Fourier 变换的基本性质、反演定理与 Poisson 求和公式取自标准库的 `Analysis/Fourier/`
> （`PoissonSummation.lean`、`Inversion.lean`、`RiemannLebesgueLemma.lean`）；
> 热核相关的积分事实取自本项目自研工具模块 `ComplexToolkit/FourierIntegrals.lean`；
> Zeta 函数方程沿用第 7 章已证的结论。`Statements/Ch10.lean` 与 `Chapters/Ch10.lean` 的已证声明均有完整证明、零 `sorry`。
>
> **未形式化的部分**：Paley–Wiener 定理与 Theta 函数的模变换——
> 前者需要复频率平面的解析性论证（Morera 定理在紧支条件下的应用），
> 后者需要高斯函数的 Fourier 变换这一标准库中无现成结论的事实，二者按 `blocked_declaration_absent` 登记，只开放 L1–L2 的纸笔方法卡。

---

## 1. 内容清单与教学方式总表

就绪度以正式 SSOT 与完整证明闭包的编译为准；单元制正文结构与 M1–M7 教学方式不变。

- **正式已证**：Riemann–Lebesgue 引理（频谱在无穷远处趋于零）；频率侧逼近恒等；Fourier 反演公式与二次变换；Poisson 求和公式的一般形式、Schwartz 空间形式与 x = 0 特例；Zeta 函数方程；指数核的可积性、其洛伦兹型频谱与频谱的可积性。
- **未形式化的部分**：Paley–Wiener 定理、Theta 函数的模变换。两项按 `blocked_declaration_absent` 登记，只开放 L1–L2 的纸笔方法卡。
- **签名校准**：本章的 Fourier 约定取 `e^{−2πi·x·ξ}`，因此反演公式**不带**归一化因子 `1/2π`；Poisson 求和公式右端的相位因子 `fourier n (x : UnitAddCircle)` 在 `x = 0` 处取 1，误记成 `𝓕 f(0)` 的单值会得到假命题。

| 载体（单元 ↔ yaml ↔ lean） | 名称 | 类型 | 教学方式 | 层深 | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| `ch10-u01` ↔ `ch10-fourier-def` ↔ `Statements.Ch10.riemann_lebesgue` | Fourier 变换的基本性质与 Riemann–Lebesgue 引理 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch10-fourier-def-01`、`ch10-fourier-def-02` |
| `ch10-u02` ↔ `ch10-fourier-inversion` ↔ `Statements.Ch10.inversion` | Fourier 反演公式与二次变换 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch10-fourier-inversion-01`、`ch10-fourier-inversion-02` |
| `ch10-u03` ↔ `ch10-paley-wiener` | Paley–Wiener 定理 | 定理 | M5 概念辨析 | L1–L2 | 阻塞 | `ch10-paley-wiener-01`、`ch10-paley-wiener-02` |
| `ch10-u04` ↔ `ch10-poisson-summation` ↔ `Statements.Ch10.poisson_summation` | Poisson 求和公式 | 定理 | M3 方法演练 | L1–L4 | 已证 | `ch10-poisson-summation-01`、`ch10-poisson-summation-02`、`ch10-poisson-summation-03` |
| `ch10-u05` ↔ `ch10-theta-modular` | Theta 函数的模变换 | 定理 | M5 概念辨析 | L1–L2 | 阻塞 | `ch10-theta-modular-01`、`ch10-theta-modular-02` |
| `ch10-u05` ↔ `ch10-zeta-funeq` ↔ `Statements.Ch10.zeta_functional_equation` | Zeta 函数方程 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch10-zeta-funeq-01` |
| `ch10-u06` ↔ `ch10-heat-equation` ↔ `Statements.Ch10.kernel_integrable` | 热核的可积性、频谱与热方程 | 定理 | M3 方法演练 | L1–L4 | 已证 | `ch10-heat-equation-01`、`ch10-heat-equation-02`、`ch10-heat-equation-03` |

**章节任务编排**（见 `03_步骤元数据\chapter-tasks\ch10.yaml`）：本章 1 个学习任务（教材精读，覆盖 6 个单元）+ 15 个证明任务，层分布 L1 5 条 / L2 4 条 / L3 6 条；其中 4 条（两个阻塞条目的步骤）无题库条目，标注豁免。

---

## 2. 逐定理教学设计卡

### 2.1 定理 10.1　Riemann–Lebesgue 引理（ch10-fourier-def）

- **单元**：`ch10-u01` Fourier 变换的定义与基本性质
- **陈述**：傅里叶变换的频谱在无穷远处趋于零；积分核族在无穷远处集中（逼近恒等的频率侧版本）
- **步骤**：`ch10-fourier-def-01`（频谱在无穷远处趋于零）、`ch10-fourier-def-02`（频率侧的逼近恒等）
- **L1 题意**：问频谱在 |ξ| → ∞ 时的行为；干扰项为「趋于常数」「发散」。
- **L2 句型**：用「振荡加快、正负抵消，故积分值随频率趋于无穷而趋于零」句式补全。
- **L3 关卡**：分别填入 `Real.zero_at_infty_fourier` 与 `Real.tendsto_integral_exp_smul_cocompact`。
- **就绪度**：已证。

### 2.2 定理 10.2　Fourier 反演（ch10-fourier-inversion）

- **单元**：`ch10-u02` Fourier 变换的反演与 Parseval 恒等式
- **陈述**：在连续且可积的前提下 `𝓕⁻(𝓕 f) = f`；反演与正变换互逆，即 `𝓕(𝓕⁻ f) = f`
- **步骤**：`ch10-fourier-inversion-01`（反演公式）、`ch10-fourier-inversion-02`（二次变换）
- **L1 题意**：问「连续」这一前提的作用；干扰项为「保证可积」「无作用」。
- **L2 句型**：用「用傅里叶核族分解 f，再用逼近恒等回到原点」句式补全。
- **L3 关卡**：分别填入 `Continuous.fourierInv_fourier_eq` 与 `Continuous.fourier_fourierInv_eq`。
- **就绪度**：已证。

### 2.3 定理 10.3　Paley–Wiener 定理（ch10-paley-wiener）

- **单元**：`ch10-u03` Paley–Wiener 定理
- **状态**：**未形式化**（`blocked_declaration_absent`）。正向结论需要「复频率下被积函数解析 ⇒ 积分全纯」这一论证，逆向结论需要整函数在实轴两侧的指数型增长估计，二者均超出当前形式化能力，只开放 L1–L2。
- **步骤**：`ch10-paley-wiener-01`（复频率下的解析延拓）、`ch10-paley-wiener-02`（指数型增长与带限信号）
- **L1 题意**：问紧支函数为何能延拓为整函数；干扰项为「原函数是整函数」「与收敛半径无关」。
- **L2 句型**：用「把频率换成复数，用 Morera 定理得解析性」句式补全。
- **L3 关卡**：不开放。

### 2.4 定理 10.4　Poisson 求和公式（ch10-poisson-summation）

- **单元**：`ch10-u04` Poisson 求和公式
- **陈述**：对 `f ∈ 𝒮`，逐点有 `∑_{n∈ℤ} f(x+n) = ∑_{n∈ℤ} 𝓕 f(n) e^{2πi n x}`
- **步骤**：`ch10-poisson-summation-01`（周期化与傅里叶系数）、`ch10-poisson-summation-02`（Schwartz 空间版本）、`ch10-poisson-summation-03`（x = 0 的特例）
- **L1 题意**：问左边的 `∑ f(x+n)` 是什么；干扰项为「傅里叶级数」「原函数」。
- **L2 句型**：用「周期化的傅里叶系数即 𝓕 f 在整数点的取值」句式补全。
- **L3 关卡**：分别填入一般形式、Schwartz 版本与 `x = 0` 特例三条结论。
- **就绪度**：已证。

### 2.5 定理 10.5　Theta 模变换（ch10-theta-modular）

- **单元**：`ch10-u05` Theta 函数与 Zeta 函数方程
- **状态**：**未形式化**（`blocked_declaration_absent`）。模变换的证明依赖高斯函数 `e^{−πt²}` 在傅里叶变换下自对偶这一事实，标准库中无对应结论，只开放 L1–L2。
- **步骤**：`ch10-theta-modular-01`（高斯函数的傅里叶变换）、`ch10-theta-modular-02`（与 Zeta 函数方程的联系）
- **L1 题意**：问模变换证明中最关键的输入；干扰项为「留数定理」「最大模原理」。
- **L2 句型**：用「高斯函数在傅里叶变换下自对偶，代入 Poisson 求和」句式补全。
- **L3 关卡**：不开放。

### 2.6 定理 10.6　Zeta 函数方程（ch10-zeta-funeq）

- **单元**：`ch10-u05` Theta 函数与 Zeta 函数方程
- **陈述**：`ζ(1−s) = 2·(2π)^{−s}·Γ(s)·cos(πs/2)·ζ(s)`，即完备 Zeta 函数 `ξ(s) = ξ(1−s)`
- **步骤**：`ch10-zeta-funeq-01`（完备 Zeta 函数的函数方程）
- **L1 题意**：问函数方程把 ζ 的哪两个点联系起来；干扰项为「s 与 −s」「s 与 s+1」。
- **L2 句型**：用「先在 Re s > 1 成立再解析延拓，乘子来自 Mellin 变换与 Gamma 积分」句式补全。
- **L3 关卡**：填入 `riemannZeta_one_sub`。
- **就绪度**：已证。

### 2.7 定理 10.7　热核的频谱（ch10-heat-equation）

- **单元**：`ch10-u06` 用复分析方法解热方程与 Laplace 方程
- **陈述**：指数核 `e^{−2π|x|}` 可积；其傅里叶变换为 `π(1+ξ²)^{−1}`（洛伦兹型）；该频谱同样可积
- **步骤**：`ch10-heat-equation-01`（指数核的可积性）、`ch10-heat-equation-02`（核的频谱为洛伦兹型）、`ch10-heat-equation-03`（频谱的可积性）
- **L1 题意**：问核的频谱形状；干扰项为「高斯」「常数」。
- **L2 句型**：用「按正负半轴拆分后作部分分式分解」句式补全。
- **L3 关卡**：分别填入核的可积性、频谱公式与频谱可积性三条结论。
- **就绪度**：已证。

---

## 3. L1 自足性验证记录（章级汇总）

- 全部 7 个条目的 L1 题面均可自足：只给命题与候选式样，不依赖未给出的前置定义。
- 干扰项设计原则：同一形状但类型/位置错一项（如频谱形状写成「高斯」、函数方程的对称点写成「s 与 −s」、模变换的输入写成「留数定理」）。
- 两个阻塞条目的 L1 同样自足——它们考的是概念与判据，不是证明细节。

## 4. L2 句型模板与等价表述表（本章实例）

| 步骤 | 句型模板 | 等价表述 |
|---|---|---|
| `ch10-fourier-def-01` | 振荡加快、正负抵消，故积分值随频率趋于无穷而趋于零 | 频谱在无穷远处趋于零 |
| `ch10-fourier-def-02` | 频率越大振荡越快，正负抵消使积分值趋于零 | 核族在无穷远处集中 |
| `ch10-fourier-inversion-01` | 用傅里叶核族分解 f，再用逼近恒等回到原点 | 反演公式的证明思路 |
| `ch10-fourier-inversion-02` | 在反演公式中把 f 换成反演变换作用后的函数 | 二次变换 |
| `ch10-paley-wiener-01` | 把频率换成复数，用 Morera 定理得解析性 | 复频率下的解析延拓 |
| `ch10-paley-wiener-02` | 逆向结论要求实轴两侧的指数型增长控制 | 指数型增长与带限信号 |
| `ch10-poisson-summation-01` | 周期化的傅里叶系数即 𝓕 f 在整数点的取值，再用反演公式取值 | 周期化与傅里叶系数 |
| `ch10-poisson-summation-02` | Schwartz 衰减保证周期化逐点绝对收敛 | Schwartz 版本免可和性假设 |
| `ch10-poisson-summation-03` | 把 x = 0 代入一般形式并用零加法化简 | x = 0 的特例 |
| `ch10-theta-modular-01` | 高斯函数在傅里叶变换下自对偶，代入 Poisson 求和 | 高斯函数的傅里叶变换 |
| `ch10-theta-modular-02` | 把模变换与 Gamma 函数的 Mellin 表示结合 | 与 Zeta 函数方程的联系 |
| `ch10-zeta-funeq-01` | 先在 Re s > 1 成立再解析延拓，乘子来自 Mellin 变换与 Gamma 积分 | 完备 Zeta 函数的函数方程 |
| `ch10-heat-equation-01` | 在正负半轴上分别与可积的指数函数比较 | 指数核的可积性 |
| `ch10-heat-equation-02` | 按正负半轴拆分积分后作部分分式分解 | 核的频谱为洛伦兹型 |
| `ch10-heat-equation-03` | (1+ξ²)^{−1} 在实轴上可积，乘常数不改变可积性 | 频谱的可积性 |

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 预期结果 | 条目 | 步骤 | 题目（题库 stepId） | 判定层 |
|---|---|---|---|---|
| 能说出 Riemann–Lebesgue 引理的结论并解释其物理含义 | `ch10-fourier-def` | `ch10-fourier-def-01`、`ch10-fourier-def-02` | 同名 | L1 / L2 / L3 |
| 能写出反演公式并说出连续性、可积性两个前提 | `ch10-fourier-inversion` | `ch10-fourier-inversion-01`、`ch10-fourier-inversion-02` | 同名 | L1 / L2 / L3 |
| 能说出紧支性如何换来整函数性 | `ch10-paley-wiener` | `ch10-paley-wiener-01`、`ch10-paley-wiener-02` | 无（豁免） | L1 / L2 |
| 能说出 Poisson 求和公式两边的含义 | `ch10-poisson-summation` | `ch10-poisson-summation-01`、`ch10-poisson-summation-02`、`ch10-poisson-summation-03` | 同名 | L1 / L2 / L3 |
| 能说出模变换证明的关键输入 | `ch10-theta-modular` | `ch10-theta-modular-01`、`ch10-theta-modular-02` | 无（豁免） | L1 / L2 |
| 能写出函数方程并说出对称点 | `ch10-zeta-funeq` | `ch10-zeta-funeq-01` | 同名 | L1 / L2 / L3 |
| 能说出核的频谱形状并解释其物理意义 | `ch10-heat-equation` | `ch10-heat-equation-01`、`ch10-heat-equation-02`、`ch10-heat-equation-03` | 同名 | L1 / L2 / L3 |

## 6. 规范符合性自检

- 旧格式 `exit_check` 键名 `criterion`：**0 处**（本章统一用 `exit_check` 的 L1–L4 键）。
- 层名混用 A/B/C：**0 处**（本章一律 L1–L4）。
- 步骤主键在 proof-ir、lean、教学设计与章节任务清单四处一致：**已核对，15 个步骤 id 全部对齐**。
- `Statements/Ch10.lean` 与 `Chapters/Ch10.lean` 的已证声明零 `sorry`，工程构建通过（17966 jobs）。
- 11 条题库骨架已用判卷同款前导（`import Mathlib` / `import ComplexToolkit` / `set_option autoImplicit false`）逐条编译通过。
- 两个阻塞条目（Paley–Wiener 定理、Theta 模变换）在 §1 与 §2 中均明确标注为**未形式化**。
- 本章所用工具模块 `ComplexToolkit/FourierIntegrals.lean` 的**边界说明**已写明：只含热核相关的积分事实，不含 Paley–Wiener 与 Theta 模变换所需的复频率解析性论证。
