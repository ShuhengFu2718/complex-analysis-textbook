'use strict';

/**
 * @fileoverview 空闲端口探测：首选端口被占用时向上线性探测。
 */

const net = require('node:net');

/**
 * 判定单个端口在 127.0.0.1 上是否可绑定。
 * @param {number} port 端口
 * @returns {Promise<boolean>} 可用返回 true
 */
function probePort(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => {
      resolve(false);
    });
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, '127.0.0.1');
  });
}

/**
 * 探测首个可用端口。
 * @param {number} preferred 首选端口
 * @param {number} [maxTries] 最大尝试次数
 * @returns {Promise<number>} 可用端口
 * @throws {Error} 全部候选被占用
 */
async function probeFreePort(preferred, maxTries = 20) {
  for (let i = 0; i < maxTries; i += 1) {
    const candidate = preferred + i;
    // eslint-disable-next-line no-await-in-loop
    if (await probePort(candidate)) {
      return candidate;
    }
  }
  throw new Error(`端口资源不足：${preferred}..${preferred + maxTries - 1} 均被占用`);
}

module.exports = { probeFreePort, probePort };