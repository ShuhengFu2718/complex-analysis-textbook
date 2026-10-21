// diag-server-spawn.mjs - diagnose index.js spawn lifecycle
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srv = spawn('node', ['index.js'], { cwd: __dirname, env: { ...process.env, PORT: '5175' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let out = '', err = '';
srv.stdout.on('data', (d) => { out += d; });
srv.stderr.on('data', (d) => { err += d; });
srv.on('exit', (code, sig) => console.log(`[srv EXIT] code=${code} sig=${sig}`));
srv.on('error', (e) => console.log(`[srv ERROR] ${e.message}`));

const t0 = Date.now();
const timer = setInterval(async () => {
  const el = Date.now() - t0;
  try {
    const r = await fetch('http://localhost:5175/api/me');
    console.log(`[${el}ms] /api/me -> ${r.status}`);
    if (r.ok) {
      // server alive: probe textbook then exit
      try {
        const r2 = await fetch('http://localhost:5175/api/textbook/ch00');
        console.log(`[${Date.now() - t0}ms] /api/textbook/ch00 -> ${r2.status}`);
      } catch (e) { console.log(`textbook fetch failed: ${e.message} ${e.cause ? e.cause.message : ''}`); }
      clearInterval(timer);
      srv.kill();
      setTimeout(() => { console.log('--- stderr head ---'); console.log(err.split('\n').slice(0, 8).join('\n')); console.log('--- stdout head ---'); console.log(out.split('\n').slice(0, 5).join('\n')); process.exit(0); }, 500);
    }
  } catch (e) {
    console.log(`[${el}ms] fetch failed: ${e.message} ${e.cause ? e.cause.message : ''}`);
    if (el > 20000) { clearInterval(timer); srv.kill(); process.exit(2); }
  }
}, 1500);