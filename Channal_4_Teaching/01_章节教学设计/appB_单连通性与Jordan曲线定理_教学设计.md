# 附录 B 教学设计（Channel 4）

> **文档性质**：章节教学设计，按《教学方式总纲》§4 模板书写；结构与文风对齐既有范本 `Ch13_Theta函数及其应用_教学设计.md`。
>
> **版本**：v1.0 · **日期**：2026-10-21
>
> **上游**：`Channal_3_Content\01_教材正文\_units\appB\`（5 个教材单元）／ `03_步骤元数据\proof-ir\appB.yaml` ／ `03_步骤元数据\chapter-tasks\appB.yaml`（本章无 Lean 声明、无题库条目，全部为 L1–L2 纸笔层）
>
> **章属性**：**阅读材料** · 不做主线要求 · **单元制正文结构**（本章正文为单元制 `appB-u01`–`appB-u05`）。
>
> **术语口径**：层名一律 L1–L4；难度独立标度（`difficulty` 为数值 1–5，不作交互层引用）。
>
> **形式化来源说明**：本章**无 Lean 声明**。标准库 v4.34.1 中只有 `IsSimplyConnected`（集合意义下的单连通），没有 `SimplyConnected` 结构、没有缠绕数（winding number）、没有 Jordan 曲线定理。整章按 `blocked_declaration_absent` 登记，L3 层在 `proof-ir/appB.yaml` 中显式 `enabled: false`。
>
> **大纲对应**：本实现对应《Channel 1 教程开发大纲》第三部分「附录 B　单连通性与 Jordan 曲线定理（阅读材料）」，作为第 3、4 章的"理论补注"。

---

## 1. 内容清单与教学方式总表

就绪度以正式 SSOT 为准；单元制正文结构与 M1–M7 教学方式不变。

- **正式已证**：无（本章不含任何 Lean 声明）。
- **未形式化的部分**：单连通性的等价刻画、缠绕数与指数映射、Jordan 曲线定理、Cauchy 定理的一般形式、留数定理的注记——全章按 `blocked_declaration_absent` 登记，只开放 L1–L2 的纸笔方法卡。
- **签名校准**：单连通 = 闭曲线可缩成点；绕数是**整数**且是**拓扑不变量**；Jordan 定理的"恰有两块"依赖"简单"假设；Cauchy 积分公式**不需要**区域单连通。
- **教学定位**：本附录不进入主线学习路径的要求，只作为第 3、4、6 章的理论补注；练习页的全部任务均为 L1–L2 纸笔层。

| 载体（单元 ↔ yaml） | 名称 | 类型 | 教学方式 | 层深 | 就绪度 | 填空/关卡绑定 |
|---|---|---|---|---|---|---|
| `appB-u01` ↔ `appb-simply-connected` | 单连通性的等价刻画 | 定理 | M5 概念辨析 | L1–L2 | 阻塞 | `appb-simply-01`、`appb-simply-02` |
| `appB-u02` ↔ `appb-winding` | 缠绕数与指数映射 | 定理 | M2 纸笔推演 | L1–L2 | 阻塞 | `appb-winding-01`、`appb-winding-02` |
| `appB-u03` ↔ `appb-jordan` | Jordan 曲线定理 | 定理 | M5 概念辨析 | L1–L2 | 阻塞 | `appb-jordan-01`、`appb-jordan-02` |
| `appB-u04` ↔ `appb-cauchy-general` | Cauchy 定理的一般形式 | 定理 | M2 纸笔推演 | L1–L2 | 阻塞 | `appb-cauchy-01`、`appb-cauchy-02` |
| `appB-u05` ↔ `appb-residue-jordan` | 留数定理与 Jordan 曲线的注记 | 定理 | M3 方法演练 | L1–L2 | 阻塞 | `appb-residue-01`、`appb-residue-02` |

**章节任务编排**（见 `03_步骤元数据\chapter-tasks\appB.yaml`）：本章 1 个学习任务（教材精读，覆盖 5 个单元）+ 10 个证明任务，层分布 L1 5 条 / L2 5 条 / L3 0 条（L3 层在本章不开放）；全部 10 条任务无题库条目，标注豁免。

---

## 2. 逐定理教学设计卡

### 2.1 定理 B.1　单连通性的等价刻画（appb-simply-connected）

- **单元**：`appB-u01` 单连通性的等价刻画
- **陈述**：区域 $\Omega$ 单连通，当且仅当其补集的每个连通分支都包含无穷远点；等价地，$\Omega$ 中任何闭曲线的环绕数为零
- **状态**：**未形式化**（`blocked_declaration_absent`）。标准库 v4.34.1 中没有 `SimplyConnected` 结构与补集刻画定理，只开放 L1–L2。
- **步骤**：`appb-simply-01`（补集分支刻画）、`appb-simply-02`（逐点等价与判别法）
- **L1 题意**：问 $\Omega$ 单连通等价于什么；干扰项为「$\Omega$ 是凸集」「$\Omega$ 有界」。
- **L2 句型**：用「补集的有界分支允许闭曲线绕行，绕数为零才可缩成一点」句式补全。
- **L3 关卡**：不开放。

### 2.2 定理 B.2　缠绕数（appb-winding）

- **单元**：`appB-u02` 缠绕数与指数映射
- **陈述**：对闭曲线 $\gamma$ 与 $a\notin\gamma$，$\operatorname{Ind}(\gamma,a)=\frac{1}{2\pi i}\oint_\gamma\frac{dz}{z-a}$；它是整数、局部常值、且是拓扑不变量
- **状态**：**未形式化**（`blocked_declaration_absent`）。标准库中无缠绕数定义与整数性定理，只开放 L1–L2。
- **步骤**：`appb-winding-01`（指数映射与绕数）、`appb-winding-02`（绕数的变化规律）
- **L1 题意**：问绕数的取值；干扰项为「实数」「复数」。
- **L2 句型**：用「沿曲线连续选取对数分支，指数映射绕单位圆的圈数为整数」句式补全。
- **L3 关卡**：不开放。

### 2.3 定理 B.3　Jordan 曲线定理（appb-jordan）

- **单元**：`appB-u03` Jordan 曲线定理
- **陈述**：简单闭曲线在平面中把其余部分分为恰好两个连通分支：内部（有界）与外部（无界）
- **状态**：**未形式化**（`blocked_declaration_absent`）。标准库中无 Jordan 曲线定理，只开放 L1–L2。
- **步骤**：`appb-jordan-01`（内外两分支的划分）、`appb-jordan-02`（证明思路与困难）
- **L1 题意**：问 Jordan 曲线把平面分成几块；干扰项为「一块」「三块」。
- **L2 句型**：用「内部是绕数为 1 的点集，外部是绕数为 0 且含无穷远的点集」句式补全。
- **L3 关卡**：不开放。

### 2.4 定理 B.4　Cauchy 积分定理的一般形式（appb-cauchy-general）

- **单元**：`appB-u04` Cauchy 定理的一般形式
- **陈述**：若 $f$ 在区域 $\Omega$ 上全纯且 $\gamma$ 是 $\Omega$ 中的闭曲线，则 $\oint_\gamma f\,dz=0$；特别地，当 $\Omega$ 单连通时对任意闭曲线成立
- **状态**：**未形式化**（`blocked_declaration_absent`）。绕数加权的 Cauchy 公式需要标准库中没有的绕数与 Jordan 工具，只开放 L1–L2。
- **步骤**：`appb-cauchy-01`（闭曲线上的积分）、`appb-cauchy-02`（原函数的存在性）
- **L1 题意**：问在区域上全纯的函数何时有原函数；干扰项为「总是有」「永没有」。
- **L2 句型**：用「闭路积分为零则路径无关，路径无关则定义原函数」句式补全。
- **L3 关卡**：不开放。

### 2.5 定理 B.5　留数定理的计数形式（appb-residue-jordan)

- **单元**：`appB-u05` 留数定理与 Jordan 曲线的注记
- **陈述**：若 $f$ 在简单闭曲线内部全纯、在边界上有可去奇点，则 $\oint f\,dz=0$；若有孤立奇点，则积分等于 $2\pi i$ 乘以留数之和
- **状态**：**未形式化**（`blocked_declaration_absent`）。绕数加权的留数定理需要标准库中没有的绕数剖面语言，只开放 L1–L2。
- **步骤**：`appb-residue-01`（围道与 Jordan 曲线的联系）、`appb-residue-02`（计数解释）
- **L1 题意**：问辐角原理中 $\oint f'/f\,dz$ 等于什么；干扰项为「$2\pi i$ 零点数」「0」。
- **L2 句型**：用「计数解释与绕数在点处的取值一致」句式补全。
- **L3 关卡**：不开放。

---

## 3. L1 自足性验证记录（章级汇总）

- 全部 5 个条目的 L1 题面均可自足：只给命题与候选式样，不依赖未给出的前置定义。
- 干扰项设计原则：同一形状但类型/块数错一项（如单连通写成「$\Omega$ 是凸集」、绕数写成「实数」、Jordan 分支写成「三块」）。
- 全部条目均为阻塞条目——本章考的是概念与判据，不是证明细节。

## 4. L2 句型模板与等价表述表（本章实例）

| 步骤 | 句型模板 | 等价表述 |
|---|---|---|
| `appb-simply-01` | 补集的有界分支允许闭曲线绕行，绕数为零才可缩成一点 | 补集分支刻画 |
| `appb-simply-02` | 补集的有界分支允许闭曲线绕行，绕数为零才可缩成一点 | 逐点等价与判别法 |
| `appb-winding-01` | 沿曲线连续选取对数分支，指数映射绕单位圆的圈数为整数 | 指数映射与绕数 |
| `appb-winding-02` | 沿曲线连续选取对数分支，指数映射绕单位圆的圈数为整数 | 绕数的变化规律 |
| `appb-jordan-01` | 内部是绕数为 1 的点集，外部是绕数为 0 且含无穷远的点集 | 内外两分支的划分 |
| `appb-jordan-02` | 内部是绕数为 1 的点集，外部是绕数为 0 且含无穷远的点集 | 证明思路与困难 |
| `appb-cauchy-01` | 闭路积分为零则路径无关，路径无关则定义原函数 | 闭曲线上的积分 |
| `appb-cauchy-02` | 闭路积分为零则路径无关，路径无关则定义原函数 | 原函数的存在性 |
| `appb-residue-01` | 计数解释与绕数在点处的取值一致 | 围道与 Jordan 曲线的联系 |
| `appb-residue-02` | 计数解释与绕数在点处的取值一致 | 计数解释 |

## 5. 预期结果汇总映射（章级 ↔ 定理级 ↔ 题目级）

| 预期结果 | 条目 | 步骤 | 题目（题库 stepId） | 判定层 |
|---|---|---|---|---|
| 能说出单连通性的补集刻画 | `appb-simply-connected` | `appb-simply-01`、`appb-simply-02` | 无（豁免） | L1 / L2 |
| 能说出绕数的定义与整数性来源 | `appb-winding` | `appb-winding-01`、`appb-winding-02` | 无（豁免） | L1 / L2 |
| 能说出 Jordan 曲线的两块结构与各自特征 | `appb-jordan` | `appb-jordan-01`、`appb-jordan-02` | 无（豁免） | L1 / L2 |
| 能说出原函数存在与单连通的关系 | `appb-cauchy-general` | `appb-cauchy-01`、`appb-cauchy-02` | 无（豁免） | L1 / L2 |
| 能写出辐角原理的计数形式 | `appb-residue-jordan` | `appb-residue-01`、`appb-residue-02` | 无（豁免） | L1 / L2 |

## 6. 规范符合性自检

- 旧格式 `exit_check` 键名 `criterion`：**0 处**（本章统一用 `exit_check` 的 L1–L4 键）。
- 层名混用 A/B/C：**0 处**（本章一律 L1–L4）。
- 步骤主键在 proof-ir 与教学设计、章节任务清单三处一致：**已核对，10 个步骤 id 全部对齐**；本章无 Lean 声明，`lean` 维度为空且不参与命名检查。
- 全章 5 个条目均标注 `generic_formal_status: blocked_declaration_absent`，L3 层在 `proof-ir/appB.yaml` 中 `enabled: false`。
- 章节任务清单中 10 条任务全部带 `noQuiz: true` 豁免标记，无 L3 任务。
- 本章作为**阅读材料**处理：不在大纲主线要求内，仅作为第 3、4、6 章的理论补注。
