// PaddleOCR MCP 调用客户端：ocr 工具（input_data = 绝对图片路径）
// 用法: node ocr-call.mjs <图片绝对路径> [simple|detailed]
const base = 'http://127.0.0.1:8017/mcp';
const imgPath = process.argv[2];
const mode = process.argv[3] || 'simple';
let session = null;

async function rpc(method, params, id, isNotification = false) {
  const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' };
  if (session) headers['mcp-session-id'] = session;
  const body = JSON.stringify(isNotification ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params });
  const r = await fetch(base, { method: 'POST', headers, body });
  const sid = r.headers.get('mcp-session-id');
  if (sid) session = sid;
  if (isNotification) return null;
  const text = await r.text();
  // SSE 流含多条 data: 消息（含 notifications/message 进度）；取 id 匹配的响应
  const payloads = text.split('\n').filter(l => l.startsWith('data:')).map(l => { try { return JSON.parse(l.slice(5).trim()); } catch { return null; } }).filter(Boolean);
  if (payloads.length) {
    const matched = payloads.find(p => p.id === id);
    return matched ?? payloads[payloads.length - 1];
  }
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'uicheck', version: '1.0' } }, 1);
await rpc('notifications/initialized', {}, null, true);

const res = await rpc('tools/call', { name: 'ocr', arguments: { input_data: imgPath, output_mode: mode, file_type: 'image' } }, 2);
if (process.env.OCR_DEBUG) {
  console.log('=== 原始响应（前 1500 字符）===');
  console.log(JSON.stringify(res).slice(0, 1500));
}
const content = res?.result?.content ?? res;
const texts = [];
if (Array.isArray(content)) {
  content.forEach(c => { if (c.type === 'text' && c.text) texts.push(c.text); });
} else if (content?.text) texts.push(content.text);

const joined = texts.join('\n');
if (res?.result?.isError) {
  console.log('OCR 工具报错（mask_error_details=true，服务端详情见 verbose 日志）');
  console.log(joined.slice(0, 600));
} else {
  console.log('=== OCR 结果（mode=' + mode + '，字符数 ' + joined.length + '）===');
  console.log(joined.slice(0, 4000));
  if (joined.length > 4000) console.log(`\n… 截断，共 ${joined.length} 字符`);
}