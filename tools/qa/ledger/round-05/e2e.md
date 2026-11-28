# Round-05 · e2e 泳道报告

> 执行人：e2e 泳道 agent（只测不改产品）｜日期：2026-10-26｜端口 6224｜工位 `tmp/qa-harness/05/e2e/`
> 回归入口：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 05 -Lanes e2e -TimeoutSeconds 1800`（Lean worker=1）
> 首轮汇总：**失败项 10 / 24**（含 v15/v16 因基址缺陷崩溃 + 2 个测试脚本自身口径问题）
> 终态（口径修正复跑 + 基线带基址复跑后）：**16 PASS / 8 FAIL**，8 个 FAIL 全部映射到已知缺陷或本轮新登记缺陷，**零未归因红灯**

---

## ① 覆盖范围与测试点

本轮 e2e 泳道共执行 **24 个脚本**（2 条必跑基线 + 22 个泳道脚本，其中 **1 个本轮新增**），断言总计 **978 条（929 通过 / 49 失败）**：

| 测试点域 | 脚本 |
|---|---|
| 必跑基线 | verify-v15（v1.5 验收面）、verify-v16（v1.6 章节任务清单/视图分离/双向锚点） |
| **新增：判卷脱敏负向面** | **qa-e2e-redaction-negative**（相对路径不被误伤 / 散文斜杠 / 阴性对照 / 变异自证 / 命名空间） |
| 判卷脱敏 | qa-e2e-judge-redaction、qa-e2e-abs-path-guard |
| 同源守卫 | qa-e2e-samesource-guard、qa-e2e-answerability |
| 学习旅程/视图 | qa-e2e-journey、qa-e2e-view-consistency、qa-e2e-view-forbidden(-sensitivity)、qa-e2e-static-spa、qa-e2e-deeplink(-carrier) |
| 持久化/身份 | qa-e2e-persistence(-recovery)、qa-e2e-identity-isolation、qa-e2e-multi-identity、qa-e2e-multitab |
| 并发/压力/降级 | qa-e2e-concurrency(-integrity)、qa-e2e-bulkdata、qa-e2e-degraded |
| 讨论区 | qa-e2e-discussions |

**新脚本设计依据**：`tmp/qa-harness/04/new-test-ideas.md` §3(3)。落地为 `tools/qa/lanes/e2e/qa-e2e-redaction-negative.mjs`（needServer=false，29 条断言，纯函数：源码抽取 + `data:text/javascript` 求值，沿用 `qa-e2e-judge-redaction.mjs:180-185` 手法）。

## ② 执行明细表

> 「终态」= 首轮回归 + 类别 C 口径修正复跑 + 基线带基址复跑后的最终记录（`evidence/results.jsonl` 已按「每脚本只留最终轮」去重，24 条）。

| # | 脚本 | 首轮 | 终态 | 耗时(终) | 归档 |
|---|---|---|---|---|---|
| 1 | verify-v15 | 0/0 崩(5175) | **34/1 FAIL** | 210ms | A→QA-05-e2e-004（红项）+ QA-05-e2e-002（崩溃面） |
| 2 | verify-v16 | 0/0 崩(5175) | **158/0 PASS** | 238ms | 复现 round-04 基线；另 QA-05-e2e-002/003 |
| 3 | qa-e2e-abs-path-guard | 36/6 FAIL | **36/6 FAIL** | 125ms | B→QA-04-api-005（6 形态逐一一致） |
| 4 | qa-e2e-answerability | 15/1 FAIL | **15/1 FAIL** | 493ms | B→U-008（E-03 段 0 样本） |
| 5 | qa-e2e-bulkdata | 14/1 FAIL | **15/0 PASS** | 68s | round-04 红 → 本轮绿 |
| 6 | qa-e2e-concurrency | 31/0 PASS | **31/0 PASS** | 357ms | — |
| 7 | qa-e2e-concurrency-integrity | 29/4 FAIL | **33/0 PASS** | 5.4s | round-04 红（EPERM 族）→ 本轮绿，QA-04-api-001 修复在 e2e 面复验通过 |
| 8 | qa-e2e-deeplink | 13/0 PASS | **13/0 PASS** | 202ms | — |
| 9 | qa-e2e-deeplink-carrier | 34/0 PASS | **34/0 PASS** | 226ms | — |
| 10 | qa-e2e-degraded | 20/2 FAIL | **21/0 PASS** | 14.0s | C→断言口径修正（泳道默认 lsp 后模式前置断言条件化），复跑绿 |
| 11 | qa-e2e-discussions | 16/1 FAIL | **16/1 FAIL** | 460ms | B→U-009（分页契约，1 红与 round-04 逐字一致） |
| 12 | qa-e2e-identity-isolation | 42/0 PASS | **42/0 PASS** | 339ms | — |
| 13 | qa-e2e-journey | 127/1 FAIL | **127/1 FAIL** | 844ms | **round-04 崩溃脚本完整复验**；1 红=B→QA-04-content-002 族 |
| 14 | qa-e2e-judge-redaction | 1/0 崩 | **55/0 PASS** | 1.1s | **round-04 崩溃脚本完整复验，全绿** |
| 15 | qa-e2e-multi-identity | 35/0 PASS | **35/0 PASS** | 297ms | — |
| 16 | qa-e2e-multitab | 23/0 PASS | **23/0 PASS** | 283ms | — |
| 17 | qa-e2e-persistence | 51/0 PASS | **51/0 PASS** | 290ms | — |
| 18 | qa-e2e-persistence-recovery | 49/0 PASS | **49/0 PASS** | 6.3s | — |
| 19 | qa-e2e-redaction-negative（新增） | 23/6 FAIL | **23/6 FAIL** | 129ms | A→QA-05-e2e-001（预期红，6 条全部命中） |
| 20 | qa-e2e-samesource-guard | 5/13 FAIL | **10/8 FAIL** | 3.6s | **round-04 崩溃脚本完整复验**；C 修正后 8 红=B→QA-04-content-008（归因升级为 DEFECT） |
| 21 | qa-e2e-static-spa | 47/0 PASS | **47/0 PASS** | 306ms | — |
| 22 | qa-e2e-view-consistency | 40/0 PASS | **40/0 PASS** | 247ms | — |
| 23 | qa-e2e-view-forbidden | 8/25 FAIL | **8/25 FAIL** | 606ms | B→QA-04-content-002 + U-006（**25 红与 round-04 集合完全一致**） |
| 24 | qa-e2e-view-forbidden-sensitivity | 13/0 PASS | **13/0 PASS** | 2.5s | — |

首轮 3 个曾崩溃脚本（journey / judge-redaction / samesource-guard）本轮**全部完整执行**（最长 3.7 s，无 UND_ERR_HEADERS_TIMEOUT）。

## ③ 缺陷清单

### 新缺陷（A 档，全格式）

#### QA-05-e2e-001 [P0] 判卷脱敏兜底正则**误伤相对路径**——合法定位信息被撕碎（与 QA-04-api-005 同族但独立面：**漏脱** vs **误伤**）

- **状态**：OPEN（新登记）
- **泳道**：e2e
- **复现步骤**：跑 `tools/qa/lanes/e2e/qa-e2e-redaction-negative.mjs`（needServer=false）⇒ ① 组 6 条断言失败
- **期望**：不含盘符/根锚的**相对路径**原样保留：
  - `a/b/c.lean:3:1: error: boom` 不变（保留 `文件:行:列` 定位）
  - `Chapters/03_步骤元数据/proof-ir/Ch01.yaml` 不变
  - `  |  def f := readFile (data/raw/2024/report.csv)` 不变
  - `readFile (Chapters/Ch01/intro.md)`、`proofs/step2/main.lean:4:2: error: …`、`data/lean/cache hit` 同理
- **实际**（探针 + 回归双实证）：
  | 输入 | 输出 | 丢失 |
  |---|---|---|
  | `a/b/c.lean:3:1: error: boom` | `ac.lean:3:1: error: boom` | 中间段 `b/` |
  | `Chapters/03_步骤元数据/proof-ir/Ch01.yaml` | `ChaptersCh01.yaml` | 全部目录段 |
  | `readFile (data/raw/2024/report.csv)` | `readFile (datareport.csv)` | `raw/2024/` |
  | `data/lean/cache hit` | `datacache hit` | `lean/` |
- **根因**：`Channal_5_Windows/server/compile.js:92-96`——兜底规则 ③/④ 的 POSIX 分支
  `/(\/(?:[^\r\n\/]+\/)+…)/` 与 `/(\/(?:[^\s"':/]+\/)+)([^\s"':]+)/` 只要求「以前导 `/` 开始」，
  **不要求该 `/` 处于 token 起点**⇒ `a/b/c.lean` 中 `/b/c.lean` 从**词中**的 `/` 起匹配，被整体折叠为最后一段。
  不对称性：Windows 反斜杠相对路径（无盘符）不受影响（规则全部锚定盘符），仅正斜杠相对路径被误伤。
- **影响**：判卷/错误输出中合法的相对定位（学习者代码里的相对路径、示例、YAML 内容面）被篡改，
  输出不可回溯；与 QA-04-api-005（UNC/无扩展名/短根**漏脱**）构成同族两个独立面——修一个不得回归另一个。
- **修复建议**：给 ③/④ 的 POSIX 分支加**词边界锚**——前导 `/` 之前必须是行首/空白/引号/括号/`=`（如
  `(?:^|(?<=[\s"'(=]))\/(?:…)+`），使 `a/b`、`and/or`、散文斜杠一律不匹配；绝对路径（` /usr/lib/x.lean` 前有空白）仍折叠。
  修后必须同时过本脚本全部 29 条断言（①相对路径 + ②散文 + ③阴性对照 + ⑤命名空间）。
- **证据**：`tmp/qa-harness/05/e2e/evidence/qa-e2e-redaction-negative.{out,err}.log` + `qa-e2e-redaction-negative.json`（29 断言逐条 in/out）

#### QA-05-e2e-002 [P1] 必跑基线 verify-v15/v16 不认泳道基址（argv-only + 默认 5175）⇒ 回归入口下两条基线**必然崩溃**

- **状态**：OPEN（harness 集成面，建议主 agent 并入 harness 条目改编号）
- **泳道**：e2e / harness
- **复现步骤**：`run-regression.ps1 -Round 05 -Lanes e2e`（首轮即复现）⇒ verify-v15/verify-v16 以 `exit=1, pass=0, fail=0, 152/147ms` 记账
- **期望**：基线在回归入口下连接**泳道端口 6224** 正常执行
- **实际**：两个脚本 `BASE = process.argv[2] || 'http://localhost:5175'`（`Channal_5_Windows/verify-v15.mjs:17` / `verify-v16.mjs:21`）——
  只读 argv，**不读 `C5_BASE_URL`/`BASE` 环境变量**；`Invoke-LaneScript.ps1` 起脚本不传 ExtraArgs ⇒ 连接 5175 ⇒
  `Error: connect ECONNREFUSED 127.0.0.1:5175` 未捕获崩溃
- **根因**：round-01 曾把 verify-cookie/verify-edition/verify-quiz-full 改为 `C5_BASE_URL` 覆盖（QA-01-release-001 修复项），**漏了 v15/v16 两条**；
  QA-04-harness-010 只修了「脚本不在工位」（复制到工位根），没修「连不上泳道服务」
- **影响**：两条必跑基线在自动回归里恒崩（exit=1、断言计数 0/0）——比 MISSING 更隐蔽的「跑了但没测」
- **修复建议**：与 verify-cookie 同法：`const BASE = process.argv[2] || process.env.C5_BASE_URL || 'http://localhost:5175'`（产品仓两行改动）
- **本轮绕行取证**：`Invoke-LaneScript.ps1 -ExtraArgs http://localhost:6224`（不改脚本，v15=34/1、v16=158/0）
- **证据**：`tmp/qa-harness/05/e2e/evidence/verify-v15.err.log`（崩溃轮，含 ECONNREFUSED 5175 栈；复跑已覆盖该文件，崩溃证据见 `logs/regression-run.log` 首轮汇总 2 条 exit=1）+ `results.jsonl` 去重前的崩溃记录

#### QA-05-e2e-003 [P1] verify-v16 的章节清单目录在工位内解析断裂 ⇒ 基线覆盖**静默缩水** 15 章→7 章（158→86 断言）

- **状态**：OPEN（harness 集成面，建议与 QA-05-e2e-002 一并处置）
- **泳道**：e2e / harness
- **复现步骤**：在工位根运行 v16（回归入口的默认方式）⇒ `[v16] 结果：PASS 86 / FAIL 0`；
  同一脚本从 `Channal_5_Windows/` 运行 ⇒ `PASS 158 / FAIL 0`
- **期望**：基线核验**全部**章节任务清单（ch00–ch13 + appB，15 章）
- **实际**：`verify-v16.mjs:63-66` 以 `__dirname/../Channal_3_Content/03_步骤元数据/chapter-tasks` 为唯一事实源，
  目录不存在时**静默回落** `['ch00'..'ch06']` 7 章硬编码。工位根 `tmp/qa-harness/05/e2e/` 下 `../Channal_3_Content` 不存在
  ⇒ ch07–ch13 + appB 共 8 章 × 9 断言 = **72 条断言静默消失**，且绿灯不变（假绿面）
- **根因**：基线只认相对层级；`New-QaLanes.ps1` 未在轮目录提供 `Channal_3_Content` 解析（泳道 `contentDir` 实际指向仓库内容根）
- **修复建议**（三选一）：① v16 优先读 `process.env.C5_CONTENT_DIR`；② `New-QaLanes.ps1` 在轮目录建 `Channal_3_Content` 联接（零拷贝）；
  ③ v16 回落时**打警告并计一条断言**（目录缺失不得静默）
- **本轮绕行取证**：以**绝对路径**（`Channal_5_Windows/verify-v16.mjs`）+ ExtraArgs 复跑 ⇒ 158/0（先验证过工位 `web/src` 与仓库逐文件哈希一致，30 文件，两种运行位置等价）
- **证据**：`evidence/verify-v16.out.log`（158 断言版）与 `results.jsonl` 去重前 86 断言版记录

#### QA-05-e2e-004 [P1] `/api/view/chapters/:key` 的 `entries[].statement` 下发 `ComplexToolkit`——verify-v15 唯一红项，round-03 起持续存在

- **状态**：OPEN（**与 U-008「答案面豁免口径」联动裁决**，不能单点修）
- **泳道**：e2e（发现）/ content（归属）
- **复现步骤**：`node Channal_5_Windows/verify-v15.mjs http://localhost:6224` ⇒ `[v15] 结果：PASS 34 / FAIL 1`，
  红项 `视图化章节响应 零内部术语 — /ComplexToolkit/→ComplexToolkit`
- **期望**：`/api/view/chapters/ch03` 响应零内部术语（v15 FORBIDDEN 清单含 `/ComplexToolkit/`）
- **实际**：`.entries[2].statement` 下发 `IsOpen Ω → IsPreconnected Ω → ContinuousOn f Ω → (HasPrimitivesOn f Ω ? ComplexToolkit.ClosedIntegra…`（原始形式化陈述）；
  `qa-e2e-view-forbidden` 的 chapters 面C 同点位命中 1 次（其 25 红集合与 round-04 逐条一致，该面已存在至少两轮）
- **根因**：`Channal_5_Windows/server/index.js:726,794`（`/api/view/chapters/:key` → `viewEntry` → `statement: learnerProse(e.statement)`）
  而 `view-projector.js:114-121,122-137` 的 `learnerProse` **刻意不改写库名**（round-02 裁决：改写会破坏判卷/L2 关键词作答，
  QA-02-content-001 / QA-02-e2e-003 教训）⇒ `ComplexToolkit.*` 原样通过。**这是「净化保作答」与「视图零内部术语」两个口径的正面冲突**，
  与 unresolved U-008/U-014（答案面豁免）同根。
- **修复建议**：按**面**拆分口径——chapter view 的 `statement` 属**非作答面**（不进判卷、不进 L2 关键词），
  可安全用 `stripLibNames`（view-projector.js:89 已有能力）折叠为「本课程的证明库」；quiz 的 `taskText`/`holes[].prompt` 属作答面维持现状。
  改动前先加防回归断言：chapter 视图 statement 不得含 `ComplexToolkit|Mathlib`，同时 quiz 作答面保持不变（本脚本 + qa-e2e-answerability 守住）
- **登记说明**：`tools/qa/ledger/defects.md` 现有条目均未覆盖该面——QA-04-content-002 只登记了 quiz `holes[].prompt`/`taskText` 面，
  QA-04-frontend-003 是**字段名**面；旧台账（`.codeartsdoer/specs/continuous_qa/ledger/defects.md`）亦无对应条目，故按新缺陷登记并注明 **round-03 起持续存在**（round-04 手工跑同为 34/1）

### 已知缺陷复现映射（B 档）

| 本轮红灯 | 映射 | 证据要点 |
|---|---|---|
| abs-path-guard 6 红 | **QA-04-api-005** | repo-root 仓库名 / content-root 内容根 / UNC 共享 / UNC 深层 / UNC 无扩展名 / 短根盘符 `<用户名>`——与 round-04 六形态逐一一致，**未修复** |
| view-forbidden 25 红 | **QA-04-content-002**（quiz Mathlib×40+23+17+15+9、reveal Mathlib×2、chapters statement→QA-05-e2e-004）+ **U-006/QA-04-frontend-005**（logic-u01..05 `unitId` ×20）+ 1 条活体样本 taskKey=null（取材问题，round-04 同） | 25 红集合与 round-04 **逐条相同**（脚本断言名比对一致） |
| journey 1 红（泄露关卡数=42，Mathlib） | **QA-04-content-002 族** | 「全部关卡题干零内部术语」断言**首次完整执行**（round-04 该脚本 302 s 崩溃未达此段）；命中面=quiz 下发 taskText/prompt，与 view-forbidden 同根 |
| samesource-guard 8 红 | **QA-04-content-008** | 判定层 5 红（同源不变式 + ch05-power-series-analytic-02/-03 + ch05-isolated-zeros-02 逐字 mismatch + 可抄性 3 缺库名）+ 端到端 3 红；口径修正后归因从 ENV 升级为 **DEFECT(对照写法通过，下发写法不可用)**——B 路真值答案 `passed:true`、A 路下发写法 `Unknown identifier hq/hqR/ch05TeachingIsolatedZeros` 编译失败，**学习者照题面填答必然失败有了编译级证据** |
| answerability 1 红（脱敏占位符样本=0） | **U-008** | 与 round-04 逐字一致（E-03 段 0 样本，等待答案面豁免口径裁决） |
| discussions 1 红（limit/page/offset/cursor/per_page 全被忽略，全量 75） | **U-009** | 与 round-04 逐字一致（分页契约未实现） |
| verify-v15 1 红 | **QA-05-e2e-004**（新登记，见上） | — |

### 类别 C（测试脚本自身缺陷，本轮已修，详见 ⑦）

1. `qa-e2e-degraded.mjs`：模式前置断言在 lsp 泳道假红（20/2 → 21/0）
2. `qa-e2e-samesource-guard.mjs`：缓存破坏串污染 Lean 源码 + 环境探针必然失败（5/13[8 条误归因 ENV] → 10/8[8 条全部正确归因]）

## ④ BLOCKED

无。全轮内存红线未触发（最低空闲 9.1 GB，1 个 Lean worker，无并发判卷冲突）；无 SERVER_LOST / NO_SERVER / MISSING 记录。

## ⑤ 结论

1. **round-04 三个崩溃脚本（UND_ERR_HEADERS_TIMEOUT）全部完整复验通过（不再崩）**：
   - `qa-e2e-journey`：127/1（844 ms）——1 红为已知 QA-04-content-002 族（该断言首次完整执行）；
   - `qa-e2e-judge-redaction`：**55/0 全绿**（1.1 s）——脱敏回归 + 兜底分支审计 + 缓存固化全部通过；
   - `qa-e2e-samesource-guard`：完整执行（3.6 s），8 红全部锁定 QA-04-content-008 且归因为真产品缺陷。
   ⇒ round-04 的崩溃定性为**资源争用**（多泳道并行 + 服务端无响应窗口），非服务端产品缺陷；本轮泳道独跑 + 1 worker 下不复现。
2. **v15/v16 基线（QA-04-harness-010 修复复验）**：
   - 两个脚本在工位根**存在且被入口执行**（无 MISSING）——修复生效；
   - 但暴露两个残留集成缺口（QA-05-e2e-002 基址、QA-05-e2e-003 章节目录），需产品仓两行改动 + harness 侧配合；
   - 带基址复跑终值：**v15 = 34/1**（红项=QA-05-e2e-004）、**v16 = 158/0**——与 round-04 手工基线完全一致。
3. **转绿复验**：bulkdata（14/1→15/0）、concurrency-integrity（29/4→33/0，QA-04-api-001 的 store 修复在 e2e 并发面复验通过）、
   degraded（口径修正后 21/0）。
4. **已知红全景**：QA-04-api-005（6）、QA-04-content-002 族（view-forbidden 25 + journey 1）、QA-04-content-008（8）、
   U-008（1）、U-009（1）、QA-05-e2e-004（1）——全部无变化或证据增强，无已知缺陷恶化。
5. **清理确认**：端口 6224 无监听；无 `qa-harness\05\e2e` 残留 node/lean（Stop-LaneServer 已收 pid+desc）；临时探针（`_probe-redaction.mjs`、
   round-01 目录误写的 1 个证据文件）已删；`results.jsonl` 24 条（每脚本 1 条最终轮）；无 git 操作；产品/内容/台账禁改目录零改动。

## ⑥ 下一轮新思路

1. **QA-05-e2e-001 修复的「双向防回归」**：修复 PR 必须同时跑 `qa-e2e-redaction-negative`（29 断言，负向面）与
   `qa-e2e-abs-path-guard`（漏脱面）——两条守卫互为回归约束，防止修误伤时引入漏脱（或反之）。
2. **基线自救**：产品仓把 v15/v16 的 BASE 改为 `argv[2] || C5_BASE_URL || 5175`（QA-01-release-001 同族修复的收尾）；
   harness 侧 `New-QaLanes.ps1` 在轮目录建 `Channal_3_Content` 联接（顺带让 v16 恢复 15 章全量核验）。两处修完可删本轮的 ExtraArgs/绝对路径绕行。
3. **samesource-guard 扩样**：归因修复后端到端段已可信——建议 `C5_E2E_SAMESOURCE_SAMPLES` 默认从 8 提到 12（覆盖全部「有下发指令」挖空位），
   并对 28 个「无下发指令」位抽样 3–5 个做 reveal 自足性端到端抽查。
4. **QA-05-e2e-004 与 U-008 合并裁决**：下一轮可产出一个「作答面 vs 非作答面」清单脚本（静态扫描 view-projector 投影路径 × 判卷引用面），
   把「哪些面必须保留库名」变成可断言的口径表，一次性解掉 v15 红项 + answerability E-03 + U-008 三处同根张力。
5. **变异自证手法的复用**：redaction-negative 的「源码抽取 + 锚点变异」可移植到 `parseCookies`（畸形百分号 → 500，new-test-ideas §2 首条 P0）
   与 `verify-engine.normalizeL2` 的两套归一一致性断言（§3(7)）。

## ⑦ 断言口径修正（类别 C 处置记录，均已改 `tools/qa/lanes/e2e/` 并同步工位）

1. **`qa-e2e-degraded.mjs`**：① 段两条断言把「泳道处于 legacy 模式」当硬前提；round-05 起 run-regression 按泳道给默认 worker
   （e2e=1，QA-04-harness-009 修复）⇒ 前提恒假 ⇒ 健康泳道上 2 条假红。
   修正：mode=legacy 时照旧硬判；lsp 时改为记录事实（PASS + SKIP 说明），主旨断言（429 背压/不假死/数据完好）与模式无关、未放宽。
   首轮 20/2 → 复跑 **21/0**。
2. **`qa-e2e-samesource-guard.mjs`**：端到端段的缓存破坏串实现为 `‹空格›‹随机字母数字›‹空格›` 拼进填答
   （§7 注释声明的口径是「只加纯空白」）⇒ 组装出的 Lean 源码必然多一个未声明标识符 ⇒
   (a) 8 个端到端样本**必然**编译失败（假红）；(b) 环境探针 `by trivial ‹token›` 同病 ⇒ envProbeOk 恒 false ⇒ 失败全部误归因 `ENV`
   （round-03/04 证据里的「环境探针也失败」即此，**该段结论此前从未可信**）。
   修正：bust 改为纯空白（随机 2–4 空格；`assembleSkeleton` 原样替换 ⇒ 缓存键仍唯一，`checkFills` trim 比对 ⇒ 判定不变），探针同法。
   复跑 10/8：5 个原假红样本转绿（ch04-morera-09、ch05-power-series-analytic-01、-integral-01、laurent-exp-01、laurent-coeff-01），
   3 个真缺陷样本归因修正为 `DEFECT`（对照写法 passed=true + 下发写法编译失败），判定层 5 红不变。
