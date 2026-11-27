# Round-06 · release 泳道报告（release_v161 修复后首轮全量回归）

- 执行人：QA-3 agent（round-06 Wave 2）
- 日期：2026-10-27（10:52 首轮起跑，含 7 项复跑与工位同步，当日完成）｜ 工位：`tmp/qa-harness/06/release/` ｜ 端口 6325 ｜ needServer=false（入口不起服务）
- 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 06 -Lanes release -TimeoutSeconds 3000`
- 结论速览：**27 脚本（终轮）｜ 24 通过 ｜ 3 失败**（首轮 18/9；7 项 C 档处置后复跑收敛）。**任务书「应转绿」清单全部兑现**：update-selfcheck-ok **20/0**（r05 15/5，QA-04-release-006 五连锁全消——带自检覆盖安装**提交成功**）、selfcheck-diagnosis **59/0**（REL-1 aborted 指针 + 基线四步全绿）、r02-update-chain **30/0**（**场景 A 带自检提交成功**，REL-6 翻转成立）、r05-publish-defects 16/0（r05 12/4）、installer-data 13/0（r05 11/2）、r06-r07-r10-boundary 37/0（r05 35/2）、publish-gate 31/0（r05 29/1）、port-matrix 21/0（r05 20/1）等。**A 档=1（新登记 QA-06-release-001：版本 SSOT 断裂）｜ B 档=1（encoding-redline U-014，任务书预期仍红）｜ C 档=8（7 项脚本/工位处置 + test-env 两条禁改区假红仅登记）｜ D 档=0。**

---

## ① 执行明细表（终轮，来自 `tmp/qa-harness/06/release/evidence/results.jsonl`，每脚本恰 1 条）

| # | 脚本 | exit | 断言 过/红 | 用时 | 判定 |
|---|---|---|---|---|---|
| 1 | tools/update/test-checksums.ps1 | 0 | 18/0 | 5.5s | PASS |
| 2 | tools/update/test-env.ps1 | 1 | 7/2 | 7.4s | FAIL = C-类×2（均禁改区，见③-C-8；round-04/05 同位假红 + 本轮新增 lake-build 指引文案误报） |
| 3 | tools/update/test-notes.ps1 | 0 | 8/0 | 1.1s | PASS |
| 4 | tools/update/_test-boundary.ps1 | 0 | 4/0 | 3.0s | PASS |
| 5 | tools/update/verify-portable.mjs | 0 | 16/0 | 4.3s | PASS |
| 6 | tools/update/verify-fresh-start.mjs | 0 | 9/0 | 26.7s | PASS |
| 7 | tests/qa-release-data-preservation | 0 | **31/0** | 114.8s | 首轮 30/1（C-3）→ 复跑全绿；**A2 带自检覆盖安装提交成功**（r05 首次转绿） |
| 8 | tests/qa-release-desktop-phase-machine | 0 | 33/0 | 8.1s | PASS |
| 9 | tests/qa-release-encoding-redline | 1 | 5/1 | 0.3s | 首轮 4/2（BOM×2 测试资产已修）→ 5/1；唯一红 = B（U-014 幽灵文件，任务书预期仍红） |
| 10 | tests/qa-release-installer-data | 0 | **13/0** | 0.2s | **预期转绿**（r05 11/2：QA-04-release-008 安装器豁免 + 009 卸载保留兑现） |
| 11 | tests/qa-release-package-boundary-scan | 0 | 24/0 | 5.1s | PASS |
| 12 | tests/qa-release-pack-boundary | 0 | 28/0 | 10.7s | PASS（无规模口径问题） |
| 13 | tests/qa-release-phase-machine | 0 | 14/0 | 18.8s | PASS |
| 14 | tests/qa-release-port-matrix | 0 | **21/0** | 375.9s | **预期转绿**（r05 20/1：QA-04-release-004 端口判据兑现）；C-1 修复版执行 |
| 15 | tests/qa-release-publish-gate | 0 | **31/0** | 152.2s | **预期转绿**（r05 29/1：QA-04-release-005 数据隔离兑现；QA-04-release-010 残留服务未复现——152s 正常返回） |
| 16 | tests/qa-release-r01-selfcheck-diag | 0 | **27/0** | 121.2s | 首轮 21/5（C-6）→ 确定性注入后全绿 |
| 17 | tests/qa-release-r02-update-chain | 0 | **30/0** | 356.3s | **场景 A 翻转成立**：原样包 + 带自检 ⇒ success/committed；首轮 23/7（C-7 工位陈旧）→ 复跑全绿 |
| 18 | tests/qa-release-r03-r04-guards | 0 | 14/0 | 13.3s | 首轮 14/1（C-4）→ 扫描器等值口径修正后全绿 |
| 19 | tests/qa-release-r05-publish-defects | 0 | **16/0** | 289.5s | **预期转绿**（r05 12/4：004×2 + 005×2 全消） |
| 20 | tests/qa-release-r06-r07-r10-boundary | 0 | **37/0** | 4.8s | **预期转绿**（r05 35/2：008/009 兑现） |
| 21 | tests/qa-release-r09-fault-matrix | 0 | 44/0 | 244.6s | PASS |
| 22 | tests/qa-release-r11-update-state | 0 | 14/0 | 94.3s | PASS |
| 23 | tests/qa-release-reproducible | 0 | 8/0 | 8.5s | PASS |
| 24 | tests/qa-release-scale-constants | 0 | 3/0 | 0.2s | C-5 修复版执行（等值口径） |
| 25 | tests/qa-release-selfcheck-diagnosis | 0 | **59/0** | 290.9s | **预期转绿**（r05 57/2：基线自检四步全绿 + REL-1 aborted 指针断言成立） |
| 26 | tests/qa-release-update-selfcheck-ok | 0 | **20/0** | 175.4s | **预期转绿**（r05 15/5：purity 步通过 ⇒ 不再回退；R-12 翻转断言「带自检更新提交成功、purity=pass」成立） |
| 27 | tests/qa-release-version-ssot | 1 | 25/1 | 0.2s | FAIL = **A（QA-06-release-001，新登记）** |

断言级合计（27 脚本终轮）：**563 断言 = 559 通过 / 4 失败**（4 红 = test-env×2 + encoding-redline×1 + version-ssot×1）。首轮为 18/9 脚本、~540/23 断言；C 档复跑清偿 19 红。

## ② 缺陷清单

### A. 新产品缺陷（新登记，全格式）

#### QA-06-release-001 [P2] 版本单一事实源（SSOT）断裂：安装器常量已推进 1.6.1，仓库根 `VERSION` 仍为 1.6.0

- **状态**：OPEN（修复面在禁改区 `winapp_build/**`、根 `VERSION`，登记待主 agent/Wave 3 处置）
- **泳道**：release
- **发现脚本**：`qa-release-version-ssot`（唯一红：「CourseAppInstaller.cs 的 Version 常量等于根版本 — Version=1.6.1」；该脚本 round-05 为 26/0）
- **复现步骤**：读仓库根 `VERSION`（=1.6.0）与 `winapp_build/installer/CourseAppInstaller.cs:20`（`private const string Version = "1.6.1";`，git 工作树 M 状态——REL 批次推进）比对。
- **期望**：version-ssot 门禁口径——所有版本声明（根 VERSION / Channel5-Local VERSION / edition.json about.version / 安装器常量）逐一相等。
- **实际**：安装器常量 = 1.6.1、根 VERSION = 1.6.0，其余三处 = 1.6.0。安装器先于发布截断（Wave 3）单方面推进，SSOT 断裂。
- **影响面**：版本口径门禁红；若按现状打包，安装器显示版本与 update 链路登记版本（1.6.0→1.6.1 的 from/to 口径）可能错位。定 P2（发布截断前必须收口，但属单点常量修正）。
- **修复方向**：二选一——① Wave 3 发布截断时把根 `VERSION`（及 Channel5-Local/VERSION、edition.json）一并推进 1.6.1（与本轮 REL 的意图一致）；② 回退安装器常量至 1.6.0。需主 agent 裁决时序。
- **证据**：`tmp/qa-harness/06/release/evidence/version-ssot.json` + `results.jsonl` version-ssot 条目（stderrFile）。

### B. 已知缺陷复现映射（1 项，任务书预期仍红）

| 脚本 | 红 | 映射 | 备注 |
|---|---|---|---|
| encoding-redline | 1（「扫描面内文件全部可读」— `Channal_5_Windows/web/dist/assets/index-ByekFclE.js`） | **QA-04-release-007 / U-014**（主仓库索引/工作树分裂） | 与 r05 逐字同文；`git status`：`D index-ByekFclE.js`（跟踪未删）+ `?? index-Bu8eR0sV.js`（新指纹未跟踪）——Wave 3 提交前端重建后转绿；**本轮不动**（任务书明示）。第 2 红（BOM×2）为测试资产侧回归，已修（见③-C-8） |

### C. 测试资产处置（本轮已修/已同步；含 2 条禁改区假红仅登记）

1. **C-1 `qa-release-port-matrix.mjs`（随跑修复，21/0）**：「自检的失败点不是端口」断言以「自检恒非零（QA-02-release-001，1-purity 失败）」为前提（注释自述）——净化修复后自检可能全绿 ⇒ firstFail 不存在 ⇒ 假红。**修复**：改条件哨兵（exit 0 时空真；非零时失败点必须落四个必需步），原「绕开并选出未被占用端口」断言保留。已在 lane 到达前同步工位，以修复版执行。
2. **C-2 `qa-release-update-selfcheck-ok.mjs`（15/5 → 20/0）**：「R-12（已知阻塞）带自检的第二次更新仍因净化门禁失败而回退」以 QA-04-release-006 未修为前提。**修复（REL-6 翻转）**：第二次更新恢复**带自检**（去掉 -SkipSelfCheck 特批），断言翻转为「带自检的更新提交成功：purity=pass、journal=committed；回退即门禁回归哨兵」。实测：第二次更新 success，selfCheck 四步全 pass。
3. **C-3 `qa-release-data-preservation.mjs`（30/1 → 31/0）**：A2 首轮 `E_SERVER_NOT_READY`（25s 内首个 node 实例未完成 listen；同端口热启第二实例立即就绪——全新安装目录冷启 Defender/FS 延迟）。A2 的 `C5_TIMEOUT_MS=25000` 为联网克隆时代口径（r05 为 90000）。**修复**：A2 专属 env 提至 120000（对齐 port-matrix/r01/update-selfcheck-ok），(B) 故障场景保持 25000 快速失败。复跑 A2 提交成功。
4. **C-4 `qa-release-r03-r04-guards.mjs`（14/1 → 14/0）**：全仓规模常数扫描器把 `Channal_5_Windows/verify-v16.mjs:75` 的 `chapters.length < 12` 命中为硬编码规模常数——该行是 QA-05-e2e-003 修复新增的**拒绝缩水下限守卫**（`<`），不钉死期望规模。**修复**：扫描器只把**等值比较**（`===`/`==`/`!==`/`!=`）计为命中，`<`/`<=`/`>`/`>=` 上下界守卫豁免（阴性对照 `==` 仍检出，守卫非恒真）；输出改印实际运算符。
5. **C-5 `qa-release-scale-constants.mjs`（同口径修复，3/0）**：与 C-4 同一 CMP 正则，同修（在 lane 到达前同步工位，以修复版执行）。
6. **C-6 `qa-release-r01-selfcheck-diag.mjs`（21/5 → 27/0）**：场景依赖「1-purity 在旧内容下必然自然失败」——修复后自然失败不复存在（且工位陈旧门禁使失败点漂移到 2-content，5 条 purity 中心断言全假红）。**修复（REL-6 同模式）**：改**确定性注入**——`makeFaultPackage` 对 `tools/verify-purity.mjs` 注入 exit1，用故障包执行两轮 apply-update；「泄漏条数 > 0」断言改为「正文含注入故障标记（红因可定位）」。两轮诊断留存/诱饵鉴别力/指针推进断言全绿。
7. **C-7 工位产品源副本陈旧（工位侧同步，非脚本改动）**：release 工位的 `Channal_5_Windows/tools/verify-content.mjs`（1–3 旧门禁）、`v15-registry.json`（仍含共形映射示例，requiredCoverage=10）、`web/src/App.jsx`（旧 EnvBanner 正则）、`web/dist`（旧指纹 index-DMQoS1TD.js）落后于仓库现行版 ⇒ 沙箱自检 2-content 步 78 项假红（r02 场景 B 实测日志）。**已同步**上述 4 文件 + 新 dist 资产（index-Bu8eR0sV.js），并删除旧资产。**核实**：工位 `Channal_3_Content` 全量 175,031 文件与仓库逐字节一致（内容数据不陈旧）；server/*.js、verify-purity、verify-v15/v16 一致。受影响脚本（r02 / selfcheck-diagnosis / update-selfcheck-ok / data-preservation A2）复跑后全绿。
8. **C-8 BOM 回归（测试资产侧，已修）**：ADJ-MA-01 编辑给 `tools/qa/lanes/content/{qa-content-difficulty-gate,qa-content-gate-injection}.mjs` 带上 UTF-8 BOM ⇒ encoding-redline 新增「BOM×1」×2（该红线扫全仓 git 面，工位副本无关）。已剥 BOM（工位副本同步），复跑 encoding-redline 5/1。
9. **C-9（仅登记，禁改区）`tools/update/test-env.ps1` 7/2**：
   - ⑤「包内不含更新与发布工具 — 缺少发行目录」：顺序依赖假红（stage 由 selfcheck-diagnosis 稍后产出），round-04/05 同位同文，rounds.md 有载；
   - **本轮新增**：「更新链路脚本无联网与依赖安装 — selfcheck.ps1: lake build」——v1.6.1 离线修复（QA-04-release-003 方向）给判卷跳过原因新增用户指引文案「…请先执行 lake build…」（git 确认 HEAD 版本 0 命中、工作树新增），test-env 的红线正则 `lake\s+build` 对**指引字符串**误报（非实际调用；同文件 394 行为 skipReason 文本）。修法（需改 `tools/update/test-env.ps1`，禁改）：正则收窄到命令调用上下文或排除字符串字面量。**两条均为假红，不构成产品缺陷；正式登记留主 agent/Wave 3。**

### D. 环境失败

无。无 BLOCKED；内存红线最低点 >16 GB 空闲；无超时（最长单脚本 375.9s port-matrix < 3000s 预算）；无 QA-04-release-010 残留服务复现（publish-gate 152s 正常返回，结束后 6325 无监听、无孤儿进程）。

## ③ 预期对照（任务书 vs 实测）

| 任务书预期 | 实测 | 结论 |
|---|---|---|
| **update-selfcheck-ok**（purity 步通过 ⇒ 不再回退，5/0 或仅剩环境项） | **20/0**：R-02 带自检覆盖安装 success/committed、四步全 pass；R-12 翻转断言（第二次带自检更新提交成功）成立 | ✅ |
| selfcheck-diagnosis（REL-1 aborted 指针） | 59/0：基线自检四步全绿（4 份步骤日志 + summary）；故障注入矩阵 44 断言逐项成立；中断留档/指针断言全绿 | ✅ |
| r02-update-chain 场景 A（REL-6 翻转） | **30/0**：场景 A 原样包+带自检 ⇒ code=0、result=success、journal=committed、四步全 pass、VERSION 推进 | ✅ |
| r05-publish-defects（端口/数据隔离已修） | 16/0（r05 12/4） | ✅ |
| installer-data + r06-r07-r10-boundary（安装器豁免+卸载保留） | 13/0 + 37/0（r05 11/2 + 35/2） | ✅ |
| publish-gate / port-matrix / phase-machine / desktop-phase-machine / package-boundary-scan / pack-boundary / reproducible / version-ssot / scale-constants / r01 / r03r04 / r09 / r11 | 31/0 / 21/0 / 14/0 / 33/0 / 24/0 / 28/0 / 8/0 / **25/1（A 档，例外见②）** / 3/0 / 27/0 / 14/0 / 44/0 / 14/0 | ✅（version-ssot 例外） |
| 应仍红：encoding-redline（U-014） | 5/1，唯一红 = 幽灵文件 index-ByekFclE.js（逐字同 r05） | ✅ |
| 数量敏感：boundary/pack 断言若引用 .lake 体积/载荷规模 | 预扫两脚本与 `_test-boundary.ps1`、`scale-constants`——无任何体积/规模断言依赖旧 12GB 口径；实际命中点为 verify-v16 的 `< 12` 下限守卫（C-4/C-5 已按等值口径修正） | ✅（未发生） |

**超出预期的转绿**：data-preservation **31/0**（r05 30/1——A2 带自检覆盖安装首次提交成功）、port-matrix 21/0、publish-gate 31/0、r05-publish-defects 16/0、r06-r07-r10 37/0（上述 5 项为 r05 的 10 红中 7 红的清偿；余 3 红 = update-selfcheck-ok 5 红 + selfcheck-diagnosis 2 红，亦全部清偿）。

## ④ 下一轮建议

1. **QA-06-release-001 收口**：Wave 3 发布截断时统一推进根 VERSION/Channel5-Local VERSION/edition.json 至 1.6.1（届时 version-ssot 自动转绿），或回退安装器常量——需主 agent 定时序。
2. **test-env 两条假红的正式修复**（禁改区，Wave 3）：⑤ 改「stage 缺失 ⇒ skip+注明」；lake-build 红线正则收窄到命令调用上下文。建议给两者正式编号，避免逐轮占用失败预算。
3. **encoding-redline 转绿路径**：Wave 3 提交前端重建（git add 新资产 + git rm 旧资产）即可——U-014 的唯一修复面。
4. **工位同步机制**：本轮 C-7 暴露「工位产品源副本随修复推进而陈旧」的结构性问题（round-06 的 content/frontend 工位由主 agent 手工同步过，release 工位漏了）。建议 New-QaLanes.ps1 增加回归入口前置校验（工位 verify-content/v15-registry 与仓库哈希不一致即警告或自动同步），或回归入口汇总后校验「沙箱自检红是否与仓库门禁绿矛盾」。
5. **makeFaultPackage 确定性注入范式**（C-6）：凡「自检失败 ⇒ 后续行为」类场景（r01/data-preservation A2 的反面用例）建议统一改注入式，摆脱对内容时代状态的依赖。

## 附：执行环境与清理确认

- 服务：本泳道 needServer=false，入口未起服务；各脚本自起自停的沙箱服务全部随用例退出；结束后端口 **6325 与 5175..5194 无监听**；`qa-harness\06` 引用的 node/git/lean 孤儿进程 **0**。
- 磁盘：`work/` 峰值 ~2.2 GB → 分块清理 5 个大目录（r02-update-chain 170 / selfcheck-diagnosis 121 / r09-fault-matrix 121 / r05-publish-defects 97 / data-preservation 95 MB）后 **274.9 MB**（< 500 MB 纪律线）。
- results.jsonl：**27 条**（每脚本终轮唯一；首轮 27 + 复跑 8 中间条目已按「保留终轮」去重 35→27）。
- 本轮写入面：`tools/qa/lanes/release/{qa-release-port-matrix,qa-release-update-selfcheck-ok,qa-release-data-preservation,qa-release-r03-r04-guards,qa-release-scale-constants,qa-release-r01-selfcheck-diag}.mjs`（C 档，工位副本同步）、`tools/qa/lanes/content/{qa-content-difficulty-gate,qa-content-gate-injection}.mjs`（BOM 剥除）、工位 `tmp/qa-harness/06/release/**`（含 C-7 产品源副本同步）、本报告、`evidence/QA3-log.md`。
- 未做 git 操作；未触碰 `Channal_5_Windows/**`、`Channal_3_Content/**`、`tools/update/**`、`winapp_build/**`、`tools/qa/*.ps1`、台账总池（defects/rounds/unresolved.md）。
