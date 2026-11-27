/* 差分对拍：同一批代码分别走旧 CLI 路径与新 LSP 路径，逐项比对 ok / 诊断 / 行列 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { initCompiler, runLean, parseDiagnostics, parseGoal, compilerStats, hasSorryWarning } from './compile.js';
import { LAKE_DIR } from './config.js';
const PRELUDE = ['import Mathlib', 'import ComplexToolkit', '', 'set_option autoImplicit false', 'set_option relaxedAutoImplicit false', ''];

const CASES = [
  ['合法', 'example : (1 : ℂ) + 1 = 2 := by norm_num'],
  ['sorry', 'example : (1 : ℂ) + 1 = 2 := by sorry'],
  ['类型错', 'example : (1 : ℂ) + 1 = 3 := by norm_num'],
  ['未知标识', 'example : True := by exact nonexistentFn'],
  ['未知 tactic', 'example : True := by frobnicate'],
  ['缺 tactic', 'example : True := by'],
  ['未解目标', 'example : (1 : ℕ) = 2 := by\n  trivial'],
  ['语法乱码', 'example : True := by ((( '],
  ['声明重复', 'example : True := trivial\nexample : True := trivial'],
  ['空代码', '   '],
  ['多行证明', 'example : (1 : ℂ) + 1 = 2 := by\n  have h : (1 : ℂ) = 1 := by simp\n  simp [h]'],
  ['Complex 库', 'example : (Complex.exp 0) = 1 := by simp']
];

/* 旧路径基准：与原 compile.js 完全相同的源码拼装与解析 */
function cliBaseline(tag, code) {
  return new Promise(resolve => {
    const src = [...PRELUDE, `-- ${tag}`, String(code), ''].join('\n');
    const dir = path.join(process.env.TEMP, 'c5-diff');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `d${Date.now()}-${Math.random().toString(36).slice(2)}.lean`);
    fs.writeFileSync(file, src, 'utf8');
    const t0 = Date.now();
    const child = spawn('lake', ['env', 'lean', file], { cwd: LAKE_DIR, windowsHide: true });
    let raw = '';
    const timer = setTimeout(() => child.kill(), 120000);
    const finish = r => { clearTimeout(timer); fs.rmSync(file, { force: true }); resolve(r); };
    child.stdout.on('data', d => { raw += d; });
    child.stderr.on('data', d => { raw += d; });
    child.on('error', e => finish({ ok: false, raw: '', output: e.message, ms: Date.now() - t0 }));
    /* CLI 基准的 ok 口径必须与服务端一致：编译退出码 0 仍可能带 sorry/admit 警告（QA-01-comp-001）。
       旧实现只判退出码，与修正后的服务端判据漂移 → 对拍在 sorry 用例上恒红。 */
    child.on('close', code => finish({ ok: code === 0 && !hasSorryWarning(raw), raw, output: raw, ms: Date.now() - t0 }));
  });
}

const norm = ds => ds.map(d => `${d.level}@${d.line}:${d.column}:${d.message}`).sort().join(' | ');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};

console.log('启动工作池…');
initCompiler();
for (let i = 0; i < 180; i++) {
  const s = compilerStats();
  if (s.workers.length && s.workers.every(w => w.ready)) break;
  await new Promise(r => setTimeout(r, 1000));
}
/* 必须硬断言工作池真的起来了（QA-01-formal-009）：本脚本对拍的是「CLI 路径 vs LSP 路径」，
   若因环境原因静默降级为 CLI vs CLI，断言恒真 —— 回归形同虚设。 */
const mode = compilerStats().mode;
if (mode !== 'lsp') {
  console.error(`[verify-compile-parity] 环境不满足：工作池未启用（compiler.mode=${mode}）。`);
  console.error('  原因通常是 LEAN_PATH 未能解析 → 退回串行编译路径，本脚本将退化为自比、断言恒真。');
  console.error('  解决：确认 `lake env node -e "console.log(process.env.LEAN_PATH)"` 能取到 LEAN_PATH。');
  process.exit(2);
}
console.log('工作池就绪\n');

for (const [name, code] of CASES) {
  const cli = await cliBaseline('diff', code);
  const lsp = await runLean({ kind: 'judge', tag: 'diff', code });
  const cliD = parseDiagnostics(cli.raw);
  const lspD = parseDiagnostics(lsp.raw);
  const cliSet = new Set(cliD.map(d => `${d.level}@${d.line}:${d.column}:${d.message}`));
  const lspSet = new Set(lspD.map(d => `${d.level}@${d.line}:${d.column}:${d.message}`));
  /* CLI 诊断必须逐条出现在 LSP 结果中；LSP 允许更多（旧正则匹配不上 error(子类型) 形式） */
  const covered = [...cliSet].every(s => lspSet.has(s));
  const same = cli.ok === lsp.ok && covered
    && JSON.stringify(parseGoal(cli.raw)) === JSON.stringify(parseGoal(lsp.raw));
  check(`对拍 ${name}`, same,
    `\n     CLI ok=${cli.ok} ${norm(cliD) || '(无诊断)'} goal=${JSON.stringify(parseGoal(cli.raw))}` +
    `\n     LSP ok=${lsp.ok} ${norm(lspD) || '(无诊断)'} goal=${JSON.stringify(parseGoal(lsp.raw))}`);
  console.log(`     ${name}: CLI ${cli.ms}ms / LSP ${lsp.ms}ms`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
