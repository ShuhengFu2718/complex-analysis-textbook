/* qa-frontend-api-contract.mjs —— 前端 api.js 调用路径 ↔ 后端 server/index.js 实际注册路由
 *
 * 覆盖方向（round-01 frontend 泳道 · ideas.md「api.js ↔ 后端路由比对」）：
 *   ① 静态解析 web/src/api.js 的每个导出方法 → 抽出 HTTP 方法 + 路径模板；
 *   ② 静态解析 Channal_5_Windows/server/index.js 的 app.get/post/delete/... → 路由表；
 *   ③ 「前端调了后端没有」= 缺陷（FAIL）；「后端有前端没调」= 仅记录（不算缺陷）；
 *   ④ api.js 中声明但从未被任何组件接线的包装方法 = 死代码（同时是「内部标识入口」风险面）。
 *
 * 纯 Node ESM，无新增依赖；只读源码，不修改任何既有文件，不发起网络请求。
 * 用法：node qa-frontend-api-contract.mjs
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence } from '../_ctx.mjs';

const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const SERVER = path.join(REPO, 'Channal_5_Windows', 'server', 'index.js');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.error(`FAIL ${name}${extra ? ' :: ' + extra : ''}`); }
};
const section = t => console.log(`\n--- ${t} ---`);
const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');

/* ---------------- 路径归一 ---------------- */

/** 找出模板串中所有「配平」的 ${...} 插值片段（支持嵌套花括号与嵌套模板串）。 */
function findInterpolations(s) {
  const spans = [];
  for (let i = 0; i < s.length - 1; i++) {
    if (s[i] !== '$' || s[i + 1] !== '{') continue;
    let d = 0, j = i + 1;
    for (; j < s.length; j++) {
      if (s[j] === '{') d++;
      else if (s[j] === '}') { d--; if (d === 0) break; }
    }
    if (j < s.length) { spans.push([i, j + 1]); i = j; }
  }
  return spans;
}

/**
 * 把模板串归一为静态路径形状：
 *   插值紧跟在 '/' 之后 → 路径段，替换为 :p；
 *   插值出现在其它位置（如条件查询串 `?x=${...}`）→ 视为查询串尾部，截断。
 */
function normalizePath(p) {
  const raw = String(p);
  const spans = findInterpolations(raw);
  let out = '';
  let last = 0;
  let truncated = false;
  for (const [a, b] of spans) {
    const before = raw.slice(last, a);
    if (before.endsWith('/')) { out += before + ':p'; last = b; }
    else { out += before; truncated = true; break; }   /* 查询串/条件后缀：截断 */
  }
  if (!truncated) out += raw.slice(last);
  out = out.split('?')[0];
  out = out.replace(/\/+$/, '') || '/';
  return out;
}
/** 归一为「方法 + 路径形状」（参数名不参与比较）。 */
const shape = (method, p) => `${method.toUpperCase()} ${normalizePath(p).replace(/:[A-Za-z0-9_]+/g, ':*')}`;

/* ---------------- ① 解析 api.js ---------------- */
section('① 解析 web/src/api.js 的导出方法');

const apiSrc = read(path.join(SRC, 'api.js'));
const apiObjStart = apiSrc.indexOf('export const api = {');
if (apiObjStart < 0) { console.error('FAIL 无法在 api.js 中定位 export const api = {'); process.exit(1); }

/* 取出 api 对象字面量的源码片段（从 '{' 到与之配对的 '}'） */
let depth = 0, objEnd = -1;
for (let i = apiSrc.indexOf('{', apiObjStart); i < apiSrc.length; i++) {
  const c = apiSrc[i];
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) { objEnd = i; break; } }
}
/* 取对象体内部（不含最外层 '{' '}'），否则成员切分的深度基准会整体偏一 */
const apiBodyRaw = apiSrc.slice(apiSrc.indexOf('{', apiObjStart) + 1, objEnd);
/* 去掉注释：成员前常有 /* v1.x ... *\/ 注释块，会让「行首 key:」匹配失败 */
const apiBody = apiBodyRaw.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');

/* 逐个顶层成员切分（按顶层逗号） */
const members = [];
{
  let d = 0, cur = '', start = 0;
  for (let i = 0; i < apiBody.length; i++) {
    const c = apiBody[i];
    if (c === '{' || c === '(' || c === '[') d++;
    else if (c === '}' || c === ')' || c === ']') d--;
    if (c === ',' && d === 0) { members.push(apiBody.slice(start, i)); start = i + 1; }
  }
  members.push(apiBody.slice(start));
}

/**
 * 抽取 body 中所有 F(...)/post(...)/fetch(...) 的第一个字符串实参。
 * 手写扫描器而非正则：api.js 存在嵌套模板串（如
 *   F(`/api/notes${stepId ? `?stepId=${encodeURIComponent(stepId)}` : ''}`)）
 * 朴素的「引号到下一个引号」匹配会在嵌套反引号处截断。
 */
function scanCalls(body) {
  const out = [];
  const re = /\b(F|post|fetch)\s*\(/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const fn = m[1];
    let i = re.lastIndex;
    while (i < body.length && /\s/.test(body[i])) i++;
    const q = body[i];
    if (q !== "'" && q !== '"' && q !== '`') continue;
    let j = i + 1, raw = '';
    if (q === '`') {
      while (j < body.length) {
        const c = body[j];
        if (c === '\\') { raw += body[j] + (body[j + 1] ?? ''); j += 2; continue; }
        if (c === '$' && body[j + 1] === '{') {
          let d = 0, k = j + 1;
          while (k < body.length) {
            if (body[k] === '{') d++;
            else if (body[k] === '}') { d--; if (d === 0) break; }
            k++;
          }
          raw += body.slice(j, k + 1); j = k + 1; continue;
        }
        if (c === '`') break;
        raw += c; j++;
      }
    } else {
      while (j < body.length) {
        const c = body[j];
        if (c === '\\') { raw += body[j] + (body[j + 1] ?? ''); j += 2; continue; }
        if (c === q) break;
        raw += c; j++;
      }
    }
    out.push({ fn, raw });
    re.lastIndex = j;
  }
  return out;
}

const apiCalls = [];
for (const m of members) {
  const km = m.match(/^\s*([A-Za-z_$][\w$]*)\s*:/);
  if (!km) continue;
  const name = km[1];
  const body = m.slice(m.indexOf(':') + 1);
  /* 抽路径：F('...') / F(`...`) / post('...') / post(`...`) / fetch('...') */
  const calls = [];
  for (const hit of scanCalls(body)) {
    const fn = hit.fn, raw = hit.raw;
    /* 排除非 API 路径 */
    if (!raw.startsWith('/api')) continue;
    let method = 'GET';
    if (fn === 'post') method = 'POST';
    else {
      const md = body.match(/method\s*:\s*'([A-Z]+)'/);
      if (md) method = md[1];
    }
    calls.push({ method, path: raw, line: null });
  }
  if (calls.length) apiCalls.push({ name, calls, body: body.trim() });
}

const apiRoutes = [];
for (const c of apiCalls) for (const x of c.calls) apiRoutes.push({ ...x, name: c.name });
const apiShapes = new Set(apiRoutes.map(r => shape(r.method, r.path)));

/* ---------------- ② 解析后端路由表 ---------------- */
section('② 解析 server/index.js 的已注册路由');

const serverSrc = read(SERVER);
const serverRoutes = [];
const sre = /app\.(get|post|put|delete|patch|all|use)\s*\(\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2/g;
let sm;
while ((sm = sre.exec(serverSrc)) !== null) {
  const method = sm[1].toUpperCase();
  const p = sm[3];
  if (!p.startsWith('/')) continue;                 /* 正则路由（SPA 回落）不计入 API 路由表 */
  if (method === 'USE') continue;                    /* 中间件非路由 */
  const line = serverSrc.slice(0, sm.index).split(/\r?\n/).length;
  serverRoutes.push({ method, path: p, line });
}
const serverShapes = new Set(serverRoutes.map(r => shape(r.method, r.path)));

/* ---------------- ③ 比对 ---------------- */
section('③ 前后端路径比对');

const missing = apiRoutes
  .filter(r => !serverShapes.has(shape(r.method, r.path)))
  .map(r => ({ ...r, shape: shape(r.method, r.path) }));

const extra = serverRoutes
  .filter(r => !apiShapes.has(shape(r.method, r.path)))
  .map(r => ({ ...r, shape: shape(r.method, r.path) }));

dumpEvidence('frontend-api-contract-missing.json', { missing, extra, apiRoutes, serverRoutes });

check('后端路由表静态解析成功（>= 40 条 /api 路由）', serverRoutes.length >= 40, `实际 ${serverRoutes.length} 条`);
/* 前端调用数下限 40 → 30（round-05 口径修正）：api.js 在 v1.5 清理中**有意**移除了
   v1.2/v1.3 旧版接口包装（QA-01-frontend-016 修复项，见 api.js 头注释），
   调用数从 40+ 降到 36 —— 这是产品演进，不是解析失败。下限的意义只是
   「解析没有灾难性失效」（如 0–10 个），故放宽到 30；round-04 起该断言
   以 36<40 恒红（无产品缺陷），属测试脚本口径陈旧。 */
check('前端 api.js 路径静态解析成功（>= 30 个调用）', apiRoutes.length >= 30, `实际 ${apiRoutes.length} 个`);
check('前端调用的每个 API 路径后端均已注册（无「前端调了后端没有」）', missing.length === 0,
  missing.map(m => `${m.name} → ${m.method} ${m.path}（归一 ${m.shape}）`).join(' || '));

/* 仅记录：后端有、前端未调（不是缺陷） */
console.log(`INFO 后端有但前端未调的路由（${extra.length} 条，非缺陷，仅记录）：`);
for (const e of extra) console.log(`  INFO ${e.shape}  (server/index.js:${e.line})`);

/* ---------------- ④ api.js 死包装 ---------------- */
section('④ api.js 导出方法的接线情况');

const srcFiles = [];
(function walk(dir) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(js|jsx)$/.test(n)) srcFiles.push(p);
  }
})(SRC);

const allSrcText = srcFiles.map(f => read(f)).join('\n');

/* 精确接线判定：统计 api.<name>( 在源码中出现次数（api.js 自身只定义不调用，故 0 次即死包装） */
const usageCount = {};
for (const c of apiCalls) {
  const re = new RegExp(`api\\.${c.name}\\s*\\(`, 'g');
  let n = 0, mm;
  while ((mm = re.exec(allSrcText)) !== null) n++;
  usageCount[c.name] = n;
}
const deadWrappers = apiCalls.filter(c => usageCount[c.name] === 0).map(c => c.name);
dumpEvidence('frontend-api-contract-dead-wrappers.json', { usageCount, deadWrappers, extra });
check('api.js 导出方法全部被组件接线（无死包装）', deadWrappers.length === 0,
  deadWrappers.map(n => `${n}()（其路径 ${apiCalls.find(c => c.name === n).calls.map(x => x.method + ' ' + x.path).join(',')}）`).join(' || '));

console.log('\n--- 附：api.js 方法接线统计 ---');
for (const c of apiCalls) {
  console.log(`  ${String(usageCount[c.name]).padStart(2)} × api.${c.name}()  →  ${c.calls.map(x => x.method + ' ' + normalizePath(x.path)).join(', ')}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
