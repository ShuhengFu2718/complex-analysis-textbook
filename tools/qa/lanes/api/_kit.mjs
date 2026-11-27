/* _kit.mjs —— api 泳道共享测试工具
 *
 * 只测不改：本文件只提供「读 + 发请求 + 判定」能力，不写任何产品代码或内容。
 * 所有路径/基址均来自 ../_ctx.mjs（环境变量优先 + 向上查找仓库根），不硬编码端口与绝对路径。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { REPO, LANE_ROOT, CONTENT, BASE, EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';

export { REPO, LANE_ROOT, CONTENT, BASE, EVIDENCE_DIR, dumpEvidence, makeAsserter };

/* ---------------- 词表（内容层门禁与下发层扫描共用同一口径） ---------------- */
const lexiconPath = path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'purity-lexicon.js');
const lex = await import(`file://${lexiconPath.replace(/\\/g, '/')}`);
export const scanText = lex.scanText;
export const PURITY_RULES = lex.PURITY_RULES;

/* ---------------- yaml（取服务端同一份 js-yaml，避免解析口径分歧） ---------------- */
const yamlPath = path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs');
const yamlMod = (await import(`file://${yamlPath.replace(/\\/g, '/')}`)).default;
export const loadYaml = p => yamlMod.load(fs.readFileSync(p, 'utf8'));

/* ---------------- 被测服务侧的净化 / 判定函数（与被测服务同一份代码） ---------------- */
export const projector = await import(`file://${path.join(LANE_ROOT, 'server', 'view-projector.js').replace(/\\/g, '/')}`);
export const engine = await import(`file://${path.join(LANE_ROOT, 'server', 'verify-engine.js').replace(/\\/g, '/')}`);

/* ---------------- 不透明键派生（与服务端 deriveTaskKey 同算法） ---------------- */
export const deriveTaskKey = id => 't-' + crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 8);
export const deriveEntryKey = id => 'e-' + crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 8);

/* ---------------- HTTP ---------------- */
export async function req(method, p, { body, cookie, base = BASE, headers = {} } = {}) {
  const h = { ...headers };
  if (cookie) h.Cookie = `learner=${cookie}`;
  let payload;
  if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const t0 = Date.now();
  let r;
  try {
    r = await fetch(`${base}${p}`, { method, headers: h, body: payload });
  } catch (e) {
    return { status: 0, ct: '', txt: String(e && e.message), body: null, isJson: false, ms: Date.now() - t0, networkError: true };
  }
  const ms = Date.now() - t0;
  const ct = r.headers.get('content-type') || '';
  const txt = await r.text();
  let parsed = null, isJson = false;
  try { parsed = JSON.parse(txt); isJson = true; } catch { /* 非 JSON */ }
  return { status: r.status, ct, txt, body: parsed, isJson, ms };
}
export const get = (p, opt) => req('GET', p, opt);
export const post = (p, body, opt) => req('POST', p, { ...opt, body });
export const del = (p, opt) => req('DELETE', p, opt);

/* 每次运行一个独立学习者身份（cookie 分桶），互不污染 */
export const newLearner = () => crypto.randomUUID();

/* ---------------- 响应体遍历 ---------------- */
/** 递归收集全部字符串值及其 JSON 路径 */
export function collectStrings(node, pfx = '', out = []) {
  if (typeof node === 'string') { out.push({ path: pfx, value: node }); return out; }
  if (Array.isArray(node)) { node.forEach((v, i) => collectStrings(v, `${pfx}[${i}]`, out)); return out; }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectStrings(v, pfx ? `${pfx}.${k}` : k, out);
  }
  return out;
}

/** 递归收集全部字段名（含数组下标归一后的路径） */
export function collectKeys(node, pfx = '', out = new Set()) {
  if (Array.isArray(node)) { node.forEach((v, i) => collectKeys(v, `${pfx}[]`, out)); return out; }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) { out.add(pfx ? `${pfx}.${k}` : k); collectKeys(v, pfx ? `${pfx}.${k}` : k, out); }
  }
  return out;
}

/** 路径归一：去掉数组下标，便于聚合 */
export const normPath = p => p.replace(/\[\d+\]/g, '[]');

/* ---------------- 内容根读取（只读） ---------------- */
export const contentPath = (...segs) => path.join(CONTENT, ...segs);
export const listFiles = (dir, exts) => {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) out.push(...listFiles(p, exts));
    else if (exts.some(e => name.endsWith(e))) out.push(p);
  }
  return out;
};

/* ---------------- 端口占用探测（自建临时实例用；不碰任何泳道常驻端口） ----------------
   注意：不能用「bind 127.0.0.1 能否成功」判占用 —— 泳道服务以 app.listen(PORT)（双栈 ::）
   监听时，IPv4 bind 不会报 EADDRINUSE，会造成「端口空闲」的误判，随后自建实例的请求
   实际打到了别人的 :: 监听实例上。故改为「主动连一下，连得上即视为占用」。 */
const connectOnce = (port, host) => new Promise(resolve => {
  const s = net.connect({ port, host });
  let done = false;
  const finish = ok => { if (done) return; done = true; try { s.destroy(); } catch { /* ignore */ } resolve(ok); };
  s.once('connect', () => finish(true));
  s.once('error', () => finish(false));
  s.setTimeout(1500, () => finish(false));
});
export const isPortFree = async port => {
  for (const host of ['127.0.0.1', '::1', 'localhost']) {
    if (await connectOnce(port, host)) return false;
  }
  return true;
};
/** 优先用 preferred；被占用则顺延到备用端口（绝不抢占其它泳道的端口） */
export async function pickFreePort(preferred, fallbacks = [6021, 6022, 6023, 6024, 6025, 6026, 6027]) {
  const cands = [preferred, ...fallbacks];
  for (const p of cands) if (await isPortFree(p)) return p;
  return null;
}

/** 终止子进程树（Windows 用 taskkill /T，避免遗留 lean 子进程） */
export function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else child.kill('SIGKILL');
  } catch { /* ignore */ }
}
