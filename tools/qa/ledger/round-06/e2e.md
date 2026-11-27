# round-06 · e2e 泳道报告（Wave 1 修复后第一轮全量回归）

> 执行人：round-06 e2e 泳道 QA-1 agent（只测不改产品）｜日期：2026-10-27｜端口 6324｜工位 `tmp/qa-harness/06/e2e/`
> 回归入口：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes e2e -TimeoutSeconds 1800`（Lean worker=1）
> （首轮全量后，仅 `qa-e2e-answerability` 因 C 档修复 `-Only` 复跑一轮；`results.jsonl` 已按每脚本只留终轮去重为 24 条，中间迭代挪 `results.dev-iterations.jsonl`）
> 终态：**24 脚本 / 21 PASS / 3 FAIL**，断言 **964 passed / 22 failed**（round-05 为 929/49）
> **A 档新缺陷：0 条** —— 任务书「应转绿」6 项全部兑现；3 个红脚本全部映射既有口径项（U-006 / U-008 / U-009）

---

## ① 覆盖范围与测试点

24 脚本全量（2 条必跑基线 + 22 个泳道脚本），无新增脚本。本轮主旨是 **Wave 1 修复的回归复验**：

| 测试点域 | 脚本 | 本轮结果 |
|---|---|---|
| 必跑基线 | verify-v15 / verify-v16 | **35/0** ／ **158/0**（工位内全量执行，15 章无缩水） |
| 判卷脱敏 | qa-e2e-abs-path-guard、qa-e2e-judge-redaction、qa-e2e-redaction-negative | **42/0** ／ **55/0** ／ **29/0**（三项全绿） |
| 同源守卫 | qa-e2e-samesource-guard | **15/0**（round-04 的 3 红全消：QA-04-content-008 内容侧修复复验通过） |
| 可答性 | qa-e2e-answerability | 首轮 16/1 → C 档修复后 **32/0**（见 §⑦） |
| 学习旅程/视图 | qa-e2e-journey、qa-e2e-view-consistency、qa-e2e-view-forbidden(-sensitivity)、qa-e2e-static-spa、qa-e2e-deeplink(-carrier) | journey 127/1、view-forbidden 8/20（余红见 §③）；其余全绿 |
| 持久化/身份 | qa-e2e-persistence(-recovery)、qa-e2e-identity-isolation、qa-e2e-multi-identity、qa-e2e-multitab | 全绿（51/0、49/0、42/0、35/0、23/0） |
| 并发/压力/降级 | qa-e2e-concurrency(-integrity)、qa-e2e-bulkdata、qa-e2e-degraded | 全绿（31/0、33/0、15/0、21/0） |
| 讨论区 | qa-e2e-discussions | 16/1（U-009 分页契约，逐字同前轮） |

## ② 执行明细表（24 项，来自 `tmp/qa-harness/06/e2e/evidence/results.jsonl`，每脚本仅终轮）

| # | 脚本 | 首轮 | 终态 | 耗时(终) | 归档 |
|---|---|---|---|---|---|
| 1 | verify-v15 | 35/0 PASS | **35/0 PASS** | 367ms | **预期转绿兑现**（round-05 为 34/1；QA-05-e2e-004 修复复验 + QA-05-e2e-002 基址修复后入口直跑无崩溃） |
| 2 | verify-v16 | 158/0 PASS | **158/0 PASS** | 389ms | 预期兑现（QA-05-e2e-003 章节目录修复后工位内 15 章全量） |
| 3 | qa-e2e-abs-path-guard | 42/0 PASS | **42/0 PASS** | 285ms | **预期转绿兑现**（QA-04-api-005 修复复验：UNC/短根盘符/含空格仓库名 28 形态零泄露） |
| 4 | qa-e2e-answerability | 16/1 FAIL | **32/0 PASS** | 20.9s | C→断言口径更新（§⑦）；round-05 的「占位符样本=0」红消失，新红为抽取假设过时 |
| 5 | qa-e2e-bulkdata | 15/0 PASS | **15/0 PASS** | 77.7s | 保持 |
| 6 | qa-e2e-concurrency | 31/0 PASS | **31/0 PASS** | 449ms | 保持 |
| 7 | qa-e2e-concurrency-integrity | 33/0 PASS | **33/0 PASS** | 5.5s | 保持（QA-04-api-001 store 修复持续绿） |
| 8 | qa-e2e-deeplink | 13/0 PASS | **13/0 PASS** | 262ms | 保持 |
| 9 | qa-e2e-deeplink-carrier | 34/0 PASS | **34/0 PASS** | 569ms | 保持 |
| 10 | qa-e2e-degraded | 21/0 PASS | **21/0 PASS** | 14.5s | 保持 |
| 11 | qa-e2e-discussions | 16/1 FAIL | **16/1 FAIL** | 534ms | **B→U-009**（分页契约未定义；红项与 round-04/05 逐字一致） |
| 12 | qa-e2e-identity-isolation | 42/0 PASS | **42/0 PASS** | 400ms | 保持 |
| 13 | qa-e2e-journey | 127/1 FAIL | **127/1 FAIL** | 980ms | **B→U-008**（泄露关卡数 42→32，余 32 处为豁免答案面指令行） |
| 14 | qa-e2e-judge-redaction | 55/0 PASS | **55/0 PASS** | 1.2s | 保持 |
| 15 | qa-e2e-multi-identity | 35/0 PASS | **35/0 PASS** | 353ms | 保持 |
| 16 | qa-e2e-multitab | 23/0 PASS | **23/0 PASS** | 707ms | 保持 |
| 17 | qa-e2e-persistence | 51/0 PASS | **51/0 PASS** | 660ms | 保持 |
| 18 | qa-e2e-persistence-recovery | 49/0 PASS | **49/0 PASS** | 6.5s | 保持 |
| 19 | qa-e2e-redaction-negative | 29/0 PASS | **29/0 PASS** | 178ms | **预期转绿兑现**（QA-05-e2e-001 修复复验：相对路径/散文斜杠/阴性对照/变异自证全过） |
| 20 | qa-e2e-samesource-guard | 15/0 PASS | **15/0 PASS** | 3.1s | **预期转绿兑现**（round-05 10/8 → round-06 15/0；QA-04-content-008 修复后判定层 5 红 + 端到端 3 红全消，端到端段 `PASS(下发写法判卷通过)` ×多例） |
| 21 | qa-e2e-static-spa | 47/0 PASS | **47/0 PASS** | 636ms | 保持 |
| 22 | qa-e2e-view-consistency | 40/0 PASS | **40/0 PASS** | 684ms | 保持 |
| 23 | qa-e2e-view-forbidden | 8/20 FAIL | **8/20 FAIL** | 703ms | **B→U-006 ×15 + U-008 ×4 + 取材 ×1**（round-05 为 8/25；chapters 面C statement 红与 reveal 面红已消失） |
| 24 | qa-e2e-view-forbidden-sensitivity | 13/0 PASS | **13/0 PASS** | 2.8s | 保持（poison/newroute 双腿注入均被正确拦下） |

## ③ 缺陷清单

### A. 新产品缺陷

**本轮 0 条。** round-05 e2e 泳道登记的 4 条缺陷修复后全部转绿复验：

| 既有缺陷 | 复验证据 |
|---|---|
| QA-05-e2e-001 [P0] redactPaths 误伤相对路径 | `qa-e2e-redaction-negative` 29/0；`qa-e2e-abs-path-guard` 42/0（双守卫互证，无漏脱回潮） |
| QA-05-e2e-002 [P1] v15/v16 不认泳道基址 | 回归入口直跑 35/0、158/0（无 ECONNREFUSED，无 ExtraArgs 绕行） |
| QA-05-e2e-003 [P1] verify-v16 章节目录静默回落 7 章 | 工位内 158 断言全量（15 章），无静默缩水 |
| QA-05-e2e-004 [P1] chapters `entries[].statement` 泄 ComplexToolkit | `verify-v15` 35/0（round-05 唯一红项消失）；view-forbidden 的 chapters 面C 红同步消失 |

### B. 已知缺陷/口径项复现映射表

#### qa-e2e-view-forbidden（20 红；round-05 为 25 红）

| 组 | 红断言 | 归因 |
|---|---|---|
| 面D 标识值 ×15 | `/api/view/logic/units`、`/api/view/logic/units/:unitId/exercises`、`/api/view/logic/progress` 三路由 × logic-u01..05（`.unitId logic-u0x`） | **U-006（QA-04-frontend-005）**：「逻辑单元 id」契约口径未裁——两门禁相反判决的既有项，与 round-04/05 逐字一致 |
| 骨架注释 ×4 | 面A原文 `/Mathlib/` ×17、`/ComplexToolkit/` ×9；面C值 P03→Mathlib ×17、P03→ComplexToolkit ×11（样例均为 `.skeleton -- …（对应 引理：…）：直接引用 Mathlib 一般引理闭合`） | **U-008 答案面豁免**：骨架注释属判卷口径字面载体（词表 EXEMPT_FACES 已登记内容面），交付面零命中口径待产品统一 |
| 取材 ×1 | 「活体样本齐备 — taskKey=null」 | 活体样本构造取到无 quiz 的单元（round-04/05 同款取材问题，非产品缺陷） |

较 round-05 消失的红：chapters 面C statement（QA-05-e2e-004 修复）、reveal 散文面 ×2（内容清理）。命中量级 104→54。

#### qa-e2e-journey（1 红）

「全部关卡题干零内部术语 — 泄露关卡数=**32**（round-05 为 **42**），示例 ch01/t-81a82075[/Mathlib/→Mathlib]」→ **U-008**：余 32 处全部位于下发指令行（proof-ir L3 = quiz taskText 取值源，`ANS-proofir-instruction-L3` 豁免面的答案载体）；随内容清理收窄 10 处后剩余为豁免口径本身。

#### qa-e2e-discussions（1 红）

「分页参数被识别 — limit/page/offset/cursor/per_page 全部被忽略（全量 75）」→ **U-009**：分页契约未定义（接口设计裁决项），与 round-04/05 逐字一致。

### C. 测试脚本自身缺陷（本轮由本 agent 修复，详见 §⑦）

| 项 | 处置 |
|---|---|
| qa-e2e-answerability ③ 段抽样假设过时（「下发可见面含占位符 ⇒ taskText 必含可填行」在 Wave-1 内容语义下不再成立） | 抽样拆两档：指令型题面（原口径不变）+ 指针型题面（参考解析自足动态闭环）；16/1 → **32/0** |

### D. 环境失败（BLOCKED）

**无。** 无 NO_SERVER / SERVER_LOST / MISSING；判卷类脚本（bulkdata/judge-redaction/degraded/concurrency-integrity）全程无环境编译失败。

⚠ **跨泳道内存观察（记录，未干预）**：本泳道开跑前观测到 formal 泳道（QA-2 agent 在跑）的 Lean worker 峰值 **16.7 GB**（pid 13564，`06/formal/data/judge/scratch-0.lean`），整机空闲一度 0.2 GB；按「空闲 <3 GB 等待」纪律等待回落后开跑，数分钟后该 worker 自行回落 1.1 GB。这是 `QA-04-formal-002` 画像在 BE-2（worker 内存上限自监视，验收峰值 3.56 GB）之后的活体证据，**建议与 formal 泳道报告互证**。api 泳道报告 §③-D 有同一条记录。

## ④ BLOCKED

无。

## ⑤ 结论

1. **任务书「应转绿」6 项全部兑现**：verify-v15 **35/0**、verify-v16 **158/0**、abs-path-guard **42/0**、redaction-negative **29/0**、judge-redaction **55/0**、samesource-guard **15/0**（round-05 的 3 红全消）。e2e 面断言红 **49 → 22**。
2. **answerability 的 E-03 语义变迁与修复**：round-05 的红是「脱敏占位符样本=0」（E-03 段从未执行）；round-06 占位符迁居骨架注释（下发可见面 = 题库 + 骨架 + reveal walkthrough）、多步定理题面变为中性指针句，原「占位符 ⇒ taskText 含可填行」假设过时 ⇒ C 档拆两档样本后 **32/0**——指令型题面照题面填写判卷通过（原口径），指针型题面参考解析自足且照答案填写判卷通过（新口径，与 samesource-guard ④ 同源）。**E-03「下发面可推答案且判得过」的不变式在两种题面形态下均成立。**
3. **per-step L3 的下发面观察（不判新缺陷，挂 QA-04-content-008 残余）**：C1-4 为多步定理补的每步 L3（内容层已各自携带正确答案行）**没有被任何下发面消费**——服务端 taskText 只取 entry（定理级）`layers.L3`（`server/index.js:321/:851`），实测 chapters/units/unit 详情视图均检不出该文本；指针句承诺的「分层提示」不承载指令行。学习者旅程可走通（参考解析 reveal.code 逐字含答案，samesource-guard ④ 全量绿 + 本轮动态判卷闭环绿），且较 round-05 是**改善**（原下发面给出的是兄弟步骤的错误答案，现已中性指针化）——故按 QA-04-content-008 修复方案中「服务侧兜底」子项未实施的 **OPEN 残余**记录，建议产品在交付层按 step 选取指令行（或把指针句改为指向确实可达的面）。
4. **已知红全景（22 红）**：U-006 ×15、U-008 ×5、U-009 ×1、取材 ×1——全部无恶化；U-006/U-009 逐字同前轮，U-008 命中量级继续收窄（journey 42→32、view-forbidden 骨架面 104→54）。
5. **round-04 三个曾崩溃脚本（journey / judge-redaction / samesource-guard）连续第二轮完整执行**，无资源争用复发。

## ⑥ 下一轮新测试思路

1. **QA-04-content-008 服务侧兜底的哨兵**：若产品落地「taskText 按 step 选取」，samesource-guard 的 A 路样本应自动覆盖多步定理步骤（当前它们因 taskText 无指令而全走 B 路）；可在 samesource-guard 增一条断言：「指针型题面的步骤，其 reveal.code 含判卷答案且与 per-step L3 同源（内容层文件比对）」，钉住「内容修了、交付没接上」这类断层。
2. **view-forbidden 的豁免白名单化**：U-008 口径落定后，面A/面C 的骨架注释组需加白名单（与 EXEMPT_FACES 对齐），U-006 的面D 组需按裁决加白或改产品键——两组合计 19 红都有现成裁决锚点。
3. **取材修复**：view-forbidden 的「活体样本齐备」在 taskKey=null 时应改为「重新取一个有 quiz 的单元」而非报红（round-04 起连续三轮同款取材红，浪费一条断言的判别力）。
4. **discussions 分页**：U-009 裁决若定为「一期不分页」，把断言改为「响应携带 total 字段且不带分页参数」（口径可断言化）；若定分页则服务端实现后自动转绿。
5. **answerability 的 alias 判卷面**：指令型题面现在保留库名原文（learnerProse 面豁免），「照下发题面填写」实质=照答案填写；alias 形态（中性占位符行）的判卷闭环改由 `qa-api-l2-alias-equivalence`（11/0）与 logic 面守卫，e2e 侧可考虑对骨架注释里的占位符行做一轮动态判卷抽查（补「占位符形态仍可判」的端到端证据）。

## ⑦ 断言口径修正（类别 C 处置记录，已改 `tools/qa/lanes/e2e/` 并同步工位）

**`qa-e2e-answerability.mjs` ③ 段抽样拆两档**（16/1 → 32/0）：

- **背景**：round-04/05 该段「占位符样本=0」，循环体从未执行（恒红的是「存在样本 >=1」一条）。round-06 起占位符出现在骨架注释（servedHasPlaceholder 扫描面=题库+骨架+reveal walkthrough），而多步定理的 taskText 是 C1-3 中性化裁定出的指针句（不携带可填行）⇒ 首轮唯一样本 t-1cb0b305（ch05-isolated-zeros-02）抽取失败（instr=null）。
- **修正**：样本分两档——① 指令型题面（taskText 含反引号可填行）：原三条断言逐字保留（抽取/照填判卷/对照组）；② 指针型题面（≤2 个代表）：新断言「参考解析逐字含判卷答案（下发面自足）+ 照参考解析答案填写判卷通过」（与 samesource-guard ④ 同口径，动态判卷闭环）。「存在占位符样本」守卫改为两档样本合并计数。
- **为什么这不是放宽**：指针型档断言的事实（reveal.code 逐字含答案）与 samesource-guard ④ 相同且更强（此处含真实判卷）；指令型档口径未动。归因链条见 §⑤-3（per-step L3 下发面残余已单独记录，不靠改断言掩盖）。
- **验证**：复跑 **32 passed, 0 failed**（20.9s）；指令型样本 4 例（ch04-morera-09、ch05-power-series-integral-01 等）三断言全过；指针型代表 t-1cb0b305 / t-06f9f3b8 / t-0e27cfb6 自足判卷全过。

## 附：现场与清理确认（e2e 泳道部分）

- 端口 6324：**0 监听**；工位 e2e 泳道 node/lean：**0**（全量轮 + 复跑轮 Stop-LaneServer 均干净收场；探针用临时实例已显式停止）
- 台账卫生：`evidence/results.jsonl` 24 条（每脚本仅终轮）+ `results.dev-iterations.jsonl` 1 条（answerability 修复前轮）
- 数据现场：`data/` 无 `.tmp`/`.corrupt-*` 残留；判卷缓存目录为脚本正常产物
- 修复脚本 repo 副本与工位副本逐字节一致（Get-FileHash 校验 True）
- 未做任何 git 操作；未修改 `Channal_5_Windows/**`、`Channal_3_Content/**`、`tools/update/**`、`tools/qa/*.ps1`、`tools/qa/ledger/{defects,rounds,unresolved}.md`
- 泳道内临时探针（`_probe-quiz*.mjs` ×6、`_probe-*.mjs` 遗留）：置于 `tmp/qa-harness/06/` 根，收尾统一删除
