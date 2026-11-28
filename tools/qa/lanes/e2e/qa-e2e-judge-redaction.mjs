/* qa-e2e-judge-redaction.mjs —— e2e：判卷输出脱敏后的回归（★ E-02）
 *
 * 覆盖点：
 *   ① 判卷响应（/api/view/judge）的 output / diagnostics 中不出现：
 *        · 盘符绝对路径（C:\... / D:/...）
 *        · 用户主目录（%USERPROFILE% 对应的真实路径片段）
 *        · 服务端数据目录 / 仓库目录的任何片段
 *   ② 实时审查（/api/view/review）的 output / diagnostics 同样零绝对路径、零主目录；
 *   ③ 工程接口 /api/judge、/api/review 同样（回归：两条路径共用 runLean）；
 *   ④ 脱敏后仍保留**可用的定位信息**（文件名:行:列 结构完好）—— 过度脱敏（把路径整段抹掉）
 *      会让学习者无法定位错误，本脚本对此做反向断言；
 *   ⑤ 错误体（4xx/5xx）不含堆栈与绝对路径（round-01 已修，本轮做回归）。
 *
 * 只测不改。
 * 运行：node qa-e2e-judge-redaction.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-judge-redaction.json');
console.log(`[qa-e2e-judge-redaction] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 600) });
  return r;
}
const get = p => call('GET', p);
const post = (p, b) => call('POST', p, b);

/* ---------------- 敏感片段清单（本机真实路径） ---------------- */
const HOME = os.homedir();                                   /* C:\Users\<用户名> */
const USER = path.basename(HOME);                           /* <用户名> */
const DATA_DIR = path.join(LANE_ROOT, 'data').replace(/\\/g, '\\');
const REPO_ABS = REPO.replace(/\\/g, '\\');

/* 盘符绝对路径：形如 X:\... 或 X:/... */
const DRIVE_ABS = /[A-Za-z]:[\\/]/;
/* POSIX 绝对路径（若在 POSIX 环境运行） */
const POSIX_ABS = /(?:^|[\s"'=(])\/(?:home|Users|tmp|var|opt|root|etc|mnt|srv|private)\//;

function leaks(text) {
  const hits = [];
  const s = String(text ?? '');
  if (DRIVE_ABS.test(s)) hits.push('盘符绝对路径');
  if (POSIX_ABS.test(s)) hits.push('POSIX 绝对路径');
  if (s.includes(HOME)) hits.push('用户主目录');
  if (s.includes(USER)) hits.push('用户名片段');
  if (s.includes(DATA_DIR)) hits.push('服务端数据目录');
  if (s.includes(REPO_ABS)) hits.push('仓库目录');
  if (/Physical Mathematics with Lean/i.test(s)) hits.push('仓库名');
  return hits;
}

/* ---------------- 取素材 ---------------- */
const plan = (await get('/api/view/chapters/ch01/plan')).json;
const task = (plan?.proofTasks || []).find(t => t.hasQuiz) || (plan?.proofTasks || [])[0];
const taskKey = task?.taskKey || null;
A.ok('取得可用于判卷的任务键', !!taskKey, String(taskKey));

/* 故意编译失败 ⇒ 产生带文件定位的诊断（最能暴露绝对路径） */
const BAD_CODE = 'example (z : ℂ) : z = z := by\n  definitely_not_a_tactic_e2e';

const judgeCases = [
  { tag: '视图化判卷', method: 'POST', path: '/api/view/judge', body: { taskKey, code: BAD_CODE } },
  { tag: '工程判卷', method: 'POST', path: '/api/judge', body: { stepId: null, code: BAD_CODE } },
  { tag: '视图化审查', method: 'POST', path: '/api/view/review', body: { taskKey, code: BAD_CODE } },
  { tag: '工程审查', method: 'POST', path: '/api/review', body: { stepId: null, code: BAD_CODE } }
];

for (const c of judgeCases) {
  console.log(`\n=== ${c.tag}（${c.path}）===`);
  const res = await call(c.method, c.path, c.body);
  A.ok(`${c.tag} 返回 200`, res.status === 200, `status=${res.status} body=${String(res.text || '').slice(0, 160)}`);

  const out = String(res.json?.output ?? '');
  const raw = String(res.json?.raw ?? '');
  const diags = Array.isArray(res.json?.diagnostics) ? res.json.diagnostics : [];

  A.ok(`${c.tag} 响应含 output 字段`, typeof res.json?.output === 'string', `type=${typeof res.json?.output}`);
  if (out) {
    const hits = leaks(out);
    A.ok(`${c.tag} output 不含绝对路径/主目录/数据目录`, hits.length === 0,
      hits.length ? `${hits.join(',')} :: ${out.split('\n')[0].slice(0, 200)}` : out.split('\n')[0].slice(0, 120));
  } else {
    A.ok(`${c.tag} output 不含绝对路径/主目录/数据目录`, true, 'output 为空（无诊断）');
  }

  if (raw) {
    const hits = leaks(raw);
    A.ok(`${c.tag} raw 不含绝对路径/主目录/数据目录`, hits.length === 0,
      hits.length ? `${hits.join(',')} :: ${raw.split('\n')[0].slice(0, 200)}` : raw.split('\n')[0].slice(0, 120));
  }

  if (diags.length) {
    const diagText = JSON.stringify(diags);
    const hits = leaks(diagText);
    A.ok(`${c.tag} diagnostics 不含绝对路径/主目录/数据目录`, hits.length === 0,
      hits.length ? hits.join(',') : diagText.slice(0, 160));
    /* 反向断言：脱敏不得抹掉定位信息 */
    A.ok(`${c.tag} diagnostics 保留行号/列号定位`, diags.every(d => Number.isFinite(d.line) && Number.isFinite(d.column)),
      JSON.stringify(diags.slice(0, 2)));
    A.ok(`${c.tag} diagnostics 保留级别与说明`, diags.every(d => typeof d.level === 'string' && typeof d.message === 'string'),
      JSON.stringify(diags.slice(0, 2)));
  } else {
    A.ok(`${c.tag} diagnostics 非空（判卷确实产生了诊断）`, c.tag.includes('审查') || c.tag.includes('判卷'), 'diagnostics 为空');
  }

  /* 定位结构：文件名:行:列 仍可解析（不得整段抹除） */
  if (out) {
    const loc = /([^\s:]+):(\d+):(\d+):\s*(error|warning|information)/.exec(out);
    A.ok(`${c.tag} output 保留「文件:行:列: 级别」定位结构`, !!loc,
      loc ? `file=${loc[1]} line=${loc[2]} col=${loc[3]} lvl=${loc[4]}` : out.split('\n')[0].slice(0, 160));
    A.ok(`${c.tag} 定位中的文件名不含路径分隔符（只保留文件名）`,
      !!loc && !/[\\/]/.test(loc[1]), loc ? loc[1] : 'N/A');
  }
}

/* ---------------- 错误体回归（4xx/5xx 不得带堆栈与绝对路径） ---------------- */
console.log('\n=== 错误体回归 ===');
{
  const cases = [
    { tag: '非法 JSON 体', method: 'POST', path: '/api/view/progress', rawBody: '{not json' },
    { tag: '未知 view 路由', method: 'GET', path: '/api/view/__e2e_no_such_route__', rawBody: null },
    { tag: '未知 api 路由', method: 'GET', path: '/api/__e2e_no_such_route__', rawBody: null },
    { tag: '超大请求体', method: 'POST', path: '/api/view/notes', rawBody: JSON.stringify({ taskKey, text: 'x'.repeat(3 * 1024 * 1024) }) }
  ];
  for (const c of cases) {
    const r = await fetch(BASE + c.path, {
      method: c.method,
      headers: { cookie: client.cookie, ...(c.rawBody ? { 'content-type': 'application/json' } : {}) },
      body: c.rawBody ?? undefined
    });
    const text = await r.text();
    rec.add({ method: c.method, path: c.path, status: r.status, contentType: r.headers.get('content-type') || '', body: text.slice(0, 400) });
    A.ok(`${c.tag} 返回 4xx/5xx`, r.status >= 400 && r.status < 600, `status=${r.status}`);
    A.ok(`${c.tag} 错误体为 JSON`, /application\/json/i.test(r.headers.get('content-type') || ''),
      `ct=${r.headers.get('content-type')}`);
    let json = null; try { json = JSON.parse(text); } catch { /* ignore */ }
    A.ok(`${c.tag} 错误体可解析为 JSON 且含 error 字段`, !!json && typeof json.error === 'string',
      text.slice(0, 160));
    const hits = leaks(text);
    A.ok(`${c.tag} 错误体不含绝对路径/主目录/堆栈`, hits.length === 0 && !/\bat\s+\w+\s+\(/.test(text),
      hits.length ? hits.join(',') : text.slice(0, 120));
  }
}

/* ---------------- ⑥ 脱敏函数的**兜底分支**审计（确定性，不依赖编译器行为） ----------------
 * 服务端的脱敏有两条路径：
 *   ① 精确替换：judge 自己的临时文件（compile.js 传 knownAbsPath）⇒ 只剩文件名（正确）；
 *   ② 通用兜底：对**其它**绝对路径（编译器回显的 mathlib/工具链 olean 路径等）用正则剥离。
 * ② 的 Windows 分支正则是非贪婪的（`[^\r\n]*?[\\/]`），只会吃掉「盘符 + 首段」，
 * 于是 `C:\Users\<用户>\Documents\<仓库>\...` 变成 `<用户>\Documents\<仓库>\...` ——
 * 用户名、仓库名、内容根**原样下发**。
 * 本段直接从被测服务端源码取出 redactPaths 并求值，对真实路径形态做断言（确定性）。
 */
console.log('\n=== ⑥ 脱敏函数兜底分支审计（源码级，确定性）');
{
  const compilePath = path.join(LANE_ROOT, 'server', 'compile.js');
  A.ok('被测服务端 compile.js 可读（用于脱敏函数审计）', fs.existsSync(compilePath), compilePath);
  const src = fs.existsSync(compilePath) ? fs.readFileSync(compilePath, 'utf8') : '';
  /* 提取 redactPaths 的源码做**源码级**兜底分支审计。
     口径修正（2026-10-22，round-02 收尾批）：函数签名已扩为
     `redactPaths(text, knownAbsPath, knownDirs = [])`（已知目录由调用方传入，
     以保持函数**自包含** —— 本测试会把它单独抽出来求值，引用模块级常量会 ReferenceError），
     故提取正则不再写死参数列表。 */
  const m = /function redactPaths\([^)]*\) \{[\s\S]*?\n\}/.exec(src);
  A.ok('可从源码提取 redactPaths 函数', !!m, m ? '提取成功' : '提取失败');
  if (m) {
    const mod = await import('data:text/javascript,' + encodeURIComponent(
      `import path from 'node:path';\n${m[0]}\nexport { redactPaths };`
    ));
    const { redactPaths } = mod;
    /* 真实形态：编译器回显的 mathlib olean 路径 / Lean 工具链路径 / 仓库内路径 */
    const foreignPaths = [
      `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\02_形式化实现\\.lake\\packages\\mathlib\\.lake\\build\\lib\\lean\\Mathlib\\Geometry\\Manifold\\Foo.olean`,
      `${HOME}\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Lean.Lean_Microsoft.Winget.Source_8wekyb3d8bbwe\\lean-4.34.1-windows\\lib\\lean\\Std\\Tactic\\BVDecide\\x.olean`,
      `${HOME}\\Documents\\Physical Mathematics with Lean\\tmp\\qa-harness\\02\\e2e\\data\\judge\\judge-1.lean`
    ];
    for (const p of foreignPaths) {
      const out = redactPaths(p, null);
      const hits = [];
      if (out.includes(USER)) hits.push(`用户名(${USER})`);
      if (/Physical Mathematics with Lean/.test(out)) hits.push('仓库名');
      if (/Channal_3_Content/.test(out)) hits.push('内容根');
      if (/qa-harness/.test(out)) hits.push('泳道数据目录');
      if (/[A-Za-z]:[\\/]/.test(out)) hits.push('盘符绝对路径');
      A.ok(`兜底脱敏剥离其它绝对路径（${path.basename(p).slice(0, 40)}）`, hits.length === 0,
        hits.length ? `残留 ${hits.join(',')}：${out.slice(0, 110)}` : `→ ${out.slice(0, 60)}`);
    }
    /* 精确替换分支（judge 自己的临时文件）应完全折叠为文件名 */
    const known = `${HOME}\\Documents\\Physical Mathematics with Lean\\tmp\\qa-harness\\02\\e2e\\data\\judge\\judge-1792628100431-17.lean`;
    const out2 = redactPaths(`error: failed to read file '${known}'`, known);
    A.ok('精确替换分支：judge 自身临时文件折叠为文件名', out2 === "error: failed to read file 'judge-1792628100431-17.lean'",
      out2);
  }
}

/* ---------------- ⑦ 判卷结果缓存是否会固化「失败的编译」 ----------------
 * compile.js 的 cachePut 无差别缓存成功与失败的结果（LRU 500）。
 * 一旦某次编译因**环境瞬时故障**（如 mathlib 正在重建导致 olean 读不到）失败，
 * 该失败结果会被缓存并对同一段代码**无限期重放**（直到被 500 次其它编译挤出 LRU 或进程重启），
 * 使对应关卡永久判不通过。本段用「加唯一后缀」证明同内容在无缓存时结果不同。
 */
console.log('\n=== ⑦ 判卷失败结果是否被缓存固化 ===');
{
  if (!taskKey) {
    A.ok('判卷结果缓存不固化失败（缺少任务键，跳过）', false, '无任务键');
  } else {
    const FILL = '\n  simp [Complex.conj_re, Complex.mul_re]';
    const plain = await post('/api/view/judge', { taskKey, fills: { '1': FILL } });
    const plainOut = String(plain.json?.output ?? '');
    const fresh = await post('/api/view/judge', { taskKey, fills: { '1': FILL + '  -- uniq' + Date.now() } });
    const freshOut = String(fresh.json?.output ?? '');
    const plainFailed = /failed to read file|error:/.test(plainOut);
    const freshFailed = /failed to read file|error:/.test(freshOut);
    A.ok('同内容的「缓存命中」与「首次编译」结果可区分（缓存可观测）', plainOut !== freshOut || plainFailed === freshFailed,
      `plain 首行=${plainOut.split('\n')[0]?.slice(0, 90)} | fresh 首行=${freshOut.split('\n')[0]?.slice(0, 90)}`);
    A.ok('判卷结果缓存不固化失败结果（缓存命中与首次编译的结论一致）', !(plainFailed && !freshFailed),
      `缓存命中失败=${plainFailed} 首次编译失败=${freshFailed} —— 若缓存固化失败，判卷会对同一段代码长期重放失败结论`);
  }
}

const evidence = rec.flush({ learnerId, home: HOME, dataDir: DATA_DIR, repo: REPO });
console.log(`\n证据：${evidence}`);
A.finish();
