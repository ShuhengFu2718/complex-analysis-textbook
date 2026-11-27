# round-06 · api 泳道报告（Wave 1 修复后第一轮全量回归）

> 执行人：round-06 api 泳道 QA-1 agent（只测不改产品）
> 日期：2026-10-27 ｜ 工位：`tmp/qa-harness/06/api/`（主 agent 预建）｜ 端口 6320 ｜ Lean worker=1
> 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes api -TimeoutSeconds 1800`
> （首轮全量后，仅 `prose-coverage` 因 C 档修复 `-Only` 复跑一轮；`results.jsonl` 已按每脚本只留终轮去重为 23 条，中间迭代挪 `results.dev-iterations.jsonl`）
> 结果：**23 脚本 / 20 通过 / 3 失败**；断言级 **380 passed / 13 failed**（round-05 为 349/17）
> **A 档新缺陷：0 条** —— round-05 的 3 条 api 缺陷（QA-05-api-001/002/003）修复后全部转绿，连续两轮 BLOCKED 的 local-edition 由测试资产修复闭环（36/0），剩 3 个红脚本全部收敛为既有口径项（B 档）
> 判卷密集的 `qa-api-answerability-level` 真实判卷 302 次（151 真值 + 151 错误填答）98.6 s，产品原因编译失败 **0/151**、环境原因 **0**

---

## ① 覆盖范围与测试点

23 脚本全量（3 个 verify 基线 + 20 个 lane 脚本），无新增脚本。本轮主旨是 **Wave 1 修复的回归复验**（identity/compile/index/logic-engine/store 修复 + 内容层 188 处清理 + 词表豁免），与 round-05 基线逐项对照：

| 预期（任务书） | 实际 | 判定 |
|---|---|---|
| qa-api-error-envelope 24/0 | **24/0**（328ms） | ✅ 转绿（QA-05-api-001/002/003 修复复验通过） |
| store-data-loss 19/0 | **19/0**（549ms） | ✅ 保持 |
| concurrent-writes 全绿（含无丢失更新） | **9/0**（478ms） | ✅ 保持（QA-04-api-001 复验绿；QA-04-api-003 第 3 轮未复现，§⑤-4） |
| answerability-level 151/151 | **7/0**，真值 151/151 同值、产品编译失败 0/151、环境失败 0、错误填答判卷成功样本 9/151（守卫 ≥5 过） | ✅ 保持（QA-04-api-004 修复 + 双守卫生效） |
| verify-api/cookie/edition 基线 | 17/0、7/0、2/0 | ✅ |
| local-edition 不再 BLOCKED | **36/0**（C 档修复，见 §④） | ✅ 首次真实执行 |
| local-web-parity 8/0 | **8/0**（4.9s） | ✅ 保持 |

## ② 执行明细表（23 项，来自 `tmp/qa-harness/06/api/evidence/results.jsonl`，每脚本仅终轮）

| # | 脚本 | exit | 断言 过/红 | 耗时 | 判定 |
|---|---|---|---|---|---|
| 1 | server/verify-api.mjs | 0 | 17/0 | 278ms | PASS |
| 2 | server/verify-cookie.mjs | 0 | 7/0 | 341ms | PASS |
| 3 | server/verify-edition.mjs | 0 | 2/0 | 544ms | PASS |
| 4 | tests/qa-api-answerability-criteria.mjs | 0 | 8/0 | 1.5s | PASS（106 条「关键词原题面即无」内容侧事实同 round-05，判定零回归） |
| 5 | tests/qa-api-answerability-level.mjs | 0 | 7/0 | 98.6s | PASS（真值 151/151、BLOCKED=0；错误样本 9/151） |
| 6 | tests/qa-api-concurrent-writes.mjs | 0 | 9/0 | 478ms | PASS |
| 7 | tests/qa-api-delete-surface.mjs | 0 | 12/0 | 376ms | PASS |
| 8 | tests/qa-api-delivery-surface-rules.mjs | 1 | 32/3 | 1.6s | FAIL = **B**（QA-03-api-004 两套口径，红项构成已变化，见 §③） |
| 9 | tests/qa-api-error-envelope.mjs | 0 | 24/0 | 328ms | PASS（**round-05 4 红 → 全绿**） |
| 10 | tests/qa-api-hotreload-taskkey.mjs | 0 | 9/0 | 11.6s | PASS |
| 11 | tests/qa-api-isolation-idempotency.mjs | 0 | 44/0 | 346ms | PASS |
| 12 | tests/qa-api-judge-backpressure.mjs | 0 | 6/0 | 20.6s | PASS |
| 13 | tests/qa-api-l2-alias-equivalence.mjs | 0 | 11/0 | 756ms | PASS |
| 14 | tests/qa-api-local-edition.mjs | 0 | 36/0 | 4.2s | PASS（**连续两轮 BLOCKED → 首次真实执行**，C 档修复见 §④/§⑦） |
| 15 | tests/qa-api-local-web-parity.mjs | 0 | 8/0 | 4.9s | PASS |
| 16 | tests/qa-api-prose-coverage.mjs | 1 | 8/8 | 1.7s | FAIL = **B×6 + C 修复后 2 红消除**（见 §③/§⑦；round-05 为 7/8） |
| 17 | tests/qa-api-prose-semantics.mjs | 0 | 12/0 | 1.8s | PASS |
| 18 | tests/qa-api-round02-regression.mjs | 1 | 12/2 | 842ms | FAIL = **B**（R4c/R4d = QA-03-api-001/002，逐字同 round-04/05） |
| 19 | tests/qa-api-static-fallback.mjs | 0 | 28/0 | 329ms | PASS |
| 20 | tests/qa-api-store-data-loss.mjs | 0 | 19/0 | 549ms | PASS |
| 21 | tests/qa-api-validation-matrix.mjs | 0 | 18/0 | 909ms | PASS |
| 22 | tests/qa-api-view-write-matrix.mjs | 0 | 13/0 | 225ms | PASS |
| 23 | tests/qa-api-view-writes.mjs | 0 | 38/0 | 538ms | PASS |

**合计**：20 通过 / 3 失败；断言 380 过 / 13 红。
13 条红灯分布：delivery-surface-rules 3（B：QA-03-api-004）｜prose-coverage 8（B：口径族）｜round02-regression 2（B：QA-03-api-001/002）。**无 A 档、无 D 档（BLOCKED）**。

## ③ 缺陷清单

### A. 新产品缺陷

**本轮 0 条。** round-05 api 泳道登记的 3 条缺陷全部修复转绿：

| 既有缺陷 | 复验证据 |
|---|---|
| QA-05-api-001 [P0] 畸形 Cookie 全 API 500 | `qa-api-error-envelope` ①段 24/0 全绿；`verify-cookie` 7/0 无回归 |
| QA-05-api-002 [P3] textbook 键剥数字回退 Ch00 | `qa-api-error-envelope` ⑦段（穿越 4 变体）全绿 |
| QA-05-api-003 [P3] 空值查询参数全量下发 | `qa-api-error-envelope` ⑥段（notes/discussions 空串过滤）全绿 |

### B. 已知缺陷/口径项复现映射表

#### qa-api-delivery-surface-rules（3 红，构成较 round-05 变化）

round-05 的 3 红（P08×taskText / P08×hole.prompt 未净化、P03a 措辞统一）中 **P08 两条已随内容层 SSOT 清理消失**；现存 3 红全部归属 **QA-03-api-004（P2，P03a 库名两套口径：`stripLibNames` 中性化 vs `learnerProse` 原样保留，OPEN，登记于 continuous_qa 台账 round-03/api.md:105）**：

| # | 红断言 | 实测 | 归因说明 |
|---|---|---|---|
| 1 | 「表外组合报红：命中面不得靠默认兜底」 | `P03a×task.layers` 源命中 4 处 ComplexToolkit，规则表（round-03 定版 39 面）**无该格** | **新命中面**：Wave 1 内容侧（C1-1..C1-4）首次为步骤补齐 `layers`（L3 下发写法），`task.layers` 从 round-03 的「恒 null」（O4 观察）变为携带判卷答案字面载体 ⇒ 命中面需显式裁定；该面同时是词表 `EXEMPT_FACES` 的 `ANS-proofir-instruction-L3`（答案载体）。裁定权在 QA-03-api-004 的「单一出口表驱动」方案，不由本泳道补格 |
| 2 | 「[保真面] P03a×chapter.entry.statement：命中必须原样保留」 | 交付命中 0 处、源 1 处 | **两门禁正面冲突**：QA-05-e2e-004 修复（Wave 1）把 statement 改为 `stripLibNames(learnerProse(…))` 下发（verify-v15 35/0 转绿的同一改动），而本表该格是 round-03 依「statement 走 learnerProse」口径定的 **PRESERVE** —— 同一事实两个门禁给出相反判决，即 QA-03-api-004 的主旨。**本轮不改格**：修哪边都等价于替产品做口径决定 |
| 3 | 「P03a 库名措辞在散文交付面上统一」 | 散文面 5 个：已中性化 2（task.hints, task.layers）｜保留原样 3（quiz.taskText, quiz.skeleton.comment, reveal.walkthrough） | QA-03-api-004 断言本体；较 round-05（3 中性化 + 5 保留，69 处）集合收窄但仍双口径。保留 3 面均属答案面豁免候选（U-008） |

#### qa-api-prose-coverage（8 红；C 档修复消掉 2 红后剩 8）

| # | 红断言 | 实测 | 归因 |
|---|---|---|---|
| 1 | 「每条下发字段的取值与声明的净化函数逐字一致」 | `/api/view/chapters/ch03 entries[].statement`：测试声明 `learnerProse`，实际服务管线已改为 `stripLibNames∘learnerProse`（QA-05-e2e-004 修复） | 同上表 #2 —— statement 面两套口径（QA-03-api-004 × QA-05-e2e-004 联动），测试映射待口径落定后随单一出口表更新 |
| 2 | 「所有面向学习者的散文字段都经过净化」 | 未覆盖 13 类（chapter name/source、logic options/stem、outline title/name、plan 三类、units 四类）—— **与 round-05 逐字一致** | 下发层净化覆盖面缺口（QA-04-frontend-003 字段名未投影族的同根面）；内容层已清零 ⇒ 当前是**潜在风险面**而非实际泄露面（13 类实测零内部术语内容）。归属 QA-03-api-004 单一出口方案的覆盖清单 |
| 3 | 「已净化的散文类字段零内部术语命中」 | taskText ×8 P03（`填 \`exact ComplexToolkit.morera_rectangle Ω hΩ f hcont hint\`` 等判卷指令）＋ reference.walkthrough ×1 P03（ch05-singularity-class-01，EXEMPT_FACES `ANS-quiz-walkthrough-embedded` 登记项） | **U-008 答案面豁免**：命中全部是判卷答案逐字载体且已在词表登记豁免；测试的「散文面零命中」口径与豁免登记待产品统一（QA-03-api-004/U-008） |
| 4 | 「骨架注释行零内部术语命中」 | 39 处（Mathlib 17 + ComplexToolkit 22）—— **与 round-05 逐字一致** | U-008（骨架代码注释属答案面；round-03 规则表口径） |
| 5 | 「参考解析 code 零内部术语命中」 | 48 处（ComplexToolkit 43 + Mathlib 5）—— **与 round-05 逐字一致** | U-008（round-03 规则表已裁定 `reference.code` 整段 **PRESERVE** 的答案面） |
| 6-8 | unitId 三连（内部标识值 / 字段名 P07 白名单外 / 显式禁列表） | `logic-u01..05` ×50 处 | **U-006（QA-04-frontend-005 契约口径，OPEN）**——与 round-05 逐字一致 |

#### qa-api-round02-regression（2 红）

R4c：5 条 view 写路由（progress/judge/review/answers/l2check）关联键**类型错**返回 404 而非契约明示的 400；R4d：judge/l2check 其它字段错误返回 200 而非 400。矩阵与 round-05 逐字一致 ⇒ **B → QA-03-api-001/002**（任务书既定：本轮范围外）。

### C. 测试资产修复（本轮由本 agent 修复，详见 §⑦）

| 项 | 处置 | 验证 |
|---|---|---|
| `qa-api-local-edition.mjs` 连续两轮 BLOCKED（exit 2 / 0 断言） | 脚本自建临时 local 版实例（与 local-web-parity 同手法），详见 §④ | 工位内直跑冒烟 36/0 → 回归内 36/0 |
| `qa-api-prose-coverage.mjs` 复刻扫描与官方门禁脱钩（官方 0 违规时解析 null + 复刻不认 EXEMPT_FACES） | 复刻同口径应用词表 `EXEMPT_FACES`（fileMatches/segMatch/fieldPathMatches 与 verify-purity.mjs 逐字一致）；官方输出双形态解析（「检出 N 处」/「零违规」）；新增**豁免计数对拍**断言 | 5/10 → **8/8**：官方 0 vs 复刻 0、豁免 14 vs 14、「必须改内容」11→0 |

### D. 环境失败（BLOCKED）

**本轮无。** Lean 环境 0 次环境编译失败（answerability-level：产品失败 0/151、环境失败 0、BLOCKED=0）；无 NO_SERVER / SERVER_LOST / MISSING。

⚠ **跨泳道内存观察（记录，未干预）**：本轮 api 泳道结束后、e2e 开跑前，观测到 **formal 泳道（QA-2 agent 在跑）的 Lean worker（pid 13564，scratch-0.lean）工作集峰值 16.7 GB**，整机空闲一度压到 0.2 GB；数分钟后该 worker 自行回落至 1.1 GB。这是 `QA-04-formal-002`（重 elaboration 突发负载下工作集峰值）画像的又一次活体证据，且发生在 BE-2（worker 内存上限自监视，验收口径 ≤6 GB / 峰值 3.56 GB）之后 —— **建议 formal 泳道报告与本条互证**。本泳道按「空闲 <3 GB 等待」纪律等待内存回落后才开 e2e，未杀任何他人进程。

## ④ 环境阻塞项

| 项 | 现象 | 与前轮对比 | 判定 |
|---|---|---|---|
| qa-api-local-edition | round-04/05 均为 BLOCKED（exit 2，0 断言）：脚本依赖外部已启动的 local 版实例，回归入口无对应启动编排 | **本轮已修复（C 档测试资产）**：脚本基址发现追加第 ③ 档「自建临时本地版实例」—— 与 `qa-api-local-web-parity` 同手法：复制工位 `server/` 代码（剥 web 版 edition.json/package 清单）→ 写 `edition=local` 的 edition.json（version 取工位 VERSION）→ 空闲端口（首选 6007，`pickFreePort`）→ `node index.js`（`C5_DATA_DIR` 指向工位 scratch 隔离数据目录、`C5_LEAN_WORKERS=0`）→ 轮询 `/api/health` 就绪后开测；`process.on('exit')` 钩子 `killTree` 兜底收尾。细节：`v15-constants.js` 读 `<server>/../v15-registry.json`，副本父目录=LANE_ROOT 工位已带 ⇒ 无需复制登记表 | **C**（修复后 36/0；本地版数据清除面自 round-04 起首次获得真实覆盖） |
| 内存红线 | 开 e2e 前一度 0.2 GB（formal 泳道 worker 峰值），等待回落后开跑；api 泳道自身运行期间空闲 ≥8 GB | — | 无阻塞 |

## ⑤ 结论

1. **Wave 1 修复在 api 面全部复验通过**：QA-05-api-001/002/003（error-envelope 24/0）、QA-04-api-001（concurrent-writes 9/0 + 全场服务端日志 **EPERM=0、内部错误=0**）、QA-04-api-002（store-data-loss 19/0）、QA-04-api-004（answerability-level 守卫 151/151）。**数据现场干净**：`data/learners/` 无 `.tmp`/`.corrupt-*` 残留。
2. **QA-04-api-003（读-改-写丢失更新）第 3 轮未复现**：`concurrent-writes` 的「无丢失更新」断言绿。**维持 OPEN**——updateLearner 互斥（BE-1）已落地，但该缺陷的复现是时序依赖的，连续未复现是修复生效的**必要非充分**证据；哨兵常驻即可，不建议降级。
3. **local-edition 数据清除面首次真实覆盖**（36/0）：发行版下发三断言、身份与 cookie 无关、purge 按类/全部、越界 400、purge 后身份保留与等价全新、课程题库完好 —— 全部通过，本地版行为与契约一致。
4. **红项结构变化印证内容层清理**：prose-coverage 由 8 红 → 10 红**并非恶化**——round-05 的「holes[].prompt ×10」「必须改内容 72 处」「taskText P08 SSOT」等内容实质红全部消除；新增红全部来自两个 Wave-1 变化的**口径回声**（statement 新管线 × 测试旧映射、verify-purity 豁免语义 × 复刻旧口径——后者已修）。总量口径：内容实质违规 **72 → 0**（差集分类 0+0+0+0 vs 0，与官方门禁豁免 14 处对拍一致）。
5. 剩余 13 红全部有 OPEN 台账归属（QA-03-api-004 ×4、U-008 ×3、U-006 ×3、QA-03-api-001/002 ×2、下发覆盖面 ×1），**无未归因红、无假绿、无恶化**。

## ⑥ 下一轮新测试思路

1. **QA-03-api-004 的收口路径（本轮最大口径债）**：建议在 `view-projector.js` 落地**单一出口表**（face → sanitizer 声明表，随产品导出），`qa-api-delivery-surface-rules` 的 546 格规则表改为**从产品表生成**（或对拍），消除「产品改管线、测试表漂移」这类 statement 式矛盾；表里同时登记 EXEMPT_FACES 对应的交付面豁免格，让「措辞统一」「表外组合」「保真面」三断言共用一份事实源。
2. **prose-coverage 剩余 8 红在口径落定后应可全部推导**：13 类未覆盖 → 按面补净化或改判 NA；骨架注释/参考 code/taskText/walkthrough → 交付面豁免白名单化（词表已有内容面登记，交付面测试同步）。在裁决前**不应**为转绿改断言。
3. **local 实例自建手法提取为共享 kit**：`qa-api-local-edition` 与 `qa-api-local-web-parity` 各持一份「复制 server + 写 local edition.json + 健康等待」逻辑（约 60 行重复），可提取 `api/_local-instance.mjs`，避免两份实现漂移。
4. **R4c/R4d 根治**：错误码码表统一（404/400 口径）后 `qa-api-round02-regression` 自动转绿；建议产品在契约文档中给出 8 条 view 写路由 × {空键/未知键/类型错/其它字段} 的完整码表。
5. **QA-04-api-003 复现放大器**（round-05 思路沿用）：32 路并发 + 随机 0–50 ms 错峰变体仍未建；updateLearner 互斥落地后该变体是验证「根治」而非「降概率」的关键哨兵。
6. **formal worker 内存跨泳道联动**：本轮 16.7 GB 观测建议 formal 泳道把 `qa-formal-worker-memory` 哨兵与 BE-2 的自监视上限对账（哨兵阈值、health `workerRssMB`、实测峰值三方一致），确认上限在重 elaboration 路径真的生效。

## ⑦ 断言口径修正记录（测试资产修复，均已完成并复跑验证）

| # | 脚本 | 修正 | 原因 | 验证 |
|---|---|---|---|---|
| 1 | qa-api-local-edition | 基址发现追加第 ③ 档：自建临时 local 版实例（隔离数据目录 + 空闲端口 + 健康轮询 + exit 钩子 killTree）；证据 JSON 增 `selfBuilt` | round-04/05 连续 BLOCKED（exit 2 / 0 断言），本地版数据清除面零覆盖；回归入口无外部 local 实例编排 | 工位直跑冒烟 36/0；回归内 36/0；测后 6006/6007 无监听、无孤儿 node |
| 2 | qa-api-prose-coverage | 复刻扫描同口径应用词表 `EXEMPT_FACES`（fileMatches/segMatch/fieldPathMatches/isExemptFace 与 verify-purity.mjs 逐字一致；collectLearnerText 补字段路径记录）；豁免命中计数如实上报 | C2-2 给官方门禁加了答案面豁免维度（round-06 前落地），复刻未同步 ⇒ 复刻 14 vs 官方 0；11 处命中实为登记豁免的判卷答案载体，被误分类为「必须改内容」 | 复跑 5/10 → 8/8；官方 0 vs 复刻 0；**豁免计数对拍 14 vs 14（新断言）** |
| 3 | qa-api-prose-coverage | 官方计数双形态解析：「检出 N 处」（违规）/「零违规」（通过，exit 0）+ 豁免计数解析；解析失败仍显式报 null（不吞） | 官方 0 违规时输出无「检出 N 处」⇒ officialCount=null ⇒ 对拍断言假红 | 「内容层扫描计数与官方门禁一致」PASS（官方 0 vs 复刻 0） |
| 4 | （数据）工位 tests/ | 两个修复脚本 repo 副本与工位副本逐字节一致（Get-FileHash 校验） | New-QaLanes 时点快照不含跑中修复 | hash-equal: True ×2 |

**未改动项（有意保留红灯）**：`qa-api-delivery-surface-rules` 的规则表 3 格（P03a×task.layers 表外、P03a×chapter.entry.statement=PRESERVE、措辞统一）与 `qa-api-prose-coverage` 的 statement 声明映射 —— 它们是 QA-03-api-004「两套口径」的**哨兵本体**：verify-v15（statement 中性化，35/0）与本表（statement 保真）当前对同一事实给出相反判决，改任何一边都等价于替产品做口径裁决；等单一出口表落定后同步。

## 附：现场与清理确认（api 泳道部分）

- 端口 6320：**0 监听**；工位 api 泳道 node/lean 进程：**0**（Stop-LaneServer 收 pid+desc，两轮均干净收场）
- 台账卫生：`evidence/results.jsonl` 23 条（每脚本仅终轮）+ `results.dev-iterations.jsonl` 1 条（prose-coverage 修复前轮）；node 全量 JSON.parse 校验 23/23 通过
- 数据现场：`data/learners/` 无 `.tmp`/`.corrupt-*`；`discussions.json` 30 条、null-chapterKey=0（与 fresh 实例一致）；服务端日志 EPERM=0、内部错误=0
- 自建实例工作副本：`scratch/local-edition-run/`（数据，测毕即清）与 `server/local-edition-run/`（代码副本，脚本可重入、每次 rmSync+重建）——为 local-edition 修复的设计产物，非垃圾残留
- 未做任何 git 操作；未修改 `Channal_5_Windows/**`、`Channal_3_Content/**`、`tools/update/**`、`tools/qa/*.ps1`、`tools/qa/ledger/{defects,rounds,unresolved}.md`
- 泳道内临时探针：无（检查工具 `_check-jsonl.mjs` / `_dump-jsonl.mjs` / `_memwatch.ps1` / `_lane-hygiene.ps1` 置于 `tmp/qa-harness/06/` 根，收尾统一删除）
