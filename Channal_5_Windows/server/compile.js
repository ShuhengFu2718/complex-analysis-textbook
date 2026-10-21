/* 编译会话（判卷/审查共用）
 *
 * 性能模型（2026-10 实测，Lean 4.34.1 + Mathlib v4.34.1）：
 *   每次编译都要加载 Mathlib 的 8548 个 olean（6.0 GB），固定成本约 22 s，
 *   与学习者代码量无关。旧实现「每请求起一个 `lake env lean` 进程」把这 22 s 全额重付，
 *   且判卷会话全局单并发，高并发下后来者直接吃 429。
 *
 * 现改为常驻 `lean --server` 工作池：每个工作进程内固定一个 scratch URI，
 * 首次 didOpen 付掉一次 import 成本，之后每份提交用 didChange 增量替换全文，
 * 实测约 0.27 s（≈85×）。诊断与 CLI 逐例一致（行号 +1、列号原样）。
 *
 * 降级：`lean --server` 不可用时整体退回旧的 `lake env lean` 路径（串行，排队而非 429）。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { DATA_DIR, LAKE_DIR } from './config.js';

/* ---------------- 常量 ---------------- */

const PRELUDE = [
  'import Mathlib', 'import ComplexToolkit', '',
  'set_option autoImplicit false', 'set_option relaxedAutoImplicit false', ''
];

const COMPILE_TIMEOUT_MS = 120000;  /* 与旧实现一致：120s 超时终止 */
const SETTLE_MS = 50;               /* 同版本补发诊断的沉降窗口 */
const CACHE_MAX = 500;              /* 结果缓存条目上限 */
const MAX_QUEUE = 50;               /* 排队上限，超出按 429 背压 */
const VERBOSE = process.env.C5_LEAN_VERBOSE === '1';

const SEVERITY = { 1: 'error', 2: 'warning', 3: 'information', 4: 'hint' };

const log = (...a) => console.log('[compile]', ...a);

/* 与旧实现逐字节一致的源码拼装：挖空体固定从第 8 行开始，行号与 CLI 基准对齐。 */
function buildSource(tag, code) {
  return [...PRELUDE, `-- ${tag}`, String(code), ''].join('\n');
}

/* 诊断合成为与 CLI 同构的文本，使既有 parseDiagnostics / parseGoal 无需改动。 */
function synthesizeRaw(diagnostics, filePath) {
  const lines = [];
  for (const d of diagnostics) {
    const level = SEVERITY[d.severity] || 'error';
    const line = (d.range?.start?.line ?? 0) + 1;
    const column = d.range?.start?.character ?? 0;
    const [head, ...rest] = String(d.message ?? '').split('\n');
    lines.push(`${filePath}:${line}:${column}: ${level}: ${head}`);
    for (const r of rest) lines.push(`  ${r}`);
  }
  return lines.join('\n');
}

function formatOutput(raw) {
  return (raw || '(无输出，编译通过)').split('\n').slice(-80).join('\n').slice(-4000);
}

/* ---------------- 结果缓存（按代码内容，跨学习者复用） ---------------- */

const cache = new Map();

const cacheKey = code => crypto.createHash('sha256').update(String(code)).digest('hex');

function cacheGet(key) {
  if (!cache.has(key)) return null;
  const v = cache.get(key);
  cache.delete(key);
  cache.set(key, v);   /* LRU：命中后移到末尾 */
  return v;
}

function cachePut(key, value) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

/* ---------------- 文件 URI ---------------- */

/* 绝对路径 → file URI；盘符冒号与分隔符保留，空格等按 UTF-8 百分号编码。 */
function toFileUri(absPath) {
  const p = absPath.replace(/\\/g, '/');
  const encoded = encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F');
  return 'file:///' + encoded;
}

/* ---------------- 常驻工作进程（lean --server） ---------------- */

class LeanServer {
  constructor(index) {
    this.index = index;
    this.proc = null;
    this.buf = Buffer.alloc(0);
    this.pending = new Map();
    this.nextId = 1;
    this.version = 0;
    this.inFlight = null;
    this.dead = false;
    this.ready = false;
    this.busy = false;
    this.restarting = false;
    this.filePath = path.join(DATA_DIR, 'judge', `scratch-${index}.lean`);
    this.uri = toFileUri(this.filePath);
  }

  reset() {
    this.buf = Buffer.alloc(0);
    this.pending = new Map();
    this.nextId = 1;
    this.version = 0;
    this.inFlight = null;
    this.dead = false;
    this.ready = false;
  }

  /* 冷启 = 付掉唯一一次 Mathlib import 成本（约 22 s）
     哨兵声明必然报错：等「非空诊断」出现，即证明环境已加载、诊断通道已通。
     （冷启期间会先收到若干条空的占位诊断，不能用「收到 publish」判定就绪。） */
  async start() {
    this.reset();
    this.spawn();
    await this.request('initialize', {
      processId: process.pid,
      rootUri: toFileUri(LAKE_DIR),
      capabilities: {},
      workspaceFolders: null
    });
    this.notify('initialized', {});
    await this.change(buildSource('warmup', 'theorem __c5_warmup : True := by exact 5'), d => d.length > 0);
    this.ready = true;
  }

  spawn() {
    const env = { ...process.env };
    if (leanPath) env.LEAN_PATH = leanPath;
    this.proc = spawn('lean', ['--server'], { cwd: LAKE_DIR, windowsHide: true, env });
    this.proc.stdout.on('data', d => this.onData(d));
    this.proc.stderr.on('data', d => { if (VERBOSE) process.stderr.write(`[lean#${this.index}] ${d}`); });
    this.proc.on('error', err => this.die(err));
    this.proc.on('close', code => this.die(new Error(`lean --server 退出（code=${code}）`)));
  }

  /* 增量编译：首次 didOpen 建档，之后 didChange 全文替换，复用已加载环境。
     ready 判定：稳态下每个版本只发布一次且即最终结果；仍留一个短暂沉降窗口，
     以防同版本随后补发一条更正后的诊断（占位诊断恒为空，不会误触发）。 */
  change(text, ready = () => true) {
    return new Promise((resolve, reject) => {
      const version = ++this.version;
      let diags = null;
      let settle = null;
      const overall = setTimeout(() => {
        this.inFlight = null;
        const err = new Error(`编译超时（${COMPILE_TIMEOUT_MS}ms）`);
        err.timedOut = true;
        reject(err);
      }, COMPILE_TIMEOUT_MS);
      const finish = () => {
        clearTimeout(overall);
        if (settle) clearTimeout(settle);
        this.inFlight = null;
        resolve(diags || []);
      };
      this.inFlight = {
        version,
        onPublish: d => {
          diags = d;
          if (!ready(d)) return;
          if (settle) clearTimeout(settle);
          settle = setTimeout(finish, SETTLE_MS);
        },
        onDead: err => {
          clearTimeout(overall);
          if (settle) clearTimeout(settle);
          reject(err);
        }
      };
      if (version === 1) {
        this.notify('textDocument/didOpen', {
          textDocument: { uri: this.uri, languageId: 'lean4', version, text }
        });
      } else {
        this.notify('textDocument/didChange', {
          textDocument: { uri: this.uri, version },
          contentChanges: [{ text }]
        });
      }
    });
  }

  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }

  notify(method, params) {
    this.send({ jsonrpc: '2.0', method, params });
  }

  send(msg) {
    if (!this.proc || this.dead) return;
    const body = JSON.stringify(msg);
    this.proc.stdin.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
  }

  onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      const sep = this.buf.indexOf('\r\n\r\n');
      if (sep < 0) break;
      const m = /Content-Length:\s*(\d+)/i.exec(this.buf.subarray(0, sep).toString('utf8'));
      if (!m) { this.buf = this.buf.subarray(sep + 4); continue; }
      const len = +m[1];
      if (this.buf.length < sep + 4 + len) break;
      const body = this.buf.subarray(sep + 4, sep + 4 + len).toString('utf8');
      this.buf = this.buf.subarray(sep + 4 + len);
      let msg; try { msg = JSON.parse(body); } catch { continue; }
      this.dispatch(msg);
    }
  }

  dispatch(msg) {
    if (msg.id != null && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || 'LSP 调用失败'));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'textDocument/publishDiagnostics') {
      const params = msg.params || {};
      if (this.inFlight && params.version === this.inFlight.version) {
        this.inFlight.onPublish(params.diagnostics || []);
      }
    }
  }

  die(err) {
    if (this.dead) return;
    this.dead = true;
    this.ready = false;
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
    if (this.inFlight) {
      const f = this.inFlight;
      this.inFlight = null;
      f.onDead(err);
    }
  }

  kill() {
    this.dead = true;
    this.ready = false;
    try { this.proc?.kill(); } catch { /* ignore */ }
  }
}

/* ---------------- 降级路径：旧的 `lake env lean` 单次编译 ---------------- */

let legacySeq = 0;

function runLegacy(job) {
  return new Promise(resolve => {
    const scratch = path.join(DATA_DIR, 'judge');
    fs.mkdirSync(scratch, { recursive: true });
    const file = path.join(scratch, `${job.kind}-${Date.now()}-${legacySeq++}.lean`);
    fs.writeFileSync(file, job.src, 'utf8');

    const t0 = Date.now();
    const child = spawn('lake', ['env', 'lean', file], { cwd: LAKE_DIR, windowsHide: true });
    let raw = '';
    const timer = setTimeout(() => child.kill(), COMPILE_TIMEOUT_MS);
    const finish = r => { clearTimeout(timer); fs.rmSync(file, { force: true }); resolve(r); };
    child.stdout.on('data', d => { raw += d; });
    child.stderr.on('data', d => { raw += d; });
    child.on('error', err => finish({ ok: false, raw: '', output: `判卷环境不可用：${err.message}（需本机 elan/lake）`, ms: Date.now() - t0 }));
    child.on('close', exitCode => finish({
      ok: exitCode === 0,
      raw,
      output: formatOutput(raw),
      ms: Date.now() - t0
    }));
  });
}

/* ---------------- 工作池调度 ---------------- */

const workers = [];
const waiting = [];
let leanPath = null;
let mode = 'lsp';        /* 'lsp' | 'legacy' */
let legacyBusy = false;

function resolveLeanPath() {
  try {
    const r = spawnSync('lake', ['env', 'printenv', 'LEAN_PATH'], {
      cwd: LAKE_DIR, encoding: 'utf8', windowsHide: true, timeout: 30000
    });
    if (r.status === 0 && r.stdout && r.stdout.trim()) return r.stdout.trim();
  } catch { /* ignore */ }
  return null;
}

/* 每个工作进程常驻约 2.3 GB（Mathlib 环境），故默认随内存收敛，弱服务器自动降为 1。
   C5_LEAN_WORKERS=0 表示不用工作池，走旧的串行编译路径（排查用）。 */
function resolveWorkerCount() {
  const raw = Number(process.env.C5_LEAN_WORKERS);
  if (process.env.C5_LEAN_WORKERS === '0') return 0;
  if (Number.isFinite(raw) && raw >= 1) return Math.min(8, Math.floor(raw));
  const gb = os.totalmem() / (1024 ** 3);
  return Math.max(1, Math.min(2, Math.floor(gb / 8)));
}

function dispatch() {
  if (!waiting.length) return;
  if (mode === 'legacy') { runLegacyLane(); return; }

  let served = false;
  for (const w of workers) {
    if (!waiting.length) break;
    if (w.busy || !w.ready) continue;
    const job = waiting.shift();
    w.busy = true;
    served = true;
    runOnWorker(w, job).finally(() => { w.busy = false; dispatch(); });
  }

  /* 全部工作进程不可用（已死且无重启在途）→ 整体降级为串行旧路径，避免请求空等 */
  if (!served && waiting.length && workers.length
      && workers.every(w => w.dead && !w.restarting)) {
    mode = 'legacy';
    log('工作池不可用，降级为串行编译路径');
    runLegacyLane();
  }
}

async function runOnWorker(w, job) {
  const t0 = Date.now();
  try {
    const diagnostics = await w.change(job.src);
    const raw = synthesizeRaw(diagnostics, w.filePath);
    const result = {
      ok: !diagnostics.some(d => d.severity === 1),
      raw,
      output: formatOutput(raw),
      ms: Date.now() - t0
    };
    cachePut(job.key, result);
    job.resolve(result);
  } catch (err) {
    log(`工作进程 #${w.index} 编译失败：${err.message}`);
    if (err.timedOut) {
      /* 编译超时＝该份代码把 Lean 卡死（病态 tactic），重跑只会再卡一次；换新进程并如实报错 */
      w.kill();
      restartWorker(w);
      const e = new Error(`编译超时（${COMPILE_TIMEOUT_MS}ms），请检查证明中是否有无法终止的搜索`);
      e.status = 504;
      job.reject(e);
      return;
    }
    if (w.dead) restartWorker(w);
    /* 工作进程崩溃：旧路径兜底重试一次，保证请求不丢 */
    try {
      const result = await runLegacy(job);
      cachePut(job.key, result);
      job.resolve(result);
    } catch (e) {
      job.reject(e);
    }
  }
}

function restartWorker(w) {
  w.kill();
  w.restarting = true;
  w.start()
    .then(() => { log(`工作进程 #${w.index} 已重启`); dispatch(); })
    .catch(err => { log(`工作进程 #${w.index} 重启失败：${err.message}`); dispatch(); })
    .finally(() => { w.restarting = false; dispatch(); });
}

function runLegacyLane() {
  if (legacyBusy) return;
  const job = waiting.shift();
  if (!job) return;
  legacyBusy = true;
  runLegacy(job)
    .then(result => { cachePut(job.key, result); job.resolve(result); })
    .catch(job.reject)
    .finally(() => { legacyBusy = false; dispatch(); });
}

/* ---------------- 对外接口 ---------------- */

/* 队列已满＝系统过载，此时才回 429；正常并发进入队列等待，不再直接拒绝。 */
export const busy = () => waiting.length >= MAX_QUEUE;

export function runLean({ kind, tag, code }) {
  const key = cacheKey(code);
  const hit = cacheGet(key);
  if (hit) return Promise.resolve(hit);

  const src = buildSource(tag, code);
  return new Promise((resolve, reject) => {
    if (waiting.length >= MAX_QUEUE) {
      const err = new Error('判卷排队已满，请稍后重试');
      err.status = 429;
      reject(err);
      return;
    }
    waiting.push({ kind, tag, code, src, key, resolve, reject });
    dispatch();
  });
}

/* 启动工作池：解析 LEAN_PATH、派生常驻进程、后台冷启。 */
export function initCompiler() {
  leanPath = resolveLeanPath();
  if (!leanPath) {
    mode = 'legacy';
    log('未取得 LEAN_PATH，使用串行编译路径');
  }
  const n = mode === 'legacy' ? 0 : resolveWorkerCount();
  if (n === 0) mode = 'legacy';
  log(`工作进程数 ${n}${mode === 'legacy' ? '（降级为串行编译路径）' : ''}`);
  for (let i = 0; i < n; i++) {
    const w = new LeanServer(i);
    workers.push(w);
    w.start()
      .then(() => { log(`工作进程 #${i} 就绪`); dispatch(); })
      .catch(err => { log(`工作进程 #${i} 启动失败：${err.message}`); dispatch(); });
  }
}

export function compilerStats() {
  return {
    mode,
    workers: workers.map(w => ({ index: w.index, ready: w.ready, busy: w.busy, dead: w.dead })),
    queued: waiting.length,
    cached: cache.size
  };
}

export function shutdownCompiler() {
  for (const w of workers) w.kill();
  workers.length = 0;
  waiting.length = 0;
}

/* ---------------- 诊断解析（沿用旧实现，供既有调用方使用） ---------------- */

/* Lean 4 编译诊断解析：file.lean:LINE:COL: level: message（对工具链差异宽容，解析失败行留在 output 展示） */
const DIAG_RE = /^.*\.lean:(\d+):(\d+):\s*(error|warning|information):\s*(.*)$/;

export function parseDiagnostics(raw) {
  const diagnostics = [];
  for (const line of String(raw).split('\n')) {
    const m = DIAG_RE.exec(line.trim());
    if (m) diagnostics.push({ level: m[3], line: +m[1], column: +m[2], message: m[4] });
  }
  return diagnostics;
}

export function parseGoal(raw) {
  return {
    hasSorry: /declaration uses [`'"]sorry[`'"]/.test(raw),
    hasOpenGoals: /unsolved goals/.test(raw)
  };
}
