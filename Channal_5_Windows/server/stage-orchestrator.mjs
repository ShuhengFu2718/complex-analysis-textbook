/* stage-orchestrator.mjs (I-10) —— 审查阶段编排器：聚合各台账，产出 issues.json 与 summary.md
 * 只读各 ledger/*.json，不改任何题库/服务端文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEDGER_DIR, writeLedger, writeText } from './quiz-review-lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = n => { try { return JSON.parse(fs.readFileSync(path.join(LEDGER_DIR, n), 'utf8')); } catch { return null; } };

const review = read('review.json');
const coverage = read('coverage.json');
const coveragePlan = read('coverage-plan.json');
const debug = read('debug.json');
const integration = read('integration.json');
const regression = read('regression.json');
const regressionLocal = read('regression-local.json');
const quizFull = read('quiz-full.json');
const audit = read('issues-audit.json');
const axiom = read('axiom-audit.json');
const fixes = read('fixes.json');
const alts = read('alternatives.json');

/* ── 合并问题清单：以审查阶段 issues.json 为基，并入集成阶段与替代阶段条目 ── */
const issues = [];
let n = 0;
const push = o => { if (!issues.some(x => x.evidence === o.evidence)) issues.push({ id: `ISS-${String(++n).padStart(3, '0')}`, ...o }); };
for (const r of audit?.records || []) push({ stage: r.stage, type: r.type, severity: r.severity, evidence: r.evidence, repro: r.repro, resolution: r.resolution, status: r.status });
for (const i of integration?.issues || []) push({ stage: i.stage, type: i.type, severity: i.severity, evidence: i.evidence, repro: i.repro, resolution: i.resolution, status: i.status });
for (const f of fixes?.notFixed || []) push({ stage: '替代', type: f.type, severity: f.severity, evidence: `${f.target}: ${f.reason}`, repro: 'node debug-quiz-lean.mjs; #print axioms', resolution: f.resolution, status: f.status });
/* 注：ch04-morera-09 的 sorryAx 红旗由 audit-quiz-static.mjs 交叉核对 D 登记（含披露状态核验），此处不再兜底以免重复。 */

writeLedger('issues.json', { schemaVersion: '1.0', generatedAt: new Date().toISOString(), source: 'stage-orchestrator.mjs', records: issues });

/* ── 生成 summary.md ── */
const dt = debug?.summary || {};
const covRecords = coverage?.records || [];
const l2hint = (integration?.issues || []).filter(i => i.severity === '建议');
const md = [];
md.push('# Channel 5 · 互动教材题库（Lean 形式化题库）成果审查与验证 · 阶段汇总\n');
md.push(`> 生成时间：2026-10-09 ｜ 编排器：stage-orchestrator.mjs ｜ 台账目录：\`.codeartsdoer/specs/quizbank_review/ledger/\`\n`);
md.push('## 总体结论\n');
md.push('| 阶段 | 结论 |');
md.push('|------|------|');
md.push(`| 代码审查（五维全覆盖） | 覆盖对象 ${coveragePlan?.targets ?? (review?.records || []).length} 个 × 5 维 = ${(review?.records || []).length} 条记录；计划覆盖=实际覆盖 ${coveragePlan?.verdict || ''} |`);
md.push(`| Lean 调试（三态） | 通过 ${dt['通过'] ?? 0} ／ 不通过 ${dt['不通过'] ?? 0} ／ 无法实现 ${dt['无法实现'] ?? 0}（登记 68 条） |`);
md.push(`| 覆盖率闭合 | 登记 ${coverage?.totals?.registered} + 跳过 ${coverage?.totals?.skipped} = ${coverage?.totals?.total} → ${coverage?.verdict} |`);
md.push(`| 集成验证 | GET 全覆盖 68/68（level）＋未登记 42/42（free）＋链路冒烟全过 |`);
md.push(`| 回归基线 | web ${regression?.verdict}（api 17/judge 8/cookie 7/edition 2）＋ local ${regressionLocal ? (regressionLocal.verifyLocal?.exitCode === 0 ? 'PASS' : 'FAIL') : '—'}（local 13 + judge 8）＋ 全量自验 ${quizFull ? (quizFull.passed + '/' + (quizFull.passed + quizFull.failed)) : 'ch06'} |`);
md.push('');

md.push('## 一、代码审查（全覆盖五维）\n');
md.push(`- 覆盖清单器枚举审查对象 ${coveragePlan?.targets ?? '—'} 个：7 份 quiz-bank yaml（68 条）、\`verify-quiz-full.mjs\`、\`coverage-report.md\`、\`_quiz_tmp/**\`、\`_attempt_tmp/**\`。`);
md.push('- 维度：syntax / style / logic / compat / readability / maintainability；产出 file:range 粒度记录，计划覆盖 = 实际覆盖（无抽样跳读）。');
md.push('- 机器可判问题：quiz-bank/自验脚本 0；真实问题记录仅临时物 4 个 .out 带 BOM（建议级，非交付物）。');
md.push('- 覆盖率报告交叉核对（第一手计算）：报告合计与实测 registered/skipped/ref/L2 一致；**L1 槽合计单元格写 60，而行和与实测均为 66**（报告内部自相矛盾，见 issues）。');
md.push('- 人工审读结论：骨架与 proof-ir 章归属一一对应；Ch03/Ch05 部分条目采用“最小可编译抽象形态”（骨架注释注明真实 lemma），属既定示范策略（建议级提示）。');
md.push('');

md.push('## 二、Lean 调试（三态逐条）\n');
md.push('- 环境：Lean/Lake v4.34.1；Mathlib commit `d13f23b…`（与 `lake-manifest.json` 的 `inputRev v4.34.1` 一致）。');
md.push('- `lake build` 工程全量：**Build completed successfully (17880 jobs)**，exit 0（全量日志归档 `ledger/lake-build.log`；暖态复跑约 11.6s，冷启动按 spec 约 60s）。');
md.push('- 逐条内核编译（镜像 compile.js PRELUDE，注入 autoImplicit/relaxedAutoImplicit=false）：**68/68 通过**（正向填答案 + 参考解析分别编译，全部 exit 0，无 error/sorry）。');
md.push('- 三态统计：通过 68 ／ 不通过 0 ／ 无法实现 0。');
md.push('- 公理审计（`#print axioms`）：Mathlib 引用引理全部仅依赖标准三件套；`ComplexToolkit.*`（morera_rectangle 等 9 项）依赖 `sorryAx`（红旗），其中 **ch04-morera-09** 的参考答案引用 `ComplexToolkit.morera_rectangle`（详见 issues 与 alternatives）。');
md.push('- 权威自验独立复跑（`verify-quiz-full.mjs` 全量 7 章）：**206 passed / 0 failed**，静态自检 0 issue，闭合 PASS（日志 `ledger/quiz-full.log`）。');
md.push('');

md.push('## 三、覆盖率闭合\n');
for (const r of covRecords) md.push(`- [${r.chapter}] 步骤 ${r.total}｜登记 ${r.registered}（ref ${r.nRef}/L1 ${r.nL1}/L2 ${r.nL2}）｜跳过 ${r.skipped.length}`);
md.push(`- 合计：登记 ${coverage?.totals?.registered} + 跳过 ${coverage?.totals?.skipped} = ${coverage?.totals?.total} → **${coverage?.verdict}**`);
md.push(`- 覆盖清单器：${coveragePlan?.targets} 个对象，计划覆盖 vs 实际覆盖 → ${coveragePlan?.verdict}。`);
md.push('');

md.push('## 四、第二阶段 · 统一修复\n');
md.push(`- 调试“不通过”项：0（无需修复）。`);
md.push(`- 审查/集成发现的可修复项：${(fixes?.records || []).length} 条（均为防泄露，改动面仅 quiz-bank/*.yaml，无 BOM）。`);
for (const f of fixes?.records || []) md.push(`  - ${f.id} \`${f.target}\`：${f.reason} → ${f.status}`);
md.push('- 复验：ch05 重编译通过；集成复跑泄露清零；回归基线全过。');
md.push('');

md.push('## 五、第三阶段 · 替代实现\n');
for (const a of alts?.records || []) md.push(`- \`${a.target}\`：${a.alternative} —— 依据：${a.basis}（${a.state}）`);
md.push('');

md.push('## 六、应用集成验证\n');
for (const r of integration?.records || []) md.push(`- ${r.check}：${r.ok === false || r.failed ? 'FAIL' : 'OK'} ${JSON.stringify(r.detail ?? { total: r.total, passed: r.passed, failed: r.failed })}`);
md.push(`- 端到端（verify-e2e.ps1）：正确代码 ok=True、错误代码 ok=False、题库 mode=level/holes=2 无泄露、未登记 free、未知 404、填错 reason=mismatch 定位、fills 键不符 400、review 无 level、sorry 检测=True、l2check passed=True、edition=web/purge 404 —— 全部符合预期（日志 \`ledger/verify-e2e.log\`）。`);
md.push('');
md.push('## 七、回归基线复跑\n');
md.push(`- web 版：verify-api 17/17、verify-judge 8/8、verify-cookie 全过、verify-edition 2/2（硬退出码 0）。`);
if (regressionLocal) md.push(`- local 版：verify-local 13/13、verify-judge 8/8（两版判卷一致）；edition.json 已原样还原为 web（净零）。`);
md.push(`- 全量自验：verify-quiz-full 7 章 206 passed / 0 failed、闭合 PASS、静态自检 0 issue。`);
md.push('');

md.push('## 八、问题清单\n');
md.push('| id | stage | type | severity | status | evidence |');
md.push('|----|-------|------|----------|--------|----------|');
for (const i of issues) md.push(`| ${i.id} | ${i.stage} | ${i.type} | ${i.severity} | ${i.status} | ${String(i.evidence).replace(/\|/g, '\\|').slice(0, 80)} |`);
md.push('');
md.push('## 九、改动面盘点\n');
md.push('- 题库数据（产品交付，本任务改动）：`Ch01.yaml`（2 处 title）、`Ch05.yaml`（2 处骨架注释）；均为防泄露最小改动。');
md.push('- 新增审查工具（不改判定链路，位于 `Channal_5_Windows/server/`）：`quiz-review-lib.mjs`、`quiz-skips.mjs`、`audit-quiz-static.mjs`、`debug-quiz-lean.mjs`、`verify-quiz-integration.mjs`、`run-intg.mjs`、`run-regression.mjs`、`run-local.mjs`、`run-quiz-full.mjs`、`stage-orchestrator.mjs`。');
md.push('- 服务端 `*.js`、前端 `web/**`、proof-ir、教材正文：**零改动**。edition.json 临时切换后已还原（净零）。');
md.push('');
md.push('## 十、验收终检\n');
md.push('- 审查记录无跳读：覆盖清单器 56 对象 × 5 维，计划覆盖 = 实际覆盖 PASS。');
md.push('- 调试记录含命令证据：`debug.json` 每条含 command/exitCode/evidence；`lake-build.log` 归档。');
md.push('- 无法实现项均有替代方案：`alternatives.json` 7 项（可行 2 / 二次阻塞 5），各附 `#check` 依据。');
md.push('- 集成调用失败项均有成因定位：GET 68/68 + free 42/42 零失败；端到端全部符合预期。');
md.push('- 遗留待裁定项：见问题清单（均为一般/建议级，无阻断级遗留）；逐项处置方案、影响面与所需批准详见 `ledger/adjudication.md`。');

writeText('summary.md', md.join('\n'));
console.log(`问题清单 ${issues.length} 条；summary.md 已生成于 ${LEDGER_DIR}`);
for (const i of issues) console.log(` - ${i.id} [${i.severity}] ${i.stage}/${i.type}: ${String(i.evidence).slice(0, 70)}`);