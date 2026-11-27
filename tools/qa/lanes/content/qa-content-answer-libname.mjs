/* qa-content-answer-libname.mjs —— 「必须出现在答案里」的库名如何处置（round-02 · C-05）
 *
 * 目标（ideas.md round-02 追加 ○ N-15 / 本轮 C-05）：
 *   题面里 ComplexToolkit 等**必须出现在答案里**的库名如何处置
 *   —— 答案本身就是库名调用 ⇒ 服务端无法脱敏（脱敏即改坏判卷基准）
 *   ⇒ 给出「允许出现在答案中的库名」白名单口径建议（与 U-014 联动）。
 *
 * 方法：
 *   ① 枚举全部「判卷答案/候选里含 库名.符号」��题目；
 *   ② 对每一题取**运行中服务实际下发**的题面（/api/quiz/:stepId），
 *      检查库名是否还在 —— 若被脱敏成「本课程的证明库/标准数学库」，
 *      则下发层把「答案必须写库名」这件事从题面里抹掉了；
 *   ③ 用**真实的 checkFills**（server/verify-engine.js）做对照实验：
 *      脱敏后的写法判错、原始写法判对 ⇒ 证明「盲脱敏」会改坏判卷；
 *   ④ 输出「允许出现在答案中的库名」白名单口径（符号清单 + 允许出现的面 + 禁止出现的面）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR, QB_DIR, listYaml, readYamlFile } from './qa-content-lib.mjs';

const A = makeAsserter();

const LIBQ = /\b(?:ComplexToolkit|Mathlib)\.[A-Za-z_][A-Za-z0-9_']*/g;
const LIB_BARE = /\b(?:ComplexToolkit|Mathlib)\b/;

/* ---------------- ① 答案即库名调用的题目 ---------------- */
const entries = [];
for (const f of listYaml(QB_DIR)) {
  const doc = readYamlFile(path.join(QB_DIR, f));
  for (const s of (doc.steps || [])) {
    const graded = [];
    for (const h of (s.holes || [])) {
      if (h.match === 'candidates') for (const c of (h.candidates || [])) graded.push({ surface: `hole:${h.key}:candidate`, text: String(c) });
      else graded.push({ surface: `hole:${h.key}:answer`, text: String(h.answer ?? '') });
    }
    for (const b of (s.blanks || [])) graded.push({ surface: `blank:${b.slotKey}:answer`, text: String(b.answer ?? '') });
    const symbols = [...new Set(graded.flatMap(g => g.text.match(LIBQ) || []))];
    if (!symbols.length) continue;
    entries.push({
      file: f, stepId: s.stepId, symbols, graded,
      referenceSymbols: [...new Set(String(s.reference?.code || '').match(LIBQ) || [])],
      prompt: (s.holes || [])[0]?.prompt || '',
      skeleton: String(s.skeleton || '')
    });
  }
}
const symbolSet = new Set();
for (const e of entries) for (const s of e.symbols) symbolSet.add(s);

/* ---------------- ② 运行中服务实际下发的题面 ---------------- */
const delivered = [];
for (const e of entries) {
  let body = null, err = null;
  try {
    const r = await fetch(`${BASE}/api/quiz/${e.stepId}`);
    body = await r.json();
  } catch (ex) { err = ex.message; }
  const prose = [body?.title, body?.taskText, ...(body?.holes || []).map(h => h.prompt), ...(body?.blanks || []).map(b => b.prompt)]
    .filter(Boolean).join(' | ');
  const mangled = /本课程的证明库|标准数学库/.test(prose);
  const stillNamed = LIB_BARE.test(prose);
  delivered.push({
    stepId: e.stepId, file: e.file, symbols: e.symbols,
    deliveredProse: prose.slice(0, 400),
    taskText: body?.taskText || null,
    mangled, stillNamed,
    answerSymbolLost: mangled && !stillNamed
  });
}
const answerSymbolLost = delivered.filter(d => d.answerSymbolLost);

/* ---------------- ③ 真实 checkFills 对照实验 ---------------- */
const { checkFills } = await import(new URL('file://' + path.join(SERVER_DIR, 'verify-engine.js').split(path.sep).join('/')).href);
const grading = [];
for (const e of entries.slice(0, 200)) {
  const hole = e.graded.find(g => g.surface.includes(':answer'));
  if (!hole) continue;
  const sym = e.symbols[0];
  /* 用真实答案构造 quiz（服务端内存中的形态） */
  const quiz = { holes: [{ key: '1', match: 'exact', answer: hole.text }] };
  const raw = checkFills(quiz, { 1: hole.text });
  /* 脱敏后：把库名.符号替换成「本课程的证明库」 */
  const mangledText = hole.text.replace(LIBQ, '本课程的证明库');
  const mangled = checkFills(quiz, { 1: mangledText });
  grading.push({
    stepId: e.stepId, symbol: sym,
    rawPassed: raw.passed, mangledPassed: mangled.passed,
    rawText: hole.text.slice(0, 160), mangledText: mangledText.slice(0, 160)
  });
}
const mangledRejected = grading.filter(g => g.rawPassed && !g.mangledPassed);

/* ---------------- ④ 白名单口径建议 ---------------- */
const whitelist = {
  principle: '「库名」在答案面（判卷答案 / 候选 / 参考代码 / 骨架代码行）是数学内容本身，不属内部术语泄漏；'
    + '在散文面（题面 / 提示 / 讲解）才是应被净化的内部术语。',
  allowOnAnswerSurfaces: [
    'quiz-bank holes[].answer', 'quiz-bank holes[].candidates[]',
    'quiz-bank blanks[].answer', 'quiz-bank reference.code',
    'quiz-bank skeleton 的代码行（非注释行）', 'proof-ir steps[].lemma'
  ],
  forbidOnProseSurfaces: [
    'quiz-bank title / holes[].prompt / blanks[].prompt / reference.walkthrough[]',
    'proof-ir theorems[].layers.L* / steps[].intent / steps[].hints[] / steps[].distractors[]',
    'chapter-tasks title / studyTask.title / studyTask.summary / proofTasks[].title'
  ],
  allowedSymbols: [...symbolSet].sort(),
  implementationHints: [
    '词表侧：把 P03 的 Mathlib / ComplexToolkit 拆成「散文面禁用」与「答案面豁免」两条规则，'
      + '并在 verify-purity.mjs 中按**字段路径**判定面（答案面豁免、散文面禁用）；',
    '交付侧：learnerProse 只作用于散文面；reference.code 与骨架代码行保持原样（learnerReference 已如此）；',
    '内容侧：题面若确实需要点名库名（如「用本课程的证明库引理闭合」），'
      + '应改写为教学表述而非直接写库名 ⇒ 内容改动须走研判流程（红线③）。'
  ]
};

dumpEvidence('answer-libname.json', {
  entriesCount: entries.length, symbolCount: symbolSet.size,
  entries: entries.map(e => ({ file: e.file, stepId: e.stepId, symbols: e.symbols, referenceSymbols: e.referenceSymbols, graded: e.graded })),
  delivered, answerSymbolLost,
  grading, mangledRejected,
  whitelist
});

/* ---------------- 断言 ---------------- */
A.ok('「答案即库名调用」的题目全部可枚举（文件 + 步骤 + 符号）',
  entries.every(e => e.file && e.stepId && e.symbols.length),
  `共 ${entries.length} 题 / ${symbolSet.size} 个符号；缺定位 ${entries.filter(e => !(e.file && e.stepId)).length} 题`);
A.ok('答案侧的库名符号有明确的允许清单（可作为词表白名单口径）',
  whitelist.allowedSymbols.length === symbolSet.size && whitelist.allowOnAnswerSurfaces.length > 0,
  `清单符号 ${whitelist.allowedSymbols.length} 个`);
A.ok('判卷比对使用**原始答案**（脱敏后的写法必然判错 ⇒ 服务端不能盲脱敏）',
  mangledRejected.length === grading.length && grading.length > 0,
  `脱敏后被判错 ${mangledRejected.length}/${grading.length}`);
A.ok('下发层脱敏不破坏「答案必须写库名」这一事实（题面仍能指名所需符号）',
  answerSymbolLost.length === 0,
  `题面丢失符号的题目 ${answerSymbolLost.length} 个：${answerSymbolLost.slice(0, 5).map(d => `${d.stepId}(${d.symbols.join(',')})`).join('、')}`);

console.log(`[answer-libname] 答案即库名调用的题目 ${entries.length} 个，涉及符号 ${symbolSet.size} 个`);
console.log(`[answer-libname] 下发题面丢失库名符号的题目 ${answerSymbolLost.length} 个：${answerSymbolLost.map(d => d.stepId).join('、') || '无'}`);
console.log(`[answer-libname] 脱敏写法被判错的对照实验 ${mangledRejected.length}/${grading.length}`);
console.log(`[answer-libname] 证据：${path.join(EVIDENCE_DIR, 'answer-libname.json')}`);
A.finish();
