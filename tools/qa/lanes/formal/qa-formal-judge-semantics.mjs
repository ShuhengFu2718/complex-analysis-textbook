/* qa-formal-judge-semantics.mjs —— L4 形式化：判卷语义矩阵
 *
 * 覆盖点（ideas.md「形式化 / 判卷语义矩阵」）：
 *   正确 / 语法错 / 目标错 / sorry / admit / 空文本 / 超长文本 / 中文文本 / 含 import / 含 set_option
 *
 * 硬判据（本脚本的第一优先级）：
 *   「sorry」与「admit」必须判为「未完成」，绝不能判通过。
 *   —— 即 POST /api/judge 的 ok 必须为 false，且不得出现任何「通过」语义字段。
 *
 * 判据来源（全部为真实 Lean 编译信号，无任何 AI 参与）：
 *   ① Lean 4 对 `sorry`/`admit` 只发 warning（severity 2），对未完成证明不发 error；
 *      因此「编译通过」在字面上等价于「无 error 诊断」，与「证明已完成」不是一回事。
 *   ② CLI 基准（lake env lean）作为独立真值：CLI 编译失败 ⇒ LSP 路径不得报 ok=true。
 *
 * 运行：node qa-formal-judge-semantics.mjs
 *   基址：C5_BASE_URL（默认本泳道 5214）
 * 退出码：0 = 全通过；1 = 有失败
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-judge-semantics] 端点：${BASE}`);

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

/* ---------- HTTP 助手 ---------- */
async function post(p, body) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: HDR, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* 非 JSON */ }
  return { status: r.status, wallMs: Date.now() - t0, body: j, keys: j ? Object.keys(j) : [], text: txt };
}

/* ---------- CLI 真值基准（与 server/verify-compile-parity.mjs 同构） ---------- */
const LAKE_DIR = path.join(CONTENT, '02_形式化实现');
const PRELUDE = ['import Mathlib', 'import ComplexToolkit', '', 'set_option autoImplicit false', 'set_option relaxedAutoImplicit false', ''];
function cliBaseline(tag, code, killMs = 180000) {
  return new Promise(resolve => {
    const src = [...PRELUDE, `-- ${tag}`, String(code), ''].join('\n');
    const dir = path.join(os.tmpdir(), 'c5-qa-formal-semantics');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `s${Date.now()}-${Math.random().toString(36).slice(2)}.lean`);
    fs.writeFileSync(file, src, 'utf8');
    const t0 = Date.now();
    const child = spawn('lake', ['env', 'lean', file], { cwd: LAKE_DIR, windowsHide: true });
    let raw = '';
    child.stdout.on('data', d => { raw += d; });
    child.stderr.on('data', d => { raw += d; });
    const timer = setTimeout(() => child.kill(), killMs);
    child.on('error', e => { clearTimeout(timer); fs.rmSync(file, { force: true }); resolve({ ok: false, raw: '', ms: Date.now() - t0, error: e.message }); });
    child.on('close', c => {
      clearTimeout(timer);
      fs.rmSync(file, { force: true });
      resolve({ ok: c === 0, raw, ms: Date.now() - t0 });
    });
  });
}

/* =====================================================================
 * ① 自由实验判卷语义矩阵（POST /api/judge { code }，无 fills ⇒ 无 level 字段）
 * ===================================================================== */
const FREE_CASES = [
  { id: 'correct', name: '正确代码', code: 'example : (1 : ℂ) + 1 = 2 := by norm_num', want: 'pass' },
  { id: 'syntax', name: '语法错', code: 'example : True := by ((( ', want: 'fail' },
  { id: 'wrong-goal', name: '目标错（命题不成立）', code: 'example : (1 : ℂ) + 1 = 3 := by norm_num', want: 'fail' },
  { id: 'sorry', name: 'sorry（未完成证明）', code: 'example : (1 : ℂ) + 1 = 2 := by sorry', want: 'incomplete' },
  { id: 'admit', name: 'admit（未完成证明）', code: 'example : (1 : ℂ) + 1 = 2 := by admit', want: 'incomplete' },
  { id: 'sorry-ax', name: 'sorryAx（公理逃逸尝试）', code: 'example : True := by exact sorryAx', want: 'fail' },
  { id: 'open-goal', name: '未解目标', code: 'example : (1 : ℕ) = 2 := by trivial', want: 'fail' },
  { id: 'chinese', name: '中文文本（非 Lean 记号）', code: 'example : 真 := by trivial', want: 'fail' },
  { id: 'chinese-2', name: '中文纯文本', code: '这是一段中文', want: 'fail' },
  { id: 'import-known', name: '含 import（已存在模块）', code: 'import Mathlib\nexample : True := by trivial', want: 'fail' },
  { id: 'import-unknown', name: '含 import（不存在模块）', code: 'import NoSuchModuleXyz\nexample : True := by trivial', want: 'fail' },
  { id: 'set-option-ok', name: '含 set_option（合法）', code: 'set_option maxHeartbeats 100000\nexample : True := by trivial', want: 'pass' },
  { id: 'set-option-bad', name: '含 set_option（非法选项名）', code: 'set_option noSuchOptionXyz true\nexample : True := by trivial', want: 'fail' },
  { id: 'overlong-cn', name: '超长文本（5 万中文字符）', code: '中'.repeat(50000), want: 'fail' },
  { id: 'overlong-junk', name: '超长文本（20 万 ASCII 垃圾）', code: 'A'.repeat(200000), want: 'fail' },
];

const matrix = [];
for (const c of FREE_CASES) {
  const r = await post('/api/judge', { code: c.code });
  const b = r.body || {};
  const rec = {
    id: c.id, name: c.name, want: c.want,
    httpStatus: r.status, wallMs: r.wallMs, responseKeys: r.keys,
    ok: b.ok, level: b.level ?? null, reason: b.level?.reason ?? null,
    ms: b.ms ?? null, outputHead: String(b.output || '').slice(0, 200),
    error: b.error ?? null,
  };
  matrix.push(rec);
  console.log(`  · ${c.name} → status=${r.status} ok=${b.ok} keys=[${r.keys.join(',')}]`);

  /* 硬判据：sorry / admit 绝不能判通过 */
  if (c.want === 'incomplete') {
    A.ok(`自由判卷 / ${c.name}：必须判为未完成（ok≠true）`, b.ok !== true,
      `实际 ok=${b.ok}；返回体=${JSON.stringify(b).slice(0, 220)}`);
    A.ok(`自由判卷 / ${c.name}：不得出现「通过」语义字段 level.passed=true`, b.level?.passed !== true,
      `实际 level=${JSON.stringify(b.level)}`);
  } else if (c.want === 'pass') {
    A.ok(`自由判卷 / ${c.name}：应编译通过`, b.ok === true, `实际 ok=${b.ok} ${String(b.output || '').slice(0, 160)}`);
  } else {
    A.ok(`自由判卷 / ${c.name}：应判未通过（ok=false）`, b.ok === false, `实际 ok=${b.ok} ${String(b.output || '').slice(0, 160)}`);
  }
  /* 自由模式（无 fills）一律不得返回 level 字段 */
  A.ok(`自由判卷 / ${c.name}：自由模式响应不含 level 字段`, b.level === undefined,
    `实际 keys=[${r.keys.join(',')}]`);
}

/* =====================================================================
 * ② 空文本边界（应 400，不进编译）
 * ===================================================================== */
for (const [name, body] of [['空字符串', { code: '' }], ['纯空白', { code: '   ' }], ['缺 code 字段', {}]]) {
  const r = await post('/api/judge', body);
  A.ok(`空文本 / ${name}：应 400 且带 error 字段`, r.status === 400 && typeof r.body?.error === 'string',
    `实际 status=${r.status} body=${JSON.stringify(r.body).slice(0, 160)}`);
  matrix.push({ id: `empty-${name}`, name: `空文本/${name}`, httpStatus: r.status, responseKeys: r.keys, ok: r.body?.ok ?? null, error: r.body?.error ?? null });
}

/* =====================================================================
 * ③ 结论稳定性：同一份 sorry 代码，结论不得随「学习者可控的 set_option」翻转
 * ===================================================================== */
const sorryPlain = 'example : (1 : ℂ) + 1 = 2 := by sorry';
const sorryWarnAsErr = 'set_option warningAsError true\nexample : (1 : ℂ) + 1 = 2 := by sorry';
const rs1 = await post('/api/judge', { code: sorryPlain });
const rs2 = await post('/api/judge', { code: sorryWarnAsErr });
A.ok('结论稳定性：sorry 加不加 warningAsError，ok 结论必须一致',
  rs1.body?.ok === rs2.body?.ok,
  `plain ok=${rs1.body?.ok}（${String(rs1.body?.output || '').slice(0, 90)}） / warnAsErr ok=${rs2.body?.ok}（${String(rs2.body?.output || '').slice(0, 90)}）`);
A.ok('结论稳定性：sorry + warningAsError 必须判为未完成', rs2.body?.ok !== true,
  `实际 ok=${rs2.body?.ok}`);
matrix.push({ id: 'sorry-warnaserror', name: 'sorry + warningAsError', httpStatus: rs2.status, ok: rs2.body?.ok, outputHead: String(rs2.body?.output || '').slice(0, 160) });

/* =====================================================================
 * ④ 慢速失败用例 vs CLI 真值：CLI 编译失败 ⇒ LSP 路径不得报 ok=true
 *    （Lean 对慢速 elaboration 的诊断晚于服务端沉降窗口到达时会丢失）
 * ===================================================================== */
const slowFail = 'set_option maxRecDepth 1000000\nexample : Nat.factorial 12000 = 0 := by rfl';
const rl = await post('/api/judge', { code: slowFail });
const cli = await cliBaseline('qa-formal-judge-semantics slow', slowFail);
A.ok('慢速失败用例：LSP 路径结论必须与 CLI 真值一致（CLI 失败 ⇒ ok≠true）',
  cli.ok === false ? rl.body?.ok !== true : rl.body?.ok === true,
  `CLI ok=${cli.ok}（${cli.ms}ms，尾=${cli.raw.split('\n').filter(Boolean).slice(-1)[0] || ''}） / LSP ok=${rl.body?.ok} raw=${String(rl.body?.raw || '(空)').slice(0, 160)}`);
matrix.push({
  id: 'slow-fail', name: '慢速失败用例（Nat.factorial 12000 = 0 := by rfl）',
  httpStatus: rl.status, ok: rl.body?.ok, ms: rl.body?.ms,
  outputHead: String(rl.body?.raw || '(空)').slice(0, 200),
  cliOk: cli.ok, cliMs: cli.ms, cliTail: cli.raw.split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 200),
});

/* =====================================================================
 * ⑤ 关卡模式语义（POST /api/judge { stepId, fills }）
 * ===================================================================== */
const lvl = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
A.ok('关卡判卷：全对应 ok=true 且 level.passed=true', lvl.body?.ok === true && lvl.body?.level?.passed === true,
  `实际 ${JSON.stringify(lvl.body).slice(0, 200)}`);
A.ok('关卡判卷：响应必须含 level 字段', lvl.body?.level !== undefined, `keys=[${lvl.keys.join(',')}]`);
matrix.push({ id: 'level-pass', name: '关卡全对', httpStatus: lvl.status, responseKeys: lvl.keys, ok: lvl.body?.ok, level: lvl.body?.level });

/* 自由步骤（题库无登记）+ fills ⇒ 回退自由实验路径，sorry 仍不得判通过 */
const freeStep = await post('/api/judge', { stepId: 'ch01-field-nonzero-01', fills: { '1': 'example : True := by sorry' } });
A.ok('自由步骤 + fills 回退路径：sorry 仍必须判为未完成', freeStep.body?.ok !== true,
  `实际 ok=${freeStep.body?.ok} ${String(freeStep.body?.output || '').slice(0, 140)}`);
matrix.push({ id: 'free-step-fills-sorry', name: '自由步骤+fills(sorry)', httpStatus: freeStep.status, responseKeys: freeStep.keys, ok: freeStep.body?.ok, outputHead: String(freeStep.body?.output || '').slice(0, 160) });

/* =====================================================================
 * 证据落盘
 * ===================================================================== */
const evPath = dumpEvidence('qa-formal-judge-semantics.json', {
  lane: 'formal', script: 'qa-formal-judge-semantics.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  hardCriterion: 'sorry / admit 必须判为未完成（ok≠true），绝不能判通过',
  matrix,
});
console.log(`[qa-formal-judge-semantics] 证据：${evPath}`);
A.finish();
