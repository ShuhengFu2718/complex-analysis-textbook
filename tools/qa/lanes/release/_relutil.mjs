/* _relutil.mjs —— release 泳道测试脚本的共享工具
 *
 * 提供三类能力：
 *   ① runPs / runPsInline —— 在工位内调用 PowerShell 脚本并回收退出码与输出
 *   ② 目录 / 文件指纹 —— 用于「数据区零变化」类断言
 *   ③ zip 条目枚举 —— 用于「产物内不得含 server/data」类断言
 *
 * 隔离约定：
 *   - 一切写入目标都在 LANE_ROOT（工位）之下；REPO 只读。
 *   - PowerShell 调用必须带 -ExecutionPolicy Bypass（round-05 实测：本机执行策略已变为
 *     Restricted，各作用域均为 Undefined ⇒ 不带 Bypass 时 `& 'x.ps1'` 抛
 *     PSSecurityException: UnauthorizedAccess，全部 runPs 用例连环假红）。
 *     这与回归入口（run-regression.ps1 / Invoke-LaneScript.ps1）调用 .ps1 的方式一致。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PS = 'powershell';

/** PowerShell 单引号串转义 */
export function psq(s) {
  return String(s).replace(/'/g, "''");
}

/** 执行一个 .ps1 脚本（-Command 内联调用，可正确回传退出码与 UTF-8 输出）
 *
 * 注意：PowerShell 的调用运算符 `&` 不会把带引号的 '-OutDir' 当作参数名，
 * 必须以「裸记号」形式传入参数名，否则会被当成位置参数值。
 * 因此本函数按约定区分：形如 -Name 的记号原样输出，其余一律加单引号。
 */
export function runPs(script, args = [], opts = {}) {
  const argStr = args.map(a => (/^-[A-Za-z][A-Za-z0-9]*$/.test(String(a)) ? String(a) : `'${psq(a)}'`)).join(' ');
  const code = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & '${psq(script)}' ${argStr}`;
  return execPs(code, opts);
}

/** 执行一段 PowerShell 内联代码 */
export function runPsInline(code, opts = {}) {
  return execPs(`[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ${code}`, opts);
}

function execPs(code, opts = {}) {
  const r = spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', code], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    cwd: opts.cwd,
    env: { ...process.env, ...(opts.env || {}) },
    timeout: opts.timeoutMs || 900000,
  });
  const stdout = r.stdout || '';
  const stderr = r.stderr || '';
  return {
    code: r.status === null ? -1 : r.status,
    stdout,
    stderr,
    combined: stdout + stderr,
    signal: r.signal || null,
    error: r.error ? String(r.error.message) : null,
  };
}

/** 单文件 sha256 */
export function fileSha256(p) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  } catch {
    return null;
  }
}

/**
 * 目录指纹：逐文件记录 相对路径 / 字节数 / sha256 / mtimeMs，并给出总摘要。
 * 用于「更新/回退全过程数据区不得被写、删、改名」的逐条比对。
 */
export function dirFingerprint(dir) {
  const files = [];
  if (!fs.existsSync(dir)) {
    return { root: dir, exists: false, files, digest: 'ABSENT', dirMtimeMs: null };
  }
  const walk = (d, rel) => {
    let items = [];
    try { items = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      const full = path.join(d, it.name);
      const r = rel ? rel + '/' + it.name : it.name;
      if (it.isDirectory()) walk(full, r);
      else if (it.isFile()) {
        let st = null;
        try { st = fs.statSync(full); } catch { /* 竞态删除 */ }
        files.push({
          rel: r,
          size: st ? st.size : -1,
          sha256: fileSha256(full),
          mtimeMs: st ? st.mtimeMs : -1,
        });
      }
    }
  };
  walk(dir, '');
  files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(`${f.rel}|${f.size}|${f.sha256}\n`);
  let dirMtimeMs = null;
  try { dirMtimeMs = fs.statSync(dir).mtimeMs; } catch { /* ignore */ }
  return { root: dir, exists: true, files, digest: h.digest('hex'), dirMtimeMs };
}

/** 两个目录指纹的差异清单（空数组 = 完全一致） */
export function diffFingerprints(a, b) {
  const diffs = [];
  const ma = new Map(a.files.map(f => [f.rel, f]));
  const mb = new Map(b.files.map(f => [f.rel, f]));
  for (const [rel, fa] of ma) {
    if (!mb.has(rel)) { diffs.push(`缺失 ${rel}`); continue; }
    const fb = mb.get(rel);
    if (fa.sha256 !== fb.sha256) diffs.push(`内容变更 ${rel}`);
    else if (fa.size !== fb.size) diffs.push(`大小变更 ${rel}`);
    else if (fa.mtimeMs !== fb.mtimeMs) diffs.push(`时间戳变更 ${rel}`);
  }
  for (const rel of mb.keys()) if (!ma.has(rel)) diffs.push(`新增 ${rel}`);
  return diffs;
}

/** 列出 zip 内全部条目（相对路径，'/' 分隔） */
export function listZipEntries(zipPath) {
  const r = runPsInline(
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; ` +
    `$z=[System.IO.Compression.ZipFile]::OpenRead('${psq(zipPath)}'); ` +
    `$z.Entries | ForEach-Object { $_.FullName }; $z.Dispose();`,
    { timeoutMs: 300000 }
  );
  if (r.code !== 0) return { entries: [], error: r.combined };
  const entries = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return { entries, error: null };
}

/** 解压 zip 到目标目录 */
export function extractZip(zipPath, destDir) {
  return runPsInline(
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; ` +
    `if (Test-Path -LiteralPath '${psq(destDir)}') { Remove-Item -LiteralPath '${psq(destDir)}' -Recurse -Force }; ` +
    `New-Item -ItemType Directory -Force -Path '${psq(destDir)}' | Out-Null; ` +
    `[System.IO.Compression.ZipFile]::ExtractToDirectory('${psq(zipPath)}', '${psq(destDir)}');`,
    { timeoutMs: 600000 }
  );
}

/** 把目录压成 zip（条目根 = 目录本身，不含基目录） */
export function zipDir(srcDir, zipPath) {
  return runPsInline(
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; ` +
    `if (Test-Path -LiteralPath '${psq(zipPath)}') { Remove-Item -LiteralPath '${psq(zipPath)}' -Force }; ` +
    `[System.IO.Compression.ZipFile]::CreateFromDirectory('${psq(srcDir)}', '${psq(zipPath)}', ` +
    `[System.IO.Compression.CompressionLevel]::Optimal, $false);`,
    { timeoutMs: 600000 }
  );
}

/** 解析 checksums.sha256 清单为 { path -> sha256 }（忽略 '#' 头） */
export function parseManifest(manifestPath) {
  const text = fs.readFileSync(manifestPath, 'utf8');
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const m = /^([0-9a-fA-F]{64})\s\s(.+)$/.exec(line);
    if (m) map.set(m[2], m[1].toLowerCase());
  }
  return map;
}

/** 递归复制目录（Node 版，忽略符号链接） */
export function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}
