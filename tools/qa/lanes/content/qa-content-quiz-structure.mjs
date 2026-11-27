/* qa-content-quiz-structure.mjs —— 题库（quiz-bank）结构合法性
 *
 * 目标（ideas.md「内容」段第 2 条）：
 *   「quiz 结构合法性 | holes 与 answer/candidates 占位对齐、占位符唯一、类型与层别匹配」
 *
 * 判定依据：
 *   · 章节任务清单规范 §2.1/§2.2/§2.4（层与层别匹配、无题库任务不得标 L3）
 *   · server/quiz.js 的 validateEntry 口径（占位与挖空位一致才算合法题面）
 *   · 判卷语义红线：题面/参考答案不得含 import / set_option / sorry / admit
 *
 * 注：本脚本只读题库与章节任务清单，不触发 Lean 判卷（判卷语义矩阵由 formal 泳道负责）。
 */
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { buildIndexes, listYaml, readYamlFile, QB_DIR, CT_DIR } from './qa-content-lib.mjs';
import fs from 'node:fs';

const A = makeAsserter();
const idx = buildIndexes();

const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const isStr = v => typeof v === 'string' && v.trim() !== '';

/* 逐条目的结构检查结果 */
const perEntry = [];
const bad = {
  noTitle: [], emptyHoles: [], dupHoleKey: [], skeletonHoleCount: [], skeletonHoleUnknown: [],
  skeletonHoleDup: [], candidatesMismatch: [], answerMismatch: [], badMatch: [],
  blankLayer: [], blankField: [], blankSlotDup: [], l2check: [], refStruct: [], refHasHole: [],
  importStmt: [], setOption: [], sorry: [], admit: []
};

/* 1) 题库条目结构 */
for (const [stepId, { file, entry }] of idx.qbSteps) {
  const rec = { stepId, file, holes: 0, layers: [], problems: [] };
  const problems = [];

  if (!isStr(entry.title)) { bad.noTitle.push(`${file}:${stepId}`); problems.push('缺 title'); }

  const holes = Array.isArray(entry.holes) ? entry.holes : [];
  rec.holes = holes.length;
  if (!holes.length) { bad.emptyHoles.push(`${file}:${stepId}`); problems.push('缺挖空位声明'); }

  const keys = holes.map(h => h?.key);
  if (new Set(keys).size !== keys.length) { bad.dupHoleKey.push(`${file}:${stepId}`); problems.push('挖空位 key 重复'); }

  for (const h of holes) {
    if (!h || !isStr(h.key)) { problems.push('挖空位缺 key'); continue; }
    if (h.match === 'candidates') {
      if (!Array.isArray(h.candidates) || !h.candidates.some(isStr)) { bad.candidatesMismatch.push(`${file}:${stepId}#${h.key}`); problems.push(`孔 ${h.key} candidates 非法`); }
      if (h.answer !== undefined) { bad.candidatesMismatch.push(`${file}:${stepId}#${h.key}(同时给了 answer)`); problems.push(`孔 ${h.key} candidates 模式却带 answer`); }
    } else {
      if (!isStr(h.answer)) { bad.answerMismatch.push(`${file}:${stepId}#${h.key}`); problems.push(`孔 ${h.key} 缺参考答案`); }
      if (h.candidates !== undefined) { bad.answerMismatch.push(`${file}:${stepId}#${h.key}(同时给了 candidates)`); problems.push(`孔 ${h.key} exact 模式却带 candidates`); }
      if (h.match !== 'exact') { bad.badMatch.push(`${file}:${stepId}#${h.key}=${h.match}`); problems.push(`孔 ${h.key} match 取值非法`); }
    }
  }

  const skel = String(entry.skeleton ?? '');
  const skelKeys = [...skel.matchAll(HOLE_RE)].map(m => m[1]);
  if (skelKeys.length !== holes.length) { bad.skeletonHoleCount.push(`${file}:${stepId} 骨架 ${skelKeys.length} vs 挖空 ${holes.length}`); problems.push('骨架占位数与挖空位数不一致'); }
  if (new Set(skelKeys).size !== skelKeys.length) { bad.skeletonHoleDup.push(`${file}:${stepId}`); problems.push('骨架占位重复'); }
  for (const k of skelKeys) if (!keys.includes(k)) { bad.skeletonHoleUnknown.push(`${file}:${stepId}#${k}`); problems.push(`骨架占位 ${k} 无对应挖空位`); }

  const blanks = Array.isArray(entry.blanks) ? entry.blanks : [];
  rec.layers = [...new Set(blanks.map(b => b?.layer))];
  const slotSeen = new Set();
  for (const b of blanks) {
    if (!b || (b.layer !== 'L1' && b.layer !== 'L2')) { bad.blankLayer.push(`${file}:${stepId}#${b?.layer}`); problems.push(`填空槽层别非法 ${b?.layer}`); continue; }
    if (!isStr(b.slotKey) || !isStr(b.prompt) || !isStr(b.answer)) { bad.blankField.push(`${file}:${stepId}#${b.layer}/${b.slotKey}`); problems.push('填空槽字段缺失'); }
    const sk = `${b.layer}::${b.slotKey}`;
    if (slotSeen.has(sk)) { bad.blankSlotDup.push(`${file}:${stepId}#${sk}`); problems.push('填空槽 (layer,slotKey) 重复'); }
    slotSeen.add(sk);
  }

  const lc = entry.l2check;
  if (lc) {
    if (lc.type === 'keywords') {
      if (!Array.isArray(lc.mustInclude) || !lc.mustInclude.some(isStr)) { bad.l2check.push(`${file}:${stepId} keywords 缺 mustInclude`); problems.push('l2check keywords 缺 mustInclude'); }
    } else if (lc.type === 'template') {
      if (!Array.isArray(lc.segments) || lc.segments.filter(isStr).length < 2) { bad.l2check.push(`${file}:${stepId} template 段数不足`); problems.push('l2check template 段数不足'); }
    } else if (lc.type === 'candidates') {
      if (!Array.isArray(lc.candidates) || !lc.candidates.some(isStr)) { bad.l2check.push(`${file}:${stepId} candidates 口径非法`); problems.push('l2check candidates 口径非法'); }
    } else {
      bad.l2check.push(`${file}:${stepId} type=${lc.type}`); problems.push(`l2check type 非法 ${lc.type}`);
    }
  }

  if (entry.reference) {
    const r = entry.reference;
    if (!isStr(r.code) || !Array.isArray(r.walkthrough) || !r.walkthrough.length || !r.walkthrough.every(w => isStr(w))) {
      bad.refStruct.push(`${file}:${stepId}`); problems.push('reference 结构非法');
    } else if (HOLE_RE.test(r.code)) {
      bad.refHasHole.push(`${file}:${stepId}`); problems.push('reference.code 仍含挖空占位');
    }
    HOLE_RE.lastIndex = 0;
  }

  /* 判卷语义红线：import / set_option / sorry / admit */
  const texts = [['skeleton', skel]];
  for (const h of holes) {
    if (isStr(h.answer)) texts.push([`hole:${h.key}.answer`, h.answer]);
    if (Array.isArray(h.candidates)) h.candidates.forEach((c, i) => { if (isStr(c)) texts.push([`hole:${h.key}.candidates[${i}]`, c]); });
  }
  if (entry.reference && isStr(entry.reference.code)) texts.push(['reference.code', entry.reference.code]);
  for (const [where, t] of texts) {
    if (/^\s*import\s/m.test(t)) { bad.importStmt.push(`${file}:${stepId} ${where}`); problems.push(`${where} 含 import`); }
    if (/^\s*set_option\s/m.test(t)) { bad.setOption.push(`${file}:${stepId} ${where}`); problems.push(`${where} 含 set_option`); }
    if (/\bsorry\b/.test(t)) { bad.sorry.push(`${file}:${stepId} ${where}`); problems.push(`${where} 含 sorry`); }
    if (/\badmit\b/.test(t)) { bad.admit.push(`${file}:${stepId} ${where}`); problems.push(`${where} 含 admit`); }
  }

  rec.problems = problems;
  perEntry.push(rec);
}

/* 2) 层别匹配：chapter-tasks 证明任务声明的层 ↔ 题库可承载的层 */
const layerMismatch = [];
const layerMatrix = [];
for (const [stepId, { file, chapterKey, task }] of idx.ctSteps) {
  const q = idx.qbSteps.get(stepId);
  const hasQuiz = !!q;
  const noQuiz = task.noQuiz === true;
  if (!hasQuiz) {
    /* 规范 §2.4：无题库任务必须是纸笔层自检题，层为 L1/L2 */
    if (task.layer === 'L3') layerMismatch.push(`${file}:${stepId} 无题库却声明 L3（规范 §2.4 禁止）`);
    if (!noQuiz) layerMismatch.push(`${file}:${stepId} 无题库却未标 noQuiz`);
    layerMatrix.push({ file, stepId, layer: task.layer, quiz: false, ok: true });
    continue;
  }
  if (noQuiz) { layerMismatch.push(`${file}:${stepId} 有题库却标 noQuiz`); }
  const blanks = Array.isArray(q.entry.blanks) ? q.entry.blanks : [];
  const bl = new Set(blanks.map(b => b?.layer));
  const hasL2check = !!q.entry.l2check;
  let ok = true;
  if (task.layer === 'L3') ok = (q.entry.holes || []).length > 0;             // L3 必须有挖空骨架
  else if (task.layer === 'L1') ok = bl.has('L1');
  else if (task.layer === 'L2') ok = bl.has('L2') || hasL2check;
  if (!ok) {
    layerMismatch.push(`${file}:${stepId} 声明 ${task.layer}，题库承载=[填空槽 ${[...bl].join('/') || '无'}，l2check=${hasL2check ? '有' : '无'}]`);
  }
  layerMatrix.push({ file, stepId, layer: task.layer, quiz: true, blanks: [...bl], l2check: hasL2check, ok });
}

/* 3) statement-only 步骤不得声明 L3（规范 §2.1） */
const statementOnlyL3 = [];
for (const [stepId, { file, chapterKey, task }] of idx.ctSteps) {
  const ir = idx.irSteps.get(stepId);
  if (ir?.step?.kind === 'statement-only' && task.layer === 'L3') {
    statementOnlyL3.push(`${file}:${stepId} statement-only 却声明 L3`);
  }
}

/* 4) 题库文件与 proof-ir 的章集合对应 */
const irChapters = new Set([...idx.irFiles.values()].map(v => v.chapterKey));
const qbChapters = new Set([...idx.qbFiles.values()].map(v => v.chapterKey));
const qbFileChapterMismatch = [];
for (const [file, v] of idx.qbFiles) {
  const expect = file.replace(/\.yaml$/, '').toLowerCase();
  if (v.chapterKey && v.chapterKey.toLowerCase() !== expect) qbFileChapterMismatch.push(`${file}: chapter_key=${v.chapterKey}`);
}
const chaptersWithoutQuizBank = [...irChapters].filter(c => !qbChapters.has(c));

dumpEvidence('quiz-structure.json', {
  entries: perEntry.length,
  problems: bad,
  layerMismatch, layerMatrix, statementOnlyL3,
  quizBankChapters: [...qbChapters], proofIrChapters: [...irChapters],
  chaptersWithoutQuizBank, qbFileChapterMismatch
});

/* ---------- 断言 ---------- */
A.ok('每个题库条目都有标题', bad.noTitle.length === 0, bad.noTitle.slice(0, 5).join('; '));
A.ok('每个题库条目都声明了挖空位', bad.emptyHoles.length === 0, bad.emptyHoles.slice(0, 5).join('; '));
A.ok('挖空位 key 在条目内唯一', bad.dupHoleKey.length === 0, bad.dupHoleKey.slice(0, 5).join('; '));
A.ok('骨架 ⟦HOLE:⟧ 占位数量与挖空位声明一致', bad.skeletonHoleCount.length === 0, bad.skeletonHoleCount.slice(0, 5).join('; '));
A.ok('骨架占位唯一（同一 key 不重复出现）', bad.skeletonHoleDup.length === 0, bad.skeletonHoleDup.slice(0, 5).join('; '));
A.ok('骨架占位均能在挖空位声明中找到', bad.skeletonHoleUnknown.length === 0, bad.skeletonHoleUnknown.slice(0, 5).join('; '));
A.ok('match=candidates 的孔候选齐备且不混用 answer', bad.candidatesMismatch.length === 0, bad.candidatesMismatch.slice(0, 5).join('; '));
A.ok('match=exact 的孔参考答案齐备且不混用 candidates', bad.answerMismatch.length === 0, bad.answerMismatch.slice(0, 5).join('; '));
A.ok('挖空位 match 取值仅限 exact / candidates', bad.badMatch.length === 0, bad.badMatch.slice(0, 5).join('; '));
A.ok('填空槽层别仅限 L1 / L2', bad.blankLayer.length === 0, bad.blankLayer.slice(0, 5).join('; '));
A.ok('填空槽 slotKey/prompt/answer 齐全', bad.blankField.length === 0, bad.blankField.slice(0, 5).join('; '));
A.ok('填空槽 (layer,slotKey) 在条目内唯一', bad.blankSlotDup.length === 0, bad.blankSlotDup.slice(0, 5).join('; '));
A.ok('l2check 判定口径结构合法', bad.l2check.length === 0, bad.l2check.slice(0, 5).join('; '));
A.ok('reference 结构完整（code + walkthrough）', bad.refStruct.length === 0, bad.refStruct.slice(0, 5).join('; '));
A.ok('reference.code 为完整证明（不含 ⟦HOLE:⟧ 占位）', bad.refHasHole.length === 0, bad.refHasHole.slice(0, 5).join('; '));

A.ok('题面/答案/参考解析不含 import', bad.importStmt.length === 0, bad.importStmt.slice(0, 5).join('; '));
A.ok('题面/答案/参考解析不含 set_option', bad.setOption.length === 0, bad.setOption.slice(0, 5).join('; '));
A.ok('题面/答案/参考解析不含 sorry', bad.sorry.length === 0, bad.sorry.slice(0, 5).join('; '));
A.ok('题面/答案/参考解析不含 admit', bad.admit.length === 0, bad.admit.slice(0, 5).join('; '));

A.ok('证明任务声明的层与题库承载能力匹配（层别匹配）', layerMismatch.length === 0, layerMismatch.slice(0, 8).join('; '));
A.ok('statement-only 步骤不声明 L3', statementOnlyL3.length === 0, statementOnlyL3.slice(0, 5).join('; '));
A.ok('题库文件 chapter_key 与文件名一致', qbFileChapterMismatch.length === 0, qbFileChapterMismatch.slice(0, 5).join('; '));

console.log(`[quiz-structure] 题库条目 ${perEntry.length}；层别矩阵 ${layerMatrix.length} 条`);
console.log(`[quiz-structure] 证据：${path.join(EVIDENCE_DIR, 'quiz-structure.json')}`);
A.finish();
