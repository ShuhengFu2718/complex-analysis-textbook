/* qa-e2e-lib.mjs —— e2e 泳道共享工具（断言器 / HTTP 客户端 / 身份管理）
 *
 * 说明：本文件只导出函数，被同目录下的 qa-e2e-*.mjs 测试脚本引用。
 * 直接运行本文件不做任何事（退出码 0）。
 *
 * 约定：
 *   - base URL 取环境变量 C5_BASE_URL，默认 http://localhost:5216（e2e 泳道端口）
 *   - 身份自管：node fetch 不自动保存 cookie，故每个客户端显式带 cookie 头
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE = (process.env.C5_BASE_URL || 'http://localhost:5216').replace(/\/+$/, '');

/** 仓库根：本文件位于 <repo>/tools/qa/lanes/e2e/ */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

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

/** 造一个带固定 learner cookie 的客户端（cookie 身份 = 网页版身份机制） */
export function newClient(learnerId) {
  const id = learnerId || randomUUID();
  const cookie = `learner=${id}`;
  const req = async (method, p, body) => {
    const headers = { cookie };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(BASE + p, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* 非 JSON 响应（静态托管等） */ }
    return { status: res.status, headers: res.headers, text, json };
  };
  return {
    id,
    cookie,
    get: p => req('GET', p),
    post: (p, b) => req('POST', p, b),
    del: p => req('DELETE', p),
    req
  };
}

/** 纯文本抓取（静态资源用：不解析 JSON） */
export async function fetchText(p, init = {}) {
  const res = await fetch(BASE + p, init);
  return { status: res.status, headers: res.headers, text: await res.text() };
}

/** 等待服务就绪（轮询 /api/health） */
export async function waitHealthy(timeoutMs = 90000, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.status === 200) return true;
    } catch { /* 尚未就绪 */ }
    await new Promise(r => setTimeout(r, intervalMs));
  }
  return false;
}

/** 等待服务确实不可用（停服后确认端口已释放） */
export async function waitDown(timeoutMs = 30000, intervalMs = 300) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.status >= 500) return true;   /* 端口仍被占用但服务已崩 */
    } catch { return true; }              /* 连接被拒 = 已停 */
    await new Promise(r => setTimeout(r, intervalMs));
  }
  return false;
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
