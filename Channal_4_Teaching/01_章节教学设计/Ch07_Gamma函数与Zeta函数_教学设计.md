# 第 7 章 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写；结构与文风对齐既有范本 `Ch04_Cauchy积分公式及其推论_教学设计.md`。
>
> **版本**：v1.0 · **日期**：2026-10-20
>
> **上游**：`Channal_3_Content\01_教材正文\_units\ch07\`（7 个教材单元）／ `02_形式化实现\Statements\Ch07.lean` ／ `02_形式化实现\Chapters\Ch07.lean` ／ `03_步骤元数据\proof-ir\Ch07.yaml` ／ `03_步骤元数据\quiz-bank\Ch07.yaml` ／ `03_步骤元数据\chapter-tasks\Ch07.yaml`
>
> **章属性**：核心层 · 非 `lean-optional` · **单元制正文结构**（本章正文为单元制 `ch07-u01`–`ch07-u07`，无旧格式章级 qmd）。
>
> **术语口径**：层名一律 L1–L4；难度独立标度（`difficulty` 为数值 1–3，不作交互层引用）。
>
> **形式化来源说明**：本章的 Gamma / Zeta 结论直接落在标准库已有的 `Complex.Gamma`、`Complex.betaIntegral`、`riemannZeta`、`completedRiemannZeta` 与 `HurwitzZeta.*` 之上，**无需自研工具模块**；`Statements/Ch07.lean` 与 `Chapters/Ch07.lean` 的全部声明均有完整证明、零 `sorry`。

---

## 1. 内容清单与教学方式总表

就绪度以正式 SSOT 与完整证明闭包的编译为准；单元制正文结构与 M1–M7 教学方式不变。

- **正式已证**：Gamma 函数的积分定义与收敛性、初值与整点值、函数方程、Euler 反射公式、Legendre 倍增公式、Beta–Gamma 关系、Beta 积分定义、Riemann Zeta 的 Dirichlet 级数、Hurwitz Zeta 级数、Zeta 的解析延拓、`s = 1` 处留数为 1、函数方程的对称形式与显式形式、`ζ(0) = −1/2`、平凡零点、零点集刻画与 Riemann 假设的形式化陈述。
- **未形式化的部分**：Euler 乘积公式与素数定理在标准库中**尚无对应结论**，本章仅保留纸笔方法卡（见 §2.10），不标注为已证。
- **签名校准**：Gamma 的定义区间为 `Re s > 0`；Zeta 级数的收敛区间为 `Re s > 1`；两者不同，勿混。

| 载体（单元 ↔ yaml ↔ lean） | 名称 | 类型 | 教学方式 | 层深 | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| `ch07-u01` ↔ `ch07-gamma-def` ↔ `Statements.Ch07.gamma_eq_integral` | Gamma 函数的积分定义与收敛性 | 定义 | M1 定义澄清 | L1–L4 | 已证 | `ch07-gamma-def-01`、`ch07-gamma-def-02` |
| `ch07-u01` ↔ `ch07-gamma-basic` ↔ `Statements.Ch07.gamma_one` | Gamma 的初值与整点值 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch07-gamma-basic-01`、`ch07-gamma-basic-02` |
| `ch07-u02` ↔ `ch07-gamma-funeq` ↔ `Statements.Ch07.gamma_add_one` | 函数方程、反射公式与倍增公式 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch07-gamma-funeq-01`、`ch07-gamma-funeq-02`、`ch07-gamma-funeq-03` |
| `ch07-u03` ↔ `ch07-beta-gamma` ↔ `Statements.Ch07.beta_gamma_relation` | Beta–Gamma 关系 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch07-beta-gamma-01`、`ch07-beta-gamma-02` |
| `ch07-u04` ↔ `ch07-zeta-def` ↔ `Statements.Ch07.zeta_eq_tsum` | Riemann Zeta 与 Hurwitz Zeta 的级数 | 定义 | M1 定义澄清 | L1–L4 | 已证 | `ch07-zeta-def-01`、`ch07-zeta-def-02` |
| `ch07-u05` ↔ `ch07-zeta-ext` ↔ `Statements.Ch07.zeta_analytic` | Zeta 的解析延拓与极点结构 | 定理 | M4 形式化深化 | L1–L4 | 已证 | `ch07-zeta-ext-01`、`ch07-zeta-ext-02` |
| `ch07-u06` ↔ `ch07-zeta-funeq` ↔ `Statements.Ch07.zeta_funeq_completed` | Zeta 的函数方程 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch07-zeta-funeq-01`、`ch07-zeta-funeq-02` |
| `ch07-u06` ↔ `ch07-zeta-special` ↔ `Statements.Ch07.zeta_zero_value` | 特殊值与平凡零点 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch07-zeta-special-01`、`ch07-zeta-special-02` |
| `ch07-u07` ↔ `ch07-zeta-zeros` ↔ `Statements.Ch07.riemann_hypothesis_statement` | 零点集与 Riemann 假设 | 定义 | M5 概念辨析 | L1–L4 | 已证 | `ch07-zeta-zeros-01`、`ch07-zeta-zeros-02` |

**章节任务编排**（见 `03_步骤元数据\chapter-tasks\Ch07.yaml`）：本章 1 个学习任务（教材精读，覆盖 7 个单元）+ 19 个证明任务，层分布 L1 6 条 / L2 6 条 / L3 7 条，题库覆盖 100%。

---

## 2. 逐定理教学设计卡

### 2.1 定义 7.1　Gamma 积分（ch07-gamma-def）

- **单元**：`ch07-u01` Gamma 函数的定义与解析性
- **陈述**：Γ(s) = ∫₀^∞ x^{s−1}e^{−x} dx（Re s > 0 时绝对收敛）
- **步骤**：`ch07-gamma-def-01`（积分定义）、`ch07-gamma-def-02`（收敛性）
- **L1 题意**：只给命题与两个候选定义式，问哪个是 Gamma 的定义积分；正确项须同时具备"正半轴""幂次 x^{s−1}""指数衰减 e^{−x}"三要素。
- **L2 句型**：用"Gamma 是 x^{s−1}e^{−x} 在正半轴上的无穷积分"句式补全，并补出收敛条件"当 Re s > 0 时绝对收敛"。
- **L3 关卡**：填入把 Gamma 归约为其积分定义的引理（见题库 `ch07-gamma-def-01`）。
- **就绪度**：已证（`Statements.Ch07.gamma_eq_integral`、`Statements.Ch07.gamma_integral_convergent`）。

### 2.2 定理 7.2　Γ(1) 与阶乘（ch07-gamma-basic）

- **单元**：`ch07-u01`
- **陈述**：Γ(1) = 1；Γ(n+1) = n!（n 为非负整数）
- **步骤**：`ch07-gamma-basic-01`（初值）、`ch07-gamma-basic-02`（整点值）
- **L1 题意**：问 Γ(1) 的值与 Γ(n+1) 与阶乘的关系；干扰项给出"Γ(1)=0""Γ(n+1)=(n+1)!"。
- **L2 句型**：用"把函数方程连用 n 次再乘上 Γ(1)=1"句式补全。
- **L3 关卡**：分别填入给出初值与整点值的两条引理。
- **就绪度**：已证。

### 2.3 定理 7.3–7.4　函数方程与反射公式（ch07-gamma-funeq）

- **单元**：`ch07-u02` Gamma 函数的函数方程与反射公式
- **陈述**：Γ(s+1) = s·Γ(s)；Γ(z)·Γ(1−z) = π/sin(πz)；Γ(s)·Γ(s+½) = Γ(2s)·2^{1−2s}·√π
- **步骤**：`ch07-gamma-funeq-01`（函数方程）、`ch07-gamma-funeq-02`（反射公式）、`ch07-gamma-funeq-03`（倍增公式）
- **L1 题意**：三张卡各问一个式子的右端形状；反射公式的干扰项是"2π/sin(πz)"与"Γ(z)²"。
- **L2 句型**：用"分部积分得函数方程""Γ(z)·Γ(1−z) 等于 π 除以 sin(πz)""倍增公式把半整数处的值换到整倍数处"三句式补全。
- **L3 关卡**：三条引理分别填入。
- **就绪度**：已证。

### 2.4 定理 7.5　Beta–Gamma 关系（ch07-beta-gamma）

- **单元**：`ch07-u03` Beta 函数及其与 Gamma 的关系
- **陈述**：B(p,q) = Γ(p)·Γ(q)/Γ(p+q)
- **步骤**：`ch07-beta-gamma-01`（二重积分换元与雅可比因子）、`ch07-beta-gamma-02`（Beta 积分的定义）
- **L1 题意**：问关系式分母是哪个 Gamma；干扰项为 Γ(p)、Γ(p)Γ(q)。
- **L2 句型**：用"换元 x=uv、y=u(1−v) 的雅可比因子给出 u，分离出的那份积分是 Γ(p+q)"补全。
- **L3 关卡**：填入 Beta–Gamma 关系与 Beta 积分定义两条引理。
- **就绪度**：已证。

### 2.5 定义 7.3　Zeta 级数（ch07-zeta-def）

- **单元**：`ch07-u04` Riemann Zeta 函数与 Euler 乘积公式
- **陈述**：ζ(s) = ∑_{n≥1} n^{−s}（Re s > 1 绝对收敛）；Hurwitz 变体把 n 换成 n+a
- **步骤**：`ch07-zeta-def-01`（Dirichlet 级数）、`ch07-zeta-def-02`（Hurwitz 级数）
- **L1 题意**：问 Zeta 的收敛区间；干扰项为 Re s > 0 与全平面。
- **L2 句型**：用"Zeta 是正整数倒数幂的级数，Hurwitz 版本把 n 平移为 n+a"补全。
- **L3 关卡**：填入把 Zeta 与其级数联系起来的引理与 Hurwitz 级数的收敛引理。
- **就绪度**：已证（级数部分）。

### 2.6 定理 7.6　解析延拓（ch07-zeta-ext）

- **单元**：`ch07-u05` Zeta 函数的解析延拓
- **陈述**：ζ 在 ℂ ∖ {1} 上解析；s = 1 是唯一简单极点，Res(ζ, 1) = 1
- **步骤**：`ch07-zeta-ext-01`（解析性）、`ch07-zeta-ext-02`（留数）
- **L1 题意**：问唯一极点的位置与留数；干扰项为"s=0 留数 1""s=1 留数 2"。
- **L2 句型**：用"延拓后除 s=1 外处处解析，s=1 处留数为 1"补全，并强调延拓与"给发散级数求和"的区别。
- **L3 关卡**：填入解析性结论与留数结论两条引理。
- **就绪度**：已证。

### 2.7 定理 7.7　函数方程（ch07-zeta-funeq）

- **单元**：`ch07-u06` Zeta 函数的函数方程与特殊值
- **陈述**：Λ(1−s) = Λ(s)，Λ(s) = π^{−s/2}Γ(s/2)ζ(s)；显式地 ζ(1−s) = 2(2π)^{−s}Γ(s)cos(πs/2)ζ(s)
- **步骤**：`ch07-zeta-funeq-01`（对称形式）、`ch07-zeta-funeq-02`（显式形式）
- **L1 题意**：问对称中心与显式形式中的三角函数；干扰项为"Re s = 0""sin(πs/2)"。
- **L2 句型**：用"乘上 π^{−s/2}Γ(s/2) 后 ζ(1−s)=ζ(s)"补全，并说明裸的 ζ 并不对称。
- **L3 关卡**：填入对称形式与显式形式两条引理。
- **就绪度**：已证。

### 2.8 定理 7.8　特殊值与平凡零点（ch07-zeta-special）

- **单元**：`ch07-u06`
- **陈述**：ζ(0) = −1/2；ζ(−2n) = 0（n ≥ 1）
- **步骤**：`ch07-zeta-special-01`（ζ(0) 的值）、`ch07-zeta-special-02`（平凡零点）
- **L1 题意**：问 ζ(0) 的值与平凡零点的位置；干扰项为"−1""负奇整数"。
- **L2 句型**：用"ζ(0)=−1/2 来自解析延拓""平凡零点来自 cos(πs/2) 因子"补全。
- **L3 关卡**：填入两条引理。
- **就绪度**：已证。

### 2.9 定义 7.4　临界带与 Riemann 假设（ch07-zeta-zeros）

- **单元**：`ch07-u07` Zeta 零点与素数分布
- **陈述**：一切非平凡零点落在 0 < Re s < 1 内；Riemann 假设断言它们全在直线 Re s = ½ 上
- **步骤**：`ch07-zeta-zeros-01`（零点集的刻画）、`ch07-zeta-zeros-02`（Riemann 假设的形式化陈述）
- **L1 题意**：问临界带范围与假设内容；干扰项为"0 < Re s < ½""Re s = 1"。
- **L2 句型**：用"非平凡零点全在 0<Re s<1，假设进一步要求实部恒为 ½"补全，并区分平凡零点与非平凡零点。
- **L3 关卡**：填入零点集等价与假设陈述两条引理。
- **就绪度**：已证（陈述层面；假设本身仍未被证明）。

### 2.10 T3 方法卡组　Euler 乘积与素数分布（未形式化，纸笔保留）

- **单元**：`ch07-u04`、`ch07-u07`
- **状态**：**未形式化**。标准库中尚无 Euler 乘积公式与素数定理的对应结论，故本组只提供纸笔方法卡，不得标注为已证。
- **方法卡要点**：① 由 Dirichlet 级数按算术基本定理拆成素数的几何级数之积；② 取对数把乘法语言转成加法语言，得 ∑_p p^{−s} 的估计；③ 由此证明素数无穷多个；④ 从 ζ 零点经显式公式读出素数计数。
- **层深**：仅 L1–L2；L3 不开放。

---

## 3. L1 自足性验证记录（章级汇总）

- 全部 9 个条目的 L1 题面均可自足：只给命题与候选式样，不依赖未给出的前置定义。
- 干扰项设计原则：同一形状但量纲/位置错一项（如反射公式的系数 2π、平凡零点的奇偶混淆、Zeta 收敛区间的 Re s > 0）。
- 例外说明：`ch07-zeta-zeros-02` 的 L1 只需复述"实部恒为 ½"，不要求学习者知道该假设的证明状态。

## 4. L2 句型模板与等价表述表（本章实例）

| 步骤 | 句型模板 | 等价表述 |
|---|---|---|
| `ch07-gamma-def-01` | Gamma 是 x^{s−1}e^{−x} 在正半轴上的无穷积分 | Γ(s) = ∫₀^∞ x^{s−1}e^{−x} dx |
| `ch07-gamma-def-02` | 收敛性分 (0,1) 与 (1,∞) 两段讨论 | 原点靠幂次、远端靠指数衰减 |
| `ch07-gamma-basic-01` | 把 s=1 代入定义积分 | Γ(1) = ∫₀^∞ e^{−x} dx = 1 |
| `ch07-gamma-basic-02` | 连用函数方程 n 次并乘上 Γ(1) | Γ(n+1) = n! |
| `ch07-gamma-funeq-01` | 对定义积分分部积分并舍去趋于零的边界项 | Γ(s+1) = s·Γ(s) |
| `ch07-gamma-funeq-02` | Γ(z)·Γ(1−z) 等于 π 除以 sin(πz) | 反射公式 |
| `ch07-gamma-funeq-03` | 倍增公式把半整数处的值换到整倍数处 | Γ(s)·Γ(s+½) = Γ(2s)·2^{1−2s}·√π |
| `ch07-beta-gamma-01` | 换元的雅可比因子给出 u，分离出的那份积分是 Γ(p+q) | B(p,q) = Γ(p)Γ(q)/Γ(p+q) |
| `ch07-beta-gamma-02` | 对称性来自代换 u ↦ 1−u | B(p,q) = B(q,p) |
| `ch07-zeta-def-01` | Zeta 是正整数倒数幂的级数 | ζ(s) = ∑_{n≥1} n^{−s}，Re s > 1 |
| `ch07-zeta-def-02` | Hurwitz 版本把 n 平移为 n+a | ζ(s,a) = ∑_{n≥0} (n+a)^{−s} |
| `ch07-zeta-ext-01` | 延拓后除 s=1 外处处解析 | 延拓是函数的解析延拓，不等于给发散级数定和 |
| `ch07-zeta-ext-02` | (s−1)·ζ(s) 在 s→1 时趋于 1 | ζ(s) = 1/(s−1) + γ + O(s−1) |
| `ch07-zeta-funeq-01` | 乘上 π^{−s/2}Γ(s/2) 后 ζ(1−s)=ζ(s) | 裸的 ζ 不对称 |
| `ch07-zeta-funeq-02` | 显式形式右端出现 cos(πs/2) | 前提：s 不是非正整数且 s ≠ 1 |
| `ch07-zeta-special-01` | ζ(0) = −1/2 来自解析延拓 | 不能用原级数直接算 |
| `ch07-zeta-special-02` | 平凡零点来自显式函数方程中的 cos(πs/2) 因子 | s = −2, −4, −6, … |
| `ch07-zeta-zeros-01` | 非平凡零点全在 0<Re s<1 | 零点关于实轴与临界线四重对称 |
| `ch07-zeta-zeros-02` | 假设进一步要求实部恒为 ½ | 等价于素数计数误差 O(√x log²x) |

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 预期结果 | 条目 | 步骤 | 题目（题库 stepId） | 判定层 |
|---|---|---|---|---|
| 能写出 Gamma 的积分定义与收敛条件 | `ch07-gamma-def` | `ch07-gamma-def-01`、`ch07-gamma-def-02` | 同名 | L1 / L2 / L3 |
| 能用函数方程连用得到阶乘值 | `ch07-gamma-basic` | `ch07-gamma-basic-01`、`ch07-gamma-basic-02` | 同名 | L1 / L2 / L3 |
| 能写出并解释函数方程、反射公式、倍增公式 | `ch07-gamma-funeq` | `ch07-gamma-funeq-01`、`ch07-gamma-funeq-02`、`ch07-gamma-funeq-03` | 同名 | L1 / L2 / L3 |
| 能说明 Beta–Gamma 关系中雅可比因子的作用 | `ch07-beta-gamma` | `ch07-beta-gamma-01`、`ch07-beta-gamma-02` | 同名 | L1 / L2 / L3 |
| 能写出 Zeta 级数并说明收敛区间 | `ch07-zeta-def` | `ch07-zeta-def-01`、`ch07-zeta-def-02` | 同名 | L1 / L2 / L3 |
| 能说明解析延拓与极点结构 | `ch07-zeta-ext` | `ch07-zeta-ext-01`、`ch07-zeta-ext-02` | 同名 | L1 / L2 / L3 |
| 能写出函数方程并说明为何要作用在完备 Zeta 上 | `ch07-zeta-funeq` | `ch07-zeta-funeq-01`、`ch07-zeta-funeq-02` | 同名 | L1 / L2 / L3 |
| 能写出 ζ(0) 与平凡零点并说明来源 | `ch07-zeta-special` | `ch07-zeta-special-01`、`ch07-zeta-special-02` | 同名 | L1 / L2 / L3 |
| 能准确表述临界带与 Riemann 假设 | `ch07-zeta-zeros` | `ch07-zeta-zeros-01`、`ch07-zeta-zeros-02` | 同名 | L1 / L2 / L3 |

## 6. 规范符合性自检

- 旧格式 `exit_check` 键名 `criterion`：**0 处**（本章统一用 `exit_check` 的 L1–L4 键）。
- 层名混用 A/B/C：**0 处**（本章一律 L1–L4）。
- 步骤主键在 proof-ir、lean、教学设计与章节任务清单四处一致：**已核对，19 个步骤 id 全部对齐**。
- `Statements/Ch07.lean` 与 `Chapters/Ch07.lean` 全部声明零 `sorry`，工程构建通过。
- Euler 乘积公式与素数定理在 §2.10 明确标注为**未形式化**，未混入已证条目。
