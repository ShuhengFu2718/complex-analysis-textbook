'use strict';

/**
 * @fileoverview 后端托管：spawn（Electron Node 模式）→ 日志转发 → 健康探测 → 进程树回收。
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');

/**
 * 拉起后端子进程。
 * @param {{exePath:string, scriptPath:string, cwd:string,
 *   env:Object<string,string>, logFile:string}} opts 启动参数
 * @returns {{child: import('node:child_process').ChildProcess, pid: number, logFile: string}}
 */
function startBackend(opts) {
  const { exePath, scriptPath, cwd, env, logFile } = opts;
  const sink = fs.createWriteStream(logFile, { flags: 'a' });
  const child = spawn(exePath, [scriptPath], {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout.on('data', (d) => sink.write(d));
  child.stderr.on('data', (d) => sink.write(d));
  child.on('exit', (code, signal) => {
    sink.write(`\n[backend-host] child exit code=${code} signal=${signal}\n`);
  });
  return { child, pid: child.pid, logFile };
}

/**
 * 轮询健康端点直至就绪或超时。
 * @param {number} port 端口
 * @param {number} [timeoutMs] 超时毫秒
 * @returns {Promise<{ok:boolean, elapsedMs:number, lastError?:string}>} 探测结果
 */
async function waitForHealth(port, timeoutMs = 60000) {
  const started = Date.now();
  let lastError = '';
  await new Promise((r) => setTimeout(r, 300));
  while (Date.now() - started < timeoutMs) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) {
        // eslint-disable-next-line no-await-in-loop
        const body = await res.json();
        if (body && body.ok === true) {
          return { ok: true, elapsedMs: Date.now() - started };
        }
      }
    } catch (err) {
      lastError = String(err && err.message ? err.message : err);
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 250));
  }
  return { ok: false, elapsedMs: Date.now() - started, lastError };
}

/**
 * 回收后端进程树（优雅终止 → 超时 taskkill /T /F 兜底）。
 * @param {number} pid 后端 pid
 * @param {number} [graceMs] 优雅等待上限
 * @returns {Promise<void>}
 */
async function reclaimChildren(pid, graceMs = 5000) {
  if (!pid) {
    return;
  }
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    try {
      process.kill(pid);
    } catch (err) {
      finish();
      return;
    }
    const timer = setTimeout(() => {
      try {
        const { execFileSync } = require('node:child_process');
        execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      } catch (err) {
        // 进程可能已退出，忽略
      }
      finish();
    }, graceMs);
    const poll = setInterval(() => {
      try {
        process.kill(pid, 0);
      } catch (err) {
        clearTimeout(timer);
        clearInterval(poll);
        finish();
      }
    }, 200);
  });
}

module.exports = { startBackend, waitForHealth, reclaimChildren };