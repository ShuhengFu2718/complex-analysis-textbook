# Round-06 · frontend 泳道报告（v1.6.1 修复后首轮全量回归）

- 执行日期：2026-10-27（07:05–07:45 本机时间）
- 泳道：frontend ｜ 端口 6323 ｜ 工位 `tmp/qa-harness/06/frontend/` ｜ Lean worker=0
- 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes frontend -TimeoutSeconds 1800`；另手工带基址补跑两条基线（`Invoke-LaneScript … verify-v15 / verify-v16 -ExtraArgs http://localhost:6323`）
- 结论速览：**30 项（28 自动 + 2 手工基线），23 通过 / 7 失败**。release_v161 前端修复**全部复验转绿**（verify-purity exit 0「0 违规 + 答案面豁免 14」、v15 **35/0**、v16 **158/0（泳道内全量 14 章，QA-05-e2e-003 修复后无需应用根副本）**、gate-anchors-browser 7/0、gates-parity 10/0、touch 两版净违规 0+豁免 8、purify-closure 14/0、purify-twoface 6/0、livereview-stale 20/0、scratch-template-guard 8/0；**额外转绿**：dist-freshness 10/0（round-05 8/2）、r03-view-fieldnames 11/0（round-05 10/1）、r03-gate-decision 10/0（C 修后）、render-robustness 12/0（C 修后））。应仍红 5 项全部按预期复现并逐一对上既有 ID。**A 档=2（新登记 QA-06-frontend-001/002）；B 档=5；C 档=2（已修复跑转绿）；D 档=0。**

---

## ① 执行明细表（终轮）

| # | 脚本 | 终轮 | 断言 | 用时 | 归因 / 备注 |
|---|---|---|---|---|---|
| 1 | verify-purity | ✅ | exit 0 | 0.3s | **预期转绿**：新输出形态「源码 29 / 构建产物 1 / **内容源 150 个文件零违规（答案面豁免命中 14 处，EXEMPT_FACES：U-008/U-014，ADJ-C1-ANS/ADJ-C2-03）**」；round-05 为 188 违规（QA-04-content-005，内容清理已收口） |
| 2 | verify-content | ❌ | exit 1 | 0.5s | **A → QA-06-frontend-001**（新门禁暴露 78 项内容数据未达标，见③） |
| 3 | verify-ui-switch | ✅ | 7/0 | 13.2s | |
| 4 | qa-frontend-api-contract | ✅ | 4/0 | 0.2s | |
| 5 | qa-frontend-code-exempt-probe | ❌ | 7/1 | 0.5s | **B → QA-05-frontend-003**（isCodeIdentifierAt 半角标点击穿，词表结构化重写留 round-07；round-05 同红 7/1；已核实 C2 的 EXEMPT_FACES 是另一豁免维度、未触碰该函数） |
| 6 | qa-frontend-deeplink-refresh | ❌ | 3/2 | 31.2s | **B → U-007**（深链功能不存在：刷新定位丢 + 深链落点错；round-05 同红 3/2；r03 版 7/0 为自适应口径） |
| 7 | qa-frontend-dist-fingerprint-gate | ✅ | 8/0 | 0.3s | 门禁本体（copy.js↔dist 指纹比对）绿 |
| 8 | qa-frontend-dist-freshness | ✅ | **10/0** | 0.7s | **额外转绿**（round-05 8/2）：gate-read/gate-exercises/gate-formal/gate-summary 探针全部进产物（FE-5 接线）+ norm_num 模板替换（FE-2） |
| 9 | qa-frontend-gate-anchors-browser | ✅ | **7/0** | 22.9s | **预期转绿**（round-05 4/3）：四关卡 DOM 锚点 + 产物锚点齐备（FE-5） |
| 10 | qa-frontend-gates-parity | ✅ | **10/0** | 0.3s | **预期转绿**（round-05 4/5）：entryGates 接线 + 脚本形状修复（FE-5） |
| 11 | qa-frontend-legacy-api-guard | ✅ | 7/0 | 0.5s | |
| 12 | qa-frontend-livereview-stale | ✅ | **20/0** | 175.1s | **预期转绿**（round-05 19/1）：乱序覆盖修复（QA-05-frontend-001）+ 零输入不触发审查（QA-05-frontend-002 堵口，FE-3）；去抖/失败静默/卸载/控制台全绿 |
| 13 | qa-frontend-multi-identity-gates | ✅ | 19/0 | 0.3s | |
| 14 | qa-frontend-parse-fallback-runtime | ✅ | 6/0 | 16.4s | |
| 15 | qa-frontend-purify-twoface | ✅ | **6/0** | 0.3s | **预期转绿**（round-05 5/1）：segment.note 悬空白名单已摘（FE） |
| 16 | qa-frontend-purity-leak | ❌ | 7/9 | 0.7s | **B**：round-05 证据**逐字同值 9 红**（见⑤映射表），无新增无减少 |
| 17 | qa-frontend-r03-deeplink-refresh | ✅ | 7/0 | 32.3s | |
| 18 | qa-frontend-r03-dist-fingerprint-gate | ❌ | 10/1 | 0.3s | **B → QA-03-frontend-005**（唯一红=「常驻性」：selfcheck 五步 1-purity…5-judge 无 dist 指纹步；round-05 同红 10/1） |
| 19 | qa-frontend-r03-gate-decision | ✅ | **10/0** | 22.8s | 首轮 9/1（C-1，见④）→ 翻转修复后转绿 |
| 20 | qa-frontend-r03-legacy-api-guard | ✅ | 12/0 | 0.2s | |
| 21 | qa-frontend-r03-parse-fallback | ❌ | 12/1 | 31.9s | **A → QA-06-frontend-002**（唯一红=对照组「正常路径零告警」被新 EnvBanner 命中，见③；round-05 13/0） |
| 22 | qa-frontend-r03-purify-closure | ✅ | **14/0** | 0.3s | **预期转绿**（round-05 11/1）：四域投影兜底收口、未投影域清零（FE-6） |
| 23 | qa-frontend-r03-touch-a11y | ✅ | **6/0** | 41.3s | **预期转绿**（round-05 5/1）：实测净违规 **0**、豁免 **8**、uniqueControls=152、字号违规 0（FE-4 主题级 44px） |
| 24 | qa-frontend-r03-view-fieldnames | ✅ | **11/0** | 20.3s | **额外转绿**（round-05 10/1）：硬红线 **8 = 基线不高于**（A6 口径断言成立；接口级改造留 round-07） |
| 25 | qa-frontend-render-robustness | ✅ | **12/0** | 0.2s | 首轮 11/1（C-2，见④）→ 主题覆盖感知修复后转绿 |
| 26 | qa-frontend-scratch-template-guard | ✅ | **8/0** | 0.5s | **预期转绿**：dist 新模板 `True.intro` 在场、旧模板 `by norm_num` 零命中（FE-2） |
| 27 | qa-frontend-touch-input-a11y | ✅ | **4/0** | 62.7s | **预期转绿**（round-05 3/1）：实测净违规 **0**、豁免 **8**（与 r03 版逐项一致） |
| 28 | qa-frontend-view-fieldnames | ❌ | 7/1 | 0.3s | **B**：唯一红=「/api/view/* 字段名零内部术语（硬红线层）」8 条（unitId/chapterKey/supportLayers 等，round-05 同红） |
| 29 | verify-v15（手工带基址） | ✅ | **35/0** | 0.2s | **预期转绿**（round-05 34/1）：ch03 statement 的 ComplexToolkit 泄露已由 C1 Tier2 中性化消除（QA-05-e2e-004 关闭） |
| 30 | verify-v16（手工带基址） | ✅ | **158/0** | 0.2s | 泳道内全量 **14 章**（工位副本已修 QA-05-e2e-003：章节枚举优先 C5_CONTENT_DIR，<12 章拒绝缩水）——round-05 的「应用根副本 158 vs 泳道 86」口径差不再存在 |

**汇总：30 项 ｜ 23 PASS / 7 FAIL**（自动回归 28 项：21 PASS / 7 FAIL；手工基线 2 项全绿）。

## ② 缺陷清单

### A. 新产品缺陷（新登记，全格式；待主 agent W2-5 折叠进 defects.md）

#### QA-06-frontend-001 [P2] BE-3 新内容门禁实测暴露 78 项内容数据未达标（77 条 difficulty 越界 4/5 + 1 处 requiredCoverage 零覆盖）

- **状态**：OPEN（发现于 frontend 泳道；content/release 泳道同样会命中，登记时注意跨泳道合并）
- **泳道**：frontend（发现）/ content（根因面）
- **载体**：`tools/verify-content.mjs`（BE-3 为其新增 difficulty 值域与 requiredCoverage 覆盖门禁，本轮起进 frontend/content 泳道回归计划）
- **实测**：`[content] 检出 78 项未达标`——77 条「证明任务 difficulty 越界 =4/5（规范区间 1–3）」（appB-winding-01/02=4、appb-jordan-01/02=5、ch03-goursat-tri-03=4 等，14 个 quiz 文件分布）+ 1 条可视化覆盖缺口「共形映射示例」零达标条目。**round-05 该脚本 0/0**（当时门禁不存在）——红是新门禁对既有内容数据的如实暴露，非回归。
- **背景**：Wave-1 BE-log §「已知内容侧依赖」与 spec §3 A9 曾预期「内容侧数据违规留 C1/C2，落地后自然转绿」，但 C1/C2 的实际范围是术语纯净度（proof-ir/quiz-bank 散文面）+ 候选修复，**不含 difficulty 重定级与可视化补覆盖** ⇒ 该预期未兑现，78 项仍红。
- **建议**：① 学科侧裁决 77 条 difficulty 的正确值域映射（改内容或放宽规范区间——需教学口径）；② 「共形映射示例」补可视化覆盖条目或从 requiredCoverage 登记摘除；③ 在上述裁决前，本红应视为已知开放项挂账。
- **证据**：`tmp/qa-harness/06/frontend/evidence/results.jsonl` → verify-content 条目（stderrFile 全 78 项清单）。

#### QA-06-frontend-002 [P3] EnvBanner 触发条件误匹配「按配置未启用」状态：`/环境|LEAN|依赖/` 命中 reason 中的变量名字面量 `C5_LEAN_WORKERS`

- **状态**：OPEN
- **泳道**：frontend
- **复现步骤**：
  1. 起 `C5_LEAN_WORKERS=0` 实例（本泳道工位默认即此配置；机器上 `.lake` 环境完好）
  2. 打开任一视图，观察 TopBar 下方的 MUI Alert 与页面 `alerts` 采集
- **期望**：EnvBanner（design FE-7）仅在「降级原因指向**环境未配置**」（App.jsx:33 自述口径：「无 .lake 装机即此态」）时展示；`C5_LEAN_WORKERS=0` 是**有环境的机器上的刻意配置态**（compile.js:776 reason=「按配置未启用常驻工作池（C5_LEAN_WORKERS=0）」），不应显示「判卷环境未配置——判卷功能暂时不可用，请参阅《环境配置指南》完成配置」——该文案与事实不符（本机判卷经 legacy 路径可用）。
- **实际**：横幅照显。根因 `Channal_5_Windows/web/src/App.jsx:44`：`/环境|LEAN|依赖/.test(c.reason)` 中的 `LEAN` 子串命中了 reason 里的**环境变量名字面量** `C5_LEAN_WORKERS`，四类 legacy reason 中前三类（按配置未启用 / 缺少 .lake / 未取得 LEAN_PATH）全部误中——「按配置未启用」并非「环境未配置」。
- **连带**：`qa-frontend-r03-parse-fallback` 的对照组断言「正常渲染路径下无兜底告警」扫 `.MuiAlert-message` 恰好命中该横幅 ⇒ 本轮新红（round-05 13/0）。**该测试断言未做白名单放宽——它抓到的是真实的产品语义错误，保留红项作为本缺陷哨兵。**
- **影响面**：真实产品默认不设 `C5_LEAN_WORKERS` ⇒ 池路径 mode=lsp 不亮横幅；仅当用户/打包环境显式置 0 时误亮（误导性指引，不阻断交互——横幅为 info 级中性条）。定 P3。
- **建议修复**：触发判据改为语义匹配而非关键词子串——如 `/未配置|未取得|缺少/.test(reason) && !/按配置未启用/.test(reason)`，或 compile.js 为「按配置未启用」单列一个 banner 不亮的标记字段。
- **证据**：`tmp/qa-harness/06/frontend/evidence/results.jsonl` → r03-parse-fallback 条目（stderrFile 告警原文）；`tmp/qa-harness/06/frontend/logs/server.out.log`（「工作进程数 0（降级为串行编译路径）」）。

### B. 已知缺陷复现（映射既有 ID，5 项全部与 round-05 基线同值，无新增无恶化）

| 失败脚本 | 红 | 映射 | 备注 |
|---|---|---|---|
| qa-frontend-code-exempt-probe | 1（半角标点相邻中文句子逃逸 scanCode 豁免：`字段:taskKey` / `参数(unitId)见说明。` 等 4 类） | **QA-05-frontend-003** | round-05 同红 7/1；isCodeIdentifierAt 未变（C2 的 EXEMPT_FACES 属文件 glob+字段路径维度，另一豁免面）；spec §4：词表结构化重写留 round-07 |
| qa-frontend-deeplink-refresh | 2（刷新后定位丢：真值表与重言式→命题与联结词；深链落点错） | **U-007** | 深链功能不存在（源码无 hashchange/URLSearchParams），需产品裁决属 round-07+；round-05 同红 3/2；r03 版 7/0 自适应口径 |
| qa-frontend-purity-leak | 9 | **round-05 证据逐字同值**（9 红全同）：内联文案 77 处 + 文案双源、copy.js 死文案（textbook.empty/partialNote/outlineEmpty/readGoal/guide.logicToLeanBridge/tools.noTasks/edition.* 等）+ 产物缺 10/103 条、purify.js 白名单/章节清单/view 接口的 chapterKey/taskKey/distractors 下发（**QA-04-frontend-003** 族——服务端字段改名属 spec §4 接口级改造留 round-07）、词表漏词 `exit_check`、dist 缺 norm_num（**QA-04-frontend-004** 残留面——FE-2 摘除模板后 src 残余引用） | 任务书所称「内联文案存量（U-012 旧）」在此对上；7/9 与 round-05 证据文件完全一致 |
| qa-frontend-r03-dist-fingerprint-gate | 1（常驻性：selfcheck 五步 1-purity,2-content,3-capability,4-regression,5-judge 无 dist 指纹步） | **QA-03-frontend-005** | round-05 同红 10/1；非 r03 版（8/0 绿）测的是门禁本体行为，两版口径差已知 |
| qa-frontend-view-fieldnames | 1（/api/view/* 字段名零内部术语硬红线 8 条：logic units exercises `unitId`、progress `units[].unitId`、units `chapterKey`、`units[].supportLayers` 等） | **QA-04-frontend-003**（接口级残留；spec §3 A6「硬红线数不高于基线 8（接口级改造留 round-07）」） | r03 版同轮 11/0（口径=「不高于基线 8」）；两版口径差为已知（同 deeplink 双版结构） |

### C. 测试脚本自身缺陷（本轮已修，复跑转绿）

- **C-1 `qa-frontend-r03-gate-decision.mjs`（首轮 9/1）**：⑥「裁决证据链完整」硬编码 round-03 缺陷态前提（`anchorsInBundle['gate-formal'] === false && ['gate-summary'] === false` 才判「接线」）——FE-5 接线后产物锚点在场，前提恒假 ⇒ 假红。**修复**：REL-6 式预期翻转为「规格要求 + 头注释宣称 + 产物锚点在场 ⇒『接线』裁决成立且已落地」（`=== true` 双锚点），哨兵方向反转为「接线被回退/被 tree-shake 则立即转红」。复跑 **10/0**。
- **C-2 `qa-frontend-render-robustness.mjs`（首轮 11/1）**：静态⑤「触控目标 ≥44px」只认**元素自身 attrs** 的 44 声明，对 FE-4 在 theme.js 的 `styleOverrides`（MuiButton minHeight 44 / MuiIconButton minWidth+minHeight 44 / MuiTab minHeight 44）全盲 ⇒ 对 24 处 Button/IconButton 产生假红（两版浏览器级实测净违规 0+豁免 8 是渲染尺寸权威）。**修复**：解析 theme.js 的 styleOverrides 得到「主题已覆盖」类型集并豁免之（主题覆盖被回退则集合变空、假红自动恢复真红——哨兵价值保留）。复跑 **12/0**（flagged=0）。

### D. 环境失败

无。浏览器脚本全部成功；空闲内存全程 16–22 GB；无 BLOCKED。

## ③ 预期变化对照（任务书 vs 实测）

| 任务书预期 | 实测 | 结论 |
|---|---|---|
| verify-purity exit 0（0 违规） | exit 0，「内容源 150 个文件零违规（答案面豁免命中 14 处…ADJ-C1-ANS/ADJ-C2-03）」 | ✅（新输出形态与任务书描述一致；回归链路内经 C5_CONTENT_DIR 正确扫内容根，无假绿） |
| verify-v15 35/0 | 35/0（手工基址） | ✅ |
| v16 158/0 | 158/0（泳道内全量 14 章） | ✅ |
| gate-anchors-browser / gates-parity / r03-gate-decision（entryGates 已接线） | 7/0 / 10/0 / 10/0（r03-gate-decision 经 C-1 翻转后） | ✅ |
| touch 两版（违规 0 + 豁免 8） | 两版逐项一致：净违规 0、豁免 8、uniqueControls=152、字号违规 0 | ✅ |
| purify-closure / purify-twoface（投影接线+note 悬空已摘） | 14/0 / 6/0 | ✅ |
| livereview-stale 全绿 | 20/0（乱序 + 零输入堵口均绿） | ✅ |
| scratch-template-guard 8/0 | 8/0 | ✅ |
| 应仍红：dist-fingerprint-gate（门禁未常驻 selfcheck，QA-03-frontend-005） | r03 版 10/1 红，红项=常驻性 ✅；门禁本体版 8/0 绿（round-05 同构） | ✅ |
| 应仍红：purity-leak 内联文案存量 | 7/9，与 round-05 证据逐字同值 | ✅ |
| 应仍红：deeplink-refresh（U-007） | 3/2 同值 | ✅ |
| 应仍红：view-fieldnames 8 硬红线 | 7/1，红=硬红线 8 条；r03 版 11/0（不高于基线） | ✅ |
| 应仍红：code-exempt-probe（QA-05-frontend-003；C2 改词表结构需核对归因） | 7/1 同值；已核对 isCodeIdentifierAt 未被 C2 触碰，归因不变 | ✅ |
| 数量敏感：verify-purity 输出形态变化 | 依赖其计数的脚本（dist-fingerprint-gate 8/0、r03-view-fieldnames 11/0 等）全部正常，无误判 | ✅ |

**超出预期的转绿（任务书未列）**：dist-freshness 10/0（round-05 8/2）、r03-view-fieldnames 11/0（round-05 10/1）——均为 release_v161 修复的直接受益面。

## ④ 下一轮建议

1. **QA-06-frontend-001 的收口**：与 content/release 泳道的 verify-content 红合并登记（QA-3 会命中同 78 项）；difficulty 值域与「共形映射示例」覆盖需学科口径，建议挂 unresolved 或在 defects.md 开 P2 条目。
2. **QA-06-frontend-002 修复后**：r03-parse-fallback 无需改测试即自动转绿（其断言是对的）；建议同时给 r03-parse-fallback 补一条「环境态横幅在场时不算兜底告警」的**定向**白名单（只豁免 `COPY.tools.envBanner` 文本且 severity=info 的 Alert），防将来其它合法 info 条目再次误伤——属口径精化，不改变当前判决。
3. **gates-parity / view-fieldnames 双版口径**（r03 版 vs 非 r03 版判决不一致）与 deeplink 双版同构：round-05 ⑥-4/⑥-5 的建议仍有效——非 r03 版的接口级硬断言留待 round-07 接口级改造（spec U-011 语义）后统一，或主 agent 裁决下线其一。
4. **purity-leak 的 9 红分账**：9 红含 4 个不同根因（内联文案 77 处 / 字段名下发 / 词表漏词 exit_check / dist 缺 norm_num）——round-07 修复字段名接口面时会自动消掉其中 3 类，建议收口时按根因分批验证而非整脚本绿。

## 附：执行环境与清理确认

- 服务：Start/Stop-LaneServer 自动起停（首轮 pid 22924→复跑 25116），回归结束端口 **6323 无监听**；泳道残留 node 进程 0；lean 残留 0（worker=0）。
- 浏览器：全部走 `tests/_browser.mjs`（用完即关）；`%TEMP%` c5-fe-* profile 由脚本自清。
- results.jsonl：已去重至 **30 条**（28 自动 + 2 手工基线，每脚本仅终轮）。
- 开发期辅助（留档工位根）：`qa2-tally.ps1` / `qa2-final.ps1`（本轮台账取数脚本，非测试资产）。
- 未做 git 操作；未重建 dist；`tools/qa/*.ps1`、产品代码、台账总池未触碰。
- **本轮写入面**：`tools/qa/lanes/frontend/{qa-frontend-r03-gate-decision,qa-frontend-render-robustness}.mjs`（C 档修复，工位副本已同步）、`tmp/qa-harness/06/frontend/**`、本报告。

---

## 【QA-3 追加】ADJ-MA-03 定向复验（2026-10-27，主 agent 三项口径修正后）

- 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes frontend -Only qa-frontend-r03-parse-fallback,verify-content -TimeoutSeconds 1800`
- 结果：**2/2 全绿（exit 0/0，失败项 0/2）**，端口 6323 由入口正常起停（pid 4316，结束已停止）。

| # | 脚本 | 上轮（本报告①表） | 本轮 | 断言 | 结论 |
|---|---|---|---|---|---|
| 1 | tests/qa-frontend-r03-parse-fallback | ❌ 12/1（**A → QA-06-frontend-002**：EnvBanner `/环境|LEAN|依赖/` 误命中 `C5_LEAN_WORKERS`，对照组「正常路径零告警」被命中） | ✅ exit 0 | **13/0** | **ADJ-MA-03（EnvBanner 正则收窄为 `/环境未配置|缺少 \.lake|判卷不可用/`）+ dist 重建（index-Bu8eR0sV.js）复验通过**——原唯一红（对照组被横幅命中）翻绿，断言总数不变（13 = round-05 同构；round-06 首轮 12 过 + 1 红）。QA-06-frontend-002 **可关闭**（哨兵保留：横幅若再误亮即复红） |
| 2 | tools/verify-content | ❌ exit 1（A → QA-06-frontend-001：78 项未达标） | ✅ exit 0（220ms） | – | **ADJ-MA-01（difficulty 1–5）+ ADJ-MA-02（摘除共形映射示例）复验通过**：0 违规。QA-06-frontend-001 的内容面 **可关闭**（77 条 difficulty 值域裁决 + 覆盖登记摘除均已落地；工位 verify-content 已是 1–5 口径） |

- 台账卫生：`results.jsonl` 已去重至 **30 条**（每脚本终轮唯一；本次定向 2 条覆盖首轮同脚本条目）。
- 本追加写入面：仅本节 + 工位 results.jsonl 去重；未改任何脚本与产品文件。
