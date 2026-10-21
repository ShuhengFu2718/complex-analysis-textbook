/* run-legacy.mjs —— 既有回归脚本编排：自启动服务端（默认端口 5175）→ 运行指定脚本 → 收尾
 * 用法：node tools/run-legacy.mjs [verify-cookie.mjs|verify-api.mjs|verify-judge.mjs|verify-edition.mjs]
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.LEGACY_PORT || 5175);
const SCRIPT = process.argv[2] || 'verify-cookie.mjs';
const SERVER_DIR = process.env.LEGACY_SERVER_DIR ? path.resolve(process.env.LEGACY_SERVER_DIR) : path.join(ROOT, 'server');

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

if (!await waitHealth()) { console.error('[run-legacy] 服务未就绪'); srv.kill(); process.exit(1); }

const child = spawn(process.execPath, [SCRIPT], { cwd: path.join(ROOT, 'server'), stdio: 'inherit' });
child.on('exit', code => { srv.kill(); process.exit(code || 0); });