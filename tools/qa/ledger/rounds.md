# 轮次流水（QA 循环台账）

> 配套文件：[缺陷总池](defects.md)（跨轮次累计的唯一事实源）、[无法处理台账](unresolved.md)。
> 本文件只记录**每轮发生了什么**：测了什么、结果如何、修了什么、下一步测什么。
> 循环规则：① 设计测试方案并分发子 agent → ② 多 agent 汇聚问题并设计修复 → ③ 修复并回归 → ④ 寻找新的测试思路 → 回到 ①。
> 停止条件：仅由用户决定。

## round-04（2026-10-22，本轮）

### 本轮起点：接手的是「三轮积累的烂摊子」
接手时状态：
- `tmp/qa-harness` = **62 310 MB**（round-01 12 358 + 01reg 12 075 + 01reg2 12 318 + round-02 12 642 + round-03 12 858）
- **台账文件不存在**（round-03 的 4 个泳道报告 agent 全部 `lost`，`defects.md` / `unresolved.md` 从未落盘）
- **`tools/qa/Start-LaneServer.ps1` 与 `Stop-LaneServer.ps1` 缺失** ⇒ `run-regression.ps1` 起不了服务 ⇒ 服务侧断言从未真正执行过

### 阶段 ①：环境治理与根因定位（主 agent）

| 动作 | 结果 |
|---|---|
| 补齐 `Start-LaneServer.ps1` / `Stop-LaneServer.ps1` | 起服务 → 轮询 `/api/health` 就绪 → 写 `logs/server.pid`；停服务 → 按 pid 杀 + **按端口兜底杀** + 等端口释放。已实跑验证 |
| 修正 `-Lanes` 逗号拆分 | `powershell -File` 不拆逗号 ⇒ 建出一条名为 `api,content,…` 的畸形泳道（且 `run-regression` 侧会**假绿**）。已在两个脚本中显式拆分 |
| 修正 `Copy-Tree` 的联接点处理 | PowerShell 5.1 的 `Copy-Item` 会**跟随**目录联接复制内容 ⇒ 每轮 release 泳道实吃 12 GB。改为**原样重建为联接** |
| release 泳道排除 `winapp_build/out` + `debug` | release 泳道体积 **12 143 MB → 111.9 MB** |
| 修正 `Invoke-Native` 的退出码采集 | `Start-Process -PassThru` 未持句柄 ⇒ `ExitCode` 为 `$null` ⇒ **通过的脚本被判 FAIL**。加 `$null = $proc.Handle` + 兜底。已实跑：`verify-content` → `PASS (exit=0)`、`verify-purity` → `FAIL (exit=1)` |
| 回归入口加**前置自检** | 依赖脚本缺失时**直接失败退出**（exit 2），不得降级成「服务未就绪」 |
| Lean worker 按泳道给默认值 | 只有 formal 需要 1 个 worker（约 3 GB），其余泳道 0（串行路径） |
| **磁盘治理** | 分块回收 **48.9 GB**：`tmp/` 62 310 MB → **1 398 MB**（-97.8%）。分块是因为受信任删除启动器有 30 s 固定超时，大目录必然失败（见 `QA-04-harness-005`） |
| **台账落盘** | 新建 `tools/qa/ledger/defects.md`（10 条）与 `tools/qa/ledger/unresolved.md`（6 条） |

### 关键根因（本轮确认，跨三轮未被发现）
`winapp_build\installer\out\app-data` 是指向 `Dist_Windows` 的**目录联接**；
`New-QaLanes.ps1` 用 `Copy-Item` 复制 `winapp_build` ⇒ **跟随联接复制了 12 GB 实体内容**。
而 `Dist_Windows` 之所以有 12 GB，是因为 `stage-payload-v16.ps1` 把 `02_形式化实现/.lake`（Mathlib 判卷缓存，含 490 MB git 历史）整包打进载荷。
两者叠加 ⇒ 每轮 12 GB ⇒ 三轮 36 GB。

### 阶段 ②：分发子 agent（6 泳道 + 1 设计）
| Agent | 泳道 | 端口 | 专项 |
|---|---|---|---|
| 1 | content | 6211 | 纯净度失败取证 |
| 2 | api | 6210 | 路径泄露 / 路由 / 硬编码常量 |
| 3 | formal | 6212 | **`olean.private` 读失败根因**（+1 Lean worker） |
| 4 | frontend | 6214 | 内部术语泄露 / 脱敏闭合 / 门禁假绿 |
| 5 | e2e | 6213 | 同源判卷 / 深链 / v15·v16 基线 |
| 6 | release | 6215 | **载荷体积实测 + 裁 `.git` 是否影响离线判卷** |
| 7 | — | — | 覆盖盲区地图 + 5–8 个**新测试脚本设计**（面向 round-05） |

### 阶段 ②：已排除的假设（避免下轮重复劳动）
- `lake env printenv LEAN_PATH` 在 Windows 上**必然失败**（无 POSIX `printenv`，退出码 2），但 `compile.js` 的回退分支 `lake env node -e …` 可用，返回 11 条合法路径 ⇒ **不是** `LEAN_PATH` 形态问题。
- `LEAN_PATH` 末项盘符是小写 `c:`，Windows 路径大小写不敏感 ⇒ **无影响**。
- 对照实验（无 `LEAN_PATH` / 原样 / 盘符归一 / 去掉工具链项）编译平凡文件**全部成功** ⇒ **不是** `LEAN_PATH` 内容问题。
- 工具链 `lib\lean` 下确有 2518 个 `*.olean.private` ⇒ **不是**文件缺失。
- 对照实验 ④：把工具链项换成相对式路径，编译**仍成功**。
- 并发 4 路 `lean` 冷启（模拟工作池竞争）⇒ 全部成功、无 olean.private 错误。
- 工具链 `Extract.olean.private` 的 mtime = 2026/9/24；Mathlib 的 olean 最后构建于 2026/10/5–10/6 ⇒ **round-01..03 期间没有任何重建** ⇒ 排除「并发重建覆盖 olean」假设。
- ⇒ 结论：round-03 的 `olean.private` 读失败**不是稳定缺陷**，最可能是「旧轮次清理 + 12 GB 拷贝并发」引发的偶发 I/O 争用。已记为**待观察项**（round-04 复跑若不复现则降级为「历史偶发」）。

### 阶段 ③：已落地的代码修复（主 agent）

| 缺陷 | 修复 | 验证 |
|---|---|---|
| `QA-04-api-001` 并发写 ⇒ rename EPERM ⇒ **500** | `store.js`：唯一临时名 + `renameWithRetry`（EPERM/EBUSY/EACCES/ENOTEMPTY 退避重试，约 1.2 s 窗口）+ 失败时清理自己的临时文件 | 专项脚本 12 断言全绿（12 路并发写+并发读 ⇒ 全部成功、落盘完整、无 `.tmp` 残留） |
| `QA-04-api-002` 读损坏分桶 ⇒ 静默当空 ⇒ 下次写**永久覆盖** | `store.js`：`ENOENT` 单独识别；其它读失败/JSON 损坏 ⇒ `preserveCorrupt()` 改名保留为 `<file>.corrupt-<ts>`（沿用 `identity.js` 既有约定） | 专项脚本断言：损坏件被保留、原位清空、后续写不影响保留件、讨论区同理 |
| `QA-04-harness-001/002/003/005/006/007/008/009` | 见缺陷总池 | 逐条实跑验证 |

### 阶段 ④：本轮泳道结果

| 泳道 | 脚本 | 失败 | 断言通过 | 断言失败 | 报告 |
|---|---|---|---|---|---|
| api | 36 | 10 | 569 | 30 | 25.2 KB ✅ |
| content | 29 | 15 | 169 | 38 | 36.0 KB ✅ |
| e2e | 21 | 9 | 602 | 38 | 33.6 KB ✅ |
| formal | 9 | 3 | 598 | 5 | 34.0 KB ✅ |
| frontend | 26 | 17 | 179 | 33 | 43.2 KB ✅ |
| release | 24 | 9 | 468 | 15 | ⏳ 收尾中 |
| **合计** | **145** | **63** | **2 585** | **159** | 6 份泳道报告 |
| （设计） | — | — | — | — | ✅ `new-test-ideas.md` 33 KB：覆盖地图 + 8 大盲区 + 7 个新测试脚本设计 |

> 注：api / formal 的脚本数含多轮重跑（agent 复跑确认稳定性），故大于单轮基数。
> formal 只跑到 9 个脚本是因 `verify-quiz-full`（500+ 真实编译）与 `verify-compile-parity`（CLI 路径 30 s/例）极重。

**content 泳道结论**：14 个红灯脚本中，
- **真缺陷·代码侧 3 条**（已入缺陷总池）：`QA-04-content-002/003/004`
- **真缺陷·内容层**：`QA-04-content-005`（188 处术语违规）、`-007`（坏候选 `ch03-ml-est-01` 的 `simp`）
- **口径未定**：`QA-04-content-006`（「等效写法皆可」vs 字面判定）、覆盖率登记表口径（3 个脚本同根）

**formal 泳道结论**（22 脚本 / 4 失败 / 18 通过；断言 598 通过 / 5 失败）：
- ✅ **`olean.private` 根因已定位并关闭（两因叠加，比初判更完整）**：
  - **主因**：`lake env` 的**依赖刷新失败**被伪装成 olean 读失败 ——
    `info: Cli: URL has changed; you might need to delete '<lane>\.lake/packages\Cli' manually`
    + `error: external command 'git' exited with code 1`
    ⇒ 机制：`lake-manifest.json` 里 `Cli` 记的是 `inputRev: v4.34.0`、`inherited: true`（来自**工具链自带** lakefile），
    而本机工具链是 **v4.34.1** ⇒ 每次 `lake env` 都判定「URL has changed」⇒ **尝试联网 git 操作** ⇒ 资源高压下失败
    ⇒ 依赖树停在半更新态 ⇒ 编译读 mathlib 的 `.olean.private` 失败
  - **叠加因**：整机 **commit charge 98%**（88 GB / 88.93 GB）⇒ Windows `ReadFile` 以 `ERROR_COMMITMENT_LIMIT` 失败
  - ⇒ **结论**：表面症状（olean 读失败）与真实原因（依赖刷新失败）完全不对应 ⇒ 误导排障
  - ⇒ 已立 `QA-04-formal-006`（工程侧可修：降级路径应复用已解析的 `LEAN_PATH`，或前置 lake 的依赖错误）
- ✅ **已证伪的假设**（避免下轮重复劳动）：`LEAN_PATH` 形态/内容、文件缺失、并发重建覆盖、并发冷启竞争、
  「相对 LEAN_PATH」（实测工具链项恒为绝对路径且与 CWD 无关）
- ⚠ **新暴露并已修复**：`QA-04-formal-004`（`/api/health` 谎报池状态）—— **专项脚本 6 断言全绿**
- ⚠ **新暴露并已修复**：`QA-04-formal-007`（降级路径「ok=false 但零诊断」+ output 谎称「编译通过」）
  —— **专项脚本 8 断言全绿**；`set_option` 用例现在输出
  `judge-….lean:8:0: error: set_option value type mismatch: The value "abc" has type String but the option…`
  ⇒ 修复前是 `(无输出，编译通过)` + 空 diagnostics
- ⚠ `QA-04-formal-002`（worker 突发峰值 15–18 GB）—— **已修正主 agent 的「单调泄漏」误判**：
  串行 80 次判卷内存平稳 3.3–4.8 GB，尖峰由**并发突发 + 超时后 worker 重启**驱动
- ⚠ `QA-04-formal-005`（degrade-chain 态(b) fixture 口径冲突 ⇒ 断言恒红）—— **已修**（去掉 `C5_LEAN_WORKERS: '0'`）
- ⚠ 环境问题 ×3：`verify-compile-parity`（exit=-1，用例 12→4）、`qa-formal-concurrency-timeout`（降级实例被杀）、
  `qa-formal-latency-matrix`（服务被杀 ⇒ 8 条连带）—— **均非产品缺陷**

**api 泳道结论**：
- ✅ **独立复现并定位了 `store.js` 的 EPERM 500**（notes / bookmarks 两条路由），
  并证明**丢失更新**（少 1 条笔记）⇒ 与主 agent 的修复方向一致
- ✅ 证明 round-03 的 `answerability-level` PASS 是**假绿**（`truthCompiled:104` / `truthCompileFailEnv:47`，
  脚本自己写着「判卷成功样本 0/151（为 0 时本断言无判别力）」）⇒ `QA-04-api-004`
- ✅ 绝对路径泄露 / 路由完备性 / 静态资源 / 章节数硬编码 **四类高发区全部通过**

**e2e 泳道结论**：
- ❌ **兜底脱敏**在 UNC / 含空格无扩展名 / 短根盘符三类形态上泄露（**连真实用户名都漏出去**）⇒ `QA-04-api-005`
- ❌ **同源守卫**发现 `proof-ir/Ch05.yaml:218`/`:394` 的 L3 硬编码了兄弟步骤 `-01` 的答案
  ⇒ 学习者照抄必判 mismatch ⇒ `QA-04-content-008`
- ⚠ 3 个脚本（journey / judge-redaction / samesource-guard）在真实判卷阶段**进程崩溃**（`UND_ERR_HEADERS_TIMEOUT`）
  ⇒ 并行回归下的资源争用；事后单测判卷 24 s 正常 ⇒ 非产品缺陷
- ✅ 深链载体**本轮转绿**（round-03 为红）

**frontend 泳道结论**（26 脚本 / 17 失败）：
- **测试脚本缺陷 1 条（已修）**：`qa-frontend-touch-input-a11y.mjs:75` 硬编码死端口 **6002**
  ⇒ 浏览器打开的是 Edge 错误页 ⇒ **同时产生假红（24 条不存在的触控违规）与假绿（「视图覆盖完备」空洞通过）**
  ⇒ **round-01 登记的「24 处 <44px」从未被真实测过**（那是静态审计的数字）
- **真缺陷 4 条（已入缺陷总池）**：
  - `entryGates`（四关卡）是**死代码** ⇒ 被 tree-shake ⇒ bundle 里根本没有「形式化关卡/理解检查/要点小结」
    （⇒ **dist 并不陈旧，是规格与接线脱节**；不能靠删死代码让门禁转绿）
  - `/api/view/*` 四个域字段名未投影（`unitId`/`chapterKey`/`supportLayers`/`distractors`）
  - `TaskCard.jsx:269` 的 `SCRATCH_TEMPLATE` 把 `by norm_num` 打进 bundle ⇒ **泄露 4 道可判卷空格的答案**
  - `purify.js:67` `ALLOW.segment` 有**悬空白名单项** `note`（服务端从不产出该字段）
- **口径未定**：深链定位机制在源码里**根本不存在**（只有 `location.reload()`）；
  `entry.goal` 与 `exit_check` 谁是权威判据

**release 泳道结论**（26 脚本 / **10 失败** / 16 通过；断言 509 通过 / 20 失败）：
- ✅ **关键路径全绿**：阶段机、**更新/回退链路**（`r02-update-chain` 31/0 —— 回退成功、版本不推进、
  学习记录字节一致、中断重入可完成）、**故障矩阵**（`r09-fault-matrix` 44/0）、可复现性、版本单一事实源、幂等
- ❌ `qa-release-update-selfcheck-ok`（5 失败）—— **单一根因是自检的 `purity` 步失败**
  ⇒ 触发自动回退 ⇒ 后面 4 条是**回退的必然后果**（`result=rolled-back` / `phase=rolled-back` / `VERSION=1.6.0`）
  ⇒ 与 `QA-04-content-005`（内容层 188 处违规）**同一根因** ——
  **业务影响 = 「装不上 / 装完被回退」** ⇒ 见 `QA-04-release-006` + unresolved U-012
- ❌ `qa-release-r05-publish-defects`（4 失败）—— 两条独立缺陷：
  ① `publish.ps1` 把 **5175 单端口**写死为占用判据（无 5175..5194 范围探测、无占用者归属判定）⇒ `QA-04-release-004`
  ② 端到端回归在**打包源目录**留下 `server/data`（5 项）与改写 `out.log`/`err.log`
  ⇒ 后续打包会报 `E_SOURCE_DATA_DIRTY` ⇒ `QA-04-release-005`
- ❌ `qa-release-installer-data`（2）+ `r06-r07-r10-boundary`（2）—— **同根**（共 4 条）：
  安装器**无数据目录豁免**，用「同长度即跳过」当判据（`CourseAppInstaller.cs:363`）⇒ `QA-04-release-008`
  + 卸载无条件删整个安装目录（含 `payload/user-data`）⇒ `QA-04-release-009`（口径未定）
- ❌ `qa-release-port-matrix`（1）、`qa-release-publish-gate`（1）、`selfcheck-diagnosis`（2）、
  `data-preservation`（1）、`test-env`（1）、`encoding-redline`（1）
- ⚠ **P0 级新发现**：自检会**联网克隆 Mathlib**（观测到 `git clone …mathlib4`），
  违背更新链路的离线意图（`selfcheck.ps1:298` 早已写明这个风险但未设防），
  单脚本多耗 20+ 分钟 ⇒ `QA-04-release-003`
- ⚠ `publish.ps1` 跑完**遗留一个常驻 server**（持有 stdout 句柄 ⇒ 回归入口打印完汇总后不退出）⇒ `QA-04-release-010`
- ⚠ `encoding-redline` 的「文件不可读」是**`web/dist` 未入库**（前端重建后旧资产已从工作区消失但仍在 git 索引）
  ⇒ 属仓库卫生问题，不是编码红线本身的问题（61 个 .ps1 的 BOM 检查**全绿**）⇒ `QA-04-release-007`
- ✅ **载荷裁剪可行性已被沙箱实证**（5 变体对照，详见 defects.md `QA-04-release-001`）：
  离线判卷**可以完整保留** —— 只留 `.git` 的**元数据**（< 0.6 MB）时 `lake env lean` 退出 0、37.6 s 编译通过；
  但**无 `.git` 时判卷彻底不可用**（`lake env` 要跑 `git remote get-url origin`）
  ⇒ 「裁 .git」是错的口径，正确是「**裁 .git 的历史，保留 .git 的元数据**」
  ⇒ 可裁 **2 233 MB**（12 031 → 9 798 MB，-18.6%）：git 历史 556.6 + `build\bin` 254.9 + `build\ir` 1 422.1
  ⇒ ⚠ **必须同时保留 `.git\refs\` 等空目录**（安装器 `CourseAppInstaller.cs:317` 的注释已证明）

**新测试盲区 top 8**（`new-test-ideas.md`，含实证）：
1. `parseCookies` 遇畸形百分号编码抛异常 ⇒ 整个 API 500（探针实证）
2. `redactPaths` **误伤相对路径**：`a/b/c.lean` → `ac.lean`（探针实证，脱敏的「负向面」零覆盖）
3. `store.js` 读异常静默清空（**本轮已修** ⇒ `QA-04-api-002`）
4. 请求**信封**维度零覆盖（畸形 Cookie / 畸形 JSON / 缺 Content-Type / 方法错配 / 查询参数 / 路径穿越）
5. `logic-engine.js` 归一化边界（全角逗号不在切分集内 ⇒ 「A，B」被判错）
6. `desktop-update.ps1` 的**第二套阶段机**（12 阶段，独立 `Set-Phase`）从未白盒测试；降级 `-Force`/`E_VERSION_CONFLICT` 无断言
7. `useLiveReview.js` 零覆盖（去抖/在途去重/stale/429 静默）
8. Electron 主进程 8 个文件零覆盖

### 阶段 ⑤：下一轮（round-05）的起点

**本轮已落地的修复（round-05 需复验）**：

| 缺陷 | 修复位置 | 复验方式 |
|---|---|---|
| `QA-04-api-001` 并发写 EPERM 500 | `server/store.js`（唯一临时名 + `renameWithRetry`） | 新建工位后跑 `qa-api-concurrent-writes`（已单独复验 9/9 + EPERM 归零） |
| `QA-04-api-002` 损坏数据静默覆盖 | `server/store.js`（`preserveCorrupt` → `*.corrupt-<ts>`） | 专项脚本 12 断言（已绿） |
| `QA-04-formal-004` `/api/health` 谎报池状态 | `server/compile.js`（`compilerStats` 按 worker 实时存活算 mode/reason） | 专项脚本 6 断言（已绿）；`qa-formal-degrade-chain` 态(c) |
| `QA-04-formal-007` 失败零输出却谎称「编译通过」 | `server/compile.js`（新增 `formatOutputByOk`，两条路径同口径） | 专项脚本 8 断言（已绿）；`qa-formal-diag-subtypes` |
| `QA-04-formal-005` degrade-chain fixture 口径冲突 | `tools/qa/lanes/formal/qa-formal-degrade-chain.mjs` | 同上脚本态(b) |
| `QA-04-frontend-001` 硬编码死端口 6002 | `tools/qa/lanes/frontend/qa-frontend-touch-input-a11y.mjs` | 该脚本（round-05 应产出**真实**触控清单） |
| `QA-04-harness-010` e2e 基线脚本缺失 | `tools/qa/New-QaLanes.ps1`（复制 `verify-v15/v16.mjs`） | e2e 汇总里**不应再出现 MISSING** |
| `QA-04-harness-001/002/003/005/006/007/008/009` | `tools/qa/*`（9 项 harness 修复） | 各条目自带的实跑验证 |

**round-05 要落地的 7 个新断言脚本**（来自 `new-test-ideas.md`，已含断言清单与优先级）：

| # | 脚本 | 泳道 | 优先级 | needServer | 针对 |
|---|---|---|---|---|---|
| 1 | `qa-api-error-envelope.mjs` | api | P0 | 是 | 请求**信封**维度（畸形 Cookie / 畸形 JSON / 缺 Content-Type / 方法错配 / 查询参数 / 路径穿越） |
| 2 | `qa-api-store-data-loss.mjs` | api | P0 | 是 | 损坏分桶**不得**被静默清空（`QA-04-api-002` 的常驻哨兵） |
| 3 | `qa-e2e-redaction-negative.mjs` | e2e | P0 | 否 | 脱敏**负向面**（`redactPaths` 不得误伤正常相对路径 —— 探针已实证它会） |
| 4 | `qa-content-logic-engine-boundary.mjs` | content | P1 | 否 | `logic-engine.js` 归一化边界（全角逗号不在切分集内） |
| 5 | `qa-release-desktop-phase-machine.mjs` | release | P1 | 否 | `desktop-update.ps1` 的**第二套阶段机**（12 阶段）+ 降级 `-Force` |
| 6 | `qa-frontend-livereview-stale.mjs` | frontend | P1 | 是 | `useLiveReview.js` 状态机（去抖 / 在途去重 / stale / 429 静默） |
| 7 | `qa-content-l2-criteria-boundary.mjs` | content | P2 | 否 | `verify-engine.js` 的 `checkL2` / `checkFills` 纯函数分支 |

**round-05 的执行纪律（本轮教训）**：
1. **同时开 Lean 工作池的泳道 ≤ 3 条**（每 worker 约 3 GB，突发峰值可达 15 GB）
2. **盯 commit charge**（本机 limit 88.93 GB，比可用内存更早报警）
3. **judging 密集的泳道给 1 个 worker**（串行路径 26 s/次 vs 工作池 0.27 s/次，差 ~100 倍）
4. **不要在 `C5_LEAN_WORKERS=0` 的泳道上跑需要真实判卷的用例**（本轮 3 个脚本因此崩溃）
5. **复验前重建泳道**（避免陈旧副本，`QA-04-release-007`）
6. 回归结束后清理工位 `work/`、`build/`，确认无孤儿 lean 进程

### 磁盘/内存纪律（本轮执行）
- 每轮回归后立即回收工位内 `work\` / `build\` 产物
- Lean worker：判卷密集泳道 1 个（formal/api/e2e），其余 0 —— **同时开工作池的泳道不超过 3 条**
- **commit charge 水位必须盯**（本机 limit 仅 88.93 GB；可用内存 4 GB 时 commit 已 98%）
- 结束后确认无遗留 node/lean 进程、无端口占用（**含孤儿 lean**：本轮清理 1 个 4.5 GB 的 formal 孤儿）
- 监控水位：tmp ≤ 2 GB（峰值 2.3 GB，因 release 泳道的联网克隆）；空闲内存 ≥ 3 GB（本轮最低 **0.6 GB**，已干预恢复到 15–19 GB）
- 磁盘：62 310 MB → **2 258 MB**（-96.4%），C 盘剩余 221 GB

---

## round-09（2026-11-28，开源收口轮）

> 本轮不是"再跑一遍回归"，而是**把仓库收口到可以公开 release 的状态**：许可证、去本机路径、发布门禁缺陷、台账裁定、以及"负载降下来"。

### 范围与顺序

1. **core4（api / frontend / content / e2e，105 个脚本）** —— 全量跑完。
2. **formal（24 个脚本）** —— 分两批，被内存事件打断两次。
3. **release（23 个脚本）** —— 未跑；改为**在 release 工位直接跑真实发布链**（打包 + `publish.ps1` 十项），这比脚本自测更接近发布事实。

### 结果

| 组 | 结果 | 结论 |
|---|---|---|
| core4 | **19 红 / 105** | 与 round-08 的 19 红**逐脚本完全同集**（无新增、无消失）⇒ 本轮仓库改动零回归 |
| formal | 14 项绿（exit 0）/ level-fills **43 断言 0 失败** / path-redaction 卡死 / 其余 6 项未跑 | 核心判卷语义（incomplete-escape 29/0、judge-semantics 41/0、diag-subtypes 87/0、cache-parity 26/0、concurrency-timeout 21/0、degrade-chain 18/0）全部保持绿 |
| 发布链 | **打包 1.6.1 成功**（首轮 1077 文件 / 3.61 MB；随行轮后 1081 文件 / 38.05 MB，二次复核通过）→ **`publish.ps1` 十一项全过** | 十一项 = 版本递增、更新说明、净化门禁、内容核验、能力断言（接口 17/0、cookie、发行版 2/0、全集 v35/0、本地版 13/0）、端到端回归（硬指标失败 0）、包边界、清单复核、四项附件、许可证、**随行可用**（自带运行时 + 启动脚本） |

### 本轮修的（4 条发布链缺陷 + 5 项裁定）

- `publish.ps1`：端口回退没传给子进程、`2>&1` 在 `EAP=Stop` 下被 stderr 中断、就绪窗口 40 s 不够（实测高负载冷启 37 s）
- `verify-e2e.ps1`：固定 `sleep 3` + 失败仍 `exit 0` ⇒ 永久假绿（改 60 s 轮询 + `catch → exit 1`）
- FE-7 环境指引条 `docs/环境配置.md` 恒 404（Express 4 字符串字面量路由不匹配百分号编码 ⇒ 必须用参数路由）
- 台账：新增 `QA-09-*` 6 条；15 条 U 项出裁定（6 RESOLVED / 9 维持 PENDING 并写进 `docs/已知限制.md`）

### 负载事件（本轮最贵的一课）

- **Lean worker 会「假活」**：`/api/health` 返回 `ready:false / busy:false / dead:false`，`lean` 进程 RSS 已 3.2 GB 但 CPU **5 秒零增长** —— 这是内存不足时的初始化停滞，不是逻辑 bug。表现为：脚本拿到端点行后**无限等待首个判卷请求**（`level-fills` 那次耗掉 306 s、0 断言）。
- 处置：杀本批 runner + lane server + lean → 确认 5175–5214 无监听、无 `qa-harness` 的 node → 内存回到 4.9–5.4 GB 后重启；**重启后 52 s 就 ready**（同一条命令、同一台机器）。
- 孤儿 lean 会留在盘上吃内存（本轮清掉 1 个 **3.32 GB**）；每批结束后必须显式确认无 `lean` 残留。
- 空闲内存最低 **1.29 GB**（publish 起本地版服务时）；低于 2 GB 时不要起新批次。

### 追加：随行可用（同日第二轮）

> 目标从「可以 release」升级为「release 出来的东西拷到哪都能用」。包里此前只有 `runtime\放置说明.txt` 占位，`start.ps1` 找不到包内 node.exe 就回退系统 PATH —— 拷到没装 Node 的机器直接起不来。

**改了什么**

1. `pack-release.ps1`：新增 ⑤b 随行运行时段（`-RuntimeNodePath` 指定 / `-WithoutRuntime` 小包出口；缺失与 <18 分别 `E_RUNTIME_MISSING` / `E_RUNTIME_VERSION`），复制到 `stage\runtime\node.exe` 并写 `README-runtime.txt`；落 `build\reports\pack-<版本>.json`（`runtime` + `timestampNormalized`）。
2. `start.ps1`：优先包内运行时；就绪窗口 25×400ms（10 s）→ 90×500ms（45 s）。
3. `publish.ps1`：新增第 ⑪ 项「随行可用」（读 pack 报告 + 开 zip 断言条目）。
4. `compile.js`：无 `.lake/build` 时直接判「判卷环境未配置」，不再让 `spawnSync('lake env printenv LEAN_PATH')` 以 60 s 超时拖住启动。
5. `packaging\README.md`：前置要求改「无需安装运行环境」，新增「随行使用」节。
6. 新增 `tools/qa/lanes/e2e/qa-e2e-portable.mjs`（27 断言 / 0 失败）。
7. 包内另附 `runtime\LICENSE-node.txt`（Node.js v24.21.0 官方 LICENSE 全文 157609 B）；`README-runtime.txt` 不再写本机路径（原为 `C:\Program Files\nodejs\node.exe`），门禁 ⑪ 一并断言该许可条目（缺失即 `E_RUNTIME_LICENSE` 拒绝打包）。

**实测证据**

| 检查 | 结果 |
|---|---|
| 打包（主仓） | 1081 文件 / **38.05 MB** / node v24.21.0（89.2 MB）/ 清单 1081 条 / `timestampNormalized=true` |
| 解压 | **1.1 s** / 1081 文件 |
| 零环境启动（PATH 只有 System32+Windows，无 node/lake/elan） | **0.6–2.5 s 监听**（热/冷缓存）、`/api/health` `ok=true`、`mode=legacy`、首页 200 —— 修复前同一条件 **~30 s** |
| 发布门禁（工位真跑 11 项） | **全部检查通过**；第 ⑪ 项 `node v24.21.0`；端到端 `硬指标失败项 0`；全程 120 s |
| `qa-e2e-portable.mjs` | **27 passed / 0 failed** |

**这一轮又修了 2 条门禁缺陷**（`QA-09-release-005/006`）：⑪ 项拿反斜杠 zip 条目名比对正斜杠常量；端到端前不等端口释放（抢不到 5175 时 `verify-e2e` 抛 `Cannot index into a null array`，实测误红还耗 8 分钟）。

**代价**：包从 3.61 MB 涨到 38.05 MB（+89.2 MB 未压缩运行时）；`-WithoutRuntime` 留了小包出口，但那种包不会通过 ⑪ 项 —— 有意为之，已写进 `docs/已知限制.md` 第 10 条。
