# Round-06 · content 泳道报告（release_v161 口径修正后首轮全量回归）

- 执行人：QA-3 agent（round-06 Wave 2）
- 日期：2026-10-27 ｜ 工位：`tmp/qa-harness/06/content/` ｜ 端口 6321 ｜ Lean worker=0
- 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes content -TimeoutSeconds 1800`
- 背景：主 agent 完成三项口径修正后首轮回归——ADJ-MA-01（difficulty 规范区间 1–3→1–5）、ADJ-MA-02（requiredCoverage 摘除「共形映射示例」）、以及 C1/C2/BE-3/FE 各批内容与下发层修复。
- 结论速览：**29 脚本（终轮）｜ 21 通过 ｜ 8 失败**（首轮 19/10；3 项 C 档测试资产修复后复跑转绿/收敛）。**ADJ-MA-01/02 全部兑现**：verify-content **exit 0（0 违规）**、verify-purity **exit 0**（0 违规 + EXEMPT_FACES 答案面豁免 14）、difficulty-gate 5/0、gate-injection 6/0、required-coverage 4/0（C 修后）、viz-registry 16/0（r05 15/1）。**A 档=1（新登记 QA-06-content-001）｜ B 档=7 ｜ C 档=3（已修复复跑转绿）｜ D 档=0。** 另有多项「额外转绿」（QA-04-content-002/004/007 与 QA-05-content-001 修复的受益面，见④）。

---

## ① 执行明细表（终轮，来自 `tmp/qa-harness/06/content/evidence/results.jsonl`，每脚本恰 1 条）

| # | 脚本 | exit | 断言 过/红 | 用时 | 判定 |
|---|---|---|---|---|---|
| 1 | tools/verify-content.mjs | 0 | – | 220ms | PASS（**预期转绿**：ADJ-MA-01/02 后 0 违规） |
| 2 | tools/verify-purity.mjs | 0 | – | 620ms | PASS（**预期转绿**：「内容源 150 个文件零违规（答案面豁免命中 14 处，EXEMPT_FACES：U-008/U-014，ADJ-C1-ANS/ADJ-C2-03）」；r05 为 188 处） |
| 3 | server/audit-quiz-static.mjs | 0 | – | 477ms | PASS |
| 4 | tests/qa-content-answer-libname.mjs | 1 | 3/1 | 348ms | FAIL = **A（QA-06-content-001，新登记）** |
| 5 | tests/qa-content-api-leak.mjs | 1 | 10/3 | 513ms | FAIL = B（U-008 答案面口径 ×2 + QA-04-frontend-005/U-006 ×1；**QA-04-content-002 的 37 处 prompt 泄露已清零**） |
| 6 | tests/qa-content-logic-parity.mjs | 0 | 14/0 | 292ms | PASS（**预期转绿**） |
| 7 | tests/qa-content-prompt-answer-divergence.mjs | 0 | 9/0 | 16.9s | PASS（**预期翻转成立**：round-02 三题「全部未命中」断言 9/0，C1-5/ADJ-C1-07 修复核实） |
| 8 | tests/qa-content-schema-compat.mjs | 1 | 6/1 | 230ms | FAIL = B（唯一红与 r05 逐字同文：定理级 layers.L3 缺 = Ch02.yaml:ch02-amplitwist-conformal；QA-04-content-004 的 entryLayer/source/layers 三红**已转绿**） |
| 9 | tests/qa-content-schema-fallback.mjs | 0 | 6/0 | 551ms | PASS（**预期转绿**） |
| 10 | tests/qa-content-viz-registry.mjs | 0 | 16/0 | 364ms | PASS（**额外转绿**，r05 15/1：共形映射覆盖缺口随 ADJ-MA-02 摘除消除） |
| 11 | tests/qa-content-adjudication-ledger.mjs | 0 | 12/0 | 774ms | PASS |
| 12 | tests/qa-content-candidate-equivalence.mjs | 1 | 4/2 | 17.8s | FAIL = B（QA-04-content-006/U-015 ×2；r05 第 3 红 QA-04-content-007 simp 已转绿） |
| 13 | tests/qa-content-candidate-kit.mjs | 0 | – | 166ms | PASS |
| 14 | tests/qa-content-candidate-variant-scan.mjs | 0 | 9/0 | 17.8s | PASS（**额外转绿**，r05 8/1：QA-04-content-007 关闭） |
| 15 | tests/qa-content-coverage-claims.mjs | 1 | 7/4 | 204ms | FAIL = B（U-002 族，r05 4 红逐项同值：233/171 分母混用、ch01=93% 等） |
| 16 | tests/qa-content-difficulty-gate.mjs | 0 | 5/0 | 757ms | PASS（**预期转绿**：1–5 口径，5/0） |
| 17 | tests/qa-content-gate-injection.mjs | 0 | 6/0 | 583ms | PASS（**预期转绿**：注入实验改用 6/7，6/0） |
| 18 | tests/qa-content-hot-reload.mjs | 0 | 8/0 | 31.2s | PASS（**预期转绿**） |
| 19 | tests/qa-content-id-triangulation.mjs | 0 | 12/0 | 212ms | PASS |
| 20 | tests/qa-content-l2-criteria-boundary.mjs | 0 | 33/0 | 496ms | PASS |
| 21 | tests/qa-content-logic-engine-boundary.mjs | 0 | 27/0 | 528ms | PASS（**额外转绿**，r05 26/1：QA-05-content-001 全角逗号切分已修） |
| 22 | tests/qa-content-logic-keyspace.mjs | 0 | 7/0 | 556ms | PASS |
| 23 | tests/qa-content-purity-violations.mjs | 0 | 7/0 | 355ms | 首轮 4/3（C-1）→ 翻转修复后 **7/0**（见③-C） |
| 24 | tests/qa-content-quiz-structure.mjs | 0 | 22/0 | 184ms | PASS |
| 25 | tests/qa-content-registry-caliber.mjs | 1 | 5/4 | 570ms | FAIL = B（U-002 族登记口径机读化，r05 同值 4 红） |
| 26 | tests/qa-content-registry-ssot.mjs | 1 | 2/4 | 389ms | FAIL = B（同上） |
| 27 | tests/qa-content-required-coverage.mjs | 0 | 4/0 | 390ms | 首轮 3/1（C-2）→ 注入实验修复后 **4/0**（见③-C） |
| 28 | tests/qa-content-yaml-hygiene.mjs | 1 | 7/1 | 155ms | 首轮 6/2（C-3 修 difficulty 值域后）→ **7/1**；剩余 1 红 = B（必填字段缺 Ch01/02，r05 同文） |
| 29 | tests/qa-content-yaml-spec.mjs | 0 | 9/0 | 468ms | PASS |

断言级合计（有断言计数的 25 脚本）：**270 断言 = 250 通过 / 20 失败**（20 红 = 8 个失败脚本：answer-libname×1、api-leak×3、schema-compat×1、candidate-equivalence×2、coverage-claims×4、registry-caliber×4、registry-ssot×4、yaml-hygiene×1）。

## ② 缺陷清单

### A. 新产品缺陷（新登记，全格式）

#### QA-06-content-001 [P3] Ch05 拆分过渡态：`ch05-isolated-zeros-02` 的下发题面丢失库名符号，学习者无法从题面得知所需引用（41 题「答案即库名调用」中 1 题）

- **状态**：OPEN（研判台账已预告的过渡态，但属本轮修复引入的新回归面，正式登记挂账）
- **泳道**：content（发现）/ api（`/api/quiz/:stepId` 下发面受影响）
- **载体**：`Channal_3_Content/03_步骤元数据/proof-ir/Ch05.yaml`（定理级 layers.L3）× `Channal_5_Windows/server/index.js:321/:851`（taskText = `learnerProse(entry?.layers?.L3)`，仅取**定理级** L3）
- **实测**：`qa-content-answer-libname` 唯一红：「下发层脱敏不破坏『答案必须写库名』这一事实（题面仍能指名所需符号）——题面丢失符号的题目 1 个：ch05-isolated-zeros-02(ComplexToolkit.order_of_zero_connected)」。证据 JSON：该步 taskText =「本定理各步的真实规范证明关键行见各步骤的分层提示与参考解析。」（C1 拆分后的**中性指引句**），mangled=true、stillNamed=false——对照 ch03-log-branch-01 等其余 40 题（如 taskText 仍为「exact Ch03Proof.logBranch_integral。」）均 stillNamed=true。
- **根因**：ADJ-C1-07 修复 QA-04-content-008 时把该定理级 L3 改写为中性指引句、判卷答案下放到 per-step `layers.L3`；但服务端「instruction 按 step 选取对应 layers」（QA-04-content-008 修复方案 2 / 服务侧兜底）**尚未落地** ⇒ 该步的题面既不含答案指引也不含 L2 关键词指名符号。**研判台账「跨批说明」明确预告了此过渡态**（「当前下发的是中性指引句……落地后 5 个步骤的下发题面将自动恢复为各自的完整指令行」），round-05 该脚本 4/0 → 本轮 3/1，为修复引入的回归面。
- **影响面**：41 题「答案即库名调用」中 1 题；学习者仍可通过 reveal 参考解析与 L1–L2 分层提示作答，仅「题面指名所需符号」这一引导缺失。定 P3。
- **修复方向**：落实服务端 per-step layer 选取（台账既定后续项），落地后本红自动转绿、且 5 个过渡步的题面一并恢复——无需改内容。
- **证据**：`tmp/qa-harness/06/content/evidence/answer-libname.json`（answerSymbolLost 节）；`results.jsonl` → answer-libname 条目。

### B. 已知缺陷复现映射（7 项，计数与构成对齐 round-05 基线；含已修复面的构成变化说明）

| 脚本 | r06 过/红 | 映射 | 与 r05 的差异说明 |
|---|---|---|---|
| api-leak | 10/3 | **U-008**（答案面口径）×2 + **QA-04-frontend-005**（U-006，logic-u01 契约口径）×1 | 构成变化（修复见效）：r05 三红 = taskText 答案原文 37 + holes[]/blanks[].prompt 内部术语 37（**QA-04-content-002**）+ logic-u01；r06 = 答案原文 35（同根，-2 为 QA-04-content-008 步骤修复受益）+ 散文内部术语 8（r05 同断言内 taskText×18 → 8：prompt 类 19 处清零，剩 8 处均为 -01 指令行**答案面** taskText，与 verify-purity 的 EXEMPT_FACES/ADJ-C1-ANS 同根，api-leak 未实现答案面豁免维度）+ logic-u01（同值） |
| schema-compat | 6/1 | r05 同文单红：**Ch02.yaml:ch02-amplitwist-conformal 定理级 layers.L3 缺失**（仅陈述条目 L3/L4 缓开，登记注释「形式化延后至第 12 章共形映射」；无 quiz 步 ⇒ taskText 无下发影响）。QA-04-content-004 的 entryLayer/source/layers 三面**已转绿**（跨名回落生效） | 与 r05 逐字同文；任务书所询「C1 补 per-step L3 后该红是否转绿」——**未转绿**：C1 补的是判卷步的 per-step L3，本条目仅陈述、无判卷步，不属 C1 范围 |
| candidate-equivalence | 4/2 | **QA-04-content-006 / U-015**（「等效写法皆可」vs checkFills 字面全等，2 红：ch00-exercise-frac-mul-01#1 field_simp 未列入候选 + 等价写法被判错 1/1） | r05 3 红（006×2 + 007×1）；**QA-04-content-007（ch03-ml-est-01 simp 不可编译）已转绿** |
| coverage-claims | 7/4 | **U-002 族**（登记覆盖率口径：233/171 分母混用、「已形式化章均 100%」与实测 ch01=93%/ch02=69%/ch04=42%/ch05=73% 不符、appB 分母 0、ch06 分子落分母外 ×4） | r05 同值 4 红，逐项一致 |
| registry-caliber | 5/4 | **U-002 族**（口径①②③ + 机读字段缺失 perChapterCoverage 等） | r05 同值 4 红 |
| registry-ssot | 2/4 | **U-002 族**（同上四项） | r05 同值 4 红 |
| yaml-hygiene | 7/1 | **QA-04-content-004 族 YAML 层残留**（Ch01 entry_layer/source/layers + Ch02 source/layers 缺失，5 处；运行时回落已修、YAML 原文仍为 A 套 schema） | r05 同文（difficulty 面已由 C-3 修复消红） |

### C. 测试脚本自身缺陷（本轮已修，复跑收敛；记断言口径修正）

- **C-1 `qa-content-purity-violations.mjs`（首轮 4/3 → 7/0）**：三条断言以「verify-purity 红（188 处）」为前提——①「门禁当前为红」、②「复刻清单与门禁输出多重集全等」、⑦「门禁报红的全部违规完成定级（violations.length === gateCount）」。现在门禁绿（0 违规 + EXEMPT_FACES 豁免 14）⇒ 全部假红。**修复（REL-6 翻转先例，仿 candidate-gate/level-fills）**：① 翻转为「门禁当前为绿（退出码 0、内容源零违规）——回红即内容回归」；② 翻转为「复刻命中（本脚本不实现豁免维度，14 条全部 P03、全部『属答案本身不可消』且 answerOwners 齐备）恰为答案面豁免集合：条数=门禁『答案面豁免命中』计数」；⑦ 改为**条件哨兵**：门禁报红时保留原多重集全等+定级判据，门禁为绿时核验豁免计数口径。门禁输出解析同步双流化（stderr=失败头「检出 N 处」/ stdout=成功头「零违规（答案面豁免命中 N 处）」——旧实现只读 stderr，绿态下 gateCount 恒 -1）。哨兵价值保留：非答案面违规复现、或门禁回红，均立即转红。
- **C-2 `qa-content-required-coverage.mjs`（首轮 3/1 → 4/0）**：注入实验只把 victim 条目的 **title** 改为无特征词串——但门禁（BE-3）与本校验的覆盖匹配作用于 **title+caption+altText+elementLabels+serves.note 并集**（两处逐字同表），caption/labels 仍含特征词 ⇒ 门禁照常判覆盖 ⇒ 注入恒不红（假哨兵；round-05 该实验因门禁根本无 requiredCoverage 检查而红，BE-3 落地后假哨兵暴露）。**修复**：中性化 victim 覆盖对象**全部命中条目**的**全部覆盖承载文本**，并加「注入落地」复读校验（中性化后仍覆盖的条目数必须为 0）进断言细节。复跑注入实验：门禁 0 → 1 红、红因含「覆盖对象」，4/0。
- **C-3 `qa-content-yaml-hygiene.mjs`（首轮 6/2 → 7/1）**：difficulty 取值域仍为 **1..3**（ADJ-MA-01 同步遗漏——verify-content/difficulty-gate/gate-injection 已同步，本脚本漏网），77 条 4/5 值全部假红。**修复**：取值域改 1..5 并注明 ADJ-MA-01；断言文案同步「规范区间 1–5（ADJ-MA-01）」。复跑取值域违规 0；剩余 1 红 = 必填字段缺（B，见②表）。

### D. 环境失败

无。29/29 全部真实执行（无 NO_SERVER / SERVER_LOST / MISSING / 超时）；服务 6321 由入口正常起停（pid 30516，回归结束已停止）；2 个 Lean CLI 探针脚本（candidate-equivalence/variant-scan）各 ~17.6s 编译成功。空闲内存全程 >19 GB。

## ③ 预期对照（任务书 vs 实测）

| 任务书预期 | 实测 | 结论 |
|---|---|---|
| verify-content **exit 0** | exit 0，220ms | ✅（ADJ-MA-01/02 生效） |
| verify-purity **exit 0**（0 违规 + 豁免 14） | exit 0，「内容源 150 个文件零违规（答案面豁免命中 14 处…ADJ-C1-ANS/ADJ-C2-03）」 | ✅（与 r05 的 188 违规对照，清理收口确认） |
| difficulty-gate 5/0、gate-injection 6/0 | 5/0、6/0 | ✅ |
| required-coverage 转绿 | C-2 修复注入实验后 4/0（覆盖 9 项全部命中；门禁注入必红成立） | ✅ |
| schema-compat/fallback 转绿（回落已实现；ch02 红若转绿请确认） | fallback 6/0 ✅；compat 6/1——**ch02 红未转绿**（确认：该条目仅陈述、无判卷步，不属 C1 per-step L3 范围；红与 r05 逐字同文，维持 B） | ✅/⚠（如实记录） |
| api-leak（holes[].prompt 已清理） | prompt 类 19 处 **清零**；脚本整体仍 10/3（U-008 答案面 + U-006 已知口径） | ✅（修复面兑现；余红为既挂账口径） |
| logic-parity、hot-reload | 14/0、8/0 | ✅ |
| 数量敏感：以「verify-purity 188 / verify-content 有 violation」为前提的脚本 | purity-violations 3 假红（C-1 翻转）；yaml-hygiene 77 条 difficulty 假红（C-3 同步 1–5）；required-coverage 注入实验假哨兵（C-2）——**恰好 3 处，全部按 C 档修复并复跑收敛** | ✅（无 A 档误报混入） |

**超出预期的转绿（任务书未列）**：viz-registry 16/0（r05 15/1）、candidate-variant-scan 9/0（r05 8/1，QA-04-content-007 关闭）、logic-engine-boundary 27/0（r05 26/1，QA-05-content-001 关闭）、prompt-answer-divergence 9/0（翻转断言核实 C1-5 修复）、schema-compat 的 entryLayer/source/layers 三红（QA-04-content-004 回落生效）、api-leak 的 prompt 泄露面（QA-04-content-002 清零）。

## ④ 下一轮建议

1. **QA-06-content-001 的收口路径**：随服务端「instruction 按 step 选取对应 layers」落地自动转绿（建议 round-07 服务侧批次）；落地前 content 泳道该红为预期过渡态。
2. **registry-caliber / registry-ssot / coverage-claims 的 U-002 族**：8 红同根（登记覆盖率口径），r05→r06 零漂移——建议主 agent 裁决登记口径（机读字段 or 修登记数字）后一次性收口，避免逐轮占用失败预算。
3. **yaml-hygiene 的 5 处必填字段缺**：运行时回落已兜底，YAML 原文属 schema-A 残留——若产品决定长期保留 A 套，建议把该断言改为「A 套文件按 A 套必填集校验」（C 档候选）；若要求统一 B 套则属内容补齐。
4. **api-leak 的答案面豁免维度**：verify-purity 已有 EXEMPT_FACES，api-leak 的散文检查未实现同维度——若 U-008 裁决为「答案面允许」，建议给 api-leak 补同源豁免（C 档候选），使红数收敛到真正开放面（F1 答案原文入题面 35 处仍应保持红，属教学口径 U-015 哨兵）。

## 附：执行环境与清理确认

- 服务：Start/Stop-LaneServer 自动起停（pid 30516），回归结束端口 **6321 无监听**；工位残留 node 0；lean 残留 0（worker=0；两个 CLI 探针为一次性进程已退出）。
- results.jsonl：**29 条**（每脚本终轮唯一；研判期冒烟 6 条已在开跑前清除；C 档复跑产生的中间条目已按「保留终轮」去重 32→29）。
- 本轮写入面：`tools/qa/lanes/content/{qa-content-purity-violations,qa-content-required-coverage,qa-content-yaml-hygiene}.mjs`（C 档修复，工位副本已同步）、`tmp/qa-harness/06/content/**`、本报告、`evidence/QA3-log.md`。
- 未做 git 操作；未触碰 `Channal_3_Content/**`、`Channal_5_Windows/**`、`tools/update/**`、`tools/qa/*.ps1`、台账总池（defects/rounds/unresolved.md）。
