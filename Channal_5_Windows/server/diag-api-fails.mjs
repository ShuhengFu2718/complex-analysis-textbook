// diag-api-fails.mjs - start server, run verify-api.mjs, capture full output
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srv = spawn('node', ['index.js'], { cwd: __dirname, env: { ...process.env, PORT: '5175' }, stdio: 'ignore', windowsHide: true });
await new Promise((r) => { const t = setInterval(async () => { try { const x = await fetch('http://localhost:5175/api/me'); if (x.ok) { clearInterval(t); r(); } } catch {} }, 800); setTimeout(() => { clearInterval(t); r(); }, 25000); });
const p = spawn('node', ['verify-api.mjs'], { cwd: __dirname, stdio: 'inherit', windowsHide: true });
p.on('exit', (code) => { srv.kill(); console.log(`verify-api exit=${code}`); process.exit(code || 0); });