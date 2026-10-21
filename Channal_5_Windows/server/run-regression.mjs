/* run-regression.mjs —— 自拉起服务端口，复跑既有回归基线脚本（web 版），汇总结果。
 * 覆盖：verify-api(17) / verify-judge(8) / verify-cookie / verify-edition(2) / verify-quiz-full ch06（抽样权威自验）。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEDGER = path.resolve(__dirname, '../../.codeartsdoer/specs/quizbank_review/ledger');
fs.mkdirSync(LEDGER, { recursive: true });

const srv = spawn('node', ['index.js'], { cwd: __dirname, env: { ...process.env, PORT: '5175' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let srvLog = '';
srv.stdout.on('data', d => { srvLog += d; });
srv.stderr.on('data', d => { srvLog += d; });

await new Promise(r => { const t = setInterval(async () => { try { const x = await fetch('http://localhost:5175/api/me'); if (x.ok) { clearInterval(t); r(); } } catch {} }, 1000); setTimeout(() => { clearInterval(t); r(); }, 20000); });
await new Promise(r => setTimeout(r, 1200));

function runScript(file, extraArgs = []) {
  return new Promise(resolve => {
    const p = spawn('node', [file, ...extraArgs], { cwd: __dirname, windowsHide: true });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('close', code => resolve({ file, code, out }));
  });
}

const targets = ['verify-api.mjs', 'verify-judge.mjs', 'verify-cookie.mjs', 'verify-edition.mjs'];
const results = [];
for (const t of targets) {
  const r = await runScript(t);
  const mPass = (r.out.match(/\bPASS\b/g) || []).length;
  const mFail = (r.out.match(/\bFAIL\b/g) || []).length;
  results.push({ script: t, exitCode: r.code, pass: mPass, fail: mFail, tail: r.out.split('\n').filter(Boolean).slice(-3).join(' | ') });
  console.log(`[${t}] exit=${r.code} PASS=${mPass} FAIL=${mFail}`);
}

/* 权威内容自验抽样：verify-quiz-full ch06（真实 Lean 判卷链路） */
const qf = await runScript('verify-quiz-full.mjs', ['ch06']);
const qfPass = (qf.out.match(/ passed,/g) || []).length;
results.push({ script: 'verify-quiz-full.mjs ch06', exitCode: qf.code, tail: qf.out.split('\n').filter(Boolean).slice(-6).join(' | ') });
console.log(`[verify-quiz-full.mjs ch06] exit=${qf.code}`);
console.log(qf.out.split('\n').filter(l => /passed|FAIL|登记|闭合/.test(l)).slice(-8).join('\n'));

const summary = {
  schemaVersion: '1.0', generatedAt: new Date().toISOString(), source: 'run-regression.mjs',
  edition: 'web', serverLog: srvLog.split('\n').filter(Boolean),
  results,
  verdict: results.every(r => r.exitCode === 0) ? 'PASS' : 'FAIL'
};
fs.writeFileSync(path.join(LEDGER, 'regression.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log('\n回归基线汇总：', summary.verdict);
srv.kill();