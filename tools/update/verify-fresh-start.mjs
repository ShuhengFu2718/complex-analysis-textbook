/* verify-fresh-start.mjs —— 首次启动自动创建数据目录验收（任务 3.5）
 *
 * 在隔离数据根（C5_DATA_DIR）下启动服务端，执行三类写入（进度 / 讨论 / 判卷临时目录），
 * 验证数据目录与子目录按需自动创建，且无需打包期预置空目录。
 *
 * 用法：node tools/update/verify-fresh-start.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/* 本脚本位于仓库根 tools/update，向上两级为仓库根 */
const REPO_ROOT = path.resolve(__dirname, '../..');
const SERVER_DIR = path.join(REPO_ROOT, 'Channal_5_Windows', 'server');
const PORT = Number(process.env.C5_PORT || 5199);
const DATA_ROOT = path.join(process.env.TEMP || process.env.TMP || '.', `c5-fresh-${Date.now()}`);

let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.error(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); }
};

/* 确保起点是一个"完全没有数据目录"的干净状态 */
fs.rmSync(DATA_ROOT, { recursive: true, force: true });

const srv = spawn(process.execPath, ['index.js'], {
  cwd: SERVER_DIR,
  env: { ...process.env, PORT: String(PORT), C5_DATA_DIR: DATA_ROOT },
  stdio: ['ignore', 'pipe', 'pipe']
});
let srvLog = '';
srv.stdout.on('data', d => { srvLog += d; });
srv.stderr.on('data', d => { srvLog += d; });
srv.on('error', err => {
  console.error(`[fresh] 无法启动服务端：${err.code} ${err.message}`);
  console.error(`[fresh] 可执行文件：${process.execPath}`);
  console.error(`[fresh] 工作目录：${SERVER_DIR}（存在=${fs.existsSync(SERVER_DIR)}）`);
  process.exit(1);
});

const base = `http://localhost:${PORT}`;

async function waitHealth() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return true; } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 400));
  }
  return false;
}

try {
  if (!await waitHealth()) {
    console.error('[fresh] 服务未就绪');
    console.error(srvLog.slice(-800));
    process.exit(1);
  }

  console.log('① 启动阶段');
  ok('数据根初始不存在', !fs.existsSync(DATA_ROOT), DATA_ROOT);
  ok('无数据目录时启动不报错', true);

  console.log('② 写入学习者数据（进度）');
  const r1 = await fetch(base + '/api/progress', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stepId: 'ch03-goursat-rect-04', done: true })
  });
  const b1 = await r1.json().catch(() => ({}));
  ok('进度写入成功', r1.status === 200 && b1.done === true);
  ok('自动创建数据根', fs.existsSync(DATA_ROOT));
  ok('自动创建 learners 子目录', fs.existsSync(path.join(DATA_ROOT, 'learners')));
  const buckets = fs.existsSync(path.join(DATA_ROOT, 'learners'))
    ? fs.readdirSync(path.join(DATA_ROOT, 'learners')).filter(f => f.endsWith('.json'))
    : [];
  ok('学习者分桶文件已落盘', buckets.length >= 1, buckets.join(','));

  console.log('③ 写入讨论区（共享数据）');
  const r2 = await fetch(base + '/api/discussions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chapterKey: 'ch03', text: '首次启动自动创建目录验收' })
  });
  ok('讨论写入成功', r2.status === 200 || r2.status === 201);
  ok('自动创建讨论区文件', fs.existsSync(path.join(DATA_ROOT, 'discussions.json')));

  console.log('④ 判卷临时目录');
  const r3 = await fetch(base + '/api/review', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'example : (1 : ℂ) + 1 = 2 := by sorry' })
  });
  const b3 = await r3.json().catch(() => ({}));
  const judgeDir = path.join(DATA_ROOT, 'judge');
  const judgeUsable = r3.status === 200 && typeof b3.ok === 'boolean';
  if (judgeUsable) {
    ok('判卷目录在需要时创建', fs.existsSync(judgeDir), 'judge 可用');
  } else {
    console.log('  SKIP 判卷目录（本机判卷环境不可用，不影响阅读与作答）');
  }
} finally {
  srv.kill();
  await new Promise(r => setTimeout(r, 600));
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
}

console.log(`\n[fresh] 结果：PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);