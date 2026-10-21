# Channel 5 · 交互方式（互动教学 Web 应用）

> **版本** v1.4 · 2026-10-08 · 视觉规范：Google Material Design 3（MUI v5 token 层弥合实现）
>
> **功能参考**：`Examples/Screenshot 2026-10-07 233704.png`（学习通学生学习页：顶栏 + 左工具栏 + 主学习区 + 右侧目录/讨论/笔记/标注）
>
> **v1.2 增量**：① 修复 L3 判卷 UI 崩溃回归等三处缺陷；② **关卡级判卷**（`quiz-bank/` 题库骨架挖空 + 服务端口径比对，无题库自动回退自由实验）；③ **M3 token 化 T1–T10**（色彩角色化 / 字阶 / 形状分档 / 状态层 / tonal elevation / size classes 等，销项登记见 `.codeartsdoer/channel5-webapp/03_设计调研与M3改造计划.md`）。
>
> **v1.3 增量**：① **Lean 实时审查**（2s 防抖，纯编译器信号：诊断定位 / sorry / 未解决目标，审查不产生关卡结论）；② **填空作答持久化**（L1/L2 非代码填空 + 回顾示 + 参考答案显式对照）；③ **受限自然语言纯规则判定**（关键词/句式/候选三型口径，零 AI）；④ **移动端适配**（compact 抽屉 / medium 收窄 / 触控 ≥44px / 输入框 ≥16px）；⑤ **学习流程调整**（进入章节前先选学习模式 L1–L4，全局持久化，任务卡默认聚焦所选层）。
>
> **v1.4 增量**：① **双发行版**（`server/edition.json`：网页版 = cookie 身份 / 本地版 = 本地学习者标识文件 + 断网全功能）；② **本地数据管理**（设置面板按类清除八类数据，强制确认，原子清除，身份保留）；③ **发行包**（`pack-local.ps1` 打包 + `start.ps1` 一键启动，更新覆盖解压不触碰 `server/data/`）。

## 1. 启动

```powershell
# 生产形态（推荐）：Express 同端口托管 API + 前端构建产物
cd Channal_5_Windows/web;   npm.cmd install;  npm.cmd run build
cd ../server;               npm.cmd install;  npm.cmd start
# → http://localhost:5175

# 前端开发模式（热更新，/api 代理到 5175）
cd Channal_5_Windows/web;   npm.cmd run dev   # → http://localhost:5174
```

端到端验证脚本：`Channal_5_Windows/verify-e2e.ps1`（启动 → API 读写 → SPA 托管 → 停止，一键回归）。

## 2. 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 课程数据库 | `Channal_3_Content/03_步骤元数据/proof-ir/*.yaml`（SSOT） | 15 章 / 152 条目 / 233 步骤，step id 为共享主键；另有 `chapter-tasks/*.yaml` 编排层 |
| 题库 | `Channal_3_Content/03_步骤元数据/quiz-bank/*.yaml` | 挖空骨架 / 匹配口径 / 参考解析 / L1L2 填空槽位 / L2 判定口径；与 proof-ir 按 step id 对齐，5 秒热重载；**答案与口径仅存服务端内存** |
| 学习者身份 | **双发行版**：网页版 Cookie（`learner=<UUID>`，HttpOnly）｜本地版本地标识文件（`data/local-learner.json`，免 cookie） | 免注册：数据按 id 分桶（`data/learners/<id>.json`，五字段：progress/notes/bookmarks/answers/learnMode）；讨论区全班共享 |
| API 层 | Node.js + Express + js-yaml（模块化：quiz / compile / verify-engine / store / edition / identity / purge） | 启动加载 yaml 为内存课程库，**5 秒轮询热重载**；发行版联动校验，非法组合拒绝启动 |
| L3 判卷 | 本机 lake 工具链（**常驻 `lean --server` 工作池**，Mathlib/ComplexToolkit 预 import，120s 超时，有界并发 + 队列） | **先编译后匹配**两段式：编译通过 + 挖空口径匹配（exact/candidates）= 关卡通过；判卷不改完成状态 |
| 实时审查 | 与判卷共用工作池 | 纯编译器信号（诊断定位/sorry/未解决目标），2s 防抖单在途，**审查不产生关卡结论** |
| 前端 | React 18 + Vite 5 + **MUI v5**（M3 token）+ marked + KaTeX | M3 语义色板（L1=secondary-container / L2=primary-container / L3=固定暗底 / L4=tertiary-container）；compact/medium/expanded 分档布局 |
| 托管 | Express 静态托管 `web/dist` + SPA fallback | 单端口生产形态；本地版发行包另含便携 node + start.ps1 |

### 判卷编译工作池

Lean 每次编译都要加载 Mathlib 的 8548 个 olean（6.0 GB），固定成本约 22 s，**与提交代码的多少无关**——这是判卷延迟的全部来源。

判卷服务因此**常驻** `lean --server` 进程（`server/compile.js`）：每个工作进程内固定一个 scratch 文件，首次 `didOpen` 付掉一次 import 成本，之后每份提交用 `didChange` 全文替换，复用已加载环境。

| | 旧实现 | 现实现 |
|---|---|---|
| 单次编译 | 22–25 s（每请求新起 `lake env lean` 进程） | 约 0.28 s |
| 并发 | 全局单会话，后来者一律 429 | 有界并发（工作进程数）+ FIFO 队列，不再硬拒 |
| 相同代码重复提交 | 每次重新编译 | 命中结果缓存直接返回 |
| 进程内存 | 每请求一个 Mathlib 环境 | 固定 N 个常驻环境 |

- 工作进程数默认随机器内存收敛（每个约 2.3 GB），可用环境变量 `C5_LEAN_WORKERS` 显式指定。
- `lean --server` 不可用时自动降级为旧的 `lake env lean` 串行路径：功能不受影响，仅速度回落。
- 诊断内容与 CLI 逐例对拍一致，见 `server/verify-compile-parity.mjs`。

### 教材 / 练习双视图的切换

两个视图是**各自独立**的版面（不并排、不共屏），但共享同一份进度与作答状态。切换时的实现要点：

- **两视图常驻挂载**，隐藏者用绝对定位 + `visibility` 脱离滚动溢出——不卸载重挂。因此已载入的教材正文、已写的证明代码、已填的答案都不会因为切视图而丢失或重新拉取。
- **逐视图记忆阅读位置**：切换时回到该视图上次的滚动位置，容器设 `overflow-anchor: none` 避免高度骤变时浏览器自行挪动位置。
- **视图状态独立成 context**（`useView`），切换不会让整棵树（含全部任务卡）重渲染；任务卡另加 `React.memo`。

效果：切换首帧约 30 ms，内容无塌陷、无分段增长，滚动零漂移。回归门禁见 `tools/verify-ui-switch.mjs`。

## 3. 页面结构（对照截图映射）

```
┌────────────────── TopAppBar：返回课程 | 章节详情 | 任务点 n/m + 进度条 ──────────────────┐
├────┬──────────────────────────────────────────────────┬──────────────────────────────┤
│工具│  主学习区（StudyPane，双视图切换）                  │  右侧栏（400px，四标签页）      │
│栏  │  · 条目头：定理名 + 陈述 + 难度/依赖 chips          │  · 目录：搜索框 + 三级章节树    │
│60px│  · [任务点学习] 提示条 + 任务卡流                   │    （未完成任务点徽章/完成对勾/  │
│回顶│     — intent + kind/难度/前置/lemma chips          │     当前项高亮）               │
│跳转│     — L1–L4 四层任务 Tabs（就绪度门禁缓开 🔒）      │  · 讨论：全班共享，发帖/回看    │
│字号│     — L3 卡内 Lean 判卷（输入→lake 真实编译）       │  · 笔记：按 step id 记录/删除   │
│收藏│     — 提示链（hints 折叠）+ 干扰项辨析（distractors）│  · 标注：text_anchor + 收藏管理 │
│夜间│  · [教材正文] qmd 渲染 + KaTeX 公式 + 锚点粗定位    │                               │
└────┴──────────────────────────────────────────────────┴──────────────────────────────┘
```

交互教学规则（与截图机制对应）：

- **任务点徽章**：目录树每个条目显示未完成 step 数（橙色），全部完成变绿色对勾；
- **完成条件**：对应截图"观看 ≥90%"——本课程改为"达成该步骤 `exit_check.L1` 判据（自评勾选）"；
- **顺序门禁**：条目内前序任务点未完成时后续卡片锁定（对应"未完成任务点前不可拖拽"），跨条目仍可自由导航；
- **就绪度门禁**：statement-only / 待回填步骤的 L3/L4 层显示 🔒 缓开（依据《教材—教学衔接对照说明》§4.3）。

## 4. 数据读写（前后端契约）

**读（课程库，只读 SSOT）：**

| API | 返回 |
|---|---|
| `GET /api/health` | 服务状态 + 课程库加载时间 |
| `GET /api/me` | 当前学习者身份（由 cookie 决定；无 cookie 时种植并 Set-Cookie） |
| `GET /api/outline` | 目录树：章 → 条目 → step（含当前学习者的 `done` 状态） |
| `GET /api/chapters/:key` | 单章完整数据（entry 的 statement/layers/exit_check/hints/distractors/deps） |
| `GET /api/textbook/:key` | 章对应 qmd 教材正文原文（去 YAML 头，前端 marked+KaTeX 渲染） |

**写（学习者数据，按 cookie id 分桶持久化 `data/learners/<id>.json`）：**

| API | 作用 | 校验 |
|---|---|---|
| `POST /api/progress` `{stepId, done}` | 任务点完成/撤销 | stepId 必须存在于课程库（否则 400） |
| `GET /api/notes?stepId=` / `POST /api/notes` / `DELETE /api/notes/:id` | 笔记 CRUD（挂 step id，按学习者隔离） | text 必填 |
| `GET /api/bookmarks` / `POST /api/bookmarks` | 条目收藏切换 | entryId 必须存在 |
| `POST /api/judge` `{stepId, code}` 或 `{stepId, fills}` | **L3 判卷**：自由实验（code）/ 关卡模式（fills 逐挖空填充）两种请求；先编译后口径匹配；关卡响应附加 `level{passed, reason, failedHoles}` | 编译结论 `ok:true`；关卡响应含 `level`；队列满 429；120s 超时 |
| `GET /api/quiz/:stepId` | 题库读取：骨架 + 挖空位声明 + 填空槽位（**答案与口径永不下发**） | 无题库步骤 `mode:'free'`；未知 stepId 404 |
| `POST /api/quiz/:stepId/reveal` | 参考代码与逐段解析按需揭示（无状态副作用） | 未登记参考 404 |
| `POST /api/review` `{stepId, code}` | **实时审查**：诊断（级别/行列/消息）+ 目标状态（sorry/未解决目标） | 响应**不含 level 字段**；队列满 429 `{busy:true}` |
| `GET /api/answers` / `POST /api/answers` `{stepId, layer, slotKey, text}` | L1/L2 填空作答持久化（键 `stepId::layer::slotKey`，覆盖更新） | 槽位必须在题库 blanks 声明；≤2000 字符 |
| `POST /api/l2check` `{stepId, text}` | **受限自然语言纯规则判定**（keywords/template/candidates 三型 + 归一化） | 结果不持久化；无口径步骤 `supported:false`；**零 AI** |
| `GET /api/learnmode` / `POST /api/learnmode` `{learnMode}` | 学习模式全局持久化（L1–L4 四值枚举） | 非法值 400 |

**共享（全班）：**

| API | 说明 |
|---|---|
| `GET /api/discussions?chapterKey=` / `POST /api/discussions` | 章级讨论区；author 自动带学习者短标识（`学生-xxxx`）；首次使用 seed 欢迎帖 |

**发行版（v1.4，仅本地版注册 purge）：**

| API | 说明 |
|---|---|
| `GET /api/edition` | 发行版事实唯一来源：`{edition, dataManagement, about{version, editionLabel, dataLocations, purgeNote}}` |
| `POST /api/purge` `{categories[]}` | 按类清除（八类封闭枚举：五桶类 / discussions / judgeTemp / frontendPrefs 前端本地执行）；逐类原子清除；**web 版此路由不注册（404 双保险）** |

**内容修改即生效**：直接编辑 `proof-ir/*.yaml` → 服务器 5 秒内热重载 → 前端刷新即为新内容（目录树、任务卡、四层投影全部由 yaml 投影生成，前端无硬编码内容）。这是"模块化设计、后台修改教学内容"的落地形态：yaml 是唯一内容源。

**编码注意（Windows）**：JSON/JS 文件必须无 BOM UTF-8；`.ps1` 含中文时**必须带 BOM**（PowerShell 5.1 无 BOM 按 ANSI 解析）。

## 5. 后续路线（对齐《发布方案-WebUI与华为云部署.md》）

1. ~~关卡级 Lean 判卷~~：✅ v1.2 已落地（`quiz-bank/` 题库骨架挖空 + 服务端口径比对；示范条目见 Ch03.yaml，后续按 proof-ir 内容生产节奏逐步登记 110 步骤）；
2. **qmd 阅读增强**：公式渲染已就绪；后续按 Quarto 产物托管（OBS+CDN）替换运行时渲染，支持交叉引用与全书检索；
3. **部署**：API 层 CCE/ECS 容器化（判卷会话内存校准见发布方案 §3.2），静态层 OBS + CDN，CodeArts Pipeline CI（含 verify-trace 门禁）；本地版发行包已就绪（`pack-local.ps1`），云端部署可复用同一代码库（web 发行版）；
4. ~~账号体系~~：按用户决策不建账号体系（cookie / 本地标识已落地）；
5. **回归资产**：`verify-e2e.ps1`（端到端含关卡判卷/审查/模式断言）、`server/verify-cookie.mjs`（cookie 隔离 7 断言）、`server/verify-api.mjs`（B1/B2 快速断言 17 项）、`server/verify-judge.mjs`（判卷/审查编译类断言）、`server/verify-edition.mjs`（web 版发行版基线）、`tools/verify-ui-switch.mjs`（浏览器级：视图切换无塌陷/无漂移/作答不丢）。

**确定性验证总则**：全部自动判定/审查仅依据 ① 本机 `lake env lean` 真实编译信号 ② 自建 yaml 题库口径比对；系统不依赖、不调用任何 AI 判定服务。
## 6. 更新与发布

**分工**：使用者看仓库根目录的说明文件（获取、启动、更新五步、失败回退、学习记录位置）；维护者看 `tools/update/README.md`（打包、校验、发布、常见失败处置）。

**发布形态**：单一全量包，解压即用；网页版由使用者自行部署，不在本系统的更新范围内。

**工程约束**：

1. **打包前必须移走 `server/data`**：源数据目录非空时打包脚本会以 `E_SOURCE_DATA_DIRTY` 拒绝执行。这是开发机的真实学习数据，不得进入发行包。
2. **发布包不含数据与缓存**：包内 `server/data` 路径数必须为 0、构建缓存路径数必须为 0；打包后由边界扫描强制校验。
3. **更新器在包外分发**：`apply-update.ps1` 作为 Release 的第 4 个附件分发，包内只放只读验证脚本与词表，不含任何自动更新程序。
4. **版本单一事实源**：版本号只在仓库根 `VERSION` 中修改；版本历史只由发布脚本追加到 `release/versions.json`。
5. **数据零迁移**：更新与回退全过程不写入、不删除、不重命名 `server/data`，不要求使用者执行任何迁移动作。

**本地版打包**：`pack-local.ps1`（调试可用 `-IncludeLake`，发布模式禁止包含缓存）；**发布打包**：`tools/update/pack-release.ps1`；**发布前检查**：`tools/update/publish.ps1`。