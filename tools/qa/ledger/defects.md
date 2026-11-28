# 缺陷总池（唯一事实源）

> 状态机：`OPEN` → `FIXED` → `VERIFIED` → `CLOSED`
> 旁路：`DEFERRED`（转 [无法处理台账](unresolved.md)）/ `WONT_FIX`（判定为非缺陷，需记录理由）
> ID 规则：`QA-<round>-<lane>-<序号>`；跨泳道同根条目**合并为一条**并列出全部来源 ID，避免重复计数。
> 本文件由主 agent 汇总各泳道报告后写入；每条都指回泳道报告的详细证据。
> 本文件是**跨轮次累计**台账；单轮流水见 `rounds.md`。

## 统计

| 状态 | 数量 |
|---|---|
| OPEN | 27 |
| FIXED | 15 |
| VERIFIED | 20 |
| CLOSED | 1 |
| WONT_FIX | 0 |
| DEFERRED | 4 |
| **合计** | **67** |

> 级别分布（round-09 后）：P0 × 10 ｜ P1 × 44 ｜ P2 × 11 ｜ P3 × 2。
> - **round-09 新增 8 条**：`QA-09-release-001/002/003`（publish 端口回退 / EAP 中断 / verify-e2e 假绿，FIXED 待 release 组复核）＋ `QA-09-release-004`（就绪窗口预算，FIXED）＋ `QA-09-release-005/006`（第 ⑪ 项 zip 条目分隔符误判 / 端到端前不等端口释放，均 FIXED 并实测）＋ `QA-09-e2e-001`（FE-7 环境指引条死链，VERIFIED 15/0）＋ `QA-09-frontend-001`（purity 探针自相矛盾，OPEN）。
> - **CLOSED 1 条**：`QA-04-formal-001`（`olean.private` 读失败 ⇒ 根因是**`lake env` 依赖刷新失败**（被伪装成 olean 读失败）+ 整机 commit charge 98%）
> - **VERIFIED 19 条**：`QA-01-comp-001`（sorry/admit 逃逸，round-05 formal 复验 41/0 保持）＋ round-04 修复经 round-05 泳道复验 9 条（`QA-04-api-001/002/004/005`、`QA-04-formal-004/005/007`、`QA-04-frontend-001`、`QA-04-harness-010`）＋ round-05 当轮修复并当轮验证 9 条（`QA-05-api-001/002/003`、`QA-05-content-001`、`QA-05-formal-001`、`QA-05-e2e-001/002/003/004`）
> - **FIXED 9 条**：harness 7 条（`QA-04-harness-001/002/003/006/007/008/009`，round-04 逐条实跑验证）＋ `QA-05-frontend-001/002`（**源码已修、bundle 级验证被环境阻塞**：`useLiveReview.js` 已改，但本机 `npm run build` 因 esbuild %TEMP% 权限缺陷必败 ⇒ dist 无法重建 ⇒ 浏览器级哨兵仍测旧产物 ⇒ unresolved U-013）
> - **OPEN 26 条**：代码/测试类 6 条（`QA-04-formal-002/003/006`、`QA-04-api-003`、`QA-05-frontend-003`、`QA-05-release-001`）＋ 内容层/发布链路类 20 条（含 188 处内容违规族、载荷体积、更新链路自检族）
> - **DEFERRED 4 条**：`QA-04-content-001`（U-002）、`QA-04-release-009`（U-010）、`QA-04-release-007`（round-05 重新归因：主仓库索引/工作树分裂 ⇒ U-014）、`QA-04-content-006`（等效写法口径 ⇒ U-015）

## 合并规则（跨泳道同根）

| 合并条目 | 来源 | 合并理由 |
|---|---|---|
| `QA-01-comp-001` | formal-001 / formal-002 / formal-005 | `sorry` 与 `admit` 在 Lean 4 中同产出一条 `declaration uses 'sorry'` 警告，同一根因（`compile.js` 只看 severity=1） |
| `QA-01-api-003` | api-003 + e2e-002 + api-011 | 判卷输出与错误体**都**泄露服务端绝对路径，同一脱敏出口可覆盖 |
| `QA-01-api-004` | api-004 + e2e-003 | 未注册 `/api` 路由 → HTML 404 |
| `QA-01-api-010` | api-010 + release-001 | 同一处硬编码 `chapters?.length === 7`（api 泳道从本地版侧发现，release 泳道从更新链路侧发现，**双向印证**） |

---

## P0 缺陷（阻断验收 / 安全红线）

### QA-04-formal-002 [P0] 常驻 Lean worker 在**突发负载**下工作集峰值 15–18 GB ⇒ 挤爆整机 commit charge

- **状态**：OPEN（根因已从「单调泄漏」修正为「突发 + 重启放大」；round-05 又精化一轮，见下）
- **round-05 新证据（formal 泳道 + 新哨兵 `qa-formal-worker-memory`）**：5 次现场复现，单 worker 峰值 **21.6 / 19.6 / 16.0 / 15.0 / 14.5 GB**（超历史记录；19.6 GB 时整机 commit 99%）。**画像精化**：平凡证明 8 路并发完全平稳（哨兵实测峰值仅 3.56 GB）；膨胀只发生在**重 elaboration 的连续/并发编译**（如 verify-quiz-full 的 500+ 候选）⇒ 修复靶点可收窄为「重编译负载下的 worker 自监视重启 / 内存上限」。连带实证：`verify-compile-parity` 脚本自建池未注入 `C5_LEAN_WORKERS` 时默认起 2 worker（`resolveWorkerCount()` 按总内存算）⇒ 绕过 Start-LaneServer 的路径会多拿 worker。
- **泳道**：formal（发现）/ 全部泳道（受害）
- **首次发现**：round-04（2026-10-22）
- **⚠ 结论已被 formal 泳道 agent 修正（重要）**：主 agent 最初判定为「内存单调泄漏」，
  **该假设已被证伪** —— 串行 80 次判卷时 worker 内存**平稳在 3.3–4.8 GB**，不增长。
  ⇒ **不是泄漏**，而是**突发负载 + 超时后 worker 重启**共同造成的尖峰
- **复现步骤**：
  1. formal 泳道以 1 个 Lean worker 启动（`C5_LEAN_WORKERS=1`）
  2. 并发突发判卷（如 `verify-quiz-full.mjs` 对 500+ 候选逐个真实编译）+ 超时触发 worker 重启
  3. 观察 worker 常驻内存：
     ```
     Get-CimInstance Win32_Process -Filter "Name='lean.exe'" |
       Select-Object ProcessId,@{n='MB';e={[math]::Round($_.WorkingSetSize/1MB,0)}}
     ```
- **期望**：常驻工作池的内存占用应当**有界**（单 worker 约 2.3–3.3 GB）
- **实际**：峰值 **15–18 GB**（单个 worker 吃掉全机 **55%** 内存）
  ⇒ 整机 commit charge 被打满（limit 仅 **88.93 GB**）⇒ 新起的 `lake env lean` 映射 Mathlib olean 失败
  ⇒ 报 `failed to read file '…olean.private'`（**这正是 `QA-04-formal-001` 的成因**）
  ⇒ 主 agent 本轮实测到 worker 涨到 **15.3 GB**，不得不**强制杀掉**（保留 `lean --server` 让自愈逻辑拉起）
  ⇒ 空闲内存从 **0.6 GB** 恢复到 **19.3 GB**
- **根因（两个叠加）**：
  1. **突发**：worker 处理并发判卷请求时，Lean 环境的中间产物与 LSP 会话状态同时膨胀
  2. **重启放大**：超时后 `restartWorker` 起新 worker，**旧 worker 尚未退出** ⇒ 两个 worker 的工作集叠加
     ⇒ 这也是 `QA-04-harness-007`（孤儿 Lean 池）会白占 9–13 GB 的同一机制
- **修复方案**：
  1. **重启前先确认旧 worker 已退出**（或用 `SIGKILL` + 等待句柄释放），避免两个 worker 并存
  2. 给 worker 加**工作集上限**：超过阈值即主动重启（或用 job object 限制内存）
  3. `/api/health` 应暴露 worker 的**实时内存占用**，便于运行期发现尖峰
- **防回归断言**（**待建**）：`tools/qa/lanes/formal/qa-formal-worker-memory.mjs`
  —— 突发并发判卷后断言 worker 常驻内存不超阈值
- **连带缺陷**：`resolveWorkerCount()` 在**未显式设置** `C5_LEAN_WORKERS` 时，
  按总内存算出 `min(2, floor(GB/8))` ⇒ 本机得 **2 个 worker**（每个 3 GB）。
  任何**绕过** `Start-LaneServer.ps1` 直接起服务的路径都会拿到 2 个 worker
  （round-04 的 release 泳道就是这样多出 2 个 worker + 4.3 GB）。
  ⇒ 服务端应在**未显式配置**时更保守，或在日志里显著提示「当前 worker 数与内存占用」

### QA-04-formal-004 [P1] `/api/health` 在**所有 worker 都已死**时仍谎报 `mode=lsp` / `reason=null`

- **状态**：**VERIFIED**（round-05 formal 泳道：`qa-formal-degrade-chain` 态(c) 18/0 ＋ `qa-formal-worker-lifecycle` 新断言 M-04 双向确认——池死报 `legacy`+原因+`poolAlive=0`，恢复后 `reason=null` 正确翻转）
- **泳道**：formal
- **首次发现**：round-04（2026-10-22，formal 泳道 agent）
- **复现步骤**：
  1. 跑 `tools/qa/lanes/formal/qa-formal-degrade-chain.mjs` 的「态(c)」段：
     连续 `taskkill /F` 强杀本泳道所有 `lean --server`，持续 120 s，
     逼出 `scheduleRestart()` 的 3 次重启重试全部失败
  2. 读 `/api/health` 的 `compiler` 字段
- **期望**：池里唯一 worker 已是 `dead:true, ready:false` 时，
  `mode` 应报 `legacy`、`reason` 应报「工作池不可用，已降级为串行编译路径」
- **实际**：`mode=lsp`、`reason=null`，而 workers 里报的是
  `{"index":0,"ready":false,"busy":false,"dead":true,"restarting":false}`
  ⇒ **健康面谎报池状态** ⇒ 运维/门禁**无法从 `/api/health` 看出池已死**
- **根因**：`compile.js` 的 `compilerStats()` 只读 `mode` 变量；
  而 `mode` 只在「派发时发现池全死」的那一刻才由 `dispatch()` 翻成 `legacy`
  ⇒ **「池已死但还没到派发时刻」这个窗口里，`mode` 仍是 `lsp`**
- **影响**：① 运维误判（以为池健康）；② `qa-formal-degrade-chain` 的态(c) 断言恒红；
  ③ 与 `QA-04-formal-003`（worker 无健康检查）同源
- **修复方案**：`compilerStats()` 应**按 worker 实际存活情况**实时计算 `mode` 与 `reason`，
  而不是读一个可能滞后的变量
  - **已实现并验证**：`compile.js` 的 `compilerStats()` 增加
    - `poolDead = workers.length > 0 && 无存活 worker` ⇒ `effectiveMode = 'legacy'`
    - `reason` 增加 `poolDead` 分支 ⇒ 「工作池不可用，已降级为串行编译路径」
    - 顺带暴露 `poolAlive` / `poolReady` 两个计数（运维与门禁可直接判断，不必等 mode 翻转）
  - ✅ **验证**：`tmp/_verify_health_fix.mjs` 6/6 全绿 ——
    起服务（1 worker）→ 强杀全部 `lean --server` ⇒
    `/api/health` 的 `compiler` 变为
    `{"mode":"legacy","reason":"工作池不可用，已降级为串行编译路径","poolAlive":0,"poolReady":0}`
    （修复前此处是 `mode=lsp, reason=null`）
- **防回归断言**：`tools/qa/lanes/formal/qa-formal-degrade-chain.mjs`（已存在，**本条就是它要抓的**）

### QA-04-formal-005 [P2] `qa-formal-degrade-chain` 态(b) 的 fixture 口径冲突 ⇒ 该断言**恒红**（测试脚本自身问题）

- **状态**：**VERIFIED**（round-05 formal 泳道：态(b) `LEAN_PATH` reason 正确出现，`qa-formal-degrade-chain` 全绿）
- **泳道**：formal
- **首次发现**：round-04（2026-10-22，formal 泳道 agent）
- **复现步骤**：跑 `qa-formal-degrade-chain.mjs` 的态(b) 段
- **期望**：`reason` 说明「未取得 LEAN_PATH」
- **实际**：`reason="按配置未启用常驻工作池（C5_LEAN_WORKERS=0）"`
- **根因**：fixture（`qa-formal-degrade-chain.mjs:135`）**同时**设了
  `C5_LEAN_WORKERS: '0'` 与「摘掉 PATH 里的 lake 目录」，
  而 `compile.js:596-601` 的 `reason` 判定是**顺序敏感**的
  （先判 `C5_LEAN_WORKERS==='0'`，再判 `!leanPath`）
  ⇒ 两个条件同时成立时**必然**报前者 ⇒ 测试期望的「LEAN_PATH」**永远不会出现**
  ⇒ 服务端日志其实两个原因都命中了（`未取得 LEAN_PATH` + `工作进程数 0`）⇒ **产品行为正确，是 fixture 设错了**
- **修复方案**：态(b) 的 fixture 去掉 `C5_LEAN_WORKERS: '0'`（只摘 PATH 即可）
  ⇒ `resolveLeanPath()` 因 PATH 里没有 `lake` 而失败 ⇒ 服务端自己就会走 legacy（0 worker），正是本段要测的状态
- **防回归断言**：脚本自身

### QA-04-api-001 [P0] 并发写同一学习者 ⇒ `rename` 抛 EPERM ⇒ **未捕获 500**（学习数据写入失败）

- **状态**：**VERIFIED**（round-05 api 泳道复验：`qa-api-concurrent-writes` 9/9，服务端日志 EPERM=0，`.tmp` 残留 0）
- **泳道**：api
- **首次发现**：round-04（2026-10-22）—— 证据来自 api 泳道**服务端日志**，非测试断言
- **复现步骤**：
  1. 同一 cookie 并发调 `POST /api/view/answers`（测试：`tools/qa/lanes/api/qa-api-concurrent-writes.mjs`）
  2. 观察泳道服务端日志 `tmp/qa-harness/04/api/logs/server.err.log`
- **期望**：并发写不产生 5xx（既有断言「并发同 cookie 写中不存在 5xx」正是为此）
- **实际**：服务端抛出未捕获异常
  ```
  [api] 内部错误：Error: EPERM: operation not permitted, rename
    '…\data\learners\0443f9b6-….json.tmp' -> '…\data\learners\0443f9b6-….json'
      at atomicWriteJson (server/store.js:55:6)
      at writeLearner (server/store.js:37:3)
      at handleAnswers (server/index.js:404:3)
  ```
  ⇒ Express 错误中间件兜成 **500**，**该次学习数据写入失败**
- **根因（两个叠加的 Windows 缺陷）**：
  1. `atomicWriteJson` 的临时名是**固定的** `file + '.tmp'` ⇒ 两个并发写同一学习者时，第二个 writer 覆盖掉第一个的临时文件
  2. **Windows 上目标文件被其它句柄短暂打开时 `renameSync` 抛 `EPERM`**。本项目里「其它句柄」是常态 —— 同一学习者的并发 GET 正在读该文件，测试脚本也在轮询读它。POSIX 上同样的竞争不会失败 ⇒ **纯 Windows 缺陷**
- **修复方案**（`Channal_5_Windows/server/store.js`）：
  1. 临时名改为 **`<file>.<pid>.<seq>.tmp`**（唯一 ⇒ 写者互不干扰；且残留可按名识别）
  2. `renameWithRetry()`：`EPERM/EBUSY/EACCES/ENOTEMPTY` 时**退避重试**（5→100 ms 递增，总窗口约 1.2 s）；其它错误码立即抛出
  3. 失败时清理**自己的**临时文件（不误删他人）
- **✅ 跨泳道印证（api 泳道独立复现并定位到更多路由）**：
  api 泳道在 round-04 第 3 轮复跑中**再次复现**同一处 EPERM，服务端日志两次命中：
  ```
  at atomicWriteJson (server/store.js:55:6)
  at writeLearner (server/store.js:37:3)
  at index.js:873  ← /api/notes      ⇒ 500
  at index.js:852  ← /api/bookmarks  ⇒ 500
  ```
  ⇒ 与测试报告的失败项一一对应（notes / bookmarks 各一个 500）
  ⇒ 同时伴随 **丢失 1 条笔记**（`missingNotes: 11`）⇒ 证明**读-改-写未串行化**导致丢失更新
  ⇒ **不是「环境偶发」**，是稳定可复现的并发缺陷
- **根因（三条叠加）**：
  1. `atomicWriteJson` 的临时名是**固定的** `file + '.tmp'` ⇒ 两个并发写同一学习者时，第二个 writer 覆盖掉第一个的临时文件
  2. **Windows 上目标文件被其它句柄短暂打开时 `renameSync` 抛 `EPERM`**。本项目里「其它句柄」是常态 —— 同一学习者的并发 GET 正在读该文件，测试脚本也在轮询读它。POSIX 上同样的竞争不会失败 ⇒ **纯 Windows 缺陷**
  3. `readLearner` → 改 → `writeLearner` 的**读-改-写整体未串行化** ⇒ 丢失更新
- **修复方案**（`Channal_5_Windows/server/store.js`）：
  1. 临时名改为 **`<file>.<pid>.<seq>.tmp`**（唯一 ⇒ 写者互不干扰；且残留可按名识别）
  2. `renameWithRetry()`：`EPERM/EBUSY/EACCES/ENOTEMPTY` 时**退避重试**（5→100 ms 递增，总窗口约 1.2 s）；其它错误码立即抛出
  3. 失败时清理**自己的**临时文件（不误删他人）
  4. **（待做）** 读-改-写整体按学习者串行化（避免丢失更新）—— 见下方「遗留」
- **⚠ 尚未覆盖的部分**：本次修复解决的是「**EPERM 导致的 500**」与「**临时文件互相覆盖**」，
  但**读-改-写的丢失更新**（notes 少 1 条）需要**按学习者加锁**才能根治，
  本轮**未做**（涉及 `index.js` 十余个写处理函数的改造，见下条 `QA-04-api-003`）
- **防回归断言**：
  - 既有：`tools/qa/lanes/api/qa-api-concurrent-writes.mjs`（「并发同 cookie 写中不存在 5xx」+「无 .tmp 残留」+「无丢失更新」+「落盘文件合法 JSON」）
  - 本轮新增专项验证（`tmp/_verify_store_fix.mjs`，12 条断言全绿，**直接加载修复后的 `store.js`**）：12 路并发写 + 并发读 ⇒ 全部成功、落盘内容完整、无 `.tmp` 残留、损坏件被保留
  - ✅ **真复验（已做）**：新建 `round-99` 临时工位（**带上修复后的 `store.js`**），
    起服务后跑 `qa-api-concurrent-writes` ⇒ **9 passed, 0 failed**，
    且服务端日志 **EPERM 次数 = 0**、数据目录 **`.tmp` 残留 = 0**
    （对照：api 泳道在**未修复**的工位上复跑时同一用例报 2 个 500 + 丢 1 条笔记）
  - ⚠ **剩余未覆盖**：读-改-写的**丢失更新**（notes 少 1 条）需要按学习者加锁才能根治，
    本轮**未做** ⇒ 另立 `QA-04-api-003` 跟踪

### QA-04-api-003 [P1] 学习者数据的**读-改-写未串行化** ⇒ 并发写丢失更新

- **状态**：OPEN
- **泳道**：api
- **首次发现**：round-04（2026-10-22，api 泳道 agent）
- **复现步骤**：跑 `qa-api-concurrent-writes` ⇒ 「并发写的笔记全部落库（无丢失更新）」失败，`missingNotes: 11`
- **期望**：并发写入的笔记全部落库
- **实际**：并发写的笔记**少 1 条** ⇒ 读-改-写交错：两个请求都读到同一份旧分桶，各改各的，后写者覆盖先写者
- **根因**：`index.js` 的每个写处理函数都是
  ```js
  const data = readLearner(req.learnerId);
  ... 改 ...
  writeLearner(req.learnerId, data);
  ```
  中间**没有按学习者的互斥**。Node 单线程只保证「单次同步函数」不被打断，
  但**两段同步调用之间**（`readLearner` 之后、`writeLearner` 之前）若有 `await`，就会交错
- **修复方案**（**本轮未做**，范围比 `QA-04-api-001` 大）：
  在 `store.js` 增加**按学习者的互斥**（例如 `updateLearner(id, mutator)`：
  在锁内完成「读→改→写」），并把 `index.js` 的全部写处理函数改用它
  ⇒ 涉及 notes / bookmarks / progress / answers / learnmode / learnentry / logicAnswers / gates / discussions 等十余处
- **防回归断言**：`tools/qa/lanes/api/qa-api-concurrent-writes.mjs`（既有；本条是它要抓的）

### QA-04-api-004 [P1] round-03 的 `qa-api-answerability-level` PASS 是**假绿**

- **状态**：**VERIFIED**（round-05 api 泳道落地两道 ENV_DEGRADED 守卫：真值阶段判卷成功数下限 + 环境失败显式计数；本轮真值阶段 **151/151 判卷成功**、守卫通过 —— round-03 式「编译全挂却 PASS」机制上不再可能）
- **泳道**：api
- **首次发现**：round-04（2026-10-22，api 泳道 agent）
- **复现步骤**：
  1. 读 round-03 的 `qa-api-answerability-level` 证据：`elapsedMs: 418`（却做了 **302 次**判卷）、
     `truthCompiled: 104`、`truthCompileFailEnv: 47`、`wrongCompiledSamples: 0`
  2. 脚本自己写着「判卷成功样本 0/151（为 0 时本断言无判别力）」
  3. round-04 同一脚本：判卷成功 151/151、**106 s**、真实编译
- **期望**：判卷类断言必须真的判过卷
- **实际**：round-03 的「5/5 通过」是在**编译全部失败**（`truthCompileFailEnv: 47`）或**命中结果缓存**的情况下拿到的
  ⇒ 断言形同虚设（**假绿**）
- **根因**：脚本对「编译失败」与「判卷通过」**未做区分**，且没有对「真值阶段实际编译成功数」设下限
- **修复方案**：
  1. 真值阶段**至少要有 N 个成功判卷**（否则断言必须报红，而不是「无判别力」地放过）
  2. 区分「产品编译失败」与「环境编译失败」，后者计入环境问题并让脚本报红
- **防回归断言**：脚本自身

### QA-04-api-002 [P0] 读取损坏的学习数据分桶时**静默当空分桶** ⇒ 下一次写入**永久覆盖**学习记录

- **状态**：**VERIFIED**（round-05 新常驻哨兵 `qa-api-store-data-loss` 19/19 全绿：rename 保真 / 后续写不销毁保留件 / 人工恢复流程可行 / 讨论区同测 / 「文件不存在 vs 损坏」两腿可区分 / 日志信号在）
- **泳道**：api
- **首次发现**：round-04（2026-10-22，覆盖盲区地图第 3 条）
- **复现步骤**：
  1. 把 `data/learners/<id>.json` 写成非法 JSON（或制造读失败）
  2. 调任一读接口（`/api/progress` 等）⇒ 返回空分桶，**无任何提示**
  3. 调任一写接口 ⇒ 空分桶被写回，**原数据彻底消失**
- **期望**：数据损坏时**保留原文件**（可人工恢复），并给出可见信号
- **实际**：`readLearner` 的 `catch { return DEFAULT_BUCKET(); }` 把**任何**读错误都吞成空分桶；`readDiscussions` 同理
- **根因**：读路径的异常处理过于宽泛，把「文件不存在」（正常的新学习者）与「文件损坏/不可读」（事故）混为一谈
- **修复方案**（`store.js`）：
  1. `ENOENT` 单独识别 ⇒ 空分桶（正常语义）
  2. 其它读失败 / JSON 解析失败 ⇒ 调用 `preserveCorrupt()`：**改名保留为 `<file>.corrupt-<ts>`**（沿用 `identity.js:28` 对 `local-learner.json` 的既有约定，`release/registry.json` 已登记该通配），**绝不删除**
  3. 同时向服务端日志输出可见信号
- **防回归断言**：本轮新增专项验证（`tmp/_verify_store_fix.mjs`）：损坏文件被保留为 `*.corrupt-<ts>`、原位不再存在、后续写入不影响已保留件、讨论区同理

### QA-01-comp-001 [P0] 判卷把 `sorry` / `admit` 证明判为「编译通过」（项目唯一硬判据被破）

- **状态**：VERIFIED
- **泳道**：formal
- **来源 ID**：QA-01-formal-001 / -002 / -005
- **首次发现**：round-01（2026-10-22）
- **复现步骤**：
  1. `POST /api/judge`，体 `{"code":"example : (1 : ℂ) + 1 = 2 := by sorry"}`
  2. 观察响应
- **期望**：`ok=false`（未完成证明绝不能判通过）
- **实际**：HTTP 200，`{"ok":true,"raw":"…warning: declaration uses \`sorry\`"}`；`admit` 同（Lean 4 中 `admit` 是 `sorry` 的别名）；无题库步骤走 fills 回退路径时同样为 `ok=true`
- **根因**：`Channal_5_Windows/server/compile.js:348` `ok: !diagnostics.some(d => d.severity === 1)` —— Lean 4 对 `sorry` 只发 **warning（severity=2）**，判卷链路只看 severity=1；`compile.js:282-285` 降级路径 `ok: exitCode === 0` 同样漏判
- **修复方案**：`compile.js` 新增共享判定 `hasSorryWarning(raw)`（复用 `parseGoal` 的正则 `declaration uses ['"']sorry['"]`），工作池路径与降级路径的 `ok` 均改为「无 error **且** 无 sorry 类警告」
- **防回归断言**：`tools/qa/lanes/formal/qa-formal-judge-semantics.mjs`（41 断言，覆盖 sorry / admit / sorryAx / fills 回退四路径）

### QA-04-harness-001 [P0] 回归入口缺 `Start-LaneServer.ps1` / `Stop-LaneServer.ps1` ⇒ 服务类泳道一条都跑不了

- **状态**：FIXED
- **泳道**：harness（跨全部泳道）
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 打开 `tools/qa/` 目录 → 只有 `build-report.mjs` / `Invoke-LaneScript.ps1` / `New-QaLanes.ps1` / `run-regression.ps1`
  2. `run-regression.ps1:195` 调用 `Start-LaneServer.ps1`（不存在）、`:221` 调用 `Stop-LaneServer.ps1`（不存在）
- **期望**：`run-regression.ps1` 能起停泳道服务并跑完 needServer 脚本
- **实际**：`Start-Process` 指向不存在的脚本 ⇒ 启动失败 ⇒ 所有 `needServer` 脚本被判为 `NO_SERVER`（exit=-3）⇒ 正式/端到端/api 泳道的服务侧断言**全部缺失**，回归却报「跑完了」
- **证据**：`tools/qa/` 目录清单（2026-10-22 快照，仅 4 个文件）
- **根因**：上一轮会话新增了 `run-regression.ps1` 但漏提交两个被它调用的脚本；且 `tools/qa/` 未纳入 git 追踪（`git status` 显示 `?? tools/qa/`），漏提交不会被 CI 发现
- **修复方案**：补齐 `tools/qa/Start-LaneServer.ps1`（起服务 → 写 `logs/server.pid` → 轮询 `/api/health` 就绪 → 端口占用预检 → 失败不留半死进程）与 `tools/qa/Stop-LaneServer.ps1`（按 pid 杀 + **按端口兜底杀** + 等端口释放）
- **防回归断言**：本轮已实跑验证（api 泳道：起 → `/api/health` 返回 `ok:true` → 停 → 端口 6210 释放 → 残留 node 进程数 0）

### QA-04-harness-002 [P0] `New-QaLanes.ps1` 复制联接点**内容**而非联接点 ⇒ 每轮 release 泳道实吃 12 GB

- **状态**：FIXED
- **泳道**：harness / release
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. `Get-Item winapp_build\installer\out\app-data` → `LinkType=Junction`，指向 `Dist_Windows`
  2. `New-QaLanes.ps1 -Round 04 -Lanes release`
  3. 测 `tmp/qa-harness/04/release` 体积 → **12 143 MB**
- **期望**：只读大资产应按联接复制（不占空间）
- **实际**：PowerShell 5.1 的 `Copy-Item` 对目录联接**跟随目标复制内容** ⇒ 12 GB 实体副本
- **根因**：`Copy-Tree` 未识别 reparse point；且 `Dist_Windows` 内含整套发行产物（`payload/Channal_3_Content/02_形式化实现/.lake` = 6 GB Mathlib 判卷缓存）
- **实测影响**：`tmp/qa-harness` 曾膨胀到 **62 310 MB**（round-01 12 358 + 01reg 12 075 + 01reg2 12 318 + round-02 12 642 + round-03 12 858），每轮约 12 GB 纯属浪费
- **修复方案**：
  1. `Copy-Tree` 识别 `ReparsePoint` ⇒ **原样重建为联接**（不复制内容）
  2. release 泳道复制 `winapp_build` 时排除 `out`（已装配发行产物）与 `debug`（Electron 调试输出）—— 发行泳道的用例只断言**源码**
- **防回归断言**：重建 release 泳道后测体积（本轮已验证）；后续应加一条「建泳道后体积不超阈值」的自动断言

### QA-04-release-001 [P0] 发行载荷把 8 GB 的 Mathlib **构建缓存**（含 git 历史）整包打进安装包

- **状态**：OPEN —— **裁剪方案已由实证确定**（见下），待你拍板档位
- **泳道**：release
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 读 `winapp_build/stage-payload-v16.ps1:121-134`（内容根 robocopy 的排除表）
  2. 逐层实测 `Dist_Windows`：**12 031.3 MB**，其中 `payload` **8 478.3 MB**、`.lake` **8 471 MB**
- **期望**：离线判卷所需的 **olean 缓存**随包携带（这是设计意图，见 `stage-payload-v16.ps1:11`「含 .lake 判卷缓存」），
  但**不需要** git 历史与构建工具二进制
- **实际（实测分解）**：
  | 项 | 体积 | 是否判卷必需 |
  |---|---|---|
  | `.lake` 合计 | 8 471 MB | 其中 olean 缓存必需 |
  | ├ `.git`（含 `objects\pack` 514.9 MB 历史） | **556.6 MB** | **元数据必需、历史不必需**（见下） |
  | ├ `build\bin`（顶层 `check.exe` 151.8 + mathlib `cache.exe` 111.5） | **254.9 MB** | 不需要（仅 `lake build` 用） |
  | └ `build\ir`（C/C++ 后端产物 `Mathlib.c`/`.o.noexport`） | **1 422.1 MB** | 不需要（LEAN_PATH 不引用） |
  | `.lake\packages\*.lake\packages`（嵌套重复） | **0 MB** | 台账原先的「嵌套重复」说法在当前工作区**不成立** |
  | `lib\lean` 内 `.olean` + `.private` | 1 772.8 + 3 480.9 MB | **必需**（判卷缓存本体） |
- **✅ 裁剪可行性已用沙箱实证**（联接沙箱，零拷贝，5 个变体对照）：
  | 变体 | `lake env` | `lake env lean`（import Mathlib） | 结论 |
  |---|---|---|---|
  | 无 `.git` | **退出 1** | **1.5 s 即失败** | ⇒ **判卷彻底不可用** |
  | 完整 `.git` | 退出 0 | 退出 0（37.6 s 编译通过） | 现状 |
  | `.git` 只留 `config` + `HEAD` + `packed-refs` + `refs`（**<0.6 MB**） | 退出 0，LEAN_PATH **11 条齐全** | **退出 0，37.6 s 编译通过、无 error** | ✅ **可行** |
  | `.git` 去掉 `objects\pack`/`index`/`hooks`/`logs` | 退出 0 | 退出 0（39.1 s 通过，**无「local changes」告警**） | ✅ **可行** |
  | 全裁（含 `build\bin` + `build\ir`） | 退出 0 | **退出 0，编译通过** | ✅ **可行** |
  ⇒ **决定性机制**：`lake env` 会执行 `git remote get-url origin` 校验包 URL ⇒ **`.git` 的**元数据**必需**；
    但 `objects\pack`（514.9 MB 的历史）**完全不需要**。
    ⇒ **「裁 .git」这个说法是错的**；正确说法是「**裁 .git 的历史，保留 .git 的元数据**」
- **推荐裁剪方案（robocopy 排除项，已用 `/L` 清单实测验证排除生效）**：
  - 每包：`.git\objects\pack`、`.git\hooks`、`.git\logs`、`.lake\build\bin`、`.lake\build\ir`
  - 顶层：`.lake\build\bin`、`.lake\build\ir`
  - **必须保留**：`.git\config`、`.git\HEAD`、`.git\packed-refs`、`.git\refs\`、`.git\objects\`（**空目录**）
  - 低优先级：`.git\index`（1.1 MB，文件不是目录 ⇒ 需 `/XF`）
  - **可回收合计 ≈ 2 233 MB** ⇒ 载荷 **12 031 → 9 798 MB（-18.6%）**
  - ⚠ **空目录必须随包交付**：安装器 `CourseAppInstaller.cs:317` 显式创建空目录，
    注释写明「git 仓库依赖 .git/refs 等空目录，仅复制文件会致 git 无法识别仓库」
    ⇒ 裁剪方案必须**同时**保留空目录，否则**装机后判卷直接不可用**
- **仍需你拍板的部分**（见 unresolved.md U-010）：
  - 是否连 `build\ir`（1.4 GB）一起裁（它不在 LEAN_PATH 上，判卷不需要，但可能影响 `lake build` 增量）
  - 是否接受载荷从 12 GB 降到 9.8 GB（离线判卷能力**完全保留**）
- **防回归断言**（**待建**）：`tools/qa/lanes/release/qa-release-payload-size.mjs`
  —— 断言 ① 载荷内不得出现 `.git\objects\pack`；② 载荷内**必须存在** `.git\config` 与 `refs\` 空目录；
  ③ **一条动态断言：把载荷解压到隔离目录后，`lake env lean` 能编译一个 import Mathlib 的文件**
  （只做静态体积断言守不住「git 元数据被误删」这个最危险的失败模式）

## P1 缺陷

### QA-04-harness-009 [P1] 判卷密集的泳道走串行编译路径 ⇒ 单次判卷 26 s（工作池 0.27 s，差 ~100 倍）

- **状态**：FIXED
- **泳道**：harness / api / e2e
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 泳道以 `C5_LEAN_WORKERS=0` 启动 ⇒ `compile.js` 的 `mode='legacy'` ⇒ **每次判卷新起一个 `lake env lean` 进程**（冷启加载整套 Mathlib）
  2. 观察 api 泳道 `qa-api-answerability-level` 的进度行：
     `[真值] 25/151  用时 780s` ⇒ 151 道题需 ≈ **4700 s（78 分钟）**
  3. 对照同一题在常驻工作池下的耗时：`"ms":27321`（串行） vs `"ms":3`（同值判定）；工作池实测单次编译 **0.27 s**
- **期望**：判卷密集的泳道复用常驻工作池
- **实际**：非 formal 泳道一律 `C5_LEAN_WORKERS=0` ⇒ 全部走 26 s/次的串行路径
- **根因**：`run-regression.ps1` 只有一个全局 `-LeanWorkers`，没有按泳道区分「需要真实编译」与「纯静态断言」
- **影响**：**不是正确性问题，是时间问题** —— api / e2e 泳道的判卷类断言耗时放大 ~100 倍，一轮回归从分钟级变成小时级
- **修复方案**：按泳道给默认 worker 数
  - `formal` / `api` / `e2e` ⇒ **1**（工作池）
  - `content` / `frontend` / `release` ⇒ **0**（串行；断言不依赖真实编译）
  - 显式传 `-LeanWorkers` 时以传入值为准
- **内存红线**（写进注释，防再次踩坑）：每个 worker 约 3 GB，且 LSP 会话随编译次数缓慢涨（实测 formal 的 worker 从 3.2 GB 涨到 **5.9 GB**）。本机 31.5 GB ⇒ **同时开工作池的泳道不超过 3 条**；round-04 曾因「上一轮的 formal 服务未停 ⇒ Lean 池变孤儿」白占 9.1 GB（见 `QA-04-harness-007`）

### QA-04-harness-008 [P1] content 泳道的 `needServer` 口径与脚本实际依赖不符 ⇒ 入口直跑得到 15 个假红

- **状态**：FIXED
- **泳道**：harness / content
- **首次发现**：round-04（2026-10-22，content 泳道 agent）
- **复现步骤**：
  1. 读 `tools/qa/run-regression.ps1:77-82`：content 计划把 `tests/qa-content-*.mjs` **整组**标为 `needServer = $false`
  2. 但 7 个 content 脚本会 `fetch(BASE + '/api/...')` 取线上服务的数据
  3. 直接跑 `run-regression.ps1 -Round 04 -Lanes content` ⇒ 这 7 个脚本全部因 `fetch failed` 假红
- **期望**：入口按脚本的真实依赖决定是否起服务
- **实际**：整组一个标记 ⇒ 入口**不起服务** ⇒ 服务依赖脚本全假红
- **根因**：`$Plan` 用「整组通配 + 单一 needServer 标记」的粗粒度表达，容纳不下「同组内一部分依赖服务、一部分不依赖」
- **修复方案**：
  1. 把 7 个服务依赖脚本**显式列出**并标 `needServer = $true`：
     `qa-content-answer-libname` / `api-leak` / `logic-parity` / `prompt-answer-divergence` / `schema-compat` / `schema-fallback` / `viz-registry`
  2. 通配项新增 `exclude` 键，剔除上述 7 个，避免**跑两遍**
  3. `Resolve-Items` 增加**去重**（同一脚本只保留第一条）
- **防回归断言**：本轮已核算 —— 3 基础 + 7 服务依赖 + 17 通配 = **27** 个脚本，与 content agent 实测的 27 条记录**一致**，无重复无遗漏

### QA-04-content-002 [P1] 下发层净化不覆盖 `holes[].prompt` ⇒ 37 处 `Mathlib` 直达学习者

- **状态**：OPEN
- **泳道**：content（发现） / api（受影响面）
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. `node tmp\qa-harness\04\content\evidence\qa-content-api-leak.err.log` 的失败断言
  2. 统计下发面中 `holes[].prompt` 含库名的条数
- **期望**：面向学习者的下发体不得出现 `Mathlib` / `ComplexToolkit` / `SSOT` 等内部标识
- **实际**：`holes[].prompt` 字段上的内部库名**未被下发层净化覆盖** ⇒ 37 处 `Mathlib` 直接下发给学习者
- **根因**：`Channal_5_Windows/server/view-projector.js` 的 `learnerProse` / `stripLibNames` 未覆盖 `holes[].prompt` 这一字段
- **✅ 跨泳道双向印证**：**e2e 泳道独立发现同一处泄露** ——
  `qa-e2e-view-forbidden` 报「零内部标识（/api/view/quiz/:taskKey｜面C值｜P03→Mathlib）— 命中 **40** 次」，
  样例正是 `.holes[0].prompt 引用 Mathlib 现成非负引理`；
  另有 `.taskText` 面命中 `Mathlib` **23** 次 / `ComplexToolkit` **15** 次 / `SSOT` **9** 次
  ⇒ 两条独立泳道、两类独立断言指向同一处 ⇒ 置信度高
- **证据**：`tmp/qa-harness/04/content/evidence/qa-content-api-leak.{out,err}.log`、`qa-content-api-leak.json`；
  `tmp/qa-harness/04/e2e/evidence/qa-e2e-view-forbidden.{out,err}.log`
- **修复方案**：在 `view-projector.js` 的下发投影里把 `holes[].prompt` 纳入净化（与 `holes[].answer` 的既有处理同口径）
- **防回归断言**：`tools/qa/lanes/content/qa-content-api-leak.mjs`（已存在，本条为其红灯项之一）

### QA-04-content-003 [P1] 内容门禁 `verify-content.mjs` **完全没有** difficulty 与 requiredCoverage 检查

- **状态**：OPEN
- **泳道**：content
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 读 `Channal_5_Windows/tools/verify-content.mjs` —— `difficulty` 出现 **0** 次、`requiredCoverage` 出现 **0** 次
  2. 跑 `tests/qa-content-gate-injection.mjs`：注入违规后门禁退出码仍为 0（门禁没挡住）
- **期望**：门禁脚本对 `difficulty` 越界与 `requiredCoverage` 未覆盖**报错**并以非 0 退出
- **实际**：这两个门禁**根本不存在** ⇒ 注入违规后门禁依旧绿灯（`qa-content-gate-injection` 2 条失败；`qa-content-difficulty-gate` 4 条失败；`qa-content-required-coverage` 4 条失败）
- **根因**：`verify-content.mjs` 只做既有的一批静态检查，未实现 difficulty 范围检查与 requiredCoverage 覆盖检查
- **影响**：「门禁」名义存在、实则空转 —— 这是比「门禁报红」更严重的一类问题（**假绿**）
- **修复方案**：在 `verify-content.mjs` 中补两段检查（difficulty 值域 + requiredCoverage 覆盖），并保留 `qa-content-gate-injection.mjs` 作为「门禁真的能挡住」的哨兵
- **防回归断言**：`tools/qa/lanes/content/qa-content-gate-injection.mjs`（已存在，**本条就是它要抓的东西**）

### QA-04-content-004 [P1] 服务端加载层缺跨名回落 ⇒ Ch01/Ch02 的 `entryLayer`/`source` 恒为 null

- **状态**：OPEN
- **泳道**：content / api
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 读 `Channal_5_Windows/server/index.js:53-54`：
     `entryLayer: y.entry_layer || y.entryLayer || null`、`source: y.source || null`
  2. 跑 `tests/qa-content-schema-compat.mjs`（4 条失败）与 `tests/qa-content-schema-fallback.mjs`（2 条失败）
- **期望**：加载层按已登记的跨名回落规则取值 —— `entryLayer` 应回落到 `layers_legend.L3`；`source` 应回落到 `statements_file` + `chapters_file`
- **实际**：回落**未实现** ⇒ Ch01/Ch02（schema B）加载出的 `entryLayer` / `source` 为 `null`
- **根因**：加载层的字段取值只覆盖了单名与 camelCase 两种形态，缺 `layers_legend.L3` 与 `statements_file`/`chapters_file` 的组合回落
- **证据**：`tmp/qa-harness/04/content/evidence/qa-content-schema-{compat,fallback}.{out,err}.log`
- **修复方案**：在 `index.js` 的加载层补上这两条回落（回落顺序需与内容登记表一致）
- **防回归断言**：`qa-content-schema-compat.mjs` + `qa-content-schema-fallback.mjs`（均已存在）

### QA-04-content-005 [P1] 内容层 188 处内部术语违规（`verify-purity`）

- **状态**：OPEN
- **泳道**：content
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：`node Channal_5_Windows\tools\verify-purity.mjs` ⇒ 退出码 1，列出 **188 处**违规
- **期望**：面向学习者的文本不得出现内部术语
- **实际**：**188 处**违规，横跨 **proof-ir Ch00–Ch06 与 quiz-bank Ch00–Ch06 共 12 个文件**
  （P03 库名 ×143、P01 ×16、P02 ×13、P08 ×13、P09 ×2、P05 ×1）
- **处置分档**（子 agent 研判）：
  - **124 处** 需改内容本身
  - **37 处** 可由下发层净化消解（与 `QA-04-content-002` 同源）
  - **27 处** 属**答案本身**含术语，**下发层不可消**（需改内容或改口径）
- **根因**：内容撰写时未执行纯净度口径；门禁虽存在但从未被当作阻断门禁执行
- **修复方案**：按分档处理 —— 37 处随 `QA-04-content-002` 一并解决；124 + 27 处属内容改写，需学科口径裁决 ⇒ 见 [unresolved.md](unresolved.md) U-002
- **防回归断言**：`Channal_5_Windows/tools/verify-purity.mjs`（已存在）

### QA-04-content-006 [P1] 「等效写法皆可」的题面承诺与**字面相等**的判定口径冲突

- **状态**：**DEFERRED**（⇒ unresolved U-015：题面收窄承诺 vs 判定引擎加等价关系，属教学口径决策；round-05 复现计数与 round-04 一致无恶化）
- **泳道**：content / formal
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 读 `Channal_5_Windows/server/verify-engine.js:12-18` 的 `checkFills` —— exact / candidates 均为**字面相等**
  2. 跑 `tests/qa-content-candidate-equivalence.mjs`（3 条失败）
- **期望**：题面写着「等效写法皆可」时，语义等价的填答应判通过
- **实际**：判定只做字面比对 ⇒ 24 个声明「等效写法皆可」的挖空位中，语义等价但未列入候选的写法（如 `field_simp`）一律判错
- **根因**：判定引擎无语义等价能力；而 `qa-content-candidate-equivalence` 与 `qa-content-candidate-variant-scan` 对「是否应判等」提出了**相反**的要求
- **修复方案**（口径未定）：二选一 —— ① 收窄内容承诺（题面不再声称等效皆可）；② 给判定引擎加等价判定（需定义等价关系，工作量大）
- **防回归断言**：`qa-content-candidate-equivalence.mjs`（已存在）

### QA-04-content-007 [P2] 候选 `ch03-ml-est-01` 孔 2 的 `simp` 不可编译

- **状态**：OPEN
- **泳道**：content / formal
- **首次发现**：round-01（round-03 复现，round-04 再次复现）
- **期望**：题库列出的每个候选都能编译
- **实际**：`ch03-ml-est-01` 孔 2 的候选 `simp` 报 `simp made no progress`
- **证据**：`qa-content-candidate-variant-scan`（1 条失败）+ `verify-quiz-full` 必跑集失败行
- **修复方案**：换掉该候选，或为该挖空位改用 `match: candidates` 之外的判定
- **防回归断言**：`tools/qa/lanes/formal/qa-formal-r3-candidate-gate.mjs`（已存在，是这条的哨兵）

### QA-04-harness-003 [P1] `powershell -File` 不拆分逗号 ⇒ `-Lanes a,b,c` 只建出一条**畸形泳道**

- **状态**：FIXED
- **泳道**：harness
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. `powershell -File tools\qa\New-QaLanes.ps1 -Round 04 -Lanes api,content,formal`
  2. 观察 `tmp\qa-harness\04` → 只生成一个目录，名字字面是 `api,content,formal`
- **期望**：6 条泳道，端口 6210..6215
- **实际**：1 条名为 `api,content,formal,e2e,frontend,release` 的泳道，端口 6210，`lanes.json` 里 lane 字段是整个逗号串
- **根因**：PowerShell 的 `-File` 调用**不做**逗号拆分，参数被当成单个字符串；`foreach ($lane in $Lanes)` 于是只迭代一次
- **影响**：
  - `New-QaLanes.ps1`：建出畸形泳道，端口分配全错，测试面完全不对
  - `run-regression.ps1`：更危险 —— `$Plan.ContainsKey($lane)` 恒假 ⇒ **一条都不跑却报成功**（假绿）
- **修复方案**：`New-QaLanes.ps1` 与 `run-regression.ps1` 都在参数解析后按逗号显式拆分 `$Lanes`（`$Only` 同理）
- **防回归断言**：本轮已实跑验证（round-04 建出 6 条泳道，端口 6210-6215，`lanes.json` 正确）

### QA-04-harness-004 [P1] `run-regression.ps1` 依赖缺失脚本 ⇒ 回归入口长期处于「假绿」状态而无人察觉

- **状态**：OPEN
- **泳道**：harness
- **首次发现**：round-04（2026-10-22）
- **期望**：`tools/qa/` 下的脚本全部纳入 git 追踪，回归入口的依赖可用 `git ls-files` 自检
- **实际**：`git ls-files tools/qa` 返回空 ⇒ 整个 QA 工具链（含 100+ 条断言脚本）**都不在版本控制内**
- **根因**：QA 工具链是未跟踪的新增目录；`run-regression.ps1` 对被调用脚本的存在性**没有前置校验** ⇒ 脚本缺失时表现为「服务未就绪」而非「工具链损坏」
- **修复方案**：
  1. `git add tools/qa/`（纳入追踪）
  2. 在 `run-regression.ps1` 启动前校验 `Start-LaneServer.ps1` / `Stop-LaneServer.ps1` 存在，缺失则**直接失败并明确报错**（不得降级为「服务未就绪」）
- **防回归断言**：`tools/qa/lanes/harness/qa-harness-selfcheck.mjs`（**待建**）

### QA-04-formal-001 [P1] 判卷在特定负载下报 `failed to read file '…olean.private'`，掩盖真实诊断

- **状态**：**CLOSED**（根因已定位为**两因叠加**；其中一条暴露出的产品缺陷另立条目跟踪）
- **泳道**：formal / e2e / api
- **首次发现**：round-03（2026-10-22）｜round-04 **未复现**（全量检索 0 命中）
- **✅ 真正的根因（round-04 formal 泳道 agent 从 round-03 原始 stderr 里挖出，比主 agent 的初判更完整）**：
  round-03 的失败**不是 olean 读失败**，而是 **`lake env` 的依赖刷新失败**：
  ```
  info: Cli: URL has changed; you might need to delete '<lane>\.lake/packages\Cli' manually
  info: stderr: error launching git: error: external command 'git' exited with code 1
  ```
  另一处同族证据（round-03 api 泳道 `qa-api-answerability-level.rows.jsonl:232`）：
  ```
  info: batteries: URL has changed; you might need to delete '<lane>\.lake/packages\batteries' manually
  error: external command 'git' exited with code 3221225794
  ```
  ⇒ **机制**：
  1. `lake-manifest.json` 里 `Cli` 记的是 `url: https://github.com/leanprover/lean4-cli`、`inputRev: v4.34.0`、
     `inherited: true`（来自**工具链自带的** lakefile）
  2. 本机工具链是 **v4.34.1** ⇒ 其自带 lakefile 声明的 `Cli` URL 与 manifest 记录**不一致**
  3. 每次 `lake env` 都会做依赖 URL 校验 ⇒ 发现「URL has changed」⇒ **尝试联网 git 操作**
  4. 整机资源高压时该 git 操作失败（exit 1 / 0xC0000409）⇒ 依赖树停在**半更新态**
  5. 随后的编译读 mathlib 的 `.olean.private` 失败 ⇒ 报「failed to read file …olean.private」
  ⇒ **表面症状（olean 读失败）与真实原因（依赖刷新失败）完全不对应** ⇒ 严重误导排障
- **第二个叠加因素**：整机 **commit charge 达 98%**（88 GB / 88.93 GB）⇒
  Windows `ReadFile` 以 `ERROR_COMMITMENT_LIMIT` 失败 ⇒ 同样表现为 olean 读失败
  （round-03 失败窗口实测：`CommittedGB=88 CommitLimitGB=88.93 CommitPct=98% AvailableMB=4216 PagesPerSec=2921`）
- **已排除的假设**（本轮逐条实测，避免下轮重复）：
  - 不是 `LEAN_PATH` 形态/内容问题（四种形态对照编译全部成功；工具链项恒为绝对路径且与 CWD 无关）
  - 不是文件缺失（`Extract.olean.private` 等确实存在，工具链 `lib\lean` 下 2518 个 `*.olean.private`）
  - 不是并发重建覆盖（工具链 olean mtime = 2026/9/24；Mathlib olean 最后构建于 2026/10/5–10/6）
  - 不是并发冷启竞争（4 路并发 lean 冷启全部成功）
  - 不是「相对 LEAN_PATH」——该假设已被实测**证伪**（工具链项恒绝对）
- **结论**：**环境指标问题 + 一个「错误信息误导」的工程缺陷**。
  - 环境侧：必须盯 **commit charge**（本机 limit 仅 88.93 GB；它比「可用内存」更早报警）
  - 工程侧（本条真正的可修点）：**`lake env` 依赖刷新失败时，错误信息必须自暴露**，
    而不是伪装成「读不到 olean」
- **暴露出的产品缺陷**（另立条目跟踪）：见 `QA-04-formal-006`
- **防回归断言**：round-04 已用 `qa-formal-r3-subtype-enum` 作为哨兵复跑（未复现）

### QA-04-formal-007 [P1] 判卷失败但**零输出**时，output 兜底文案谎称「编译通过」⇒ 学习者拿到无法定位的判卷失败

- **状态**：**VERIFIED**（round-05 formal 泳道：`qa-formal-diag-subtypes` **87/0**（round-04 为 85/2），失败零输出不再谎称「编译通过」）
- **泳道**：formal
- **首次发现**：round-04（2026-10-22，formal 泳道 agent）
- **复现步骤**：
  1. 跑 `tools/qa/lanes/formal/qa-formal-diag-subtypes.mjs` ⇒ 85 通过 / **2 失败**
  2. 失败断言原文：
     - 「子类型 / set_option 取值类型错：降级路径必须解析出诊断（error(子类型) 形式不得被整体丢弃）
       — 实际 `diagnostics=[] output=(无输出，编译通过)`」
     - 「子类型 / set_option 取值类型错：工作池与降级路径的诊断必须逐条一致
       — `pool=["error@8:0:set_option value type mismatch: The value"]` / `degraded=[]`」
  3. 取证链（`qa-formal-diag-subtypes.json` → `rows[id=invalid-option-value]`）：

     | 路径 | wallMs | ok | diagnostics | outputHead |
     |---|---|---|---|---|
     | 工作池 | 22 689 | false | **1 条**：`error@8:0 set_option value type mismatch: …` | 完整多行诊断 |
     | **降级** | 10 496 | false | **[]（空）** | `"(无输出，编译通过)"` |
- **期望**：判卷失败必须给出**可定位**的原因；两条路径（工作池 / 降级）诊断必须一致
- **实际**：降级路径「编译失败（ok=false）但一条诊断都没有」，且 output 写着**「编译通过」**（自相矛盾）
- **根因**（`Channal_5_Windows/server/compile.js`）：
  1. `runLegacy()`（`:375-385`）把「退出码」与「输出」**脱钩**：
     `ok: exitCode === 0 && !hasSorryWarning(safeRaw)`（退出码非 0 ⇒ ok=false）
     ＋ `raw: safeRaw`（但 raw 可能是空串）
  2. `formatOutput()`（`:106-108`）在 raw 为空时返回 **`'(无输出，编译通过)'`**
     —— 这句文案**只对编译成功成立**，却被无条件用在失败路径上
  ⇒ `parseDiagnostics('')` 自然得到空 ⇒ 学习者看到「判卷失败，但没有任何错误信息和位置」
- **修复方案**（已实现）：
  1. 新增 `formatOutputByOk(raw, ok, exitCode)`：
     - 有输出 ⇒ 保持原样
     - 成功且无输出 ⇒ 保持原语义「(无输出，编译通过)」
     - **失败且无输出** ⇒ 「判卷进程异常退出（exit=N），未产出诊断输出（编译器无输出）」（**不撒谎**）
  2. **两条路径同口径**：降级路径传 `exitCode`；工作池路径传 `null`（工作池没有 CLI 退出码概念）
     ⇒ 「失败零输出」的表述在两条路径上一致
- **防回归断言**：
  - 既有：`tools/qa/lanes/formal/qa-formal-diag-subtypes.mjs`（本条就是它要抓的）
  - 本轮新增专项验证（`tmp/_verify_diag_fix.mjs`，**8/8 全绿**）：
    ① 失败时 output 不得含「编译通过」；② 失败时 output 含可定位信息（`:行:列: error`）；
    ③ 正确代码仍判通过；④ `set_option` 类型错用例（**触发本 bug 的那个**）现在输出
    `judge-….lean:8:0: error: set_option value type mismatch: The value "abc" has type String but the option…`
    ⇒ 修复前该用例的降级路径给出的是 `(无输出，编译通过)` + 空 diagnostics

### QA-04-formal-006 [P1] `lake env` 的**依赖刷新失败**被伪装成「读不到 olean」⇒ 排障方向被带偏

- **状态**：OPEN（round-05 更新：formal 泳道在**确定性离线构造**下未复现——依赖错误在诊断输出中自暴露；任务书建议的「改 manifest URL」构造被实证为惰性（lake 不重读改后的 manifest），哨兵 `qa-formal-degrade-diagnosis` 最终定型为「删包 `.git`」构造并以「断言错误信息含依赖关键字」为口径保留。降级路径复用已解析 LEAN_PATH 直接调 lean 的治本方案仍未实施）
- **泳道**：formal
- **首次发现**：round-04（2026-10-22，formal 泳道 agent 从 round-03 原始 stderr 挖出）
- **期望**：依赖解析/刷新失败时，错误信息应当**自暴露**（例如「依赖 URL 不一致，需更新 lake-manifest」）
- **实际**：失败以「failed to read file '…olean.private'」呈现 —— 与真实原因（`lake env` 想联网刷新依赖、git 失败）**毫无对应关系**
- **根因**：降级路径用 `lake env lean <file>` 逐次编译（`compile.js:368`），
  每次调用都会触发 lake 的依赖校验；失败时 lake 的**前置错误**被后续 olean 读错误覆盖
- **影响**：① 排障被误导（本轮就误导了主 agent 初判为「commit charge 耗尽」）；
  ② 降级路径在**离线/弱网**环境下**必然**失败，且失败原因不可读
- **修复方案**：
  1. 降级路径**优先复用已解析的 `LEAN_PATH` 直接调 `lean`**（与常驻工作池同口径），
     只在无 `LEAN_PATH` 时才回退到 `lake env lean`
  2. 或：捕获并前置 lake 的依赖错误，输出「依赖解析失败：<原始信息>」
  3. 或（治本）：把 `lake-manifest.json` 里 `Cli` 的 `inputRev`/URL 与工具链 v4.34.1 对齐，
     消除「URL has changed」的触发条件
- **防回归断言**（**待建**）：`tools/qa/lanes/formal/qa-formal-degrade-diagnosis.mjs`
  —— 构造「依赖解析失败」场景，断言错误信息**含依赖关键字**而不是 olean 读失败

### QA-04-formal-003 [P1] 常驻 Lean 工作池**没有健康检查** ⇒ 环境坏掉后 worker 不回收，继续吃内存

- **状态**：OPEN
- **泳道**：formal
- **首次发现**：round-04（2026-10-22，formal 泳道 agent）
- **期望**：worker 出现「映射 olean 失败」这类环境性故障时，应被判定为不健康并回收重建，
  而不是继续占着内存继续用
- **实际**：环境性故障发生时，持久 worker 不被回收 ⇒ 继续占用 3–15 GB 内存
  （这正是 commit charge 被打满的**放大器**：坏 worker 不退出 ⇒ 新 worker 继续起 ⇒ 雪崩）
- **根因**：`compile.js` 的 `LeanServer` 只有「进程死了才重启」（`die` / `restartWorker`），
  **没有「进程活着但不健康」的探测**（例如：连续 N 次诊断报 olean 映射失败 ⇒ 判定 worker 坏 ⇒ 重建）
- **修复方案**：
  1. 给 worker 加**健康计数**：连续 N 次出现环境性失败（诊断文本命中 `failed to read file` / olean 相关）⇒ 标记不健康并主动重启该 worker
  2. 或：给 worker 加**内存上限**（常驻超过阈值即自杀重启）—— 与 `QA-04-formal-002` 的泄漏一并解决
- **防回归断言**（**待建**）：`tools/qa/lanes/formal/qa-formal-worker-health.mjs`
  —— 注入环境性失败，断言 worker 被回收重建

### QA-04-frontend-001 [P1] `qa-frontend-touch-input-a11y.mjs` 硬编码死端口 6002 ⇒ **同时产生假红与假绿**

- **状态**：**VERIFIED**（round-05 frontend 泳道修复后首跑产出**真实**触控清单：68 处 = 34 控件 × 2 视口、字号 0 违规、视图样本量 entry 3 / study 17 / practice 162 / logic 38（对照死端口版恒 3）；round-01 的「24 处」静态审计数字作废）
- **泳道**：frontend
- **首次发现**：round-04（2026-10-22，frontend 泳道 agent）
- **复现步骤**：
  1. 跑 `tools/qa/lanes/frontend/qa-frontend-touch-input-a11y.mjs`
  2. 观察全部 24 条「触控目标 <44px 违规」的元素名 —— 全是 `localhost` / `检查代理和防火墙` / `刷新`
- **期望**：脚本测的是**本产品的真实视图**
- **实际**：脚本第 75 行 `await b.navigate('http://localhost:6002/', 3000)` —— 6002 是历史遗留的硬编码端口，
  **任何泳道都听不到** ⇒ 浏览器打开的是 Edge 的「无法访问此网站」错误页
- **后果（两头都错）**：
  - **假红**：错误页上的 3 个元素被当成触控目标量尺寸 ⇒ 报出 **24 条根本不存在的违规**
  - **假绿**：每个视图都「量到了 3 个控件」⇒「视图覆盖完备」这条断言**空洞通过** ——
    实际上一条真实视图都没被覆盖（这才是更危险的一面）
- **根因**：脚本没有用 `_ctx.mjs` 导出的 `BASE`（= 泳道服务基址），
  而是写死端口。同泳道的 `qa-frontend-r03-touch-a11y.mjs:80` 用的是 `BASE`（正确写法）
  ⇒ **全 frontend 泳道唯一一处硬编码端口**
- **修复方案**：
  1. 引入 `BASE`：`import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs'`
  2. `await b.navigate(BASE, 3000)` + `await waitFor(b, () => document.querySelectorAll('button').length > 0, { timeoutMs: 20000 })`
     （等起点屏就绪，避免未渲染 DOM 采到空样本）
  3. 注释里写明这段历史教训，防止再次退化
- **防回归断言**：本脚本自身（修好后应产出**真实**的触控目标清单）
- **附带结论**：round-01 登记的 `QA-01-frontend-015`（24 处 <44px）在**本轮之前从未被真实测过** ——
  24 这个数字来自静态审计，不是浏览器实测。真实清单要等修好后重跑才知道

### QA-04-frontend-002 [P1] 前端源码存在**死代码** `entryGates`（四关卡）⇒ 浏览器里根本没有「形式化关卡/理解检查/要点小结」关卡

- **状态**：OPEN
- **泳道**：frontend
- **首次发现**：round-04（2026-10-22，frontend 泳道 agent）
- **复现步骤**：
  1. 读 `Channal_5_Windows/web/src/gates.js` —— 有 `entryGates`（含 `gate-formal` / `gate-summary` 锚点）
  2. 全仓检索：**没有任何组件 import `entryGates`**（只 import 了 `logicUnitGates` 与 `chapterTaskGates`）
  3. 在已构建的 `web/dist` bundle 里检索 `理解检查` / `形式化关卡` ⇒ **不存在**
     （而 `要点小结` 存在 —— 但它来自 `copy.js:142` 与 `UnitReader.jsx:20`，**不是**来自 `entryGates`）
  4. 跑 `qa-frontend-gate-anchors-browser` / `qa-frontend-gates-parity` / `qa-frontend-r03-gate-decision` ⇒ 报「知识点段四关」缺失
- **期望**：规格要求的「知识点段四关」在浏览器里真实存在
- **实际**：`entryGates` 是**死代码** ⇒ 被 Rollup **tree-shake 掉** ⇒ 生产 bundle 里没有这两个关卡
  （⇒ dist 并不陈旧，是**源码里那段逻辑从没被接上**）
- **根因**：`gates.js` 写了 `entryGates` 但没有组件引用它 —— 规格与接线脱节
- **影响**：三个前端门禁（gate-anchors-browser / gates-parity / r03-gate-decision）因此报红；
  用户端也拿不到规格承诺的关卡步进器
- **修复方案**：把 `entryGates` 接到对应组件（补 wiring），**不得**靠删死代码让门禁转绿
  （规格明确要求「接线」且禁止删除死代码）
- **防回归断言**：`qa-frontend-gate-anchors-browser.mjs` / `qa-frontend-r03-gate-decision.mjs`（已存在）

### QA-04-frontend-003 [P1] `/api/view/*` 四个域的**字段名未投影** ⇒ 内部术语直达前端

- **状态**：OPEN
- **泳道**：frontend / api
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：跑 `qa-frontend-r03-view-fieldnames` ⇒ 8 处硬红线字段名命中：
  `unitId` / `chapterKey` / `supportLayers` / `distractors`
- **期望**：`/api/view/*` 响应的字段名零内部术语
- **实际**：4 个域（`chapter` / `unit` / `task` / `exercise`）的字段名仍是线格式名
- **根因**：`server/view-projector.js` 的投影只覆盖了部分域的**值**，未覆盖这些域的**字段名**
- **修复方案**：在投影层把这四个域的字段名一并中性化（与既有 `taskKey` / `unitKey` 的做法一致）
- **防回归断言**：`qa-frontend-r03-view-fieldnames.mjs` / `qa-frontend-view-fieldnames.mjs`（已存在）

### QA-04-frontend-004 [P1] `TaskCard.jsx` 的 `SCRATCH_TEMPLATE` 把 `by norm_num` 打进 bundle ⇒ **直接泄露 4 道可判卷空格的答案**

- **状态**：OPEN
- **泳道**：frontend
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 读 `Channal_5_Windows/web/src/components/TaskCard.jsx:269` 的 `SCRATCH_TEMPLATE`：
     `example : (1 : ℂ) + 1 = 2 := by norm_num`
  2. 该串**原样进入**已构建的 `web/dist` bundle
  3. 检索题库：`norm_num` 是 **4 个可判卷空格的标准答案**
- **期望**：面向学习者的前端产物不得包含可直接抄的判卷答案
- **实际**：bundle 里带着 `by norm_num`，学习者直接搜就能命中 4 道题的答案
- **根因**：练习区的示例代码是**硬编码常量**，未与题库答案做隔离
- **修复方案**：把示例改成**与题库答案无关**的占位证明（且不得与任何候选/答案串重合），
  并加一条断言：「前端产物中不得出现题库答案片段」
- **防回归断言**：`qa-frontend-purity-leak.mjs`（已存在，本条是它要抓的）

### QA-04-frontend-005 [P1] 两个门禁对**同一个事实**给出相反判决（`logic-u01` 到底是泄露还是契约）

- **状态**：OPEN
- **泳道**：e2e / content
- **首次发现**：round-04（2026-10-22，e2e 与 content 两个泳道**各自独立**发现 ⇒ 双向印证）
- **复现步骤**：
  1. `qa-e2e-view-forbidden` 报红：「零内部标识（/api/view/logic/units/:unitId/exercises｜面D标识值｜P01+→logic-u01）— 命中 8 次」
  2. `qa-content-logic-parity` **通过 14/14**，而它**主动使用** `unitId`：
     `POST /api/view/logic/judge` 的请求体带 `unitId`，
     `GET /api/view/logic/units/${unitId}/exercises` 的 URL 里也带 `unitId`
  3. 读服务端 `index.js:526-560`：`unitId` 是 `/api/view/logic/*` 的**契约字段**（前端必须拿它提交作答）
- **期望**：同一事实只有一个权威口径
- **实际**：一个门禁要求「不得出现 `logic-u01`」，另一个门禁**依赖**「必须出现 `logic-u01`」
  ⇒ 两条门禁**不可能同时绿** ⇒ 无论怎么改产品，总有一条红 ⇒ **门禁体系自相矛盾**
- **根因**：`qa-e2e-view-forbidden` 的「零内部标识」规则是**通用扫描**，
  未把「**契约必需的标识**」与「**内部标识泄露**」区分开
- **修复方案**（需产品口径，见 unresolved.md U-007）：明确「逻辑单元 id」属不属于对外契约
  - 若是契约 ⇒ `qa-e2e-view-forbidden` 需加白名单（与 `qa-content-logic-parity` 对齐）
  - 若不是契约 ⇒ 服务端需把 `unitId` 换成不透明键（如 `unitKey`），前端与两个门禁同步改
- **防回归断言**：修完后两条门禁必须**同时绿**（这是验收判据）

### QA-04-api-005 [P1] 判卷输出的**兜底脱敏**漏掉 UNC 路径 / 短根盘符路径 / 含空格的仓库名

- **状态**：**VERIFIED**（round-05 主 agent 重写 `redactPaths` 兜底层：③′ 盘符无扩展名路径整条折叠 `<路径>` + ③″ UNC 折叠；`qa-e2e-abs-path-guard` 由 41/1 → **42/0 全绿**，28 种路径形态（含 UNC 三态/短根盘符/含空格仓库名/正斜杠盘符）零泄露）
- **泳道**：e2e
- **首次发现**：round-04（2026-10-22，e2e 泳道 agent）
- **复现步骤**：跑 `tools/qa/lanes/e2e/qa-e2e-abs-path-guard.mjs` ⇒ 6 条兜底脱敏断言失败
- **期望**：判卷输出**零绝对路径、零用户名、零内容根、零仓库名**
- **实际**（失败断言原文）：
  | 形态 | 残留 |
  |---|---|
  | 仓库名（含空格） | `Physical Mathematics with Lean` |
  | 内容根 | `Physical Mathematics with Lean\Channal_3_Content` |
  | UNC 共享 | `\\build01\share\mathlib\Foo.olean` |
  | UNC 深层 | `\\build01\share\lean-4.34.1\lib\lean\Mathlib\Data.olean` |
  | UNC 无扩展名 | `\\build01\share\mathlib` |
  | 短根盘符 | `<用户名>`（**用户名泄露**） |
- **根因**：`compile.js` 的兜底脱敏正则只覆盖「盘符 + 至少一段目录 + 扩展名」形态：
  - **不含 UNC**（`\\server\share\...` 没有盘符 ⇒ 整条不匹配）
  - **不含无扩展名**的路径
  - 「短根路径」（如 `C:\<用户名>`）被剥到只剩最后一段 ⇒ 反而把**用户名**留了下来
  - 含空格的路径走的是「取最后一段」分支 ⇒ 仓库名/内容根这种**目录名**留在输出里
- **影响**：判卷输出会泄露服务端本机目录结构与**用户名**（`QA-01-api-003` 的同族问题，但形态未被覆盖）
- **修复方案**：兜底脱敏补三类形态 —— ① UNC（`\\host\share\...`）整条折叠；
  ② 无扩展名的绝对路径；③ 短根盘符路径（保留盘符，折叠其余部分）
  ⇒ 建议改成「先按已知根精确替换（已有），再按**路径形态**整体折叠（补齐 UNC/无扩展名/短根）」
- **防回归断言**：`tools/qa/lanes/e2e/qa-e2e-abs-path-guard.mjs`（已存在，**本条就是它要抓的**）

### QA-04-harness-010 [P1] e2e 泳道的**必跑基线** `verify-v15.mjs` / `verify-v16.mjs` 在工位里不存在 ⇒ 两条基线从未被执行

- **状态**：**VERIFIED**（round-05 e2e 泳道：无 MISSING，v15=35/0、v16=158/0 在泳道工位内实际执行；过程中暴露的基线脚本自身缺口已由 QA-05-e2e-002/-003 收口）
- **泳道**：harness / e2e
- **首次发现**：round-04（2026-10-22，e2e 泳道 agent 报「2 个 MISSING（未执行）」）
- **复现步骤**：
  1. 读 `tools/qa/run-regression.ps1:110-114` —— e2e 计划第一、二项是 `verify-v15.mjs` / `verify-v16.mjs`
  2. 查工位 `tmp/qa-harness/04/e2e/` 根目录 ⇒ 只有 `_ctx.mjs`，**两个基线脚本都不在**
  3. 查仓库 ⇒ 它们在 `Channal_5_Windows/verify-v15.mjs` / `verify-v16.mjs`（**应用根**）
  4. 查 `New-QaLanes.ps1` ⇒ 只把 `server/` 与 `web/` 两棵子树复制进工位，**应用根的文件不复制**
- **期望**：必跑基线在工位里可被执行
- **实际**：入口判为 `MISSING`（exit=-2）⇒ **这两条必跑基线从来没在工位里跑过**
  （round-04 e2e agent 手工补测：v15 = 34/1 红、v16 = 158/0 绿）
- **根因**：`New-QaLanes.ps1` 的工位自洽清单只覆盖了 `v15-registry.json` 与 `VERSION`，
  漏了应用根的 `verify-v15.mjs` / `verify-v16.mjs`
- **修复方案**：`New-QaLanes.ps1` 在 `_ctx.mjs` 之后显式把这两个脚本复制到工位根
- **防回归断言**：round-05 重建 e2e 工位后，`run-regression.ps1 -Round 05 -Lanes e2e` 的汇总里
  **不应再出现 MISSING**；且 v15/v16 两条基线必须有实际断言数（不是 `-`）

### QA-04-content-008 [P1] `proof-ir` 的 **L3 下发写法**硬编码了兄弟步骤的答案 ⇒ 学习者照抄必判 mismatch

- **状态**：OPEN
- **泳道**：e2e（发现）/ content（归属）
- **首次发现**：round-04（2026-10-22，e2e 泳道 agent）
- **复现步骤**：
  1. 跑 `tools/qa/lanes/e2e/qa-e2e-samesource-guard.mjs` ⇒ 3 个关卡「下发写法 ≠ 判卷答案」
  2. 对照 `Channal_3_Content/03_步骤元数据/proof-ir/Ch05.yaml`：
     - **第 218 行**（`-01/-02/-03` 共用的 `layers` 块）的 L3 写的是 `-01` 的答案
       `power_series_on_smaller_ball hq hqR hsum`，并注明「完整题面见 quiz-bank 的 ch05-power-series-analytic-01」
     - **第 394 行**（`ch05-isolated-zeros-01/-02` 共用块）的 L3 同理指向 `-01`
  3. 服务端 `index.js` 的 `instruction` 取自 `taskText`（= proof-ir 的 L3）⇒ **三个兄弟步骤共用同一份下发写法**
- **期望**：每个 step 的下发写法与**它自己**的判卷答案一致
- **实际**：
  | step | 下发写法 | 判卷答案 |
  |---|---|---|
  | `ch05-power-series-analytic-02` | `ComplexToolkit.power_series_on_smaller_ball hq hqR hsum` | `ComplexToolkit.power_series_analyticOnNhd hsum` |
  | `ch05-power-series-analytic-03` | 同上（`-01` 的） | `(ComplexToolkit.power_series_analytic_local hR hsum).2 k z hz` |
  | `ch05-isolated-zeros-02` | `ch05TeachingIsolatedZeros hΩ hconn hf h_nonzero z₀ hz₀_mem hz₀` | `ComplexToolkit.order_of_zero_connected hΩ hconn hf z₀ hz₀_mem hz₀ h_nonzero` |
- **根因**：`proof-ir` 的 `layers` 块被**同族步骤共享**（`group` 语义），而 L3 那一行只按 `-01` 写了一次；
  其余兄弟步骤没有自己的 L3 ⇒ 下发面拿到的是 `-01` 的写法
  ⇒ **学习者按题面逐字填答，必然 mismatch**（这正是「同源守卫」要抓的）
- **修复方案**：
  1. 内容侧：为 `-02` / `-03` / `ch05-isolated-zeros-02` 补各自的 L3（或把 `layers` 拆成按 step 的独立块）
  2. 服务侧兜底：`instruction` 若取自共享块，应按 step 选取对应答案（防止同类问题复发）
- **防回归断言**：`tools/qa/lanes/e2e/qa-e2e-samesource-guard.mjs`（已存在，**本条就是它要抓的**）
- **连带**：同源守卫还报「可抄性：下发面给出的写法含判卷答案的库名标识（学习者抄得到同一串）」
  ⇒ 若按方案 1 补齐 L3，则下发面会**直接含答案** ⇒ 触发「答案面豁免」口径（见 unresolved.md U-002/U-010）

### QA-04-release-003 [P1] 更新链路的自检会**联网克隆 Mathlib** ⇒ 违背「离线更新」意图，且单轮多耗数 GB

- **状态**：OPEN（round-05 复现且影响面更宽：现场观测 5 次联网克隆（data-preservation / port-matrix / r02 batteries / r09 / selfcheck-diagnosis），均被 90–120 s 步骤超时杀死；收尾在 work/ 另发现 6 处 mathlib 空壳残留（0 文件、无 config/HEAD），创建时间与 port-matrix / r01 / r11 / update-selfcheck-ok 运行窗吻合 ⇒ 实际触发面比事件表更宽。selfcheck-diagnosis 本轮 434.5 s（round-04 >20 min）是克隆被提前杀死，**非好转**）
- **泳道**：release
- **首次发现**：round-04（2026-10-22，主 agent 在 release 泳道运行期间观测到）
- **复现步骤**：
  1. 跑 release 泳道（`qa-release-selfcheck-diagnosis` 段）
  2. 观察进程树 ⇒ 出现
     ```
     git.exe clone https://github.com/leanprover-community/mathlib4
       → <lane>\work\selfcheck-diagnosis\sc-diag-4-regression\Channal_3_Content\02_形式化实现\.lake\packages\mathlib
     ```
- **期望**：更新/回退链路与自检应**全程离线**（发行载荷里已自带 `.lake` 判卷缓存，
  `release/registry.json` 也登记了 `local-learner.json` 等数据区）
- **实际**：自检在目标目录 `.lake` 缺失时，触发 `lake env lean` ⇒ lake **联网克隆 mathlib4**
  ⇒ 单轮多耗数 GB + 数分钟网络等待（round-04 实测该段单脚本耗时 >20 分钟）
- **根因**：**仓库里已写明这个风险** —— `tools/update/selfcheck.ps1:298` 的注释：
  「目录在但 mathlib 尚未构建时，`lake env lean` 会触发**联网克隆**（与「更新链路离线」意图相悖）」
  ⇒ 说明**风险已知但未设防**
- **影响**：① 破坏离线性（离线环境会直接失败，而非降级）；② 磁盘与网络开销；
  ③ 回归时长不可控（round-04 该段单脚本 >20 min）
- **修复方案**：
  1. 自检执行 `lake env lean` 前**先判定 mathlib 是否已就位**（`.lake/packages/mathlib/.lake/build/lib/lean` 存在且非空）；
     未就位则**跳过 Lean 级自检并明确报「跳过原因」**，而不是让 lake 去联网克隆
  2. 或：给自检设 `LAKE_NO_FETCH`/离线开关，使 lake 在缺包时报错而不是拉取
  3. 回归侧：给该段加超时上限，避免一次网络等待把整条必跑回归打成红
- **防回归断言**（**待建**）：断言自检在**无网络**/`mathlib` 缺失的隔离副本下**不产生 git clone 子进程**
- **备注**：本条与 `QA-04-release-001`（载荷裁剪）方向相反 ——
  载荷里**带着** `.lake` 缓存正是为了让自检离线可用；缺缓存时应当**明确跳过**而不是联网补齐

### QA-04-release-004 [P1] `publish.ps1` 把 **5175 单端口**写死为占用判据（无 5175..5194 范围探测、无占用者归属判定）

- **状态**：OPEN
- **泳道**：release
- **首次发现**：round-04（2026-10-22，release 泳道）
- **复现步骤**：跑 `tools/qa/lanes/release/qa-release-r05-publish-defects.mjs` ⇒ 4 条失败
- **期望**：发布前的端口可用性检查应按**项目约定的端口范围**探测（`main-src/lib/port-probe.js` 的 5175..5194 线性回退口径），
  且「无关进程占用首选端口」**不构成**「应用正在运行」的证据 ⇒ publish 不应因此失败
- **实际**（失败断言原文）：
  - 「publish.ps1 的『断言端口可用』**不得**把 5175 单端口写死为判据」——
    实测 `publish.ps1` 硬编码 `$port = 5175` 并用 `Get-NetTCPConnection -LocalPort $port` 判占用
    （**无 5175..5194 范围探测、无占用者归属判定**）
  - 「无关进程占用 5175 时 publish **不**判『断言端口不可用』」——
    实测 `ok=false detail=端口 5175 已被占用，请关闭占用程序后重试（不会自动结束进程）`
- **根因**：`publish.ps1` 没有复用 `main-src/lib/port-probe.js` 的端口回退口径
  （`qa-release-port-matrix.mjs` 的注释明确写了这条口径：5175..5194 线性回退）
- **修复方案**：`publish.ps1` 的端口检查改为调用 `port-probe.js` 的同一套判定
  （范围探测 + 占用者是否为本应用）
- **防回归断言**：`tools/qa/lanes/release/qa-release-r05-publish-defects.mjs`（已存在，**本条就是它要抓的**）

### QA-04-release-005 [P1] 端到端回归在**打包源目录**留下 `server/data` 与日志 ⇒ 后续打包报 `E_SOURCE_DATA_DIRTY`

- **状态**：OPEN
- **泳道**：release
- **首次发现**：round-04（2026-10-22，release 泳道）
- **复现步骤**：跑 `qa-release-r05-publish-defects.mjs` ⇒ 前两条失败
- **期望**：回归**不得**在打包源目录留下 `server/data`（学习者分桶）与被改写的 `out.log`/`err.log`
- **实际**：
  - 「端到端回归**不得**在打包源目录留下 server/data」——
    实测残留 5 项：`learners`、`learners\1b89c7f8-….json`、`269a7aa3-….json`、`327df6bd-….json`、`de1e1bb9-….json`
  - 「端到端回归**不得**改写打包源目录内的既有日志文件（out.log / err.log）」——
    实测被改写：`out.log`、`err.log`
- **根因**：回归用的服务实例把 `DATA_DIR` 指向了**打包源目录内**的 `server/data`
  ⇒ 学习数据与日志直接写进打包源 ⇒ 后续 `pack-release.ps1` 的「打包源洁净度」检查会报 `E_SOURCE_DATA_DIRTY`
- **影响**：① 回归污染仓库工作树；② 后续打包被自己的数据挡住
- **修复方案**：回归实例的 `C5_DATA_DIR` 必须指向**工位内的隔离目录**，不得落在打包源内
  （`New-QaLanes.ps1` 已给 release 泳道建了 `data/`，需确认回归脚本实际用的是它）
- **防回归断言**：`tools/qa/lanes/release/qa-release-r05-publish-defects.mjs`（已存在，**本条就是它要抓的**）

### QA-04-release-006 [P1] 自检的 `purity` 步骤**失败** ⇒ 带自检的覆盖安装被自动回退（`result=rolled-back`）

- **状态**：OPEN
- **泳道**：release
- **首次发现**：round-04（2026-10-22，release 泳道）
- **复现步骤**：跑 `tools/qa/lanes/release/qa-release-update-selfcheck-ok.mjs` ⇒ 5 条失败
- **期望**：带自检的覆盖安装在自检四步全绿时以退出码 0 结束，`update-log` 记 `result=success`，
  journal 阶段为 `committed`，安装目录版本号推进到目标版本
- **实际**：
  - 退出码 **1**，日志「已恢复到版本 1.6.0 [回退] 完成」⇒ `result=rolled-back`、`phase=rolled-back`、`VERSION=1.6.0`
  - 自检四步实测：`{"purity":"fail","content":"not-applicable","capability":"not-applicable","regression":"not-applicable","judge":"not-applicable"}`
  ⇒ **唯一的红项是 `purity`**
- **根因**：自检的 `purity` 步失败 ⇒ 触发自动回退 ⇒ 后续四条断言连锁变红
  ⇒ **真正的单一根因是 `purity` 步**，其余 4 条是**回退的必然后果**（不是 4 个独立缺陷）
- **修复方向**：查 `purity` 步为何失败（与 `verify-purity.mjs` 的 188 处内容违规同族？见 `QA-04-content-005`）
  ⇒ **两者很可能是同一根因**：内容层纯净度未达标 ⇒ 自检红 ⇒ 覆盖安装被回退
  ⇒ 若成立，则 `QA-04-content-005`（内容层 188 处违规）的**业务影响**就是「装不上/装完被回退」
- **防回归断言**：`tools/qa/lanes/release/qa-release-update-selfcheck-ok.mjs`（已存在）
- **⚠ 口径提示**：`purity` 是否应当**阻断发布**？若 188 处内容违规里多数属「可由下发层消解」，
  则以 `verify-purity.mjs` 作为**发布阻断**可能过严 ⇒ 需产品口径（见 unresolved.md）

### QA-04-release-008 [P0] 安装器**没有数据目录豁免** ⇒ 用「同长度即跳过」当判据

- **状态**：OPEN
- **泳道**：release
- **首次发现**：round-04（2026-10-22，release 泳道 agent）
- **复现步骤**：
  1. 读 `winapp_build/installer/CourseAppInstaller.cs:363`：
     `if (dstInfo.Length == srcInfo.Length) { ... continue; }` —— 长度相同就跳过复制
  2. 跑 `tools/qa/lanes/release/qa-release-installer-data.mjs` 与
     `qa-release-r06-r07-r10-boundary.mjs` ⇒ **共 4 条失败**（两脚本同根）
  3. 失败断言原文：「安装器只按『**同长度即跳过**』判定，**不区分数据目录**」
- **期望**：数据目录（`payload/user-data`）必须**豁免**于任何跳过判据 —— 它是运行期学习数据，
  同长度也可能内容不同（学习进度、笔记、书签）
- **实际**：安装器无数据目录豁免 ⇒ 同长度不同内容的数据文件被**静默跳过**（数据不一致，且无告警）
- **根因**：`CourseAppInstaller.cs` 的复制循环里没有数据目录分支；
  而 `adapt-payload-manifest.ps1` 已把 `webapp/server/data` 登记为「不校验」目录（`qa-release-installer-data.mjs:55` 断言过）
  ⇒ **登记侧已声明豁免，安装器侧未实现** ⇒ 两边口径不一致
- **修复方案**：在 `CourseAppInstaller.cs` 的复制判定里加入数据目录豁免分支
  （数据目录**永远复制**，不做长度判定）
- **防回归断言**：`tools/qa/lanes/release/qa-release-installer-data.mjs` + `qa-release-r06-r07-r10-boundary.mjs`
  （**两者同根，合并计一条**）
- **备注**：这是**本轮 release 泳道最实质的产品缺陷** —— 装机后学习数据可能不一致，且静默

### QA-04-release-009 [P1] 卸载**无条件删除整个安装目录**（含 `payload/user-data`）—— 需产品口径

- **状态**：DEFERRED
- **泳道**：release
- **首次发现**：round-04（2026-10-22，release 泳道 agent）
- **复现步骤**：读 `winapp_build/installer/CourseAppInstaller.cs:295` ——
  `Directory.Delete(installDir, true)` ⇒ 连同 `payload/user-data` 一起删
- **期望**：卸载是否应保留学习数据？两种做法都合理（保留＝可重装续用；删除＝干净卸载）
- **实际**：当前实现**无条件全删** ⇒ 用户卸载即丢失全部学习记录
- **根因**：**不是代码 bug，是产品决策未做**（测试脚本自己也写明「需产品口径裁定」）
- **修复方案**：产品裁定「卸载是否保留学习数据」：
  - 保留 ⇒ 卸载时排除 `payload/user-data`（并给出提示）
  - 删除 ⇒ 维持现状，但需在卸载确认界面**明确告知**数据将被删除
- **防回归断言**：`qa-release-installer-data.mjs`（按裁定结果调整断言）
- **去向**：见 [unresolved.md](unresolved.md) U-010

### QA-04-release-010 [P2] `publish.ps1` 跑完**遗留一个常驻 server** ⇒ 回归入口打印完汇总后挂住不退出

- **状态**：OPEN
- **泳道**：release / harness
- **首次发现**：round-04（2026-10-22，release 泳道 agent + 主 agent 均观测到）
- **复现步骤**：
  1. 跑 release 泳道
  2. 回归入口打印完「失败项：10 / 26」汇总后**进程不退出**（管道句柄被常驻进程持有）
  3. 查进程树 ⇒ 泳道端口 6215 上有一个 `node index.js` 常驻（14:04:52 启动），
     且**正在往 release 泳道的 `data/learners/` 写数据** ⇒ 是本泳道遗留
- **期望**：泳道脚本跑完即回收它起的服务
- **实际**：`qa-release-publish-gate` 调用的 `publish.ps1` 会起本地 web 版服务做能力/回归检查，
  但**结束后不回收** ⇒ 常驻进程持有 stdout 句柄 ⇒ 回归入口不退出
- **根因**：`port-matrix` 用例有 `killWsServers()` 辅助函数做清理，而 `publish-gate` 没有对应清理
- **修复方案**：`publish.ps1` 结束时回收它起的服务（或在 `qa-release-publish-gate.mjs` 里补 `killWsServers()`）
- **防回归断言**（**待建**）：回归入口在汇总打印后**主动检测并终止**本轮遗留的服务进程
  （可复用 `Stop-LaneServer.ps1` 的「按泳道 data 目录兜底杀」逻辑）
- **备注**：本轮已手工终止该进程；不修的话**每轮回归都会残留一个服务 + 拖住退出**

### QA-04-release-007 [P2] `qa-release-encoding-redline` 报「文件不可读」⇒ ~~泳道副本陈旧~~ **主仓库索引/工作树分裂**（round-05 重新归因）

- **状态**：**DEFERRED**（⇒ unresolved U-014）
- **⚠ round-05 重新归因（round-04 的「工位陈旧」结论不成立）**：round-05 工位是全新构建，该脚本**仍然红**。真因：脚本经 `_ctx.mjs` 的 `C5_REPO_ROOT` 跑 `git ls-files` 扫**主仓库**（工位无 .git，从不读工位副本）——主仓库索引里有已从磁盘删除的 `Channal_5_Windows/web/dist/assets/index-ByekFclE.js`（`git status` 为 ` D`）＋ 未跟踪的新资产 `index-bL5DuIF6.js` ＋ `M index.html`（前端重建未提交）⇒ 任何「索引∪未跟踪」扫描都会见到幽灵文件。**处置需用户决定**（提交前端重建 / 恢复索引一致）——agent 不做 git 提交。61 个 .ps1 的 BOM 检查本身全绿。
- **泳道**：release / harness
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：跑 `qa-release-encoding-redline.mjs` ⇒ 「扫描面内文件全部可读（无读取失败）」失败，
  报 `Channal_5_Windows/web/dist/assets/index-ByekFclE.js`
- **期望**：扫描面内文件全部可读
- **实际**：该文件**在仓库里已被删除**（`git status` 显示 ` D Channal_5_Windows/web/dist/assets/index-ByekFclE.js`，
  且 `index.html` 已改指新资产 `index-bL5DuIF6.js`），
  但**泳道副本是在前端重建之前复制的** ⇒ 副本里留着那个「已被换掉且尚未提交删除」的文件 ⇒ 读不出
- **根因**：`New-QaLanes.ps1` 复制 `web/dist` 是**时点快照**；
  若前端在复制后被重建，泳道副本与仓库就会不一致（**陈旧副本**）
  ⇒ 该类失败**看起来像产品缺陷，实则是副本陈旧**
- **修复方案**：
  1. 复验前**重建泳道**（`New-QaLanes.ps1` 会先 `Remove-Item` 整个泳道目录 ⇒ 天然消除陈旧）
  2. 或：`qa-release-encoding-redline` 等「全仓扫描面」类用例，改为**直接扫仓库**而非扫工位副本
- **防回归断言**：本条**不新增**断言，改为在回归入口的**前置自检**里加一条：
  「工位副本与仓库的 `web/dist` 资产指纹一致」，不一致则**明确报『副本陈旧』**而不是让扫描用例报红

### QA-04-content-001 [P1] 内容层仍有 30 条未研判缺陷（需产品口径）

- **状态**：DEFERRED
- **泳道**：content
- **来源**：round-01 遗留，合并为一条
- **说明**：内容层缺陷多属「口径未定」而非「代码错误」——需要产品/教学口径裁决，无法由 agent 自行判定
- **去向**：见 [unresolved.md](unresolved.md) U-002

### QA-04-harness-006 [P1] `Invoke-Native` 取不到子进程退出码（$null）⇒ **真正通过的脚本被标成 FAIL**

- **状态**：FIXED
- **泳道**：harness
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. `run-regression.ps1` 跑任意泳道
  2. 观察汇总行 —— 打印成 `(exit=)`（**空**）
- **期望**：汇总行打印真实退出码，如 `(exit=0)` / `(exit=1)`
- **实际**：`$proc.ExitCode` 为 `$null`；判定 `$rc -ne 0` 对 `$null` 恒为真 ⇒ **通过的脚本被标 FAIL**（假红），台账的通过/失败统计完全不可信
- **根因**：`Start-Process -PassThru` 返回的 `Process` 对象若未显式持有句柄，进程退出后 `ExitCode` 为 `$null`；原代码只轮询 `HasExited`（`HasExited` 可用不代表 `ExitCode` 已缓存）
- **修复方案**：
  1. `Start-Process` 之后立刻 `$null = $proc.Handle`（显式持有句柄 ⇒ 退出码可读）
  2. 兜底：仍为 `$null` 时重取一次；**再取不到就记 `-1`**（绝不当作 0=通过）
- **防回归断言**：本轮已实跑验证 —— `verify-content` → `PASS (exit=0)`；`verify-purity` → `FAIL (exit=1)`（后者是真实内容缺陷，见 QA-04-content-002）

### QA-04-harness-007 [P1] 停服务只杀 node ⇒ 常驻 Lean 工作池变孤儿进程，白占 ~9 GB

- **状态**：FIXED
- **泳道**：harness（formal / api / e2e / frontend 全部受影响）
- **首次发现**：round-04（2026-10-22）
- **复现步骤**：
  1. 跑完 formal 泳道（或服务异常退出后），`Stop-LaneServer.ps1` 只按 pid 杀 node 服务进程
  2. `Get-CimInstance Win32_Process -Filter "Name='lean.exe'"` ⇒ 仍有 `lean --server` + `lean --worker` 存活
- **期望**：停服务后该泳道的**所有**进程（含 Lean 工作池）都退出
- **实际**：服务进程 spawn 的 `lean --server`（常驻 Lean 工作池）**不随父进程退出**。每个 `lean --server` 常驻约 3 GB 内存（整套 Mathlib 环境）
  ⇒ 连续跑两轮 formal 后残留 2 个 `lean --server` + 2 个 `lean --worker` ≈ **9.1 GB** 白占
  ⇒ 实测整机空闲内存被压到 **4.8 GB / 31.5 GB**，触发 swap 抖动与 OOM 风险
- **根因**：`Stop-LaneServer.ps1` 只按 pid 文件杀 node 进程，不处理**子孙进程**；且 pid 文件可能缺失/过期（服务崩溃），此时连 pid 杀都失效
- **修复方案**（三道闸）：
  1. **子孙链收集**：按 `ParentProcessId` 递归收集服务的全部后代，先杀子再杀父
  2. **按泳道数据目录兜底**：`lean --server` 的 cmdline 含泳道 `data` 目录路径 ⇒ 精确匹配并终止残留
  3. 端口兜底杀（原已有）保留
- **防回归断言**：本轮已实跑 —— 清理前 10 个 lean 进程 / 空闲内存 4.8 GB，清理后空闲内存回到 **6.7 GB**；`Stop-LaneServer.ps1` 的"已停止"输出新增 `desc:` / `stray:` 条目
- **连带影响**：本轮同时把 `run-regression.ps1` 的 Lean worker 改为**按泳道给默认值**（formal=1，其余=0）——
  非 formal 泳道走串行路径，**每次判卷起一个 3 GB 的一次性 lean**（而不是复用常驻池），
  4 条泳道并发判卷时瞬时占用可达 12 GB。**后续轮次应改为：只让真正需要判卷的泳道并发跑**，其余串行。

## P2 缺陷

### QA-04-release-002 [P2] `Dist_Windows` / `Dist_Installer` 等发行产物留在仓库工作区，占用巨量空间

- **状态**：OPEN
- **泳道**：release
- **首次发现**：round-04（2026-10-22）
- **期望**：发行产物是构建输出，不应长期留在工作区
- **实际**：`Dist_Windows` = 12 031 MB、`Dist_Installer` / `Dist_Installer.beta2` / `Dist_Windows.beta2` / `Output_Beta` / `Output_Beta2` / `Box_for_Test` 均在根目录（`.gitignore` 已忽略，但**磁盘不回收**）
- **根因**：`.gitignore` 只解决版本控制，不解决磁盘占用；发行产物无自动清理策略
- **修复方案**：
  1. 修复 `QA-04-release-001` 后，发行产物自然降到 ~6 GB
  2. 另加「发行产物清理」约定：每轮回归前清空上一轮的 `Dist_*` / `Output_*` / `winapp_build/installer/out`
- **防回归断言**：`tools/qa/lanes/release/qa-release-payload-size.mjs`（**待建**，与 QA-04-release-001 共用）

### QA-04-harness-005 [P2] 回收站删除路径有 30 s 超时 ⇒ 大目录删除必然失败

- **状态**：OPEN
- **泳道**：harness（工具链基础设施）
- **首次发现**：round-04（2026-10-22）
- **期望**：删除一个 12 GB 目录能一次完成
- **实际**：本机受信任的删除启动器（`mavis-trash.cmd` → `mavis-trash.js`）内部对每次 PowerShell 调用设 **30 s 超时**（`runPowerShellScript` 的 `timeout: 30000`）。目录越大越慢 ⇒ 超过 30 s 被杀，PowerShell 把未捕获异常序列化成 CLIXML ⇒ 报 `failed to trash '…': #< CLIXML`，**且删除只完成一半**
- **实测边界**：16 MB 目录成功；567 MB 成功（单个 Mathlib 模块目录）；663 MB 目录失败；2 883 MB 失败
- **根因**：删除启动器的固定超时与「大目录 + 大量小文件」天然冲突（Mathlib 的 `lib\lean` 是数千个小 olean 文件）
- **修复方案**（属工具链基础设施，不在业务仓库内）：分块删除（按子目录逐个删）——本轮即用此法完成 48.9 GB 回收
- **影响**：不阻塞业务，但会让「清理临时文件」的动作比预期耗时、且看起来像失败

---

## round-05 新增缺陷（13 条）

> 详细复现与证据见 `tools/qa/ledger/round-05/<lane>.md`；此处为总池登记与状态。

### P0

#### QA-05-api-001 [P0] 畸形 Cookie 头（`learner=%` / `%zz`）让**全部 API** 对该客户端 500 —— **已修并验证**

- **状态**：**VERIFIED**（修复：`identity.js` `parseCookies` 对 `decodeURIComponent` 包 try/catch，解不开原样保留——过不了 UUID 校验走「重新签发学习者」既有分支；验证：`qa-api-error-envelope` 由 3 红 → **24/0 全绿**，`verify-cookie` 7/0 无回归）
- **根因**：`identity.js:15` 裸 `decodeURIComponent` 抛 URIError → Express 4 中间件未捕获 → 500；一个字节即可让该客户端所有接口（含 `/api/health`）全挂。

#### QA-05-e2e-001 [P0] `redactPaths` 兜底脱敏**误伤相对路径**（`a/b/c.lean:3:1:` → `ac.lean:3:1:`）—— **已修并验证**

- **状态**：**VERIFIED**（修复：`compile.js` POSIX 兜底正则加锚 `ABSL`——POSIX 绝对路径必须出现在非路径字符之后，相对路径中段不再被撕碎；验证：新哨兵 `qa-e2e-redaction-negative` **29/0 全绿**（相对路径/散文斜杠/Mathlib 命名空间原样保留 + 阴性对照 + 变异自证），`qa-e2e-judge-redaction` 55/0、`qa-formal-path-redaction` 同步复验无回归）
- **与 QA-04-api-005 的关系**：同函数两个相反方向的面（漏脱 vs 误伤），本轮一并修复（见 QA-04-api-005 的 VERIFIED 记录）。

### P1

#### QA-05-content-001 [P1] `logic-engine.js` 切分集不含全角逗号 ⇒ 中文多选作答整串当一个选项判错 —— **已修并验证**

- **状态**：**VERIFIED**（修复：`toList` 切分集 `[,;；]` → `[,，;；]`；验证：`qa-content-logic-engine-boundary` 26/1 → **27/0 全绿**，含题库 35 题全量真值回归——`logic-u04-e04/e07`（项内含逗号）不受影响（UI 侧按数组提交）；`qa-content-logic-parity` 14/0 无回归）
- **影响面**：题库 11 道 set-equal 多选题在中文逗号作答下全军覆没。

#### QA-05-formal-001 [P1] 降级路径编译超时只杀 lake 不杀 lean 孙进程 ⇒ 孤儿 lean 3–4 GB 烧 CPU，判卷请求悬挂 ≥300 s —— **已修并验证**

- **状态**：**VERIFIED**（修复：`compile.js` `runLegacy` 超时改 `taskkill /PID <pid> /T /F` 杀**进程树** + 超时+5 s 宽限后**强制收口**（不等 close——lean 继承的 stdio 管道使 close 永不触发），输出「判卷超时（>N s），已终止编译进程」；验证：`qa-formal-concurrency-timeout` 由 18/2 → 全绿，判卷请求最迟 COMPILE_TIMEOUT+5 s 收口，无 fetch failed）
- **证据**：隔离 probe 三次独立佐证（复现脚本 `tmp/qa-harness/05/formal/work/_probe_legacy_crash.mjs`）。

#### QA-05-e2e-002 [P1] 必跑基线 `verify-v15/v16` 只认 argv 且默认 5175，不认 `C5_BASE_URL` ⇒ 回归入口下必崩 —— **已修并验证**

- **状态**：**VERIFIED**（修复：两脚本 BASE 改 `process.env.C5_BASE_URL || argv[2] || 5175`（与 `verify-api` 同口径）；验证：回归入口下 v15=35/0、v16=158/0 实际执行，无 ECONNREFUSED）

#### QA-05-e2e-003 [P1] `verify-v16` 章节目录断裂时**静默回落 7 章** ⇒ 断言 158→86 缩水仍全绿（假绿面）—— **已修并验证**

- **状态**：**VERIFIED**（修复：内容根优先取 `C5_CONTENT_DIR`；目录缺失或章数 <12 时**响亮失败**（exit 2 + 明确报错），拒绝静默回落；验证：工位内 158 断言全量执行）

#### QA-05-e2e-004 [P1] `/api/view/chapters/:key` 的 `entries[].statement` 泄 `ComplexToolkit`（v15 唯一红项，round-03 起持续）—— **已修并验证**

- **状态**：**VERIFIED**（修复：`viewEntry` / outline 投影改为 `stripLibNames(learnerProse(e.statement))`——statement 是数学陈述本身、不参与任何判卷口径（round-03 已实证不进 checkFills/checkL2），叠加库名中性化不损判卷；验证：**verify-v15 由 34/1 → 35/0 全绿**）
- **注**：同响应的 `holes[].prompt` 泄漏是另一条（QA-04-content-002，OPEN，属 U-008 答案面豁免口径）。

#### QA-05-frontend-001 [P1] `useLiveReview` 乱序覆盖：晚到 stale 响应无条件 setReview，把新结果顶掉且无自愈 —— **源码已修，bundle 验证被环境阻塞（U-013）**

- **状态**：FIXED（修复：引入 `shownVersion` 追踪——晚到响应仅当「更新的结果尚未显示」时以 stale 形式展示，否则丢弃；哨兵 `qa-frontend-livereview-stale` 20 断言中 7 项已钉住的行为保持绿，「乱序覆盖」断言待 dist 重建后转绿）

### P2 / P3

#### QA-05-frontend-002 [P2] 打开练习视图即对 9 张 L3 卡各发一次实时审查（零输入 9 次真实编译）—— **源码已修，bundle 验证被环境阻塞（U-013）**

- **状态**：FIXED（修复：`useLiveReview` 增加**骨架基线**——按 taskKey 记录打开时的骨架代码，只有与骨架不同的代码才进入去抖；根因是全空挖空的骨架也非空）

#### QA-05-frontend-003 [P2] `purity-lexicon.js` 代码位豁免可被单个半角标点击穿（`字段:taskKey`、`(unitId)` 逃过 scanCode）—— OPEN

- **状态**：OPEN（round-04 已红未编号，round-05 补登记；修复需词表结构化设计（豁免的边界从「同行含代码字符」收紧为「真实代码上下文」），排 round-06）

#### QA-05-release-001 [P2] 自检**中断路径**诊断空白：带自检覆盖安装被回退时无任何步骤日志、selfCheck 全 `not-applicable` —— OPEN

- **状态**：OPEN（对照：purity 能跑完的路径有 `1-purity.log+summary.json` 且如实记 fail——两路径证据均在盘；修复排 round-06，涉及 `tools/update/selfcheck.ps1` 中断留痕）

#### QA-05-api-002 [P3] `/api/textbook/:key` 对穿越形态编码键不拒绝：剥数字回退 Ch00 ⇒ 200 返回不存在的资源 —— **已修并验证**

- **状态**：**VERIFIED**（修复：键位白名单 `/^[a-z0-9-]{1,32}$/i` 先于任何回退逻辑拒绝 → 404 JSON；无实际越权读、零敏感泄露；`qa-api-error-envelope` 全绿覆盖）

#### QA-05-api-003 [P3] 空值查询参数被当「无过滤」：`/api/notes?stepId=`、`/api/discussions?chapterKey=` 全量下发 —— **已修并验证**

- **状态**：**VERIFIED**（修复：参数「存在但为空串」按有过滤处理（返回空集），仅「参数不存在」才全量；`qa-api-error-envelope` 全绿覆盖）

---

## round-09 新增缺陷（8 条）

> 本轮为**开源前收口轮**：只修「阻断发布」与「对外可交付性」两类问题；证据见 `tmp/qa-harness/09/<lane>/evidence/` 与 `tmp/release-prep/logs-round09/`。
> round-09 core4 全量回归 19/105 红，与 round-08 的 19 条**逐脚本完全同集**（无新增红、无消失红、无未登记红），证明本轮的仓库改动未引入回归。

### P1

#### QA-09-release-001 [P1] `publish.ps1` 的端口回退没有传给服务端 ⇒ 回退端口上起的服务与门禁探测的端口不是同一个 —— **已修，待 release 组复核**

- **状态**：FIXED（修复：启动前注入 `PORT` 环境变量、`finally` 还原；验证待 `qa-release-publish-gate` 在 round-09 release 工位复核）
- **根因**：`$startServer` 在 5175 被占时会回退到范围内其它端口，但**只改了本地变量**去拼 URL，子进程仍按默认/硬编码端口监听 ⇒ 「服务起来了」与「门禁在探它」是两条不同的通道，门禁可能对着空白端口超时。
- **影响**：端口被占的机器上，publish 十项会给出误导性的失败（看起来像功能坏了，实际是探错了端口）。

#### QA-09-release-002 [P1] `publish.ps1` 调 `verify-e2e.ps1` 时 `2>&1` 在 `$ErrorActionPreference='Stop'` 下被 stderr 中断 —— **已修，待 release 组复核**

- **状态**：FIXED（修复：调用期间把 `$ErrorActionPreference` 降为 `Continue`，调用后还原；不改变退出码判据）
- **根因**：PowerShell 在 `Stop` 偏好下会把**重定向到 stdout 的 stderr 行**当成终止性错误抛出，于是子脚本即使正常输出告警也会把父脚本打断在半路。
- **影响**：e2e 门禁在「有告警但通过」的情况下被误判为 publish 失败。

#### QA-09-release-003 [P1] `verify-e2e.ps1` 固定 `sleep 3` 后直接请求，且失败仍 `exit 0` ⇒ **永久假绿** —— **已修，已实测**

- **状态**：FIXED（修复：最多 60 s 的 `/api/health` 轮询 + `catch` → `exit 1`）
- **根因**：两个缺陷叠加：（a）冷启时间不可预测（安静机器 6.1 s、高负载实测 37 s），固定 3 s 必然在慢机上打空；（b）脚本没有把「请求失败」翻译成非零退出码 ⇒ 回归入口只会看到 exit 0。
- **实测**：负例（服务不起）exit=1 / 62 s；正例 exit=0 / 38 s。**假绿面已封**。

#### QA-09-release-004 [P2] `publish.ps1` 的就绪窗口预算（40 s）低于高负载实测冷启（37 s）—— **已修**

- **状态**：FIXED（40 s → 90 s，注释写明「安静机器冷启约 6 s，高负载实测 37 s」）
- **说明**：这与 QA-09-release-003 的 60 s 轮询是**两层预算**：内层（verify-e2e 自身轮询）负责判死，外层（publish 等待窗口）负责不起冲突。两者都放宽后，慢机不再把「慢」误报成「坏」。

#### QA-09-e2e-001 [P1] FE-7 环境指引条的 `href="docs/环境配置.md"` 在服务端托管形态下**恒 404** —— **已修并验证**

- **状态**：VERIFIED（修复：`server/index.js` 在 `/api` 兜底 404 之后加单文件路由 `app.get('/docs/:file')`，仅放行 `环境配置.md`，其余 404 文本；`sendFile` 带 `Cache-Control: no-cache`）
- **根因**：`web/src/App.jsx:55` 用的是**相对路径**，而相对路径在「服务端托管 dist」形态下会解析成 `/docs/...`，服务端没有这个静态目录 ⇒ 用户点「参阅《环境配置指南》」必落地到 404 页。
- **关键教训（写进门禁注释）**：Express 4.22.3 的**字符串字面量路由**匹配的是**未解码**路径，`app.get('/docs/环境配置.md')` 永远不命中（浏览器发百分号编码）⇒ 必须用参数路由再比对参数值。
- **验证**：新增 `tools/qa/lanes/e2e/qa-e2e-env-guide-route.mjs` **15/0**；round-09 e2e 泳道实跑 PASS；`node --check` 通过。
- **配套**：`tools/qa/New-QaLanes.ps1` 在建工位时把 `docs\环境配置.md` 复制进每条泳道（否则工位内没有该文件，路由测的是 404 分支）。

### P2

#### QA-09-frontend-001 [P2] `qa-frontend-purity-leak.mjs` 的 `functionalProbes` 硬编码含 `norm_num`，与 `QA-04-frontend-004` 的判定相反 —— OPEN

- **状态**：OPEN（本轮审查发现、未修：改它等于改门禁判据，属「不削弱测试」红线内的待裁定项；已记入本轮已知限制）
- **说明**：同一门禁内部对「`norm_num` 是否算内部术语」自相矛盾，会让该脚本的红/绿取决于探针命中顺序而非真实纯度。

#### QA-09-release-005 [P1] `publish.ps1` 第 ⑪ 项拿反斜杠 zip 条目名比对正斜杠常量 ⇒ 合格包被判「缺少 runtime/node.exe」 —— **已修并实测**

- **发现方式**：第 ⑪ 项首次真跑即红（`publish3` 日志），而 `build\reports\pack-1.6.1.json` 明确 `runtime.included=true`、stage 内 `node.exe` 89.2 MB 真实存在 —— 门禁在正确的包上误报。
- **根因**：Windows 侧压缩把条目名写成 `runtime\node.exe`；`$entryNames -contains 'runtime/node.exe'` 恒假。误报方向会把「随行可用」直接判死。
- **修复**：读条目时 `$_.FullName.Replace('\','/')` 归一化后再比对。
- **验证**：工位 11 项全过，第 ⑪ 项 detail 为 `node v24.21.0`（`publish4`）。

#### QA-09-release-006 [P1] `publish.ps1` 端到端回归前不等端口释放 ⇒ 抢不到 5175 时 `verify-e2e` 抛「Cannot index into a null array」，整段记为脚本异常中止 —— **已修并实测**

- **发现方式**：工位 publish 第 3 次真跑，端到端一项耗时 **8 分钟**后红，detail 为 `硬指标失败项：1（端到端脚本异常中止…Cannot index into a null array.）`；单独跑同一脚本（端口干净）**90 s / 硬指标失败项 0** 通过。
- **根因**：前一轮「本地版」服务刚 `Stop-Process`，端口未释放；`verify-e2e` 自起服务 bind 失败，请求拿到空响应，`$un.units[0]` 对 null 取下标。
- **修复**：调用 `verify-e2e` 前轮询端口至空闲（24×500ms，最多 12 s）。
- **验证**：工位复跑，端到端 PASS（`硬指标失败项：0`），全程 120 s（原 8 分钟+）。

### 本轮审查发现（未登记为缺陷，仅备忘）

- 回归入口**没有独立 lint 步骤**：语法级问题只能靠各脚本自己 `node --check` 兜住。
- `tmp/` 下有 5 个 0 字节垃圾文件（`$null`、`{const`、`{try{const`、`console.log('---'`、`x.taskKey`）与 `probe-leak7.mjs`：均为历史误重定向产物，已被 `.gitignore` 覆盖，删除属破坏性操作，本轮未动。

---

## 待建断言清单（防回归缺口）

| 断言 | 覆盖缺陷 | 状态 |
|---|---|---|
| `tools/qa/lanes/harness/qa-harness-selfcheck.mjs` | QA-04-harness-004 | 待建 |
| `tools/qa/lanes/release/qa-release-payload-size.mjs` | QA-04-release-001 / -002 | 待建 |
| `tools/qa/lanes/harness/qa-harness-lane-size.mjs` | QA-04-harness-002 | 待建 |
| `qa-formal-worker-memory.mjs`（round-05 已建） | QA-04-formal-002 | ✅ 已建（5 次复现峰值 21.6 GB） |
| `qa-formal-degrade-diagnosis.mjs`（round-05 已建） | QA-04-formal-006 | ✅ 已建（离线构造未复现，哨兵定型保留） |
| `qa-release-desktop-phase-machine.mjs`（round-05 已建） | desktop-update 阶段机零断言 | ✅ 已建（33/0 全绿） |
| `qa-api-error-envelope.mjs` / `qa-api-store-data-loss.mjs`（round-05 已建） | 请求信封维度 / QA-04-api-002 常驻哨兵 | ✅ 已建（24/0 / 19/0） |
| `qa-e2e-redaction-negative.mjs`（round-05 已建） | QA-05-e2e-001 常驻哨兵 | ✅ 已建（29/0） |
| `qa-content-logic-engine-boundary.mjs` / `qa-content-l2-criteria-boundary.mjs`（round-05 已建） | 归一化边界 / checkL2 分支 | ✅ 已建（27/0 / 33/0） |
| `qa-frontend-livereview-stale.mjs`（round-05 已建） | QA-05-frontend-001 常驻哨兵 | ✅ 已建（20 断言；「乱序」项待 dist 重建转绿） |
