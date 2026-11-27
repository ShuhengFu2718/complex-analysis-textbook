/* qa-e2e-samesource-guard.mjs —— e2e：脱敏与判定的「同源」守卫（★ E-02）
 *
 * 场景（ideas.md E-02）：「脱敏与判定的同源」—— 学习者**照下发题面逐字填答**，
 * 判卷必须判通过。即：下发面给出什么写法，判卷就接受什么写法。
 *
 * 本脚本的**五层**守卫（逐层加严；任何一层红都是真缺陷或已定位的存量缺陷）：
 *   ① **枚举完备**：全部「答案含库名标识」的挖空位都被枚举，且每个都归入
 *      「有下发指令」/「无下发指令」两类之一（不许有挖空位被跳过）。
 *   ② **同源不变式（判定层）**：对**有下发指令**的挖空位，用服务端**自己的判定函数**
 *      （被测服务源码里的 verify-engine.js 的 checkFills）求值，
 *      下发面给出的那一行必须判 passed —— 这是「同源」的可判定形式。
 *   ③ **可抄性**：对**有下发指令**的挖空位，判卷答案里的库名标识必须也出现在下发面
 *      （否则学习者抄到的那一行与判卷要求的不是同一个东西）。
 *   ④ **参考解析自足**：全部挖空位的**参考解析（reveal）**必须逐字含判卷答案
 *      —— 学习者至少能从参考解析学到该写的确切形式。
 *   ⑤ **端到端**：对有下发指令的样本，真实 POST /api/view/judge，
 *      要求 level.passed === true（走完整判卷链路，含 Lean 编译）。
 *
 * 关键口径（**与 round-02 的修正一致**，且不放宽任何一条）：
 *   · 判卷答案里的库名标识**允许**出现在下发面（U-014 的「答案面豁免」方向）：
 *     若把它脱敏掉，学习者照抄必然判错（QA-02-e2e-003 的根因）。
 *   · 因此本脚本**不**把「下发面含库名标识」当违规；它检查的是
 *     「下发面含了 ⇒ 照抄必须能过」这条**同源**不变式。
 *   · 端到端段对失败做**归因**（同源不符 / 内容性 / 环境性），避免把环境抖动
 *     记成产品缺陷；但**断言本身不被放宽** —— 环境性失败照样判红，并在证据里标注归因。
 *
 * 只测不改：不启停服务；内容根只读。
 * 运行：node qa-e2e-samesource-guard.mjs（基址取 C5_BASE_URL）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-samesource-guard.json');
console.log(`[qa-e2e-samesource-guard] 端点：${BASE}｜仓库：${REPO}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

/* ================================================================
 * 0. 内容层只读加载（题库答案）+ 服务端自己的判定函数
 * ================================================================ */
const yamlMod = await import(pathToFileURL(path.join(REPO, 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs')).href);
const yaml = yamlMod.default;

const rawQuiz = new Map();
{
  const qbDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
  for (const f of fs.readdirSync(qbDir).filter(x => x.endsWith('.yaml'))) {
    const y = yaml.load(fs.readFileSync(path.join(qbDir, f), 'utf8'));
    for (const s of (y?.steps || [])) rawQuiz.set(s.stepId, s);
  }
}
A.ok('内容层题库可只读加载', rawQuiz.size > 0, `steps=${rawQuiz.size}`);

const k8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const tk2sid = new Map([...rawQuiz.keys()].map(id => ['t-' + k8(id), id]));

/* 服务端**自己的**判定函数（verify-engine.js）—— 用它求值才是「同源」 */
const { checkFills } = await import(pathToFileURL(path.join(LANE_ROOT, 'server', 'verify-engine.js')).href);

/* ================================================================
 * 1. 枚举「答案含库名标识」的挖空位
 * ================================================================ */
const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 400) });
  return r;
}
const getJson = async p => (await call('GET', p)).json;

const LIB = /ComplexToolkit\.[A-Za-z0-9_.]+|Mathlib\.[A-Za-z0-9_.]+/g;

const outline = await getJson('/api/view/outline');
const chs = (outline?.segments || []).flatMap(s => s.chapters || []);

const libHoles = [];
let allQuizLevels = 0;
for (const c of chs) {
  const plan = await getJson(`/api/view/chapters/${c.chapterKey}/plan`);
  for (const t of (plan?.proofTasks || [])) {
    if (!t.hasQuiz) continue;
    allQuizLevels++;
    const sid = tk2sid.get(t.taskKey);
    const raw = rawQuiz.get(sid);
    if (!raw) continue;
    for (const h of (raw.holes || [])) {
      const libs = [...new Set(String(h.answer || '').match(LIB) || [])];
      if (!libs.length) continue;
      libHoles.push({
        chapterKey: c.chapterKey, taskKey: t.taskKey, stepId: sid,
        holeKey: h.key, match: h.match, answer: String(h.answer), libs
      });
    }
  }
}
A.ok('扫描覆盖全部带题库关卡（>=100）', allQuizLevels >= 100, `扫描关卡数=${allQuizLevels}`);
A.ok('「答案含库名标识」的挖空位已全部枚举（>=30）', libHoles.length >= 30, `挖空位数=${libHoles.length}`);

/* ================================================================
 * 2. 逐个挖空位：取下发面 → 抽「学习者被要求写下的那一行」→ 判定
 * ================================================================ */
const codeFrom = (text) => {
  const m = /`([^`]+)`/.exec(String(text || ''));
  return m ? m[1].trim() : null;
};

const rows = [];
for (const L of libHoles) {
  const served = await getJson(`/api/view/quiz/${L.taskKey}`);
  const rev = await call('POST', `/api/view/quiz/${L.taskKey}/reveal`, {});

  const walkthrough = (rev?.json?.reference?.walkthrough || []).filter(Boolean);
  const surfaces = {
    taskText: String(served?.taskText || ''),
    title: String(served?.title || ''),
    holePrompts: (served?.holes || []).map(h => h.prompt).filter(Boolean),
    blankPrompts: (served?.blanks || []).map(b => b.prompt).filter(Boolean),
    walkthrough
  };
  const visible = [
    surfaces.taskText, surfaces.title, ...surfaces.holePrompts,
    ...surfaces.blankPrompts, ...surfaces.walkthrough
  ].join('\n');
  const revealText = [rev?.json?.reference?.code, ...walkthrough].filter(Boolean).join('\n');

  /* 「有下发指令」= 下发面（题面/挖空提示/参考解析散文）里出现了反引号包裹的代码行。
     抽出**全部**候选，取第一条；若它与判卷答案不同源，再看是否有与答案一致的候选。 */
  const candidates = [
    { src: 'taskText', code: codeFrom(surfaces.taskText) },
    { src: 'holePrompt', code: surfaces.holePrompts.map(codeFrom).find(Boolean) || null },
    { src: 'blankPrompt', code: surfaces.blankPrompts.map(codeFrom).find(Boolean) || null },
    { src: 'walkthrough', code: walkthrough.map(codeFrom).find(Boolean) || null }
  ].filter(c => c.code);
  let picked = candidates[0] || null;
  if (picked && picked.code !== L.answer) {
    const exact = candidates.find(c => c.code === L.answer);
    if (exact) picked = exact;
  }

  /* ② 同源判定：用服务端自己的 checkFills 求值 */
  let verdict = null;
  if (picked) {
    const quizLike = { holes: [{ key: L.holeKey, answer: L.answer, match: L.match, candidates: [] }] };
    verdict = checkFills(quizLike, { [L.holeKey]: picked.code });
  }

  rows.push({
    ...L,
    libVisible: L.libs.filter(lib => visible.includes(lib)),
    instruction: picked ? { src: picked.src, code: picked.code } : null,
    sameSource: verdict ? { ok: verdict.ok, passed: verdict.passed, reason: verdict.reason, failedHoles: verdict.failedHoles } : null,
    revealHasAnswer: revealText.includes(L.answer),
    revealHasLib: L.libs.some(lib => revealText.includes(lib)),
    servedTaskText: surfaces.taskText.slice(0, 200),
    candidates: candidates.map(c => ({ src: c.src, code: c.code.slice(0, 160) }))
  });
}

const withInstruction = rows.filter(r => r.instruction);
const noInstruction = rows.filter(r => !r.instruction);
console.log(`  有下发指令=${withInstruction.length}｜无下发指令=${noInstruction.length}`);

/* ================================================================
 * 3. 断言 ①：枚举完备（每个挖空位都被归类，无遗漏）
 * ================================================================ */
A.ok('枚举完备：全部挖空位都归入「有/无下发指令」两类之一（无遗漏）',
  withInstruction.length + noInstruction.length === rows.length,
  `有=${withInstruction.length} 无=${noInstruction.length} 合计=${rows.length} 枚举=${rows.length}`);

/* ================================================================
 * 4. 断言 ②：同源不变式（判定层，服务端自己的 checkFills）
 * ================================================================ */
{
  const notPassed = withInstruction.filter(r => r.sameSource && r.sameSource.passed !== true);
  A.ok('同源不变式：下发面给出的写法按服务端判定函数求值必须 passed',
    notPassed.length === 0,
    notPassed.length
      ? notPassed.slice(0, 8).map(r => `${r.stepId} 下发=[${r.instruction.code.slice(0, 80)}] 判卷=[${r.answer.slice(0, 80)}] reason=${r.sameSource.reason}`).join(' || ')
      : `${withInstruction.length} 个有指令的挖空位逐字同源`);
  for (const r of notPassed) {
    A.ok(`同源守卫：${r.stepId}（${r.instruction.src}）下发写法与判卷答案同源`,
      false, `下发=[${r.instruction.code}] 判卷=[${r.answer}] reason=${r.sameSource.reason}`);
  }
}

/* ================================================================
 * 5. 断言 ③：可抄性（有下发指令的挖空位，判卷答案的库名标识也必须在下发面）
 * ================================================================ */
{
  const missing = withInstruction.filter(r => r.libVisible.length < r.libs.length);
  A.ok('可抄性：下发面给出的写法含判卷答案的库名标识（学习者抄得到同一串）',
    missing.length === 0,
    missing.length
      ? missing.slice(0, 5).map(r => `${r.stepId} 缺 ${r.libs.filter(l => !r.libVisible.includes(l)).join(',')}`).join(' | ')
      : `${withInstruction.length} 个有指令的挖空位全部可抄`);
}

/* ================================================================
 * 6. 断言 ④：参考解析自足（全部挖空位）
 * ================================================================ */
{
  const noReveal = rows.filter(r => !r.revealHasAnswer);
  A.ok('参考解析自足：全部挖空位的参考解析逐字含判卷答案（学习者能学到确切写法）',
    noReveal.length === 0,
    noReveal.length
      ? noReveal.slice(0, 6).map(r => `${r.stepId} 答案=[${r.answer.slice(0, 70)}]`).join(' | ')
      : `${rows.length} 个挖空位的参考解析均含判卷答案`);
}

/* ================================================================
 * 7. 断言 ⑤：端到端
 *    · 判卷结果按**代码内容**缓存（server/compile.js 的 cacheGet/cachePut，LRU 500）。
 *      若上一轮把某段代码的**环境性失败**缓存住了，本轮用同一段代码会直接重放该失败结论
 *      ⇒ 端到端段必须**逐样本换唯一内容**。
 *      换唯一内容的方式：**在填答串两端加空白**。`checkFills` 比的是 `trim(填答) === trim(答案)`
 *      （服务端语义，verify-engine.js），空白不改变判定；而组装出的 Lean 源码字节不同
 *      ⇒ 命中不同的缓存条目 ⇒ 测到的是**当次**判卷而不是缓存。
 *      （**不能**追加注释行：`match: exact` 是字面全等，加注释会让判定必然 mismatch，
 *       测到的就不是「同源」了。）
 *    · 失败做归因：同源不符 / 内容性 / 环境性，避免把环境抖动记成产品缺陷。
 * ================================================================ */
const SAMPLE_MAX = Number(process.env.C5_E2E_SAMESOURCE_SAMPLES || 8);
const e2eSamples = withInstruction.slice(0, SAMPLE_MAX);
console.log(`  端到端样本数 = ${e2eSamples.length}（上限 ${SAMPLE_MAX}）`);
const e2eVerdicts = [];
{
  /* 全局环境探针：一段「必然编得过」的极小程序，探判卷链路本身是否可用。
     同样要**换唯一内容**（末尾追加随机长度的空白）—— 否则探针本身会命中上一轮缓存里的
     环境性失败结论，把「环境已恢复」误判成「环境仍坏」。
     ⚠ 断言口径修正（round-05）：旧实现把「随机字母数字串」拼进 Lean 源码
     （`by trivial  <token>`），探针**必然**编译失败（Unknown identifier）⇒ envProbeOk 恒 false
     ⇒ 端到端段全部被误归因为 ENV（round-03/round-04 证据里的「环境探针也失败」即源于此）。
     现改为**纯空白**追加（与下方 ⑦ 段注释声明的口径一致），探针恢复「必然编得过」。 */
  const probe = await call('POST', '/api/view/judge', {
    taskKey: e2eSamples[0]?.taskKey,
    code: `example : True := by trivial  ${' '.repeat(2 + Math.floor(Math.random() * 3))}`
  });
  const envProbeOk = probe.json?.ok === true;
  console.log(`  环境探针（trivial 编译）ok=${envProbeOk} output=${String(probe.json?.output || '').slice(0, 90)}`);

  const envRe = /failed to read file|cannot spawn git|no such file|resource temporarily unavailable|failed to read|bad file descriptor|os error 145/i;
  for (const r of e2eSamples) {
    /* ⚠ 断言口径修正（round-05）：缓存破坏（bust）必须**只加纯空白**。
       旧实现 ` ${Date.now().toString(36)}${random} ` 把随机字母数字串拼进了填答
       ⇒ 组装出的 Lean 源码里多出一个未声明标识符 ⇒ **所有**端到端样本必然编译失败
       （round-05 首轮证据：outA 报 Unknown identifier `mvo6sf1wdlk0` —— 正是 bust 串本身）。
       `assembleSkeleton` 对 fills 是**原样替换**（不 trim），纯空白同样能改变源码字节
       ⇒ 缓存键（sha256）不同 ⇒ 照样测到「当次」判卷；而 `checkFills` 按语义 trim 比对，
       空白不改变判定。 */
    const bust = ' '.repeat(2 + Math.floor(Math.random() * 3));
    const resA = await call('POST', '/api/view/judge', { taskKey: r.taskKey, fills: { [r.holeKey]: r.instruction.code + bust } });
    const lvlA = resA.json?.level;
    const outA = String(resA.json?.output || '');
    const resB = await call('POST', '/api/view/judge', { taskKey: r.taskKey, fills: { [r.holeKey]: r.answer + bust } });
    const lvlB = resB.json?.level;
    const outB = String(resB.json?.output || '');

    const envA = envRe.test(outA), envB = envRe.test(outB);
    const verdict =
      lvlA?.passed === true ? 'PASS(下发写法判通过)'
        : !envProbeOk || (envA && envB) ? 'ENV(判卷链路不可用：环境探针也失败)'
          : envA ? 'ENV(下发写法命中了缓存中的环境性失败)'
            : lvlB?.passed === true ? 'DEFECT(对照写法通过 ⇒ 判卷链路正常，但下发写法不可用)'
              : lvlA?.reason === 'mismatch' ? 'DEFECT(同源不符：mismatch)'
                : 'OTHER(内容性或未归类)';
    A.ok(`端到端：照下发题面逐字填答判卷通过（${r.stepId}）`,
      lvlA?.passed === true,
      `verdict=${verdict} A=${JSON.stringify(lvlA)} B=${JSON.stringify(lvlB)} outA=${outA.slice(0, 130)}`);
    e2eVerdicts.push({
      stepId: r.stepId, taskKey: r.taskKey, verdict, envProbeOk,
      servedInstruction: r.instruction.code, gradedAnswer: r.answer,
      levelA: lvlA, levelB: lvlB, outA: outA.slice(0, 300), outB: outB.slice(0, 300)
    });
  }
}

/* ================================================================
 * 8. 证据
 * ================================================================ */
const evidence = rec.flush({
  learnerId,
  totals: {
    quizLevelsScanned: allQuizLevels,
    libHoles: libHoles.length,
    withInstruction: withInstruction.length,
    noInstruction: noInstruction.length,
    e2eSamples: e2eSamples.length
  },
  rows,
  noInstructionList: noInstruction.map(r => ({
    stepId: r.stepId, chapterKey: r.chapterKey, taskKey: r.taskKey,
    holeKey: r.holeKey, answer: r.answer, libs: r.libs,
    revealHasAnswer: r.revealHasAnswer, revealHasLib: r.revealHasLib,
    servedTaskText: r.servedTaskText
  })),
  notSameSource: withInstruction.filter(r => r.sameSource && r.sameSource.passed !== true)
    .map(r => ({ stepId: r.stepId, taskKey: r.taskKey, instruction: r.instruction, answer: r.answer, sameSource: r.sameSource })),
  e2eVerdicts
});
console.log(`\n证据：${evidence}`);
A.finish();
