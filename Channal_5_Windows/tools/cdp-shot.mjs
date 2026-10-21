// CDP 截图：连接已启动的 Edge（--remote-debugging-port=9223），导航→等待渲染→截图
// 用法: node cdp-shot.mjs <url> <out.png> [width] [height]
const [url, out, wArg, hArg] = process.argv.slice(2);
const W = parseInt(wArg || '1600', 10);
const H = parseInt(hArg || '1000', 10);
const fs = await import('node:fs');

const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
let target = list.find(t => t.type === 'page');
if (!target) {
  const created = await (await fetch('http://127.0.0.1:9223/json/new?about:blank', { method: 'PUT' })).json();
  target = created;
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const consoleMsgs = [];
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    consoleMsgs.push(`[${msg.params.type}] ` + msg.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleMsgs.push('[exception] ' + (msg.params.exceptionDetails?.exception?.description ?? '').slice(0, 300));
  }
});
await new Promise(r => ws.addEventListener('open', r));
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });

// 等待 React 挂载：轮询 #root 有子节点，最多 20s
let mounted = false;
for (let i = 0; i < 40; i++) {
  await new Promise(r => setTimeout(r, 500));
  const r = await send('Runtime.evaluate', { expression: "document.querySelector('#root') ? document.querySelector('#root').children.length : -1", returnByValue: true });
  if ((r.result?.result?.value ?? 0) > 0) { mounted = true; break; }
}
await new Promise(r => setTimeout(r, 1500)); // 数据渲染缓冲

const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
if (shot.result?.data) {
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log(`OK ${out} ${W}x${H} ${Math.round(fs.statSync(out).size / 1024)} KB | React 挂载: ${mounted}`);
} else {
  console.log('截图失败:', JSON.stringify(shot).slice(0, 200));
}
if (consoleMsgs.length) console.log('console 错误/告警:\n' + consoleMsgs.slice(0, 10).join('\n'));
ws.close();