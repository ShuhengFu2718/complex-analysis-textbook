# round-05 · content 泳道报告（逻辑判定引擎与 L2 判据边界专项）

> 执行人：round-05 content 泳道测试 agent（只测不改）
> 日期：2026-10-26 ｜ 工位：`tmp/qa-harness/05/content/`（round-05 复验前已重建）｜ 端口 6221 ｜ Lean worker=0
> 命令：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 05 -Lanes content -TimeoutSeconds 1800`
> 结果：**29 脚本 / 14 通过 / 15 失败**；断言级 **228 passed / 39 failed**（round-04 为 169/38；增量全部来自本轮新增 2 脚本：+59 过 / +1 红，其余 27 脚本断言计数与 round-04 **逐项一致**）
> 总耗时约 4 分钟（脚本累计 ~97 s；content 泳道无 Lean 池，仅 3 个脚本按需起一次性 lean CLI 探针，各 ~20 s）

---

## ① 覆盖范围与测试点

基线 27 脚本（3 基础门禁 + 7 个 needServer + 17 个静态通配）+ 本轮新增 2 个 = 29。

### 新增脚本 1：`tools/qa/lanes/content/qa-content-logic-engine-boundary.mjs`（P1，needServer=false，27 断言：26 过 / 1 红）

落实 `tmp/qa-harness/04/new-test-ideas.md` §3(4)。被测 = 工位 `server/logic-engine.js`（纯函数动态导入，与运行实例同源；已核对与仓库副本逐字节一致）。测试点：

| 组 | 断言数 | 覆盖 |
|---|---|---|
| normalize 归一矩阵 | 6 | null/undefined→''；首尾+内部连续空白折叠；全角逗号/括号→半角；ASCII 小写折叠；中文/数字不误伤（负向对照） |
| 多选分隔切分 | 4 | **全角逗号分隔必须判对（本轮唯一红灯 → QA-05-content-001）**；全角分号对照（在切分集内）；半角混分隔+项内空白；数值选项字符串/数组双形态 |
| 集合/顺序语义钉住 | 6 | set-equal 重复项去重（宽松语义钉住）；set-equal 顺序不敏感；seq-equal 顺序敏感；元素数必须相同；字符串≡数组形态；空集==空集边界 |
| toBool 接收集 | 4 | 真值集 {true,'真','true'(任意大小写),'1','t','T',两侧空白}；假值集 {'',null,undefined,'false','0','是','对','yes','01',数字1}；'真' 真但 '是'/'对' 假（中文真值面极窄，钉住）；锚定全等（'01'/'truelly' 拒绝） |
| in-closed-set 数组边界 | 3 | 字符串命中/集外两向；**单元素数组意外命中**（normalize(['A'])='a' 恰好落集内，钉住）；**多元素数组与答案同值仍判错**（串化 'a,b' 永不命中，钉住） |
| 降级分支 | 1 | gradable=false / 缺 answer / 缺 match / 未知 match 四分支一律 gradable=false 且**不回发 answer** |
| 题库全量回归 | 3 | 35 题真值全对；35 题构造错误全错（防恒真）；边界写法变体（多空格/小写/重复项/等价字符串布尔）全对 |

### 新增脚本 2：`tools/qa/lanes/content/qa-content-l2-criteria-boundary.mjs`（P2，needServer=false，33 断言：全绿）

落实 new-test-ideas §3(7)。被测 = 工位 `server/verify-engine.js`（checkL2 / normalizeL2 / checkFills / assembleSkeleton）+ `server/logic-engine.js`（normalize，做跨模块一致性）。测试点：

| 组 | 断言数 | 覆盖 |
|---|---|---|
| checkL2·keywords | 6 | mustExclude 违禁词双向（单/多词全列出）；mustInclude 缺失全列出；必含+违禁同时报；**库名别名归一双向等价**（Mathlib≡标准数学库、ComplexToolkit≡本课程的证明库，两侧同过 stripLibNames）；关键词与作答各自全半角归一互配 |
| checkL2·template | 5 | 按序全中→过；**顺序写反→failedSegment.index=1（第一个无法按序匹配的片段，非最后一个）**；首片段缺失→index=0；中间缺失→index=该下标；片段/文本全半角归一互配 |
| checkL2·candidates | 4 | 规范句式→过；非规范→matchHint 非空含候选数；首尾空白容忍；不受支持类型→matchHint 说明（钉住） |
| normalizeL2 全半角表 | 7 | 18 项映射逐项分组核验（，。；：？！／（）、／《》【】／“”‘’）；全角空格内部→单半角空格、独立→被 trim；nullish→''；连续空白折叠；**不做大小写折叠（'AbC' 原样，钉住与 logic-engine.normalize 的口径差异）** |
| 两套归一一致性 | 2 | 共同字符（，（））映射逐项一致；行为级探针 5 串 `normalizeL2(s).toLowerCase() === normalize(s)`（含全角字母、内部全角空格、大小写混合）——**漂移即红** |
| checkFills | 6 | unknown-slot 错误体完整（全部未知键 h9,h8 + 全部已声明键 h1,h2）；未填挖空位→ok=true/passed=false/failedHoles 含该位/reason=mismatch；exact 命中对+大小写错；candidates 候选外判错；**字面全等钉住（'Simp'、'si mp' 均判错）**；两侧 trim 容忍 |
| assembleSkeleton | 3 | 未填占位→空串且不残留 `⟦HOLE:…⟧`；已填→替换值；多余 fills 键无害（钉住，未知键仅由 checkFills 拦截） |

---

## ② 执行明细表（29 项，来自 `tmp/qa-harness/05/content/evidence/results.jsonl`，每脚本仅最终轮）

| # | 脚本 | exit | 断言 过/红 | 耗时 | 判定 |
|---|---|---|---|---|---|
| 1 | tools/verify-content.mjs | 0 | – | 170ms | PASS |
| 2 | tools/verify-purity.mjs | 1 | –（188 处违规，退出码级） | 283ms | FAIL = B（QA-04-content-005） |
| 3 | server/audit-quiz-static.mjs | 0 | – | 274ms | PASS |
| 4 | tests/qa-content-answer-libname.mjs | 0 | 4/0 | 233ms | PASS |
| 5 | tests/qa-content-api-leak.mjs | 1 | 10/3 | 424ms | FAIL = B（QA-04-content-002 + QA-04-frontend-005） |
| 6 | tests/qa-content-logic-parity.mjs | 0 | 14/0 | 285ms | PASS |
| 7 | tests/qa-content-prompt-answer-divergence.mjs | 0 | 9/0 | 20.2s | PASS（口径为「19 题不同源逐题可定位+裁定」，非零发散判红；见③说明） |
| 8 | tests/qa-content-schema-compat.mjs | 1 | 3/4 | 187ms | FAIL = B（QA-04-content-004） |
| 9 | tests/qa-content-schema-fallback.mjs | 1 | 4/2 | 227ms | FAIL = B（QA-04-content-004） |
| 10 | tests/qa-content-viz-registry.mjs | 1 | 15/1 | 216ms | FAIL = B（requiredCoverage 覆盖缺口，QA-04-content-003 门禁缺失同族） |
| 11 | tests/qa-content-adjudication-ledger.mjs | 0 | 9/0 | 416ms | PASS |
| 12 | tests/qa-content-candidate-equivalence.mjs | 1 | 3/3 | 19.7s | FAIL = B（QA-04-content-006 ×2 + QA-04-content-007 ×1） |
| 13 | tests/qa-content-candidate-kit.mjs | 0 | – | 110ms | PASS |
| 14 | tests/qa-content-candidate-variant-scan.mjs | 1 | 8/1 | 20.3s | FAIL = B（QA-04-content-007） |
| 15 | tests/qa-content-coverage-claims.mjs | 1 | 7/4 | 161ms | FAIL = B（登记覆盖率口径，U-002 族，r04 已红同数） |
| 16 | tests/qa-content-difficulty-gate.mjs | 1 | 1/4 | 457ms | FAIL = B（QA-04-content-003） |
| 17 | tests/qa-content-gate-injection.mjs | 1 | 4/2 | 646ms | FAIL = B（QA-04-content-003） |
| 18 | tests/qa-content-hot-reload.mjs | 0 | 8/0 | 31.2s | PASS（工位重建后正常，符合 r04 台账预期） |
| 19 | tests/qa-content-id-triangulation.mjs | 0 | 12/0 | 162ms | PASS |
| 20 | tests/qa-content-l2-criteria-boundary.mjs ★新 | 0 | 33/0 | 123ms | PASS |
| 21 | tests/qa-content-logic-engine-boundary.mjs ★新 | 1 | 26/1 | 126ms | FAIL = **A（QA-05-content-001，新登记）** |
| 22 | tests/qa-content-logic-keyspace.mjs | 0 | 7/0 | 124ms | PASS |
| 23 | tests/qa-content-purity-violations.mjs | 0 | 7/0 | 419ms | PASS |
| 24 | tests/qa-content-quiz-structure.mjs | 0 | 22/0 | 161ms | PASS |
| 25 | tests/qa-content-registry-caliber.mjs | 1 | 5/4 | 288ms | FAIL = B（登记口径机读化缺口，U-002 族） |
| 26 | tests/qa-content-registry-ssot.mjs | 1 | 2/4 | 163ms | FAIL = B（同上） |
| 27 | tests/qa-content-required-coverage.mjs | 1 | 0/4 | 454ms | FAIL = B（QA-04-content-003） |
| 28 | tests/qa-content-yaml-hygiene.mjs | 1 | 6/2 | 185ms | FAIL = B（difficulty 越界 77 条 = 003 族；Ch01/02 必填字段缺失 = 004 族） |
| 29 | tests/qa-content-yaml-spec.mjs | 0 | 9/0 | 174ms | PASS |

分类汇总：A=1（新缺陷）｜B=14（已知复现，不重复登记）｜C=0（最终轮无测试脚本自身缺陷；回归前的两处口径修正见⑦）｜D=0（无 NO_SERVER / SERVER_LOST / MISSING，服务起停正常，29/29 全部真实执行）。

---

## ③ 缺陷清单

### 3.1 新缺陷（本轮登记 1 条）

#### QA-05-content-001 [P1] 逻辑判定引擎 `toList` 切分集不含全角逗号 ⇒ 中文逗号分隔的多选作答整串被当一个选项判错

- **状态**：OPEN
- **泳道**：content（发现）/ api（受影响面：`POST /api/view/logic/judge` 接受字符串作答）
- **首次发现**：round-05（2026-10-26，content 泳道 agent）
- **复现步骤**：
  1. 动态导入 `server/logic-engine.js`（纯函数）
  2. `judgeExercise({ match:'set-equal', answer:['A','B'] }, 'A，B')`
- **期望**：`correct=true` —— 中文输入法下用全角逗号分隔多选是常态，且同文件 `normalize()` 明确实现了 `，→,` 映射，说明全角逗号在设计预期内
- **实际**：`gradable=true, correct=false` —— `toList`（logic-engine.js:23）的切分正则 `/[,;；]/` **不含全角逗号**，切分发生在 `normalize` **之前** ⇒ `"A，B"` 被当成**单个**选项，归一后为 `'a,b'`，与答案集合 `{'a','b'}` 比对必然不等
- **题库面破坏范围**：21 道 set-equal 中 **11 道**（数组型答案且 ≥2 项）在全角逗号串接作答下**全部判错**（如 logic-u01-e01 作答 `"0，2"`、e05 三项配对题、logic-u04 关系性质多选等；逐条清单见证据 JSON 的 `fullwidthComma.bankFails`）
- **根因**：切分集遗漏 `，`；归一化（`，→,`）与切分（不含 `，`）两步口径不一致，属实现遗漏而非口径排除
- **证据**：`tmp/qa-harness/05/content/evidence/qa-content-logic-engine-boundary.{out,err}.log`、`tmp/qa-harness/05/content/evidence/logic-engine-boundary.json`（`fullwidthComma` 节：合成用例 + 11 条题库面判错）
- **修复方案**：切分集扩为 `/[,，;；]/`。⚠ 修复注意：logic-u04-e04 / u04-e07 的**选项本身含半角逗号**（如 `l(y,x)`、`r(x,x)`），若采用「先整体 normalize 再切分」的方案会把项内逗号误切——推荐只扩切分集；数组作答路径不受影响（数组原样进 asSet）
- **防回归断言**：`tools/qa/lanes/content/qa-content-logic-engine-boundary.mjs`（「全角逗号分隔的多选作答必须判对（set-equal）」即本条哨兵；修复后该断言翻绿）

### 3.2 已知缺陷复现映射表（14 项，**计数与 round-04 全部一致，零漂移**）

| 脚本 | r05 过/红 | r04 过/红 | 计数比对 | 映射既有 ID |
|---|---|---|---|---|
| verify-purity | exit1 | exit1 | **188 处 = r04**（`[purity] 检出 188 处内部术语泄漏`） | QA-04-content-005（→U-002） |
| qa-content-api-leak | 10/3 | 10/3 | **37 处 holes[].prompt 泄露 = r04**；evidence JSON 与 r04 **逐字节相同** | QA-04-content-002；第 3 红（`logic-u01` 内部标识）= QA-04-frontend-005（→U-006 契约口径） |
| qa-content-schema-compat | 3/4 | 3/4 | evidence 逐字节相同 | QA-04-content-004 |
| qa-content-schema-fallback | 4/2 | 4/2 | 唯一字段差异 = base 端口 6211→6221（泳道端口按轮换） | QA-04-content-004 |
| qa-content-viz-registry | 15/1 | 15/1 | evidence 逐字节相同 | requiredCoverage「共形映射示例」无可视化覆盖（QA-04-content-003 门禁缺失同族 + 内容侧 U-002） |
| qa-content-candidate-equivalence | 3/3 | 3/3 | 红项逐一相同（simp×1 + 等价口径×2） | QA-04-content-006（口径冲突）、QA-04-content-007（ch03-ml-est-01#2 simp） |
| qa-content-candidate-variant-scan | 8/1 | 8/1 | 红项相同（simp）；差异仅 toolchain 时间戳与工位路径 | QA-04-content-007 |
| qa-content-coverage-claims | 7/4 | 7/4 | evidence 逐字节相同（233/171 分母混用、ch01=93% 等） | 登记表覆盖率口径（U-002 族；r04 已红同数，无独立 ID） |
| qa-content-difficulty-gate | 1/4 | 1/4 | **越界 77/227（分布 4×55、5×22）= r04**；evidence 逐字节相同 | QA-04-content-003 |
| qa-content-gate-injection | 4/2 | 4/2 | evidence 逐字节相同 | QA-04-content-003 |
| qa-content-required-coverage | 0/4 | 0/4 | evidence 逐字节相同 | QA-04-content-003 |
| qa-content-registry-caliber | 5/4 | 5/4 | evidence 逐字节相同 | 登记口径机读化缺口（U-002 族） |
| qa-content-registry-ssot | 2/4 | 2/4 | evidence 逐字节相同 | 同上 |
| qa-content-yaml-hygiene | 6/2 | 6/2 | 红项相同（必填字段缺 Ch01/02 + difficulty 越界 77 条） | 必填字段缺 = QA-04-content-004 族；difficulty = QA-04-content-003 族 |

**比对方法**：对 14 份同名证据 JSON 做 SHA-256 对拍（r04 vs r05），14 份中 10 份**逐字节相同**；4 份"不同"者经字段级 diff 确认仅为泳道端口（6211→6221）、toolchain 探针耗时戳、工位绝对路径（04→05）三类非实质字段。

### 3.3 简报口径核对说明（预期红 vs 实际）

- **prompt-answer-divergence「37/151」**：该脚本在 r04 最终轮与 r05 **均为 PASS（9/0）**——其断言口径是「19 题题面≠判卷答案逐题可定位、裁定可由编译级证据复核」，发散事实本身**登记不判红**（转研判）。37（api-leak 的 prompt 泄露处数）/151（有题库步骤总数）两个数字属 api-leak 与 purity 的证据面，本轮均无变化。该发散族实际映射 **U-002**（`unresolved.md` 现最大编号为 U-012，**不存在 U-014**，简报所引 U-014 应为笔误）；其裁定清单含 QA-04-content-008 的三题（ch05-power-series-analytic-02/-03、ch05-isolated-zeros-02），建议主 agent 合并研判。
- **candidate-equivalence**：3 红中 1 条是 QA-04-content-007 的 simp（与 candidate-variant-scan 同根），2 条是 QA-04-content-006 的口径冲突——与 r04 相同，无计数变化。
- **hot-reload**：8/0 通过——r04 台账所述「round-05 复验前已重建工位」生效，依赖工位副本的行为正常。

### 3.4 钉住事实清单（不改产品、留证待口径；均**不是**缺陷登记）

| 事实 | 出处 | 钉住断言 |
|---|---|---|
| set-equal 对重复项宽松（`["A","A","B"]≡["A","B"]`） | logic-engine asSet（Set 去重） | logic-engine-boundary「重复项被去重」 |
| set-equal 空作答==空答案（两个空集相等判对） | 同上 | 「空集相等——钉住边界」 |
| toBool 中文真值面极窄：接受 `'真'`，拒绝 `'是'/'对'` | logic-engine:52 | 「中文真值面极窄——钉住」 |
| in-closed-set 单元素数组意外命中；多元素数组串化后永不命中 | logic-engine:82（normalize(array)→'a,b'） | 两条「钉住」断言；处置口径待产品裁定（建议显式拒收数组或按数组语义匹配） |
| checkFills 的 exact/candidates 均为**字面 trim 全等**（大小写/内部空格敏感） | verify-engine:19-21 | 「字面全等——钉住」（Lean tactic 本身大小写敏感，现状合理） |
| normalizeL2 **不做**大小写折叠（与 logic-engine.normalize 的差异面，非漂移） | verify-engine:34 | 「'AbC' 保持原样——钉住」 |
| assembleSkeleton 对多余 fills 键无害（未知键仅由 checkFills 拦截） | verify-engine:29 | 「多余键不影响——钉住」 |

---

## ④ BLOCKED

无。29/29 脚本全部真实执行（无 NO_SERVER / SERVER_LOST / MISSING / 超时）；服务 6221 由入口正常起停； Lean CLI 探针（3 个脚本）全部成功，无 mmap 失败重试。空闲内存全程 >12 GB，未触发内存红线暂停。

---

## ⑤ 结论

1. **已知缺陷零漂移**：round-04 的 14 个 content 红项在本轮**全部按原计数复现**（10 份证据逐字节相同，4 份仅端口/时间戳/路径差异）——QA-04-content-002/003/004/005/006/007 均仍待修，且无一恶化或自愈。
2. **新发现 1 条 P1**：QA-05-content-001（全角逗号分隔多选判错），题库面波及 11 道 set-equal 题；修复面小（切分集加一个字符），但须避开「项内逗号被误切」的回归陷阱（u04-e04/e07）。
3. **判定引擎与 L2 纯函数边界整体健康**：新增 60 条断言中 59 绿——normalize/normalizeL2 全半角矩阵、template 顺序定位（failedSegment.index）、mustExclude 双向、checkFills 错误体完整性、assembleSkeleton 占位替换、**两套归一跨模块一致性**全部符合预期口径。
4. 工位重建后依赖工位副本的脚本（hot-reload 等）行为正常，印证 r04 台账的工位治理结论。

---

## ⑥ 下一轮新思路

1. **QA-05-content-001 修复回归包**：修复后除哨兵翻绿外，应补一条「项内含分隔符的题不受修复影响」的防误切断言（u04-e04 set-equal、u04-e07 seq-equal 选项含 `,`）——本轮已在边界变体生成器中内置该形态（数组变体），可直用。
2. **L2 英文关键词大小写面普查**：normalizeL2 不折叠大小写（本轮钉住）。若题库 L2 spec 的 mustInclude/候选含英文术语（如 lemma 名、tactic 名），学习者大小写差异会被判错——建议下轮扫描全部 L2 spec 的关键词字符集并实测一例。
3. **两套归一一致性的扩展哨兵**：当前一致性断言只覆盖共同字符（，（））+ 空白。若后续任一侧扩表（如 normalize 补 `。；：`），把 SHARED_CHARS 动态取「两表映射目标的交集」即可自动扩哨兵。
4. **in-closed-set 数组作答的口径裁决**（转产品）：现状「单元素意外命中 + 多元素永不命中」已钉住；建议显式定义（拒收数组并回 400，或按数组语义取交集）。
5. **prompt-answer-divergence 的 19 题「题面该改」裁定**与 QA-04-content-008 三题重合、且端到端复核确认「裁定落在学习者侧」——建议主 agent 将两份清单并入 U-002 一次研判，避免逐条派工。
6. **difficulty 越界 77 条的修复热点**：分布 4×55、5×22 且集中在 appB.yaml（appb-winding/jordan 系）——内容侧修数据时优先 appB，可一次性消掉 difficulty-gate/gate-injection/yaml-hygiene 三处同族红灯。
7. （跨泳道提醒）本轮观察到 4 个 lean.exe 常驻属于 round-05 **release** 泳道工位（`05/release/build/publish-data-web/judge`）——若 release agent 结束后未回收，主 agent 收尾时按 QA-04-harness-007 的兜底逻辑清一次。

---

## ⑦ 断言口径修正（均为测试脚本自身，最终轮已收敛）

1. **边界变体生成器 v1 的串接缺陷（C 类，回归前已修）**：`qa-content-logic-engine-boundary.mjs` 最初对所有数组型答案统一用「逗号串接字符串」作边界变体；冒烟发现 logic-u04-e04（set-equal）与 u04-e07（seq-equal）的**选项本身含半角逗号**（`l(y,x)`、`r(x,x)`），toList 切分后无法还原原选项 ⇒ 2 题误报红。修正：选项含 `[,;；，]` 时改用**数组形态变体**（逐项小写），串接变体仅用于无分隔符选项。修正后该断言 35 题全对（26/1 最终态）。
2. **分组断言的 extra 文案误印（不影响判定）**：`qa-content-l2-criteria-boundary.mjs` 四条全半角分组断言的失败文案最初打印全局 `f2hBad`（混入「全角空格独立出现被 trim」这一别组已知事实，误导阅读）；改为分组过滤 `grpBad()` 后文案与断言范围一致。
3. **操作备忘（非脚本缺陷）**：cmd.exe 行内 `;`（如 `... ; echo EXIT=%ERRORLEVEL%`）会被整段追加为 powershell.exe 的脚本参数，导致 `run-regression.ps1` 的 `[int]$LeanWorkers` 收到 `EXIT=0` 而参数绑定失败（ParameterArgumentTransformationError）。调用回归入口时**不得在命令行内用分号串联**，应纯重定向或 `&&` 衔接。本轮首次启动因此失败过一次，清洁重跑后成功（29/29 有 results.jsonl 记录，无残账）。

---

## 附：结束清理确认

- 端口 6221：无监听（netstat 复核）。
- `qa-harness\05\content` 残留 node：无（按 cmdline 匹配复核；现存 4 个 lean.exe 属 release 泳道工位，未动）。
- 本 agent 临时探针：无（冒烟直跑仅覆盖写入两份证据 JSON，未建临时脚本/目录）。
- results.jsonl 台账卫生：29 行 = 29 脚本 × 1（仅最终轮）。
- 未做任何 git 操作；未改动 `Channal_3_Content/**`、`Channal_5_Windows/**`、`tools/qa/ledger/{defects,rounds,unresolved}.md`、`tools/qa/*.ps1`（写入仅 `tools/qa/lanes/content/qa-content-{logic-engine,l2-criteria}-boundary.mjs`、工位 tests 同名副本、工位 evidence/logs、本报告）。
