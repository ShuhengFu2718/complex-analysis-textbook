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

/* ---------------- worker 内存自监视（QA-04-formal-002 / BE-2） ----------------
 * 突发负载 + 超时重启曾把单 worker 工作集推到 15–18 GB（吃掉全机 55% 内存），
 * 挤爆整机 commit charge ⇒ 连带 olean 读失败。串行平稳负载 3.3–4.8 GB 不增长。
 * 上限 6 GB（哨兵 qa-formal-worker-memory 同口径：稳态约 2 倍余量），30 s 巡检一次。 */
const WORKER_MEM_LIMIT_MB = 6 * 1024;     /* 6 GB */
const MEM_CHECK_INTERVAL_MS = 30000;      /* 巡检周期 */
const MEM_KILL_WAIT_MS = 15000;           /* 内存重启时等旧进程退出的上限，超时强制杀树 */
const RSS_CACHE_TTL_MS = 10000;           /* /api/health 读数的缓存有效期（避免每次请求都 spawn tasklist） */

const SEVERITY = { 1: 'error', 2: 'warning', 3: 'information', 4: 'hint' };

const log = (...a) => console.log('[compile]', ...a);

/* 与旧实现逐字节一致的源码拼装：挖空体固定从第 8 行开始，行号与 CLI 基准对齐。 */
function buildSource(tag, code) {
  return [...PRELUDE, `-- ${tag}`, String(code), ''].join('\n');
}

/* 诊断合成为与 CLI 同构的文本，使既有 parseDiagnostics / parseGoal 无需改动。
   路径脱敏（QA-01-api-003）：只下发文件名，不下发服务端本机绝对路径。 */
function synthesizeRaw(diagnostics, filePath) {
  const name = path.basename(filePath || 'scratch.lean');
  const lines = [];
  for (const d of diagnostics) {
    const level = SEVERITY[d.severity] || 'error';
    const line = (d.range?.start?.line ?? 0) + 1;
    const column = d.range?.start?.character ?? 0;
    const [head, ...rest] = String(d.message ?? '').split('\n');
    lines.push(`${name}:${line}:${column}: ${level}: ${head}`);
    for (const r of rest) lines.push(`  ${r}`);
  }
  return lines.join('\n');
}

/* 判卷输出脱敏（QA-01-api-003 / QA-01-e2e-002）：把服务端本机绝对路径折叠为文件名。
   优先按「已知绝对路径」精确替换（可含空格，Windows 路径安全）；
   兜底再折叠残留的盘符/根路径（取最后一个路径段，保留 文件:行:列 定位结构）。 */
/* 判卷输出脱敏（QA-01-api-003 / QA-02-e2e-002）：
   面向学习者的输出不得包含服务端本机绝对路径（含盘符、用户名、仓库名、内容根）。
   分三层：
     ① 诊断形态 `绝对路径:行:列:` —— 折叠为**文件名**，保留行:列定位结构；
        这条能处理**含空格**的路径（`[^\r\n]*?` 允许空格），
        旧实现的兜底正则非贪婪，只剥掉「盘符 + 首段」，用户名/仓库名/内容根原样下发。
     ② 服务端已知的绝对目录（DATA_DIR / LAKE_DIR）—— 精确替换（可能含空格，必须精确匹配）。
     ③ 其它无空格的绝对路径 —— 兜底折叠为最后一段。 */
/* 注意：本函数必须**完全自包含**（不引用任何模块级常量或外部辅助函数）—— e2e 泳道的
   `qa-e2e-judge-redaction.mjs` 会把源码里的 redactPaths 单独抽出来求值做源码级断言，
   引用外部常量/辅助函数会直接 ReferenceError。
   已知目录由调用方以 knownDirs 传入。 */
function redactPaths(text, knownAbsPath, knownDirs = []) {
  if (!text) return '';
  const lastSeg = p => { const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')); return i >= 0 ? p.slice(i + 1) : p; };
  /* POSIX 绝对路径锚（QA-05-e2e-001）：`/usr/...` 必须出现在行首/空白/引号/括号等非路径字符之后，
     否则它只是相对路径（`a/b/c.lean`）的中间一段 —— 旧正则无锚把 `a/b/c.lean:3:1:` 撕成 `ac.lean:3:1:`。 */
  const ABSL = '(?<![\\w\\\\/\\u4e00-\\u9fff.\\-])';
  let s = String(text);
  /* ① 诊断形态：路径:行:列: */
  s = s.replace(/([A-Za-z]:[\\/][^\r\n]*?)(?=:\d+:\d+:)/g, (m, p) => lastSeg(p));
  s = s.replace(new RegExp(ABSL + '(\\/(?:[^\\r\\n\\/:]+\\/)+[^\\r\\n\\/:]+)(?=:\\d+:\\d+:)', 'g'), (m, p) => lastSeg(p));
  /* ② 已知绝对路径（精确匹配，可能含空格） */
  if (knownAbsPath) s = s.split(knownAbsPath).join(path.basename(knownAbsPath));
  for (const dir of knownDirs) {
    if (!dir) continue;
    const base = String(dir).replace(/[\\/]+$/, '');
    if (base) s = s.split(base).join('<server>');
  }
  /* ③ 兜底：**带扩展名**的绝对路径（可含空格，如 `…\Physical Mathematics with Lean\…\Foo.olean`）
     → 只保留文件名。
     ⚠ 必须**先于**④执行：④ 的字符类排除空格，对含空格的路径只能剥掉首段，
     会先吃掉盘符前缀，使本规则失去可匹配的整体路径（QA-02-e2e-002 的残留即源于此）。 */
  s = s.replace(/([A-Za-z]:[\\/][^\r\n]*?[\\/][^\r\n\\/:]+\.[A-Za-z0-9]{1,8})/g, (m, p) => lastSeg(p));
  s = s.replace(new RegExp(ABSL + '(\\/(?:[^\\r\\n\\/]+\\/)+[^\\r\\n\\/:]+\\.[A-Za-z0-9]{1,8})', 'g'), (m, p) => lastSeg(p));
  /* ③′ 盘符绝对路径、无扩展名（含含空格形态）→ 整条折叠为 `<路径>`（QA-04-api-005）。
     不能只保留最后一段：最后一段本身可能是用户名（`C:\Users\<用户名>`）、仓库名或内容根
     （`…\Physical Mathematics with Lean` / `…\Channal_3_Content`）。带扩展名的已被 ③ 处理。
     含空格段只在「其后仍跟新的路径分隔符」或「整条路径到干净边界为止」时并入匹配，
     使 `…\Physical Mathematics with Lean\Channal_3_Content` 完整折叠而不在首个空格截断。 */
  s = s.replace(/[A-Za-z]:[\\/](?:[^\s"':;(){}\\\/]+(?: [^\s"':;(){}\\\/]+)*(?=[\\/])[\\/])*[^\s"':;(){}\\\/]+(?: [^\s"':;(){}\\\/]+)*(?=$|[\s"')\]},;:])/g, '<路径>');
  /* ③″ UNC 路径 `\\server\share\…`（含无扩展名形态）→ 折叠为最后一段 */
  s = s.replace(/\\\\[^\s"':\\\/]+(?:[\\\/][^\s"':\\\/]+)+/g, m => lastSeg(m));
  /* ④ 兜底：其它无空格的绝对路径 → 最后一段 */
  s = s.replace(/([A-Za-z]:[\\/][^\s"']*[\\/])([^\s"':]+)/g, '$2');
  s = s.replace(new RegExp(ABSL + '(\\/(?:[^\\s"\':\\/]+\\/)+)([^\\s"\':]+)', 'g'), '$2');
  return s;
}

/* 「证明未完成」判定（QA-01-comp-001）：Lean 4 对 `sorry` / `admit` 只发 warning（severity=2），
   单看 severity=1 会把未完成证明判为「编译通过」。此处按诊断文本判定，与 parseGoal 同源。
   导出以便 CLI 基准路径（verify-compile-parity.mjs）复用同一口径，避免两条路径判据漂移。 */
const SORRY_RE = /declaration uses [`'"]sorry[`'"]/;
export const hasSorryWarning = text => SORRY_RE.test(String(text || ''));

function formatOutput(raw) {
  return (raw || '(无输出，编译通过)').split('\n').slice(-80).join('\n').slice(-4000);
}

/* 空输出兜底（QA-04-formal-007）：
 *   `formatOutput` 的空输出兜底文案是「(无输出，编译通过)」—— 这只对**编译成功**成立。
 *   降级路径在「子进程非零退出 + 零输出」时（如 lake 依赖刷新失败、进程被外部杀死），
 *   会得到 `ok=false` 但 output 写着「编译通过」、diagnostics 为空数组
 *   ⇒ 学习者拿到**无法定位**的判卷失败。
 *   这里按「是否成功」给出**中性且不撒谎**的文案。
 */
function formatOutputByOk(raw, ok, exitCode) {
  if (raw && raw.trim()) return formatOutput(raw);
  if (ok) return formatOutput(raw);                       /* 成功且无输出：保持原语义 */
  /* 失败且无输出：明确说明「进程异常退出」而不是谎称编译通过 */
  const code = (exitCode === undefined || exitCode === null) ? '未知' : exitCode;
  return `判卷进程异常退出（exit=${code}），未产出诊断输出（编译器无输出）`;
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

/* 进程工作集采样（内存自监视 + /api/health 读数）：
   `tasklist /FI "PID eq <pid>" /FO CSV /NH` 单行输出形如
   "lean.exe","1234","Console","1","3,391,528 K"（末列千分位逗号）。
   只认 lean 映像（防 PID 复用误判）；进程不存在 / 查询失败返回 null。
   返回 { wsKB } 或 null。 */
function leanProcRow(pid) {
  try {
    const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
      { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    const line = String(r.stdout || '').split(/\r?\n/)
      .map(l => l.trim())
      .find(l => /^"lean(\.exe)?"/i.test(l));
    if (!line) return null;
    const m = /"(\d[\d.,]*)\s*[kK]?"\s*$/.exec(line);
    if (!m) return null;
    const kb = Number(m[1].replace(/[.,\s]/g, ''));
    return { wsKB: Number.isFinite(kb) ? kb : null };
  } catch { return null; }
}

const readWorkerWsMB = pid => {
  const row = leanProcRow(pid);
  return row && row.wsKB ? Math.round(row.wsKB / 1024) : null;
};
const isLeanPidAlive = pid => !!leanProcRow(pid);

/* 工作池巡检：每个存活 worker 采样工作集并缓存；超上限 ⇒ 内存重启。 */
let memWatchTimer = null;

function startMemoryWatch() {
  if (memWatchTimer) return;
  memWatchTimer = setInterval(() => {
    for (const w of workers) {
      if (!w.proc || w.dead || w.restarting || w.memKilling) continue;
      const mb = readWorkerWsMB(w.proc.pid);
      if (mb != null) { w.rssMB = mb; w.rssAt = Date.now(); }
      if (mb != null && mb > WORKER_MEM_LIMIT_MB) w.restartForMemoryLimit(mb);
    }
  }, MEM_CHECK_INTERVAL_MS);
  if (memWatchTimer.unref) memWatchTimer.unref();
  log(`worker 内存自监视已启动：巡检 ${MEM_CHECK_INTERVAL_MS / 1000}s，上限 ${WORKER_MEM_LIMIT_MB}MB`);
}

function stopMemoryWatch() {
  if (memWatchTimer) { clearInterval(memWatchTimer); memWatchTimer = null; }
}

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
    /* 内存自监视（QA-04-formal-002 / BE-2）：memKilling = 「等旧进程退出再重启」的中间态，
       期间其它重启路径必须让行，杜绝双 worker 叠加；rssMB/rssAt 为健康面的最近采样缓存。 */
    this.memKilling = false;
    this.rssMB = null;
    this.rssAt = 0;
    this.sawFileProgress = false;   /* 该 Lean 是否提供 $/lean/fileProgress 完成信号 */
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
    const proc = spawn('lean', ['--server'], { cwd: LAKE_DIR, windowsHide: true, env });
    this.proc = proc;
    proc.stdout.on('data', d => this.onData(d));
    proc.stderr.on('data', d => { if (VERBOSE) process.stderr.write(`[lean#${this.index}] ${d}`); });
    /* 进程归属判定（QA-01-comp-003）：被杀的旧进程其 close/error 事件可能晚于新进程启动才到达，
       若不校验归属，旧事件的 close 会把**新** worker 标记为 dead，导致池规模永久缩减。 */
    proc.on('error', err => { if (this.proc === proc) this.die(err); });
    proc.on('close', code => { if (this.proc === proc) this.die(new Error(`lean --server 退出（code=${code}）`)); });
  }

  /* 增量编译：首次 didOpen 建档，之后 didChange 全文替换，复用已加载环境。
     ready 判定：稳态下每个版本只发布一次且即最终结果；仍留一个短暂沉降窗口，
     以防同版本随后补发一条更正后的诊断（占位诊断恒为空，不会误触发）。

     完成信号（QA-01-comp-002）：Lean 在 didChange 后会**先**发布一次空占位诊断，
     真实诊断要等 elaboration 结束才到。旧实现用 50ms 沉降窗口结算，一旦某次编译
     的真实诊断晚于占位 50ms（病态/慢速证明），就会以**空诊断**判为「编译通过」。
     实测（Lean 4.34）：`$/lean/fileProgress` 的 `processing` 数组在处理期间非空、
     处理结束时为空，且末尾的 `processing: []` 紧跟最后一条真实诊断之后到达。
     故改为：**必须等完成信号（processing 为空）才可结算**，空诊断不再等于「编译通过」。 */
  change(text, ready = () => true) {
    return new Promise((resolve, reject) => {
      const version = ++this.version;
      let diags = null;
      let gotDiags = false;
      let done = false;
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
      const arm = () => {
        if (settle) clearTimeout(settle);
        settle = setTimeout(finish, SETTLE_MS);
      };
      /* 可结算条件：① 已收到本版本的诊断；② 诊断满足 ready 判据；
         ③ 若该 Lean 提供完成信号，则必须已收到「处理完成」信号。 */
      const canSettle = () => {
        if (!gotDiags) return false;
        if (!ready(diags)) return false;
        if (this.sawFileProgress && !done) return false;
        return true;
      };
      this.inFlight = {
        version,
        onPublish: d => {
          diags = d;
          gotDiags = true;
          if (canSettle()) arm();
        },
        onProgress: processingCount => {
          this.sawFileProgress = true;
          if (processingCount === 0) done = true;
          if (canSettle()) arm();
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
      return;
    }
    /* Lean 专有完成信号（QA-01-comp-002）：processing 数组为空 ⇒ 该文件已处理完毕。
       末尾的「processing: []」紧跟最后一条真实诊断之后到达，是可靠的「编译结束」判据。 */
    if (msg.method === '$/lean/fileProgress') {
      const params = msg.params || {};
      if (this.inFlight && params.textDocument?.uri === this.uri) {
        this.inFlight.onProgress(Array.isArray(params.processing) ? params.processing.length : 0);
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
    /* 自愈（QA-02-formal-003）：工作进程意外死亡后必须自动重启。
       旧实现只在「作业在途」时才重启（runOnWorker 的 catch 分支）⇒ **空闲** worker 死亡永不自愈，
       池规模永久缩减；全部 worker 死光后 mode 翻 legacy 且**无任何路径翻回**，
       判卷从 0.27 s 退化为 ~23 s 串行路径且不可恢复。
       kill() 触发的死亡会被上面的 `if (this.dead) return` 早退拦下，不会重复重启。 */
    if (!this.restarting) scheduleRestart(this, err);
  }

  kill() {
    this.dead = true;
    this.ready = false;
    try { this.proc?.kill(); } catch { /* ignore */ }
  }

  /* 内存超限重启（QA-04-formal-002 / BE-2）：
     与 die()→scheduleRestart 的自愈路径不同——这里**必须先等旧进程退出再 spawn**。
     QA-04-formal-002 的「重启放大」＝旧 worker 未退出、新 worker 已起，两个 3–6 GB 进程并存
     把整机 commit 挤爆。故流程：① 在途请求先拿到结论（同 die() 口径，不得悬挂）；
     ② kill 旧进程并轮询其消失（上限 15 s，超时 taskkill /T /F 兜底）；③ 才交给 scheduleRestart。 */
  restartForMemoryLimit(rssMB) {
    if (this.dead || this.restarting || this.memKilling) return;
    this.memKilling = true;
    const cause = new Error(`工作进程内存超限（${rssMB}MB > ${WORKER_MEM_LIMIT_MB}MB），主动重启`);
    log(`工作进程 #${this.index} ${cause.message}；先等旧进程退出再重启（杜绝双 worker 叠加）`);
    /* ① 在途请求先收口 */
    this.dead = true;
    this.ready = false;
    for (const [, p] of this.pending) p.reject(cause);
    this.pending.clear();
    if (this.inFlight) {
      const f = this.inFlight;
      this.inFlight = null;
      f.onDead(cause);
    }
    /* ② 杀旧进程 → 轮询退出 → ③ 重启 */
    const pid = this.proc ? this.proc.pid : null;
    try { this.proc?.kill(); } catch { /* ignore */ }
    const t0 = Date.now();
    const poll = () => {
      const stillAlive = pid != null && isLeanPidAlive(pid);
      if (!stillAlive || Date.now() - t0 > MEM_KILL_WAIT_MS) {
        if (stillAlive) {
          log(`工作进程 #${this.index} 旧进程 ${pid} 未在 ${MEM_KILL_WAIT_MS}ms 内退出，强制杀树`);
          try { spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }); } catch { /* ignore */ }
        }
        this.memKilling = false;
        scheduleRestart(this, cause);
        return;
      }
      setTimeout(poll, 250);
    };
    poll();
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
    let settled = false;
    let timedOut = false;
    /* 超时必须杀**进程树**（QA-05-formal-001）：lake 只是启动器，真正编译的是 lean 孙进程；
       只杀 lake 会留下孤儿 lean（3–4 GB 常驻），且 lean 继承的 stdio 管道让 close 永不触发 ⇒ 判卷悬挂。 */
    const killTree = () => {
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
        } else {
          child.kill('SIGKILL');
        }
      } catch { /* ignore */ }
    };
    const timer = setTimeout(() => { timedOut = true; killTree(); }, COMPILE_TIMEOUT_MS);
    const finish = r => {
      if (settled) return;
      settled = true;
      clearTimeout(timer); clearTimeout(force);
      fs.rmSync(file, { force: true });
      resolve(r);
    };
    /* 杀树后管道仍可能被孙进程握着（close 不来）⇒ 超时 +5 s 宽限后强制收口，绝不让请求悬挂 */
    const force = setTimeout(() => {
      if (settled) return;
      const safeRaw = redactPaths(raw, file, [DATA_DIR, LAKE_DIR]);
      finish({ ok: false, raw: safeRaw, output: `判卷超时（>${Math.round(COMPILE_TIMEOUT_MS / 1000)} s），已终止编译进程`, ms: Date.now() - t0 });
    }, COMPILE_TIMEOUT_MS + 5000);
    child.stdout.on('data', d => { raw += d; });
    child.stderr.on('data', d => { raw += d; });
    child.on('error', err => finish({ ok: false, raw: '', output: `判卷环境不可用：${err.message}（需本机 elan/lake）`, ms: Date.now() - t0 }));
    child.on('close', exitCode => {
      /* 路径脱敏：编译器回显的是服务端本机绝对路径，只下发文件名（QA-01-api-003） */
      const safeRaw = redactPaths(raw, file, [DATA_DIR, LAKE_DIR]);
      /* 「未完成」判定：CLI 退出码 0 时仍可能有 sorry/admit 警告（QA-01-comp-001） */
      const ok = exitCode === 0 && !hasSorryWarning(safeRaw);
      finish({
        ok,
        raw: safeRaw,
        /* QA-04-formal-007：失败且零输出时**不得**写「编译通过」——
         * 降级路径曾出现「ok=false + diagnostics=[] + output=编译通过」，
         * 学习者拿到完全无法定位的判卷结论。 */
        output: formatOutputByOk(safeRaw, ok, exitCode),
        ms: Date.now() - t0
      });
    });
  });
}

/* ---------------- 工作池调度 ---------------- */

const workers = [];
const waiting = [];
let leanPath = null;
let mode = 'lsp';        /* 'lsp' | 'legacy' */
let legacyBusy = false;

/* 取 LEAN_PATH（QA-01-formal-008）：
   `lake env printenv LEAN_PATH` 依赖 POSIX 的 printenv 可执行文件，Windows 上默认没有
   → 恒失败 → 工作池静默降级为 21s 串行路径（与工作池相差约 80×），且只有
   `/api/health` 的 `compiler.mode="legacy"` 一个线索。
   回退方案：`lake env <解释器>` 在 lake 设置好的环境里打印变量，跨平台可用。 */
function resolveLeanPath() {
  /* 随行可用（v1.6.1）：发行包不携带 .lake（Mathlib 约 6 GB 构建产物）。
     只有 .lake/build 存在时（完成过一次 lake build）才可能取得 LEAN_PATH；否则直接判「判卷环境未配置」。
     旧实现在此仍以 60 s 为超时做 spawnSync('lake env printenv LEAN_PATH', { cwd: LAKE_DIR })：
     包内目录在但 .lake 缺失，探测要耗掉约半分钟，解压即用的启动被硬生生拖慢。 */
  if (!LAKE_DIR || !fs.existsSync(path.join(LAKE_DIR, '.lake', 'build'))) return null;
  const attempts = [
    ['lake', ['env', 'printenv', 'LEAN_PATH']],
    ['lake', ['env', 'node', '-e', 'console.log(process.env.LEAN_PATH||"")']]
  ];
  for (const [cmd, args] of attempts) {
    try {
      const r = spawnSync(cmd, args, {
        cwd: LAKE_DIR, encoding: 'utf8', windowsHide: true, timeout: 15000
      });
      const out = String(r.stdout || '').trim();
      /* LEAN_PATH 是一串以 ; / : 分隔的目录列表；长度与形态都做基本校验，避免取到噪声 */
      if (out.length > 20 && /[\\/]/.test(out)) return out;
    } catch { /* 试下一个方案 */ }
  }
  return null;
}

/* 每个工作进程常驻约 2.3–3.3 GB（Mathlib 环境）。C5_LEAN_WORKERS=0 表示不用工作池，
   走旧的串行编译路径（排查用）。
   v1.6.1 BE-2：未显式配置时**固定默认 1**——旧逻辑按总内存可算出 2，
   任何绕过 Start-LaneServer 的启动路径都会凭空多拿一个 worker（QA-04-formal-002 的放大器之一）。 */
function resolveWorkerCount() {
  if (process.env.C5_LEAN_WORKERS === '0') return 0;
  const raw = Number(process.env.C5_LEAN_WORKERS);
  if (Number.isFinite(raw) && raw >= 1) return Math.min(8, Math.floor(raw));
  return 1;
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
    /* 工作池路径同样要脱敏（QA-02-e2e-002）：synthesizeRaw 会把 worker 的临时文件
       绝对路径（DATA_DIR/judge/scratch-N.lean）拼进诊断行。 */
    const raw = redactPaths(synthesizeRaw(diagnostics, w.filePath), w.filePath, [DATA_DIR, LAKE_DIR]);
    /* 「未完成」判定：既不能有 error，也不能有 sorry/admit 类警告（QA-01-comp-001） */
    const ok = !diagnostics.some(d => d.severity === 1) && !hasSorryWarning(raw);
    const result = {
      ok,
      raw,
      /* QA-04-formal-007：失败且零诊断时**不得**写「编译通过」——
       * 两条路径（工作池 / 降级）必须同口径，否则学习者会拿到互相矛盾的说法。 */
      output: formatOutputByOk(raw, ok, null),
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
  scheduleRestart(w, new Error('主动重启'));
}

/* 工作进程自愈调度（QA-02-formal-003）：
   · 意外死亡（崩溃 / 退出）→ 自动重启，**含重试**（旧实现失败一次就放弃）；
   · 重启成功后若 mode 曾翻到 legacy，则在池恢复时**翻回** lsp（旧实现无任何路径翻回）；
   · 重启在途时 workers 里有 restarting=true ⇒ dispatch() 的「全部死光 ⇒ 翻 legacy」条件不成立，
     不会在自愈过程中误降级。 */
const RESTART_MAX_ATTEMPTS = 3;
function scheduleRestart(w, cause) {
  if (w.restarting) return;
  /* 内存重启的中间态：旧进程还没确认退出，绝不能再 spawn（QA-04-formal-002 双 worker 叠加）。
     memKilling 的轮询收尾会自行调用本函数完成重启。 */
  if (w.memKilling) return;
  w.restarting = true;
  const attempt = n => {
    w.start()
      .then(() => {
        w.restarting = false;
        log(`工作进程 #${w.index} 已自愈重启（第 ${n} 次）`);
        maybeRestorePoolMode();
        dispatch();
      })
      .catch(err => {
        if (n < RESTART_MAX_ATTEMPTS) {
          log(`工作进程 #${w.index} 重启失败（第 ${n} 次）：${err.message}；${2000 * n} ms 后重试`);
          setTimeout(() => attempt(n + 1), 2000 * n);
          return;
        }
        w.restarting = false;
        log(`工作进程 #${w.index} 重启失败（已重试 ${n} 次）：${err.message}`);
        dispatch();
      });
  };
  attempt(1);
}

/* 池恢复后把 mode 从 legacy 翻回 lsp（QA-02-formal-003）：
   旧实现中 mode 一旦翻到 legacy 就**永不翻回**，即使 worker 已重启成功。 */
function maybeRestorePoolMode() {
  if (mode !== 'legacy') return;
  if (!leanPath) return;                                  /* 本机起不了工作池，不翻 */
  const alive = workers.filter(w => w.ready && !w.dead);
  if (!alive.length) return;
  mode = 'lsp';
  log('工作池已恢复（mode legacy → lsp）');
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
  if (n > 0) startMemoryWatch();
}

export function compilerStats() {
  /* 健康面必须反映**池的实际存活状态**，不能只读 `mode` 变量（QA-04-formal-004）。
   *
   * 旧实现的漏洞：`mode` 只在 `dispatch()` 派发时发现「池全死」的那一刻才翻成 'legacy'。
   * 于是存在一个窗口 —— **池里唯一 worker 已经是 `dead:true, ready:false`**，
   * 但还没到下一次派发 —— `/api/health` 仍然报 `mode=lsp` + `reason=null`。
   * ⇒ 运维与门禁**无法从健康面看出池已死**（`qa-formal-degrade-chain` 态(c) 断言恒红）。
   *
   * 修法：按 worker 的**实时存活情况**算 effective mode 与 reason。
   *  · 没有任何存活 worker ⇒ 等价于「池被打残」⇒ 报 legacy + 对应 reason
   *  · 有存活 worker 但尚未 ready（冷启中）⇒ 仍报 lsp（此时报 legacy 会误导）
   */
  const alive = workers.filter(w => !w.dead && !w.restarting);
  const readyAlive = workers.filter(w => w.ready && !w.dead);
  const poolDead = workers.length > 0 && alive.length === 0;
  const effectiveMode = (mode === 'legacy' || poolDead) ? 'legacy' : 'lsp';

  /* 降级原因（QA-02-formal-004）：mode='legacy' 时说明白**为什么**，
     否则只有一个 mode 字段，运维无法区分「本机起不了工作池」「按配置未启用」「工作池被打残后降级」。 */
  let reason = null;
  if (effectiveMode === 'legacy') {
    if (process.env.C5_LEAN_WORKERS === '0') reason = '按配置未启用常驻工作池（C5_LEAN_WORKERS=0）';
    else if (!LAKE_DIR || !fs.existsSync(path.join(LAKE_DIR, '.lake', 'build'))) reason = 'Lean 环境未配置（缺少 .lake/build）：判卷不可用，请参阅「docs/环境配置.md」完成安装';
    else if (!leanPath) reason = '未取得 LEAN_PATH，无法启用常驻工作池';
    else if (poolDead) reason = '工作池不可用，已降级为串行编译路径';
    else reason = '工作池不可用，已降级为串行编译路径';
  }
  /* worker 内存读数（BE-2 / A8）：巡检缓存的采样值（10 s 内复用，过期即时补采一次）。
     读数失败（tasklist 异常）记 null，绝不让健康面抛错。 */
  const rssOf = w => {
    if (!w.proc || w.dead) return null;
    const now = Date.now();
    if (w.rssMB != null && now - w.rssAt < RSS_CACHE_TTL_MS) return w.rssMB;
    const mb = readWorkerWsMB(w.proc.pid);
    if (mb != null) { w.rssMB = mb; w.rssAt = now; }
    return mb;
  };
  const rssList = workers.map(w => ({ index: w.index, rssMB: rssOf(w) }));
  const workerRssMB = rssList.reduce((s, x) => s + (x.rssMB || 0), 0);
  return {
    mode: effectiveMode,
    reason,
    workers: workers.map((w, i) => ({ index: w.index, ready: w.ready, busy: w.busy, dead: w.dead, restarting: !!w.restarting, rssMB: rssList[i].rssMB })),
    /* 池存活情况（供运维与门禁判断，不依赖 mode 的滞后） */
    poolAlive: alive.length,
    poolReady: readyAlive.length,
    queued: waiting.length,
    cached: cache.size,
    /* A8：worker 内存上限自监视的可见面（null = 池未启用或读数不可得） */
    memLimitMB: effectiveMode === 'lsp' ? WORKER_MEM_LIMIT_MB : null,
    workerRssMB: effectiveMode === 'lsp' ? workerRssMB : null
  };
}

export function shutdownCompiler() {
  stopMemoryWatch();
  for (const w of workers) w.kill();
  workers.length = 0;
  waiting.length = 0;
}

/* ---------------- 诊断解析（沿用旧实现，供既有调用方使用） ---------------- */

/* Lean 4 编译诊断解析：file.lean:LINE:COL: level: message（对工具链差异宽容，解析失败行留在 output 展示）
   级别后允许带子类型（QA-01-formal-007）：Lean 4 CLI 输出形如
   `x.lean:8:27: error(lean.unknownIdentifier): Unknown identifier ...`，
   而工作池路径经 synthesizeRaw 同构化后是 `x.lean:8:27: error: Unknown identifier ...`
   —— 旧正则只认后者，导致**降级路径的诊断被整体丢弃**（实时审查面板无定位）。 */
const DIAG_RE = /^.*\.lean:(\d+):(\d+):\s*(error|warning|information)(?:\([^)]*\))?:\s*(.*)$/;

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
