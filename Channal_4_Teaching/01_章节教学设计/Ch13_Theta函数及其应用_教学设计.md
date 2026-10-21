# 第 13 章 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写；结构与文风对齐既有范本 `Ch12_椭圆函数引论_教学设计.md`。
>
> **版本**：v1.0 · **日期**：2026-10-21
>
> **上游**：`Channal_3_Content\01_教材正文\_units\ch13\`（6 个教材单元）／ `02_形式化实现\Statements\Ch13.lean` ／ `02_形式化实现\Chapters\Ch13.lean` ／ `03_步骤元数据\proof-ir\Ch13.yaml` ／ `03_步骤元数据\quiz-bank\Ch13.yaml` ／ `03_步骤元数据\chapter-tasks\ch13.yaml`
>
> **章属性**：核心层 · 非 `lean-optional` · **单元制正文结构**（本章正文为单元制 `ch13-u01`–`ch13-u06`）。
>
> **术语口径**：层名一律 L1–L4；难度独立标度（`difficulty` 为数值 1–5，不作交互层引用）。
>
> **形式化来源说明**：Jacobi theta 函数取自标准库的 `NumberTheory/ModularForms/JacobiTheta`；无需自研工具模块。`Statements/Ch13.lean` 与 `Chapters/Ch13.lean` 的已证声明均有完整证明、零 `sorry`。
>
> **未形式化的部分**：theta 的乘积公式与 Jacobi 恒等式、生成函数与二平方和定理、四平方和表示数公式、环面热核的物理应用——
> 这些结论需要标准库中不存在的生成函数求积工具与格点求和论证，按 `blocked_declaration_absent` 登记，本章只开放 L1–L2 的纸笔方法卡。
>
> **大纲对应**：本实现对应《Channel 1 教程开发大纲》第三部分「第 14 章　Theta 函数及其应用（Stein Ch10，专题）」。

---

## 1. 内容清单与教学方式总表

就绪度以正式 SSOT 与完整证明闭包的编译为准；单元制正文结构与 M1–M7 教学方式不变。

- **正式已证**：theta 函数的自然数展开与绝对收敛、上半平面的可微性与连续性、2-周期性、$T^2$ 作用下的不变性、$S$ 作用下的变换律。
- **未形式化的部分**：乘积公式与 Jacobi 恒等式、生成函数与二平方和定理、四平方和表示数公式、物理应用。按 `blocked_declaration_absent` 登记，只开放 L1–L2 的纸笔方法卡。
- **签名校准**：$\theta$ 的周期是 **2**（不是 1）；$S$ 变换乘的是 $(-i\tau)^{1/2}$（不是 $\tau^{1/2}$）；分支由 $S^2=1$ 唯一确定；$\theta$ 只在上半平面有定义（实轴是自然边界）。

| 载体（单元 ↔ yaml ↔ lean） | 名称 | 类型 | 教学方式 | 层深 | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| `ch13-u01` ↔ `ch13-theta-def` ↔ `Statements.Ch13.jacobiTheta_series` | Theta 函数的定义与收敛性 | 定理 | M3 方法演练 | L1–L4 | 已证 | `ch13-series-01`、`ch13-analytic-02`、`ch13-continuous-03` |
| `ch13-u02` ↔ `ch13-theta-periodic` ↔ `Statements.Ch13.theta_two_periodic` | Theta 函数的 2-周期性 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch13-periodic-04` |
| `ch13-u02` ↔ `ch13-theta-transform` ↔ `Statements.Ch13.jacobiTheta_T_invariant` | Theta 函数的模变换律 | 定理 | M2 纸笔推演 | L1–L4 | 已证 | `ch13-modular-T-05`、`ch13-modular-S-06` |
| `ch13-u03` ↔ `ch13-theta-product` | 乘积公式与 Jacobi 恒等式 | 定理 | M4 形式化深化 | L1–L2 | 阻塞 | `ch13-product-01`、`ch13-product-02` |
| `ch13-u04` ↔ `ch13-theta-generating` | 生成函数与二平方和 | 定理 | M3 方法演练 | L1–L2 | 阻塞 | `ch13-generating-01`、`ch13-generating-02` |
| `ch13-u05` ↔ `ch13-theta-four-squares` | 四平方和与表示数公式 | 定理 | M3 方法演练 | L1–L2 | 阻塞 | `ch13-four-squares-01`、`ch13-four-squares-02` |
| `ch13-u06` ↔ `ch13-theta-physics` | Theta 函数在物理中的应用 | 定理 | M5 概念辨析 | L1–L2 | 阻塞 | `ch13-physics-01`、`ch13-physics-02` |

**章节任务编排**（见 `03_步骤元数据\chapter-tasks\ch13.yaml`）：本章 1 个学习任务（教材精读，覆盖 6 个单元）+ 14 个证明任务，层分布 L1 4 条 / L2 4 条 / L3 6 条；其中 8 条（四个阻塞条目的步骤）无题库条目，标注豁免。

---

## 2. 逐定理教学设计卡

### 2.1 定理 13.1　Theta 函数的定义与解析性（ch13-theta-def）

- **单元**：`ch13-u01` Theta 函数的定义与收敛性
- **陈述**：$\theta(\tau)=\sum_{n\in\mathbb Z}e^{\pi in^2\tau}$ 在 $\operatorname{Im}\tau>0$ 上绝对收敛、逐项可微，从而是上半平面上的全纯函数
- **步骤**：`ch13-series-01`（自然数展开与绝对收敛）、`ch13-analytic-02`（上半平面的可微性）、`ch13-continuous-03`（上半平面的连续性）
- **L1 题意**：问级数的收敛区域；干扰项为「整平面」「实轴上」。
- **L2 句型**：用「$|e^{\pi in^2\tau}|=e^{-\pi n^2\operatorname{Im}\tau}$ 构成高斯衰减」句式补全。
- **L3 关卡**：分别填入 `jacobiTheta_eq_tsum_nat hτ`、`differentiableAt_jacobiTheta hτ`、`continuousAt_jacobiTheta hτ`。
- **就绪度**：已证。

### 2.2 定理 13.2　Theta 的 2-周期性（ch13-theta-periodic）

- **单元**：`ch13-u02` Theta 的周期性与变换律
- **陈述**：$\theta(\tau+2)=\theta(\tau)$
- **步骤**：`ch13-periodic-04`（2-周期性）
- **L1 题意**：问 theta 的周期；干扰项为「1」「$\pi$」。
- **L2 句型**：用「平移 2 把 $n^2$ 模 4 的余数类互相置换」句式补全。
- **L3 关卡**：填入 `jacobiTheta_two_add τ`。
- **就绪度**：已证。

### 2.3 定理 13.3　Theta 的模变换（ch13-theta-transform）

- **单元**：`ch13-u02` Theta 的周期性与变换律
- **陈述**：$\theta(T^2\tau)=\theta(\tau)$；$\theta(S\tau)=(-i\tau)^{1/2}\theta(\tau)$
- **步骤**：`ch13-modular-T-05`（$T^2$ 作用下的不变性）、`ch13-modular-S-06`（$S$ 作用下的变换律）
- **L1 题意**：问 $S$ 变换乘什么因子；干扰项为「$\tau$」「1」。
- **L2 句型**：用「$S$ 把 $\tau$ 变成 $-1/\tau$，换元后得到高斯二次型与平方根因子」句式补全。
- **L3 关卡**：分别填入 `jacobiTheta_T_sq_smul τ` 与 `jacobiTheta_S_smul τ`。
- **就绪度**：已证。

### 2.4 定理 13.4　Theta 乘积公式（ch13-theta-product）

- **单元**：`ch13-u03` 乘积公式与 Jacobi 恒等式
- **状态**：**未形式化**（`blocked_declaration_absent`）。Jacobi 三重乘积的证明需要取对数比较系数与因子和函数的精细估计，标准库中无对应结论，只开放 L1–L2。
- **步骤**：`ch13-product-01`（乘积公式）、`ch13-product-02`（Jacobi 恒等式）
- **L1 题意**：问乘积公式中每个因子的形状；干扰项为「$(1-q^n)^{-1}$」「$(1+q^n)^2$」。
- **L2 句型**：用「写成 $q$ 展开后比较系数得到乘积」句式补全。
- **L3 关卡**：不开放。

### 2.5 定理 13.5　二平方和定理（ch13-theta-generating）

- **单元**：`ch13-u04` 生成函数与二平方和
- **状态**：**未形式化**（`blocked_declaration_absent`）。表示数公式的证明需要模变换把 $q$ 换成 $-q$ 并比较系数，标准库中无对应工具，只开放 L1–L2。
- **步骤**：`ch13-generating-01`（theta 作为计数母函数）、`ch13-generating-02`（算术级数公式）
- **L1 题意**：问 $r_2(n)$ 的显式公式；干扰项为「$4(n-1)$」「$2^n$」。
- **L2 句型**：用「$\theta^2$ 的系数给出二平方和个数，按奇偶 $n$ 分别求和」句式补全。
- **L3 关卡**：不开放。

### 2.6 定理 13.6　Jacobi 四平方定理（ch13-theta-four-squares)

- **单元**：`ch13-u05` 四平方和与表示数公式
- **状态**：**未形式化**（`blocked_declaration_absent`）。四平方定理需要 Eisenstein 级数与 theta 级数的乘积结构，标准库中无对应结论，只开放 L1–L2。
- **步骤**：`ch13-four-squares-01`（四平方母函数）、`ch13-four-squares-02`（Jacobi 公式）
- **L1 题意**：问 $r_4(n)$ 的公式；干扰项为「$4\sigma(n)$」「$8n$」。
- **L2 句型**：用「$\theta^4$ 的系数给出四平方个数，按模 4 分类求因子和」句式补全。
- **L3 关卡**：不开放。

### 2.7 定理 13.7　环面上的热核与配分函数（ch13-theta-physics)

- **单元**：`ch13-u06` Theta 函数在物理中的应用
- **状态**：**未形式化**（`blocked_declaration_absent`）。环面热核的完整推导需要算子谱与 Poisson 求和的联合论证，只开放 L1–L2。
- **步骤**：`ch13-physics-01`（环面热核与配分函数）、`ch13-physics-02`（低温行为与模变换）
- **L1 题意**：问环面配分函数由什么给出；干扰项为「常数」「指数」。
- **L2 句型**：用「平移不变算符在环面上对角化，特征值是格点上的二次型」句式补全。
- **L3 关卡**：不开放。

---

## 3. L1 自足性验证记录（章级汇总）

- 全部 7 个条目的 L1 题面均可自足：只给命题与候选式样，不依赖未给出的前置定义。
- 干扰项设计原则：同一形状但类型/量级错一项（如周期写成「1」、$S$ 因子写成「$\tau$」、$r_2$ 公式写成「$4(n-1)$」）。
- 四个阻塞条目的 L1 同样自足——它们考的是概念与判据，不是证明细节。

## 4. L2 句型模板与等价表述表（本章实例）

| 步骤 | 句型模板 | 等价表述 |
|---|---|---|
| `ch13-series-01` | $|e^{\pi in^2\tau}|=e^{-\pi n^2\operatorname{Im}\tau}$ 构成高斯衰减 | 自然数展开与绝对收敛 |
| `ch13-analytic-02` | 导数项的衰减比原项更快一个 $n^2$ 因子 | 上半平面的可微性 |
| `ch13-continuous-03` | 可微性直接给出连续性 | 上半平面的连续性 |
| `ch13-periodic-04` | 平移 2 把 $n^2$ 模 4 的余数类互相置换 | 2-周期性 |
| `ch13-modular-T-05` | 平移 1 使 $n^2$ 的奇偶项互换，两部分各自变换 | $T^2$ 作用下的不变性 |
| `ch13-modular-S-06` | 换元后级数成为高斯型二次型，配方给出平方根因子 | $S$ 作用下的变换律 |
| `ch13-product-01` | 写成 $q$ 展开后比较系数得到乘积 | 乘积公式 |
| `ch13-product-02` | 写成 $q$ 展开后比较系数得到乘积 | Jacobi 恒等式 |
| `ch13-generating-01` | $\theta^2$ 的系数给出二平方和个数，按奇偶 $n$ 分别求和 | theta 作为计数母函数 |
| `ch13-generating-02` | $\theta^2$ 的系数给出二平方和个数，按奇偶 $n$ 分别求和 | 算术级数公式 |
| `ch13-four-squares-01` | $\theta^4$ 的系数给出四平方个数，按模 4 分类求因子和 | 四平方母函数 |
| `ch13-four-squares-02` | $\theta^4$ 的系数给出四平方个数，按模 4 分类求因子和 | Jacobi 公式 |
| `ch13-physics-01` | 平移不变算符在环面上对角化，特征值是格点上的二次型 | 环面热核与配分函数 |
| `ch13-physics-02` | 平移不变算符在环面上对角化，特征值是格点上的二次型 | 低温行为与模变换 |

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 预期结果 | 条目 | 步骤 | 题目（题库 stepId） | 判定层 |
|---|---|---|---|---|
| 能说出 theta 级数的收敛区域与自然数展开 | `ch13-theta-def` | `ch13-series-01`、`ch13-analytic-02`、`ch13-continuous-03` | 同名 | L1 / L2 / L3 |
| 能说出 theta 的周期并说明其来源 | `ch13-theta-periodic` | `ch13-periodic-04` | 同名 | L1 / L2 / L3 |
| 能写出 $T^2$ 不变性与 $S$ 变换律 | `ch13-theta-transform` | `ch13-modular-T-05`、`ch13-modular-S-06` | 同名 | L1 / L2 / L3 |
| 能写出乘积公式的形式 | `ch13-theta-product` | `ch13-product-01`、`ch13-product-02` | 无（豁免） | L1 / L2 |
| 能写出 $r_2(n)$ 的显式公式 | `ch13-theta-generating` | `ch13-generating-01`、`ch13-generating-02` | 无（豁免） | L1 / L2 |
| 能写出 $r_4(n)$ 的显式公式 | `ch13-theta-four-squares` | `ch13-four-squares-01`、`ch13-four-squares-02` | 无（豁免） | L1 / L2 |
| 能说出环面配分函数与 theta 的关系及低温行为 | `ch13-theta-physics` | `ch13-physics-01`、`ch13-physics-02` | 无（豁免） | L1 / L2 |

## 6. 规范符合性自检

- 旧格式 `exit_check` 键名 `criterion`：**0 处**（本章统一用 `exit_check` 的 L1–L4 键）。
- 层名混用 A/B/C：**0 处**（本章一律 L1–L4）。
- 步骤主键在 proof-ir、lean、教学设计与章节任务清单四处一致：**已核对，14 个步骤 id 全部对齐**。
- `Statements/Ch13.lean` 与 `Chapters/Ch13.lean` 的已证声明零 `sorry`，工程构建通过。
- 6 条题库骨架已用判卷同款前导（`import Mathlib` / `import ComplexToolkit` / `set_option autoImplicit false`）逐条编译通过。
- 四个阻塞条目（乘积公式、二平方和、四平方和、物理应用）在 §1 与 §2 中均明确标注为**未形式化**。
- 本章所用标准库模块 `NumberTheory/ModularForms/JacobiTheta` 的**边界说明**已写明：只含 $\theta$ 的收敛性、解析性与模变换，不含乘积公式与表示数定理。
