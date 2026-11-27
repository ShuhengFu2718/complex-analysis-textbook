/* _relpkg.mjs —— release 泳道「打包 / 更新」夹具助手（round-02 新增）
 *
 * 与 _relutil.mjs 的分工：
 *   _relutil.mjs —— 通用能力（调用 PowerShell、目录指纹、zip 枚举、清单解析）
 *   _relpkg.mjs   —— 发行链路专用的夹具语义（版本抬升、打包、故障包构造、安装目录克隆）
 *
 * 隔离约定（与 round-01 一致）：
 *   - 一切写入目标都在 LANE_ROOT（工位）之下；真实仓库只读。
 *   - 工位内的 VERSION / release/notes 是**工位副本**，改动不触达真实仓库。
 */
import fs from 'node:fs';
import path from 'node:path';
import { LANE_ROOT } from '../_ctx.mjs';
import { runPs, extractZip, zipDir, copyTree } from './_relutil.mjs';

export const WS = LANE_ROOT;
export const TOOLS = path.join(WS, 'tools', 'update');
export const PACK = path.join(TOOLS, 'pack-release.ps1');
export const CHECKSUMS = path.join(TOOLS, 'checksums.ps1');
export const APPLY = path.join(TOOLS, 'apply-update.ps1');
export const SELFCHECK = path.join(TOOLS, 'selfcheck.ps1');
export const PUBLISH = path.join(TOOLS, 'publish.ps1');
export const VERSION_FILE = path.join(WS, 'VERSION');
export const NOTES_DIR = path.join(WS, 'release', 'notes');
export const VERSIONS_JSON = path.join(WS, 'release', 'versions.json');
export const REGISTRY_JSON = path.join(WS, 'release', 'registry.json');
export const LOCAL_INSTALL = path.join(WS, 'Channel5-Local');
export const BUILD_DIR = path.join(WS, 'build');
export const WORK_DIR = path.join(WS, 'work');

export const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* ignore */ } };
export const readJsonSafe = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); } catch { return null; } };
/** 解析 JSON **文本**（与 readJsonSafe 区分：后者收路径） */
export const parseJson = (text) => { try { return JSON.parse(String(text).replace(/^﻿/, '')); } catch { return null; } };
export const ensureDir = (p) => { fs.mkdirSync(p, { recursive: true }); return p; };

/** 工位内当前版本号 */
export function readVersion() {
  return fs.readFileSync(VERSION_FILE, 'utf8').trim();
}

/** 台账里最后一个 status='已发布' 的版本 */
export function latestReleasedVersion() {
  const doc = readJsonSafe(VERSIONS_JSON);
  if (!doc || !Array.isArray(doc.versions)) return null;
  let latest = null;
  for (const v of doc.versions) {
    if (!v || v.status !== '已发布') continue;
    if (latest === null || compareVer(v.version, latest) > 0) latest = String(v.version);
  }
  return latest;
}

export function compareVer(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/** 取一个「台账之上」的版本号 */
export function nextUnreleasedVersion() {
  const latest = latestReleasedVersion();
  const base = (latest || readVersion()).split('.').map(Number);
  return `${base[0]}.${base[1]}.${base[2] + 1}`;
}

/**
 * 临时把工位 VERSION 抬到 target，并按 target 生成 release/notes/v<target>.md。
 * 返回 restore()，必须在收尾调用（否则后续用例会以被抬高的版本为基线）。
 */
export function bumpVersion(target) {
  const base = readVersion();
  const noteSrc = path.join(NOTES_DIR, `v${base}.md`);
  const noteDst = path.join(NOTES_DIR, `v${target}.md`);
  // target === base（根版本即「待发布」版本，发布记录尚未追加）时，v<target>.md 就是既有的
  // 说明文件 —— 不得当作临时产物，否则 restore() 会把它删掉，导致后续所有打包报 E_NOTES_MISSING。
  let created = false;
  if (noteSrc !== noteDst && fs.existsSync(noteSrc)) {
    const txt = fs.readFileSync(noteSrc, 'utf8').split(base).join(target);
    fs.writeFileSync(noteDst, txt, 'utf8');
    created = true;
  }
  fs.writeFileSync(VERSION_FILE, target + '\n', 'utf8');
  return {
    base, target,
    restore() {
      try { fs.writeFileSync(VERSION_FILE, base + '\n', 'utf8'); } catch { /* ignore */ }
      if (created) { try { fs.rmSync(noteDst, { force: true }); } catch { /* ignore */ } }
    },
  };
}

/**
 * 执行 pack-release.ps1。
 * @param outDir 打包输出目录（空 ⇒ 工位 build/，同时产出 build/stage 供 test-env 使用）
 */
export function packRelease(outDir, opts = {}) {
  const args = [];
  if (outDir) args.push('-OutDir', outDir);
  if (opts.sourceDataDir) args.push('-SourceDataDir', opts.sourceDataDir);
  if (opts.version) args.push('-Version', opts.version);
  return runPs(PACK, args, { cwd: WS, timeoutMs: opts.timeoutMs || 1800000 });
}

/** 为 zip 重新生成校验值清单（故障包必须重算，否则测的是校验而非自检） */
export function regenManifest(zipPath, manifestPath) {
  return runPs(CHECKSUMS, ['-Action', 'Generate', '-Target', zipPath, '-Manifest', manifestPath],
    { cwd: WS, timeoutMs: 900000 });
}

/**
 * 构造「故障包」：解开正常包 → 对指定文件注入故障 → 重新打包 → 重算清单。
 * @param inject 形如 { relPath: 'server/index.js', mode: 'throw' | 'exit1' | 'pass' | 'prepend', text }
 *   mode='pass'：把该脚本替换成恒成功的桩（用于让故障注入矩阵能越过前序步骤）
 * @returns { zipPath, manifestPath, stageDir, injected }
 */
export function makeFaultPackage(srcZip, workDir, injects) {
  const stageDir = path.join(workDir, 'fault-stage');
  rmrf(workDir);
  ensureDir(workDir);
  const ex = extractZip(srcZip, stageDir);
  if (ex.code !== 0) throw new Error('解开源包失败：' + ex.combined.slice(-200));
  const applied = [];
  for (const inj of injects) {
    const target = path.join(stageDir, inj.relPath.replace(/\//g, '\\'));
    if (!fs.existsSync(target)) throw new Error('故障注入目标不存在：' + inj.relPath);
    const original = fs.readFileSync(target, 'utf8');
    let next = original;
    if (inj.mode === 'throw') {
      next = '/* QA-02-release 注入故障：故意失败 */\nthrow new Error("QA injected fault in ' + inj.relPath + '");\n' + original;
    } else if (inj.mode === 'exit1') {
      next = '/* QA-02-release 注入故障：故意以非零码退出 */\nconsole.error("QA injected fault in ' + inj.relPath + '");\nprocess.exit(1);\n' + original;
    } else if (inj.mode === 'pass') {
      next = '/* QA-02-release 注入：恒成功的桩（用于让矩阵能到达目标步骤） */\n' +
        'console.log("QA stub passed: ' + inj.relPath + '");\nprocess.exit(0);\n';
    } else if (inj.mode === 'prepend') {
      next = (inj.text || '') + original;
    } else {
      throw new Error('未知注入模式：' + inj.mode);
    }
    fs.writeFileSync(target, next, 'utf8');
    applied.push({ relPath: inj.relPath, mode: inj.mode, beforeLen: original.length, afterLen: next.length });
  }
  const zipPath = path.join(workDir, 'fault-package.zip');
  const zz = zipDir(stageDir, zipPath);
  if (zz.code !== 0) throw new Error('故障包重新打包失败：' + zz.combined.slice(-200));
  const manifestPath = path.join(workDir, 'fault-checksums.sha256');
  const bg = regenManifest(zipPath, manifestPath);
  if (bg.code !== 0) throw new Error('故障包清单重算失败：' + bg.combined.slice(-200));
  return { zipPath, manifestPath, stageDir, injected: applied };
}

/**
 * 克隆一个安装目录（工位内 Channel5-Local 的副本），并植入合成学习记录。
 * @returns { dir, dataDir }
 */
export function cloneInstall(tag, opts = {}) {
  const base = opts.baseDir || WORK_DIR;
  const dir = path.join(base, tag);
  rmrf(dir);
  copyTree(LOCAL_INSTALL, dir);
  const dataDir = path.join(dir, 'server', 'data');
  if (opts.synthetic !== false) {
    rmrf(dataDir);
    ensureDir(path.join(dataDir, 'learners'));
    ensureDir(path.join(dataDir, 'judge'));
    fs.writeFileSync(path.join(dataDir, 'learners', 'synthetic-learner.json'),
      JSON.stringify({ progress: { 'ch03-goursat-rect-04': true }, notes: { 'ch03-goursat-rect-04': '合成笔记-勿删' } }, null, 2), 'utf8');
    fs.writeFileSync(path.join(dataDir, 'discussions.json'),
      JSON.stringify({ ch03: [{ id: 'synthetic', text: '合成讨论-勿删' }] }, null, 2), 'utf8');
    fs.writeFileSync(path.join(dataDir, 'local-learner.json'), JSON.stringify({ id: 'synthetic' }), 'utf8');
    fs.writeFileSync(path.join(dataDir, 'judge', 'synthetic.lean'), '-- synthetic\n', 'utf8');
  }
  return { dir, dataDir };
}

/** 执行 apply-update.ps1 */
export function applyUpdate(pkgZip, manifestPath, installDir, opts = {}) {
  const args = ['-Package', pkgZip, '-Checksums', manifestPath, '-InstallDir', installDir];
  if (opts.skipSelfCheck) args.push('-SkipSelfCheck');
  if (opts.force) args.push('-Force');
  return runPs(APPLY, args, {
    cwd: WS,
    env: opts.env || { C5_TIMEOUT_MS: String(opts.timeoutMs || 90000) },
    timeoutMs: opts.wallTimeoutMs || 1800000,
  });
}

/**
 * 读取安装目录里**最新一次**自检的日志目录与摘要。
 * @returns { logDir, summary, steps: [{name,state,exitCode,log,logText}] }
 */
export function readSelfCheckState(installDir) {
  const logsRoot = path.join(installDir, '.update-state', 'logs');
  const result = { logDir: null, summary: null, steps: [], logsRoot };
  if (!fs.existsSync(logsRoot)) return result;
  const dirs = fs.readdirSync(logsRoot)
    .map(n => path.join(logsRoot, n))
    .filter(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } })
    .sort();
  if (!dirs.length) return result;
  const logDir = dirs[dirs.length - 1];
  result.logDir = logDir;
  const summaryPath = path.join(logDir, 'summary.json');
  if (fs.existsSync(summaryPath)) result.summary = readJsonSafe(summaryPath);
  const names = ['1-purity', '2-content', '3-capability', '4-regression', '5-judge'];
  for (const n of names) {
    const f = path.join(logDir, n + '.log');
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    const m = /^\[EXIT\]\s*(-?\d+)/m.exec(text);
    const to = /^\[TIMEOUT\]/m.test(text);
    result.steps.push({
      name: n,
      log: f,
      logText: text,
      exitCode: m ? Number(m[1]) : (to ? -2 : null),
      timedOut: to,
    });
  }
  return result;
}

/** 取 update-log.jsonl 的最后一条记录 */
export function lastUpdateRecord(installDir) {
  const p = path.join(installDir, '.update-state', 'update-log.jsonl');
  if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  if (!lines.length) return null;
  return parseJson(lines[lines.length - 1]);
}

/** 列出安装目录 .update-state/logs 下的全部自检日志目录名（按时间戳升序） */
export function listSelfCheckLogDirs(installDir) {
  const root = path.join(installDir, '.update-state', 'logs');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .filter(n => /^\d{8}T\d{6}$/.test(n))
    .sort();
}
