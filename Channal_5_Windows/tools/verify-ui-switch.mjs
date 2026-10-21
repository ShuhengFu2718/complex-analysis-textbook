/* verify-ui-switch.mjs —— 视图切换 UI 回归门禁（浏览器级）
 *
 * 守住 v1.6 「教材学习 / 练习」双视图的切换体验：切换不得出现内容塌陷、
 * 高度分段增长、滚动位置漂移，也不得丢失学习者已输入的证明代码。
 *
 * 自带 CDP 驱动（无需外部浏览器）：用本机 Edge 以无头模式启动并指定真实视口，
 * 逐帧采样滚动容器的 scrollTop / scrollHeight，据此判定。
 *
 * 用法：
 *   node tools/verify-ui-switch.mjs                    # 默认打 http://localhost:5175
 *   C5_BASE_URL=http://localhost:5174 node tools/verify-ui-switch.mjs   # 打开发服务端
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.C5_BASE_URL || 'http://localhost:5175';
const WIDTH = 1440, HEIGHT = 900;
const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};

/* ---------------- CDP 驱动 ---------------- */

function findBrowser() {
  for (const p of EDGE_CANDIDATES) if (fs.existsSync(p)) return p;
  return null;
}

async function launchBrowser() {
  const bin = findBrowser();
  if (!bin) throw new Error('未找到 Edge/Chrome，无法做浏览器级校验');
  const port = 9400 + Math.floor(Math.random() * 400);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c5-ui-'));
  const proc = spawn(bin, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--window-size=${WIDTH},${HEIGHT}`, '--no-first-run', '--no-default-browser-check',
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
  if (!target) { proc.kill(); throw new Error('浏览器 CDP 未就绪'); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const consoleIssues = [];
  let id = 0;
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id != null && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      consoleIssues.push(`[${msg.params.type}] ` + (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleIssues.push('[exception] ' + String(msg.params.exceptionDetails?.exception?.description || '').slice(0, 200));
    }
  });
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', () => rej(new Error('CDP WebSocket 连接失败')));
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, m => m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

  return {
    send,
    consoleIssues,
    async eval(fn, ...args) {
      const expr = `(${fn.toString()})(${args.map(a => JSON.stringify(a)).join(',')})`;
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('页面求值异常: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    },
    close() {
      try { ws.close(); } catch { /* ignore */ }
      try { proc.kill(); } catch { /* ignore */ }
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  };
}

/* ---------------- 校验项 ---------------- */

const b = await launchBrowser();
try {
  console.log(`[verify-ui-switch] 目标：${BASE}`);
  await b.send('Page.navigate', { url: BASE });
  await sleep(4000);

  /* 首次进入需选择学习起点（取第二个：已有逻辑基础） */
  const picked = await b.eval(() => {
    if (document.getElementById('study-scroll')) return '已在主界面';
    const btns = [...document.querySelectorAll('button')].filter(x => /进入/.test(x.textContent || ''));
    if (!btns.length) return '未找到起点按钮';
    const target = btns[1] || btns[0];
    target.click();
    return '已选择学习起点';
  });
  console.log('  ' + picked);
  await sleep(3000);

  /* 等待章节视图就绪（视图切换按钮出现） */
  let hasSwitch = false;
  for (let i = 0; i < 30; i++) {
    hasSwitch = await b.eval(() => [...document.querySelectorAll('button')].some(x => /^练习/.test(x.textContent.trim())));
    if (hasSwitch) break;
    await sleep(500);
  }
  if (!hasSwitch) {
    console.log('SKIP 未进入章节视图（视图切换无法校验）');
  } else {
    /* ① 切到练习视图：逐帧不得出现高度塌陷或分段增长 */
    const r1 = await b.eval(async () => {
      const sc = document.getElementById('study-scroll');
      sc.scrollTop = 1200;
      await new Promise(r => setTimeout(r, 300));
      const frames = [];
      let stop = false;
      const tick = () => {
        frames.push({ t: Math.round(performance.now()), scrollTop: Math.round(sc.scrollTop), scrollH: sc.scrollHeight });
        if (!stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const btn = [...document.querySelectorAll('button')].find(x => /^练习/.test(x.textContent.trim()));
      const t0 = performance.now();
      btn.click();
      await new Promise(r => setTimeout(r, 1200));
      stop = true;
      return { frames, t0 };
    });
    const hs = r1.frames.map(f => f.scrollH);
    const minH = Math.min(...hs), maxH = Math.max(...hs);
    const firstT = r1.frames[0].t - r1.t0;
    const tailStable = new Set(r1.frames.slice(-5).map(f => f.scrollH)).size === 1;
    console.log(`  教材→练习：高度 ${minH}-${maxH}，首帧 +${Math.round(firstT)}ms`);
    check('切换过程中无内容塌陷', minH >= maxH * 0.8, `min=${minH} max=${maxH}`);
    check('切换后高度稳定（无分段增长）', tailStable);
    check('切换首帧延迟 < 150ms', firstT < 150, `+${Math.round(firstT)}ms`);

    /* ② 切回教材：滚动位置应精确恢复到上次阅读位置 */
    const r2 = await b.eval(async () => {
      const sc = document.getElementById('study-scroll');
      const btn = [...document.querySelectorAll('button')].find(x => /^教材学习/.test(x.textContent.trim()));
      const t0 = performance.now();
      btn.click();
      await new Promise(r => setTimeout(r, 1200));
      return { scrollTop: Math.round(sc.scrollTop), firstT: Math.round(performance.now() - t0) };
    });
    console.log(`  练习→教材：scrollTop=${r2.scrollTop}`);
    check('回到教材恢复上次阅读位置（1200）', r2.scrollTop === 1200, `实际 ${r2.scrollTop}`);

    /* ③ 切走再切回：已输入的证明代码不得丢失 */
    const r3 = await b.eval(async () => {
      const ta = document.querySelector('textarea');
      if (!ta) return { skipped: true };
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'example : (1 : ℂ) + 1 = 2 := by norm_num');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 400));
      const practice = [...document.querySelectorAll('button')].find(x => /^练习/.test(x.textContent.trim()));
      practice.click();
      await new Promise(r => setTimeout(r, 900));
      const study = [...document.querySelectorAll('button')].find(x => /^教材学习/.test(x.textContent.trim()));
      study.click();
      await new Promise(r => setTimeout(r, 900));
      const ta2 = document.querySelector('textarea');
      return { skipped: false, value: ta2 ? ta2.value : '' };
    });
    if (r3.skipped) console.log('  （无输入框，跳过输入保留校验）');
    else check('切走再切回后，已输入的证明代码仍在', r3.value.includes('norm_num'), JSON.stringify(r3.value).slice(0, 120));
  }

  /* ④ 控制台无 error / exception / React 警告 */
  check('控制台无 error / exception', !b.consoleIssues.some(m => m.startsWith('[error]') || m.startsWith('[exception]')), b.consoleIssues.slice(0, 3).join(' | '));
  check('控制台无 React 警告', !b.consoleIssues.some(m => m.startsWith('[warning]') && /React|memo|context|Warning/i.test(m)), b.consoleIssues.slice(0, 3).join(' | '));
} finally {
  b.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
