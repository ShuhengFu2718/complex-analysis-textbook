'use strict';

/**
 * @fileoverview 后端子进程环境构造（唯一注入面，不改后端代码）。
 * 面向 v1.6.0 后端（Channal_5_Windows/server）：注入数据根、内容根与端口，
 * 并把 PATH 白名单化为「便携运行时 + System32」（判卷经 lake 需要 git 解析依赖）。
 */

const path = require('node:path');

/**
 * 构造后端子进程环境。
 * @param {ReturnType<import('./paths').resolvePaths>} paths 路径集合
 * @param {number} port 实际监听端口
 * @returns {Object<string,string>} 子进程环境变量
 */
function buildChildEnv(paths, port) {
  const env = Object.assign({}, process.env);

  env.ELECTRON_RUN_AS_NODE = '1';
  env.PORT = String(port);
  // 学习数据落位（后端 config.js：DATA_DIR = C5_DATA_DIR ?? server/data）
  env.C5_DATA_DIR = paths.userDataDir;
  // 内容根（后端 config.js：CONTENT_DIR 候选首位即 C5_CONTENT_DIR）
  env.C5_CONTENT_DIR = paths.contentRoot;

  // PATH 白名单：便携 Lean + 便携 git + System32（lake 需要 git 解析 mathlib 依赖）
  env.PATH = `${paths.leanBin};${paths.gitCmd};${paths.system32}`;

  return env;
}

module.exports = { buildChildEnv };