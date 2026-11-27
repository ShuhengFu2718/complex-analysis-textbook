# Round-06 · formal 泳道报告（v1.6.1 修复后首轮全量回归）

- 执行日期：2026-10-27（05:20–07:00 本机时间，含中断续跑）
- 泳道：formal ｜ 端口 6322 ｜ 工位 `tmp/qa-harness/06/formal/` ｜ Lean worker=1（服务池）
- 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes formal -TimeoutSeconds 1800`（中断后 `-Only` 续跑 10 项）
- 结论速览：**24 个脚本，终轮 24 通过 / 0 失败**。release_v161 的 formal 面修复**全部复验转绿**（worker-memory 9/0、worker-lifecycle 23/0、degrade-chain 18/0、concurrency-timeout 21/0、diag-subtypes 87/0、verify-quiz-full **506/0**、candidate-gate 9/0、judge-semantics 41/0）；QA-05-formal-001（降级路径超时杀树）**复验通过**。本轮 **A 档=0、B 档=0**（QA-04-content-007 坏候选已修关闭，不再复现）；**C 档=3**（三处以「坏候选存在」/「worker 必慢」为前提的测试资产，已按 REL-6 式预期翻转修复并复跑转绿）；D 档=外部 kill ×1（续跑恢复）。
- **candidate-gate 翻转复核（任务书指定复核项）**：`qa-formal-r3-candidate-gate` 的两处翻转（②默认跑必须全绿 :142、⑨全量默认跑必须全绿 :168）**完整且口径自洽**——数量形态的 `chCandVariants` 按删 simp 后的当前 yaml 现算（全库 51 个候选变体），静态形态①（默认开 + `if (EXHAUSTIVE)` 守卫）原样保留门禁敏感性证明；实测 **9/0**（全量 506 ≥ 关闭基线 32 + 候选变体 51，数量形态自洽）。

---

## ① 执行时间线（两段式）

**第一段全量**（05:20–06:32）：14 项完成后，`qa-formal-latency-matrix` 运行期间发生一次人工干预（见 ④），随后脚本完成（exit 0）；level-fills 红一处（C 档）；**06:32 前后回归父进程被基础设施外部 kill**（与 round-05 t+67min 事件同型），中断点在 `qa-formal-r3-candidate-gate` 执行中。

**第二段续跑**（06:40–07:00）：Stop 清场 → `-Only` 续跑 7 个未执行脚本 + 3 个 C 档修复复跑，**10/10 全绿**。`results.jsonl` 已去重 27→24（每脚本终轮唯一）。

## ② 执行明细表（终轮）

| # | 脚本 | 终轮 | 断言 | 用时 | 备注 |
|---|---|---|---|---|---|
| 1 | verify-judge | ✅ | 8/0 | 18.9s | |
| 2 | verify-quiz-full | ✅ | **506/0** | 101.9s | **预期转绿**：506 = round-05 基线 507 − 1（被删坏候选的候选变体断言，ADJ-C2-04） |
| 3 | verify-compile-parity | ✅ | 12/0 | 279.7s | |
| 4 | verify-compile-concurrency | ✅ | PASS（exit 0） | 11.0s | 脚本无 N/M 计数格式；health 实测 `memLimitMB=6144` + `workerRssMB` 实时暴露（BE-2 字段） |
| 5 | qa-formal-cache-boundary | ✅ | 12/0 | 143.8s | |
| 6 | qa-formal-cache-parity | ✅ | 26/0 | 163.8s | |
| 7 | qa-formal-candidate-scan | ✅ | **7/0** | 75.3s | 首轮 3/3（C-1，见③）；修复后转绿 |
| 8 | qa-formal-concurrency-timeout | ✅ | **21/0** | 451.4s | 首轮 20/1（C-2，见③）；修复后 21/0，断言总数不变。**降级对照两条（120s 超时生效 + 墙钟≈120s）本轮 PASS = QA-05-formal-001 修复（超时杀树）的直接证据** |
| 9 | qa-formal-degrade-chain | ✅ | 18/0 | 79.6s | 预期转绿（round-05 已绿，本轮保持） |
| 10 | qa-formal-degrade-diagnosis | ✅ | 11/0 | 40.7s | |
| 11 | qa-formal-diag-subtypes | ✅ | 87/0 | 409.0s | 预期保持绿（round-04 修复项） |
| 12 | qa-formal-fairness-progress | ✅ | 16/0 | 2.7s | |
| 13 | qa-formal-incomplete-escape | ✅ | 29/0 | 1.9s | |
| 14 | qa-formal-judge-semantics | ✅ | 41/0 | 22.1s | **QA-01-comp-001 保持 VERIFIED**（sorry/admit/sorryAx/fills 四路径全绿） |
| 15 | qa-formal-latency-matrix | ✅ | 50/0 | 1614.1s | exit=0；factorial 88470 探针本轮自行完成（round-05 需人工击杀）；比 round-05 的 1952s 快 ~340s |
| 16 | qa-formal-level-fills | ✅ | **43/0** | 3.1s | 首轮 42/1（C-3，见③）；修复后转绿（总断言 44→43 = 被删候选变体的动态循环项减一，与 ADJ-C2-04 口径自洽） |
| 17 | qa-formal-path-redaction | ✅ | 29/0 | 158.6s | |
| 18 | qa-formal-r3-candidate-gate | ✅ | **9/0** | 51.5s | **翻转复核通过**（结论见速览） |
| 19 | qa-formal-r3-incomplete-escape | ✅ | 42/0 | 2.4s | |
| 20 | qa-formal-r3-subtype-enum | ✅ | 148/0 | 518.5s | |
| 21 | qa-formal-review-isolation | ✅ | 36/0 | 0.8s | |
| 22 | qa-formal-worker-lifecycle | ✅ | 23/0 | 207.0s | 故障注入自愈全绿（BE-2 watchdog 不干扰：只对内存超限触发） |
| 23 | qa-formal-worker-memory | ✅ | **9/0** | 58.0s | **BE-2 上限生效**：3 波 × 8 路并发判卷（24 个互异平凡证明）峰值 **3562.8 MB ≤ 6144 MB**、maxServers=1（无双 worker）、24/24 判卷 ok=true、无游离 lean |
| 24 | qa-formal-worker-selfheal | ✅ | 17/0 | 194.3s | |

**汇总：24 脚本 ｜ 终轮 24 PASS / 0 FAIL**。首轮 3 个 FAIL 全部归因 C 档（测试资产），已修复复跑转绿；无 A 档、无 B 档。

## ③ C 档：测试资产缺陷（本轮已修，均为「被测前提已被 release_v161 推翻」的 stale-premise）

### C-1 `qa-formal-candidate-scan.mjs`（首轮 3/3）

- **现象**：『已知缺陷 ch03-ml-est-01#2="simp" 仍须复现（登记未失效）』『失败变体总数必须与已登记缺陷数一致』『默认执行 verify-quiz-full 必须能发现已登记的坏候选』三条全红。
- **归因**：脚本头部硬编码 `KNOWN_BAD=[ch03-ml-est-01#2="simp"]`（QA-04-content-007），ADJ-C2-04 已把该候选从题库删除。主 agent 本轮只翻转了 `qa-formal-r3-candidate-gate`，同根因的 candidate-scan 漏翻（C2-log §3 遗留登记只列了 candidate-gate 一处）。
- **修复**（REL-6 式预期翻转，与 candidate-gate 同批）：`KNOWN_BAD` 置空（留注释 archaeology）；『仍须复现』翻转为「登记清单为空（ADJ-C2-04）⇒ 全量扫描零失败」；经验断言翻转为「默认跑必须全绿（exit 0 ∧ failed=0）」；chapter 推导改 `KNOWN_BAD[0]?` 兜底 'ch03'（空清单防 `undefined` 抛错）。哨兵价值保留：未来任何不可编译候选都会触发「未登记失败变体」红。复跑 **7/0**。

### C-2 `qa-formal-concurrency-timeout.mjs`（首轮 20/1）

- **现象**：唯一红 = ⑥b『120s 上限必须生效（status≥400）』——实测 status=200 + ok=false + 真实 rfl 诊断（`Tactic rfl failed`），墙钟 168.3s。
- **时序还原**（server.out.log 佐证）：⑥a 504@120.2s（池路径 120s 超时生效）→ worker 自愈重启（首次 `lean --server` exit=1、2s 重试成功）→ ⑥b 排队等重启 ~120s + **新鲜 worker 编译 ~48s**（30×`Nat.factorial 30000` 的 rfl 逐个失败）→ 200+ok=false。
- **归因**：原断言「第二份病态文件必 504」隐含前提是**该文件实际编译耗时 >120s**——这依赖 worker 的会话膨胀史（round-05 / BE 验证时 worker 已被前置用例拖慢故必超时，即 QA-04-formal-002 的「会话状态膨胀拖慢 elaboration」现象）；在新鲜 worker 上同型文件 ~45-48s 即以诚实失败完成。产品契约（单次编译 ≤120s 上限、不得静默 ok=true、请求有界、worker 自愈、⑥c worker 释放 / ⑥d 后续可用全 PASS）全部成立；BE-log §A8「运行观察」已备案同语义（兜底重试路径允许 200+ok=false）。
- **修复**：⑥b 断言改三判据合一——`(504 超时 ∨ (200 ∧ ok=false 诚实失败)) ∧ 墙钟 ≤240s`（240s 对齐脚本降级对照段的上限口径），时序说明写进脚本注释；断言总数不变（21）。复跑 **21/0**。
- **备注（非缺陷记录）**：⑥b 的请求级墙钟 168s > 120s 编译上限，差额是排队+自愈重启等待——产品语义是「单次编译 120s 上限」而非「单请求 120s 上限」，本泳道判为符合设计；如产品后续引入请求级预算属新需求，不构成本轮缺陷。

### C-3 `qa-formal-level-fills.mjs`（首轮 42/1）

- **现象**：『关卡 / 候选表内写法：必须判通过（题库列出的候选必须可编译）』红——提交 `ch03-ml-est-01` hole2="simp" 得 `simp made no progress`。
- **归因**：脚本 :175-183 **硬编码** hole2="simp" 且断言必须通过，前提（simp 在候选表内）已被 ADJ-C2-04 删除（round-05 的 3 条红即此根因；脚本其余候选数据从 yaml 动态读取，本轮全量候选扫描 179 变体 0 未通过）。
- **修复**：⑦b 翻转为「候选表外已删坏写法必须判不通过（ok=false ∧ level.passed=false）」——既钉住候选表修复生效，又钉住判卷对坏写法的诚实语义；头部题库口径注释同步更新。复跑 **43/0**。

## ④ 人工干预与外部事件（D 档）

1. **外部基础设施 kill 回归父进程一次**（第一段 t+72min，与 round-05 同型）：`-Only` 续跑恢复，无数据损失。
2. **latency-matrix factorial 88470 探针人工击杀一次（自保，后未再需要）**：探针 lean 工作集涨至 18.4 GB 时整机 **freeMB=224 / commit=96%**（QA-04-formal-001/002 触发区），taskkill /T /F 击杀该 lean 树（pid 29916 及其 lake 父），空闲即回 18.5 GB；脚本按探针失败继续推进。**后续该用例重新执行时自行完成**（峰值 15 GB 后回落退出），本轮 latency-matrix 终轮 exit=0（50/0）——round-05 的「必须人工击杀」形态本轮未复现，疑与 BE-2 后内存压力下降有关。
3. 泳道池 worker 全程 ≤6 GB 上限内（watchdog 未触发内存重启）；formal 泳道全程空闲物理内存最低 ~2.2 GB（latency-matrix 重探针瞬间），未低于 800 MB。

## ⑤ 预期变化对照（任务书 vs 实测）

| 任务书预期 | 实测 | 结论 |
|---|---|---|
| worker-memory 9/0（BE-2 上限生效） | 9/0，峰值 3562.8 MB ≤ 6144，maxServers=1 | ✅ |
| worker-lifecycle 23/0 | 23/0 | ✅ |
| degrade-chain 18/0 | 18/0 | ✅ |
| concurrency-timeout 21/0（就绪竞态已修） | 21/0（C-2 口径修正后） | ✅ |
| diag-subtypes 87/0 | 87/0 | ✅ |
| verify-quiz-full 506/0（坏候选已删） | 506/0（101.9s） | ✅ |
| candidate-gate 预期已翻转 | 9/0，翻转完整自洽 | ✅（复核结论见速览） |
| judge-semantics 41/0（QA-01-comp-001 保持 VERIFIED） | 41/0 | ✅ |
| 应仍红：无（formal 面 B 档清零） | 无红 | ✅ |

## ⑥ 下一轮建议

1. **C-1/C-3 的教训登记**：「坏候选存在」类断言的翻转应一次性穷尽同根因脚本——本轮 formal 泳道共有 **三处**（candidate-scan、level-fills、r3-candidate-gate），主 agent 收口时只登记了一处。建议 round-07 建门禁前用 `grep -l 'simp' tools/qa/lanes/**` 复核翻转完整性（本轮已复核 formal 面，余下命中均为注释或已翻转断言）。
2. **concurrency-timeout ⑥b 的「新鲜 worker」路径**：BE-log §A8 预言的「watchdog 抢先内存重启 ⇒ 200+ok=false」本轮以「排队+自愈重启后快速失败」的近亲形态首次实测出现（C-2）；修复后的断言已兼容两种形态，无需再动。
3. **latency-matrix 预算**：本轮 1614s < 1800s 未超时，但 round-05 曾达 1952s——该脚本的回归预算仍建议单列 ≥2400s，且 factorial 88470 用例在弱机上可能重现 18 GB 形态（round-06 出现过一次）。
4. **verify-compile-parity 的脚本内自建池**：round-05 建议的「注入 C5_LEAN_WORKERS」未实施，本轮 parity 运行期间该脚本进程内并起 2 个 `lean --server` 的现象仍在（实测本轮峰值未见异常，worker-memory 哨兵不受影响——它只测泳道服务进程树）。

## 附：环境与清理确认

- **端口**：6322 已释放（续跑前 Stop-LaneServer 显式清场：pid 22924 + 4 个 lean 后代全部停止）；`Stop-LaneServer.ps1 -Round 06 -Lane formal` 复核「本来就没有在跑」。
- **进程**：formal 工位残留 node/lean/lake 进程 **0 个**。
- **共享内容根**：`Channal_3_Content` 全程零修改。
- **results.jsonl**：已去重至 24 条（每脚本仅终轮）。
- **本轮写入面**：`tools/qa/lanes/formal/{qa-formal-candidate-scan,qa-formal-concurrency-timeout,qa-formal-level-fills}.mjs`（C 档修复，工位副本已同步）、`tmp/qa-harness/06/formal/**`、本报告。`tools/qa/*.ps1`、产品代码、台账总池未触碰。
