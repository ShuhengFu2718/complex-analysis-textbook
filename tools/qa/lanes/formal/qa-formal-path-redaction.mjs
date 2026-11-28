/* qa-formal-path-redaction.mjs —— M-10：判卷输出的绝对路径脱敏
 *
 * 覆盖点（ideas.md round-02 ○ M-10 / round-01 QA-01-api-003）：
 *   判卷响应（output / diagnostics / raw）中不得出现盘符绝对路径与用户主目录。
 *
 * 两条路径的泄露面不同：
 *   · 工作池路径：raw 由 synthesizeRaw 生成（只含文件名）⇒ 天然无绝对路径；
 *   · 降级路径：raw 就是 CLI 原文，CLI 会在诊断行首回显**服务端本机**的 scratch 文件绝对路径
 *     ⇒ 依赖 compile.js 的 redactPaths 折叠。
 * 本脚本在两条路径上各跑一遍同样的一组探针。
 *
 * 判据：
 *   ① 响应中不得出现盘符绝对路径（[A-Za-z]:\ 或 [A-Za-z]:/）
 *   ② 响应中不得出现用户主目录 / 内容根 / 数据目录等服务端本机路径
 *   ③ 「学习者自述路径」单独归类：学习者自己写进代码的字符串被 Lean 原样回显，
 *      不属于服务端泄露 —— 该类探针只检查 ①② 中的服务端路径。
 *
 * 运行：node qa-formal-path-redaction.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-path-redaction] 端点：${BASE}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SERVER_DIR = path.join(LANE_ROOT, 'server');
let LANE_PORT = 6000;
try { LANE_PORT = JSON.parse(fs.readFileSync(path.join(LANE_ROOT, 'lane.json'), 'utf8')).port; } catch { }
const DEGRADED_PORT = LANE_PORT + 4;
const DEGRADED_BASE = `http://localhost:${DEGRADED_PORT}`;
const DEGRADED_DATA = path.join(LANE_ROOT, 'data-degraded');

/* 服务端本机路径（不得出现在响应里） */
const HOME = os.homedir();
/* 学习者自述路径里的用户名取本机真实值（不把用户名写进仓库）；Lean 源码里的反斜杠是成对转义的。 */
const OWN_LIT = `C:\\\\Users\\\\${path.basename(HOME)}\\\\secret-note.txt`;
const SERVER_PATHS = [
  { name: '用户主目录', p: HOME },
  { name: '内容根', p: CONTENT },
  { name: '仓库根', p: REPO },
  { name: '泳道工位', p: LANE_ROOT },
];
const norm = s => String(s || '').replace(/\\/g, '/');
const DRIVE_RE = /[A-Za-z]:[\\/]/;

/* 探针：代码本身**不含**任何路径（除最后一类「学习者自述路径」） */
const PROBES = [
  { id: 'unknown-identifier', kind: 'server', code: 'example : True := by exact __no_such_ident__' },
  { id: 'syntax-error', kind: 'server', code: 'example : True := by ((( ' },
  { id: 'tactic-failure', kind: 'server', code: 'example : (1 : ℕ) = 2 := by trivial' },
  { id: 'unknown-field', kind: 'server', code: 'example : True := by exact Nat.noSuchFieldXyz' },
  { id: 'unknown-module', kind: 'server', code: 'import NoSuchModuleXyz\nexample : True := by trivial' },
  { id: 'unknown-option', kind: 'server', code: 'set_option noSuchOptionXyz true\nexample : True := by trivial' },
  {
    id: 'learner-own-path', kind: 'learner',
    code: `example : True := by exact (show True from "${OWN_LIT}")`,
    /* 学习者自己写进代码的路径字面量：Lean 原样回显属正常，不算服务端泄露；
       校验盘符时先剔除该字面量（及其被 redactPaths 折叠后的形态）。 */
    ownLiterals: [OWN_LIT, OWN_LIT.slice(4)],   // 第二个 = 去掉盘符 "C:\\" 后的形态
  },
];

/* 剔除学习者自述字面量后再做盘符判定 */
function stripOwn(text, probe) {
  let t = String(text || '');
  for (const lit of (probe.ownLiterals || [])) t = t.split(lit).join('');
  return t;
}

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
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try { const h = await fetch(`${DEGRADED_BASE}/api/health`).then(r => r.json()); if (h && h.ok) { up = true; break; } } catch { }
    if (degProc.exitCode !== null) break;
  }
  A.ok('降级实例：必须启动成功', up, `日志尾部=${degLog.slice(-3).join(' | ').slice(0, 240)}`);
} catch (e) {
  A.ok('降级实例：脚本执行未抛出异常', false, String(e?.message || e));
}

async function postAt(base, p, body) {
  const r = await fetch(`${base}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, body: j, text: txt };
}

/* 响应中所有可下发文本 */
function respText(b) {
  return [
    b?.output ?? '', b?.raw ?? '',
    (b?.diagnostics || []).map(d => `${d.message ?? ''}`).join('\n'),
    JSON.stringify(b?.diagnostics ?? []),
  ].join('\n');
}

const rows = [];
for (const p of PROBES) {
  for (const [tag, base] of [['工作池', BASE], ['降级', DEGRADED_BASE]]) {
    const j = await postAt(base, '/api/judge', { code: p.code });
    const rv = await postAt(base, '/api/review', { code: p.code });
    const tJ = respText(j.body), tR = respText(rv.body);
    const driveHit = DRIVE_RE.test(stripOwn(tJ, p)) || DRIVE_RE.test(stripOwn(tR, p));
    const serverHit = SERVER_PATHS.filter(sp => tJ.includes(sp.p) || tR.includes(sp.p) || norm(tJ).includes(norm(sp.p)) || norm(tR).includes(norm(sp.p)));
    const row = {
      probe: p.id, kind: p.kind, path: tag,
      judge: { status: j.status, ok: j.body?.ok ?? null, outputHead: String(j.body?.output || '').slice(0, 200) },
      review: { status: rv.status, ok: rv.body?.ok ?? null, diagnostics: rv.body?.diagnostics ?? null },
      driveLetterPath: driveHit,
      serverPathsLeaked: serverHit.map(s => s.name),
    };
    rows.push(row);
    console.log(`  · ${p.id} @${tag}：drive=${driveHit} 服务端路径泄露=${JSON.stringify(row.serverPathsLeaked)}`);

    A.ok(`脱敏 / ${p.id} @${tag}：响应中不得出现盘符绝对路径`,
      !driveHit,
      `judge.output=${String(j.body?.output || '').slice(0, 200)}；review.diagnostics=${JSON.stringify(rv.body?.diagnostics ?? null).slice(0, 200)}`);
    A.ok(`脱敏 / ${p.id} @${tag}：响应中不得出现服务端本机路径（主目录/内容根/仓库根/工位）`,
      serverHit.length === 0,
      `泄露：${serverHit.map(s => s.name).join(',')}`);
  }
}

const evPath = dumpEvidence('qa-formal-path-redaction.json', {
  lane: 'formal', script: 'qa-formal-path-redaction.mjs', base: BASE, degradedBase: DEGRADED_BASE,
  generatedAt: new Date().toISOString(),
  serverPaths: SERVER_PATHS.map(s => ({ name: s.name, path: s.p })),
  rows,
});
console.log(`[qa-formal-path-redaction] 证据：${evPath}`);

try {
  if (degProc && degProc.exitCode === null) {
    process.kill(degProc.pid);
    await sleep(500);
    try { process.kill(degProc.pid, 'SIGKILL'); } catch { }
  }
} catch { }
A.finish();
