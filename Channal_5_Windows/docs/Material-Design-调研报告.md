# Google UI 设计风格系统性调研报告（Material Design）

> **文档性质**：Channel 5 Web UI 设计参考依据 · 调研报告
>
> **版本** v1.0 · **日期** 2026-10-08
>
> **调研方法**：官方站点直接抓取（fluent2.microsoft.design、mui.com、developer.apple.com/design、Wikipedia HIG 词条）＋ Bing 检索交叉验证；m3.material.io 为 JS 渲染站点无法抓取正文，其规范细节依据公开稳定事实撰写并在参考资料中标注。
>
> **结论先行**：当前 Channel 5 v1.1 使用 MUI v5 默认主题（Google Blue #1a73e8 + 圆角 12），属于 **Material Design 2 风格实现**（MUI 官方声明其组件库目前基于 MD2）。与 Material Design 3（现行版本）相比缺少：语义化色彩角色体系、Type Scale 排版刻度、Tonal Surface 高度体系、状态层（State layers）、Window Size Classes 响应式。本报告给出差距清单与 token 化改造路径（§8）。

---

## 1. 调研背景与 Web UI 设计完成度确认

### 1.1 当前完成情况

| 层面 | 已完成（v1.1） | 缺口 |
|---|---|---|
| 组件层 | MUI v5 全套组件（AppBar/Card/Chip/Tree/TextField 等 40+），三栏布局、目录树、任务卡、判卷、笔记/讨论 | 组件用法未对照 M3 组件规范逐项校准（如按钮层级、chip 变体、导航容器选型） |
| 色彩 | Google Blue 主色 + 深蓝灰顶栏 + 成功/警告色，手工定义明暗两套 | 无 M3 语义化色彩角色（color roles）体系；对比度未做 WCAG 系统校验；无动态配色能力 |
| 排版 | Roboto/Noto Sans SC 字体栈，字号手调 | 未采用 M3 Type Scale 命名刻度（Display/Headline/Title/Body/Label × S/M/L） |
| 高度/形状 | elevation 手用、圆角统一 12 | 无 tonal elevation（色调分层）策略；无 shape scale |
| 交互 | hover 状态由 MUI 默认 | 未系统化状态层（state layers：hover 8% / pressed 12%）与 ripple 语义 |
| 响应式 | 桌面三栏为主，窄屏部分隐藏 | 未引入 Window Size Classes（compact/medium/expanded）与 canonical layouts |
| 无障碍 | MUI 内建基础 | 无对比度审计、焦点管理、屏幕阅读器专检 |

**判定**：功能与视觉 MVP 已完成且可用；**设计规范层面未完成系统化落地**，故先行本调研。

### 1.2 为什么选 Material Design（既定约束回顾）

用户已指定"网页设计按照 Google 的网页设计规范（Material Design 风格）执行"。本报告任务是把该约束细化为可执行的规范体系，并论证其在教学场景下的适配性（§7）。

---

## 2. Google 设计体系演进脉络

| 阶段 | 时间 | 标志 | 对界面的核心影响 |
|---|---|---|---|
| Material Design 1 | 2014（Google I/O） | "Material is the metaphor"——纸墨隐喻 | 统一的 z 轴高度（shadow elevation）、印刷式排版（Roboto）、浮起按钮（FAB）、涟漪反馈 |
| Material Design 2 | 2018 | 组件更工程化、暗色模式规范化 | 底部导航、Chip、Snackbar 等组件定型；**MUI（Material UI）即按此代实现，至今官方声明仍基于 MD2** |
| **Material Design 3（M3 / Material You）** | 2021（Android 12）→ 2022 全平台 | 动态取色（dynamic color）、个性化、自适应 | **色彩角色（color roles）**取代固定色板；**tonal elevation**（色调分层）补充阴影；大型圆角与 shape scale；Type Scale 命名体系 |
| M3 Expressive | 2025 Google I/O | 更富表现力的形状/动效（弹簧曲线、形状变形） | 组件变体扩展（如按钮形状/重量可调），不影响 M3 基础 token 结构 |

> 依据：m3.material.io 官方站点自述 "an **adaptable system** of guidelines, components, and tools"（站点 2026-05 仍在线更新）；MD2→M3 演进与 Material You 为公开稳定事实；M3 Expressive 于 2025 I/O 公布。

**对本项目的定位**：以 **M3 为目标规范**（现行版本、可演进到 Expressive），同时接受 **MUI 的 MD2 实现现状**，用主题 token 层弥合（§8.2）。

---

## 3. 核心设计原则（M3）

1. **Material is the metaphor（材质隐喻）**：界面元素是"有厚度、有光影、可移动"的纸片；层级通过高度与色调表达，而非拟物纹理。
2. **Bold, beautiful, vivid（大胆鲜明）**：大色块、大圆角、充分的留白与层级对比；色彩承担结构功能（容器色区分表面层级）。
3. **Motion provides meaning（动效传达意义）**：动效解释空间关系与因果，不做纯装饰；使用统一的缓动与时长 token。
4. **Adaptable（自适应）**：一套规范覆盖手机/平板/桌面/Web；通过 **Window Size Classes** 决定布局形态而非逐点断点。
5. **Personal & accessible（个性化与无障碍）**：动态取色从种子色生成完整色板并**内建对比度约束**；触控目标 ≥ 48dp；文字/图标对 WCAG 对比度要求内建于色彩系统。

---

## 4. 视觉规范

### 4.1 色彩系统（M3 最大革新点）

M3 用**语义化角色（color roles）**而非"品牌色+灰阶"：

| 角色组 | 典型角色 | 用途 |
|---|---|---|
| 强调色 | `primary` / `on-primary` / `primary-container` / `on-primary-container` | 主操作、选中态；container 用于弱强调表面（如选中项背景） |
| 次强调 | `secondary(+container/on-)` | 次级操作（M3 中区分度低于 M2） |
| 第三强调 | `tertiary(+container/on-)` | 差异化点缀（如任务点橙色） |
| 中性 | `surface` / `surface-variant` / `outline` / `outline-variant` | 页面/卡片底色与描边 |
| 中性变体 | `surface-container-lowest/low/high/highest` | **tonal elevation**：用色调深浅（而非阴影）表达表面层级 |
| 反色 | `inverse-surface` / `inverse-on-surface` | Snackbar 等反转表面 |

- 明暗两套色板由**色调调色板（tonal palette）**生成：从种子色按 **HCT 色彩空间**（Hue-Chroma-Tone，感知均匀）取 tone 值（0–100），保证同一角色在明暗模式下视觉重量一致；
- **动态取色（dynamic color）**：从壁纸/品牌图提取种子 → 生成 5 组调色板（primary/secondary/tertiary/neutral/neutral-variant）→ 映射到角色；
- **无障碍内建**：角色配对（如 `on-primary` 对 `primary`）在生成时即满足 WCAG 对比度（正文 ≥ 4.5:1，大字 ≥ 3:1）。

> 对本项目的直接映射：`任务点橙 = tertiary`、`目录树选中项 = primary-container + on-primary-container`（当前实现已接近此语义）、`卡片层级 = surface-container-*`。

### 4.2 字体排版（Type Scale）

M3 定义 **15 个命名角色**（5 组 × 3 档）：

| 组 | 角色（Large/Medium/Small） | 参考字号（Desktop/大屏） |
|---|---|---|
| Display | display-large / medium / small | 57 / 45 / 36px（展示性大字） |
| Headline | headline-large / medium / small | 32 / 28 / 24px（页面级标题） |
| Title | title-large / medium / small | 22 / 16 / 14px（卡片/区块标题，medium 为 500 字重） |
| Body | body-large / medium / small | 16 / 14 / 12px（正文，medium 为 400 字重默认正文） |
| Label | label-large / medium / small | 14 / 12 / 11px（按钮/标签/角标，500 字重） |

- 字体族：Android 用 **Roboto / Roboto Flex**（可变字体），Google 自家 Web 产品多用 **Google Sans**；Web 项目标准做法 = Roboto + 本地化字体栈（本项目：`Noto Sans SC / Microsoft YaHei`，已正确）；
- 行高、字距、字重均随角色内建（如 body-large 行高 24px）。

> 对本项目的映射：`章标题 = headline-medium`、`条目名 = title-medium`、`任务正文 = body-large/medium`、`step id 等宽注记 = label-medium + mono`、`徽章 = label-small`。

### 4.3 图标（Material Symbols）

- 现行图标体系为 **Material Symbols**（取代 Material Icons）：**可变字体图标**，四轴可调——`weight`（粗细 100–700）、`fill`（填充/描边，用于选中态）、`grade`（视觉重量微调）、`optical size`（随尺寸优化）；
- 选中态 = fill 1 / 未选态 = fill 0（本项目目录树的对勾/圆圈可按此强化）；
- 命名约定与语义化（如 `check_circle`、`lock`、`school`），与本项目 MUI Icons（同源图标库）兼容。

### 4.4 形状（Shape Scale）

- M3 定义 shape scale：`none(0) / extra-small(4) / small(8) / medium(12) / large(16) / extra-large(28) / full(圆形/胶囊)`；
- 用途约定：小元件（chip/文本框）= small~medium，卡片 = large，FAB/大对话框 = extra-large，按钮 = full；
- 本项目当前统一 12px 圆角——建议按上述语义分档（卡片 16、Chip full、按钮 full、对话框 28）。

### 4.5 高度（Elevation）与状态层（State Layers）

- M3 双轨高度：**阴影（shadow elevation 0–5）+ 色调分层（tonal elevation，surface-container 系列）**；暗色模式下以 tonal 为主、阴影减弱；
- **状态层**：交互态在组件底色上叠加半透明主色——hover 8%、focus 12%（另有焦点环）、pressed 12%、dragged 16%；这是 M3 触感的统一来源；
- 涟漪（ripple）：M2 标志性反馈，M3 仍保留在触屏交互中。

### 4.6 布局与响应式

- **Window Size Classes**：按窗口宽度分类——compact（<600dp）/ medium（600–840dp）/ expanded（≥840dp，另含 large ≥1200、extra-large ≥1600 档）；以类名而非具体断点驱动布局决策；
- **Canonical layouts（规范布局）**：三类可组合模板——`列表-详情（list-detail）`、`信息流（feed）`、`支撑面板（supporting panel）`；
- 4dp 基线网格；导航组件随窗口档切换（compact = bottom navigation，medium = navigation rail，expanded = navigation drawer）。

> 对本项目的映射：当前"左工具栏 60px + 主区 + 右栏 400px"即 M3 的 **rail + content + supporting panel** 组合；expanded 档完全合规，medium 档应折叠右栏为可开合面板，compact 档右栏转抽屉（当前仅部分实现，属 §8 改造项）。

---

## 5. 典型组件规范与交互模式

### 5.1 组件分组（M3 官方组件分类）

| 组 | 代表组件 | 本项目对应 |
|---|---|---|
| 操作 | Button（filled/tonal/outlined/text 四层级）、FAB（含 extended/large）、Icon button | "标记任务点完成"（filled）、工具栏 IconButton、跳转按钮（tonal） |
| 传达 | Chip（assist/filter/input/suggestion 四类）、Badge、Progress（linear/circular）、Snackbar | 知识点标签 = suggestion/assist chip、目录待办徽章 = Badge、顶栏进度 = linear progress、保存反馈 = Snackbar |
| 容器 | Card（elevated/filled/outlined）、Dialog、Bottom sheet、List | 任务卡 = outlined card、关于对话框 = basic dialog |
| 导航 | Navigation bar / rail / drawer、Tabs（primary/secondary）、Top app bar（small/center-aligned/medium/large） | 顶栏 = center-aligned top app bar、右栏 = secondary tabs、工具栏 = navigation rail |
| 文本输入 | Text field（filled/outlined）、Search | 目录搜索 = search view、判卷代码框 = outlined text field（mono） |
| 选择 | Checkbox、Switch、Slider、Segmented button | 任务点勾选 = checkbox、"任务点/教材正文"切换 = **segmented button**（M3 推荐，替代普通 Tabs 的场景） |

### 5.2 交互模式要点

- **按钮四层级语义**：filled = 最高优先级主操作（每屏少量）；tonal = 次级；outlined = 中等强调；text = 低强调内联操作；
- **触摸目标** ≥ 48×48dp（含内边距）；键盘焦点可见（focus ring 3px 主色）；
- **选中态表达**：navigation 组件用指示器（active indicator pill），列表项用 `on-secondary-container` 配色 pill——比"仅变色"更 M3；
- **不可用（locked）表达**：disabled 组件降低不透明度至 38%（内容色）；配合工具说明替代原因（本项目"前序未完成"锁定已符合此模式，可再加强 tooltip 与 disabled 透明度统一）。

---

## 6. 动效规范

- **时长 token**：short（50–200ms，微反馈）/ medium（250–400ms，进出场）/ long（450–600ms，容器变换）；**easing token**：standard、emphasized（M3 引入的强调曲线，进出不对称）；
- **转换模式**：shared axis（同级切换）、fade through（内容替换）、container transform（卡片→详情，教学场景"任务卡展开"可参考）；
- 原则：动效解释空间与因果；**尊重系统"减弱动态效果"设置**（`prefers-reduced-motion`）。

---

## 7. 应用特点：优势、局限与适用场景

### 7.1 优势

1. **体系完备、开箱即用**：从 token 到组件到动效全链路规范，团队无需自建设计语言；
2. **无障碍与自适应内建**：色彩角色生成即含对比度约束；size classes 体系对跨设备友好；
3. **生态成熟**：Web 端 MUI（React）生态完整、文档与社区规模大；Figma Kit / Sync plugin 支持设计-代码 token 互通（MUI 官网确认提供 Design Kit 与 Sync plugin）；
4. **跨代兼容性好**：M2 组件库可通过主题 token 逐步向 M3 视觉迁移，不必推倒重来；
5. **中文场景可用性**：Roboto + Noto Sans SC 组合成熟；组件密度与文本溢出策略（ellipsis）对中文友好。

### 7.2 局限性

1. **"Google 味"同质化**：默认主题辨识度低，教育/品牌类产品需定制 token 才能形成个性；
2. **实现库代际滞后**：**MUI 官方明确其组件库"currently adopts Material Design 2"**（官网 FAQ），M3 的部分新组件/行为（如 segmented button 的完整形态、tonal elevation 全量）需自行主题化或等待库跟进——本项目受此直接影响；
3. **移动优先痕迹**：FAB、bottom sheet 等组件在桌面 Web 场景需克制使用；
4. **规范更新快**：M3 Expressive（2025）继续演进，token 需随版本维护；
5. **信息密集界面的密度**：M3 默认留白较大，对"教材正文+代码+判卷输出"这类高密度教学界面需要显式密度调优（compact density）。

### 7.3 适用场景判断

| 适用 | 需谨慎 |
|---|---|
| 内容型/工具型跨端应用；需要快速交付的 MVP；强调一致性与无障碍的 education/compliance 场景 | 品牌差异化极强的消费级营销站；追求平台原生观感（应用内嵌 iOS 风格要求）；像素级定制品牌系统 |

**本项目（复分析互动教材）判定**：内容型 + 工具型（阅读/判卷/讨论）+ 跨端诉求 + 小团队快速迭代——**Material Design 适用**；需注意 §7.2-2 的库代际问题与 §7.2-5 的密度调优。

---

## 8. 三大设计体系对比

### 8.1 总览

| 维度 | **Material Design 3（Google）** | **Human Interface Guidelines（Apple）** | **Fluent 2（Microsoft）** |
|---|---|---|---|
| 哲学隐喻 | 材质隐喻：有形、有层级、可动的"纸" | **Clarity（清晰）、Deference（谦逊，内容优先）、Depth（纵深）**；2025 年演进到 **Liquid Glass**（液态玻璃材质，WWDC 2025） | "Fluent flow"：直观、流动、协调（官网 "Let the flow design"）；软角、亚克力/Mica 材质、光效 |
| 色彩 | 语义角色 + HCT 动态取色 + 内建对比度 | 语义/动态色（Vibrancy），跟随系统外观；SF 色板 | 主题色 + 中性色板，强调 Windows 主题与品牌色；**官方提供 Color Contrast Checker（WCAG）** |
| 排版 | Type Scale 15 角色，Roboto/Google Sans | SF Pro / SF Compact / New York（衬线），**Dynamic Type**（用户字号缩放是一等公民） | Segoe UI Variable（可变字体，随字号优化） |
| 图标 | Material Symbols（可变四轴） | **SF Symbols**（7000+ 符号，四轴可变：weight/scale/hierarchical 渲染模式等；官方 SF Symbols 7 已发布） | Fluent Icons（Segoe Fluent Icons 字体） |
| 高度/材质 | 阴影 + tonal elevation 双轨 | 材质（materials）：模糊/毛玻璃系（Liquid Glass 后大幅强化） | Acrylic（亚克力）、Mica（应用级底色采样）等真实材质 |
| 动效 | emphasized easing、container transform | spring 动画、Liquid Glass 形变 | 连接动效（connected animations）、页面过渡 |
| 平台范围 | Android 优先，全平台（Web 一等） | Apple 全平台（设计资源提供 Figma/Sketch 模板与色卡） | **Web/iOS/Android/Windows 四平台组件**（官网确认）+ Windows 11 系统观感 |
| 无障碍 | 内建于色彩/目标尺寸/焦点 | 平台级 VoiceOver/Dynamic Type/Reduce Motion | 官网突出 **Focus Order 注释工具 + Color Contrast Checker**（WCAG） |
| Web 实现生态 | **MUI（React，MD2 现状）**、Material Web Components | Web 无官方库（通常仿 HIG 风格自建） | **Fluent UI React（官方，微软系产品同源）** |

### 8.2 差异要点解读

1. **色彩哲学**：M3 把"个性化"做成系统（用户壁纸驱动）；HIG 把"跟随系统外观与可访问字号"做成一等公民；Fluent 强调"与系统桌面融为一体"（Mica 采样桌面壁纸）。**Web 应用三者的最大公约数 = 语义化 token + 明暗双模式 + 对比度合规**。
2. **"内容优先"分歧**：HIG 的 Deference 主张 chrome 退后、内容为主——对**教材阅读界面**是重要启发：正文视图应最大化内容面积、弱化容器感；M3 的卡片化倾向在此场景需收敛。
3. **平台一致性 vs 品牌一致性**：HIG 主张"在哪个平台就像哪个平台"；M3/Fluent 主张"品牌体系跨平台一致"。本项目是 Web 应用（单平台 Web、跨设备），M3 路线成本最低且符合用户既定选择。
4. **工具链**：三者均有 Figma Kit；MUI 另提供 Sync plugin（Figma token → 主题代码），与本报告 §9 的 token 化路径直接衔接。

### 8.3 对本项目的选型结论

维持 **Material Design（M3 为目标规范）+ MUI 实现库**，理由：用户既定约束、React 生态成熟度、proof-ir token 体系与 M3 token 概念同构（§9）；同时吸收 HIG 两条原则补 M3 之短——**阅读界面 Deference（内容优先）**与**字号缩放一等公民**（对应现有"字号三档"功能，升级为全站 token 缩放）。

---

## 9. 对 Channel 5 的落地建议（差距清单与改造路径）

### 9.1 M3 Token 化改造清单（按优先级）

| # | 项 | 现状 | 目标（M3） | 工作量 |
|---|---|---|---|---|
| T1 | 色彩角色化 | 手工 palette | 建立 M3 角色映射表（primary/tertiary/surface-container-* 等）写入 MUI theme；任务点橙迁 `tertiary`、选中态迁 `primary-container` | 小（theme.js 一处） |
| T2 | 排版刻度 | 手调字号 | 按第 4.2 节 Type Scale 命名重排 `typography`；字号三档改为全局 `fontScale` token | 小 |
| T3 | 形状分档 | 统一 12 | 卡 16 / chip·按钮 full / 对话框 28 / 文本框 8 | 小 |
| T4 | 状态层统一 | MUI 默认 | 统一 hover 8% / pressed 12% token；锁定期 38% 不透明度 | 小 |
| T5 | tonal elevation | 阴影为主 | 暗色模式改用 `surface-container-*` 分层；阴影收敛 | 中 |
| T6 | 响应式 size classes | 固定三栏 | ≥840 expanded（现状三栏）；600–840 medium（右栏可折叠）；<600 compact（右栏抽屉 + 底部导航替代工具栏） | 中 |
| T7 | 图标可变轴 | 静态 Material Icons | 选中态 fill 切换（目录树勾选、工具栏图标）；升级 Material Symbols（可变字体） | 中 |
| T8 | 无障碍审计 | 未系统做 | 对比度扫描（正文/次要/禁用/代码块暗底）；焦点环统一；触控目标 48dp 核查 | 中 |
| T9 | 阅读界面 Deference | 教材视图 = outlined 卡 | 正文视图去卡片化：surface 直出 + 行宽约束（65–75 字符）+ 行高 1.85（已达标） | 小 |
| T10 | 动效 token | 零散 transition | 统一 medium 时长 + emphasized 缓动 + `prefers-reduced-motion` 支持 | 小 |

### 9.2 实施要点

1. **MUI 与 M3 的桥**：MUI 的 `createTheme`（palette/typography/shape/components）即 token 注入点；MD2 组件形态与 M3 视觉的差异用 `components.MuiXxx.styleOverrides` 修正（如 Button 圆角 full、Card 无阴影+描边）；
2. **与课程数据体系对齐**：proof-ir 的四层（L1–L4）可在 UI 色彩上建立稳定语义——L1 纸笔 = `secondary-container`、L2 句型 = `primary-container`、L3 代码 = 暗底代码面板（不随主题翻转，固定深色以贴合编辑器习惯）、L4 构造 = `tertiary-container`；就绪度门禁 🔒 用 `on-surface-variant` + 38% 透明度；
3. **教育场景专项**：正文公式（KaTeX）与主题色无关，须保证暗色模式下公式颜色继承 `on-surface`；判卷输出红/绿除色彩外附文字标签（色盲友好）；
4. **验证基线**：改造后用 `verify-e2e.ps1` 回归功能 + 人工对照 M3 规范清单（T1–T10 逐项销项，登记于工作稿）。

---

## 10. 参考资料清单

| # | 来源 | 内容 | 获取状态 |
|---|---|---|---|
| 1 | https://m3.material.io/ | M3 官方站点（adaptable system 自述；styles/components/foundations 全套规范） | 站点在线（2026-05 更新）；JS 渲染，自动抓取受限，规范细节按公开稳定事实撰写 |
| 2 | https://fluent2.microsoft.design/ | Fluent 2 官网：四平台组件、Figma kits、无障碍工具（Focus Order、Color Contrast Checker） | ✅ 已抓取 |
| 3 | https://mui.com/material-ui/ | MUI 官网：40+ 组件、主题化、Design Kit/Sync plugin；FAQ 明确"currently adopts Material Design 2" | ✅ 已抓取 |
| 4 | https://developer.apple.com/design/ | Apple Design 总览：HIG 入口、Design Resources（Figma/Sketch 模板、SF Symbols 7000+、Icon Composer）、Liquid Glass（WWDC 2025） | ✅ 已抓取 |
| 5 | https://en.wikipedia.org/wiki/Human_interface_guidelines | HIG 定义/目的/平台清单（Apple HIG、Android Design、Fluent、HarmonyOS Design 等） | ✅ 已抓取 |
| 6 | Material Design 演进（MD1 2014 / M2 2018 / M3 2021 / Expressive 2025）与 M3 规范细节（色彩角色、Type Scale、Shape Scale、State layers、canonical layouts） | 公开稳定事实 | 综合撰写（标注为知识综合，细节可在 m3.material.io 线上核对） |
| 7 | WCAG 2.x 对比度要求（正文 4.5:1、大字 3:1） | 无障碍基线 | 公开标准 |

> **报告性质说明**：第 4–6 节的 M3 规范细节（角色名、刻度数值、状态层百分比等）为 Material Design 公开发布的稳定规范；因 m3.material.io 为 JS 渲染站点、自动抓取仅能取得页面标题，以上细节未做逐字网络校验，落地前如需逐条核对请线上访问 m3.material.io 对应页面。

---

**下一步**：按 §9.1 优先级（T1–T4 小改动先行）在 v1.2 执行 M3 token 化，逐项销项登记于 `.codeartsdoer/channel5-webapp/` 工作稿。