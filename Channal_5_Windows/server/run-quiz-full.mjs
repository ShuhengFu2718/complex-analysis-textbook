/* run-quiz-full.mjs —— 自拉起服务端，独立复跑 verify-quiz-full.mjs 全量 7 章，输出归档 ledger/quiz-full.log。*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEDGER = path.resolve(__dirname, '../../.codeartsdoer/specs/quizbank_review/ledger');
const srv = spawn('node', ['index.js'], { cwd: __dirname, env: { ...process.env, PORT: '5175' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let srvLog = '';
srv.stdout.on('data', d => { srvLog += d; });
srv.stderr.on('data', d => { srvLog += d; });
await new Promise(r => { const t = setInterval(async () => { try { const x = await fetch('http://localhost:5175/api/me'); if (x.ok) { clearInterval(t); r(); } } catch {} }, 1000); setTimeout(() => { clearInterval(t); r(); }, 20000); });
await new Promise(r => setTimeout(r, 1200));

const p = spawn('node', ['verify-quiz-full.mjs'], { cwd: __dirname, windowsHide: true });
let out = '';
const logStream = fs.createWriteStream(path.join(LEDGER, 'quiz-full.log'), { encoding: 'utf8' });
p.stdout.on('data', d => { out += d; logStream.write(d); });
p.stderr.on('data', d => { out += d; logStream.write(d); });
const code = await new Promise(res => p.on('close', res));
logStream.end();
srv.kill();
const m = out.match(/(\d+) passed, (\d+) failed/);
const registered = [...out.matchAll(/登记 (\d+)/g)].reduce((a, x) => a + (+x[1]), 0);
const skipped = [...out.matchAll(/跳过 (\d+)/g)].reduce((a, x) => a + (+x[1]), 0);
const closed = /闭合校验（登记\+跳过=110）：PASS/.test(out);
fs.writeFileSync(path.join(LEDGER, 'quiz-full.json'), JSON.stringify({
  schemaVersion: '1.0', generatedAt: new Date().toISOString(), source: 'run-quiz-full.mjs',
  exitCode: code, passed: m ? +m[1] : null, failed: m ? +m[2] : null,
  staticIssues: (out.match(/静态自检问题：(\d+)/) || [, null])[1],
  closed, serverLog: srvLog.split('\n').filter(Boolean)
}, null, 2), 'utf8');
console.log(`\n[verify-quiz-full] exit=${code} passed=${m ? m[1] : '?'} failed=${m ? m[2] : '?'} closed=${closed}`);