/* _browser.mjs —— frontend 泳道共享的无头浏览器驱动（CDP）
 *
 * 供同目录的 qa-frontend-*.mjs 引用。纯 Node ESM，无新增依赖。
 *
 * 能力：
 *   launch()            启动本机 Edge/Chrome（无头），返回 { send, eval, navigate, close, consoleIssues }
 *   setViewport(w,h)    改视口（含 mobile 模拟）
 *   intercept(pattern)  开启 Fetch 域拦截，可对指定请求 fulfil 自定义响应体
 *   onConsole(fn)       订阅控制台输出 / 未捕获异常
 *
 * 说明：本文件不修改任何产品文件；仅驱动浏览器访问泳道服务。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
];

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function findBrowser() {
  for (const p of EDGE_CANDIDATES) if (fs.existsSync(p)) return p;
  return null;
}

/** 启动浏览器并连上 CDP
 *
 *  启动重试（本机内存紧张时 Edge 可能被回收/启动失败）：
 *   浏览器启动与 CDP 握手都可能瞬时失败 ⇒ 有限次重试（每次换端口与独立 profile），
 *   避免因一次瞬时失败就把整个用例判为「环境不可用」。
 *   失败时清理本次 profile 目录，不在 %TEMP% 留下垃圾。 */
export async function launch({ width = 1440, height = 900, mobile = false, attempts = 3 } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await launchOnce({ width, height, mobile });
    } catch (e) {
      lastErr = e;
      console.warn(`[browser] 第 ${attempt}/${attempts} 次启动失败：${e.message}`);
      await sleep(1500 * attempt);
    }
  }
  throw new Error(`浏览器启动失败（重试 ${attempts} 次）：${lastErr?.message || '未知原因'}`);
}

async function launchOnce({ width, height, mobile }) {
  const bin = findBrowser();
  if (!bin) throw new Error('未找到 Edge/Chrome，无法做浏览器级校验');
  const port = 9600 + Math.floor(Math.random() * 400);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c5-fe-'));
  const proc = spawn(bin, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--hide-scrollbars', 'about:blank'
  ], { windowsHide: true, stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 60; i++) {
    await sleep(300);
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
      target = list.find(t => t.type === 'page');
      if (target?.webSocketDebuggerUrl) break;
    } catch { /* 还没起来 */ }
  }
  if (!target) { proc.kill(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ } throw new Error('浏览器 CDP 未就绪'); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const consoleIssues = [];
  const listeners = [];
  let id = 0;
  let dead = null;   /* 浏览器/CDP 连接失效原因（连接关闭或出错时置位） */
  /* 连接一旦关闭/出错，所有在途请求必须**立即失败**：
     否则 CDP 应答永不到达 ⇒ Promise 永挂 ⇒ 脚本卡死且浏览器进程泄漏
     （本机内存紧张时浏览器可能被回收，表现正是「脚本挂住不退出」）。 */
  const failPending = reason => {
    dead = reason;
    for (const [, fn] of pending) { try { fn({ error: { message: reason } }); } catch { /* ignore */ } }
    pending.clear();
  };
  ws.addEventListener('close', ev => failPending(`CDP 连接已关闭（code=${ev?.code ?? 'unknown'}）：${dead || '浏览器进程可能已退出'}`));
  ws.addEventListener('error', ev => failPending(`CDP 连接出错：${ev?.message || 'unknown'}`));
  ws.addEventListener('message', ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id != null && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      const line = `[${msg.params.type}] ` + (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300);
      consoleIssues.push(line);
      listeners.forEach(fn => fn(line));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const line = '[exception] ' + String(msg.params.exceptionDetails?.exception?.description || '').slice(0, 300);
      consoleIssues.push(line);
      listeners.forEach(fn => fn(line));
    }
    /* Fetch 域：请求暂停 → 交给注册的拦截器处理 */
    if (msg.method === 'Fetch.requestPaused') {
      const handler = listeners.find(l => l.__fetch);
      if (handler && handler.__fetch(msg.params)) return;   /* 拦截器自行 fulfil/continue */
      send('Fetch.continueRequest', { requestId: msg.params.requestId }).catch(() => {});
    }
  });
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', () => rej(new Error('CDP WebSocket 连接失败')));
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, m => m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result));
    /* 浏览器进程可能因内存压力被回收 ⇒ ws.send 抛错或连接已死 ⇒ 立即失败，不挂死 */
    if (dead) { pending.delete(mid); rej(new Error(`${method}: ${dead}`)); return; }
    try { ws.send(JSON.stringify({ id: mid, method, params })); }
    catch (e) { pending.delete(mid); rej(new Error(`${method}: 发送失败（${e.message}）`)); }
  });
  /* 单次 CDP 调用的超时兜底：页面若卡死（主线程阻塞），应答永不到达 ⇒ 必须超时失败。
     本机内存紧张时页面渲染/脚本执行会显著变慢 ⇒ 超时给足余量（60s），
     避免把「慢」误判为「卡死」。 */
  const sendWithTimeout = (method, params = {}, ms = 60000) => Promise.race([
    send(method, params),
    new Promise((_, rej) => setTimeout(() => rej(new Error(`${method}: CDP 调用超时（${ms}ms）`)), ms))
  ]);
  /* 初始化握手：走超时包装，避免浏览器启动异常时无限等待 */
  try {
    await sendWithTimeout('Page.enable');
    await sendWithTimeout('Runtime.enable');
    await sendWithTimeout('Network.enable');
    await sendWithTimeout('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  } catch (e) {
    try { ws.close(); } catch { /* ignore */ }
    try { proc.kill(); } catch { /* ignore */ }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    throw e;
  }

  const api = {
    send,
    consoleIssues,
    onConsole(fn) { listeners.push(fn); },
    /** 注册一个 Fetch 拦截器：fn(params) 可返回 {status, body, contentType} 以改写响应体；
     *  返回 undefined 则放行原请求。 */
    async intercept(urlPattern, handler) {
      const fn = handler;
      fn.__fetch = async (params) => {
        try {
          const r = await fn(params);
          if (r && r.body !== undefined) {
            await send('Fetch.fulfillRequest', {
              requestId: params.requestId, responseCode: r.status || 200,
              responseHeaders: [{ name: 'content-type', value: r.contentType || 'application/json; charset=utf-8' }],
              body: Buffer.from(r.body, 'utf8').toString('base64')
            });
          } else {
            await send('Fetch.continueRequest', { requestId: params.requestId });
          }
        } catch {
          try { await send('Fetch.continueRequest', { requestId: params.requestId }); } catch { /* ignore */ }
        }
        return true;
      };
      listeners.push(fn);
      await send('Fetch.enable', { patterns: [{ urlPattern, requestStage: 'Request' }] });
    },
    async setViewport(w, h, isMobile = false) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: isMobile });
    },
    async navigate(url, waitMs = 3500) {
      await sendWithTimeout('Page.navigate', { url });
      await sleep(waitMs);
    },
    async eval(fn, ...args) {
      const expr = `(${fn.toString()})(${args.map(a => JSON.stringify(a)).join(',')})`;
      const r = await sendWithTimeout('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error('页面求值异常: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      }
      return r.result.value;
    },
    close() {
      try { ws.close(); } catch { /* ignore */ }
      try { proc.kill(); } catch { /* ignore */ }
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  };
  return api;
}

/** 在页面里等待某个条件成立（轮询） */
export async function waitFor(b, fn, { timeoutMs = 15000, intervalMs = 300, arg = null } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let v = false;
    try { v = await b.eval(fn, arg); } catch { /* 页面未就绪 */ }
    if (v) return true;
    await sleep(intervalMs);
  }
  return false;
}

/** 点击含指定文本的按钮（找不到返回 false） */
export const clickByText = `(text) => {
  const btn = [...document.querySelectorAll('button,[role=button]')].find(x => (x.textContent||'').includes(text));
  if (!btn) return false;
  btn.click();
  return true;
}`;

/** 选择学习起点：按卡片标题关键字点击 */
export const pickEntry = `(titlePart) => {
  const cards = [...document.querySelectorAll('p,span,h6,div')].filter(x => (x.textContent||'').includes(titlePart));
  const card = cards.find(x => x.closest('div')?.querySelector('button'));
  const btn = card?.closest('div')?.parentElement?.querySelector('button') || card?.querySelector('button');
  if (!btn) return false;
  btn.click();
  return true;
}`;
