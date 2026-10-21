// 最小 MCP streamable-http 客户端：initialize + tools/list（Node 原生 fetch）
const base = process.argv[2] || 'http://127.0.0.1:8017/mcp';
let session = null;

async function rpc(method, params, id) {
  const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' };
  if (session) headers['mcp-session-id'] = session;
  const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const r = await fetch(base, { method: 'POST', headers, body });
  const sid = r.headers.get('mcp-session-id');
  if (sid) session = sid;
  const text = await r.text();
  // SSE 或纯 JSON
  const dataLine = text.split('\n').find(l => l.startsWith('data:'));
  const payload = dataLine ? dataLine.slice(5).trim() : text;
  return { status: r.status, json: (() => { try { return JSON.parse(payload); } catch { return payload; } })() };
}

const init = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'uicheck', version: '1.0' } }, 1);
console.log('initialize:', init.status, JSON.stringify(init.json?.result?.serverInfo ?? init.json).slice(0, 300));

// initialized 通知（无 id）
await fetch(base, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', ...(session ? { 'mcp-session-id': session } : {}) },
  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
});

const list = await rpc('tools/list', {}, 2);
const tools = list.json?.result?.tools ?? [];
console.log('tools:', list.status, tools.length);
tools.forEach(t => console.log(` - ${t.name}: ${(t.description || '').slice(0, 90)}`));
const ocr = tools.find(t => t.name === 'ocr');
if (ocr) console.log('ocr 参数:', JSON.stringify(ocr.inputSchema?.properties ?? {}, null, 0).slice(0, 800));