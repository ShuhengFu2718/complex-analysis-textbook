/* run-local.mjs —— 临时切 edition=local，跑 verify-local.mjs，随后原样还原 edition.json（web）。*/
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEDGER = path.resolve(__dirname, '../../.codeartsdoer/specs/quizbank_review/ledger');
const editionFile = path.join(__dirname, 'edition.json');
const backup = fs.readFileSync(editionFile, 'utf8');
const localEdition = JSON.stringify({
  edition: 'local', identity: 'local-file', dataManagement: true,
  about: { version: 'v1.4', editionLabel: '本地版', dataLocations: ['本机分桶文件 server/data/learners/<id>.json'], purgeNote: '本版为本地版：可通过工具栏「设置 → 数据管理」按类清除学习数据（清除后不可恢复，身份标识保留）。' }
}, null, 2);
const noBom = new TextEncoder().encode(localEdition);
fs.writeFileSync(editionFile, noBom);

const srv = spawn('node', ['index.js'], { cwd: __dirname, env: { ...process.env, PORT: '5175' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let srvLog = '';
srv.stdout.on('data', d => { srvLog += d; });
srv.stderr.on('data', d => { srvLog += d; });
await new Promise(r => { const t = setInterval(async () => { try { const x = await fetch('http://localhost:5175/api/me'); if (x.ok) { clearInterval(t); r(); } } catch {} }, 1000); setTimeout(() => { clearInterval(t); r(); }, 20000); });
await new Promise(r => setTimeout(r, 1200));

function run(file) { return new Promise(res => { const p = spawn('node', [file], { cwd: __dirname, windowsHide: true }); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('close', c => res({ code: c, out: o })); }); }

const local = await run('verify-local.mjs');
const judgeLocal = await run('verify-judge.mjs'); // 两版判卷一致性（local 版复跑）
console.log(`[verify-local.mjs] exit=${local.code}`); console.log(local.out.trim());
console.log(`[verify-judge.mjs @local] exit=${judgeLocal.code} PASS=${(judgeLocal.out.match(/\bPASS\b/g) || []).length} FAIL=${(judgeLocal.out.match(/\bFAIL\b/g) || []).length}`);
srv.kill();

/* 还原 web edition */
fs.writeFileSync(editionFile, backup);
const restored = fs.readFileSync(editionFile, 'utf8');
console.log(`edition.json restored = ${restored === backup}`);

const summary = {
  schemaVersion: '1.0', generatedAt: new Date().toISOString(), source: 'run-local.mjs',
  verifyLocal: { exitCode: local.code, pass: (local.out.match(/\bPASS\b/g) || []).length, fail: (local.out.match(/\bFAIL\b/g) || []).length, out: local.out },
  verifyJudgeLocal: { exitCode: judgeLocal.code, pass: (judgeLocal.out.match(/\bPASS\b/g) || []).length, fail: (judgeLocal.out.match(/\bFAIL\b/g) || []).length }
};
fs.writeFileSync(path.join(LEDGER, 'regression-local.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log('回归基线（local 版）汇总：', local.code === 0 && judgeLocal.code === 0 ? 'PASS' : 'FAIL');