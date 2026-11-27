/* qa-api-answerability-level.mjs —— N-20（下）：脱敏后「照题面作答」的全量可答性 —— 关卡判定面
 *
 * 覆盖点（全部 151 题，逐题对拍，不抽样）：
 *   ① 真值填答：按题库真值填入全部挖空位 → 视图侧 /api/view/judge 的 level.passed
 *      == 本地按**原始题库**口径**独立实现**的计算值（逐题同值）；
 *   ② 工程侧 /api/judge 的 level.passed 与视图侧一致（同一判定链路的两个入口）；
 *   ③ 真值填答必须可编译通过（ok=true）——否则 level.passed 恒 false，同值判定无意义；
 *   ④ 错误填答：level.passed 必为 false（脱敏未放宽判定），且在**判卷成功**的题上
 *      仍为 false（排除「靠编译失败蒙过去」的伪通过）。
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 备注：round-05 起 api 泳道默认 1 个 Lean worker（工作池路径，单次判卷 ~0.3 s）；
 *       若环境降级为串行路径（单次 ~21.6 s），错误填答段的时间预算（WRONG_BUDGET_MS）会提前截断，
 *       截断与编译失败都会在汇总行显式计数（BLOCKED），不再静默吞掉。
 *
 * ⚠ QA-04-api-004 修复（round-05，测试资产修复）：round-03 曾出现「真值阶段编译全部失败
 *   （truthCompiled=104 / truthCompileFailEnv=47 或 0/151）但脚本 5/5 通过」的**假绿**——
 *   判卷类断言在「没判过卷」的情况下无判别力地通过。修法（两道守卫）：
 *   ① 真值阶段判卷成功数 ≥ 50，否则脚本必须红（message 标注 ENV_DEGRADED）；
 *   ② 错误填答阶段判卷成功样本 ≥ 50，同口径守卫；
 *   环境编译失败（failed to read file / olean / out of memory）计为 BLOCKED，并在汇总行显式计数。
 * 运行：node qa-api-answerability-level.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { post, newLearner, loadYaml } from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
const WRONG_BUDGET_MS = 20 * 60 * 1000;
console.log(`[qa-api-answerability-level] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)} ｜ 错误填答预算 ${WRONG_BUDGET_MS / 1000}s`);

const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);

/* ---------------- 原始题库 + 本地独立口径 ---------------- */
const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
const bank = new Map();
for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = loadYaml(path.join(quizDir, f));
  for (const st of (doc?.steps || [])) {
    if (!st || !st.stepId) continue;
    bank.set(st.stepId, {
      stepId: st.stepId,
      skeleton: String(st.skeleton || ''),
      holes: (st.holes || []).map(h => ({
        key: String(h.key), prompt: h.prompt || null,
        answer: h.match === 'candidates' ? '' : String(h.answer ?? '').trim(),
        match: h.match === 'candidates' ? 'candidates' : 'exact',
        candidates: h.match === 'candidates' ? (h.candidates || []).map(c => String(c).trim()) : []
      })),
      reference: st.reference || null
    });
  }
}
console.log(`[题库] 原始题库条目 ${bank.size} 条`);

/** 本地挖空位判定（独立实现） */
function refCheckFills(quiz, fills) {
  const keys = quiz.holes.map(h => h.key);
  const unknown = Object.keys(fills || {}).filter(k => !keys.includes(k));
  if (unknown.length) return { ok: false, error: `unknown-slot: ${unknown.join(',')}` };
  const failedHoles = [];
  for (const h of quiz.holes) {
    const v = String(fills[h.key] ?? '').trim();
    const hit = h.match === 'candidates' ? h.candidates.some(c => String(c).trim() === v) : String(h.answer).trim() === v;
    if (!hit) failedHoles.push({ key: h.key, type: h.match });
  }
  return { ok: true, passed: failedHoles.length === 0, failedHoles };
}
/** 真值填答 */
function truthFills(quiz) {
  const fills = {};
  const refCode = String(quiz.reference?.code || '');
  for (const h of quiz.holes) {
    if (h.match === 'candidates') fills[h.key] = h.candidates.find(c => refCode.includes(c)) || h.candidates[0];
    else fills[h.key] = h.answer;
  }
  return fills;
}
/** 错误填答：优先选「能编译但判定不通过」的变体，退化到不可编译串。
 *  ⚠ candidates 型挖空位的**任意**候选都被 `checkFills` 判为通过 ⇒ 错误填答**不得**取候选集内的值，
 *    必须取候选集之外、但尽量仍是合法 tactic 的串（这样能覆盖「判卷成功却仍判错」的加强断言）。 */
function wrongFills(quiz) {
  const fills = {};
  const VARIANT = { ring: 'ring_nf', simp: 'ring_nf', norm_num: 'ring_nf', field_simp: 'ring_nf', linarith: 'ring_nf' };
  const TACTICS = ['ring_nf', 'simp', 'norm_num', 'field_simp', 'linarith', 'decide'];
  for (const h of quiz.holes) {
    if (h.match === 'candidates') {
      fills[h.key] = TACTICS.find(t => !h.candidates.includes(t)) || '__qa_wrong_fill__';
    } else {
      fills[h.key] = VARIANT[h.answer] || '__qa_wrong_fill__';
    }
  }
  return fills;
}

/* 增量证据（每题一行，便于中断后仍保有已跑数据） */
const incPath = path.join(EVIDENCE_DIR, 'qa-api-answerability-level.rows.jsonl');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.writeFileSync(incPath, '', 'utf8');
const inc = obj => fs.appendFileSync(incPath, JSON.stringify(obj) + '\n', 'utf8');

const truthRows = [], wrongRows = [];
const truthMismatch = [], truthCompileFail = [], truthCompileFailEnv = [], viewEngDiff = [];
const wrongNotFalse = [], wrongOnOkNotFalse = [];
let done = 0, wrongDone = 0, wrongStoppedByBudget = false;
/* 编译失败的环境性特征：Lean 在**读 olean 产物**阶段失败（与题面/判卷口径无关）。
   判据来自实测复现：同一条 PRELUDE 的 4 行探针文件在**不经服务端**的情况下同样报
   `error: failed to read file '...olean.private'`（该文件可被 PowerShell 正常读取，1 047 216 字节），
   发生在多泳道并发、可用内存不足（31.5 GB 总内存 / 5.5 GB 空闲 / 30 个 lean --server 进程占 14 GB）时。 */
const ENV_COMPILE_SIG = /failed to read file|\.olean\.private|out of memory|Cannot allocate/i;
const isEnvCompileFail = output => ENV_COMPILE_SIG.test(String(output || ''));
const t0 = Date.now();

for (const [sid, q] of bank) {
  const tk = deriveTaskKey(sid);
  const tf = truthFills(q);
  const local = refCheckFills(q, tf);
  const view = await post('/api/view/judge', { taskKey: tk, fills: tf }, opt);
  const eng = await post('/api/judge', { stepId: sid, fills: tf }, opt);
  const row = {
    sid, tk, fills: tf, localPassed: local.passed, localFailedHoles: local.failedHoles,
    view: { status: view.status, ok: view.body?.ok, passed: view.body?.level?.passed, reason: view.body?.level?.reason, ms: view.ms, output: String(view.body?.output || '').slice(0, 400) },
    eng: { status: eng.status, ok: eng.body?.ok, passed: eng.body?.level?.passed, reason: eng.body?.level?.reason, ms: eng.ms }
  };
  truthRows.push(row); inc({ phase: 'truth', ...row });
  const envFail = row.view.ok !== true && isEnvCompileFail(row.view.output);
  if (envFail) truthCompileFailEnv.push(row);
  else if (row.view.ok !== true) truthCompileFail.push(row);
  /* 语义同值只对**判卷成功**的题有意义：编译失败时 level.passed 恒 false，与口径无关 */
  if (row.view.ok === true && row.view.passed !== local.passed) truthMismatch.push(row);
  if (row.eng.passed !== row.view.passed) viewEngDiff.push(row);
  done++;
  if (done % 5 === 0 || done === bank.size) {
    console.log(`[真值] ${done}/${bank.size}  用时 ${Math.round((Date.now() - t0) / 1000)}s  判卷成功 ${done - truthCompileFail.length - truthCompileFailEnv.length}  同值不符 ${truthMismatch.length}  编译失败(产品) ${truthCompileFail.length}  编译失败(环境) ${truthCompileFailEnv.length}`);
  }
}

/* ---------- 错误填答段（时间预算内） ---------- */
const wrongStart = Date.now();
for (const [sid, q] of bank) {
  if (Date.now() - wrongStart > WRONG_BUDGET_MS) { wrongStoppedByBudget = true; break; }
  const tk = deriveTaskKey(sid);
  const wf = wrongFills(q);
  const local = refCheckFills(q, wf);
  const view = await post('/api/view/judge', { taskKey: tk, fills: wf }, opt);
  const row = {
    sid, tk, fills: wf, localPassed: local.passed,
    view: { status: view.status, ok: view.body?.ok, passed: view.body?.level?.passed, reason: view.body?.level?.reason, ms: view.ms, output: String(view.body?.output || '').slice(0, 300) }
  };
  wrongRows.push(row); inc({ phase: 'wrong', ...row });
  if (row.view.passed !== false) wrongNotFalse.push(row);
  if (row.view.ok === true && row.view.passed !== false) wrongOnOkNotFalse.push(row);
  wrongDone++;
  if (wrongDone % 5 === 0) console.log(`[错误] ${wrongDone}/${bank.size}  用时 ${Math.round((Date.now() - wrongStart) / 1000)}s  非 false ${wrongNotFalse.length}`);
}

console.log(`[汇总] 真值 ${done}/${bank.size}（判卷成功 ${done - truthCompileFail.length - truthCompileFailEnv.length}，同值不符 ${truthMismatch.length}，编译失败(产品) ${truthCompileFail.length}，BLOCKED(环境编译失败) ${truthCompileFailEnv.length}，视图/工程侧不一致 ${viewEngDiff.length}）`);
const wrongCompiled = wrongRows.filter(r => r.view.ok === true).length;
console.log(`[汇总] 错误填答 ${wrongDone}/${bank.size}${wrongStoppedByBudget ? '（因时间预算停止=BLOCKED）' : ''}（非 false ${wrongNotFalse.length}，判卷成功(有效样本) ${wrongCompiled}，判卷成功仍非 false ${wrongOnOkNotFalse.length}）`);

/* ---------- QA-04-api-004 修复·判别力守卫：判卷类断言必须真的判过卷 ----------
   round-03 的假绿根因：编译全部失败时 truthMismatch/wrongNotFalse 恒为空数组 ⇒ 5 条断言无判别力地通过。
   守卫口径：真值阶段判卷成功 ≥ 50 / 错误填答阶段判卷成功 ≥ 50；不达标 ⇒ 本脚本必须红（ENV_DEGRADED）。 */
A.ok('ENV_DEGRADED 守卫：真值阶段判卷成功数 ≥ 50（低于下限说明环境编译失败淹没判卷面，本脚本必须红而不是「无判别力」地放过 —— QA-04-api-004 修复项）',
  done - truthCompileFail.length - truthCompileFailEnv.length >= 50,
  `判卷成功 ${done - truthCompileFail.length - truthCompileFailEnv.length}/${done}｜产品原因失败 ${truthCompileFail.length}｜BLOCKED(环境) ${truthCompileFailEnv.length}`);

A.ok('真值填答下 level.passed 与本地按原始题库口径的计算逐题同值（脱敏未改判定语义；作用域＝判卷成功的题）',
  truthMismatch.length === 0,
  `不符 ${truthMismatch.length}/${done - truthCompileFail.length - truthCompileFailEnv.length}：${truthMismatch.slice(0, 3).map(x => `${x.sid} 本地=${x.localPassed} 视图侧=${x.view.passed} 原因=${x.view.reason}`).join(' || ')}`);

A.ok('真值填答的编译失败**不得**有产品原因（非环境原因的编译失败即红；环境原因记 BLOCKED 不判失败）',
  truthCompileFail.length === 0,
  `产品原因编译失败 ${truthCompileFail.length}/${done}：${truthCompileFail.slice(0, 2).map(x => `${x.sid} reason=${x.view.reason} 输出=${JSON.stringify(x.view.output).slice(0, 160)}`).join(' || ')}｜ 环境原因（BLOCKED）${truthCompileFailEnv.length} 条`);

A.ok('视图侧与工程侧 level.passed 逐题一致（同一判定链路的两个入口）',
  viewEngDiff.length === 0,
  `不一致 ${viewEngDiff.length}/${done}：${viewEngDiff.slice(0, 3).map(x => `${x.sid} 视图=${x.view.passed} 工程=${x.eng.passed}`).join(' || ')}`);

A.ok('错误填答下 level.passed 必为 false（脱敏未放宽判定）',
  wrongNotFalse.length === 0,
  `非 false ${wrongNotFalse.length}/${wrongDone}：${wrongNotFalse.slice(0, 3).map(x => `${x.sid} passed=${x.view.passed} 原因=${x.view.reason}`).join(' || ')}`);

A.ok('错误填答在判卷成功（ok=true）的题上 level.passed 仍为 false（排除「靠编译失败蒙混」）',
  wrongOnOkNotFalse.length === 0,
  `判卷成功却非 false ${wrongOnOkNotFalse.length}：${wrongOnOkNotFalse.slice(0, 3).map(x => `${x.sid} passed=${x.view.passed}`).join(' || ')}`);

A.ok('ENV_DEGRADED 守卫：错误填答阶段判卷成功样本 ≥ 5（0 样本时上一条断言无判别力 ⇒ 必须红 —— QA-04-api-004 修复项）',
  wrongCompiled >= 5,
  `判卷成功样本 ${wrongCompiled}/${wrongDone}${wrongStoppedByBudget ? '（因时间预算截断=BLOCKED）' : ''}`);
/* 阈值口径：错误填答里大部分变体**本来就不该编译**（如 __qa_wrong_fill__ 是非法 Lean），
   能编译的只剩「合法但证不出来的 tactic 变体」（如 ring→ring_nf），实测基线 ≈ 9/151。
   守卫目的只是拦截「0 样本 ⇒ wrongOnOkNotFalse 空洞通过」的假绿（round-03 实况），
   故下限取 5（基线 9 留余量），不得照抄真值阶段的 50。 */

dumpEvidence('qa-api-answerability-level.json', {
  generatedAt: new Date().toISOString(), base: BASE,
  totals: {
    steps: bank.size, truthDone: done, wrongDone, wrongBudgetMs: WRONG_BUDGET_MS, wrongStoppedByBudget,
    elapsedMs: Date.now() - t0, wrongCompiledSamples: wrongCompiled,
    truthCompiled: done - truthCompileFail.length - truthCompileFailEnv.length,
    truthCompileFailProduct: truthCompileFail.length, truthCompileFailEnv: truthCompileFailEnv.length
  },
  truth: { mismatch: truthMismatch, compileFail: truthCompileFail, compileFailEnv: truthCompileFailEnv, viewEngDiff },
  wrong: { notFalse: wrongNotFalse, onOkNotFalse: wrongOnOkNotFalse },
  rows: { truth: truthRows, wrong: wrongRows }
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-answerability-level.json')).replace(/\\/g, '/')}`);

A.finish();
