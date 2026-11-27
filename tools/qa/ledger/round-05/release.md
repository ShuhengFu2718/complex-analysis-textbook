# Round-05 · release 泳道报告

> 执行人：release 泳道测试 agent（只测不改产品）；收尾核验：round-05 release 收尾分析 agent
> 日期：2026-10-26（01:41–02:36 执行；收尾核验同日）
> 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 05 -Lanes release -TimeoutSeconds 1800`
> 结果：**27 脚本 ｜ 17 通过 ｜ 10 失败 ｜ 0 超时 ｜ 0 BLOCKED**（失败集合与 round-04 的 10 个**逐一相同**，且逐脚本 pass/fail 断言数与 round-04 results.jsonl **完全一致**——已对照 04 泳道证据核验）
> 证据根：`tmp/qa-harness/05/release/evidence/`（results.jsonl 27 条，每脚本恰一条最终轮，无中间重跑——`results.dev-iterations.jsonl` 不存在；各脚本 .out/.err.log 与 .json）
> 收尾核验说明：执行 agent 在回归跑完、报告落盘后被取消；本报告由收尾 agent 对其全部关键论断逐条独立核验后定稿（核验项：round-04 断言数对照、encoding-redline 的 git 状态与 REPO 解析、克隆残留物时间戳、执行策略修复在位、清理现场）。

---

## ① 覆盖范围与测试点

- **被测链路**：`tools/update/*.ps1`（publish / pack-release / apply-update / desktop-update / selfcheck / checksums / version-lib 及 test-* 自检）+ C# 安装器 `winapp_build/installer/CourseAppInstaller.cs` 静态面。
- **回归计划**（needServer=false，入口不起服务；6 个基础项 + `tests/qa-release-*.mjs` 通配 21 个 = 27 项）。
- **本轮新增**（new-test-ideas §3(5) 落地）：`qa-release-desktop-phase-machine.mjs` ——
  - **白盒**：从 `tools/update/desktop-update.ps1` 原样抽取 `$script:Phases`（12 阶段）与 `Set-Phase`，在工位临时 ps1 驱动：单调前进（含 `detect-done`）/ 回退拒绝 `E_PHASE_REGRESS` / 未知阶段 `E_PHASE_INVALID` / `rolling-back` 例外（**从 rolled-back 真回退进 rolling-back 也放行**）/ `rollback-failed` 可达；
  - **调用点 ↔ 阶段数组一致性**：apply-update（15 处）与 desktop-update（14 处）各自的 `Set-Phase -Phase 'x'` 调用点全部命中该脚本自己的 `$script:Phases`（防运行期才炸 `E_PHASE_INVALID`），且**全部为字面量**（变量形式=0，静态校验不漏）；
  - **必备阶段**：apply ⊇ {committed/rolling-back/rolled-back/rollback-failed}；desktop ⊇ 同四态 + detect-done；
  - **E_VERSION_CONFLICT 降级（黑盒沙箱最小 fixture，全程在 `work/desktop-phase/`，未触碰真实安装目录）**：`-Detect` 对「目标低于当前」给出明确判定且零改动；无 `-Force` ⇒ `E_VERSION_CONFLICT` 拒绝且安装目录文件级零变化；`-Force` ⇒ exit 0、journal=committed、版本 1.9.0→1.8.0、`payload/user-data` 逐文件零变化；
  - **幂等**：同目标重跑 ⇒ exit 0、`repeat=true`、update-log 恰新增 1 条、`.prev` 不重建（marker.fromVersion 仍为 1.9.0）、无 `.c5dtmp/.tmp` 残留。
  - **结果：33 断言 / 33 通过 / 0 失败**（durationMs=9375，即 9.4s，以 results.jsonl 为准）。
  - 事实备注（非缺陷）：`detect-done` 声明于 desktop 阶段数组但**无调用点**——`-Detect` 模式在任何 Set-Phase 之前 `exit 0`；数组是超集契约，调用点方向的一致性成立。

## ② 执行明细表

| # | 脚本 | exit | 耗时 | pass/fail | 归档 |
|---|---|---|---|---|---|
| 1 | test-checksums.ps1 | 0 | 5.4s | 18/0 | — |
| 2 | test-env.ps1 | 1 | 7.8s | 8/1 | C（顺序依赖假红，round-04 同位同文） |
| 3 | test-notes.ps1 | 0 | 1.5s | 8/0 | — |
| 4 | _test-boundary.ps1 | 0 | 2.6s | 4/0 | — |
| 5 | verify-portable.mjs | 0 | 3.8s | 16/0 | — |
| 6 | verify-fresh-start.mjs | 0 | 66.2s | 9/0 | — |
| 7 | qa-release-data-preservation | 1 | 123.9s | 30/1 | B：QA-04-release-006（+003 观测） |
| 8 | **qa-release-desktop-phase-machine（新）** | **0** | 9.4s | **33/0** | — |
| 9 | qa-release-encoding-redline | 1 | 0.3s | 5/1 | B：QA-04-release-007 **仍红·重新归因** |
| 10 | qa-release-installer-data | 1 | 0.1s | 11/2 | B：QA-04-release-008/009 |
| 11 | qa-release-package-boundary-scan | 0 | 5.3s | 24/0 | — |
| 12 | qa-release-pack-boundary | 0 | 11.9s | 28/0 | — |
| 13 | qa-release-phase-machine | 0 | 19.2s | 14/0 | — |
| 14 | qa-release-port-matrix | 1 | 365.1s | 20/1 | B：QA-04-release-004 家族 |
| 15 | qa-release-publish-gate | 1 | 382.9s | 29/1 | B：QA-04-release-005 家族；**006/010 观测见⑤** |
| 16 | qa-release-r01-selfcheck-diag | 0 | 183.0s | 26/0 | — |
| 17 | qa-release-r02-update-chain | 0 | 620.7s | 31/0 | —（被克隆拖慢，见⑤） |
| 18 | qa-release-r03-r04-guards | 0 | 13.8s | 14/0 | — |
| 19 | qa-release-r05-publish-defects | 1 | 69.9s | 12/4 | B：QA-04-release-004×2 + 005×2 |
| 20 | qa-release-r06-r07-r10-boundary | 1 | 5.4s | 35/2 | B：QA-04-release-008 + 009 |
| 21 | qa-release-r09-fault-matrix | 0 | 395.4s | 44/0 | — |
| 22 | qa-release-r11-update-state | 0 | 140.5s | 14/0 | — |
| 23 | qa-release-reproducible | 0 | 10.0s | 8/0 | — |
| 24 | qa-release-scale-constants | 0 | 0.2s | 3/0 | — |
| 25 | qa-release-selfcheck-diagnosis | 1 | 434.5s | 57/2 | B：QA-04-release-006 前置（purity） |
| 26 | qa-release-update-selfcheck-ok | 1 | 201.4s | 15/5 | B：QA-04-release-006 五连锁 |
| 27 | qa-release-version-ssot | 0 | 0.1s | 26/0 | — |

合计 **562 断言：542 通过 / 20 失败**。最长单脚本 620.7s（r02-update-chain）＜ 1800s 预算，无超时。

## ③ 缺陷清单

### 新缺陷（A 类，全格式）

#### QA-05-release-001 [P2] 带自检的覆盖安装被回退时，自检**未产出任何步骤日志**，update-log 的 selfCheck 映射全为 `not-applicable` ⇒ 失败步骤不可定位（★R-01 诊断留存在此路径缺失）

- **泳道**：release
- **发现脚本**：`qa-release-data-preservation` 场景 A2（唯一失败断言「(A2) 带自检的覆盖安装应能提交 — code=1 自检失败被回退」的伴生证据）
- **复现步骤**：A2 = 对沙箱安装目录跑 apply-update（带自检，`C5_TIMEOUT_MS=90000`），安装目录内容根 `.lake` 缺 mathlib ⇒ 自检拉起的服务端在 01:42:25 触发联网克隆（见⑤）⇒ 自检在**第一个步骤日志落盘前**中断 ⇒ 回退。
- **期望**：即使自检中断，也应能从安装目录读出「死在哪一步」（★R-01 的口径：失败步骤的 stdout/stderr 与退出码可读）。
- **实际**：`install-a2/.update-state/logs/20261026T014222/` 内**只有 server.out/err.log，无 1-purity.log 等任何步骤日志、无 summary.json**；update-log 的 selfCheck 记为 `{"purity":"not-applicable",...}` 全 not-applicable（对照：update-selfcheck-ok 场景里 purity 能如实记 `fail`，说明「能跑完 purity」的路径诊断正常，**中断路径**的诊断是空白）。
- **根因（初判）**：自检服务端启动后、步骤 1 执行前即被克隆拖死/超时杀死；selfcheck.ps1 的步骤日志以「步骤完成」为写盘前提，中断 ⇒ 什么都不留；apply-update 对「无 summary」记全 not-applicable，与「步骤确实没跑」无法区分「跑了但没留下」。
- **修复方向**：① selfcheck 每步**先写占位日志**（步骤名+开始时间）再执行；② apply-update 对「自检未产出 summary」记 `interrupted`（而非全 not-applicable）并在 update-log 带 reason。
- **防回归断言（待建）**：构造 `.lake` 半克隆态跑 A2，断言 update-log.selfCheck ≠ 全 not-applicable 或至少存在带原因的中断标记。
- **证据**：`evidence/data-preservation.json`（A2.exitCode=1、dataDiff 空、**selfCheckFailReason=""**——中断路径连失败原因都没留下）；`install-a2/.update-state/logs/20261026T014222/` 目录清单为执行 agent 现场观测（该 work 子目录已按磁盘纪律清理，不可复查）；**对照面在盘可查**：`work/update-selfcheck-ok/update-selfcheck-ok/.update-state/logs/20261026T022859/` 含 `1-purity.log + summary.json`，update-log 如实记 `"purity":"fail"` ⇒ 佐证「能跑完 purity 的路径诊断正常、中断路径诊断空白」的对比成立。

### 已知缺陷复现映射（B 类）

| 脚本（失败数） | 断言原文（摘要） | 映射 | round-04 → round-05 |
|---|---|---|---|
| r05-publish-defects（4） | ①「不得在打包源留 server/data」残留 5 项 learners；②「不得改写源内 out.log/err.log」；③「publish 不得把 5175 单端口写死」实测硬编码 `$port=5175`+`Get-NetTCPConnection`；④「无关进程占 5175 时不判端口不可用」实测 `ok=false 端口 5175 已被占用…` | **QA-04-release-004**（③④）+ **QA-04-release-005**（①②） | 4 红 → 4 红（断言级 1:1） |
| installer-data（2）+ r06-r07-r10-boundary（2） | 「同长度即跳过，不区分数据目录」（CourseAppInstaller.cs:363）；「卸载无条件递归删除安装目录（含 payload/user-data）」 | **QA-04-release-008** + **QA-04-release-009**（DEFERRED/U-010） | 4 红 → 4 红（同根合并口径不变） |
| update-selfcheck-ok（5） | exit=1 / result=rolled-back / phase=rolled-back / `{"purity":"fail",...}` / VERSION 未推进 | **QA-04-release-006** 五连锁（单一根因 purity） | 5 红 → 5 红 |
| selfcheck-diagnosis（2） | ★R-10 前置：`1-purity exit=1，检出 188 处内部术语泄漏`；基线只产出 1 份步骤日志 | **QA-04-release-006** 前置（根因同 QA-04-content-005 的 188 处，跨泳道数字一致） | 2 红 → 2 红 |
| port-matrix（1） | ★R-04「publish 在 5175 被无关进程占用时不判『断言端口不可用』」 | **QA-04-release-004** 家族 | 1 红 → 1 红 |
| publish-gate（1） | ○R-06「publish 的端到端回归不得改写打包源目录内既有日志（out.log/err.log）」 | **QA-04-release-005** 家族 | 1 红 → 1 红 |
| data-preservation（1） | (A2) 带自检的覆盖安装被回退（`code=1 自检失败被回退`；A2.exitCode=1、selfCheckFailReason=""） | 表象同 **QA-04-release-006** 家族（同为「自检失败⇒回退」），但本轮 dissect 显示 A2 走的是**中断路径**（QA-04-release-003 联网克隆拖死自检 ⇒ 无步骤日志 ⇒ QA-05-release-001）——与 update-selfcheck-ok 的 purity 路径（能跑完、如实记 fail）是**两条不同的回退成因**；断言文本无法区分二者，修复 003/001 后 A2 应转绿，届时若仍红才归 006/purity | 1 红 → 1 红 |
| test-env（1） | ⑤「包内不含更新与发布工具 — **缺少发行目录**」 | **C 类（测试顺序依赖型假红，非产品缺陷）**（round-04 同位同文失败，rounds.md 有载）：`test-env.ps1:97/112` 的⑤要求 `<工位>/build/stage` 存在，但按回归计划序 test-env 第 2 个就跑（01:40:41），而 stage 直到 02:28:44 才被 selfcheck-diagnosis 的打包步骤创建（本轮时间线已复核）⇒ 恒红。修复需改 `tools/update/test-env.ps1`（stage 缺失时跳过⑤并注明先行条件）或调整计划序，两者都在本轮禁改清单 ⇒ 仅登记（建议给该假红正式编号） | 1 红 → 1 红 |
| encoding-redline（1） | 「扫描面内文件全部可读」— `Channal_5_Windows/web/dist/assets/index-ByekFclE.js` | **QA-04-release-007 仍红（重新归因，见⑤-1）** | 1 红 → 1 红 |

**QA-04-release-010 复现（本轮实测补强）**：publish-gate 运行期间（01:52:35）`publish.ps1` 起的 `node index.js` 常驻**泳道端口 6225**（继承 Invoke-LaneScript 的 PORT 环境变量），并带起 **2 个 lean --server worker（合计 ≈6.1 GB 工作集）**；泳道汇总打印完、后台任务正常 exit 1（本轮输出重定向到文件而非管道，故入口未挂住），但**服务本身残留**。已按纪律 `taskkill /PID 31480 /T /F` 回收整树（8 进程），回收后端口 6225 无监听、lean 归零、空闲内存 8.8→12.8 GB。与 round-04（当时残留于 6215）同模式；且再次印证 QA-04-formal-002 的连带结论：绕过 Start-LaneServer 的路径会拿到 **2 个** worker。

## ④ BLOCKED

无。内存红线最低点 **6.9 GB 空闲**（>2 GB）；无脚本超时（最长 620.7s < 1800s）；无 >25 min 卡死克隆（见下）。

## ⑤ 结论

### 1. encoding-redline 转绿验证：**未转绿，且 round-04 的「泳道副本陈旧」归因不成立**

- 工位已重建（round-05 全新复制），`qa-release-encoding-redline` 仍红，失败文件与 round-04 **完全相同**：`Channal_5_Windows/web/dist/assets/index-ByekFclE.js`。
- **决定性证据**：该脚本扫描面是 `git ls-files`（cwd=**仓库根**）∪ 未忽略未跟踪——**根本不读工位副本**，重建工位不可能影响它。仓库工作树处于「前端重建未提交」状态：
  ```
  git status:  D Channal_5_Windows/web/dist/assets/index-ByekFclE.js   （已跟踪但磁盘已删）
               ?? Channal_5_Windows/web/dist/assets/index-bL5DuIF6.js  （新资产，未跟踪）
               M  Channal_5_Windows/web/dist/index.html                 （已改指新资产）
  ```
  ⇒ 任何「git 索引 ∪ 未跟踪」扫描都会看到幽灵文件（索引有、磁盘无）⇒ 记为「不可读」。
- **处置建议**：QA-04-release-007 的修复方案应更正为「**提交前端重建**（git add 新资产 + git rm 旧资产）或恢复工作树与索引一致」；rounds.md 里「web/dist 未入库 ⇒ 仓库卫生问题」的表述才是正确方向。此修复涉及产品目录与 git 操作，超出本泳道写权限，本轮未动。其余 5 项编码断言全绿（61 个 .ps1 单 BOM 合规）。

### 2. QA-04-release-003 联网克隆观测：**复现，且影响面比 round-04 认知更宽**

本轮在泳道运行期间观测到 **5 次联网克隆事件**（均为 `git clone https://github.com/leanprover-community/...`，全部被各步骤 90–120s 超时杀死，**无一超过 25 分钟**，未触发 BLOCKED）：

| # | 开始(本地) | 克隆对象 | 目标（均在 `work/` 沙箱内） | 触发脚本 | 结果 |
|---|---|---|---|---|---|
| 1 | 01:42:25 | mathlib4 | data-preservation/install-a2/…/.lake/packages/mathlib | data-preservation A2 | ~94 MB 部分克隆后被杀 |
| 2 | 01:48:59 | mathlib4 | port-matrix-rollback/…/.lake/packages/mathlib | port-matrix | 被杀 |
| 3 | 02:05:49 | **batteries** | r02-update-chain/r02-c/…/.lake/packages/batteries | r02-update-chain | 被杀（r02 work 目录累计 1468 MB） |
| 4 | 02:13 前后 | （4 git 进程） | r09-fault-matrix 场景目录 | r09-fault-matrix | 被杀 |
| 5 | 02:27 前后 | （4 git 进程） | selfcheck-diagnosis 场景目录 | selfcheck-diagnosis | 被杀 |

- **新认识 ①**：不止 `selfcheck-diagnosis`——**data-preservation、port-matrix、r02-update-chain、r09-fault-matrix** 都会触发（凡「带自检/判卷」的用例在 `.lake` 缺 mathlib 时均中招）。
  收尾核验补强：`work/` 现存 6 处 `…/.lake/packages/mathlib` **空壳残留**（仅目录骨架 + 空 `.git/{hooks,info,logs,objects,refs}`，0 文件、无 config/HEAD——克隆被秒杀或载荷只保留骨架），创建时间分别落在 port-matrix-rollback（01:48:59）、r01-selfcheck-diag（01:57:37 / 01:59:06）、r11-update-state（02:19:12）、update-selfcheck-ok（02:29:01 / 02:30:32）——与上表事件 2 吻合，且说明 **r01、r11、update-selfcheck-ok 也发生过同类尝试**（比 5 事件表更宽）。
- **新认识 ②**：克隆是**依赖级联**（mathlib4 之后 lake 还要拉 batteries 等），不是单包。
- **耗时对比**：selfcheck-diagnosis 本轮 **434.5s**（round-04 >20 min）——不是问题好转，而是克隆被步骤超时**提前杀死**（死于 90–120s 而非跑完）；被杀的部分克隆仍实打实占磁盘（work/ 一度 **2 159 MB**，其中 r02 一项 1 468 MB）。
- 离线性破坏、磁盘浪费与「Mathlib.olean 就位判定」缺失的结论与 defects.md 一致；建议下轮落地其「待建断言」（见⑥-2）。

### 3. 总体结论

- 泳道回归 **17/27 通过**；10 个失败脚本与 round-04 **逐一相同**、失败断言数完全一致（r05-publish-defects 4、update-selfcheck-ok 5、selfcheck-diagnosis 2、installer-data 2、r06-r07-r10 2、其余各 1；已逐条对照 04 泳道 results.jsonl 与 .err.log 核验，5 份 .err.log 失败原文逐字节一致）⇒ 5 条 OPEN（004/005/006/007/008）+ 1 条 DEFERRED（009/U-010）**零恶化、零修复**，属预期复现（B）。
- 新增脚本 `qa-release-desktop-phase-machine` 33/33 全绿：桌面更新链路（第二套 12 阶段机）的阶段单调性、两套阶段机的调用点一致性、`E_VERSION_CONFLICT` 降级语义（拒绝零变化 / -Force 放行）、幂等（repeat 不重建副本）——**当前实现全部正确**，该盲区已闭合。
- 新发现 1 条（QA-05-release-001，P2，诊断留存在「自检中断」路径缺失）。
- 测试基建侧完成 1 项关键适配（执行策略 Restricted，见⑦），否则本轮 release 泳道将出现**大面积假红**（所有 runPs 用例）。

## ⑥ 下一轮新思路

1. **QA-05-release-001 哨兵**：构造 `.lake` 半克隆态（只放 mathlib 的空 `.git` 元数据）跑 A2 场景，断言自检中断时 update-log 的 selfCheck **不得**全 not-applicable（应带 interrupted+reason），且 `.update-state/logs` 至少留有步骤占位日志。
2. **QA-04-release-003 防回归断言落地**（defects.md 待建项）：隔离副本 + `LAKE_NO_FETCH`/断网代理下跑 selfcheck，断言**零 git clone 子进程**；修复后断言「mathlib 缺失 ⇒ 5-judge 报『跳过原因』」。
3. **test-env 顺序依赖**：推动把⑤改为「stage 不存在 ⇒ skip+注明先行条件」，或把 test-env 排到任一 pack 产出之后（harness 侧决策；建议给该假红登记正式编号）。
4. **仓库卫生前置自检**：回归入口加一条「git 索引与工作树一致（无 tracked-but-deleted）」检查，把 encoding-redline 类幽灵文件失败在入口就归因为「副本/索引陈旧」。
5. **publish 残留服务的自动回收**（QA-04-release-010）：在 `qa-release-publish-gate` 内补与 port-matrix 同款的 `killWsServers()`（按「本次拉起者 ∪ 泳道 data 目录」精确回收），并在回归入口汇总后主动探测泳道端口的遗留监听。

## ⑦ 断言口径修正（C 类，本轮测试侧改动）

1. **执行策略适配（非断言口径变化，是调用方式修正）**：本机 PowerShell 执行策略已变为 **Restricted**（Get-ExecutionPolicy -List 全作用域 Undefined；round-04 时未设防可直接 `& 'x.ps1'`）。不带 `-ExecutionPolicy Bypass` 时一切 `& 'x.ps1'` 抛 `PSSecurityException: UnauthorizedAccess` ⇒ release 泳道全部 runPs 用例将连环假红。已修 6 处（均在可写区 `tools/qa/lanes/release/**`，并同步工位 tests/）：
   - `_relutil.mjs` `execPs`（覆盖全部 runPs/runPsInline 调用方）；
   - `qa-release-phase-machine.mjs`（apply-update 黑盒腿）、`qa-release-publish-gate.mjs`（runPublish + verify-e2e 两处）、`qa-release-r05-publish-defects.mjs`（verify-e2e + runPublish 两处）的直连 `spawn('powershell', …)`。
   与回归入口（run-regression.ps1 / Invoke-LaneScript.ps1）调用 ps1 的既有方式一致；产品侧脚本（desktop-update/test-* 等）内部本就带 Bypass，未动产品。
2. **新脚本防御性读取**：`qa-release-desktop-phase-machine.mjs` 对 `update-log.jsonl` 读取加存在性守卫（Force 路径失败时不再崩溃，失败可归档为断言红而非脚本崩）。
3. **台账提取口径缺陷（登记不改——`Invoke-LaneScript.ps1` 在禁改清单）**：authoritative 汇总分支下 `failedCount` 取自权威汇总行，但 `failedAssertions` 仍取自行首 `FAIL|失败` 前缀 grep（`Invoke-LaneScript.ps1:147` 采集、`:152` 填充）⇒ test-notes 的 results.jsonl 条目出现 **failedCount=0 却带 2 条 failedAssertions** 的自相矛盾——那 2 条是负向 fixture 的**预期检出回显**（notes 校验器对 dirty.md / path.md 的拦截输出，对应断言「内部术语被拦截」「内部路径表述被拦截」本身是 PASS）。建议：authoritative 分支下 `failedAssertions` 仅在 `failedCount>0` 时采集，或让断言器输出结构化清单。影响面：仅台账展示字段，不影响 exitCode 与汇总计数（本轮 27 条中仅此一条受染）。
4. 未发生任何断言放宽/收紧；10 个失败断言的口径与 round-04 完全一致（可比性保持）。

---

### 附：清理确认（纪律 4）

- **进程**：杀掉 publish 残留树 `taskkill /PID 31480 /T /F`（node×1 + lean --server×2 + lean worker×2 + 子进程×3，共 8 个）；清理后 `git/lean/lake` 进程 0、引用泳道路径的 node 进程 0。
- **端口**：5175..5194 与 6225 无任何监听（杀树后复核）。
- **磁盘**：`work/` 从峰值 2 159 MB 清至 **261 MB**（分块删除 5 个大目录：r02-update-chain 1468 / selfcheck-diagnosis 121 / r09-fault-matrix 121 / r05-publish-defects 97 / data-preservation 94 MB，均 <15s/块）。
- **台账**：results.jsonl 恰 27 条（每脚本一条最终轮）；未做任何 git 操作；未改 `Channal_5_Windows/**`、`Channal_3_Content/**`、`tools/update/**`、`winapp_build/**`、`release/**`、`Dist_*` 与既有台账 md。

### 附 2：收尾 agent 现场复核（定稿时点）

- **work/ 体积**：实测 **261.0 MB**（最大子目录 r11-update-state 48.1 MB）＜ 500 MB 红线 ⇒ 无需再删。
- **残留进程**：Win32_Process 全量扫描 `node/git/lean/lake`，引用 `qa-harness` 路径的进程 **0 个**。
- **端口**：`Get-NetTCPConnection -State Listen` 于 5175..5194 与 6225 **无监听**。
- **results.jsonl**：恰 **27 条**、脚本名无重复；`results.dev-iterations.jsonl` 不存在（收尾会话零补跑——10 红的证据链已完整，无需复跑；遵守「新终轮覆盖旧条目」纪律而未触发）。
- **泳道 data/ 最后写入**：01:40:50（verify-portable 期间）——回归结束后无任何进程再写泳道数据 ⇒ QA-04-release-010 的「拖住入口」本轮未复现（输出重定向到文件而非管道；服务残留本身已当场观测并回收，见③）。
- **禁改清单**：`git status` 确认本轮全部改动仅 `tools/qa/lanes/release/**`（该目录整体 untracked）+ `tmp/qa-harness/05/release/**` + 本报告文件。
