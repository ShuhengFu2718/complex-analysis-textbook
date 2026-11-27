/* qa-release-installer-data.mjs —— C# 安装器三态的数据目录处理（○R-08）
 *
 * ○R-08  安装 / 升级 / 卸载 三态下 `server\data` 均被保留（卸载不误删学习记录）
 *
 * 实现方式：**静态判定**（本机不编译/不运行 C# 安装器 —— 它会写 HKCU 注册表与
 * %LOCALAPPDATA%，不适合在隔离工位里跑）。断言对象是仓库里真正发布出去的源码：
 *   winapp_build/installer/CourseAppInstaller.cs   —— 安装 / 卸载核心
 *   winapp_build/stage-installer.ps1               —— 安装包交付说明
 *   winapp_build/stage-payload-v16.ps1             —— 桌面载荷的分层与数据目录
 *   winapp_build/main-src/lib/paths.js             —— 桌面外壳的学习数据落位
 *   winapp_build/main-src/lib/env-builder.js       —— C5_DATA_DIR 注入
 *
 * 用法：node qa-release-installer-data.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const read = (rel) => {
  const p = path.join(REPO, rel);
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
};

const cs = read('winapp_build/installer/CourseAppInstaller.cs');
const stageInstaller = read('winapp_build/stage-installer.ps1');
const stagePayload = read('winapp_build/stage-payload-v16.ps1');
const pathsJs = read('winapp_build/main-src/lib/paths.js');
const envBuilder = read('winapp_build/main-src/lib/env-builder.js');

console.log('⓪ 静态读取安装器相关源码');
A.ok('能读到 C# 安装器源码 CourseAppInstaller.cs', cs.length > 1000, `长度 ${cs.length}`);
A.ok('能读到 stage-installer.ps1', stageInstaller.length > 200, `长度 ${stageInstaller.length}`);
A.ok('能读到 stage-payload-v16.ps1', stagePayload.length > 200, `长度 ${stagePayload.length}`);

/* ================= ① 桌面形态的学习数据落位 ================= */
console.log('① 学习数据落位');
A.ok('R-08 桌面外壳把学习数据落在 payload/user-data（paths.js）',
  /userDataDir\s*=\s*payloadWritable[\s\S]{0,120}join\(payloadRoot,\s*'user-data'\)/.test(pathsJs),
  pathsJs.split(/\r?\n/).filter(l => /user-data/.test(l)).slice(0, 2).join(' | ').slice(0, 160));
A.ok('R-08 后端通过 C5_DATA_DIR 指向该目录（env-builder.js）',
  /C5_DATA_DIR\s*=\s*paths\.userDataDir/.test(envBuilder),
  envBuilder.split(/\r?\n/).filter(l => /C5_DATA_DIR/.test(l)).slice(0, 2).join(' | ').slice(0, 160));
A.ok('R-08 桌面形态的学习数据落位不是 server/data（两者是不同的产品形态）',
  /C5_DATA_DIR\s*=\s*paths\.userDataDir/.test(envBuilder) && !/C5_DATA_DIR\s*=\s*[^;]*server[\\/]data/.test(envBuilder),
  '');

/* ================= ② 安装 / 升级态 ================= */
console.log('② 安装 / 升级态的数据目录处理');
/* 勘误（REL-4）：原切片以 UninstallCore 为终点，但源码里 UninstallCore 声明在 InstallCore
   **之前** ⇒ 切片恒为空（round-05 的「含同长度跳过 = false」输出即此伪影）。
   改以 InstallCore 之后的下一个成员（KillRunningApp）为终点。 */
const installCore = cs.slice(cs.indexOf('internal static void InstallCore'), cs.indexOf('private static void KillRunningApp'));
A.ok('R-08 发行载荷里的数据目录是空目录（stage-payload-v16.ps1 创建 user-data 空目录）',
  /New-Item\s+-ItemType\s+Directory[^\n]*user-data/i.test(stagePayload),
  stagePayload.split(/\r?\n/).filter(l => /user-data/.test(l)).slice(0, 2).join(' | ').slice(0, 160));
A.ok('R-08 载荷清单把 webapp/server/data 登记为「不校验」目录（说明它是运行期数据目录）',
  /webapp\/server\/data/.test(read('winapp_build/adapt-payload-manifest.ps1')),
  '');
/* 覆盖判定：安装器对「同长度」文件跳过复制，对「不同长度」文件覆盖 —— 没有按数据目录豁免 */
const hasLengthSkip = /dstInfo\.Length\s*==\s*srcInfo\.Length/.test(installCore);
const hasDataDirExemption = /user-data|server[\\/]data|userData/i.test(installCore);
console.log(`   InstallCore 含同长度跳过 = ${hasLengthSkip}；含数据目录豁免 = ${hasDataDirExemption}`);
A.ok('R-08 安装 / 升级路径对数据目录有**显式**保护（按数据目录豁免覆盖，而非只靠「源端为空」）',
  hasDataDirExemption,
  hasDataDirExemption ? '' : 'InstallCore 只按「同长度即跳过」判定，不区分数据目录；若发行载荷内出现非空数据目录，升级会覆盖既有学习记录');

/* ================= ③ 卸载态 ================= */
console.log('③ 卸载态的数据目录处理');
const uninstallCore = cs.slice(cs.indexOf('internal static bool UninstallCore'));
A.ok('R-08 卸载核心会删除整个安装目录（含数据目录）',
  /Directory\.Delete\(installDir,\s*true\)/.test(uninstallCore), '');
A.ok('R-08 卸载确认文案明确告知「学习数据将保留至 %APPDATA%」（v1.6.1 起不再「一并删除」）',
  /学习数据/.test(cs) && /保留至/.test(cs) && !/一并删除/.test(cs),
  cs.split(/\r?\n/).filter((l) => /学习数据/.test(l)).slice(0, 2).join(' | ').slice(0, 200));
A.ok('R-08 安装包交付说明同样告知「学习数据自动保留至 uninstall-kept-<时间戳>」',
  /学习数据/.test(stageInstaller) && /uninstall-kept-/.test(stageInstaller),
  stageInstaller.split(/\r?\n/).filter((l) => /学习数据/.test(l)).slice(0, 2).join(' | ').slice(0, 200));
/* v1.6.1 / REL-4：卸载前把 payload\user-data 迁出至 %APPDATA%\PhysicalMathCourse\uninstall-kept-<ts>；
   迁移失败退化为就地保留（keepInPlace，删除阶段跳过该子树）。 */
A.ok('R-08 卸载态保留学习记录（迁出保留 + 就地保留双路径，均不误删）',
  /PreserveUserData/.test(uninstallCore) && /uninstall-kept-/.test(cs) && /keepInPlace/.test(cs)
    && /IsUnderUserData/.test(uninstallCore),
  'PreserveUserData=' + /PreserveUserData/.test(uninstallCore)
    + ' uninstall-kept-=' + /uninstall-kept-/.test(cs)
    + ' keepInPlace=' + /keepInPlace/.test(cs)
    + ' IsUnderUserData=' + /IsUnderUserData/.test(uninstallCore));

const evidence = {
  round: '02', lane: 'release', test: 'installer-data',
  method: '静态判定（不编译/不运行 C# 安装器，避免写 HKCU 注册表与 %LOCALAPPDATA%）',
  files: {
    installer: 'winapp_build/installer/CourseAppInstaller.cs',
    stageInstaller: 'winapp_build/stage-installer.ps1',
    stagePayload: 'winapp_build/stage-payload-v16.ps1',
    pathsJs: 'winapp_build/main-src/lib/paths.js',
    envBuilder: 'winapp_build/main-src/lib/env-builder.js',
  },
  hasLengthSkip, hasDataDirExemption,
  uninstallDeletesWholeInstallDir: /Directory\.Delete\(installDir,\s*true\)/.test(uninstallCore),
};
const ev = dumpEvidence('installer-data.json', evidence);
console.log(`   证据：${ev}`);
A.finish();
