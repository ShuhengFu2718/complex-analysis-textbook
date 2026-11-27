/* qa-formal-diag-subtypes.mjs —— M-06：`error(子类型)` 诊断的完整覆盖
 *
 * 覆盖点（ideas.md round-02 ○ M-06）：
 *   Lean 4.34 的 error(子类型) 诊断，在**工作池路径**（lean --server）与**降级路径**
 *   （lake env lean 串行）下逐条一致。
 *
 * 背景（round-01 QA-01-formal-007）：
 *   旧 DIAG_RE 只认 `file.lean:L:C: error: msg`，不认 Lean 4.34 CLI 的
 *   `file.lean:L:C: error(lean.unknownIdentifier): msg` ⇒ 降级路径诊断被整体丢弃。
 *   修复后 DIAG_RE 允许子类型；本脚本把「子类型诊断在两条路径上一致」钉成断言。
 *
 * 方法：
 *   ① 降级实例的响应 output 就是 CLI 原文（降级路径 raw = CLI stdout），
 *      故可直接从降级响应中**发现**该用例的 error(子类型) 标记，无需再单独跑一次 CLI；
 *   ② 同一用例分别打到工作池实例与降级实例的 /api/review，比对结构化 diagnostics；
 *   ③ 扫描本机 Lean 工具链源码，抽出 Lean 4.34 登记的全部 `lean.*` 错误码，
 *      作为「子类型全集」基线，报告本次探测的覆盖率。
 *
 * 降级实例：C5_LEAN_WORKERS=0（**不开第二个 Lean 工作池**），端口 = 泳道端口 + 4。
 *
 * 运行：node qa-formal-diag-subtypes.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-diag-subtypes] 端点：${BASE}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SERVER_DIR = path.join(LANE_ROOT, 'server');

/* ---- 泳道端口 → 辅助实例端口（不硬编码） ---- */
let LANE_PORT = 6000;
try {
  LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port;
} catch { /* 保持默认 */ }
const DEGRADED_PORT = LANE_PORT + 4;
const DEGRADED_BASE = `http://localhost:${DEGRADED_PORT}`;
const DEGRADED_DATA = path.join(LANE_ROOT, 'data-degraded');
console.log(`  降级实例端口：${DEGRADED_PORT}（泳道端口 ${LANE_PORT} + 4）`);

/* =====================================================================
 * 探测用例：每条尽量触发一类不同的 Lean 错误
 * ===================================================================== */
const PROBES = [
  { id: 'unknown-identifier', name: '未知标识符', code: 'example : True := by exact __no_such_ident__' },
  { id: 'unknown-constant', name: '未知常量/字段', code: 'example : True := by exact Nat.noSuchFieldXyz' },
  { id: 'unknown-namespace', name: '未知命名空间', code: 'example : True := by exact NoSuchNamespaceXyz.foo' },
  { id: 'type-mismatch', name: '类型不匹配', code: 'example : True := by exact (1 : Nat)' },
  { id: 'type-mismatch-complex', name: '类型不匹配（ℂ/ℕ）', code: 'example : (1 : ℂ) = 2 := by norm_num' },
  { id: 'invalid-syntax', name: '语法错误', code: 'example : True := by ((( ' },
  { id: 'duplicate-decl', name: '重复声明', code: 'theorem qaDupDeclXyz : True := trivial\ntheorem qaDupDeclXyz : True := trivial' },
  { id: 'function-expected', name: '函数位置放了非函数', code: 'example : True := by exact (1 2)' },
  { id: 'too-many-args', name: '实参过多', code: 'example : True := by exact (Nat.succ 1 2)' },
  { id: 'unknown-option', name: '未知 set_option', code: 'set_option noSuchOptionXyz true\nexample : True := by trivial' },
  { id: 'invalid-option-value', name: 'set_option 取值类型错', code: 'set_option maxHeartbeats "abc"\nexample : True := by trivial' },
  { id: 'unknown-module', name: '未知模块 import', code: 'import NoSuchModuleXyz\nexample : True := by trivial' },
  { id: 'invalid-projection', name: '非法投影', code: 'example : (1 : ℂ).noSuchFieldXyz : ℂ := 1' },
  { id: 'wrong-type-args', name: '类型实参个数错', code: 'example : List := by exact []' },
  { id: 'tactic-failure', name: 'tactic 失败', code: 'example : (1 : ℕ) = 2 := by trivial' },
  { id: 'apply-type-mismatch', name: 'apply 目标类型不匹配', code: 'example : True := by exact (Nat.succ "x")' },
  /* 以下四条用于触发更多**带子类型**的 Lean 错误（Lean 4.34 只给部分错误打 lean.* 标签） */
  { id: 'synth-instance-failed', name: '类型类实例合成失败', code: 'example : Fintype ℂ := by infer_instance' },
  { id: 'redundant-match-alt', name: '冗余 match 分支', code: 'example : Nat → Nat := fun x => match x with | 0 => 0 | _ => 1 | _ => 2' },
  { id: 'induction-no-alts', name: 'induction 无可用分支', code: 'example : True := by induction 1' },
  { id: 'invalid-dotted-ident', name: '非法点号标识', code: 'example : True := by exact Nat.succ.noSuchProj' },
];

/* ---- 辅助：Lean 工具链的错误码全集（扫描工具链源码） ---- */
function leanToolchainRoot() {
  const p = String(process.env.PATH || '').split(path.delimiter);
  for (const dir of p) {
    if (!dir) continue;
    const exe = path.join(dir, 'lean.exe');
    if (fs.existsSync(exe)) return path.resolve(dir, '..');
  }
  const r = spawnSync('where.exe', ['lean.exe'], { encoding: 'utf8', windowsHide: true });
  const first = String(r.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0];
  return first ? path.resolve(path.dirname(first), '..') : null;
}
function toolchainErrorCodes() {
  const root = leanToolchainRoot();
  if (!root) return { root: null, codes: [], scanned: 0 };
  const srcRoot = path.join(root, 'src', 'lean');
  if (!fs.existsSync(srcRoot)) return { root, codes: [], scanned: 0 };
  const codes = new Set();
  let scanned = 0;
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { walk(f); continue; }
      if (!e.name.endsWith('.lean')) continue;
      scanned++;
      const txt = fs.readFileSync(f, 'utf8');
      /* Lean 4.34 的错误码以名字常量出现：`lean.xxx` / register_error_explanation lean.xxx */
      for (const m of txt.matchAll(/\blean\.[a-z][a-zA-Z0-9_.]*/g)) codes.add(m[0]);
    }
  };
  try { walk(srcRoot); } catch { /* ignore */ }
  return { root, codes: [...codes].sort(), scanned };
}

/* =====================================================================
 * 降级实例（C5_LEAN_WORKERS=0 ⇒ 不启动任何 Lean 工作进程）
 * ===================================================================== */
let degradedProc = null;
const degradedLog = [];
try {
  fs.mkdirSync(DEGRADED_DATA, { recursive: true });
  const env = {
    ...process.env,
    PORT: String(DEGRADED_PORT),
    C5_DATA_DIR: DEGRADED_DATA,
    C5_CONTENT_DIR: CONTENT,
    C5_LEAN_WORKERS: '0',
  };
  degradedProc = spawn('node', ['index.js'], { cwd: SERVER_DIR, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  degradedProc.stdout.on('data', d => degradedLog.push(String(d)));
  degradedProc.stderr.on('data', d => degradedLog.push(String(d)));
  let up = false;
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try {
      const h = await fetch(`${DEGRADED_BASE}/api/health`).then(r => r.json());
      if (h && h.ok) { up = true; break; }
    } catch { /* 未就绪 */ }
    if (degradedProc.exitCode !== null) break;
  }
  A.ok('降级实例：必须启动成功', up, `日志尾部=${degradedLog.slice(-3).join(' | ').slice(0, 240)}`);
  if (up) {
    const h = await fetch(`${DEGRADED_BASE}/api/health`).then(r => r.json());
    A.ok('降级实例：compiler.mode 必须是 legacy（未开工作池）', h.compiler?.mode === 'legacy',
      `实际 mode=${h.compiler?.mode}`);
    A.ok('降级实例：不得启动任何 Lean 工作进程', (h.compiler?.workers || []).length === 0,
      `实际 workers=${JSON.stringify(h.compiler?.workers)}`);
  }
} catch (e) {
  A.ok('降级实例：脚本执行未抛出异常', false, String(e?.message || e));
}

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function reviewAt(base, code, hdr = HDR) {
  const t0 = Date.now();
  const r = await fetch(`${base}/api/review`, { method: 'POST', headers: hdr, body: JSON.stringify({ code }) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
}

/* 子类型标记：Lean 4.34 CLI 形式 `error(lean.xxx):` / `warning(lean.xxx):` */
const SUBTYPE_RE = /\b(error|warning|information)\((lean\.[A-Za-z0-9_.]+)\)\s*:/g;
function subtypesOf(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(SUBTYPE_RE)) out.add(m[2]);
  return [...out];
}
/* 结构化诊断的归一化（level@line:col:message） */
const norm = ds => [...new Set((ds || []).map(d => `${d.level}@${d.line}:${d.column}:${d.message}`))].sort();

/* =====================================================================
 * 逐条用例对拍
 * ===================================================================== */
const rows = [];
const discovered = new Set();

for (const p of PROBES) {
  const pool = await reviewAt(BASE, p.code);
  const deg = await reviewAt(DEGRADED_BASE, p.code);
  const pDiag = pool.body?.diagnostics ?? null;
  const dDiag = deg.body?.diagnostics ?? null;
  const dSub = subtypesOf(deg.body?.output);
  const pSub = subtypesOf(pool.body?.output);
  for (const s of dSub) discovered.add(s);

  const row = {
    id: p.id, name: p.name, code: p.code,
    pool: { status: pool.status, ok: pool.body?.ok ?? null, wallMs: pool.wallMs, diagnostics: pDiag, subtypes: pSub, outputHead: String(pool.body?.output || '').slice(0, 200) },
    degraded: { status: deg.status, ok: deg.body?.ok ?? null, wallMs: deg.wallMs, diagnostics: dDiag, subtypes: dSub, outputHead: String(deg.body?.output || '').slice(0, 200) },
  };
  rows.push(row);
  console.log(`  · ${p.name}（${p.id}）：pool=${pool.body?.ok}(${pool.wallMs}ms, ${(pDiag || []).length} 条) / degraded=${deg.body?.ok}(${deg.wallMs}ms, ${(dDiag || []).length} 条) 子类型=${JSON.stringify(dSub)}`);

  /* ① 降级路径必须能解析出诊断（子类型形式不得被丢弃） */
  A.ok(`子类型 / ${p.name}：降级路径必须解析出诊断（error(子类型) 形式不得被整体丢弃）`,
    Array.isArray(dDiag) && dDiag.length > 0,
    `实际 diagnostics=${JSON.stringify(dDiag)} output=${String(deg.body?.output || '').slice(0, 160)}`);

  /* ② 工作池路径必须能解析出诊断 */
  A.ok(`子类型 / ${p.name}：工作池路径必须解析出诊断`,
    Array.isArray(pDiag) && pDiag.length > 0,
    `实际 diagnostics=${JSON.stringify(pDiag)} output=${String(pool.body?.output || '').slice(0, 160)}`);

  /* ③ 两条路径的诊断逐条一致 */
  A.ok(`子类型 / ${p.name}：工作池与降级路径的诊断必须逐条一致`,
    JSON.stringify(norm(pDiag)) === JSON.stringify(norm(dDiag)),
    `pool=${JSON.stringify(norm(pDiag))} / degraded=${JSON.stringify(norm(dDiag))}`);

  /* ④ 两条路径的 ok 结论一致 */
  A.ok(`子类型 / ${p.name}：工作池与降级路径的 ok 结论必须一致`,
    pool.body?.ok === deg.body?.ok,
    `pool ok=${pool.body?.ok} / degraded ok=${deg.body?.ok}`);
}

/* =====================================================================
 * 子类型全集与覆盖率
 * ===================================================================== */
const tc = toolchainErrorCodes();
console.log(`  Lean 工具链：${tc.root || '(未找到)'}；登记的 lean.* 名字 ${tc.codes.length} 个（扫描 ${tc.scanned} 个源文件）`);
console.log(`  本次探测发现的子类型：${[...discovered].sort().join(', ') || '(无)'}`);
const covered = tc.codes.filter(c => discovered.has(c));
/* 两条路径都解析出诊断的用例数（= 有效覆盖的错误种类数） */
const bothDiag = rows.filter(r => (r.pool.diagnostics || []).length > 0 && (r.degraded.diagnostics || []).length > 0).length;

A.ok('子类型覆盖：有效覆盖的错误种类必须 ≥ 12（两条路径都解析出诊断的用例数）',
  bothDiag >= 12,
  `实际 ${bothDiag} 个（探测 ${rows.length} 条）`);
A.ok('子类型覆盖：必须至少发现 1 个带 lean.* 子类型的诊断（子类型形式确实存在）',
  discovered.size >= 1,
  `实际发现 ${discovered.size} 个：${[...discovered].sort().join(', ')}`);
A.ok('子类型覆盖：必须覆盖 unknownIdentifier 子类型',
  discovered.has('lean.unknownIdentifier'),
  `实际发现：${[...discovered].sort().join(', ')}`);
A.ok('子类型覆盖：发现的子类型必须都登记在 Lean 4.34 工具链的名字表里',
  [...discovered].every(s => tc.codes.includes(s)),
  `未登记的子类型：${[...discovered].filter(s => !tc.codes.includes(s)).join(', ')}`);

const evPath = dumpEvidence('qa-formal-diag-subtypes.json', {
  lane: 'formal', script: 'qa-formal-diag-subtypes.mjs', base: BASE, degradedBase: DEGRADED_BASE,
  generatedAt: new Date().toISOString(),
  discoveredSubtypes: [...discovered].sort(),
  toolchain: { root: tc.root, codeCount: tc.codes.length, scannedFiles: tc.scanned, codes: tc.codes },
  coverage: { covered: covered.length, total: tc.codes.length, ratio: tc.codes.length ? covered.length / tc.codes.length : 0, probes: rows.length, bothDiag },
  rows,
});
console.log(`[qa-formal-diag-subtypes] 证据：${evPath}`);

/* 收尾：关闭降级实例 */
try {
  if (degradedProc && degradedProc.exitCode === null) {
    process.kill(degradedProc.pid);
    await sleep(500);
    try { process.kill(degradedProc.pid, 'SIGKILL'); } catch { /* ignore */ }
  }
} catch { /* ignore */ }

A.finish();
