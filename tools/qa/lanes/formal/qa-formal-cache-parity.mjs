/* qa-formal-cache-parity.mjs —— L4 形式化：结果缓存行为 + 工作池路径 vs 降级路径逐例结论一致
 *
 * 覆盖点（ideas.md「形式化 / 结果缓存」+「降级路径一致性」）：
 *   ① 相同代码二次提交显著更快且结论一致
 *   ② C5_LEAN_WORKERS=0 的降级路径（串行 lake env lean）与工作池路径（常驻 lean --server）
 *      对同一批代码给出逐例一致的结论
 *
 * 实现说明：
 *   · 降级路径需要另起一个实例：脚本自建临时实例（端口 5291，C5_LEAN_WORKERS=0，
 *     独立数据目录 <lane>/data-degraded），**不启动第二个 Lean 工作池**（降级路径无 worker）。
 *   · 结论比对口径沿用 server/verify-compile-parity.mjs：诊断集合按服务端同一正则解析，
 *     允许降级侧因 Lean 4.34 的 error(子类型) 形式而少解析出条目，但不允许反向缺失。
 *
 * 运行：node qa-formal-cache-parity.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, LANE_ROOT, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-cache-parity] 泳道基址：${BASE}`);

const DEGRADED_PORT = 5291;
const DEGRADED_BASE = `http://localhost:${DEGRADED_PORT}`;
const DEGRADED_DATA = path.join(LANE_ROOT, 'data-degraded');
const SERVER_DIR = path.join(LANE_ROOT, 'server');
const nonce = Math.random().toString(36).slice(2, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const DIAG_RE = /^.*\.lean:(\d+):(\d+):\s*(error|warning|information):\s*(.*)$/;
const normDiags = out => String(out || '')
  .split('\n').map(l => DIAG_RE.exec(l.trim())).filter(Boolean)
  .map(m => `${m[3]}@${m[1]}:${m[2]}:${m[4]}`).sort();

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function postAt(base, p, body, hdr = HDR) {
  const t0 = Date.now();
  const r = await fetch(`${base}${p}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j };
}

const records = [];

/* =====================================================================
 * ① 结果缓存：相同代码二次提交显著更快且结论一致
 * ===================================================================== */
{
  const code = `example : (1 : ℂ) + 1 = 2 := by norm_num -- cache${nonce}`;
  const t1 = await postAt(BASE, '/api/judge', { code });
  const t2 = await postAt(BASE, '/api/judge', { code });
  console.log(`  缓存：第一次 ${t1.wallMs}ms（ms=${t1.body?.ms}） / 第二次 ${t2.wallMs}ms（ms=${t2.body?.ms}）`);
  records.push({ case: '缓存二次提交', first: { wall: t1.wallMs, body: t1.body }, second: { wall: t2.wallMs, body: t2.body } });
  A.ok('缓存 / 二次提交结论必须与首次一致（ok）', t1.body?.ok === t2.body?.ok,
    `首次 ok=${t1.body?.ok} / 二次 ok=${t2.body?.ok}`);
  A.ok('缓存 / 二次提交结论必须与首次一致（output 逐字一致）',
    String(t1.body?.output ?? '') === String(t2.body?.output ?? ''),
    `首次=${String(t1.body?.output ?? '').slice(0, 120)} / 二次=${String(t2.body?.output ?? '').slice(0, 120)}`);
  A.ok('缓存 / 二次提交必须显著更快（二次 < 首次的一半）', t2.wallMs < Math.max(1, t1.wallMs / 2),
    `首次 ${t1.wallMs}ms / 二次 ${t2.wallMs}ms`);
  A.ok('缓存 / 二次提交必须落在毫秒级（<50ms）', t2.wallMs < 50, `二次 ${t2.wallMs}ms`);

  /* 跨学习者复用（缓存键=代码内容）：换一个学习者身份，结论仍一致 */
  const other = await postAt(BASE, '/api/judge', { code }, { 'Content-Type': 'application/json', Cookie: 'learner=qa-formal-cache-other-learner' });
  A.ok('缓存 / 换学习者身份结论一致（缓存按代码内容跨学习者复用）', other.body?.ok === t2.body?.ok,
    `原学习者 ok=${t2.body?.ok} / 另一学习者 ok=${other.body?.ok}`);
}

/* =====================================================================
 * ② 降级路径实例（C5_LEAN_WORKERS=0，端口 5291，无 Lean 工作池）
 * ===================================================================== */
let degraded = null;
let degradedProc = null;
try {
  if (!fs.existsSync(path.join(SERVER_DIR, 'index.js'))) throw new Error(`找不到服务端副本：${SERVER_DIR}`);
  fs.mkdirSync(DEGRADED_DATA, { recursive: true });
  const env = {
    ...process.env,
    PORT: String(DEGRADED_PORT),
    C5_DATA_DIR: DEGRADED_DATA,
    C5_CONTENT_DIR: CONTENT,
    C5_LEAN_WORKERS: '0',
  };
  degradedProc = spawn('node', ['index.js'], { cwd: SERVER_DIR, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const outLog = [];
  degradedProc.stdout.on('data', d => outLog.push(String(d)));
  degradedProc.stderr.on('data', d => outLog.push(String(d)));

  let up = false;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try {
      const h = await fetch(`${DEGRADED_BASE}/api/health`).then(r => r.json()).catch(() => null);
      if (h && h.ok) { degraded = h; up = true; break; }
    } catch { /* 未就绪 */ }
    if (degradedProc.exitCode !== null) break;
  }
  A.ok('降级实例：临时实例启动成功', up, `日志尾部=${outLog.slice(-3).join(' | ').slice(0, 240)}`);
  if (up) {
    A.ok('降级实例：compiler.mode 应为 legacy（未开工作池）', degraded.compiler?.mode === 'legacy',
      `实际 mode=${degraded.compiler?.mode} workers=${JSON.stringify(degraded.compiler?.workers)}`);
    A.ok('降级实例：不得启动任何 Lean 工作进程', (degraded.compiler?.workers || []).length === 0,
      `实际 workers=${JSON.stringify(degraded.compiler?.workers)}`);
  }

  if (up) {
    /* 逐例比对：同一批代码在「工作池路径」与「降级路径」上的结论 */
    const dme = await fetch(`${DEGRADED_BASE}/api/me`).then(r => r.json());
    const DHDR = { 'Content-Type': 'application/json', Cookie: `learner=${dme.learnerId}` };
    const CASES = [
      ['正确代码', 'example : (1 : ℂ) + 1 = 2 := by norm_num'],
      ['语法错', 'example : True := by ((( '],
      ['目标错', 'example : (1 : ℂ) + 1 = 3 := by norm_num'],
      ['sorry', 'example : (1 : ℂ) + 1 = 2 := by sorry'],
      ['未解目标', 'example : (1 : ℕ) = 2 := by trivial'],
      ['中文文本', 'example : 真 := by trivial'],
      ['set_option 合法', 'set_option maxHeartbeats 100000\nexample : True := by trivial'],
      ['未知标识', 'example : True := by exact __no_such_ident__'],
    ];
    for (const [name, code] of CASES) {
      const pool = await postAt(BASE, '/api/judge', { code });
      const slow = await postAt(DEGRADED_BASE, '/api/judge', { code }, DHDR);
      const pDiag = normDiags(pool.body?.output);
      const dDiag = normDiags(slow.body?.output);
      const covered = dDiag.every(s => pDiag.includes(s));
      console.log(`  · ${name}：pool ok=${pool.body?.ok}(${pool.wallMs}ms) / degraded ok=${slow.body?.ok}(${slow.wallMs}ms)`);
      records.push({
        case: `路径一致性/${name}`, pool: { ok: pool.body?.ok, wall: pool.wallMs, diags: pDiag },
        degraded: { ok: slow.body?.ok, wall: slow.wallMs, diags: dDiag },
      });
      A.ok(`路径一致性 / ${name}：两条路径的 ok 结论必须一致`,
        pool.body?.ok === slow.body?.ok,
        `pool ok=${pool.body?.ok} / degraded ok=${slow.body?.ok}`);
      A.ok(`路径一致性 / ${name}：降级侧诊断必须被工作池侧覆盖`,
        covered,
        `degraded=[${dDiag.join(' | ')}] pool=[${pDiag.join(' | ')}]`);
    }

    /* /api/review 的诊断条数在两条路径上的差异（记录用） */
    const rvPool = await postAt(BASE, '/api/review', { code: 'example : True := by exact __no_such_ident__' });
    const rvDeg = await postAt(DEGRADED_BASE, '/api/review', { code: 'example : True := by exact __no_such_ident__' }, DHDR);
    console.log(`  review 诊断条数：pool=${rvPool.body?.diagnostics?.length} / degraded=${rvDeg.body?.diagnostics?.length}`);
    records.push({
      case: '路径一致性/review 诊断条数',
      pool: rvPool.body?.diagnostics ?? null, degraded: rvDeg.body?.diagnostics ?? null,
    });
    A.ok('路径一致性 / review：两条路径的 ok 结论必须一致',
      rvPool.body?.ok === rvDeg.body?.ok,
      `pool ok=${rvPool.body?.ok} / degraded ok=${rvDeg.body?.ok}`);
    A.ok('路径一致性 / review：两条路径的诊断条数必须一致（降级不得丢诊断）',
      (rvPool.body?.diagnostics?.length ?? -1) === (rvDeg.body?.diagnostics?.length ?? -1),
      `pool=${rvPool.body?.diagnostics?.length} 条（${JSON.stringify(rvPool.body?.diagnostics?.slice(0, 2))}） / degraded=${rvDeg.body?.diagnostics?.length} 条（${JSON.stringify(rvDeg.body?.diagnostics?.slice(0, 2))}）`);
  }
} catch (e) {
  A.ok('降级实例：脚本执行未抛出异常', false, String(e && e.message || e));
} finally {
  if (degradedProc && degradedProc.exitCode === null) {
    try { process.kill(degradedProc.pid); } catch { /* ignore */ }
    await sleep(500);
    try { process.kill(degradedProc.pid, 'SIGKILL'); } catch { /* ignore */ }
  }
}

const evPath = dumpEvidence('qa-formal-cache-parity.json', {
  lane: 'formal', script: 'qa-formal-cache-parity.mjs', base: BASE, degradedBase: DEGRADED_BASE,
  generatedAt: new Date().toISOString(), records,
});
console.log(`[qa-formal-cache-parity] 证据：${evPath}`);
A.finish();
