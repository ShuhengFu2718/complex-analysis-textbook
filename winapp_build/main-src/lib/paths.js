'use strict';

/**
 * @fileoverview 包内路径解析：以 Electron app 目录为基准推导应用各层路径，并判定可写落位。
 * 纯计算 + 一次可写探测，无副作用外溢（探测文件即时删除）。
 */

const path = require('node:path');
const fs = require('node:fs');
const { app } = require('electron');

/**
 * 判定目录是否可写（尝试创建临时文件后立即删除）。
 * @param {string} dir 目标目录
 * @returns {boolean} 可写返回 true
 */
function isWritable(dir) {
  const probe = path.join(dir, `.write-probe-${process.pid}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probe, 'probe');
    fs.unlinkSync(probe);
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * 解析应用各层关键路径。
 * @returns {{
 *   exeDir: string, resourcesApp: string, payloadRoot: string, contentRoot: string,
 *   leanBin: string, gitCmd: string, system32: string,
 *   payloadWritable: boolean, userDataDir: string, logDir: string
 * }} 路径集合
 */
function resolvePaths() {
  // 以 app.getAppPath() 为基准（= <Dist_Windows>\resources\app），上两级为交付根。
  // 不依赖 process.execPath：可执行文件被重命名或以参数方式加载 app 时仍能正确定位。
  const resourcesApp = app.getAppPath();
  const exeDir = path.resolve(resourcesApp, '..', '..');
  const payloadRoot = path.join(exeDir, 'payload');
  // 教材内容根（v1.6.0 后端按内容目录直接读取；与 payloadRoot 同级）
  const contentRoot = path.join(payloadRoot, 'Channal_3_Content');
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';

  const payloadWritable = isWritable(payloadRoot);
  const fallbackRoot = path.join(
    process.env.APPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Roaming'),
    'PhysicalMathCourse'
  );
  const userDataDir = payloadWritable
    ? path.join(payloadRoot, 'user-data')
    : fallbackRoot;
  const logDir = payloadWritable
    ? path.join(payloadRoot, 'logs')
    : path.join(fallbackRoot, 'logs');

  return {
    exeDir,
    resourcesApp,
    payloadRoot,
    contentRoot,
    leanBin: path.join(exeDir, 'runtime', 'lean', 'bin'),
    gitCmd: path.join(exeDir, 'runtime', 'git', 'cmd'),
    system32: path.join(systemRoot, 'System32'),
    payloadWritable,
    userDataDir,
    logDir,
  };
}

module.exports = { resolvePaths, isWritable };