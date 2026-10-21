/* verify-portable.mjs —— 发行版可移植性验收（任务 3.6）
 *
 * 把安装目录复制到仓库外的两个位置（短路径、含空格路径），分别启动并验证核心接口，
 * 确认内容根与数据根均按安装目录自身解析，不依赖仓库布局。
 *
 * 用法：node tools/update/verify-portable.mjs [源安装目录]
 *   缺省源目录为 Channel5-Local。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const SOURCE = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(REPO_ROOT, 'Channel5-Local');

const BASE_TMP = process.env.LOCALAPPDATA || process.env.TEMP || '.';
const CASES = [
  { name: '短路径', dir: path.join(BASE_TMP, 'c5-portable', 'Channel5-Local'), port: 5201 },
  { name: '含空格路径', dir: path.join(BASE_TMP, 'c5 portable', 'Channel5-Local'), port: 5202 }
];

let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.error(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); }
};

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyTree(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

async function waitHealth(base) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return true; } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 400));
  }
  return false;
}

if (!fs.existsSync(path.join(SOURCE, 'server', 'index.js'))) {
  console.error(`[portable] 源安装目录无效：${SOURCE}`);
  process.exit(1);
}

for (const c of CASES) {
  console.log(`\n① ${c.name}：${c.dir}`);

  fs.rmSync(c.dir, { recursive: true, force: true });
  copyTree(SOURCE, c.dir);
  ok('安装目录已复制到仓库外', fs.existsSync(path.join(c.dir, 'server', 'index.js')));

  const srv = spawn(process.execPath, ['index.js'], {
    cwd: path.join(c.dir, 'server'),
    env: { ...process.env, PORT: String(c.port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  srv.stdout.on('data', d => { log += d; });
  srv.stderr.on('data', d => { log += d; });
  srv.on('error', err => { log += `SPAWN-ERROR ${err.code} ${err.message}`; });

  const base = `http://localhost:${c.port}`;
  try {
    const ready = await waitHealth(base);
    ok('服务启动成功', ready, ready ? '' : log.slice(-300));
    if (ready) {
      const health = await (await fetch(base + '/api/health')).json().catch(() => ({}));
      ok('/api/health 返回 ok', health.ok === true);

      const edition = await (await fetch(base + '/api/edition')).json().catch(() => ({}));
      ok('/api/edition 可读且版本为三段式', /^\d+\.\d+\.\d+$/.test(String(edition?.about?.version || '')),
        `version=${edition?.about?.version}`);

      const outline = await (await fetch(base + '/api/outline')).json().catch(() => ({}));
      ok('/api/outline 含课程结构', Array.isArray(outline.chapters) && outline.chapters.length > 0,
        `chapters=${(outline.chapters || []).length}`);

      const tb = await (await fetch(base + '/api/textbook/ch03')).json().catch(() => ({}));
      ok('/api/textbook 可读', String(tb.markdown || '').length > 500, `len=${String(tb.markdown || '').length}`);

      const viz = await (await fetch(base + '/api/view/visualizations')).json().catch(() => ({}));
      ok('/api/view/visualizations 可读', typeof viz.total === 'number', `total=${viz.total}`);

      /* 数据写入必须落在安装目录内，而不是仓库 */
      await fetch(base + '/api/progress', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepId: 'ch03-goursat-rect-04', done: true })
      }).catch(() => {});
      const localData = path.join(c.dir, 'server', 'data');
      ok('数据写入落在安装目录内', fs.existsSync(localData), localData);
    }
  } finally {
    srv.kill();
    await new Promise(r => setTimeout(r, 600));
  }
}

/* 清理：只删除本次创建的临时安装目录 */
for (const c of CASES) {
  try { fs.rmSync(path.dirname(c.dir), { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\n[portable] 结果：PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);