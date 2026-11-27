/* qa-content-id-triangulation.mjs —— proof-ir ↔ quiz-bank ↔ chapter-tasks 三方 step id 差集
 *
 * 目标（ideas.md「内容」段第 1 条）：
 *   「proof-ir ↔ quiz-bank ↔ chapter-tasks 三方 step id 差集 | 孤儿 step 数 = 0（或全部有据可查）」
 *
 * 口径说明：
 *   · 「孤儿 step」= 出现在 proof-ir 却在 quiz-bank 与 chapter-tasks 中都无记录的步骤。
 *     规范《章节任务清单规范》§2.1 允许「折叠子步骤（role=substep）不单独出题」，
 *     故 role 非空或所属定理 blocked_declaration_absent 的步骤计为「有据可查」，不判失败。
 *   · 断言纪律：与 verify-content.mjs 重复的检查仍独立重跑（不引用其结论），作为交叉证据。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { buildIndexes, diff, serverSource, coverageByChapter } from './qa-content-lib.mjs';

const A = makeAsserter();
const idx = buildIndexes();

/* ---------- 采集 ---------- */
const dupIr = [];
{
  const seen = new Map();
  for (const [id, v] of idx.irSteps) {
    if (seen.has(id)) dupIr.push(`${id}（${seen.get(id)} 与 ${v.file}）`);
    else seen.set(id, v.file);
  }
}
const dupQb = [];
{
  const seen = new Map();
  for (const [id, v] of idx.qbSteps) {
    if (seen.has(id)) dupQb.push(`${id}（${seen.get(id)} 与 ${v.file}）`);
    else seen.set(id, v.file);
  }
}
const dupCt = [];
{
  const seen = new Map();
  for (const [id, v] of idx.ctSteps) {
    if (seen.has(id)) dupCt.push(`${id}（${seen.get(id)} 与 ${v.file}）`);
    else seen.set(id, v.file);
  }
}

/* 差集 */
const irSet = new Set(idx.irSteps.keys());
const qbSet = new Set(idx.qbSteps.keys());
const ctSet = new Set(idx.ctSteps.keys());
const qbNotIr = diff(qbSet, irSet);
const ctNotIr = diff(ctSet, irSet);
const irNotEither = diff(irSet, new Set([...qbSet, ...ctSet]));

/* 孤儿分类：折叠子步骤 / 阻塞声明 / 真正无据 */
const orphansExplained = [];
const orphansReal = [];
for (const id of irNotEither) {
  const v = idx.irSteps.get(id);
  const isBlocked = v.theorem?.generic_formal_status === 'blocked_declaration_absent';
  if (v.step?.role) orphansExplained.push({ id, reason: `折叠子步骤 role=${v.step.role}`, file: v.file, chapterKey: v.chapterKey });
  else if (isBlocked) orphansExplained.push({ id, reason: 'blocked_declaration_absent（无 Lean 声明，不可挖空）', file: v.file, chapterKey: v.chapterKey });
  else orphansReal.push({ id, file: v.file, chapterKey: v.chapterKey, entryId: v.entryId });
}

/* chapter-tasks 内跨章引用 */
const crossChapter = [];
for (const [id, v] of idx.ctSteps) {
  const ir = idx.irSteps.get(id);
  if (!ir) continue;
  if (ir.chapterKey !== v.chapterKey) crossChapter.push(`${v.file}: ${id}（清单章=${v.chapterKey}，proof-ir 章=${ir.chapterKey}）`);
}

/* noQuiz 与题库一致性 */
const noQuizMissing = [];   // 无题库却未标 noQuiz
const noQuizRedundant = []; // 有题库却标了 noQuiz
for (const [id, v] of idx.ctSteps) {
  const hasQuiz = idx.qbSteps.has(id);
  if (hasQuiz && v.task.noQuiz === true) noQuizRedundant.push(`${v.file}: ${id}`);
  if (!hasQuiz && v.task.noQuiz !== true) noQuizMissing.push(`${v.file}: ${id}`);
}

/* 三方章归属一致性：同一 stepId 在 quiz-bank / chapter-tasks 的章键必须与 proof-ir 相同 */
const chapterMismatch = [];
for (const [id, q] of idx.qbSteps) {
  const ir = idx.irSteps.get(id);
  if (ir && q.chapterKey && ir.chapterKey && q.chapterKey !== ir.chapterKey) {
    chapterMismatch.push(`quiz-bank ${q.file}:${id} 章=${q.chapterKey} ≠ proof-ir 章=${ir.chapterKey}`);
  }
}
for (const [id, c] of idx.ctSteps) {
  const ir = idx.irSteps.get(id);
  if (ir && c.chapterKey && ir.chapterKey && c.chapterKey !== ir.chapterKey) {
    chapterMismatch.push(`chapter-tasks ${c.file}:${id} 章=${c.chapterKey} ≠ proof-ir 章=${ir.chapterKey}`);
  }
}

/* 依赖字段名：服务端实际读取哪个键，proof-ir 就必须统一用哪个 */
const idxSrc = serverSource('index.js');
const stepDepsKey = /deps:\s*s\.deps/.test(idxSrc) ? 'deps'
  : /depends:\s*s\.depends/.test(idxSrc) ? 'depends' : null;
const thDepsKey = /depends:\s*t\.depends/.test(idxSrc) ? 'depends'
  : /deps:\s*t\.deps/.test(idxSrc) ? 'deps' : null;
const depKeyUsage = new Map();   // file -> { stepKeys:Set, thKeys:Set }
for (const [file, { doc }] of idx.irFiles) {
  const stepKeys = new Set();
  const thKeys = new Set();
  for (const t of doc.theorems || []) {
    if (t.depends !== undefined) thKeys.add('depends');
    if (t.deps !== undefined) thKeys.add('deps');
    for (const s of t.steps || []) {
      if (s.depends !== undefined) stepKeys.add('depends');
      if (s.deps !== undefined) stepKeys.add('deps');
    }
  }
  depKeyUsage.set(file, { stepKeys: [...stepKeys], thKeys: [...thKeys] });
}
const stepKeyInconsistent = [];
const thKeyInconsistent = [];
for (const [file, u] of depKeyUsage) {
  if (u.stepKeys.length > 1) stepKeyInconsistent.push(`${file}: 步骤同时使用 ${u.stepKeys.join('/')}`);
  else if (u.stepKeys.length === 1 && stepDepsKey && u.stepKeys[0] !== stepDepsKey) {
    stepKeyInconsistent.push(`${file}: 步骤用 ${u.stepKeys[0]}，服务端只读 ${stepDepsKey}`);
  }
  if (u.thKeys.length > 1) thKeyInconsistent.push(`${file}: 定理同时使用 ${u.thKeys.join('/')}`);
  else if (u.thKeys.length === 1 && thDepsKey && u.thKeys[0] !== thDepsKey) {
    thKeyInconsistent.push(`${file}: 定理用 ${u.thKeys[0]}，服务端只读 ${thDepsKey}`);
  }
}

/* 覆盖快照（供报告交叉引用） */
const cov = coverageByChapter(idx);

/* ---------- 证据 ---------- */
dumpEvidence('id-triangulation.json', {
  counts: { proofIrSteps: idx.irSteps.size, quizBankSteps: idx.qbSteps.size, chapterTaskSteps: idx.ctSteps.size },
  duplicates: { proofIr: dupIr, quizBank: dupQb, chapterTasks: dupCt },
  diffs: { quizBankNotInProofIr: qbNotIr, chapterTasksNotInProofIr: ctNotIr, proofIrNotInEither: irNotEither },
  orphansExplained, orphansReal,
  crossChapter, noQuizMissing, noQuizRedundant, chapterMismatch,
  dependencyField: { serverReadsStepKey: stepDepsKey, serverReadsTheoremKey: thDepsKey, usage: [...depKeyUsage.entries()].map(([f, u]) => ({ file: f, ...u })) },
  coverage: cov
});

/* ---------- 断言 ---------- */
A.ok('proof-ir 步骤 id 全局唯一', dupIr.length === 0, dupIr.slice(0, 5).join('; '));
A.ok('quiz-bank stepId 全局唯一', dupQb.length === 0, dupQb.slice(0, 5).join('; '));
A.ok('chapter-tasks 证明任务 stepId 全局唯一', dupCt.length === 0, dupCt.slice(0, 5).join('; '));

A.ok('quiz-bank 的 stepId 全部命中 proof-ir（无题库孤儿）', qbNotIr.length === 0, qbNotIr.slice(0, 8).join('; '));
A.ok('chapter-tasks 的 stepId 全部命中 proof-ir（无清单孤儿）', ctNotIr.length === 0, ctNotIr.slice(0, 8).join('; '));
A.ok('proof-ir 中无题库也无清单的步骤全部有据可查（折叠子步骤/阻塞声明）',
  orphansReal.length === 0, `真孤儿 ${orphansReal.length} 条：${orphansReal.slice(0, 5).map(o => o.id).join('; ')}`);
A.ok('chapter-tasks 不引用他章步骤', crossChapter.length === 0, crossChapter.slice(0, 5).join('; '));
A.ok('三方（proof-ir/quiz-bank/chapter-tasks）章归属一致', chapterMismatch.length === 0, chapterMismatch.slice(0, 5).join('; '));

A.ok('无题库的证明任务均显式标注 noQuiz: true', noQuizMissing.length === 0, noQuizMissing.slice(0, 5).join('; '));
A.ok('有题库的证明任务均未标注 noQuiz', noQuizRedundant.length === 0, noQuizRedundant.slice(0, 5).join('; '));

A.ok('proof-ir 步骤依赖字段名与服务端读取口径一致（统一）', stepKeyInconsistent.length === 0,
  `服务端读 s.${stepDepsKey}；不一致 ${stepKeyInconsistent.length} 处：${stepKeyInconsistent.slice(0, 4).join(' | ')}`);
A.ok('proof-ir 定理依赖字段名与服务端读取口径一致（统一）', thKeyInconsistent.length === 0,
  `服务端读 t.${thDepsKey}；不一致 ${thKeyInconsistent.length} 处：${thKeyInconsistent.slice(0, 4).join(' | ')}`);

console.log(`[id-triangulation] proof-ir ${idx.irSteps.size} / quiz-bank ${idx.qbSteps.size} / chapter-tasks ${idx.ctSteps.size}`);
console.log(`[id-triangulation] 有据可查的未出题步骤 ${orphansExplained.length} 条；真孤儿 ${orphansReal.length} 条`);
console.log(`[id-triangulation] 证据：${path.join(EVIDENCE_DIR, 'id-triangulation.json')}`);
A.finish();
