/* qa-formal-latency-matrix.mjs —— M-02：诊断延迟敏感度矩阵（10 档 0.1s ~ 300s）
 *
 * 覆盖点（ideas.md round-02 ★ M-02）：
 *   构造 10 档耗时（0.1 s ~ 300 s）的**失败**用例，逐档比对「LSP 路径结论」与「CLI 真值」。
 *   目的：证明「诊断晚到」不再被误判为「编译通过」（round-01 QA-01-comp-002 的防回归）。
 *
 * 构造原理（全部为真实 Lean 计算，无 AI 参与）：
 *   用 `Nat.factorial N = 0 := by rfl` 制造**必然失败**但耗时可调的编译：
 *   命题本身为假，rfl 化简 N! 需要 O(N) 步，耗时随 N 单调增长；
 *   `set_option maxRecDepth 1000000` 解除默认 1000 的递归深度上限（否则立刻报 recursion depth）。
 *   N → 耗时的经验模型（在本机 Lean 4.34.1 上实测标定，N=12000/20000/30000/40000 四点拟合）：
 *       work_ms(N) ≈ 2.0364e-9 · N^2.757        （实测误差 ≤ 7%）
 *   「work_ms」指 Lean 自身的计算耗时；服务端 LSP 往返有约 0.27 s 的固定开销
 *   （didChange → publishDiagnostics → fileProgress 完成信号 → 50ms 沉降窗口）。
 *
 * 档位（work 目标 / N）：
 *   T01 0.1s/7500  T02 0.3s/11280  T03 1s/17330  T04 3s/26120  T05 10s/40130
 *   T06 25s/62130  T07 50s/71600   T08 90s/88470  T09 150s/106950 T10 300s/137000
 *
 * CLI 真值口径（与 server/compile.js buildSource 逐行同构）：
 *   PRELUDE + `-- <tag>` + 学习者代码，cwd = 内容根的 lake 工程目录，退出码 0 ⇒ 编译通过。
 *
 * 断言：
 *   ① 每一档：LSP 路径绝不能报 ok=true（失败用例必须判未通过）
 *   ② 每一档：LSP 路径的 ok 结论 == CLI 真值
 *   ③ 每一档（LSP 返回 200 时）：诊断非空（空诊断 ≠ 编译通过）
 *   ④ 每一档：CLI 真值本身是「失败」（构造无误）
 *   ⑤ 矩阵跨度：最小实测耗时 < 1 s 且最大实测耗时 ≥ 60 s（证明档位确实铺开）
 *
 * 用法：
 *   node qa-formal-latency-matrix.mjs           # 全 10 档
 *   node qa-formal-latency-matrix.mjs 1-6        # 只跑 T01~T06（快档）
 *   node qa-formal-latency-matrix.mjs 7-10       # 只跑 T07~T10（慢档）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-latency-matrix] 端点：${BASE}`);

const LAKE_DIR = path.join(CONTENT, '02_形式化实现');
const PRELUDE = ['import Mathlib', 'import ComplexToolkit', '', 'set_option autoImplicit false', 'set_option relaxedAutoImplicit false', ''];

/* ---- 档位表（work 目标毫秒 / N）---- */
const ALL_TIERS = [
  { id: 'T01', targetWorkMs: 100, n: 7500 },
  { id: 'T02', targetWorkMs: 300, n: 11280 },
  { id: 'T03', targetWorkMs: 1000, n: 17330 },
  { id: 'T04', targetWorkMs: 3000, n: 26120 },
  { id: 'T05', targetWorkMs: 10000, n: 40130 },
  { id: 'T06', targetWorkMs: 25000, n: 62130 },
  { id: 'T07', targetWorkMs: 50000, n: 71600 },
  { id: 'T08', targetWorkMs: 90000, n: 88470 },
  { id: 'T09', targetWorkMs: 150000, n: 106950 },
  { id: 'T10', targetWorkMs: 300000, n: 137000 },
];

const RANGE = (process.argv[2] || '1-10').trim();
function parseRange(s) {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(s);
  if (!m) return ALL_TIERS.map((_, i) => i);
  const a = Math.max(1, Number(m[1])), b = Math.min(ALL_TIERS.length, Number(m[2]));
  const out = [];
  for (let i = a; i <= b; i++) out.push(i - 1);
  return out;
}
const IDX = parseRange(RANGE);
const TIERS = IDX.map(i => ALL_TIERS[i]);
console.log(`[qa-formal-latency-matrix] 档位：${TIERS.map(t => `${t.id}(N=${t.n},目标${t.targetWorkMs}ms)`).join(', ')}`);

/* 服务不可达时给出可归因的失败（环境失败）并走标准汇总行退出，
 * 而不是让未捕获的 fetch 异常把整份脚本炸掉 —— round-04 实测：服务中途被杀 ⇒
 * 未捕获 ECONNRESET ⇒ 已跑档位的证据全丢、stderr 只剩一段栈、无 "N passed" 汇总行。 */
let me = null;
try {
  me = await fetch(`${BASE}/api/me`).then(r => r.json());
} catch (e) {
  A.ok('前置：被测服务必须可达（环境失败，非产品缺陷）', false, `连接 ${BASE} 失败：${e?.message || e}`);
  A.finish();
}
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function postJudge(code) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/judge`, { method: 'POST', headers: HDR, body: JSON.stringify({ code }) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* 非 JSON */ }
  return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
}

/* 等工作进程就绪（超时档位会杀掉 worker 并触发冷启重启） */
async function waitWorkerReady(maxMs = 90000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < maxMs) {
    try {
      const h = await fetch(`${BASE}/api/health`).then(r => r.json());
      last = h?.compiler;
      const ws = last?.workers || [];
      if (last?.mode === 'lsp' && ws.length > 0 && ws.every(w => w.ready)) return { ok: true, waitedMs: Date.now() - t0, compiler: last };
    } catch { /* 忽略瞬时失败 */ }
    await sleep(1000);
  }
  return { ok: false, waitedMs: Date.now() - t0, compiler: last };
}

/* ---- CLI 真值（与 compile.js buildSource 同构）---- */
function cliBaseline(tag, code, killMs = 620000) {
  return new Promise(resolve => {
    const src = [...PRELUDE, `-- ${tag}`, String(code), ''].join('\n');
    const dir = path.join(os.tmpdir(), 'c5-qa-formal-latency');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `L${Date.now()}-${Math.random().toString(36).slice(2)}.lean`);
    fs.writeFileSync(file, src, 'utf8');
    const t0 = Date.now();
    const child = spawn('lake', ['env', 'lean', file], { cwd: LAKE_DIR, windowsHide: true });
    let raw = '';
    let killed = false;
    child.stdout.on('data', d => { raw += d; });
    child.stderr.on('data', d => { raw += d; });
    const timer = setTimeout(() => { killed = true; child.kill(); }, killMs);
    const done = r => { clearTimeout(timer); try { fs.rmSync(file, { force: true }); } catch { } resolve(r); };
    child.on('error', e => done({ ok: false, raw: '', ms: Date.now() - t0, error: e.message, killed }));
    child.on('close', c => done({ ok: c === 0 && !/declaration uses [`'"]sorry[`'"]/.test(raw), exitCode: c, raw, ms: Date.now() - t0, killed }));
  });
}

const rows = [];
const measured = [];

/* 环境性失败识别（round-03 新增）：
   整机 commit charge 被打满时，新起的 `lake env lean` / Lean 工作进程会
   **映射 Mathlib 的 olean 失败**，报 `failed to read file '…olean'`（或 std::bad_alloc）。
   这类输出**不是**被测用例的编译结论，而是环境噪声 ⇒ 必须显式识别，
   否则「失败用例被判为失败」会**假绿**（真正的原因根本没跑到）。
   本脚本据此把该档标记为环境受阻并单独判定，不与真实结论混为一谈。 */
const ENV_FAIL_RE = /failed to read file|bad_alloc|Cannot allocate memory|isn't a git repository/i;
const isEnvFail = txt => ENV_FAIL_RE.test(String(txt || ''));

for (const t of TIERS) {
  const code = `set_option maxRecDepth 1000000\nexample : Nat.factorial ${t.n} = 0 := by rfl`;
  const tag = `qa-formal-latency-matrix ${t.id}`;

  console.log(`\n── ${t.id}（N=${t.n}，目标 work ${t.targetWorkMs}ms）`);
  const ready = await waitWorkerReady();
  console.log(`   worker 就绪：${ready.ok ? '是' : '否'}（等待 ${ready.waitedMs}ms）`);

  /* 请求层异常兜底（round-04 实测：服务在 90s worker 等待窗口内被杀 ⇒ postJudge 以
     ECONNRESET 未捕获异常结束进程，整档乃至整份证据丢失）。记为该档环境受阻并显式判红，
     继续后续档位（服务可能已被回归入口自动拉起）。 */
  let lsp;
  try {
    lsp = await postJudge(code);
  } catch (e) {
    rows.push({ tier: t.id, n: t.n, targetWorkMs: t.targetWorkMs, envBlocked: true, requestError: String(e?.message || e) });
    A.ok(`${t.id}：该档不得受环境性失败影响（请求层异常）`, false, `异常=${String(e?.message || e).slice(0, 160)}`);
    continue;
  }
  const lspBody = lsp.body || {};
  const lspDiag = String(lspBody.output || lspBody.raw || '');
  console.log(`   LSP：status=${lsp.status} ok=${lspBody.ok} ms=${lspBody.ms} wall=${lsp.wallMs} 诊断长度=${lspDiag.length}`);

  const cli = await cliBaseline(tag, code);
  const cliTail = cli.raw.split('\n').map(s => s.trim()).filter(Boolean).slice(-1)[0] || '';
  console.log(`   CLI：ok=${cli.ok} exit=${cli.exitCode} ms=${cli.ms} 尾=${cliTail.slice(0, 110)}`);

  const lspEnvFail = isEnvFail(lspDiag);
  const cliEnvFail = isEnvFail(cli.raw);

  const row = {
    tier: t.id, n: t.n, targetWorkMs: t.targetWorkMs,
    lsp: {
      status: lsp.status, ok: lspBody.ok ?? null, ms: lspBody.ms ?? null, wallMs: lsp.wallMs,
      error: lspBody.error ?? null, envFail: lspEnvFail,
      outputHead: String(lspBody.output || '').slice(0, 200),
      outputLen: lspDiag.length,
    },
    cli: {
      ok: cli.ok, exitCode: cli.exitCode ?? null, ms: cli.ms, killed: !!cli.killed, error: cli.error ?? null,
      envFail: cliEnvFail, tail: cliTail.slice(0, 200),
    },
    envBlocked: lspEnvFail || cliEnvFail,
    workerReadyBefore: ready,
  };
  rows.push(row);
  if (typeof lspBody.ms === 'number' && !lspEnvFail) measured.push({ tier: t.id, ms: lspBody.ms, target: t.targetWorkMs });

  /* ⓪ 环境受阻必须被显式识别：该档的「失败」不是用例结论，不得混入真值判定 */
  A.ok(`${t.id}：该档不得受环境性失败影响（olean 映射失败 / 内存耗尽 ⇒ 本档真值无效）`,
    !row.envBlocked,
    `LSP 侧环境失败=${lspEnvFail}；CLI 侧环境失败=${cliEnvFail}；` +
    `LSP out=${lspDiag.slice(0, 160)}；CLI 尾=${cliTail.slice(0, 160)}`);

  /* ① LSP 绝不能报 ok=true */
  A.ok(`${t.id}：LSP 路径不得把失败用例判为通过（ok≠true）`,
    lspBody.ok !== true,
    `实际 status=${lsp.status} ok=${lspBody.ok} output=${String(lspBody.output || lspBody.error || '').slice(0, 160)}`);

  /* ② LSP 结论 == CLI 真值 */
  if (lsp.status === 200 && !cli.killed) {
    A.ok(`${t.id}：LSP 结论必须与 CLI 真值一致（ok 相等）`,
      lspBody.ok === cli.ok,
      `LSP ok=${lspBody.ok}（${lspBody.ms}ms） / CLI ok=${cli.ok}（exit=${cli.exitCode}，${cli.ms}ms，尾=${cliTail.slice(0, 90)}）`);
    /* ③ 诊断非空（空诊断 ≠ 编译通过） */
    A.ok(`${t.id}：LSP 返回 200 时诊断不得为空（空诊断不得判通过）`,
      lspDiag.trim().length > 0,
      `output 长度=${lspDiag.length} raw=${String(lspBody.raw || '').slice(0, 160)}`);
  } else if (lsp.status === 504 || lsp.status === 429 || lsp.status >= 500) {
    console.log(`   （LSP 侧为 ${lsp.status}：编译超时/背压，按「未判通过」记，并单列）`);
    A.ok(`${t.id}：LSP 侧非 2xx 时不得以任何形式声称编译通过`,
      lspBody.ok !== true && !/ok["']?\s*:\s*true/.test(lsp.text || ''),
      `实际 status=${lsp.status} body=${(lsp.text || '').slice(0, 160)}`);
  }

  /* ④ CLI 真值本身是失败（构造无误） */
  A.ok(`${t.id}：CLI 真值必须是「编译失败」（用例构造无误）`,
    cli.killed ? true : cli.ok === false,
    `CLI ok=${cli.ok} exit=${cli.exitCode} killed=${cli.killed} 尾=${cliTail.slice(0, 140)}`);

  if (cli.killed) {
    A.ok(`${t.id}：CLI 真值必须能在超时前完成（否则该档无独立真值）`, false,
      `CLI 在 ${cli.ms}ms 内未完成（已强杀），该档缺少独立真值`);
  }
}

/* ⑤ 矩阵跨度（仅在全量 10 档且无环境受阻档时断言：缺档时跨度结论无效，
     各受阻档已有独立的环境失败断言，不得再由跨度断言重复/混淆归因） */
if (IDX.length === ALL_TIERS.length && rows.every(r => !r.envBlocked)) {
  const work = measured.map(m => Math.max(0, m.ms - 270));   /* 扣除 LSP 往返固定开销 */
  const minWork = Math.min(...work), maxWork = Math.max(...work);
  console.log(`\n实测 work 耗时：${work.map((w, i) => `${measured[i].tier}=${w}ms`).join(', ')}`);
  A.ok('矩阵跨度：必须存在 work < 1s 的快档（诊断早到的情形）', minWork < 1000, `最小实测 work=${minWork}ms`);
  A.ok('矩阵跨度：必须存在 work ≥ 60s 的慢档（诊断远晚于沉降窗口的情形）', maxWork >= 60000, `最大实测 work=${maxWork}ms`);
  A.ok('矩阵跨度：10 档实测耗时必须单调不降（档位顺序有意义）',
    work.every((w, i) => i === 0 || w >= work[i - 1] - 1500),
    `实测序列=${JSON.stringify(work)}`);
}

const evPath = dumpEvidence(`qa-formal-latency-matrix-${RANGE}.json`, {
  lane: 'formal', script: 'qa-formal-latency-matrix.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  range: RANGE,
  model: 'work_ms(N) ≈ 2.0364e-9 · N^2.757（本机实测标定：N=12000/20000/30000/40000）',
  rows,
});
console.log(`\n[qa-formal-latency-matrix] 证据：${evPath}`);
A.finish();
