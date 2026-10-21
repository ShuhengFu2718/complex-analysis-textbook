/* run-intg.mjs —— 拉起服务端子进程并在其上运行集成验证，最后回收。*/
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srv = spawn('node', ['index.js'], {
  cwd: __dirname,
  env: { ...process.env, PORT: '5175' },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true
});
srv.stdout.on('data', d => process.stdout.write('[srv] ' + d));
srv.stderr.on('data', d => process.stderr.write('[srv-err] ' + d));

const ready = new Promise(resolve => {
  const t = setInterval(async () => {
    try { const r = await fetch('http://localhost:5175/api/me'); if (r.ok) { clearInterval(t); resolve(); } } catch {}
  }, 1000);
  setTimeout(() => { clearInterval(t); resolve(); }, 20000);
});
await ready;
await new Promise(r => setTimeout(r, 1500));
try {
  await import('./verify-quiz-integration.mjs');
} catch (e) {
  console.error('集成验证异常：', e);
} finally {
  srv.kill();
}