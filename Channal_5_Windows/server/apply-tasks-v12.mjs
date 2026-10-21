/* apply-tasks-v12.mjs —— tasks.md v1.1 → v1.2 终态对账（幂等；替换后校验勾选计数）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(__dirname, '../../.codeartsdoer/specs/quizbank_review/tasks.md');
let text = fs.readFileSync(file, 'utf8');
const before = { todo: (text.match(/- \[ \]/g) || []).length, done: (text.match(/- \[x\]/g) || []).length };

const EVID = {
  '1.3': 'quiz-review-lib.mjs listTargets()；review.json 284 条 = 56 对象 × 5 维',
  '1.4': 'coverage-plan.json（56 对象全覆盖，PASS 无抽样跳读）',
  '1.6': 'stage-orchestrator.mjs；ledger/summary.md 已生成（含验收终检节）',
  '2.4': 'review.json 56 对象含 coverage-report.md 与 _quiz_tmp/**(47)、_attempt_tmp/**；交叉核对 A–C',
  '2.6': 'coverage-plan.json file:range 记录齐全，计划 = 实际 PASS',
  '3.3': 'ledger/lake-build.log（Build completed successfully (17880 jobs)，exit 0，暖态 11.6s）',
  '6.7': 'issues.json 归口 7 条；自吞噬缺陷已修复（编排器改读 issues-audit.json）',
  '7.1': 'run-quiz-full.mjs 全量 7 章 → quiz-full.json/quiz-full.log（206 passed / 0 failed，闭合 PASS）',
  '7.3': 'regression-local.json（verify-local 13/13 + judge@local 8/8，edition 还原净零）；verify-e2e.log 全过',
  '8.1': 'ledger/summary.md（十节：结论/审查/调试/覆盖/修复/替代/集成/回归/问题/改动面/终检）',
  '8.2': 'issues.json 7 条收敛（1 已披露/1 暂缓/5 待裁定，均非阻断）；FIX-005 注释级披露已落地',
  '8.4': 'summary.md §一~§十 与 spec/design 一一对应；adjudication.md 记录评审跟进',
  '8.5': 'summary.md §十 终检四项全过 + ISS 复核（无阻断级遗留）'
};
const TODO_IDS = Object.keys(EVID);

let replaced = 0;
const lines = text.split('\n').map(line => {
  const m = line.match(/^- \[ \] (\d+\.\d+) /);
  if (!m) return line;
  const id = m[1];
  if (!TODO_IDS.includes(id)) return line;
  replaced++;
  let out = line.replace(/^- \[ \]/, '- [x]').replace(/｜现状：/, '｜v1.1 现状（已闭合）：');
  return `${out}｜v1.2 证据：${EVID[id]}`;
});
text = lines.join('\n');

const rep = (from, to) => {
  if (!text.includes(from)) { console.error(`MISS: ${from.slice(0, 40)}…`); process.exitCode = 1; return; }
  text = text.split(from).join(to);
};

rep('> 版本：v1.1（执行态刷新）｜ 日期：2026-10-09 ｜ 状态：执行中（与台账证据对齐）',
    '> 版本：v1.2（终态对账）｜ 日期：2026-10-09 ｜ 状态：已完成（51/51，与台账证据对齐）');
rep('- 子任务合计 **51** 项：已完成 **38** / 待办 **13**。',
    '- 子任务合计 **51** 项：已完成 **51** / 待办 **0**（v1.2 终态）。');
rep('3. 覆盖率报告：`.codeartsdoer/specs/quizbank_full/coverage-report.md`——**未覆盖（待办）**。',
    '3. 覆盖率报告：`.codeartsdoer/specs/quizbank_full/coverage-report.md`——**已覆盖**（交叉核对 A 命中 L1 合计矛盾，见 issues）。');
rep('4. 生产期临时物：`Channal_3_Content/02_形式化实现/_quiz_tmp/**`（约 40 个文件）、`_attempt_tmp/**`——**未覆盖（待办）**。',
    '4. 生产期临时物：`Channal_3_Content/02_形式化实现/_quiz_tmp/**`（47 文件）、`_attempt_tmp/**`——**已覆盖**（4 处 .out 带 BOM 已登记为建议级）。');

const gapStart = text.indexOf('- 待办聚焦 3 处证据缺口 + 1 处交付缺口：');
const gapEnd = text.indexOf('\n## 阶段总览与依赖顺序');
if (gapStart >= 0 && gapEnd > gapStart) {
  text = text.slice(0, gapStart) +
`- v1.1 四类缺口已全部闭合（v1.2 终态）：
  1. 审查覆盖 ✅：56 对象全量纳入（报告 + 两类临时物），计划覆盖 = 实际覆盖 PASS。
  2. 回归复跑 ✅：verify-quiz-full 全量 206/0；verify-local 13/13；verify-e2e 全过。
  3. 问题归口 ✅：issues.json 7 条（编排器自吞噬缺陷已修复）；FIX-005 注释级披露落地。
  4. 交付 ✅：summary.md + adjudication.md（待裁定项处置建议书）已归档。` +
    text.slice(gapEnd);
} else { console.error('MISS: gap block'); process.exitCode = 1; }

const sumStart = text.indexOf('## 待办汇总（13 项，按优先级）');
if (sumStart >= 0) {
  text = text.slice(0, sumStart) +
`## 待办汇总（v1.2：0 项）

v1.1 登记 13 项待办已全部执行并归档证据；遗留 7 条问题均为一般/建议级（1 已披露、1 暂缓、5 待裁定），
逐项处置方案、影响面与所需批准见 \`ledger/adjudication.md\`。
`;
} else { console.error('MISS: summary section'); process.exitCode = 1; }

fs.writeFileSync(file, text, 'utf8');
const after = { todo: (text.match(/- \[ \]/g) || []).length, done: (text.match(/- \[x\]/g) || []).length };
console.log(`翻转待办 ${replaced}/13；勾选计数 ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
console.log(after.todo === 0 && after.done === 51 && replaced === 13 ? 'v1.2 对账校验 PASS' : 'v1.2 对账校验 FAIL');