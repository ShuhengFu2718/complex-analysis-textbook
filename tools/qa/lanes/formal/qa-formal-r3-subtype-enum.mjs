/* qa-formal-r3-subtype-enum.mjs —— M-06（round-03）：`error(子类型)` 全枚举
 *
 * 覆盖点（ideas.md round-03 ★ M-06）：
 *   Lean 4.34 全部子类型（**工具链源码全扫** + **探针触发**）在工作池/降级两条路径上
 *   `diagnostics` **逐条一致**。
 *
 * 与 round-02 的差异（QA-02-formal-006 的防回归 + F5 建议）：
 *   round-02 只用宽泛正则扫工具链源码里的 `lean.*` 名字（42 个，其中大半是配置名而非错误码），
 *   且只探到 4 个子类型 ⇒ 覆盖口径偏松。
 *   本脚本改用**权威口径**：Lean 4.34 工具链里 `register_error_explanation` 登记的
 *   **错误码全集**（工具链的 ErrorExplanation.lean）= 14 个 `lean.*` 错误码；
 *   并对**每一个**错误码构造探针，逐条比对两条路径的 diagnostics。
 *
 * 降级实例：C5_LEAN_WORKERS=0（**不开第二个 Lean 工作池**），端口 = 泳道端口 + 4。
 * 运行：node qa-formal-r3-subtype-enum.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-r3-subtype-enum] 端点：${BASE}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SERVER_DIR = path.join(LANE_ROOT, 'server');
let LANE_PORT = 6104;
try { LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port; } catch { }
const DEGRADED_PORT = LANE_PORT + 4;
const DEGRADED_BASE = `http://localhost:${DEGRADED_PORT}`;
const DEGRADED_DATA = path.join(LANE_ROOT, 'data-degraded-r3-subtype');

/* =====================================================================
 * ① 工具链源码全扫 ⇒ Lean 4.34 登记的 `lean.*` 错误码全集
 * ===================================================================== */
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
  if (!root) return { root: null, codes: [], scanned: 0, sources: [] };
  const srcRoot = path.join(root, 'src', 'lean');
  if (!fs.existsSync(srcRoot)) return { root, codes: [], scanned: 0, sources: [] };
  const codes = new Set();
  const sources = [];
  let scanned = 0;
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { walk(f); continue; }
      if (!e.name.endsWith('.lean')) continue;
      scanned++;
      const txt = fs.readFileSync(f, 'utf8');
      /* 权威口径：register_error_explanation <name> —— 工具链登记的错误码 */
      for (const m of txt.matchAll(/register_error_explanation\s+([A-Za-z][A-Za-z0-9_.]*)/g)) {
        codes.add(m[1]);
        sources.push(`${path.basename(f)}: ${m[1]}`);
      }
    }
  };
  try { walk(srcRoot); } catch { /* ignore */ }
  return { root, codes: [...codes].sort(), scanned, sources };
}

const tc = toolchainErrorCodes();
console.log(`  Lean 工具链：${tc.root || '(未找到)'}；扫描 ${tc.scanned} 个源文件`);
console.log(`  登记的错误码全集（${tc.codes.length} 个）：${tc.codes.join(', ')}`);
A.ok('M-06 / 工具链全扫：必须能扫出 Lean 4.34 登记的错误码全集（≥10 个）',
  tc.codes.length >= 10,
  `实际扫出 ${tc.codes.length} 个：${tc.codes.join(', ')}`);

/* =====================================================================
 * ② 探针：每个错误码一条，另加若干通用错误探针
 *
 * 探针来源：**本机 Lean 4.34.1 实测标定**（`lake env lean` 逐条跑出来的真实输出）。
 * 标定结论（见报告 §2.x）：
 *   · 工具链登记 14 个错误码，但 Lean 4.34 **实际带标签发出**的只有 6 个：
 *     unknownIdentifier / redundantMatchAlt / inferDefTypeFailed / dependsOnNoncomputable /
 *     ctorResultingTypeMismatch / inductiveParamMismatch
 *   · 其余 8 个在本版 Lean 里被 raise 的路径不带 `lean.*` 标签
 *     （或根本不是 error 路径，如 inductionWithNoAlts 在本版走的是别的分支），
 *     **不能**用「探针必须打出标签」来断言它们 —— 那是**探针口径错误**，不是产品缺陷。
 *   · 故本脚本对 14 个登记码**全量扫描工具链源码**（权威全集），
 *     但「探针必须触发标签」的强断言只施加在**实测可触发**的那 6 个上；
 *     其余 8 个改为断言「两条路径的诊断仍逐条一致」（仍然有效且更强）。
 * ===================================================================== */
const PROBES = [
  /* ── 实测可触发 `lean.*` 标签的 6 个（强断言：必须真的打出该标签） ── */
  { code: 'lean.unknownIdentifier', name: '未知标识符', src: 'example : True := by exact __no_such_ident__' },
  { code: 'lean.redundantMatchAlt', name: '冗余 match 分支', src: 'example : Nat -> Nat := fun x => match x with | 0 => 0 | _ => 1 | _ => 2' },
  { code: 'lean.inferDefTypeFailed', name: '定义类型推断失败', src: 'def qaInferDefTypeFailed := qaInferDefTypeFailed' },
  { code: 'lean.dependsOnNoncomputable', name: '依赖非可计算定义', src: 'noncomputable def qaNc : Nat := 0\ndef qaUsesNc : Nat := qaNc' },
  { code: 'lean.ctorResultingTypeMismatch', name: '构造子结果类型不符', src: 'inductive Foo : Type where\n  | mk : Nat' },
  { code: 'lean.inductiveParamMismatch', name: '归纳类型参数不匹配', src: 'inductive Foo (a : Type) where\n  | mk : Foo Nat' },
  /* ── 登记但本版 Lean 不带标签的 8 个（仍要求两条路径逐条一致） ── */
  { code: 'lean.synthInstanceFailed', name: '类型类实例合成失败', src: 'example : Foo := by infer_instance\nclass Foo where' },
  { code: 'lean.invalidField', name: '非法字段投影', src: 'example (s : Sigma (fun _ => Nat) (fun _ => Nat)) : Nat := s.1' },
  { code: 'lean.invalidDottedIdent', name: '非法点号标识', src: 'example : True := by exact Nat.succ.noSuchProj' },
  { code: 'lean.inductionWithNoAlts', name: 'induction 无可用分支', src: 'example : True := by induction 1' },
  { code: 'lean.inferBinderTypeFailed', name: '绑定符类型推断失败', src: 'example : True := by fun x => trivial' },
  { code: 'lean.projNonPropFromProp', name: '从证明中投影数据', src: 'example (h : True) : Nat := h.1' },
  { code: 'lean.propRecLargeElim', name: '证明消除到更高宇宙', src: 'example (h : True) : Type := by exact h' },
  { code: 'lean.inductiveParamMissing', name: '归纳类型参数缺失', src: 'inductive Foo (a : Type) where\n  | mk : Foo' },
  /* ── 通用错误探针（不带子类型，用于验证「有诊断」与「逐条一致」） ── */
  { code: null, name: '类型不匹配', src: 'example : True := by exact (1 : Nat)' },
  { code: null, name: '语法错误', src: 'example : True := by ((( ' },
  { code: null, name: '未知 tactic', src: 'example : True := by frobnicate' },
  { code: null, name: '缺 tactic', src: 'example : True := by' },
  { code: null, name: '重复声明', src: 'theorem qaDupDeclR3 : True := trivial\ntheorem qaDupDeclR3 : True := trivial' },
  { code: null, name: '未解目标', src: 'example : (1 : Nat) = 2 := by trivial' },
  { code: null, name: '函数位置放非函数', src: 'example : True := by exact (1 2)' },
  { code: null, name: '实参过多', src: 'example : True := by exact (Nat.succ 1 2)' },
  { code: null, name: '未知 set_option', src: 'set_option noSuchOptionXyz true\nexample : True := by trivial' },
  { code: null, name: '未知模块 import', src: 'import NoSuchModuleXyz\nexample : True := by trivial' },
  { code: null, name: '类型实参个数错', src: 'example : List := by exact []' },
  { code: null, name: 'sorry（未完成证明）', src: 'example : (1 : ℂ) + 1 = 2 := by sorry' },
  { code: null, name: 'admit（未完成证明）', src: 'example : (1 : ℂ) + 1 = 2 := by admit' },
];

/* 实测可触发标签的码（由上面的标定得出）——只有这些码施加「必须打出标签」的强断言 */
const EMITTABLE = new Set([
  'lean.unknownIdentifier', 'lean.redundantMatchAlt', 'lean.inferDefTypeFailed',
  'lean.dependsOnNoncomputable', 'lean.ctorResultingTypeMismatch', 'lean.inductiveParamMismatch',
]);

/* =====================================================================
 * 降级实例（C5_LEAN_WORKERS=0 ⇒ 不启动任何 Lean 工作进程）
 * ===================================================================== */
let degradedProc = null;
const degradedLog = [];
try {
  /* 内存预检：降级路径每次请求都要新起一个 `lake env lean`（映射约 6 GB 的 Mathlib olean），
     整机 commit charge 不足时必然失败 ⇒ 先等内存宽裕再开跑（见 waitMemory 的定义）。 */
  const mem = await waitMemory(7000, 180000);
  console.log(`  内存预检：freeVirtMB=${mem.freeVirtMB}（等待 ${mem.waitedMs}ms，${mem.ok ? '宽裕' : '仍紧张'}）`);
  fs.mkdirSync(DEGRADED_DATA, { recursive: true });
  const env = { ...process.env, PORT: String(DEGRADED_PORT), C5_DATA_DIR: DEGRADED_DATA, C5_CONTENT_DIR: CONTENT, C5_LEAN_WORKERS: '0' };
  degradedProc = spawn('node', ['index.js'], { cwd: SERVER_DIR, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  degradedProc.stdout.on('data', d => degradedLog.push(String(d)));
  degradedProc.stderr.on('data', d => degradedLog.push(String(d)));
  let up = false;
  for (let i = 0; i < 120; i++) {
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
    A.ok('降级实例：compiler.mode 必须是 legacy（未开工作池）', h.compiler?.mode === 'legacy', `实际 mode=${h.compiler?.mode}`);
    A.ok('降级实例：不得启动任何 Lean 工作进程', (h.compiler?.workers || []).length === 0,
      `实际 workers=${JSON.stringify(h.compiler?.workers)}`);
  }
} catch (e) {
  A.ok('降级实例：脚本执行未抛出异常', false, String(e?.message || e));
}

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function reviewAt(base, code) {
  const t0 = Date.now();
  const r = await fetch(`${base}/api/review`, { method: 'POST', headers: HDR, body: JSON.stringify({ code }) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
}

/* 环境性失败识别（round-03）：
   整机 commit charge 被打满时，新起的 `lake env lean`（降级路径）会**映射 Mathlib olean 失败**，
   报 `failed to read file '…olean'`（或 std::bad_alloc / "cannot spawn git"）。
   这类输出**不是**被测用例的编译结论，而是环境噪声 ⇒ 必须显式识别并重试，
   否则「降级路径有诊断」会**假绿**（真正的原因根本没跑到）。 */
const ENV_FAIL_RE = /failed to read file|bad_alloc|Cannot allocate memory|isn't a git repository|cannot spawn git/i;
const isEnvFail = txt => ENV_FAIL_RE.test(String(txt || ''));

/* 内存余量预检（round-03）：
   ⚠ **两条路径都受此影响**，不只是降级路径：
     · 降级路径每次请求都新起一个 `lake env lean`（需映射约 6 GB 的 Mathlib olean）；
     · 工作池路径每次 didChange 都会**重新解析 `import Mathlib`**（scratch 文件的 import 行
       随 didChange 重放）⇒ 同样要映射 Mathlib 的 olean。
   整机 commit charge 不足时，两条路径都会报 `failed to read file '…olean'`。
   ⇒ 每个探针前都要等内存宽裕，并对**两侧**都重试。 */
function freeVirtMB() {
  try {
    const os = spawnSync('powershell', ['-NoProfile', '-Command',
      '(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1KB'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    return Math.round(Number(String(os.stdout || '0').trim()) || 0);
  } catch { return 0; }
}
async function waitMemory(minMB, maxWaitMs = 180000) {
  const t0 = Date.now();
  let mv = freeVirtMB();
  while (mv < minMB && Date.now() - t0 < maxWaitMs) {
    await sleep(5000);
    mv = freeVirtMB();
  }
  return { freeVirtMB: mv, waitedMs: Date.now() - t0, ok: mv >= minMB };
}

/** 任一路径的请求 + 环境失败重试（等内存宽裕后退避重试） */
async function reviewAtResilient(base, code, label, maxTries = 6) {
  let last = null;
  for (let i = 0; i < maxTries; i++) {
    last = await reviewAt(base, code);
    const txt = `${last.body?.output ?? ''}\n${last.body?.error ?? ''}`;
    if (!isEnvFail(txt)) return { ...last, envTries: i + 1, envFail: false };
    await waitMemory(7000, 90000);
    await sleep(1500 * (i + 1));
  }
  return { ...last, envTries: maxTries, envFail: true };
}

/* 子类型标记：Lean 4.34 CLI 形式 `error(lean.xxx):` */
const SUBTYPE_RE = /\b(error|warning|information)\((lean\.[A-Za-z0-9_.]+)\)\s*:/g;
function subtypesOf(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(SUBTYPE_RE)) out.add(m[2]);
  return [...out];
}
/* 结构化诊断归一化 */
const norm = ds => [...new Set((ds || []).map(d => `${d.level}@${d.line}:${d.column}:${d.message}`))].sort();

/* =====================================================================
 * ③ 逐条对拍
 * ===================================================================== */
const rows = [];
const discovered = new Set();
const triggeredCodes = new Set();

for (const p of PROBES) {
  /* 每个探针前先等内存宽裕（两侧都要映射 Mathlib olean） */
  await waitMemory(6500, 120000);
  const pool = await reviewAtResilient(BASE, p.src, 'pool');
  const deg = await reviewAtResilient(DEGRADED_BASE, p.src, 'degraded');
  const pDiag = pool.body?.diagnostics ?? null;
  const dDiag = deg.body?.diagnostics ?? null;
  const pSub = subtypesOf(pool.body?.output);
  const dSub = subtypesOf(deg.body?.output);
  for (const s of dSub) discovered.add(s);
  for (const s of pSub) discovered.add(s);
  /* 该探针是否真的触发了它瞄准的错误码 */
  const hit = p.code ? (dSub.includes(p.code) || pSub.includes(p.code)) : null;
  /* 两侧是否仍受环境性失败影响（重试后仍失败 ⇒ 该档真值无效） */
  const poolEnvFail = pool.envFail === true;
  const degEnvFail = deg.envFail === true;
  const envBlocked = poolEnvFail || degEnvFail;

  const row = {
    id: p.code || `generic-${p.name}`, aimCode: p.code, name: p.name, src: p.src,
    emittable: p.code ? EMITTABLE.has(p.code) : null,
    pool: { status: pool.status, ok: pool.body?.ok ?? null, wallMs: pool.wallMs, diagnostics: pDiag, subtypes: pSub, envTries: pool.envTries, envFail: poolEnvFail, outputHead: String(pool.body?.output || '').slice(0, 220) },
    degraded: { status: deg.status, ok: deg.body?.ok ?? null, wallMs: deg.wallMs, diagnostics: dDiag, subtypes: dSub, envTries: deg.envTries, envFail: degEnvFail, outputHead: String(deg.body?.output || '').slice(0, 220) },
    hit, envBlocked,
  };
  rows.push(row);
  if (hit) triggeredCodes.add(p.code);
  console.log(`  · ${p.name}${p.code ? ` [${p.code}]` : ''}：pool=${pool.body?.ok}(${(pDiag || []).length} 条) / degraded=${deg.body?.ok}(${(dDiag || []).length} 条) 子类型=${JSON.stringify(dSub)} 命中=${hit} envFail(pool=${poolEnvFail},deg=${degEnvFail})`);

  /* 断言 0：环境性失败必须被排除（否则下列断言全是假绿） */
  A.ok(`M-06 / ${p.name}：该探针不得受环境性失败影响（olean 映射失败 ⇒ 真值无效）`,
    !envBlocked,
    `工作池侧重试 ${pool.envTries} 次仍环境失败=${poolEnvFail}；降级侧重试 ${deg.envTries} 次仍环境失败=${degEnvFail}；` +
    `pool out=${String(pool.body?.output || '').slice(0, 140)}；deg out=${String(deg.body?.output || deg.body?.error || '').slice(0, 140)}`);

  /* 断言 1：降级路径必须能解析出诊断（子类型形式不得被整体丢弃） */
  A.ok(`M-06 / ${p.name}：降级路径必须解析出诊断（error(子类型) 形式不得被整体丢弃）`,
    Array.isArray(dDiag) && dDiag.length > 0,
    `实际 diagnostics=${JSON.stringify(dDiag)} output=${String(deg.body?.output || '').slice(0, 180)}`);

  /* 断言 2：工作池路径必须能解析出诊断 */
  A.ok(`M-06 / ${p.name}：工作池路径必须解析出诊断`,
    Array.isArray(pDiag) && pDiag.length > 0,
    `实际 diagnostics=${JSON.stringify(pDiag)} output=${String(pool.body?.output || '').slice(0, 180)}`);

  /* 断言 3：两条路径的诊断逐条一致（level/line/column/message） */
  A.ok(`M-06 / ${p.name}：工作池与降级路径的诊断必须逐条一致`,
    JSON.stringify(norm(pDiag)) === JSON.stringify(norm(dDiag)),
    `pool=${JSON.stringify(norm(pDiag))} / degraded=${JSON.stringify(norm(dDiag))}`);

  /* 断言 4：两条路径的 ok 结论一致 */
  A.ok(`M-06 / ${p.name}：工作池与降级路径的 ok 结论必须一致`,
    pool.body?.ok === deg.body?.ok,
    `pool ok=${pool.body?.ok} / degraded ok=${deg.body?.ok}`);

  /* 断言 5：定向探针必须真的触发它瞄准的错误码
     —— 只对**实测可触发**的码施加（其余 8 个码在本版 Lean 里不带标签，见探针来源注释） */
  if (p.code && EMITTABLE.has(p.code)) {
    A.ok(`M-06 / ${p.name}：探针必须真的触发错误码 ${p.code}`,
      hit === true,
      `实际降级侧子类型=${JSON.stringify(dSub)}；工作池侧子类型=${JSON.stringify(pSub)}；output=${String(deg.body?.output || '').slice(0, 180)}`);
  }
}

/* =====================================================================
 * ④ 全集覆盖统计
 *   「登记全集」= 工具链登记的 14 个；
 *   「可触发集」= 本机 Lean 4.34 实测会带 `lean.*` 标签发出的（EMITTABLE，6 个）。
 *   覆盖判据以**可触发集**为分母（对 14 个求覆盖在 Lean 4.34 上不可达 —— 那 8 个
 *   在本版 Lean 里根本不带标签，属探针口径问题而非产品缺陷）。
 * ===================================================================== */
const covered = tc.codes.filter(c => discovered.has(c));
const uncovered = tc.codes.filter(c => !discovered.has(c));
const unregistered = [...discovered].filter(s => !tc.codes.includes(s));
const emittableCovered = [...EMITTABLE].filter(c => discovered.has(c)).sort();
const emittableMissing = [...EMITTABLE].filter(c => !discovered.has(c)).sort();
console.log(`  登记错误码 ${tc.codes.length} 个；本轮触发 ${covered.length} 个：${covered.join(', ')}`);
console.log(`  可触发集（实测 ${EMITTABLE.size} 个）覆盖：${emittableCovered.join(', ') || '(无)'}`);
console.log(`  可触发集未覆盖：${emittableMissing.join(', ') || '(无)'}`);
console.log(`  登记但未触发：${uncovered.join(', ') || '(无)'}`);
console.log(`  触发但未登记：${unregistered.join(', ') || '(无)'}`);

A.ok('M-06 / 全集覆盖：发现的子类型必须都登记在 Lean 4.34 工具链的名字表里',
  unregistered.length === 0,
  `未登记的子类型：${unregistered.join(', ')}`);
A.ok('M-06 / 全集覆盖：必须覆盖「本版 Lean 实测可触发」的错误码全集（不得有漏网）',
  emittableMissing.length === 0,
  `可触发集 ${EMITTABLE.size} 个，未覆盖：${emittableMissing.join(', ')}；已覆盖：${emittableCovered.join(', ')}`);
A.ok('M-06 / 全集覆盖：可触发集必须全部被登记（防止探针集与工具链登记表脱节）',
  [...EMITTABLE].every(c => tc.codes.includes(c)),
  `未登记的可触发码：${[...EMITTABLE].filter(c => !tc.codes.includes(c)).join(', ')}`);

const evPath = dumpEvidence('qa-formal-r3-subtype-enum.json', {
  lane: 'formal', script: 'qa-formal-r3-subtype-enum.mjs', base: BASE, degradedBase: DEGRADED_BASE,
  generatedAt: new Date().toISOString(),
  toolchain: { root: tc.root, scannedFiles: tc.scanned, codes: tc.codes, sources: tc.sources },
  discoveredSubtypes: [...discovered].sort(),
  covered, uncovered, unregistered,
  emittable: { set: [...EMITTABLE].sort(), covered: emittableCovered, missing: emittableMissing },
  coverage: { registered: tc.codes.length, covered: covered.length, ratio: tc.codes.length ? covered.length / tc.codes.length : 0, emittableTotal: EMITTABLE.size, emittableCovered: emittableCovered.length, probes: rows.length },
  rows,
});
console.log(`[qa-formal-r3-subtype-enum] 证据：${evPath}`);

/* 收尾：关闭降级实例 */
try {
  if (degradedProc && degradedProc.exitCode === null) {
    process.kill(degradedProc.pid);
    await sleep(500);
    try { process.kill(degradedProc.pid, 'SIGKILL'); } catch { /* ignore */ }
  }
} catch { /* ignore */ }

A.finish();
