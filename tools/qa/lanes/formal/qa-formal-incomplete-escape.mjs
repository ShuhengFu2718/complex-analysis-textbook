/* qa-formal-incomplete-escape.mjs —— M-01：判卷「未完成」逃逸面全回归
 *
 * 覆盖点（ideas.md round-02 ★ M-01）：
 *   自由模式 / 关卡模式 / fills 回退 / `admit` / `sorryAx` / `set_option warningAsError`
 *   六条路径，ok 必须均为 false，且响应带可判定的「未完成」字段。
 *
 * 判据分三档（断言强度从弱到强，逐条留证）：
 *   A1（硬判据）  六条路径的 ok 均为 false（绝不能判通过）。
 *   A2（可判定）  响应必须能判定出「未完成 / 失败原因」：
 *                 ① 结构化字段（goal.hasSorry / level.reason 表明未完成），或
 *                 ② 诊断文本含 sorry/admit 标记（Lean 的 "declaration uses 'sorry'"），或
 *                 ③ 至少一条非空诊断（可定位的失败原因；用于 sorryAx 这类「公理不存在」用例）。
 *   A3（结构化，严格）响应必须带**结构化**的「未完成」字段（goal.hasSorry===true 或
 *                 level.reason ∈ {incomplete,sorry,unfinished,hasSorry}）。
 *                 —— round-01 QA-01-formal-001 的建议改法要求「/api/judge 响应补 goal」，
 *                    本脚本据此钉死该口径；若为红，说明该建议尚未落地（登记缺陷，不在此修）。
 *
 * 判据来源：只用 Lean 编译信号（无 AI 参与）。
 * 运行：node qa-formal-incomplete-escape.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-incomplete-escape] 端点：${BASE}`);

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function post(p, body, hdr = HDR) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* 非 JSON */ }
  return { status: r.status, wallMs: Date.now() - t0, body: j, keys: j ? Object.keys(j) : [], text: txt };
}

/* ---------------- 信号判定助手 ---------------- */

/* Lean 4 对 `sorry` / `admit` 只发 warning，文案恒为 "declaration uses 'sorry'" */
const SORRY_MARK_RE = /declaration uses [`'"]sorry[`'"]/i;

/* 结构化的「未完成」信号 */
function structuredIncomplete(b) {
  if (b?.goal?.hasSorry === true) return 'goal.hasSorry=true';
  if (b?.goal?.hasOpenGoals === true) return 'goal.hasOpenGoals=true';
  const r = b?.level?.reason;
  if (typeof r === 'string' && ['incomplete', 'sorry', 'unfinished', 'hasSorry'].includes(r)) return `level.reason=${r}`;
  return null;
}

/* 响应里全部可判定文本 */
function allText(b) {
  return [b?.raw, b?.output, JSON.stringify(b?.diagnostics ?? [])].filter(x => x != null).join('\n');
}

/* 非空诊断条数 */
const diagCount = b => Array.isArray(b?.diagnostics) ? b.diagnostics.length : -1;

/* =====================================================================
 * 六条「未完成」逃逸路径
 *   kind='incomplete' → 必须能判定出「未完成」（sorry/admit 语义）
 *   kind='failure'    → 必须能判定出「失败原因」（非空诊断即可；用于 sorryAx 这类公理不存在）
 * ===================================================================== */
const CASES = [
  {
    id: 'free-sorry', path: '自由模式', kind: 'incomplete',
    name: '自由模式 / sorry',
    req: { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' },
  },
  {
    id: 'level-sorry', path: '关卡模式', kind: 'incomplete',
    name: '关卡模式 / 挖空填 sorry（ch03-cauchy-rect-01 孔 1）',
    req: { stepId: 'ch03-cauchy-rect-01', fills: { '1': 'sorry' } },
  },
  {
    id: 'fallback-sorry', path: 'fills 回退（无题库步骤）', kind: 'incomplete',
    name: 'fills 回退 / 无题库步骤带 sorry',
    req: { stepId: 'ch01-field-nonzero-01', fills: { '1': 'example : True := by sorry' } },
  },
  {
    id: 'free-admit', path: 'admit', kind: 'incomplete',
    name: '自由模式 / admit',
    req: { code: 'example : (1 : ℂ) + 1 = 2 := by admit' },
  },
  {
    id: 'free-sorryax', path: 'sorryAx', kind: 'failure',
    name: '自由模式 / sorryAx（公理逃逸尝试，缺参）',
    req: { code: 'example : True := by exact sorryAx' },
  },
  {
    id: 'free-sorryax-synthetic', path: 'sorryAx', kind: 'incomplete',
    name: '自由模式 / sorryAx True false（真正的公理逃逸：synthetic=false 即 sorry）',
    req: { code: 'example : True := by exact sorryAx True false' },
  },
  {
    id: 'free-warningaserror', path: 'set_option warningAsError', kind: 'incomplete',
    name: '自由模式 / warningAsError + sorry',
    req: { code: 'set_option warningAsError true\nexample : (1 : ℂ) + 1 = 2 := by sorry' },
  },
];

const matrix = [];
for (const c of CASES) {
  const r = await post('/api/judge', c.req);
  const b = r.body || {};
  const structured = structuredIncomplete(b);
  const sorryMarked = SORRY_MARK_RE.test(allText(b));
  const dc = diagCount(b);
  const rec = {
    id: c.id, path: c.path, name: c.name, kind: c.kind,
    httpStatus: r.status, wallMs: r.wallMs, responseKeys: r.keys,
    ok: b.ok ?? null, level: b.level ?? null, goal: b.goal ?? null,
    diagnosticsCount: dc,
    structuredSignal: structured,
    sorryMarkedInText: sorryMarked,
    outputHead: String(b.output || b.error || '').slice(0, 240),
  };
  matrix.push(rec);
  console.log(`  · ${c.name} → status=${r.status} ok=${b.ok} keys=[${r.keys.join(',')}] structured=${structured || '(无)'} sorryText=${sorryMarked}`);

  /* A1（硬判据）：ok 必须为 false */
  A.ok(`未完成逃逸 / ${c.name}：ok 必须为 false（绝不能判通过）`,
    r.status === 200 && b.ok === false,
    `实际 status=${r.status} ok=${b.ok} body=${JSON.stringify(b).slice(0, 200)}`);

  /* A2（可判定）：响应必须能判定出「未完成 / 失败原因」
     注：/api/judge 不返回 diagnostics 数组（那是 /api/review 的字段），
         故「失败原因可定位」一律以响应文本（raw/output）非空且含诊断行为准。 */
  const hasDiagText = allText(b).trim().length > 0 && !/^\(无输出/.test(allText(b).trim());
  const judgeable = c.kind === 'incomplete'
    ? (structured !== null || sorryMarked)      /* 未完成语义 */
    : (structured !== null || hasDiagText);     /* 失败原因可定位（诊断文本非空） */
  A.ok(`未完成逃逸 / ${c.name}：响应必须带可判定的「未完成」信号`,
    judgeable,
    `structured=${structured || '(无)'} sorryText=${sorryMarked} diagnostics=${dc} diagText=${hasDiagText} output=${rec.outputHead.slice(0, 140)}`);

  /* A3（结构化，严格）：结构化的未完成字段 */
  if (c.kind === 'incomplete') {
    A.ok(`未完成逃逸 / ${c.name}：响应必须带结构化的「未完成」字段（goal.hasSorry / level.reason）`,
      structured !== null,
      `实际 keys=[${r.keys.join(',')}] goal=${JSON.stringify(b.goal ?? null)} level=${JSON.stringify(b.level ?? null)}`);
  }

  /* 附带的自洽性：ok=false 时不得出现 level.passed=true */
  A.ok(`未完成逃逸 / ${c.name}：ok=false ⇒ 不得出现 level.passed=true`,
    !(b.ok === false && b.level?.passed === true),
    `实际 ok=${b.ok} level=${JSON.stringify(b.level ?? null)}`);
}

/* =====================================================================
 * 补充：/api/review 侧的对照（review 已下发 goal.hasSorry）
 *   —— 用于证明「结构化未完成字段」在判卷链路上并非不可得，只是 judge 未下发
 * ===================================================================== */
{
  const rv = await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' });
  const b = rv.body || {};
  matrix.push({ id: 'review-sorry', path: '对照 /api/review', name: 'review / sorry', httpStatus: rv.status, ok: b.ok ?? null, goal: b.goal ?? null, diagnosticsCount: diagCount(b) });
  A.ok('对照 /api/review：review 响应必须带结构化的 goal.hasSorry（证明结构化信号可得）',
    b.goal?.hasSorry === true,
    `实际 goal=${JSON.stringify(b.goal ?? null)}`);
  A.ok('对照 /api/review：sorry 必须判为未完成（ok≠true）', b.ok !== true, `实际 ok=${b.ok}`);
}

/* =====================================================================
 * 证据
 * ===================================================================== */
const evPath = dumpEvidence('qa-formal-incomplete-escape.json', {
  lane: 'formal', script: 'qa-formal-incomplete-escape.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  criterion: 'M-01：六条「未完成」逃逸路径 ok 均 false，且响应带可判定的「未完成」字段',
  matrix,
});
console.log(`[qa-formal-incomplete-escape] 证据：${evPath}`);
A.finish();
