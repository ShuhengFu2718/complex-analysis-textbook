/* _qa-e2e-kit.mjs —— e2e 泳道测试脚本的共享小工具（非测试脚本，勿单独运行）
 *
 * 只提供纯函数/工具，不含断言逻辑（断言器用 ../_ctx.mjs 的 makeAsserter）。
 * 与 qa-e2e-lib.mjs 的分工：
 *   · qa-e2e-lib.mjs  —— HTTP 客户端 / 身份 / 等待服务（既有，优先复用）
 *   · _qa-e2e-kit.mjs —— 本文件：结构断言辅助、键派生、证据记录、数据目录定位
 *
 * 键派生口径来源：Channal_5_Windows/server/view-projector.js
 *   taskKey  = 't-' + sha256(stepId).hex.slice(0,8)
 *   entryKey = 'e-' + sha256(entryId).hex.slice(0,8)
 *   （源码中 taskKey 声明为「由 stepId 稳定派生」，故测试侧可独立复算做等价性校验）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { LANE_ROOT, REPO, ROUND, LANE, dumpEvidence } from '../_ctx.mjs';

/* ---------------- 类型判定 ---------------- */
export const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const isArr = v => Array.isArray(v);
export const isStr = v => typeof v === 'string';
export const isNum = v => typeof v === 'number' && Number.isFinite(v);
export const isBool = v => typeof v === 'boolean';

/* ---------------- 不透明键派生与格式 ---------------- */
export const deriveTaskKey = stepId =>
  't-' + crypto.createHash('sha256').update(String(stepId)).digest('hex').slice(0, 8);
export const deriveEntryKey = entryId =>
  'e-' + crypto.createHash('sha256').update(String(entryId)).digest('hex').slice(0, 8);

export const TASK_KEY_RE = /^t-[0-9a-f]{8}$/;
export const ENTRY_KEY_RE = /^e-[0-9a-f]{8}$/;
export const UNIT_KEY_RE = /^u-[0-9a-f]{8}$/;
export const STUDY_KEY_RE = /^s-[0-9a-f]{8}$/;

/* ---------------- 内部术语禁止清单（与 verify-v15 / verify-v16 同源） ---------------- */
export const FORBIDDEN_INTERNAL = [
  /ch\d{2}-[a-z0-9-]+-u\d{2}/i,
  /\bch\d{2}-[a-z0-9-]{3,}\b/i,
  /stepId/i,
  /step id/i,
  /proof-ir/,
  /quiz-bank/,
  /\.qmd/,
  /Mathlib/,
  /ComplexToolkit/,
  /text_anchor/,
  /textAnchor/,
  /exit_check/,
  /unitId/,
  /slotKey/,
  /entryId/,
  /chapter-tasks/
];

/** 扫描文本中的内部术语；返回命中列表（空数组 = 干净）。 */
export function scanInternal(text, opts = {}) {
  const list = opts.extra || FORBIDDEN_INTERNAL;
  const hits = [];
  for (const re of list) {
    const m = String(text).match(re);
    if (m) hits.push(`${re}→${m[0]}`);
  }
  return hits;
}

/* ---------------- 深层键扫描（用于「答案永不下发」类断言） ---------------- */

/** 递归收集对象中出现的所有键名。 */
export function collectKeys(value, out = new Set(), depth = 0) {
  if (depth > 12) return out;
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, out, depth + 1);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      collectKeys(v, out, depth + 1);
    }
  }
  return out;
}

/** 断言响应体中不出现被禁键名（如 answer / candidates / match / reference）。 */
export function bannedKeysIn(value, banned) {
  const keys = collectKeys(value);
  return banned.filter(b => keys.has(b));
}

/* ---------------- 稳定比较 ---------------- */
export const stable = v => JSON.stringify(v, (k, val) =>
  (val && typeof val === 'object' && !Array.isArray(val))
    ? Object.keys(val).sort().reduce((o, kk) => { o[kk] = val[kk]; return o; }, {})
    : val);

/* ---------------- 数据目录 / 学习者文件 ---------------- */

/** 泳道数据根：环境变量优先，其次工位内 data/。 */
export function dataDir() {
  const fromEnv = process.env.C5_DATA_DIR;
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(LANE_ROOT, 'data');
}

export const learnersDir = () => path.join(dataDir(), 'learners');
export const learnerFile = id => path.join(learnersDir(), `${id}.json`);

/** 读取学习者落盘文件（不存在返回 null；存在但损坏返回 {__corrupt:true, raw}）。 */
export function readLearnerFile(id) {
  const f = learnerFile(id);
  if (!fs.existsSync(f)) return null;
  const raw = fs.readFileSync(f, 'utf8');
  try { return JSON.parse(raw); }
  catch { return { __corrupt: true, raw }; }
}

/**
 * 用**独立进程**读取学习者数据（模拟服务重启后由磁盘恢复）。
 * 复用服务端自身的 store.js 读取路径（C5_DATA_DIR 指向同一数据根），故结论等价于「重启后读盘」。
 */
export function readLearnerViaServerModule(id) {
  const serverDir = process.env.C5_LANE_ROOT
    ? path.join(process.env.C5_LANE_ROOT, 'server')
    : path.join(LANE_ROOT, 'server');
  const storePath = path.join(serverDir, 'store.js');
  if (!fs.existsSync(storePath)) return { error: `store.js 不存在：${storePath}` };
  const script =
    `import { readLearner } from ${JSON.stringify(pathToFileURL(storePath).href)};` +
    `process.stdout.write(JSON.stringify(readLearner(${JSON.stringify(id)})));`;
  try {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, C5_DATA_DIR: dataDir() },
      timeout: 60000
    });
    return JSON.parse(out);
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

/* ---------------- 证据记录 ---------------- */

/**
 * 步骤记录器：每步记录 请求 + 响应摘要，脚本末尾 dumpEvidence 落盘，
 * 使每条失败断言都能回溯到具体请求/响应。
 */
export function makeRecorder(evidenceName) {
  const steps = [];
  return {
    steps,
    /** 记一步：{ n, title, method, path, request, status, contentType, body } */
    add(step) {
      steps.push({ t: new Date().toISOString(), ...step });
      return steps[steps.length - 1];
    },
    /** 精简响应体（避免证据文件过大） */
    brief(res, max = 900) {
      const s = res.text ?? '';
      return s.length > max ? s.slice(0, max) + `…(共 ${s.length} 字符)` : s;
    },
    flush(extra = {}) {
      const rel = dumpEvidence(evidenceName, {
        script: evidenceName,
        round: ROUND,
        lane: LANE,
        repo: REPO,
        steps,
        ...extra
      });
      return rel;
    }
  };
}

/* ---------------- 小工具 ---------------- */
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const uuid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

/** 取数组中第 n 个（越界返回 undefined）。 */
export const nth = (arr, n) => (Array.isArray(arr) ? arr[n] : undefined);
