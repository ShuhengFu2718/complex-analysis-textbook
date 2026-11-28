/* _probe-env.mjs —— 临时探针（round-03 环境诊断用，非测试用例；交付前删除） */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');   // lanes/e2e → tools/qa/lanes → … → 仓库根
const LAKE = path.join(REPO, 'Channal_3_Content', '02_形式化实现');

/* ① node 子进程能否 spawn git（lake 的依赖检查走的就是这条路） */
{
  const r = spawnSync('git', ['--version'], { encoding: 'utf8', cwd: LAKE, timeout: 30000 });
  console.log('spawnSync git:', 'status=' + r.status, 'err=' + (r.error ? r.error.message : 'none'), 'out=' + (r.stdout || '').trim());
}
{
  const r = spawnSync('cmd', ['/c', 'git', '--version'], { encoding: 'utf8', cwd: LAKE, timeout: 30000 });
  console.log('spawnSync cmd /c git:', 'status=' + r.status, 'err=' + (r.error ? r.error.message : 'none'), 'out=' + (r.stdout || '').trim());
}
/* ② lake env 是否能跑通（含依赖检查） */
{
  const r = spawnSync('lake', ['env', 'printenv', 'LEAN_PATH'], { encoding: 'utf8', cwd: LAKE, timeout: 120000 });
  console.log('lake env printenv LEAN_PATH:', 'status=' + r.status);
  console.log('  stdout:', String(r.stdout || '').trim().slice(0, 200));
  console.log('  stderr:', String(r.stderr || '').trim().slice(0, 300));
}
{
  const r = spawnSync('lake', ['env', 'node', '-e', 'console.log(process.env.LEAN_PATH||"")'], { encoding: 'utf8', cwd: LAKE, timeout: 120000 });
  console.log('lake env node LEAN_PATH:', 'status=' + r.status);
  console.log('  stdout:', String(r.stdout || '').trim().slice(0, 200));
  console.log('  stderr:', String(r.stderr || '').trim().slice(0, 300));
}
