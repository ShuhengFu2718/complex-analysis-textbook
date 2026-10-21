'use strict';

/**
 * @fileoverview 窗口创建与页面加载（含错误页切换与安全基线）。
 */

const path = require('node:path');
const { BrowserWindow } = require('electron');

/**
 * 创建应用主窗口。
 * @param {{iconPath:string, preloadPath:string, title:string}} opts 窗口参数
 * @returns {import('electron').BrowserWindow} 窗口实例
 */
function createWindow(opts) {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: opts.title,
    icon: opts.iconPath,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: opts.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: process.env.WINAPP_DEBUG === '1',
    },
  });
  win.setMenuBarVisibility(false);
  return win;
}

/**
 * 加载本地错误页（loadFile + query 传参）。
 * @param {import('electron').BrowserWindow} win 窗口
 * @param {string} errorHtmlPath 错误页模板绝对路径
 * @param {Object<string,string>} query 查询参数
 * @returns {Promise<void>}
 */
async function loadErrorPage(win, errorHtmlPath, query) {
  await win.loadFile(errorHtmlPath, { query });
}

/**
 * 窗口创建的统一入口（含图标与 preload 路径推导）。
 * @param {ReturnType<import('./paths').resolvePaths>} paths 路径集合
 * @returns {import('electron').BrowserWindow} 窗口实例
 */
function createMainWindow(paths) {
  return createWindow({
    iconPath: path.join(paths.resourcesApp, 'assets', 'icon.ico'),
    preloadPath: path.join(paths.resourcesApp, 'preload.js'),
    title: '复分析形式化互动教材',
  });
}

module.exports = { createWindow, createMainWindow, loadErrorPage };