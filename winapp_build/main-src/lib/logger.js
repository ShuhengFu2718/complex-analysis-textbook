'use strict';

/**
 * @fileoverview 结构化日志：写入可写日志目录，格式为
 * `<ISO时间> [级别] [模块] step=<步骤> k=v ...`，支持 Select-String 检索。
 */

const fs = require('node:fs');
const path = require('node:path');

/** @type {string} */
let logFile = '';
/** @type {fs.WriteStream|null} */
let stream = null;

/**
 * 初始化日志落位（幂等）。
 * @param {string} logDir 日志目录
 * @returns {string} 实际日志文件绝对路径
 */
function initLogger(logDir) {
  if (stream) {
    return logFile;
  }
  fs.mkdirSync(logDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  logFile = path.join(logDir, `main-${stamp}.log`);
  stream = fs.createWriteStream(logFile, { flags: 'a' });
  return logFile;
}

/**
 * 写入一行结构化日志（同时输出到控制台便于调试）。
 * @param {'INFO'|'WARN'|'ERROR'} level 级别
 * @param {string} module 模块名
 * @param {string} step 步骤标识
 * @param {Object<string, (string|number|boolean)>} [fields] 附加键值
 * @returns {void}
 */
function log(level, module, step, fields) {
  const kv = fields
    ? Object.keys(fields)
      .map((k) => `${k}=${fields[k]}`)
      .join(' ')
    : '';
  const line = `${new Date().toISOString()} [${level.padEnd(5)}] [${module}] step=${step}${kv ? ` ${kv}` : ''}`;
  if (stream) {
    stream.write(`${line}\n`);
  }
  // eslint-disable-next-line no-console
  console.log(line);
}

/** @returns {string} 当前日志文件路径 */
function getLogFile() {
  return logFile;
}

module.exports = { initLogger, log, getLogFile };