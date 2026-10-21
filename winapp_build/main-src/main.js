'use strict';

/**
 * @fileoverview Electron 主进程入口：生命周期编排。
 * 流程：单实例锁 → 路径解析 → 日志初始化 → 启动前置自检 → 端口探测 →
 * 环境构造 → 拉起后端（Electron Node 模式）→ 健康探测 → 创建窗口 → 退出回收。
 */

const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const { resolvePaths } = require('./lib/paths');
const { initLogger, log, getLogFile } = require('./lib/logger');
const { probeFreePort } = require('./lib/port-probe');
const { buildChildEnv } = require('./lib/env-builder');
const { startBackend, waitForHealth, reclaimChildren } = require('./lib/backend-host');
const { createMainWindow, loadErrorPage } = require('./lib/window');
const { buildErrorQuery } = require('./lib/error-page');

/**
 * 早期诊断日志（在 logger 初始化之前可用，输出到 stderr 与临时文件）。
 * @param {string} msg 消息
 * @returns {void}
 */
function earlyLog(msg) {
  try {
    const f = require('node:path').join(process.env.TEMP || '.', 'courseapp-early.log');
    require('node:fs').appendFileSync(f, `${new Date().toISOString()} ${msg}\n`);
  } catch (err) {
    // 忽略：诊断日志失败不影响主流程
  }
  // eslint-disable-next-line no-console
  console.error(`[early] ${msg}`);
}

earlyLog(`module loaded execPath=${process.execPath}`);

/** @type {number} */
let backendPid = 0;
/** @type {import('electron').BrowserWindow|null} */
let mainWindow = null;
/** @type {boolean} */
let reclaimed = false;

const PREFERRED_PORT = 5175;
const HEALTH_TIMEOUT_MS = 60000;

/**
 * 启动前置自检：核查包内运行时与载荷完整性。
 * @param {ReturnType<typeof resolvePaths>} paths 路径集合
 * @returns {{fatal: string, warnings: Array<string>}} 自检结果
 */
function preflight(paths) {
  const warnings = [];
  if (!fs.existsSync(path.join(paths.leanBin, 'lake.exe'))) {
    log('ERROR', 'main', 'runtime-check', { missing: 'lean' });
    return { fatal: 'E_RUNTIME_LEAN', warnings };
  }
  if (!fs.existsSync(path.join(paths.gitCmd, 'git.exe'))) {
    // git 缺失：降级（允许启动与浏览，判卷会失败并提示）
    log('WARN', 'main', 'runtime-check', { missing: 'git', degraded: true });
    warnings.push('git');
  }
  if (!fs.existsSync(path.join(paths.payloadRoot, 'webapp', 'web', 'dist', 'index.html'))) {
    log('ERROR', 'main', 'payload-check', { missing: 'dist' });
    return { fatal: 'E_PAYLOAD_DIST', warnings };
  }
  if (!fs.existsSync(path.join(paths.payloadRoot, 'webapp', 'server', 'node_modules'))) {
    log('ERROR', 'main', 'payload-check', { missing: 'node_modules' });
    return { fatal: 'E_PAYLOAD_MODULES', warnings };
  }
  if (!fs.existsSync(path.join(paths.contentRoot, '01_教材正文'))) {
    log('ERROR', 'main', 'payload-check', { missing: 'content' });
    return { fatal: 'E_PAYLOAD_CONTENT', warnings };
  }
  if (!paths.payloadWritable) {
    // 学习数据与判卷临时数据均落位在安装目录（payload 内），故安装目录必须可写
    log('ERROR', 'main', 'writable-probe', { payload: 'false' });
    return { fatal: 'E_READONLY_DATA', warnings };
  }
  return { fatal: '', warnings };
}

/**
 * 依据后端日志诊断失败原因。
 * @param {string} backendLog 后端日志路径
 * @param {number} exitCode 后端退出码
 * @returns {string} 错误码
 */
function diagnoseBackendFailure(backendLog, exitCode) {
  let tail = '';
  try {
    const content = fs.readFileSync(backendLog, 'utf8');
    tail = content.slice(-4000);
  } catch (err) {
    tail = '';
  }
  if (/供应链校验未通过|integrity|清单/.test(tail)) {
    return 'E_INTEGRITY';
  }
  if (/Cannot find package|ERR_MODULE_NOT_FOUND/.test(tail)) {
    return 'E_PAYLOAD_MODULES';
  }
  if (exitCode !== null && exitCode !== undefined && exitCode !== 0) {
    return 'E_BACKEND_EXIT';
  }
  return 'E_HEALTH_TIMEOUT';
}

/**
 * 在窗口中显示错误页。
 * @param {ReturnType<typeof resolvePaths>} paths 路径集合
 * @param {string} code 错误码
 * @param {string} [detail] 细节
 * @returns {Promise<void>}
 */
async function showError(paths, code, detail) {
  log('ERROR', 'main', 'show-error', { code, detail: detail || '' });
  if (!mainWindow) {
    mainWindow = createMainWindow(paths);
  }
  const errorHtml = path.join(paths.resourcesApp, 'assets', 'error.html');
  const query = buildErrorQuery(code, getLogFile(), detail);
  await loadErrorPage(mainWindow, errorHtml, query);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  if (mainWindow.isVisible() === false && mainWindow.webContents.isLoading() === false) {
    mainWindow.show();
  }
}

/**
 * 应用主流程。
 * @returns {Promise<void>}
 */
async function runApp() {
  earlyLog('runApp: awaiting whenReady');
  await app.whenReady();
  earlyLog('runApp: app ready');

  const paths = resolvePaths();
  initLogger(paths.logDir);
  log('INFO', 'main', 'start', {
    exeDir: paths.exeDir,
    payloadWritable: paths.payloadWritable,
    userDataDir: paths.userDataDir,
  });

  const pre = preflight(paths);
  if (pre.fatal) {
    await showError(paths, pre.fatal, '');
    return;
  }
  if (pre.warnings.length > 0) {
    log('WARN', 'main', 'preflight-warn', { warnings: pre.warnings.join(',') });
  }

  let port;
  try {
    port = await probeFreePort(PREFERRED_PORT, 20);
  } catch (err) {
    await showError(paths, 'E_PORT', String(err.message));
    return;
  }
  log('INFO', 'main', 'port-probe', { preferred: PREFERRED_PORT, selected: port });

  const env = buildChildEnv(paths, port);
  const exePath = process.execPath;
  const scriptPath = path.join(paths.payloadRoot, 'webapp', 'server', 'index.js');
  const backendLog = path.join(paths.logDir, `backend-${Date.now()}.log`);

  let backend;
  try {
    backend = startBackend({
      exePath,
      scriptPath,
      cwd: path.dirname(scriptPath),
      env,
      logFile: backendLog,
    });
    backendPid = backend.pid;
    log('INFO', 'main', 'spawn-backend', { pid: backend.pid, exe: path.basename(exePath) });
  } catch (err) {
    await showError(paths, 'E_LAUNCH_EXE', String(err.message));
    return;
  }

  const health = await waitForHealth(port, HEALTH_TIMEOUT_MS);
  if (!health.ok) {
    const exitCode = backend.child.exitCode;
    const code = diagnoseBackendFailure(backendLog, exitCode);
    log('ERROR', 'main', 'health-failed', {
      code,
      elapsedMs: health.elapsedMs,
      lastError: health.lastError || '',
    });
    await showError(paths, code, `backendLog=${backendLog}`);
    return;
  }
  log('INFO', 'main', 'health-ok', { port, elapsedMs: health.elapsedMs });

  mainWindow = createMainWindow(paths);
  mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDescription) => {
    log('ERROR', 'main', 'load-fail', { code: errorCode, desc: errorDescription });
    showError(paths, 'E_LOAD_FAIL', errorDescription);
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(`http://127.0.0.1:${port}`);
  log('INFO', 'main', 'window-show', { url: `http://127.0.0.1:${port}` });
}

// ---- 单实例锁 ----
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  earlyLog('single-instance lock NOT acquired, quitting');
  app.quit();
} else {
  earlyLog('single-instance lock acquired');
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  runApp().catch((err) => {
    log('ERROR', 'main', 'fatal', { message: String(err && err.message ? err.message : err) });
    try {
      const paths = resolvePaths();
      showError(paths, 'E_GENERIC', String(err && err.stack ? err.stack : err));
    } catch (inner) {
      // 忽略：已无可展示路径
    }
  });
}

// ---- 生命周期与回收 ----
app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', (event) => {
  if (reclaimed || !backendPid) {
    return;
  }
  event.preventDefault();
  log('INFO', 'main', 'quit', { reclaimPid: backendPid, graceMs: 5000 });
  reclaimChildren(backendPid, 5000).then(() => {
    reclaimed = true;
    backendPid = 0;
    app.quit();
  }).catch(() => {
    reclaimed = true;
    backendPid = 0;
    app.quit();
  });
});