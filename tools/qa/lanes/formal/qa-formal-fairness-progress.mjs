/* qa-formal-fairness-progress.mjs —— M-08 并发判卷的公平性 + M-09 判卷结论与学习进度的解耦
 *
 * 覆盖点（ideas.md round-02 ○ M-08 / ○ M-09）：
 *   M-08：同批 N 个作业的完成序与提交序偏差有界；无请求饿死。
 *   M-09：判卷后 /api/progress 不变；level.passed=true 与进度标记解耦。
 *
 * M-08 方法：
 *   以固定间隔（stagger）依次发出 N 个请求 ⇒ 服务端的**到达序**确定；
 *   记录每个请求的完成时刻（客户端侧），与提交序比较：
 *     · 无饿死：N 个请求必须全部完成
 *     · 偏差有界：完成序相对提交序的逆序对数 ≤ 2、单个作业的位置漂移 ≤ 2
 *   （工作池单 worker + FIFO 队列 ⇒ 理论偏差为 0；留 2 的容忍度给网络调度抖动）
 *
 * M-09 方法：
 *   判卷前后对同一学习者快照 /api/progress 与 /api/gates，
 *   覆盖三种情形：自由模式（编译通过）、关卡模式（level.passed=true）、关卡模式（未通过）。
 *   判卷链路**不得**写任何学习数据。
 *
 * 运行：node qa-formal-fairness-progress.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-fairness-progress] 端点：${BASE}`);

/* 环境性失败识别（round-03 新增）：
   整机 commit charge 被打满时，Lean 无法映射 Mathlib 的 olean，报
   `failed to read file '…olean'`（或 std::bad_alloc）。
   这类输出**不是**被测代码的编译结论，而是环境噪声 ⇒ 必须显式识别，
   否则「作业判为失败 ⇒ ok≠true」会**假绿**（真正的原因根本没跑到）。 */
const ENV_FAIL_RE = /failed to read file|bad_alloc|Cannot allocate memory|isn't a git repository/i;
const isEnvFail = txt => ENV_FAIL_RE.test(String(txt || ''));

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function post(p, body, hdr = HDR) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
}
async function getJson(p) {
  try {
    const r = await fetch(`${BASE}${p}`, { headers: { Cookie: `learner=${me.learnerId}` } });
    const t = await r.text();
    try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; }
  } catch (e) { return { status: -1, body: null, error: String(e?.message || e) }; }
}
const stable = o => JSON.stringify(o);   /* 快照比较用的稳定序列化 */

/* =====================================================================
 * M-08：并发判卷的公平性
 * ===================================================================== */
const N = 8;
const STAGGER_MS = 60;
const nonce = Date.now();
const jobs = [];
for (let i = 0; i < N; i++) {
  /* 每份代码互不相同 ⇒ 全部走真实编译（不靠缓存制造假象） */
  jobs.push({ idx: i, code: `example : (${i + 1} : ℂ) + ${i + 1} = ${2 * (i + 1)} := by norm_num -- fair-${nonce}-${i}` });
}
console.log(`  提交 ${N} 份作业，间隔 ${STAGGER_MS}ms`);

const done = [];
const tAll = Date.now();
await Promise.all(jobs.map(async j => {
  await sleep(j.idx * STAGGER_MS);
  const subAt = Date.now() - tAll;
  const r = await post('/api/judge', { code: j.code });
  const finAt = Date.now() - tAll;
  done.push({
    idx: j.idx, subAt, finAt, wallMs: r.wallMs, status: r.status,
    ok: r.body?.ok ?? null, error: r.body?.error ?? null,
    envFail: isEnvFail(`${r.body?.output ?? ''}\n${r.body?.error ?? ''}`),
  });
}));
const totalWall = Date.now() - tAll;
const byFinish = [...done].sort((a, b) => a.finAt - b.finAt || a.idx - b.idx);
const completionOrder = byFinish.map(d => d.idx);
const pos = new Map(completionOrder.map((v, i) => [v, i]));
let inversions = 0, maxShift = 0;
for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (pos.get(i) > pos.get(j)) inversions++;
for (const d of done) maxShift = Math.max(maxShift, Math.abs(pos.get(d.idx) - d.idx));
console.log(`  提交序=[${done.map(d => d.idx).sort((a, b) => a - b).join(',')}] 完成序=[${completionOrder.join(',')}] 逆序对=${inversions} 最大位置漂移=${maxShift} 总墙钟=${totalWall}ms`);
console.log('  ' + done.map(d => `#${d.idx} sub=${d.subAt} fin=${d.finAt} ok=${d.ok}`).join('\n  '));

A.ok('M-08 / 无饿死：同批 N 个作业必须全部完成', done.length === N,
  `实际完成 ${done.length}/${N}`);
A.ok('M-08 / 无环境性失败：作业结论不得受 olean 映射失败影响（否则「ok≠true」是假绿）',
  done.every(d => !d.envFail),
  `环境失败作业=${JSON.stringify(done.filter(d => d.envFail).map(d => d.idx))}`);
A.ok('M-08 / 无饿死：全部作业必须得到判卷结论（无 5xx / 无 429）',
  done.every(d => d.status === 200 && d.ok === true),
  `实际 ${JSON.stringify(done.map(d => ({ idx: d.idx, status: d.status, ok: d.ok, error: d.error, envFail: d.envFail })))}`);
A.ok('M-08 / 完成序与提交序的偏差有界（逆序对 ≤ 2）', inversions <= 2,
  `实际逆序对=${inversions}，完成序=[${completionOrder.join(',')}]`);
A.ok('M-08 / 完成序与提交序的偏差有界（单个作业位置漂移 ≤ 2）', maxShift <= 2,
  `实际最大漂移=${maxShift}，完成序=[${completionOrder.join(',')}]`);

/* =====================================================================
 * M-09：判卷结论与学习进度的解耦
 * ===================================================================== */
const snap = async () => ({
  progress: (await getJson('/api/progress')).body,
  gates: (await getJson('/api/view/gates')).body,
});

/* 先写入一条学习进度与一条关卡标记，使「判卷后不变」不是空对象→空对象的恒真断言 */
const MARK_STEP = 'ch03-goursat-rect-04';
const mk = await post('/api/progress', { stepId: MARK_STEP, done: true });
A.ok('M-09 / 前置：进度标记写入必须成功（否则「不变」是空断言）', mk.status === 200,
  `实际 status=${mk.status} body=${JSON.stringify(mk.body).slice(0, 160)}`);

const before = await snap();

/* 前置：两个快照端点必须真的存在（否则「不变」是恒真的空断言） */
A.ok('M-09 / 前置：/api/progress 必须可读（不得是 404 兜底体）',
  before.progress && typeof before.progress === 'object' && !before.progress.error,
  `实际 ${JSON.stringify(before.progress).slice(0, 200)}`);
A.ok('M-09 / 前置：/api/view/gates 必须可读（不得是 404 兜底体）',
  before.gates && typeof before.gates === 'object' && !before.gates.error,
  `实际 ${JSON.stringify(before.gates).slice(0, 200)}`);
A.ok('M-09 / 前置：进度快照必须非空（判卷前已存在学习数据）',
  before.progress && Object.keys(before.progress).length > 0,
  `实际 ${JSON.stringify(before.progress).slice(0, 200)}`);

const jFree = await post('/api/judge', { code: `example : (1 : ℂ) + 1 = 2 := by norm_num -- decouple-${nonce}` });
const jLevelPass = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
const jLevelFail = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact id h' } });
const after = await snap();

A.ok('M-09 / 前置：三次判卷不得受环境性失败影响（olean 映射失败 ⇒ 结论无效）',
  ![jFree, jLevelPass, jLevelFail].some(r => isEnvFail(`${r.body?.output ?? ''}\n${r.body?.error ?? ''}`)),
  `free out=${String(jFree.body?.output || '').slice(0, 120)}；levelPass out=${String(jLevelPass.body?.output || '').slice(0, 120)}`);
A.ok('M-09 / 自由模式判卷：必须判通过（前置）', jFree.body?.ok === true,
  `实际 ok=${jFree.body?.ok} ${String(jFree.body?.output || '').slice(0, 120)}`);
A.ok('M-09 / 关卡判卷：必须 level.passed=true（前置）', jLevelPass.body?.level?.passed === true,
  `实际 level=${JSON.stringify(jLevelPass.body?.level)}`);

A.ok('M-09 / 判卷后 /api/progress 必须完全不变',
  JSON.stringify(before.progress) === JSON.stringify(after.progress),
  `前=${JSON.stringify(before.progress).slice(0, 300)} / 后=${JSON.stringify(after.progress).slice(0, 300)}`);
A.ok('M-09 / 判卷后 /api/gates（进度/关卡标记）必须完全不变',
  JSON.stringify(before.gates) === JSON.stringify(after.gates),
  `前=${JSON.stringify(before.gates).slice(0, 300)} / 后=${JSON.stringify(after.gates).slice(0, 300)}`);
A.ok('M-09 / level.passed=true 与进度标记解耦（判通过不得自动标记进度）',
  jLevelPass.body?.level?.passed === true && JSON.stringify(before.gates) === JSON.stringify(after.gates),
  `level=${JSON.stringify(jLevelPass.body?.level)}；gates 前=${JSON.stringify(before.gates)} 后=${JSON.stringify(after.gates)}`);
A.ok('M-09 / 判卷不得清除既有进度标记（判卷前写入的完成态必须仍在）',
  after.progress && Object.prototype.hasOwnProperty.call(after.progress, MARK_STEP),
  `判卷后 progress=${JSON.stringify(after.progress).slice(0, 200)}`);

const evPath = dumpEvidence('qa-formal-fairness-progress.json', {
  lane: 'formal', script: 'qa-formal-fairness-progress.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  fairness: { n: N, staggerMs: STAGGER_MS, completionOrder, inversions, maxShift, totalWallMs: totalWall, jobs: done },
  decoupling: {
    before, after,
    judgments: {
      free: { ok: jFree.body?.ok ?? null },
      levelPass: { ok: jLevelPass.body?.ok ?? null, level: jLevelPass.body?.level ?? null },
      levelFail: { ok: jLevelFail.body?.ok ?? null, level: jLevelFail.body?.level ?? null },
    },
  },
});
console.log(`[qa-formal-fairness-progress] 证据：${evPath}`);
A.finish();
