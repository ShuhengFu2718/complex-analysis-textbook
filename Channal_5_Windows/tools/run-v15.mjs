/* run-v15.mjs —— v1.5 能力断言编排：自启动服务端 → 运行断言 → 收尾
 * 用法：node tools/run-v15.mjs
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.V15_PORT || 5180);
/* 可选：指定被验证的服务端目录（用于双发行版对等核验） */
const SERVER_DIR = process.env.V15_SERVER_DIR ? path.resolve(process.env.V15_SERVER_DIR) : path.join(ROOT, 'server');

const srv = spawn(process.execPath, ['index.js'], {
  cwd: SERVER_DIR,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe']
});
srv.stdout.on('data', d => process.stdout.write('[srv] ' + d));
srv.stderr.on('data', d => process.stderr.write('[srv-err] ' + d));

async function waitHealth() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://localhost:${PORT}/api/health`); if (r.ok) return true; } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}

const ready = await waitHealth();
if (!ready) { console.error('[run-v15] 服务未就绪'); srv.kill(); process.exit(1); }
console.log(`[run-v15] 服务就绪 http://localhost:${PORT}\n`);

const child = spawn(process.execPath, [path.join(ROOT, 'verify-v15.mjs'), `http://localhost:${PORT}`], { stdio: 'inherit' });
child.on('exit', code => { srv.kill(); process.exit(code || 0); });