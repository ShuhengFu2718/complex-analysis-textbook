/* _ctx.mjs —— 泳道测试脚本共享上下文（仓库根 / 基址 / 工位 / 证据目录）
 *
 * 为什么需要它：
 *   泳道脚本会被复制到两处运行 ——
 *     ① 仓库内 `tools/qa/lanes/<lane>/`（开发期直跑）
 *     ② 工位内 `tmp/qa-harness/<round>/<lane>/tests/`（回归时由 Invoke-LaneScript 统一调用）
 *   两处到仓库根的相对层级不同，硬编码 `..` 上溯层数必然在另一处失效。
 *   因此统一改为「环境变量优先 + 向上查找仓库标记目录」的解析方式。
 *
 * 环境变量（由 tools/qa/Invoke-LaneScript.ps1 注入）：
 *   C5_REPO_ROOT    仓库根
 *   C5_LANE_ROOT    工位根（含 evidence/ data/ logs/）
 *   C5_EVIDENCE_DIR 证据目录
 *   C5_ROUND        轮次号
 *   C5_LANE         泳道名
 *   C5_BASE_URL     被测服务基址
 *   C5_CONTENT_DIR  内容根
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** 仓库根标记：同时含这两个目录才算仓库根 */
const REPO_MARKERS = ['Channal_5_Windows', 'Channal_3_Content'];

/** 从 startDir 向上逐级查找仓库根 */
function findRepoRoot(startDir) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 12; i++) {
    if (REPO_MARKERS.every(m => fs.existsSync(path.join(dir, m)))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** 仓库根：环境变量优先；否则向上查找；再否则按 __dirname 上溯 4 级（仓库内直跑的情形） */
export const REPO = (() => {
  const fromEnv = process.env.C5_REPO_ROOT;
  if (fromEnv && fs.existsSync(path.join(fromEnv, 'Channal_5_Windows'))) return path.resolve(fromEnv);
  const found = findRepoRoot(__dirname);
  if (found) return found;
  const up4 = path.resolve(__dirname, '..', '..', '..', '..');
  return fs.existsSync(path.join(up4, 'Channal_5_Windows')) ? up4 : up4;
})();

/** 轮次号（默认 01） */
export const ROUND = process.env.C5_ROUND || '01';

/** 泳道名：优先取环境变量（Invoke-LaneScript 注入）；
 *  否则由**入口脚本**所在目录名推断（仓库内直跑时是 tools/qa/lanes/<lane>/，工位内是 <lane>/tests/）。
 *  旧实现用 _ctx.mjs 自身的 __dirname 推导，在「仓库内直跑」时恒算成 'lanes'（QA-01-formal-012）。 */
export const LANE = (() => {
  if (process.env.C5_LANE) return process.env.C5_LANE;
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
  const base = entry ? path.basename(path.dirname(entry)) : '';
  if (base && base !== 'lanes' && base !== 'tests') return base;
  const own = path.basename(__dirname);
  return own === 'lanes' ? '' : own;
})();

/** 工位根：环境变量优先；否则按 repo/tmp/qa-harness/<round>/<lane> 推导 */
export const LANE_ROOT = (() => {
  const fromEnv = process.env.C5_LANE_ROOT;
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(REPO, 'tmp', 'qa-harness', ROUND, LANE);
})();

/** 证据目录：环境变量优先；否则工位内 evidence/ */
export const EVIDENCE_DIR = (() => {
  const fromEnv = process.env.C5_EVIDENCE_DIR;
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(LANE_ROOT, 'evidence');
})();

/** 被测服务基址：环境变量优先；否则回落到该泳道的默认端口 */
const LANE_PORTS = { api: 5211, frontend: 5212, content: 5213, formal: 5214, release: 5215, e2e: 5216 };
export const BASE = (process.env.C5_BASE_URL || `http://localhost:${LANE_PORTS[LANE] || 5211}`).replace(/\/+$/, '');

/** 内容根 */
export const CONTENT = process.env.C5_CONTENT_DIR || path.join(REPO, 'Channal_3_Content');

/** 证据落盘助手：写 JSON / 文本到证据目录并返回相对仓库根的路径 */
export function dumpEvidence(name, obj) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const f = path.join(EVIDENCE_DIR, name);
  fs.writeFileSync(f, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2), 'utf8');
  return path.relative(REPO, f).replace(/\\/g, '/');
}

/** 断言器：逐条输出 PASS/FAIL <描述>，结尾汇总 "N passed, M failed"，退出码 0/1 */
export function makeAsserter() {
  let pass = 0;
  let fail = 0;
  const ok = (name, cond, extra = '') => {
    if (cond) {
      pass++;
      console.log(`PASS ${name}${extra ? ' — ' + extra : ''}`);
    } else {
      fail++;
      console.error(`FAIL ${name}${extra ? ' — ' + extra : ''}`);
    }
    return !!cond;
  };
  const finish = () => {
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  };
  return { ok, finish, get pass() { return pass; }, get fail() { return fail; } };
}
