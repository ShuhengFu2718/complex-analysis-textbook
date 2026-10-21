'use strict';

/**
 * @fileoverview 错误码与用户可理解文案映射（design §2.6 错误矩阵）。
 */

/** @type {Object<string, {title:string, message:string}>} */
const ERROR_CODES = {
  E_RUNTIME_LEAN: {
    title: '内置 Lean 运行时缺失',
    message: '未找到内置 Lean 运行时（runtime/lean）。安装包可能不完整，请重新解压完整交付包。',
  },
  E_PAYLOAD_DIST: {
    title: '前端构建产物缺失',
    message: '未找到前端构建产物（webapp/web/dist）。安装包可能不完整，请重新解压完整交付包。',
  },
  E_PAYLOAD_MODULES: {
    title: '后端依赖缺失',
    message: '后端依赖缺失（webapp/server/node_modules）。安装包可能不完整，请重新解压完整交付包。',
  },
  E_PAYLOAD_CONTENT: {
    title: '教材内容缺失',
    message: '未找到教材内容目录（payload/Channal_3_Content）。安装包可能不完整，请重新解压完整交付包。',
  },
  E_PORT: {
    title: '端口资源不足',
    message: '端口资源不足，请关闭占用端口的程序后重试。',
  },
  E_LAUNCH_EXE: {
    title: '无法启动后端',
    message: '应用组件缺失或损坏（无法启动后端）。请重新解压完整交付包。',
  },
  E_INTEGRITY: {
    title: '内容完整性校验未通过',
    message: '内容完整性校验未通过：清单未同步或文件被篡改。请勿修改包内文件；如需修改，请执行 `node payload/tools/sync-manifest.mjs` 后重启。',
  },
  E_BACKEND_EXIT: {
    title: '后端服务异常退出',
    message: '后端服务异常退出。诊断日志见下方路径。',
  },
  E_HEALTH_TIMEOUT: {
    title: '后端服务启动超时',
    message: '后端服务启动超时。诊断日志见下方路径。',
  },
  E_READONLY_DATA: {
    title: '应用目录不可写',
    message: '应用所在目录不可写，判卷临时数据无法写入。请将应用复制到可写位置（如 D:\\App\\）后重试。',
  },
  E_LOAD_FAIL: {
    title: '页面加载失败',
    message: '页面加载失败，请重启应用。',
  },
  E_FIRST_RUN: {
    title: '首次运行初始化失败',
    message: '首次运行初始化失败。诊断日志见下方路径。',
  },
  E_GENERIC: {
    title: '应用启动失败',
    message: '应用启动失败。诊断日志见下方路径。',
  },
};

/**
 * 构造错误页查询参数对象。
 * @param {string} code 错误码
 * @param {string} [logPath] 日志路径
 * @param {string} [detail] 附加细节
 * @returns {Object<string,string>} 查询参数
 */
function buildErrorQuery(code, logPath, detail) {
  const entry = ERROR_CODES[code] || ERROR_CODES.E_GENERIC;
  return {
    code,
    title: entry.title,
    message: entry.message,
    logPath: logPath || '',
    detail: detail || '',
  };
}

module.exports = { ERROR_CODES, buildErrorQuery };