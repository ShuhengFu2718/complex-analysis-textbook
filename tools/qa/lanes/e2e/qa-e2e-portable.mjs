/* qa-e2e-portable.mjs —— e2e：随行可用（解压即用、不依赖本机环境、离线、可拷走）
 *
 * 背景：
 *   v1.6.1 起发行包内自带 node 运行时（runtime\node.exe），目标形态是「解压到任何一台
 *   Windows 10+ 机器，双击 start.ps1 就能用」，不要求目标机装 Node，也不要求联网。
 *   这条能力靠三个脚本协同：pack-release 注入运行时、start.ps1 优先用包内运行时、
 *   publish 的第 ⑪ 项门禁兜底。只要任意一环回退，包就会在「没有 Node 的机器」上起不来，
 *   而这种缺陷在本机（PATH 里有 node）永远暴露不出来 —— 所以需要一条源码级防线。
 *
 * 覆盖点：
 *   ① 启动脚本优先用包内 runtime\node.exe，且缺失时回退系统 node（降级不阻塞）；
 *   ② 启动脚本的就绪窗口足够长（打包机冷启 ~2.5 s，杀软/低速盘下仍需余量），
 *      10 s 的老窗口会把刚起来的服务判死并杀掉；
 *   ③ 打包脚本能注入运行时、版本不足/缺失时明确报错，并留出「不带运行时」的出口；
 *   ④ 打包脚本落 pack-<版本>.json 报告，publish 第 ⑪ 项据此 + zip 条目双重断言；
 *   ⑤ 无 .lake/build 的机器上判卷探测必须快速降级，不能拖慢启动（曾实测拖到 ~30 s）；
 *   ⑥ 发行版 README 写明「随行使用」：拷到别的电脑、不需要联网、不需要装运行环境；
 *   ⑦ 前端产物不引用外网资源（离线可用的前提）。
 *
 * 只测不改：只读源码与构建产物，不发请求，不启停服务。
 * 运行：node qa-e2e-portable.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log('[qa-e2e-portable] 仓库根：' + REPO);

function read(rel) {
  try { return fs.readFileSync(path.join(REPO, rel), 'utf8'); } catch { return null; }
}

/* ---------------- ① 启动脚本：优先包内运行时 ---------------- */
console.log('\n① 启动脚本的运行时选择');
const start = read(path.join('Channal_5_Windows', 'packaging', 'start.ps1'));
A.ok('start.ps1 可读', !!start);
if (start) {
  A.ok('start.ps1 优先使用包内 runtime\\node.exe', /Join-Path\s+\$root\s+'runtime\\node\.exe'/.test(start));
  A.ok('start.ps1 在包内运行时缺失时回退系统 node',
    /if\s*\(\s*-not\s*\(\s*Test-Path\s+\$node\s*\)\s*\)\s*\{\s*\$node\s*=\s*'node'\s*\}/.test(start));
}

/* ---------------- ② 就绪窗口 ---------------- */
console.log('\n② 就绪轮询窗口');
if (start) {
  const loop = start.match(/for\s*\(\s*\$i\s*=\s*0;\s*\$i\s*-lt\s*(\d+);\s*\$i\+\+\s*\)/);
  const sleepMs = start.match(/Start-Sleep\s+-Milliseconds\s+(\d+)/);
  const windowSec = loop && sleepMs ? (Number(loop[1]) * Number(sleepMs[1])) / 1000 : 0;
  A.ok(`就绪窗口 ≥ 30 s（实测 ${windowSec} s）`, windowSec >= 30, `window=${windowSec}s`);
  A.ok('失败文案与窗口一致（写明秒数）', /服务未能在\s*\d+\s*秒内就绪/.test(start));
}

/* ---------------- ③ 打包脚本：运行时注入与出口 ---------------- */
console.log('\n③ pack-release 的运行时注入');
const pack = read(path.join('tools', 'update', 'pack-release.ps1'));
A.ok('pack-release.ps1 可读', !!pack);
if (pack) {
  A.ok('提供 -RuntimeNodePath 指定运行时', /\[string\]\$RuntimeNodePath/.test(pack));
  A.ok('提供 -WithoutRuntime 小包出口', /\[switch\]\$WithoutRuntime/.test(pack));
  A.ok('复制运行时到 stage\\runtime\\node.exe', /\$runtimeDir/.test(pack) && /node\.exe/.test(pack));
  A.ok('运行时缺失/版本过低有独立错误码',
    /E_RUNTIME_MISSING/.test(pack) && /E_RUNTIME_VERSION/.test(pack));
  A.ok('运行时最低版本为 18', /runtimeMajor\s*-lt\s*18/.test(pack));
  A.ok('运行时段在压缩之前（否则打完包才复制）',
    pack.indexOf('随行运行时') > 0 && pack.indexOf('随行运行时') < pack.indexOf('压缩为发布包'));
}

/* ---------------- ④ 打包报告与发布门禁 ---------------- */
console.log('\n④ pack 报告与 publish 第 ⑪ 项');
if (pack) {
  A.ok('写出 pack-<版本>.json 报告', /\('pack-' \+ \$Version \+ '\.json'\)/.test(pack) && /runtime/.test(pack));
  A.ok('报告记录 timestampNormalized（zip 时间戳归一化结果）', /timestampNormalized/.test(pack));
}
const publish = read(path.join('tools', 'update', 'publish.ps1'));
A.ok('publish.ps1 可读', !!publish);
if (publish) {
  A.ok('publish 有「随行可用」检查项', /随行可用/.test(publish));
  A.ok('publish 读 pack 报告断言 runtime.included', /pack-.*\.json/.test(publish) && /runtime\.included|runtime\\\.included/.test(publish));
  A.ok('publish 直接读 zip 条目校验 runtime/node.exe 与 start.ps1',
    /ZipFile/.test(publish) && /runtime\/node\.exe/.test(publish) && /start\.ps1/.test(publish));
}

/* ---------------- ⑤ 无判卷环境时快速降级 ---------------- */
console.log('\n⑤ 判卷环境探测的快速降级');
const compile = read(path.join('Channal_5_Windows', 'server', 'compile.js'));
A.ok('compile.js 可读', !!compile);
if (compile) {
  A.ok('无 .lake/build 时直接判为未配置（不做 spawnSync 探测）',
    /if\s*\(\s*!LAKE_DIR\s*\|\|\s*!fs\.existsSync\(\s*path\.join\(\s*LAKE_DIR,\s*'\.lake',\s*'build'\s*\)\s*\)\s*\)\s*return null/.test(compile));
  A.ok('探测超时不再是 60 s 量级', !/timeout:\s*60000/.test(compile));
}

/* ---------------- ⑥ 发行版 README 的随行说明 ---------------- */
console.log('\n⑥ 发行版说明');
const readme = read(path.join('Channal_5_Windows', 'packaging', 'README.md'));
A.ok('packaging/README.md 可读', !!readme);
if (readme) {
  A.ok('有「随行使用」小节', /##\s*随行使用/.test(readme));
  A.ok('写明不需要联网', /不需要联网|无需联网|离线/.test(readme));
  A.ok('写明可拷到别的电脑/U 盘', /拷到|U 盘|移动硬盘/.test(readme));
  A.ok('写明无需安装运行环境', /无需安装|不需要安装/.test(readme));
}

/* ---------------- ⑦ 前端产物不引用外网资源 ---------------- */
console.log('\n⑦ 前端产物的外网依赖');
const dist = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
if (!fs.existsSync(dist)) {
  A.ok('未构建前端产物，跳过外网资源扫描', true, 'dist 不存在');
} else {
  const hits = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) { walk(fp); continue; }
      if (!/\.(html|css|js)$/i.test(e.name)) continue;
      const txt = fs.readFileSync(fp, 'utf8');
      /* 只认真正会发起加载的引用：src="http… / href="http… / url(http… */
      for (const m of txt.matchAll(/(?:src|href)\s*=\s*["']https?:\/\/|url\(\s*["']?https?:\/\//g)) {
        hits.push(path.relative(dist, fp) + ' … ' + txt.slice(m.index, m.index + 40).replace(/\s+/g, ' '));
      }
    }
  };
  walk(dist);
  A.ok('dist 无外网 src/href/url 引用', hits.length === 0, hits.slice(0, 3).join(' | '));
}

console.log('');
A.finish();
