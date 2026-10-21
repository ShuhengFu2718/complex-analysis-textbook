'use strict';

/**
 * @fileoverview 最小预加载脚本。
 * 本应用窗口加载本机回环 URL（http://127.0.0.1:<port>），与后端同源，
 * 渲染进程经标准 HTTP 访问后端，无需 IPC 桥接；故此处不暴露任何能力，
 * 仅作为 Electron 安全基线占位（contextIsolation + sandbox）。
 */

// 显式声明：不向渲染进程暴露 Node/Electron 能力。