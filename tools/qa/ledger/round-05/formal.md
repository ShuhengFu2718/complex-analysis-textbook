# Round-05 · formal 泳道报告

- 执行日期：2026-10-26（01:30–06:10 本机时间）
- 泳道：formal ｜ 端口 6222 ｜ 工位 `tmp/qa-harness/05/formal/` ｜ Lean worker=1
- 结论速览：**24 个脚本，21 通过 / 3 失败**；round-04 三项修复（formal-004/005/007）**全部复验转绿**；QA-01-comp-001 保持 VERIFIED；**新增 1 条产品缺陷 QA-05-formal-001**（降级路径超时清理：lean 孤儿 + 请求悬挂）；QA-04-formal-002 本场**5 次现场复现**（最高 **21.6 GB**，超历史记录 15–18 GB）；QA-04-formal-006 的「依赖错误被 olean 读失败掩盖」在确定性离线构造下**未复现**（哨兵已建，实测绿）。

---

## ① 覆盖范围与测试点

本轮在既有 22 个 formal 脚本基础上，**落地 2 个待建哨兵**并全量回归：

| 新哨兵 | 覆盖缺陷 | 测试点 | 结果 |
|---|---|---|---|
| `qa-formal-worker-memory.mjs`（新建） | QA-04-formal-002（防回归） | 1 worker 服务上 3 波 × 8 路并发判卷（互不相同平凡证明，绕开结果缓存），每 2 s 采样泳道服务进程树内全部 lean 工作集 + 空闲内存 + commit charge；断言 ① 峰值 ≤6144 MB ② 突发后 30 s 回落 ≤5120 MB ③ 无 ≥2 个并存 `lean --server`（重启放大）④ 24 路判卷全对 ⑤ 无游离 lean；自保：起跑空闲 <3 GB 记 BLOCKED、突发中 <2 GB 中止波次 | **9/9 绿**（峰值 3563 MB，maxServers=1） |
| `qa-formal-degrade-diagnosis.mjs`（新建） | QA-04-formal-006 | 在 `work/` 建零拷贝沙箱（内容根联接 + `02_形式化实现` 实体小文件 + packages 联接、Cli 实体副本 0.1 MB），起 `C5_LEAN_WORKERS=0` 临时实例（端口 6227）；对照段证明沙箱忠实（判卷 ok=true）→ 删沙箱 Cli 的 `.git` 触发 `lake env` 依赖校验本地失败 → 断言判卷失败输出**含依赖关键字**（URL has changed/git/依赖/…）或不以「failed to read file …olean」为独占诊断；SHA256 对拍证明共享内容根改前=改后 | **11/11 绿**（依赖错误自暴露，006 未复现） |

既有 22 脚本的覆盖面不变（判卷语义 / 诊断子类型对拍 / 降级链三态 / 缓存边界与一致性 / 并发超时 / 工作池生命周期与自愈 / 时延矩阵 / 关卡判卷 / 路径脱敏 / r3 系列 / 未完成逃逸 / review 隔离）。

## ② 执行明细表

执行分三段：**第一段全量**（外部基础设施在 t+67 min 杀掉后台任务，已完成 14 脚本）→ **第二段 `-Only` 续跑**剩余 10 脚本 → **第三段**对 3 个失败脚本定位归因后复跑（`latency-matrix` 放宽 `-TimeoutSeconds 3600`；`worker-lifecycle` 修两处口径后复跑）。下表为**最终轮**结果（`results.jsonl` 已去重，每脚本只留最终轮）：

| # | 脚本 | 结果 | 断言 | 用时 | 备注 |
|---|---|---|---|---|---|
| 1 | verify-judge | ✅ | 8/0 | 20 s | |
| 2 | verify-quiz-full | ❌ | 506/1 | 105 s | 唯一失败 = ch03-ml-est-01 `simp`（**已知 QA-04-content-007**） |
| 3 | verify-compile-parity | ✅ | 12/0 | 273 s | 脚本内自建池默认 **2 worker**（002 连带，见④B-2） |
| 4 | verify-compile-concurrency | ✅ | 1/0 | 11 s | |
| 5 | qa-formal-cache-boundary | ✅ | 12/0 | 145 s | |
| 6 | qa-formal-cache-parity | ✅ | 26/0 | 169 s | |
| 7 | qa-formal-candidate-scan | ✅ | 7/0 | 53 s | |
| 8 | qa-formal-concurrency-timeout | ❌ | 18/2 | 671 s | 1 条=**新缺陷 QA-05-formal-001**（产品）；1 条=环境前置（D，我在复跑起点杀 21.6 GB worker 的连坐） |
| 9 | qa-formal-degrade-chain | ✅ | 18/0 | 71 s | **QA-04-formal-004/005 复验通过**（三态 reason 全对 + 恢复含 ready 判据） |
| 10 | qa-formal-degrade-diagnosis | ✅ | 11/0 | 39 s | **新建**（QA-04-formal-006 哨兵） |
| 11 | qa-formal-diag-subtypes | ✅ | 87/0 | 408 s | **QA-04-formal-007 复验通过**（round-04 为 85/2） |
| 12 | qa-formal-fairness-progress | ✅ | 16/0 | 3 s | |
| 13 | qa-formal-incomplete-escape | ✅ | 29/0 | 2 s | |
| 14 | qa-formal-judge-semantics | ✅ | 41/0 | 23 s | **QA-01-comp-001 保持 VERIFIED**（sorry/admit/sorryAx/fills 四路径全绿） |
| 15 | qa-formal-latency-matrix | ✅ | 49/0 | 1952 s | 首跑 1800 s 超时（D，38/0 无断言失败）→ 3600 s 复跑全绿 |
| 16 | qa-formal-level-fills | ❌ | 41/3 | 53 s | 3 条全部 = ch03-ml-est-01 `simp`（**已知 QA-04-content-007**） |
| 17 | qa-formal-path-redaction | ✅ | 29/0 | 156 s | |
| 18 | qa-formal-r3-candidate-gate | ✅ | 9/0 | 57 s | |
| 19 | qa-formal-r3-incomplete-escape | ✅ | 42/0 | 2 s | |
| 20 | qa-formal-r3-subtype-enum | ✅ | 148/0 | 575 s | |
| 21 | qa-formal-review-isolation | ✅ | 36/0 | 0.5 s | |
| 22 | qa-formal-worker-lifecycle | ✅ | 23/0 | 243 s | 首跑 18/4 → 修 M-04（C）+ 校准 M-03 预算（C）后复跑全绿 |
| 23 | qa-formal-worker-memory | ✅ | 9/0 | 39 s | **新建**（QA-04-formal-002 哨兵） |
| 24 | qa-formal-worker-selfheal | ✅ | 17/0 | 193 s | round-04 从未真正跑过（exit=2），本轮首跑即绿 |

**汇总：24 脚本 ｜ 21 PASS / 3 FAIL**。3 个 FAIL 的归因：2 条已知缺陷复现（content-007 出现在 quiz-full 与 level-fills 两个脚本）+ 1 条新缺陷（QA-05-formal-001）+ 1 条环境连坐（concurrency-timeout 的环境前置断言）。

## ③ 缺陷清单

### A. 新产品缺陷

#### QA-05-formal-001 [P1] 降级路径编译超时只杀 `lake` 不杀 `lean` 孙进程 ⇒ 孤儿 lean 常驻 + 判卷请求悬挂 ≥300 s（客户端拿到网络错误而非 504）

- **泳道**：formal
- **复现步骤**：
  1. 起 `C5_LEAN_WORKERS=0` 实例（降级路径 `lake env lean`）
  2. `POST /api/judge`，体为 300 条病态声明（`set_option maxHeartbeats 0` + 300 × `example : Nat.factorial 30000 = 0 := by rfl -- i`）
  3. 观察响应与进程表
- **期望**：120 s 服务端超时生效——请求以 504（或 ok=false）返回；`lean` 编译子进程被一并终止；无孤儿
- **实际**（复现脚本 `tmp/qa-harness/05/formal/work/_probe_legacy_crash.mjs` 实测，node fetch 客户端）：
  ```
  judge wall=306456ms result={"fetchError":"fetch failed","cause":"UND_ERR_HEADERS_TIMEOUT"}
  instance exitCode after judge = null（实例活着，后续 /api/health 正常）
  orphans: lean.exe ws=3341MB（父 lake 已退出，仍在 elaboration）
  ```
  即：**请求挂起 306 s 后被客户端 300 s 头超时掐断**（学习者拿到「网络错误」，不是判卷结论）；孤儿 lean 以 3.3–4.1 GB 工作集继续烧 CPU 编译病态文件，不自行退出；scratch `.lean` 文件残留在 `data/judge/`（`finish()` 从未执行 ⇒ 清理代码也没跑）
- **根因**：`Channal_5_Windows/server/compile.js:385`（runLegacy）
  ```js
  const timer = setTimeout(() => child.kill(), COMPILE_TIMEOUT_MS);   // child = lake
  ...
  child.on('close', exitCode => { ...finish... });
  ```
  Windows 上 node 的 `child.kill()` 只终止**直接子进程 lake**；`lean`（lake 的子进程）存活，且它**继承了 lake 的 stdio 管道** ⇒ lake 死了但管道没关 ⇒ `close` 事件要等 lean 自己退出才触发 ⇒ `finish()` 悬置，请求永不返回。对照：**工作池路径**同样的病态代码给 `504 {"error":"编译超时…"}` 且 worker 干净重启（本轮 `qa-formal-concurrency-timeout` 的池路径断言全过）——缺陷特定于降级路径
- **三次独立佐证**：① 第一段回归中 `qa-formal-concurrency-timeout` 降级对照段同报 `fetch failed`，并遗留孤儿 lean（pid 20844，3.8 GB，父链已死）；② 复跑同段再次同报并遗留孤儿（pid 8000，4.1 GB）；③ 上述隔离 probe
- **建议修复**：
  1. 超时回调改杀进程树：`spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'])`（Windows）；POSIX 用进程组
  2. 且**不依赖 close 事件**：杀完直接 `finish({ ok:false, output: '判卷超时…' })`
  3. 兜底：杀树后再 `fs.rmSync(file, {force:true})`（此时文件不再被 lean 占用）
- **关联**：孤儿 lean 是 QA-04-formal-002 家族内存压力的一个**持续泄漏源**（每次触发常驻泄漏 3–4 GB 直到人工清理）；也解释了 round-04 观察到的「降级实例遗留 lean」现象
- **防回归断言**：`qa-formal-concurrency-timeout` 的「降级对照 / 120s 超时上限必须生效」「墙钟应接近 120s 上限」两条（本条修好后应转绿；当前它们被外层 catch 的「脚本执行未抛出异常 — fetch failed」FAIL 覆盖）

### B. 已知缺陷复现（映射既有 ID）

1. **QA-04-formal-002 [P0]（worker 内存无界）——本轮 5 次现场复现，监控曲线见 ⑤**：
   - 尖峰序列（泳道服务 worker 单进程工作集）：**21.6 GB**（复跑起点，并发病态判卷）、**19.6 GB**（第一段 t+19 min，cache-parity/candidate-scan 后）、**16.0 GB**、**15.0 GB**、**14.5 GB**（latency-matrix / 判卷密集段）
   - 触发画像（本轮新证据）：**病态/重 elaboration 的连续或并发编译**使 LSP 会话状态膨胀；**平凡证明的 8 路并发突发**内存平稳（哨兵实测峰值 3.56 GB）⇒ 修复方案的靶点可以收窄到「重编译后的会话状态回收 / worker 内存上限」，而非一般性并发
   - 19.6 GB 尖峰时整机 commit 达 **99%**（QA-04-formal-001 的触发区）——两缺陷的联动被再次实证
2. **QA-04-formal-002 连带（`resolveWorkerCount()` 未配置默认 2）**：`verify-compile-parity` 在脚本进程内 `initCompiler()` 自建池，回归注入的环境变量**不含 `C5_LEAN_WORKERS`** ⇒ 默认起 **2 个 worker**（实测该脚本进程下并起两个 `lean --server`，叠 ~7 GB）。建议 harness 侧：`Invoke-LaneScript.ps1` 注入 `C5_LEAN_WORKERS`，或 parity 脚本显式 `C5_LEAN_WORKERS=1`
3. **QA-04-content-007（ch03-ml-est-01 孔 2 候选 `simp` 不可编译）**：`verify-quiz-full` 1 条 + `qa-formal-level-fills` 3 条，报文一致（`simp made no progress`），与本泳道无关、内容侧待修
4. **QA-04-formal-006（依赖错误被 olean 读失败掩盖）——未复现（重要负结果）**：确定性离线构造（沙箱删 Cli `.git`）下，判卷失败输出**完整带出**依赖错误原文（`info: Cli: URL has changed…` + `fatal: 'origin' does not appear to be a git repository` + `error: external command 'git' exited with code 128`，路径已脱敏为 `<server>`）。原因有二：lake 4.34.1 对这类失败**硬中止**（不再继续跑 lean ⇒ 不产生 olean 噪声）；QA-04-formal-007 的 `formatOutputByOk` 修复把非空 raw 原样透传。**006 的「掩盖」面在本构造下不成立**；残留差距是输出为引擎英文原文（对学习者不友好，无「依赖解析失败」包装）——建议 006 转为「依赖错误的前置包装/翻译」需求或降级，由主 agent 裁决

### C. 测试脚本自身缺陷（本轮已修，断言口径修正记录见 ⑦）

- `qa-formal-worker-lifecycle` M-04 段结构性缺陷（详见 ⑦-1），已重写，复跑 4/4 绿
- `qa-formal-worker-lifecycle` M-03 fault① 恢复预算 30 s 贴线（详见 ⑦-2），已校准 45 s，复跑绿

### D. 环境失败

1. **第一段全量回归在 t+67 min 被基础设施外部 kill**（后台任务被系统终止，非内存原因；当时空闲 17.6 GB）。经 `-Only` 续跑完成，无数据损失
2. **`qa-formal-latency-matrix` 首跑 1800 s 超时**（exit=-1）：脚本含多个 120 s 病态用例，实测需要 ~1952 s；已跑断言 38/0 全绿、无产品失败。`-TimeoutSeconds 3600` 复跑 49/0 全绿。**harness 口径建议**：该脚本的预算应 ≥2400 s（1800 s 会稳定假红）
3. **`qa-formal-concurrency-timeout` 复跑的「环境前置：至少 1 个就绪 worker」失败**：我在复跑起点人工击杀 21.6 GB worker（自保），脚本启动时池仍在 `restarting:true` ⇒ 前置断言红。非产品问题
4. **回归中三次人工干预（自保，均已记录）**：杀 19.6 GB worker（commit 99% 时）、杀 21.6 GB worker（空闲 1.26 GB 时）、杀 17.85 GB latency-matrix CLI lean（空闲 1.0 GB 时）；另清理两个降级实例孤儿 lean（20844/3.8 GB、8000/4.1 GB）与 probe 孤儿（24284/3.3 GB）

## ④ BLOCKED

无。两个新哨兵均未触发 BLOCKED 路径（起跑空闲 ≥9.7 GB、突发中最低 16.8 GB）。整轮空闲物理内存最低瞬时 **1.0 GB**（latency-matrix 的 factorial 88470 基准用例）——未触发整条回归暂停（触发线 2 GB 的两个瞬时低点均在 60–90 s 内自行回升，未停跑），但已接近红线，下轮若并行泳道更多需要给 latency-matrix 单独让路。

## ⑤ 结论

### round-04 三项修复复验（全部通过）

| 缺陷 | 修复内容 | 复验载体 | 结果 |
|---|---|---|---|
| QA-04-formal-004 | `compilerStats()` 按 worker 存活实时算 mode/reason，暴露 `poolAlive/poolReady` | `qa-formal-degrade-chain` 态(c)（18/0）+ `qa-formal-worker-lifecycle` M-04 新前置/断言 | ✅ 池全死时 `/api/health` 如实报 `mode=legacy` + `reason=工作池不可用…` + `poolAlive=0/poolReady=0`；**恢复后 reason=null 也是正确行为**（lifecycle 修复后的断言双向确认） |
| QA-04-formal-005 | degrade-chain 态(b) fixture 去掉 `C5_LEAN_WORKERS=0` | `qa-formal-degrade-chain` 态(b) | ✅ `reason=未取得 LEAN_PATH…` 正确出现（三态全覆盖断言通过） |
| QA-04-formal-007 | `formatOutputByOk`：失败零输出不再谎称「编译通过」 | `qa-formal-diag-subtypes`（87/0，round-04 为 85/2） | ✅ 两条历史失败断言（set_option 用例降级诊断解析 + 两路径一致）转绿；20 个探针 × 双路径全对齐 |

另：QA-01-comp-001（sorry/admit 逃逸，VERIFIED）经 `qa-formal-judge-semantics` 41/0 保持绿。

### QA-04-formal-002 内存观测（本轮现场数据，监控曲线）

回归全程每 2–5 min 采样（空闲物理内存 / commit 占用 / 泳道 lean 工作集）：

| 时点 | 空闲 MB | commit% | 泳道 lean 树 | 事件 |
|---|---|---|---|---|
| t0 | 13471 | 41 | —（池冷启中） | 回归启动 |
| +5.5m | 5653 | 84 | worker 5.9 GB + parity 自建池 2×~3.5 GB | quiz-full 后 worker 涨至 5.9 GB（平台期） |
| +8m | 5423 | **92** | 同上 | 第一段压力峰（双池叠加） |
| +13m | 7383 | 60 | worker 5.9 GB | parity 结束释放 ~7 GB |
| +17.5m | 2609 | 86 | worker **15.0 GB** | 002 尖峰 #2 |
| +19m | 3401 | **99** | worker **19.6 GB** | 002 尖峰 #1；**人工击杀 worker** → 空闲 3.4→21.8 GB、commit 99→31% |
| +22m | 16552 | 46 | 新对 313+3238 MB | 产品自愈拉起新 worker ✓ |
| +43m | 5858 | 48 | worker **14.5 GB** | 002 尖峰 #3（latency-matrix LSP 段） |
| +45m | 9231 | 54 | 新对 3.5 GB + CLI lean 10.3 GB | 超时机制自动回收膨胀 worker ✓ |
| +56m | **1820** | 68 | CLI lean 11.3 GB | 瞬时低于 2 GB（60 s 内回升） |
| +67m | 17616 | 36 | — | 第一段被外部 kill |
| 续+4m | 10364 | 52 | worker 6.9 GB | 续跑（latency-matrix） |
| 续+3m* | 1258 | **99** | worker **21.6 GB** | **002 尖峰 #4（最高）**；并发病态判卷触发；人工击杀 → 空闲 22.5 GB |
| 续+35m | **1008** | 76 | CLI lean **17.9 GB** | latency-matrix factorial 88470 基准；人工击杀 → 空闲 17.7 GB |
| 续+41m | 21756 | 26 | —（池新鲜） | 全部回归结束 |

要点：① worker 膨胀后**只有两条回收路径**——120 s 编译超时自动重启，或人工击杀；空闲时无人回收（QA-04-formal-003 的「无健康检查」放大器角色实证）。② 平凡证明并发突发不涨（哨兵 3.56 GB），**重 elaboration 才涨**。③ 修复靶点建议：worker 工作集上限（超限自杀重启）+ 重编译后会话状态收缩（如周期性重启 worker）。

### 总体判断

- 判卷子系统的**正确性面（判卷语义、诊断对齐、降级三态、脱敏、缓存一致性）全绿**；round-04 修复无回退。
- 资源面仍是 P0 主战场：002 五连发 + 新缺陷 001（降级路径超时清理）互为放大器——001 的孤儿 lean 是可控的即时泄漏源，建议与 002 一并修（同一处进程治理）。
- 内容侧已知红（content-007）稳定复现 4 条，不新增。

## ⑥ 下一轮新思路

1. **QA-05-formal-001 修复后**：把「降级路径病态代码 ⇒ 120 s 内有结论（504/ok=false）+ 杀树无孤儿」做成独立哨兵（现由 concurrency-timeout 的降级对照段间接覆盖，修好后那两条断言自动转绿，但孤儿 lean 的「进程级」断言值得显式化：judge 返回后 5 s 内无 cmdline 含 data-degraded 实例路径的 lean 残留）。
2. **002 的定向加压哨兵**：本轮证明「重 elaboration 才膨胀」——建议给 worker-memory 哨兵加第二档：2–3 路**中等病态**（如 `Nat.factorial 2000` 级）并发 + 断言峰值 ≤6 GB，当前实现在 21.6 GB 前无任何护栏；同时给 `/api/health` 补 worker 实时内存字段（台账 002 修复方案第 3 条仍未做）。
3. **池路径与降级路径的超时语义对齐**：池路径 504 + 明确文案、降级路径挂起 300 s——修复后应在 degrade-diagnosis 哨兵里加一条「两路径超时行为一致」断言。
4. **harness**：`Invoke-LaneScript.ps1` 应注入 `C5_LEAN_WORKERS`（防脚本内自建池默认 2 worker）；`latency-matrix` 的回归预算单列 ≥2400 s；回归期间给 formal 泳道配一个旁路内存看门狗（空闲 <2 GB 自动暂停入口，替代本轮的人工盯守）。
5. **006 的残留面**：若主 agent 裁决保留 006，方向应改为「依赖错误的包装/翻译」（当前输出是引擎英文原文 + git 提示，学习者不可读）——可在 degrade-diagnosis 哨兵加「输出含『依赖』中文提示」的期望断言（当前必红，作为修复驱动）。

## ⑦ 断言口径修正（本轮对测试脚本自身的修正记录）

1. **`qa-formal-worker-lifecycle` M-04 段重写**：旧实现直接读 `/api/health` 断言「必须暴露降级原因」，但其前置段 ⑤（空闲 kill）**刚要求池恢复满编** ⇒ 到 M-04 时池是活的，`mode=lsp/reason=null` 是 QA-04-formal-004 修复后的**正确**行为 ⇒ 旧断言与 ⑤ 段互斥、**恒红（假红）**；且其 reason 探测列表（`degradedReason/fallbackReason/…` 7 个候选字段）是 004 修复前的旧口径。已重写为：先强杀全部 `lean --server` 建立确定性池耗尽前提（004 修复使 `poolAlive=0/mode=legacy` 即时可见），在降级时刻快照上断言 `reason` 含「工作池不可用」且 `poolAlive=0`，与 `qa-formal-degrade-chain` 态(c) 同口径。复跑 4/4 绿。
2. **`qa-formal-worker-lifecycle` M-03 fault① 恢复预算 30 s → 45 s**：冷启实测 ~22 s；⑤ 空闲 kill 路径恢复实测 ~18 s（30 s 预算稳定通过）；但编译超时路径两次实测 **30265/30222 ms**——120 s 病态 elaboration 刚被杀、OS 回收其 10–20 GB 工作集的余波把新 worker 冷启拖慢 ~8 s ⇒ 30 s 预算贴线产生**稳定假红**（恢复本身正常：`restarting:true` 持续推进、随后满编、模式翻回）。45 s = 22 s 冷启 + 超时余波 8 s + 抖动余量；若 45 s 仍超时才是产品级自愈缺陷。复跑绿（23/0）。
3. **`qa-formal-degrade-diagnosis` 的场景构造定型（负结果记录，防止后人重走弯路）**：任务书建议的「改 manifest URL 为无效值」在 lake 4.34.1 下**惰性**（`lake env` 直接信任 manifest，不做 URL 校验，exit=0 无输出）；「改包 `.git/config` remote URL」同样惰性；「删包目录 + 无效 URL」会触发**联网 clone**（依赖网络可达性，非离线确定）。定型方案：**删沙箱包副本的 `.git` 元数据** ⇒ `URL has changed` + git 本地失败，2 s 确定性、零联网、报文与 round-03 证据同族。已写进脚本头注释。
4. （过程修正，已闭环）degrade-diagnosis 沙箱构建清单曾漏 `lake-manifest.json`（lake env 会尝试再物化依赖拖死实例）、残留进程扫描需按可执行名过滤（否则会匹配扫描命令自身的 powershell）——均已修正并在脚本内注释。

---

## 附：环境与清理确认

- **端口**：6222（泳道）、6227（degrade-diagnosis 临时实例）均已释放；`Stop-LaneServer.ps1 -Round 05 -Lane formal` 兜底确认「本来就没有在跑」
- **进程**：formal 工位残留 node/lean/lake/git 进程 **0 个**；全部 lean/lake 清零
- **work/**：仅保留 `_probe_legacy_crash.mjs`（QA-05-formal-001 复现脚本，3.6 KB），总占用 <0.01 MB（限额 300 MB）
- **共享内容根**：`Channal_3_Content` 全程零修改（degrade-diagnosis 哨兵内建 SHA256 改前/改后对拍：root manifest / Cli manifest / Cli .git/config / mathlib lakefile 四点一致）
- **results.jsonl**：已去重至 24 条（每脚本仅最终轮）
- **禁止修改区**：`Channal_5_Windows/**`、`Channal_3_Content/**`、`tools/update/**`、`winapp_build/**`、`release/**`、台账总池与 `tools/qa/*.ps1` 均未触碰；本轮写入仅 `tools/qa/lanes/formal/{qa-formal-worker-memory,qa-formal-degrade-diagnosis,qa-formal-worker-lifecycle}.mjs`、`tmp/qa-harness/05/formal/**`、本报告
