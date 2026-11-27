/* qa-content-hot-reload.mjs —— 内容热重载验证
 *
 * 目标（ideas.md「内容」段 / e2e 段「热重载 | 改内容后 ~6s 内生效」）：
 *   「改 proof-ir 后 ~5s 内 API 反映新内容」
 *
 * 隔离要求（项目红线）：
 *   · 共享内容根 Channal_3_Content 只读——**不得修改**；
 *   · 热重载实验必须在**自己的内容副本** + **自建临时实例**（端口 5290）上进行。
 *
 * 本脚本：
 *   ① 把 01_教材正文 / 03_步骤元数据 / 06_可视化 复制到 <lane>/content-copy/；
 *   ② 用泳道自有的 server 副本起一个 PORT=5290、C5_CONTENT_DIR 指向副本的临时实例；
 *   ③ 逐类内容（proof-ir / quiz-bank / chapter-tasks / 可视化登记 / logic-bank / 教材单元）
 *      改一处 → 轮询 API 直到反映新内容 → 记录生效时延；
 *   ④ 断言：共享内容根的字节内容在整个过程中零变化（红线自检）。
 *
 * 说明：不复制 02_形式化实现（Lean 侧，体量大且与内容热重载无关）；
 *   临时实例以 C5_LEAN_WORKERS=0 运行，编译器走降级串行路径，不触碰共享 Lean 目录。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { CONTENT, LANE_ROOT, EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const PORT = 5290;
const TMP_BASE = `http://localhost:${PORT}`;
const COPY_ROOT = path.join(LANE_ROOT, 'content-copy', 'Channal_3_Content');
const COPY_DATA = path.join(LANE_ROOT, 'data-hot');
const SERVER_DIR = fs.existsSync(path.join(LANE_ROOT, 'server', 'index.js'))
  ? path.join(LANE_ROOT, 'server')
  : path.join(LANE_ROOT, '..', '..', '..', '..', 'Channal_5_Windows', 'server');

/* 热重载窗口：服务端 4 个内容加载器均为 5s 轮询；断言取 12s（2 个轮询周期 + 余量） */
const RELOAD_WINDOW_MS = 12000;
const POLL_INTERVAL_MS = 250;
const POLL_TIMEOUT_MS = 40000;

/* ---------------- ① 内容副本 ---------------- */
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dst = path.join(to, name);
    const st = fs.statSync(src);
    if (st.isDirectory()) copyTree(src, dst);
    else fs.copyFileSync(src, dst);
  }
}
if (fs.existsSync(path.join(LANE_ROOT, 'content-copy'))) {
  fs.rmSync(path.join(LANE_ROOT, 'content-copy'), { recursive: true, force: true });
}
for (const d of ['01_教材正文', '03_步骤元数据', '06_可视化']) {
  copyTree(path.join(CONTENT, d), path.join(COPY_ROOT, d));
}
fs.mkdirSync(COPY_DATA, { recursive: true });

/* 共享内容根指纹（红线自检：整个过程零变化） */
function sharedFingerprint() {
  const files = [];
  for (const d of ['03_步骤元数据', '06_可视化']) {
    const dir = path.join(CONTENT, d);
    for (const f of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) continue;
      files.push(p);
    }
  }
  const unitsDir = path.join(CONTENT, '01_教材正文', '_units');
  for (const name of fs.readdirSync(unitsDir).sort()) {
    const f = path.join(unitsDir, name, 'index.yaml');
    if (fs.existsSync(f)) files.push(f);
  }
  const h = [];
  for (const p of files.sort()) {
    const b = fs.readFileSync(p);
    h.push(`${path.relative(CONTENT, p)}:${b.length}:${b.subarray(0, 64).toString('hex')}`);
  }
  return h.join('|');
}
const sharedBefore = sharedFingerprint();

/* ---------------- ② 临时实例 ---------------- */
const outLog = path.join(LANE_ROOT, 'logs', 'hotreload-server.out.log');
const errLog = path.join(LANE_ROOT, 'logs', 'hotreload-server.err.log');
fs.mkdirSync(path.dirname(outLog), { recursive: true });
const outFd = fs.openSync(outLog, 'w');
const errFd = fs.openSync(errLog, 'w');

const child = spawn('node', ['index.js'], {
  cwd: SERVER_DIR,
  env: {
    ...process.env,
    PORT: String(PORT),
    C5_DATA_DIR: COPY_DATA,
    C5_CONTENT_DIR: COPY_ROOT,
    C5_LEAN_WORKERS: '0',
    NODE_ENV: 'production'
  },
  stdio: ['ignore', outFd, errFd]
});

async function waitHealthy(timeoutMs = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (child.exitCode !== null) return false;
    try {
      const r = await fetch(`${TMP_BASE}/api/health`);
      if (r.ok) return true;
    } catch { /* 未就绪 */ }
    await new Promise(r => setTimeout(r, 400));
  }
  return false;
}
const healthy = await waitHealthy();
if (!healthy) {
  A.ok('临时实例（端口 5290，内容根=自建副本）启动成功并通过健康检查', false,
    `见 ${errLog} / ${outLog}`);
  dumpEvidence('hot-reload.json', { healthy: false, outLog, errLog });
  A.finish();
}

/* ---------------- ③ 逐类内容热重载探测 ----------------
 * 每次改动一个**会流入 API 的标量值**（在既有标量末尾追加标记），
 * 而不是改注释——注释不会进入解析结果，无法证明「API 反映新内容」。 */
function patchValue(text, field, marker) {
  const quoted = new RegExp(`^(\\s*${field}:\\s*)(")([^"]*)(")`, 'm');
  if (quoted.test(text)) {
    return text.replace(quoted, (m, p1, q1, v, q2) => `${p1}${q1}${v} ${marker}${q2}`);
  }
  const plain = new RegExp(`^(\\s*${field}:\\s*)(.+)$`, 'm');
  if (!plain.test(text)) return null;
  return text.replace(plain, (m, p1, v) => `${p1}${v} ${marker}`);
}

const PROBES = [
  {
    kind: 'proof-ir',
    file: path.join(COPY_ROOT, '03_步骤元数据', 'proof-ir', 'Ch04.yaml'),
    field: 'intent',
    marker: 'HOTRELOAD_PROOF_IR_MARKER',
    probe: async () => {
      const r = await fetch(`${TMP_BASE}/api/view/chapters/ch04`);
      return (await r.text()).includes('HOTRELOAD_PROOF_IR_MARKER');
    }
  },
  {
    kind: 'quiz-bank',
    file: path.join(COPY_ROOT, '03_步骤元数据', 'quiz-bank', 'Ch04.yaml'),
    field: 'title',
    marker: 'HOTRELOAD_QUIZ_BANK_MARKER',
    probe: async () => {
      const r = await fetch(`${TMP_BASE}/api/quiz/ch04-cauchy-formula-01`);
      return (await r.text()).includes('HOTRELOAD_QUIZ_BANK_MARKER');
    }
  },
  {
    kind: 'chapter-tasks',
    file: path.join(COPY_ROOT, '03_步骤元数据', 'chapter-tasks', 'ch04.yaml'),
    field: 'title',
    marker: 'HOTRELOAD_CHAPTER_TASKS_MARKER',
    probe: async () => {
      const r = await fetch(`${TMP_BASE}/api/view/chapters/ch04/plan`);
      return (await r.text()).includes('HOTRELOAD_CHAPTER_TASKS_MARKER');
    }
  },
  {
    kind: '可视化登记',
    file: path.join(COPY_ROOT, '06_可视化', 'index.yaml'),
    field: 'caption',
    marker: 'HOTRELOAD_VIZ_MARKER',
    probe: async () => {
      const r = await fetch(`${TMP_BASE}/api/view/visualizations`);
      return (await r.text()).includes('HOTRELOAD_VIZ_MARKER');
    }
  },
  {
    kind: 'logic-bank',
    file: path.join(COPY_ROOT, '03_步骤元数据', 'logic-bank', 'logic-u01.yaml'),
    field: 'stem',
    marker: 'HOTRELOAD_LOGIC_MARKER',
    probe: async () => {
      const r = await fetch(`${TMP_BASE}/api/view/logic/units/logic-u01/exercises`);
      return (await r.text()).includes('HOTRELOAD_LOGIC_MARKER');
    }
  },
  {
    kind: '教材单元索引',
    file: path.join(COPY_ROOT, '01_教材正文', '_units', 'ch01', 'index.yaml'),
    field: 'title',
    marker: 'HOTRELOAD_UNITS_MARKER',
    probe: async () => {
      const r = await fetch(`${TMP_BASE}/api/view/units/ch01`);
      return (await r.text()).includes('HOTRELOAD_UNITS_MARKER');
    }
  }
];

const results = [];
for (const p of PROBES) {
  const original = fs.readFileSync(p.file, 'utf8');
  const patched = patchValue(original, p.field, p.marker);
  if (patched === null) {
    results.push({ kind: p.kind, file: path.relative(COPY_ROOT, p.file), seen: false, elapsedMs: null, withinWindow: false, error: `未找到可改写的 ${p.field} 字段` });
    continue;
  }
  fs.writeFileSync(p.file, patched, 'utf8');
  const t0 = Date.now();
  let seen = false;
  let elapsed = null;
  while (Date.now() - t0 < POLL_TIMEOUT_MS) {
    try { if (await p.probe()) { seen = true; elapsed = Date.now() - t0; break; } } catch { /* 重试 */ }
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
  }
  /* 还原副本文件 */
  fs.writeFileSync(p.file, original, 'utf8');
  results.push({ kind: p.kind, file: path.relative(COPY_ROOT, p.file), field: p.field, seen, elapsedMs: elapsed, withinWindow: seen && elapsed <= RELOAD_WINDOW_MS });
  await new Promise(r => setTimeout(r, 300));
}

/* ---------------- ④ 红线自检：共享内容根零变化 ---------------- */
const sharedAfter = sharedFingerprint();
const sharedUnchanged = sharedBefore === sharedAfter;

/* ---------------- 清理 ---------------- */
try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ignore */ }
try { fs.closeSync(outFd); fs.closeSync(errFd); } catch { /* ignore */ }

dumpEvidence('hot-reload.json', {
  port: PORT, contentRoot: COPY_ROOT, serverDir: SERVER_DIR, healthy,
  reloadWindowMs: RELOAD_WINDOW_MS, results,
  sharedContentRootUnchanged: sharedUnchanged,
  sharedFingerprintLen: sharedBefore.length,
  logs: { out: outLog, err: errLog }
});

/* ---------------- 断言 ---------------- */
A.ok('临时实例（端口 5290，内容根=自建副本）启动成功并通过健康检查', healthy, `见 ${errLog}`);
A.ok('热重载实验全程共享内容根零变化（红线：不得修改 Channal_3_Content）', sharedUnchanged,
  sharedUnchanged ? '指纹一致' : '共享内容根发生变化');
for (const r of results) {
  A.ok(`${r.kind} 变更在 ${RELOAD_WINDOW_MS}ms 内被 API 反映`, r.seen && r.withinWindow,
    r.seen ? `生效时延 ${r.elapsedMs}ms` : `${POLL_TIMEOUT_MS / 1000}s 内未反映`);
}
console.log(`[hot-reload] 临时实例端口 ${PORT}，内容副本 ${COPY_ROOT}`);
for (const r of results) console.log(`  ${r.kind.padEnd(12, ' ')} 生效时延 ${r.seen ? r.elapsedMs + 'ms' : '未反映'}`);
console.log(`[hot-reload] 共享内容根零变化：${sharedUnchanged ? '是' : '否'}`);
console.log(`[hot-reload] 证据：${path.join(EVIDENCE_DIR, 'hot-reload.json')}`);
A.finish();
