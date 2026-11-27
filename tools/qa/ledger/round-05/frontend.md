# round-05 · frontend 泳道报告（useLiveReview 状态机钉住 + 触控违规真实清单首交付）

> 执行人：round-05 frontend 泳道测试 agent（补派；只测不改产品）
> 日期：2026-10-26 ｜ 工位：`tmp/qa-harness/05/frontend/`（预建）｜ 端口 6223 ｜ Lean worker=0
> 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 05 -Lanes frontend -TimeoutSeconds 1800`
> 另手工带基址跑了两条基线：`Invoke-LaneScript … verify-v15 / verify-v16 -ExtraArgs http://localhost:6223`（v16 用**应用根**副本，见 ⑦-3）
> 结果：**29 脚本 / 11 通过 / 18 失败**；断言级 **397 passed / 34 failed**（round-04：26 脚本 / 17 失败 / 179 过 / 33 红）
> 增量 = 新增 1 脚本（qa-frontend-livereview-stale，20 断言：19 过 / 1 红）+ 1 个测试口径修复复绿（api-contract）；
> **其余 17 个失败全部与 round-04 逐字复现（无回归、无假绿）**。全程空闲内存 19–21 GB，未触红线。
> `results.jsonl` 已按「每脚本只留最终轮」去重（31 → 29 条）。

---

## ① 覆盖范围与测试点

基线 23 个既有 lane 脚本 + 3 个 verify 基线 + 本轮新增 1 个 = 27 个进自动回归，另有 2 条基线（v15/v16）手工带基址补跑（不在 `$Plan['frontend']` 内，泳道工位根有脚本副本）。

### 新增脚本：`tools/qa/lanes/frontend/qa-frontend-livereview-stale.mjs`（P1，needServer，20 断言：19 过 / 1 红）

落实 `tmp/qa-harness/04/new-test-ideas.md` §3(6)。被测对象：`Channal_5_Windows/web/src/hooks/useLiveReview.js`（前端唯一网络副作用 hook，此前零断言）。手法：CDP Fetch 域拦截 `/api/view/review`，注入**可控延迟（200–3500ms）/ 可控失败（429 / 500 / Fetch.failRequest 网络级中断）**响应；练习视图第一张卡的 L3 页签（quiz.mode='level'，挖空位 textarea 走原生 setter + input 事件驱动 React 受控输入）；每个场景先消费「挂载初始审查批次」并等 2.6s 静默再清零计数（见 ⑦-1b）。

| 组 | 断言 | 结果 |
|---|---|---|
| ① 去抖 ≥2s | 4（<2s 零请求；fire-输入 ≥1880ms；settle 后恰一次；请求体 {taskKey, code} 含新填值） | **全绿**（实测 fire-输入 2008/2018ms） |
| ② 停顿期连续输入 | 2（三连击后距首输入 2150ms/距末次 800ms 仍 0；总恰 1 且距末次 ≥1880ms） | **全绿**（fire-末次 2005/2014ms） |
| ③ 单在途不排队 | 2（延迟 1200ms 下 maxActive 恒 1；第二发距修改 ≥1880ms，触发被去抖吸收） | **全绿**（第二发距修改 2010/2021ms） |
| ④ stale 语义 | 2（在途修改 → 旧响应 stale=true 可见「结果已过期」+旧诊断；新结果到达后取代旧结果） | **全绿**（旧 marker QA-MK-41 过期态可见，最终 markerB fresh） |
| ④b 乱序探针 | 1（旧响应晚到不得覆盖已到达的新结果） | **红 → QA-05-frontend-001** |
| ⑤ 失败静默 | 4（429 / 500 / 网络中断 → state 回 done 且旧 review 保留；三次注入无整页接管） | **全绿**（500/网络中断的全局 backend-down Snackbar 属产品设计，记录不计红） |
| ⑥ 不写完成状态 | 2（全程零 POST /api/view/progress，实测 0（GET=9 属读路径）；GET 前后一致 `{}`==`{}`） | **全绿** |
| ⑦ 卸载 | 2（「返回课程首页」卸载后延迟响应落地：零未捕获异常/零 unmounted 告警 + 页面仍可用） | **全绿**（React 18.3 已移除该告警类，口径=零异常，见 ⑦-1d） |
| ⑧ 控制台 | 1（全程零 Runtime.exceptionThrown） | **全绿** |

## ② 执行明细表

> 「终态」= 回归 + 口径修复后复跑 + 手工基线的最终记录（results.jsonl 每脚本一条）。

| # | 脚本 | 终态 | 耗时 | 归档 |
|---|---|---|---|---|
| 1 | verify-v15（手工带基址） | **34/1 FAIL** | 238ms | B→QA-05-e2e-004（ch03 statement 泄 ComplexToolkit） |
| 2 | verify-v16（手工带基址，**应用根副本**） | **158/0 PASS** | 220ms | 基线复现；泳道副本只测 7/14 章的口径差见 ⑦-3 |
| 3 | verify-purity | **FAIL（188 处）** | 271ms | B→QA-04-content-005；**188/188 全来自 Channal_3_Content，web/src 与 web/dist 命中 0**（P03×143/P01×16/P02×13/P08×13/P09×2/P05×1，proof-ir+quiz-bank Ch00–06 共 12 文件） |
| 4 | verify-content | 0/0 PASS | 161ms | — |
| 5 | verify-ui-switch | 7/0 PASS | 12.9s | — |
| 6 | qa-frontend-api-contract | **4/0 PASS** | 113ms | C→口径修正复绿（下限 40→30，⑦-2） |
| 7 | qa-frontend-code-exempt-probe | 7/1 FAIL | 115ms | A→**QA-05-frontend-003**（round-04 同红未编号，本轮补登记） |
| 8 | qa-frontend-deeplink-refresh | 3/2 FAIL | 30.8s | B→U-007（刷新后定位丢 + 深链落点错；注意 r03 版 7/0 绿，两脚本口径差为已知） |
| 9 | qa-frontend-dist-fingerprint-gate | 8/0 PASS | 159ms | — |
| 10 | qa-frontend-dist-freshness | 8/2 FAIL | 281ms | B→QA-04-frontend-002（gate-formal/gate-summary 缺失）+ QA-04-frontend-004（norm_num 撞车 4 题答案） |
| 11 | qa-frontend-gate-anchors-browser | 4/3 FAIL | 22.7s | B→QA-04-frontend-002 |
| 12 | qa-frontend-gates-parity | 4/5 FAIL | 269ms | B→QA-04-frontend-002（entryGates 死函数）；另 4 红（read 双口径/entry.goal 参与/逻辑段等价/unitRead 口径）round-04 同红，建议下轮独立登记（⑥-4） |
| 13 | qa-frontend-legacy-api-guard | 7/0 PASS | 158ms | — |
| 14 | **qa-frontend-livereview-stale（新）** | **19/1 FAIL** | 90.6s | A→**QA-05-frontend-001**（唯一红项=乱序覆盖，其余 19 项全绿钉住） |
| 15 | qa-frontend-multi-identity-gates | 19/0 PASS | 246ms | — |
| 16 | qa-frontend-parse-fallback-runtime | 6/0 PASS | 16.3s | — |
| 17 | qa-frontend-purify-twoface | 5/1 FAIL | 203ms | B→已知（segment.note 悬空白名单，与 r03-purify-closure 同根） |
| 18 | qa-frontend-purity-leak | 9/7 FAIL | 337ms | B→QA-04-frontend-004（norm_num）+ QA-04-frontend-003 族（chapterKey/taskKey/distractors 下发）+ QA-04-frontend-002 族（copy.js 死文案×10 未进产物=tree-shake） |
| 19 | qa-frontend-r03-deeplink-refresh | 7/0 PASS | 32.1s | — |
| 20 | qa-frontend-r03-dist-fingerprint-gate | 10/1 FAIL | 176ms | B→已知（dist 指纹门禁未登记进常驻链：selfcheck 五步 1-purity…5-judge 中无该门禁） |
| 21 | qa-frontend-r03-gate-decision | 6/4 FAIL | 22.8s | B→QA-04-frontend-002（裁决=接线） |
| 22 | qa-frontend-r03-legacy-api-guard | 12/0 PASS | 164ms | — |
| 23 | qa-frontend-r03-parse-fallback | 13/0 PASS | 31.7s | — |
| 24 | qa-frontend-r03-purify-closure | 11/1 FAIL | 214ms | B→已知（segment.note 悬空 + 未接线域） |
| 25 | qa-frontend-r03-touch-a11y | 5/1 FAIL | 41.0s | B→触控族（68 处，与 round-03 基线逐项一致，见 ⑤） |
| 26 | qa-frontend-r03-view-fieldnames | 10/1 FAIL | 148.5s | B→QA-04-frontend-003（unitId/chapterKey 等四域字段名） |
| 27 | qa-frontend-render-robustness | 11/1 FAIL | 162ms | B→触控族静态面（DataManagement.jsx 等 Button 无 ≥44 声明；round-04 同红 11/1） |
| 28 | qa-frontend-touch-input-a11y（**修复后首跑**） | 3/1 FAIL | 62.2s | B→触控族；**红项内容=真实触控违规清单（68 处），本轮核心交付，见 ⑤**；同时验证 QA-04-frontend-001 修复生效（全部 8 个视图×视口组合采到真实样本：entry 3 / study 17 / practice 162 / logic 38） |
| 29 | qa-frontend-view-fieldnames | 7/1 FAIL | 248ms | B→QA-04-frontend-003 |

## ③ 缺陷清单

### 新缺陷（本轮登记）

#### QA-05-frontend-001 [P1] useLiveReview 乱序：晚到的 stale 响应把**已到达的新结果**顶掉，且无自愈

- **状态**：OPEN
- **泳道**：frontend
- **复现步骤**：
  1. 打开练习视图 L3 页签，拦截 `/api/view/review`：输入 A（请求 R1 延迟 3500ms）；
  2. R1 在途时修改代码为 B（触发 R2，延迟 200ms）→ R2 先落地（fresh，正确显示 B 的诊断）；
  3. R1 于 1.2s 后落地（stale=true）→ 观察 UI。
- **期望**：最终显示新结果 B（markerB）且无「结果已过期」标签（new-test-ideas §3(6) 断言 4：「stale 的响应不得覆盖新代码的当前结果」）。
- **实际**：最终 `markerOld=true markerNew=false stale=true`——旧代码 A 的诊断把 B 的顶掉，UI 永久停留在「结果已过期（修改后自动复查）」+ A 的旧诊断；因代码此后未再变，**没有任何新请求被调度，旧结果不被纠正**（B 的 fresh 结果丢失）。
- **根因**：`Channal_5_Windows/web/src/hooks/useLiveReview.js:25`
  `.then(r => { setReview({ ...r, stale: v !== version.current }); setState('done'); })` —— 响应落地**无条件写入**，不比较「本响应的发起版本」与「已展示结果的版本」；乱序时旧响应照样覆盖新响应。
- **建议**：给 review 附发起版本号；setReview 前比较——若已展示结果的版本新于本响应，直接丢弃（或只保留 stale 标志不替换内容）。
- **证据**：`tmp/qa-harness/05/frontend/evidence/frontend-livereview-stale.json` → `scenarios.s4b`（freshShown=true 后 fin 变 markerA/stale）与 `stamps`（R1 enter→exit 3.5s、R2 enter→exit 0.2s 的乱序时序）；断言原文见 `qa-frontend-livereview-stale.out.log`。

#### QA-05-frontend-002 [P2] 打开练习视图即对 9 张 L3 卡**各发一次实时审查**（零输入触发 9 次真实 Lean 编译）

- **状态**：OPEN
- **泳道**：frontend（发现）/ api · formal（受影响面：判卷容量）
- **复现步骤**：
  1. 选「直接进入复分析学习阶段」→ 切「练习」视图，**不做任何输入**；
  2. 观察网络面：~2s 后 9 个 `POST /api/view/review`（taskKey=t-ef546c71 / t-be4cb27a / t-c2708c75 / t-dc8c98fd / t-49560ce1 / t-44d936f2 / t-a0c8a86e / t-2b3d4c9c / t-aa567529，即 16 张卡中全部 designatedLayer=L3 者），静置 16s 无更多。
- **期望**：挂载不自动触发判卷类网络副作用（「纯编译器信号，禁逐键触发」的同一精神：无学习者输入就没有审查对象）；至少「挖空全空的原始骨架」不应触发。
- **实际**：`reviewCode = assemble(skeleton, fills)` 在 fills 全空时**非空**（骨架文本本身）→ hook 判「内容非空」→ 9 张卡各发一次审查。每次审查在服务端是真实 Lean 编译（legacy 串行 ~26s/次、常驻池 0.27s/次）：**每个学习者每次打开练习页即排队 9 个编译任务**，还把 9 张未编辑卡的错误诊断同时铺到屏幕上。
- **根因**：`Channal_5_Windows/web/src/hooks/useLiveReview.js:18`（`if (!enabled || !code || !code.trim())` 只查非空，未区分「原始骨架」与「学习者改过的代码」）+ `Channal_5_Windows/web/src/components/TaskCard.jsx:88`（`enabled = tab==='L3'`，挂载即生效；designatedLayer=L3 的卡由 focusLayer 效应自动落位 L3）。
- **建议**：判定「有实际填写」再启用（如 fills 全空时 reviewCode 视为空 / dirty 标记），或首次触发延迟到首次交互。
- **证据**：`tmp/qa-harness/05/frontend/probe-reqcount.mjs` 输出（9 个不同 taskKey，codeLen 95–169，16s 无更多）；`frontend-livereview-stale.json` 各场景 `open.initCount`（9/18——18 为旧导航流程双挂载所致，见 ⑦-1b）。

#### QA-05-frontend-003 [P2] purity-lexicon 的代码位豁免可被**单个半角标点**击穿：中文句子借「:taskKey」「(unitId)」逃过纯净度扫描

- **状态**：OPEN（round-04 已同红 7/1 但未编号，本轮补登记）
- **泳道**：frontend
- **复现步骤**：跑 `qa-frontend-code-exempt-probe` → 红「半角标点相邻的中文句子仍被 scanCode 检出（豁免不因紧邻代码符号而扩大）」：`字段:taskKey`、`参数(unitId)见说明。`、`属性:gradable`、`这里是 taskKey.` 四类样例全部逃逸。
- **期望**：豁免只覆盖纯代码标识符位置；紧贴中文技术文案的术语必须检出（QA-02-frontend-04 修正的立意正在于此）。
- **实际**：`isCodeIdentifierAt` 的 CJK 盾只检查命中**紧邻的 1 个字符**——中间隔一个半角标点（`字段:taskKey` 的 `:`、`(unitId)` 的括号）即绕过中文语境判定，整句被当代码位豁免。
- **根因**：`Channal_5_Windows/web/src/content/purity-lexicon.js:157-161`（`before/after` 仅取紧邻字符；CJK 判定未向标点外扩展）。
- **建议**：命中位置向两侧跳过连续半角标点/空白后再做 CJK 判定（中文在标点另一侧 ⇒ 散文语境，不豁免）。
- **证据**：`tmp/qa-harness/05/frontend/evidence/qa-frontend-code-exempt-probe.out.log`；round-04 `results.jsonl` 同为 7/1。

### 已知缺陷复现映射（B 类，17 个失败脚本全部对上，无新增未解释红）

| 红 | 映射 | 备注 |
|---|---|---|
| verify-v15 34/1（视图化章节响应 → ComplexToolkit） | **QA-05-e2e-004** | e2e 泳道本轮已登记，此处为前端面映射 |
| verify-purity 188 处 | **QA-04-content-005** | 全部 12 个 yaml（proof-ir Ch00–06 + quiz-bank Ch00–06）；web/src / web/dist **0 命中** |
| dist-freshness 红1（产物缺 gate-formal/gate-summary）+ gate-anchors-browser 3 红 + r03-gate-decision 4 红 + gates-parity 红1 + purity-leak「死文案×10 未进产物」 | **QA-04-frontend-002**（entryGates 死代码，tree-shake） | 五个脚本同一根因的五个侧面 |
| view-fieldnames / r03-view-fieldnames 各 1 红（unitId / chapterKey 等四域字段名）+ purity-leak 下发术语红 | **QA-04-frontend-003** | |
| dist-freshness 红2 + purity-leak「产物内嵌答案」红（`example : (1 : ℂ) + 1 = 2 := by norm_num` 撞 ch03 四题答案） | **QA-04-frontend-004**（SCRATCH_TEMPLATE） | |
| purify-twoface 1 红 + r03-purify-closure 1 红（segment.note 悬空） | 已知（round-04 同红） | 白名单字段服务端取不到 |
| r03-dist-fingerprint-gate 1 红（门禁未进 selfcheck 常驻链） | 已知（round-04 同红） | selfcheck 五步：1-purity…5-judge，无 dist 指纹步 |
| r03-touch-a11y / touch-input-a11y / render-robustness 各 1 红 | 触控族（真实清单见 ⑤；round-01 QA-01-frontend-015 的「24 处」作废，以 68 为准） | |
| deeplink-refresh 2 红（刷新定位丢 + 深链落点错） | **U-007**（深链不存在） | r03-deeplink-refresh 7/0 绿，两版口径差为已知 |
| gates-parity 其余 4 红（read 双口径 / entry.goal 不参与判定 / 逻辑段前后端等价 / unitRead 双作用域） | round-04 同红未编号 | 建议 round-06 独立登记（⑥-4） |

## ④ BLOCKED

无。（浏览器脚本首轮全部成功；唯一中断是回归入口一次命令行引号错误——`; echo` 被 cmd 拼进 PowerShell 参数致 LeanWorkers 绑定失败，立即重跑成功，非工具链问题。）

## ⑤ 结论

### 1. 真实触控违规清单（qa-frontend-touch-input-a11y 修复后首跑 + r03-touch-a11y 独立复测，两脚本同值 68）

- **总量**：68 处违规 = **34 个独立控件 × 2 个移动视口**（375×667 / 414×896；去重口径=「视图(含视口)+tag+type+role+text」保留最差尺寸）。字号违规 **0**（全部文本输入 ≥16px）。去重后可见控件全集 140。
- **按控件类**：MUI Button 22（提交/查看参考答案与解析/提示（2）（3）/标记学习任务完成/回到教材/看相关教材/我已读完本单元讲解/我已对照「要点小结」完成自查/去做本章练习——高度 30–37px）｜IconButton 18（设置/返回课程首页/目录，40×40，差 4px）｜Chip 10（逻辑段 5 个单元切换 chip，高 30px）｜OutlinedInput 输入框 8（逻辑段 4 个填空 ×2，高 40px 差 4px）｜Tab 6（L1/L2/L3 页签，34px）｜禁用 Tab 2（L4）｜checkbox 2（38×38）。
- **按视图（每视口）**：practice 14 ｜ logic 14 ｜ study 6 ｜ **entry-select 0**（起点屏 3 个大按钮全部达标）。控件样本量：entry 3 / study 17 / practice 162 / logic 38——对照修复前死端口版本每视图恒 3（错误页元素），证明视图覆盖已真实。
- **与 r03-touch-a11y（68 处）对比**：本轮两脚本独立测量**逐项一致**（uniqueControls=140、touchV=68、fontV=0、byRole 分布全同）；r03 的 68 与 round-03 基线也全同。**口径说明**：两脚本测量口径相同（可见控件 + gBCR + 宽或高 <44 即违规），差异只在断言组织（r03 版另做静态根因定位与 MUST_FIX/EXCEPTION_CANDIDATE 分级：theme.js 无统一 44px minHeight（实测 false），源码 33 处小尺寸声明）。
- **round-01「24 处」的裁决**：24 来自静态审计 + 死端口错误页假数据（QA-04-frontend-001），**作废**；真实基线以本轮 **68** 为准（修复需改源码并重建 dist——本机 esbuild %TEMP% 缺陷无法重建，见全局纪律）。

### 2. v15 / v16 基线

- **verify-v15 = 34/1**：唯一红=「视图化章节响应 零内部术语 → ComplexToolkit」（ch03 statement 下发泄露）→ 映射 **QA-05-e2e-004**，与 round-04 基线一致。
- **verify-v16 = 158/0**（应用根副本，appB+ch00–ch13 共 14 章全量）。⚠ 泳道工位根副本只能测 ch00–06（86/0）：脚本按 `__dirname/../Channal_3_Content/…/chapter-tasks` 枚举章节，工位无该目录走 7 章 fallback——基线以应用根 158/0 为准，口径差记入 ⑦-3。
- **verify-purity = 188 处，全部来自 Channal_3_Content**（web/src 与 web/dist 命中 0）→ QA-04-content-005 口径在本泳道复核成立。

### 3. useLiveReview 状态机裁决

规格 8 项口径中 **7 项实测钉住（全绿）**：去抖 ≥2s（实测 2008–2021ms，精度 ±20ms）、连续输入重置、单在途不排队（maxActive≡1）、stale 标记可见且（顺序到达时）被新结果取代、三类失败静默且保留旧结果、零完成状态写入、卸载后零异常。**1 项红 = QA-05-frontend-001（乱序覆盖）**；另交付一个规格外发现 **QA-05-frontend-002（挂载即 9 连审）**。

### 4. 与 round-04 对比

26 脚本/17 失败/179+33 → 29 脚本/18 失败/397+34：+1 新脚本（全红项均为新产品缺陷）、+2 手工基线（v15 计入失败）、api-contract 口径修复复绿；**既有 17 个失败的断言数与文案逐字复现，无回归**。

## ⑥ 下一轮新思路

1. **QA-05-frontend-001 防回归哨兵**：livereview 脚本的 S4b 已是常驻断言；修复后应转绿，建议再加「乱序后 30s 内 UI 不得停留在过期态」的自愈性断言。
2. **QA-05-frontend-002 修复后**：加「打开练习视图零输入 ⇒ 零 /api/view/review」的守卫（本轮 probe-reqcount.mjs 可直接产品化，放 `tmp/qa-harness/05/frontend/` 的探针已验证可行）。
3. **v16 章节枚举去本地化**：`verify-v16.mjs` 改用 `/api/view/outline` 枚举章（脚本里 ⑤ 已有该用法），消除对 `__dirname/../Channal_3_Content` 的文件系统依赖——否则任何工位副本都只能测 7/14 章（本轮 86 vs 158 的差）。
4. **gates-parity 的 4 个非 entryGates 红独立登记**：read 双口径（前端 gates.js 不含 entryRefs 回退）、entry.goal 不参与放开判定、逻辑段完成前后端不等价（A-全对场景后端 true/前端 false）、unitRead 双作用域不一致——四个都是可判定产品缺陷，长期挂在 QA-04-frontend-002 下会被修 002 时遗漏。
5. **dist 指纹门禁进 selfcheck 常驻链**（r03-dist-fingerprint-gate 的根治）：selfcheck 五步中加「copy.js↔web/dist 指纹比对」步骤。
6. **触控修复的分级方案**：theme.js 统一 `MuiButton/MuiIconButton/MuiTab minHeight 44`（静态根因实测缺失）+ Tab/Chip 登记例外或热区补偿；修后重建 dist 复测两脚本应双绿（68→仅登记例外）。
7. **purify-twoface / r03-purify-closure 的 segment.note**：服务端 `/api/view/*` 补 note 字段下发或从 ALLOW 摘除，两脚本即同绿。

## ⑦ 断言口径修正（本轮所做，均有留痕）

1. **qa-frontend-livereview-stale.mjs（新脚本开发期三轮自修，不改产品）**：
   - (a) openL3 曾把拦截配置重置为快速响应且**不恢复场景延迟** ⇒ S3/S4 的「在途检测」等快速响应等到 8s 超时、修改落在响应之后，stale 场景空转（首轮 stale① 假红、S4b 空洞通过）→ 改为场景配置由 openL3 参数化、初始批次静默后才生效；
   - (b) 「回首页→重选起点」使 Shell 双挂载、初始审查批次翻倍（9→18）且错峰漏进场景窗口 → 改为直接刷新进 Shell（单批次）+「active 归零且 2.6s（>去抖窗）无新请求」静默判据；
   - (c) S4a 新响应 marker 的读取时机从 pollSnap 后移到 R2 落地后（否则恒 null 造成 stale② 假红）；
   - (d) React 18.3 已移除「setState on unmounted」告警类，卸载断言口径取「响应落地后零未捕获异常 + 页面仍可用」（脚本头注已写明）。
   修正后连续两轮 19/1 完全一致（唯一红=真产品缺陷）。
2. **qa-frontend-api-contract.mjs**：前端调用数下限 40→30。api.js 在 v1.5 有意移除 v1.2/v1.3 旧包装（QA-01-frontend-016 修复项，api.js 头注释），36 个调用是产品演进而非解析失败；round-04 起该断言恒红属口径陈旧。修后 4/0（服务端路由 ≥40 的下限不变）。
3. **verify-v16 基线取数口径**：泳道副本 86/0（7 章 fallback）不作为基线，改以应用根副本 158/0（14 章全量）登记；两值差异根因与建议见 ⑥-3。

---

## 附：执行环境与清理确认

- 服务：Start/Stop-LaneServer 自动起停（pid 50932），回归结束端口 6223 无监听；泳道残留 node 进程 0；lean 残留 0（worker=0）。
- 浏览器：全部走 `_browser.mjs`（用完即关）；%TEMP% 下 `c5-fe-*` profile 清理 61 个（含历史轮残留），剩余 0。
- 开发期探针（留档于 `tmp/qa-harness/05/frontend/`）：`probe-l3.mjs`（L3 面板结构）、`probe-reqcount.mjs`（挂载即 9 连审，QA-05-frontend-002 证据）、`probe-double.mjs`（双挂载双批次归因）、`probe-timing.mjs`（调度时序）、`dev-run*.log` / `regression-full.log`（全量回归原始输出）。
- 未做 git 操作；未重建 dist；`results.jsonl` 已去重至每脚本一条（29 条）。
