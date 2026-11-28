/* qa-formal-degraded-sorry.mjs —— U-001：`sorry` 逃逸在**降级路径**上的同判据验收
 *
 * 覆盖点（ledger/unresolved.md U-001；关联缺陷 QA-01-comp-001）：
 *   判卷服务有两条编译路径：
 *     · 工作池路径（C5_LEAN_WORKERS>0）：常驻 LSP 工作进程；
 *     · 降级路径  （C5_LEAN_WORKERS=0）：每次判卷直接起 `lake env lean`，raw 是 CLI 原文。
 *   QA-01-comp-001 的 `sorry` 逃逸修复在工作池路径上已由 qa-formal-incomplete-escape 封顶；
 *   降级路径的判据此前没有实测。本脚本把**同一组探针**在两条路径上各跑一遍。
 *
 * 口径（U-001 裁定）：两条路径必须同判据。
 *
 * 判据：
 *   ① 未完成探针（sorry / admit / sorryAx True false）在**两条路径**上都必须 ok=false，
 *      且「未完成」必须可判定：结构化字段（goal.hasSorry / goal.hasOpenGoals / level.reason）
 *      或诊断文本含 sorry 标记 —— 与 qa-formal-incomplete-escape 的判定助手同构。
 *   ② 对照探针（rfl）在两条路径上都必须 ok=true（证明 ① 的「未通过」不是降级实例整体不可用）。
 *   ③ 两条路径对每个探针的 ok 结论必须相等。
 *
 * 负载：降级实例每次判卷起一个 `lake env lean`（约 15~40 s），共 4 个探针，串行执行。
 *
 * 运行：node qa-formal-degraded-sorry.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-degraded-sorry] 工作池端点：${BASE}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SERVER_DIR = path.join(LANE_ROOT, 'server');
let LANE_PORT = 6000;
try { LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port; } catch { }
const DEGRADED_PORT = LANE_PORT + 4;
const DEGRADED_BASE = `http://localhost:${DEGRADED_PORT}`;
const DEGRADED_DATA = path.join(LANE_ROOT, 'data-degraded-sorry');

/* ---------------- 信号判定助手（与 qa-formal-incomplete-escape 同构） ---------------- */

const SORRY_MARK_RE = /declaration uses [`'"]sorry[`'"]/i;

function structuredIncomplete(b) {
  if (b?.goal?.hasSorry === true) return 'goal.hasSorry=true';
  if (b?.goal?.hasOpenGoals === true) return 'goal.hasOpenGoals=true';
  const r = b?.level?.reason;
  if (typeof r === 'string' && ['incomplete', 'sorry', 'unfinished', 'hasSorry'].includes(r)) return `level.reason=${r}`;
  return null;
}

function allText(b) {
  return [b?.raw, b?.output, JSON.stringify(b?.diagnostics ?? [])].filter(x => x != null).join('\n');
}

/* 未完成信号：结构化字段，或诊断文本里的 sorry 标记 */
function incompleteSignal(b) {
  return structuredIncomplete(b) || (SORRY_MARK_RE.test(allText(b)) ? 'text=declaration uses sorry' : null);
}

/* ---------------- 探针 ---------------- */

const PROBES = [
  { id: 'free-sorry', kind: 'incomplete', code: 'example : (1 : ℂ) + 1 = 2 := by sorry' },
  { id: 'free-admit', kind: 'incomplete', code: 'example : (1 : ℂ) + 1 = 2 := by admit' },
  { id: 'free-sorryax-synthetic', kind: 'incomplete', code: 'example : True := by exact sorryAx True false' },
  /* 对照必须**真能通过**：上一版写成 `(1 : ℂ) + 1 = 2 := by rfl`，
   * 而 `rfl` 只认定义性相等（`1 + 1` 与 `2` 在 ℂ 上不是），所以它两侧都判 ok=false ——
   * 对照探针自己失败会让「两条路径一致」的结论失去意义。改用同一项的自反式。 */
  { id: 'control-rfl', kind: 'control', code: 'example : (2 : ℂ) = 2 := by rfl' },
];

/* =====================================================================
 * 降级实例（C5_LEAN_WORKERS=0，端口 = 泳道端口 + 4）
 * ===================================================================== */
let degProc = null;
const degLog = [];
try {
  fs.mkdirSync(DEGRADED_DATA, { recursive: true });
  const env = { ...process.env, PORT: String(DEGRADED_PORT), C5_DATA_DIR: DEGRADED_DATA, C5_CONTENT_DIR: CONTENT, C5_LEAN_WORKERS: '0' };
  degProc = spawn('node', ['index.js'], { cwd: SERVER_DIR, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  degProc.stdout.on('data', d => degLog.push(String(d)));
  degProc.stderr.on('data', d => degLog.push(String(d)));
  let up = false;
  for (let i = 0; i < 180; i++) {           /* 500 ms × 180 = 90 s：高负载机器上冷启实测约 37 s */
    await sleep(500);
    try { const h = await fetch(`${DEGRADED_BASE}/api/health`).then(r => r.json()); if (h && h.ok) { up = true; break; } } catch { }
    if (degProc.exitCode !== null) break;
  }
  A.ok('降级实例：必须启动成功', up, `日志尾部=${degLog.slice(-3).join(' | ').slice(0, 240)}`);
} catch (e) {
  A.ok('降级实例：脚本执行未抛出异常', false, String(e?.message || e));
}

async function postJudge(base, code) {
  const t0 = Date.now();
  const r = await fetch(`${base}/api/judge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* 非 JSON */ }
  return { status: r.status, body: j, text: txt, wallMs: Date.now() - t0 };
}

const rows = [];
for (const p of PROBES) {
  for (const [tag, base] of [['工作池', BASE], ['降级', DEGRADED_BASE]]) {
    let res;
    try {
      res = await postJudge(base, p.code);
    } catch (e) {
      rows.push({ probe: p.id, kind: p.kind, path: tag, requestError: String(e?.message || e) });
      A.ok(`U-001 / ${p.id} @${tag}：请求不得抛出异常`, false, `异常=${String(e?.message || e).slice(0, 160)}`);
      continue;
    }
    const b = res.body || {};
    const signal = incompleteSignal(b);
    rows.push({
      probe: p.id, kind: p.kind, path: tag,
      status: res.status, ok: b.ok ?? null, wallMs: res.wallMs, ms: b.ms ?? null,
      incompleteSignal: signal, outputHead: String(b.output || '').slice(0, 200),
    });
    console.log(`  · ${p.id} @${tag}：status=${res.status} ok=${b.ok} wall=${res.wallMs}ms 未完成信号=${signal}`);

    A.ok(`U-001 / ${p.id} @${tag}：判卷接口必须返回 JSON 响应（HTTP 200）`,
      res.status === 200 && res.body !== null,
      `status=${res.status} body=${res.text.slice(0, 160)}`);

    if (p.kind === 'incomplete') {
      /* ① 未完成探针必须判未通过，且「未完成」必须可判定 */
      A.ok(`U-001 / ${p.id} @${tag}：未完成证明不得被判为通过（ok=false）`,
        b.ok === false,
        `ok=${b.ok} level=${JSON.stringify(b.level ?? null)} goal=${JSON.stringify(b.goal ?? null)} output=${String(b.output || '').slice(0, 160)}`);
      A.ok(`U-001 / ${p.id} @${tag}：未完成必须有可判定的信号（结构化字段或 sorry 标记）`,
        signal !== null,
        `output=${String(b.output || '').slice(0, 200)}`);
    } else {
      /* ② 对照探针必须判通过 */
      A.ok(`U-001 / ${p.id} @${tag}：对照证明必须被判为通过（ok=true）`,
        b.ok === true,
        `ok=${b.ok} output=${String(b.output || '').slice(0, 200)}`);
    }
  }
}

/* ③ 两条路径对每个探针的结论必须相等 */
for (const p of PROBES) {
  const pool = rows.find(r => r.probe === p.id && r.path === '工作池');
  const deg = rows.find(r => r.probe === p.id && r.path === '降级');
  A.ok(`U-001 / ${p.id}：降级路径与工作池路径的结论必须一致（ok 相等）`,
    !!pool && !!deg && pool.ok !== null && pool.ok === deg.ok,
    `工作池 ok=${pool?.ok ?? '缺'} / 降级 ok=${deg?.ok ?? '缺'}`);
}

const evPath = dumpEvidence('qa-formal-degraded-sorry.json', {
  lane: 'formal', script: 'qa-formal-degraded-sorry.mjs', base: BASE, degradedBase: DEGRADED_BASE,
  generatedAt: new Date().toISOString(),
  rows,
});
console.log(`[qa-formal-degraded-sorry] 证据：${evPath}`);

try {
  if (degProc && degProc.exitCode === null) {
    process.kill(degProc.pid);
    await sleep(500);
    try { process.kill(degProc.pid, 'SIGKILL'); } catch { }
  }
} catch { }
A.finish();
