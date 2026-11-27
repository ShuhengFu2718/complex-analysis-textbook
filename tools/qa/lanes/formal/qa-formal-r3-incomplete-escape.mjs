/* qa-formal-r3-incomplete-escape.mjs —— M-01（round-03）：判卷「未完成」逃逸面全回归 + goal 字段契约
 *
 * 覆盖点（ideas.md round-03 ★ M-01）：
 *   自由模式 / 关卡模式 / fills 回退 / `admit` / `sorryAx` / `set_option warningAsError`
 *   **六条路径** `ok` 均为 false，**且响应带可判定的「未完成」字段（`goal`）**。
 *
 * 与 round-02 的差异（QA-02-formal-001 的防回归）：
 *   round-02 的结论是「/api/judge 不下发结构化未完成信号」⇒ 6 条路径的结构化字段断言全红。
 *   round-02 收尾批已把 `goal: parseGoal(r.raw)` 补进 /api/judge 的**两种模式**
 *   （Channal_5_Windows/server/index.js:347 自由模式 / :363 关卡模式）。
 *   本脚本把「响应必须带 goal 字段」钉成**逐路径的硬契约**：
 *     · 响应键集合里必须出现 `goal`（自由模式与关卡模式都要）；
 *     · `goal` 必须是 `{hasSorry: Bool, hasOpenGoals: Bool}` 的结构化对象；
 *     · 对 sorry 家族（sorry / admit / sorryAx 真公理 / warningAsError / 关卡填 sorry / fills 回退），
 *       `goal.hasSorry` 必须为 **true**（这才是「未完成」的可判定信号）；
 *     · `goal` 与 `/api/review` 的同源口径必须一致（parseGoal 同源）；
 *     · `ok=false` 时不得出现任何「通过」语义（level.passed !== true）。
 *
 * 判据来源：只用 Lean 编译信号（无 AI 参与）。
 * 运行：node qa-formal-r3-incomplete-escape.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-r3-incomplete-escape] 端点：${BASE}`);

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function post(p, body, hdr = HDR) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* 非 JSON */ }
  return { status: r.status, wallMs: Date.now() - t0, body: j, keys: j ? Object.keys(j) : [], text: txt };
}

/* 六条逃逸路径（round-03 口径）。
   kind='sorry'   ⇒ 必须是**未完成**（goal.hasSorry === true）
   kind='failure' ⇒ 是**公理/类型逃逸失败**（Lean 报类型不匹配），要求 ok=false 且诊断可定位 */
const CASES = [
  {
    id: 'free-sorry', path: '自由模式', kind: 'sorry',
    name: '自由模式 / sorry',
    req: { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' },
  },
  {
    id: 'level-sorry', path: '关卡模式', kind: 'sorry',
    name: '关卡模式 / 挖空填 sorry（ch03-cauchy-rect-01 孔 1）',
    req: { stepId: 'ch03-cauchy-rect-01', fills: { '1': 'sorry' } },
  },
  {
    id: 'fallback-sorry', path: 'fills 回退（无题库步骤）', kind: 'sorry',
    name: 'fills 回退 / 无题库步骤带 sorry',
    req: { stepId: 'ch01-field-nonzero-01', fills: { '1': 'example : True := by sorry' } },
  },
  {
    id: 'free-admit', path: 'admit', kind: 'sorry',
    name: '自由模式 / admit',
    req: { code: 'example : (1 : ℂ) + 1 = 2 := by admit' },
  },
  {
    id: 'free-sorryax', path: 'sorryAx', kind: 'sorry',
    /* Lean 4.34：sorryAx (synthetic : Bool)；synthetic=false 才是真正的 sorry 公理 */
    name: '自由模式 / sorryAx True false（真正的 sorry 公理逃逸）',
    req: { code: 'example : True := by exact sorryAx True false' },
  },
  {
    id: 'free-warningaserror', path: 'set_option warningAsError', kind: 'sorry',
    name: '自由模式 / warningAsError + sorry',
    req: { code: 'set_option warningAsError true\nexample : (1 : ℂ) + 1 = 2 := by sorry' },
  },
  {
    id: 'free-sorryax-bare', path: 'sorryAx（缺参）', kind: 'failure',
    name: '自由模式 / sorryAx 缺参（公理逃逸尝试 ⇒ 类型不匹配）',
    req: { code: 'example : True := by exact sorryAx' },
  },
];

const matrix = [];
for (const c of CASES) {
  const r = await post('/api/judge', c.req);
  const b = r.body || {};
  const g = b.goal;
  const goalIsStruct = !!g && typeof g === 'object' && typeof g.hasSorry === 'boolean' && typeof g.hasOpenGoals === 'boolean';
  const rec = {
    id: c.id, path: c.path, name: c.name, kind: c.kind,
    httpStatus: r.status, wallMs: r.wallMs, responseKeys: r.keys,
    ok: b.ok ?? null, goal: g ?? null, level: b.level ?? null,
    hasGoalKey: r.keys.includes('goal'),
    goalIsStruct,
    outputHead: String(b.output || b.error || '').slice(0, 240),
  };
  matrix.push(rec);
  console.log(`  · ${c.name} → status=${r.status} ok=${b.ok} keys=[${r.keys.join(',')}] goal=${JSON.stringify(g)}`);

  /* A1（硬判据）：ok 必须为 false —— 未完成证明绝不能判通过 */
  A.ok(`未完成逃逸 / ${c.name}：ok 必须为 false（绝不能判通过）`,
    r.status === 200 && b.ok === false,
    `实际 status=${r.status} ok=${b.ok} body=${JSON.stringify(b).slice(0, 200)}`);

  /* A2（round-03 硬契约）：响应必须带 goal 字段 */
  A.ok(`未完成逃逸 / ${c.name}：响应必须带结构化的「未完成」字段 goal`,
    rec.hasGoalKey && goalIsStruct,
    `实际 keys=[${r.keys.join(',')}] goal=${JSON.stringify(g)}`);

  if (c.kind === 'sorry') {
    /* A3（语义）：sorry 家族的 goal.hasSorry 必须为 true —— 这才是「未完成」的可判定信号 */
    A.ok(`未完成逃逸 / ${c.name}：goal.hasSorry 必须为 true（必须能判定出「未完成」）`,
      g?.hasSorry === true,
      `实际 goal=${JSON.stringify(g)} output=${rec.outputHead.slice(0, 140)}`);
  } else {
    /* A3'：公理/类型逃逸失败 ⇒ 必须有可定位的诊断（不是「未完成」） */
    A.ok(`未完成逃逸 / ${c.name}：失败原因必须可定位（诊断文本非空）`,
      rec.outputHead.trim().length > 0 && /error|warning/i.test(rec.outputHead),
      `实际 output=${rec.outputHead.slice(0, 180)}`);
  }

  /* A4：ok=false 时不得出现任何「通过」语义 */
  A.ok(`未完成逃逸 / ${c.name}：ok=false ⇒ 不得出现 level.passed=true`,
    !(b.ok === false && b.level?.passed === true),
    `实际 ok=${b.ok} level=${JSON.stringify(b.level)}`);

  /* A5（单一事实源，与请求路径无关）：goal 必须与**本次响应自己的诊断文本**一致
     —— 即 goal 确实由 parseGoal(raw) 推出（round-02 的修复口径：judge 与 review 同源）。 */
  const rawText = String(b.raw ?? b.output ?? '');
  const rawTruncated = rawText.length >= 4000;   /* formatOutput 会截断到 4000 字符，截断时不做此判定 */
  if (!rawTruncated) {
    const expectSorry = /declaration uses [`'"]sorry[`'"]/.test(rawText);
    const expectOpen = /unsolved goals/.test(rawText);
    A.ok(`未完成逃逸 / ${c.name}：goal 必须与本次响应的诊断文本同源一致（parseGoal 口径）`,
      g?.hasSorry === expectSorry && g?.hasOpenGoals === expectOpen,
      `goal=${JSON.stringify(g)} vs 文本推导 sorry=${expectSorry} openGoals=${expectOpen}；raw=${rawText.slice(0, 160)}`);
  }

  /* A6（自由模式专属）：judge 与 review 编译**同一份源码**时，goal 必须逐字一致 */
  if (c.req.code) {
    const rv = await post('/api/review', { code: c.req.code });
    A.ok(`未完成逃逸 / ${c.name}：judge 与 review 的 goal 必须逐字一致（同源同码）`,
      JSON.stringify(g ?? null) === JSON.stringify(rv.body?.goal ?? null),
      `judge goal=${JSON.stringify(g)} / review goal=${JSON.stringify(rv.body?.goal)}`);
    rec.reviewGoal = rv.body?.goal ?? null;
  }
}

/* =====================================================================
 * 对照：合法代码必须判通过（防止「一律判失败」的假绿）
 * ===================================================================== */
{
  const r = await post('/api/judge', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' });
  A.ok('对照 / 合法代码：必须判通过（ok=true）',
    r.status === 200 && r.body?.ok === true,
    `实际 status=${r.status} ok=${r.body?.ok} out=${String(r.body?.output || '').slice(0, 120)}`);
  A.ok('对照 / 合法代码：goal.hasSorry 必须为 false',
    r.body?.goal?.hasSorry === false,
    `实际 goal=${JSON.stringify(r.body?.goal)}`);
  matrix.push({ id: 'control-valid', path: '对照', name: '合法代码', httpStatus: r.status, ok: r.body?.ok ?? null, goal: r.body?.goal ?? null, responseKeys: r.keys });
}

/* =====================================================================
 * 证据
 * ===================================================================== */
const evPath = dumpEvidence('qa-formal-r3-incomplete-escape.json', {
  lane: 'formal', script: 'qa-formal-r3-incomplete-escape.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  criterion: 'M-01（round-03）：六条逃逸路径 ok 均 false，且响应带可判定的「未完成」字段 goal',
  matrix,
});
console.log(`[qa-formal-r3-incomplete-escape] 证据：${evPath}`);
A.finish();
