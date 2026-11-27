# round-05 · api 泳道报告（请求信封维度 + 损坏数据哨兵 + QA-04-api-004 假绿修复）

> 执行人：round-05 api 泳道测试 agent（只测不改产品）
> 日期：2026-10-26 ｜ 工位：`tmp/qa-harness/05/api/`（New-QaLanes.ps1 预建）｜ 端口 6220 ｜ Lean worker=1
> 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 05 -Lanes api -TimeoutSeconds 1800`
> （首轮全量 + 修复测试资产后 `-Only qa-api-answerability-level,qa-api-store-data-loss,qa-api-local-web-parity,qa-api-error-envelope` 复跑一轮；`results.jsonl` 每脚本只留最终轮，中间迭代已挪 `results.dev-iterations.jsonl`）
> 结果：**23 脚本 / 18 通过 / 5 失败**（4 个产品相关红 + 1 个 BLOCKED）；断言级 **349 passed / 17 failed**
> （round-04 为 20 脚本 / 301 过 / 14 红；增量 = 本轮新增 2 脚本 +29 过 / +4 红，answerability-level 修复后 +2 过，local-web-parity 复绿）
> 判卷密集的 `qa-api-answerability-level` 真实判卷 302 次（151 真值 + 151 错误填答）仅 **102 s**（工作池路径）；整轮脚本累计约 2.4 min

---

## ① 覆盖范围与测试点

基线 21 脚本（3 个 verify 基线 + 18 个既有 lane 脚本）+ 本轮新增 2 个 = 23。

### 新增脚本 1：`tools/qa/lanes/api/qa-api-error-envelope.mjs`（P0，needServer，24 断言：20 过 / 4 红）

落实 `tmp/qa-harness/04/new-test-ideas.md` §3(1)。测试点（裸 fetch 发畸形头 + node:http 直发原始路径，两腿互补）：

| 组 | 断言数 | 覆盖 | 结果 |
|---|---|---|---|
| ① 畸形 Cookie 头 | 2 | `learner=%` / `%E0%A4%A` / `%zz` × `/api/health`+`/api/me` 必须 2xx/4xx 不得 500；对照组合法百分号编码（`%E4%B8%AD`）仍 200（证明破坏仅限解码抛错路径） | **红 → QA-05-api-001**（6/6 全 500） |
| ② 畸形 JSON 体 | 3 | `{not json` / `{"a":}` × 8 条 POST 路由（progress/notes/answers/l2check/judge/review/view/progress/view/notes）→ 400+JSON+error | 全绿（统一错误中间件正常） |
| ③ Content-Type 信封 | 3 | text/plain 携合法 JSON 文本 / 缺 Content-Type / application/json+空体 → 4xx JSON 不得 500 | 全绿 |
| ④ 超大体 | 2 | 3 MB → 413+JSON+error | 全绿（`提交内容过大，请精简后重试`） |
| ⑤ 方法错配 | 2 | PUT progress / POST health / GET notes/:id / DELETE notes 无 id → 4xx+JSON | 全绿（404 JSON 兜底） |
| ⑥ 查询参数语义 | 4 | `?stepId=` 空值不得全量；对照无参数=全量；`?stepId=__no_such__`=空集；`?chapterKey=` 空值不得全量（先种 1 帖保证判别力） | **2 红 → QA-05-api-003**（空串被当「无过滤」） |
| ⑦ 路径穿越 | 4 | fetch 腿（WHATWG 客户端规范化→`/etc/passwd`→SPA 200，记录该事实+无敏感内容）；http 腿原始路径 4 变体（`../../etc/passwd` / `%2e%2e%2f` / `..%2f..%2fetc%2fpasswd` / 反斜杠变体）→ 4xx + 无 root:/盘符/仓库名/用户名 | **1 红 → QA-05-api-002**（3 个编码变体 200）；敏感内容零泄露 |
| ⑧ 错误体统一性 | 4 | 全量错误响应 application/json / 含 error / 无堆栈（`at fn (`）/ 无绝对路径·仓库名·用户名 | 全绿（31 个错误响应全合规） |

### 新增脚本 2：`tools/qa/lanes/api/qa-api-store-data-loss.mjs`（P0，needServer，19 断言：**全绿**）

落实 new-test-ideas §3(2)，**自此是 QA-04-api-002（损坏数据静默覆盖，round-04 已修）的常驻哨兵**。
损坏模式采用**前缀损坏**（毁文件头 22 字节）：JSON 必然解析失败触发保留路径，而正文几乎全存——「可找回」断言才有判别力（preserveCorrupt 保留的是损坏时的字节，不是原始数据；原始数据在损坏发生那一刻就已失去）。

| 组 | 断言数 | 覆盖 |
|---|---|---|
| learners 损坏读路径 | 4 | 读不 5xx；`.corrupt-<ts>` 保留且 **rename 保真**（字节逐一致、原位消失）；保留件里可找回哨兵数据（2 笔记+书签）；服务端日志可见信号 |
| 损坏后写入 | 3 | POST 2xx（空分桶重建允许）；保留件数量/大小/mtime 原样不被销毁；新分桶合法且不含旧笔记（旧数据只活在保留件里） |
| 人工恢复流程 | 1 | 修复保留件内容 → 改名回原位 → 哨兵笔记全部回来、无新 .corrupt |
| 两腿对拍 | 3 | 文件不存在（新学习者 200+{}，**不**产生 .corrupt）vs 文件损坏（产生 .corrupt）行为可区分 |
| discussions 同病同测 | 4 | 种子帖→损坏→读 200+保留件含哨兵帖→损坏后再发帖不销毁保留件 |
| 现场恢复 | 4 | 无 .corrupt-*/.qa-bak-* 残留、原文件字节一致、恢复后数据可读（破坏动作前 `fs.copyFileSync` 备份，测完恢复） |

### 测试资产修复：`qa-api-answerability-level.mjs`（QA-04-api-004 假绿，7 断言全绿）

- 新增**判别力守卫①**：真值阶段判卷成功数 ≥ 50，否则脚本必须红（message 标注 `ENV_DEGRADED`）——round-03 式「编译全失败但 5/5 通过」的假绿不可能再发生；
- 新增**判别力守卫②**：错误填答阶段判卷成功样本 ≥ 5（基线实测 9/151：错误填答大多**本来就不该编译**，如 `__qa_wrong_fill__` 是非法 Lean，能编译的只剩「合法但证不出来」的 tactic 变体；阈值不得照抄真值阶段的 50——首轮设 50 误红过一次，已校准，见 §⑦）；
- 环境编译失败（failed to read file / olean / out of memory）计为 **BLOCKED** 并在汇总行**显式计数**（`BLOCKED(环境编译失败)=N`）。
- 本轮实跑：真值 **151/151 判卷成功**、0 产品失败、0 环境失败、102 s（对照 round-03 假绿轮：418 ms / 判卷成功 104 / 环境失败 47）。

---

## ② 执行明细表（23 项，来自 `tmp/qa-harness/05/api/evidence/results.jsonl`，每脚本仅最终轮）

| # | 脚本 | exit | 断言 过/红 | 耗时 | 判定 |
|---|---|---|---|---|---|
| 1 | server/verify-api.mjs | 0 | 17/0 | 226ms | PASS |
| 2 | server/verify-cookie.mjs | 0 | 7/0 | 192ms | PASS |
| 3 | server/verify-edition.mjs | 0 | 2/0 | 187ms | PASS |
| 4 | tests/qa-api-answerability-criteria.mjs | 0 | 8/0 | 1.3s | PASS |
| 5 | tests/qa-api-answerability-level.mjs | 0 | 7/0 | 102s | PASS（QA-04-api-004 修复 + 守卫生效；真值 151/151 判卷成功） |
| 6 | tests/qa-api-concurrent-writes.mjs | 0 | 9/0 | 393ms | PASS（**QA-04-api-001 复验绿**；QA-04-api-003 本轮未复现，见 §⑤） |
| 7 | tests/qa-api-delete-surface.mjs | 0 | 12/0 | 252ms | PASS |
| 8 | tests/qa-api-delivery-surface-rules.mjs | 1 | 42/3 | 1.4s | FAIL = **B**（与 round-04 逐字一致） |
| 9 | tests/qa-api-error-envelope.mjs | 1 | 20/4 | 266ms | FAIL = **A**（QA-05-api-001/002/003，见 §③） |
| 10 | tests/qa-api-hotreload-taskkey.mjs | 0 | 9/0 | 11.7s | PASS |
| 11 | tests/qa-api-isolation-idempotency.mjs | 0 | 44/0 | 285ms | PASS |
| 12 | tests/qa-api-judge-backpressure.mjs | 0 | 6/0 | 20.6s | PASS |
| 13 | tests/qa-api-l2-alias-equivalence.mjs | 0 | 11/0 | 852ms | PASS |
| 14 | tests/qa-api-local-edition.mjs | 2 | –（BLOCKED） | 103ms | **D**（BLOCKED，与 round-04 同款，见 §④） |
| 15 | tests/qa-api-local-web-parity.mjs | 0 | 8/0 | 5.4s | PASS（清淤+现场恢复修复后复绿；round-04 为 8/0） |
| 16 | tests/qa-api-prose-coverage.mjs | 1 | 7/8 | 1.5s | FAIL = **B**（与 round-04 逐字一致） |
| 17 | tests/qa-api-prose-semantics.mjs | 0 | 12/0 | 1.7s | PASS |
| 18 | tests/qa-api-round02-regression.mjs | 1 | 12/2 | 861ms | FAIL = **B**（R4c/R4d，与 round-04 逐字一致） |
| 19 | tests/qa-api-static-fallback.mjs | 0 | 28/0 | 215ms | PASS |
| 20 | tests/qa-api-store-data-loss.mjs | 0 | 19/0 | 359ms | PASS（**新增**；QA-04-api-002 常驻哨兵，全绿） |
| 21 | tests/qa-api-validation-matrix.mjs | 0 | 18/0 | 531ms | PASS |
| 22 | tests/qa-api-view-write-matrix.mjs | 0 | 13/0 | 231ms | PASS |
| 23 | tests/qa-api-view-writes.mjs | 0 | 38/0 | 231ms | PASS |

**合计**：18 通过 / 5 失败（其中 1 个为 BLOCKED 环境项）；断言 349 过 / 17 红。
17 条红灯分布：error-envelope 4（全部 A 类新缺陷）｜prose-coverage 8（B）｜delivery-surface-rules 3（B）｜round02-regression 2（B）。

---

## ③ 缺陷清单

### A. 新产品缺陷（本轮登记 3 条）

#### QA-05-api-001 [P0] 畸形 Cookie 头 → `parseCookies` 抛 URIError → **全部 API 对该客户端 500**

- **泳道**：api
- **复现步骤**：
  1. `curl -i http://localhost:6220/api/health -H "Cookie: learner=%"`（或 `%E0%A4%A`、`%zz`）
  2. 观察响应
- **期望**：2xx 或 4xx（非法 cookie 应视为「重新签发学习者」或显式拒绝），绝不允许 500
- **实际**：**500**，`{"error":"服务内部错误"}`；三种畸形头 × 两个端点（/api/health、/api/me）**6/6 全 500**。
  身份中间件挂在全部路由之前 ⇒ 一个字节的畸形 Cookie 让**整个 API**（含健康检查）对该客户端不可用
- **最小复现 + 服务端日志栈**（`tmp/qa-harness/05/api/logs/server.err.log`）：
  ```
  [api] 内部错误： URIError: URI malformed
      at decodeURIComponent (<anonymous>)
      at file:///C:/…/tmp/qa-harness/05/api/server/identity.js:15:44
      at Array.forEach (<anonymous>)
      at parseCookies (…identity.js:11)
  ```
  6 次请求 = 6 条该日志（见 `evidence/qa-api-error-envelope.json` 的 `serverLogEvidence`）
- **根因初判**：`Channal_5_Windows/server/identity.js:15` —— `decodeURIComponent(p.slice(i+1).trim())` 对孤立 `%`、截断的 UTF-8 序列、非法十六进制位抛 `URIError`，中间件未捕获；Express 4 把同步异常交给错误中间件，`err.status` 缺失 ⇒ 兜成 500
- **对照实验**（已留证）：合法百分号编码 `learner=%E4%B8%AD`（解码成功、非 UUID）→ 200 正常 ⇒ 破坏面**仅限**「解码抛错」这一步
- **建议改法**：`parseCookies` 里对每段 `decodeURIComponent` 包 try/catch，解码失败时**保留原始字符串**（或丢弃该对）；cookie 不合法本就该走「重新签发学习者」分支（`!id || !UUID_RE.test(id)`），没有任何理由 500
- **证据**：`tmp/qa-harness/05/api/evidence/qa-api-error-envelope.{json,out.log,err.log}`
- **防回归断言**：`tools/qa/lanes/api/qa-api-error-envelope.mjs` ①段（本条就是它要抓的）

#### QA-05-api-002 [P3] `/api/textbook/:key` 对穿越形态的键不拒绝：剥数字回退 Ch00 ⇒ **200 返回不存在的资源**

- **泳道**：api
- **复现步骤**（node:http 直发原始路径；fetch 会被 WHATWG URL 在客户端折叠成 `/etc/passwd`）：
  1. `GET /api/textbook/%2e%2e%2f`（解码后 key=`../`）
  2. `GET /api/textbook/..%2f..%2fetc%2fpasswd`（key=`../../etc/passwd`）
  3. `GET /api/textbook/%2e%2e%5c%2e%2e%5cetc%2fpasswd`（反斜杠变体）
- **期望**：404 JSON（这些都不是合法教材键）
- **实际**：**200 JSON**，`{"key":"../../etc/passwd","file":"Ch00_Lean4与形式化数学入门.qmd","markdown":…}` —— 键里的数字被剥空 → `padStart('00')` → 恰好匹配 Ch00 教材 → 把 Ch00 正文当作「`../../etc/passwd`」的响应返回；未编码的多段 `../..` 变体（路由不匹配多段）反而正确 404
- **根因初判**：`Channal_5_Windows/server/index.js:268` —— 回退分支 `key.replace(/[^0-9]/g, '').padStart(2,'0')` 对**任意**非章键输入都静默折叠成某个章号，没有「键必须真实存在」的前置校验
- **实际影响评估**：**无越权读**（文件名来自 `readdirSync` 白名单正则；`aggregateChapterMarkdown` 是 Map 查表）——响应体经查零敏感内容（无 root:/盘符/仓库名/用户名）。属语义/加固类：请求 `../../etc/passwd` 得到 200+Ch00 内容，缓存/网关可能缓存错内容，且把「键不存在」静默改写成「返回别的资源」
- **建议改法**：`/api/textbook/:key` 先按真实章节键集合校验（course 里存在才继续），不存在一律 404 `neutralMessage(404)`；顺带把数字回退分支收紧为「仅规范章键形态（如 ch00..chNN）」
- **证据**：`tmp/qa-harness/05/api/evidence/qa-api-error-envelope.json` 的 `traversal.httpLeg`
- **防回归断言**：`tools/qa/lanes/api/qa-api-error-envelope.mjs` ⑦段

#### QA-05-api-003 [P3] 空值查询参数被当作「无过滤」：`?stepId=` / `?chapterKey=` 全量下发（跨泳道同根合并一条）

- **泳道**：api
- **复现步骤**：
  1. 学习者写 2 条笔记（挂步骤 + 全局），`GET /api/notes?stepId=`
  2. 讨论区先种 1 帖，`GET /api/discussions?chapterKey=`
- **期望**：空集或明确口径——空串是「过滤条件为空」，不得回退成「不过滤」
- **实际**：`/api/notes?stepId=` 返回**全部** 2 条；`/api/discussions?chapterKey=` 返回**全部** 31 条。对照 `?stepId=__no_such_step__` 正确返回空集 ⇒ 缺的只是「空串」这一档
- **根因初判**：`Channal_5_Windows/server/index.js:189`（notes）与 `:235`（discussions）—— `req.query.stepId ? list.filter(…) : list` 用真值判断，空字符串 falsy ⇒ 与「参数缺失」不可区分
- **实际影响**：客户端表单字段为空时（如未选步骤就提交筛选），用户看到的是**全量**数据而非空集——对笔记是隐私面（把别的步骤的笔记全抖出来），对讨论区是口径面。属低危语义缺陷
- **建议改法**：改为 `'stepId' in req.query` 判定存在性：参数存在（含空串）即走过滤（空串匹配不到 ⇒ 空集）；或显式 400「stepId 不得为空」
- **证据**：`tmp/qa-harness/05/api/evidence/qa-api-error-envelope.json` 的 `querySemantics`
- **防回归断言**：`tools/qa/lanes/api/qa-api-error-envelope.mjs` ⑥段（notes + discussions 两断言）

### B. 已知缺陷复现映射表（断言与 round-04 逐字一致，证据路径即可）

| 脚本 | 红断言 | 对应已知缺陷 | 证据 |
|---|---|---|---|
| qa-api-delivery-surface-rules（3 红） | P08×quiz.taskText 未净化（SSOT ×5）；P08×quiz.hole.prompt 未净化（SSOT ×4）；P03a 库名措辞散文面不统一（8 面中 5 面保留原样） | `QA-04-content-002` 族（下发层净化未覆盖 quiz.taskText / holes[].prompt） | `tmp/qa-harness/05/api/evidence/qa-api-delivery-surface-rules.{out,err}.log` |
| qa-api-prose-coverage（8 红） | 散文字段未净化 13 类；holes[].prompt ×10 P03/P08；骨架注释 ×39；参考解析 code ×48；unitId/练习 id 内部标识；unitId 字段名 ×2；「必须改内容」仍 72 处 | `QA-04-content-002`（holes[].prompt）/ `QA-04-content-005`（内容层 188 处，其中 72 处须改内容）/ `QA-04-frontend-003`（view 域字段名未投影）/ `QA-04-frontend-005`（logic-u01 契约口径待裁） | `tmp/qa-harness/05/api/evidence/qa-api-prose-coverage.{out,err}.log` |
| qa-api-round02-regression（2 红） | R4c：5 条 view 写路由关联键**类型错**返回 404 而非契约明示的 400（progress/judge/review/answers/l2check）；R4d：judge/l2check 的其它字段错误返回 200 而非 400 | round-04 即红（同款 R4c/R4d，`tmp/qa-harness/04/api/evidence/qa-api-round02-regression.err.log` 逐字一致），属 view 写路由错误码口径与契约声明的既有分歧，未单独立 ID | `tmp/qa-harness/05/api/evidence/qa-api-round02-regression.{out,err}.log` |

### C. 测试脚本自身缺陷（本轮由本 agent 修复，详见 §⑦）

| 项 | 处置 |
|---|---|
| answerability-level 错误阶段守卫阈值误设 50（首轮假红） | 校准为 5（基线 9/151），已复跑转绿 |
| store-data-loss 种子帖现场快照取在种子**后** ⇒ 残留 chapterKey:null 帖污染全局讨论区 | 快照移到种子前；恢复语义改「原样字节/原不存在则删文件」 |
| error-envelope SENSITIVE 正则误报（`http://` 的 `p:/` 命中盘符模式） | 加 lookbehind `(?<![A-Za-z0-9])` |
| error-envelope 讨论区断言在空讨论区上无判别力 | 先种 1 帖再测（并备份/恢复） |
| 首轮冒烟遗留的 3 条哨兵讨论帖把 local-web-parity 打红 | 清淤移除（33→30 条，null-chapterKey 0）+ 上述修复 ⇒ parity 复跑 8/0 复绿 |

### D. 环境失败（BLOCKED，不算产品失败）

见 §④。

---

## ④ 环境阻塞项

| 项 | 现象 | 与 round-04 对比 | 判定 |
|---|---|---|---|
| qa-api-local-edition | `BLOCKED: 未发现本地版实例基址（既无 C5_LOCAL_BASE_URL，也无 logs/server-local.out.log 启动记录）`，exit=2，0 断言执行 | round-04 同款（exit=2, 0/0） | **D**：该脚本依赖一个已启动的 local 版实例，回归入口没有对应的启动编排。**非产品缺陷**，但连续两轮 0 断言 ⇒ 建议下轮作为测试资产修复（脚本自起 local 实例，同 `qa-api-local-web-parity` 的自建实例手法），否则本地版数据清除面持续零覆盖 |
| Lean 环境 | 本轮无环境编译失败（answerability-level：产品失败 0 / 环境失败 0 / BLOCKED 0） | round-04 曾有环境失败 | 无阻塞 |
| 内存红线 | 全程空闲物理内存 ≥ 8.5 GB（worker=1，无并发判卷）；结束时 8.6 GB；相邻的 release 泳道服务（另一 agent）在跑，其 lean 池与本泳道无干扰 | — | 无阻塞 |

---

## ⑤ 结论

1. **round-04 修复复验**：
   - **`QA-04-api-001`（并发写 EPERM 500）✅ 修复保持**：`qa-api-concurrent-writes` 9/9 全绿；两轮运行的服务端日志 **EPERM 次数 = 0**；`data/learners/` 目录 **`.tmp` 残留 = 0**（唯一临时名 + renameWithRetry 有效）。
   - **`QA-04-api-002`（损坏数据静默覆盖）✅ 修复保持**：新常驻哨兵 `qa-api-store-data-loss` **19/19 全绿**——损坏件被保留为 `*.corrupt-<ts>` 且 **rename 保真**、后续写入不销毁保留件、人工恢复流程（修复保留件→改名回位）数据完整回来、讨论区同病同测通过、「不存在 vs 损坏」两腿可区分、服务端日志有可见信号（`[store] 学习数据文件损坏`）。
   - **`QA-04-api-003`（读-改-写丢失更新）本轮未复现**：`qa-api-concurrent-writes` 的「无丢失更新」断言通过（round-04 泳道内曾红、missingNotes:11；round-99 修复复验也未复现）。**维持 OPEN**——该缺陷是时序依赖的：`renameWithRetry` 的退避窗口客观上降低了交错概率，但「读-改-写按学习者串行化」仍未实现，高并发窗口下仍可复发（见 §⑥ 建议 4）。
   - **`QA-04-api-004`（answerability 假绿）✅ 已修（测试资产）**：两道 ENV_DEGRADED 守卫落地并实跑验证——真值阶段 **151/151 判卷成功**（守卫过）、102 s 真实判卷 302 次；round-03 那种「编译全失败却 5/5 通过」的假绿从机制上不可能再发生。
2. **请求信封维度（此前零覆盖）首轮落地**：畸形 JSON / Content-Type / 大体 / 方法错配 / 错误体统一性**全部合格**（round-02 修的统一错误中间件经受住了 8 路由 × 多形态的系统性轰炸）；**唯一破口是畸形 Cookie 头**（QA-05-api-001，P0）——一个字节让全部 API 对该客户端 500。
3. **路径穿越无实际越权**：4 变体零敏感内容泄露；但 3 个编码变体返回 200+Ch00 内容（QA-05-api-002，P3 语义/加固）。
4. 其余 13 条红灯全部为 **round-04 已知项复现**（断言逐字一致），无已知缺陷恶化，也无假绿。

---

## ⑥ 下一轮新测试思路

1. **QA-05-api-001 修复落地后**，`qa-api-error-envelope` ①段即自动转绿（哨兵已就位）；修复时注意对照组（`%E4%B8%AD` 200）不能破。
2. **QA-05-api-003 若裁定为缺陷**：⑥段即哨兵；若产品裁定「空串=无过滤」是设计，则改断言口径并按 WONT_FIX 登记理由——两条路都有一条现成断言钉着。
3. **local-edition 的 BLOCKED 修复**（测试资产）：脚本自起 local 版实例（复用 `qa-api-local-web-parity` 的自建实例手法），结束本地版数据清除面已连续两轮零覆盖。
4. **QA-05-api-003 之外的 QA-04-api-003 复现放大器**：给 `qa-api-concurrent-writes` 加「高并发窗口」变体（如 32 路并发 + 随机 0–50 ms 延迟错峰），提高丢失更新的复现概率；或直接推动产品侧 `updateLearner(id, mutator)` 方案（store.js 按学习者互斥），那才是根治。
5. **跨进程 `atomicWriteJson` 竞争**：唯一临时名已解决「互相覆盖」，但跨进程写同一分桶仍无互斥（同进程内单线程有序）——需多进程夹具（两个 node 进程同时写同一学习者），round-06 候选。
6. **信封维度剩余面**：超长 URL（8 KB+）、超多 Cookie 对（100+ 段）、Content-Length 与实际体不一致、`Transfer-Encoding: chunked` 畸形——qa-api-error-envelope 可直接扩段。
7. **answerability-level 判别力自证**：把错误阶段「编译成功且判 false」的 9 题做成显式清单证据（sid + 输出片段），让「9 个样本」可人工核查。
8. **错误码契约一致性**（R4c/R4d 的根治方向）：view 写路由的「关联键缺失/未知/类型错」三档在 8 条路由间的码表目前是 {404,404,404}，契约文档声明 {404,404,400}——建议产品侧统一后由 `qa-api-round02-regression` 转绿。

---

## ⑦ 断言口径修正记录（测试资产修复，均已完成并复跑验证）

| # | 脚本 | 修正 | 原因 | 验证 |
|---|---|---|---|---|
| 1 | qa-api-answerability-level | **QA-04-api-004 修复**：新增守卫①（真值判卷成功 ≥ 50）与守卫②（错误阶段样本 ≥ 5）；环境编译失败计 BLOCKED 并在汇总行显式计数；头部注释更新（worker=1 工作池口径） | round-03 假绿：编译全失败时 5 条断言无判别力地通过 | 复跑 7/0 全绿；真值 151/151、错误样本 9 |
| 2 | qa-api-answerability-level | 守卫② 阈值 50 → 5 | 首轮按 50 设阈**误红**：错误填答大多本就不该编译（`__qa_wrong_fill__` 非法 Lean），能编译的只剩 tactic 变体，实测基线 9/151。守卫目的只是拦「0 样本 ⇒ 空洞通过」，下限取 5 留余量 | 复跑守卫过（9 ≥ 5） |
| 3 | qa-api-store-data-loss | 现场快照移到种子帖**前**；恢复语义 =「原样字节 / 原不存在则删文件」 | 首版把种子后的字节当基准恢复 ⇒ chapterKey:null 种子帖残留全局讨论区，把 `qa-api-local-web-parity` 的「响应结构逐条一致」断言打红（round-04 该脚本 8/0 绿 → 首轮 7/1 假红） | 清淤（33→30 条）+ 修复后 parity 复跑 8/0 复绿；store-data-loss 自身 19/0 |
| 4 | qa-api-error-envelope | SENSITIVE 盘符正则加 lookbehind `(?<![A-Za-z0-9])` | 首轮误报：`http://www.w3.org/2000/svg` 的 `p:/` 命中 `[A-Za-z]:[\\/]` ⇒ 3 条穿越断言假红 | 修正后「敏感内容零泄露」为真绿（实测响应确无敏感内容） |
| 5 | qa-api-error-envelope | 讨论区空值断言先种 1 帖（并备份/恢复现场） | 首轮讨论区为空 ⇒ `?chapterKey=` 返回 0 条，断言空洞通过（无判别力） | 种帖后 31 条全量返回，断言真红（QA-05-api-003） |
| 6 | qa-api-error-envelope | 穿越用 fetch + node:http **两腿** | fetch 的 WHATWG URL 会在客户端把 `../..` 折叠（实测 `/api/textbook/../../etc/passwd` 实际请求 `/etc/passwd`）——只测 fetch 测到的是客户端行为；http 腿原始路径直达才是服务端行为 | 两腿结果都留证（fetch 腿 200 text/html SPA 回落；http 腿 404/200 混合） |
| 7 | （数据）lane discussions.json | 移除本泳道冒烟遗留的 3 条哨兵帖 | 我的冒烟运行（store-data-loss 首版）残留 chapterKey:null 帖 | 移除后 null-chapterKey=0；parity 复绿 |

---

## 附：现场与清理确认

- 端口 6220：**0 监听**；本泳道 node 进程：**0**；本泳道 lean 进程：**0**（结束时观测到的 4 个 lean 进程属 **release 泳道**另一 agent 的在跑实例——worker cmdline 指向 `qa-harness/05/release/data/judge/scratch-*.lean`，未动）
- 台账卫生：`evidence/results.jsonl` 23 条（每脚本仅最终轮）；4 条中间迭代已挪 `results.dev-iterations.jsonl`
- 临时探针（`_probe_env_head.mjs` / `_probe_scrub_disc.mjs` / `_dedupe_results.mjs`）：已删除
- 三个改动脚本（error-envelope / store-data-loss / answerability-level）：仓库副本与工位副本逐字节一致
- 数据现场：`data/learners/` 无 `.tmp`/`.corrupt-*` 残留；discussions.json 无哨兵帖残留（32 条、null-chapterKey=0，含 local-web-parity 以真实章键自建的 2 帖，结构与 fresh 实例一致）
- 未做任何 git 操作；未修改 `Channal_5_Windows/**`、`tools/update/**`、`tools/qa/*.ps1`、`tools/qa/ledger/{defects,rounds,unresolved}.md`
