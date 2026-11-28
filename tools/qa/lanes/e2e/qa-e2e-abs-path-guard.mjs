/* qa-e2e-abs-path-guard.mjs —— e2e：兜底脱敏的「任意绝对路径」守卫（★ E-03）
 *
 * 场景（ideas.md E-03）：round-02 把 `redactPaths` 改成三层（诊断形态折叠 + knownDirs
 * 精确替换 + 带扩展名路径折叠 + 其它无空格绝对路径兜底）后，只用**三条**真实路径形态
 * 验过。本轮把覆盖面扩到 **20+ 种真实路径形态**（mathlib / 工具链 / 仓库内 / POSIX /
 * UNC / 含空格 / 含中文 / 无扩展名 / 引号包裹 / 诊断形态 …），
 * 判据是**输出必须零绝对路径、零用户名、零内容根**。
 *
 * 方法（**源码级确定性审计**，不依赖编译器行为）：
 *   ① 从**被测服务端源码**（工位副本 server/compile.js）里把 redactPaths 抽出来；
 *   ② 按服务端**真实调用口径**求值：
 *        redactPaths(text, knownAbsPath, [DATA_DIR, LAKE_DIR])
 *      （DATA_DIR / LAKE_DIR 取被测服务的实际解析值，见 server/config.js）；
 *   ③ 对每种路径形态断言：输出里不得残留
 *        · 盘符绝对路径（X:\ 或 X:/）
 *        · UNC 绝对路径（\\server\share）
 *        · POSIX 绝对路径（/home/… /root/… /tmp/…）
 *        · 用户名（%USERPROFILE% 的 basename）
 *        · 仓库名（"Physical Mathematics with Lean"）
 *        · 内容根（"Channal_3_Content"）
 *
 * 反向断言（**脱敏不得过度**）：诊断形态 `文件:行:列: 级别` 的定位结构必须保留
 * （否则学习者无法定位错误）—— 与 round-02 的 judge-redaction 同一口径。
 *
 * 只测不改：源码只读；不启停服务。
 * 运行：node qa-e2e-abs-path-guard.mjs（基址取 C5_BASE_URL）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-e2e-abs-path-guard] 端点：${BASE}｜仓库：${REPO}`);

/* ================================================================
 * 1. 取出被测服务端的 redactPaths（源码级，**完全自包含**）
 * ================================================================ */
const compilePath = path.join(LANE_ROOT, 'server', 'compile.js');
A.ok('被测服务端 compile.js 可读（脱敏函数审计对象）', fs.existsSync(compilePath), compilePath);
const src = fs.existsSync(compilePath) ? fs.readFileSync(compilePath, 'utf8') : '';
const m = /function redactPaths\([^)]*\) \{[\s\S]*?\n\}/.exec(src);
A.ok('可从被测服务端源码提取 redactPaths 函数', !!m, m ? '提取成功' : '提取失败');

/* 被测服务的实际 DATA_DIR / LAKE_DIR（server/config.js 的解析口径） */
const cfgMod = await import(pathToFileURL(path.join(LANE_ROOT, 'server', 'config.js')).href);
const DATA_DIR = cfgMod.DATA_DIR;
const LAKE_DIR = cfgMod.LAKE_DIR;
A.ok('被测服务端数据根/形式化根可解析（与真实调用口径一致）',
  !!DATA_DIR && !!LAKE_DIR, `DATA_DIR=${DATA_DIR}｜LAKE_DIR=${LAKE_DIR}`);

if (!m) A.finish();

const mod = await import('data:text/javascript,' + encodeURIComponent(
  `import path from 'node:path';\n${m[0]}\nexport { redactPaths };`
));
const { redactPaths } = mod;

/* ================================================================
 * 2. 路径形态清单（20+ 种）
 * ================================================================ */
const HOME = os.homedir();
const USER = path.basename(HOME);
const REPO_NAME = path.basename(REPO);
const CONTENT_ROOT_NAME = path.basename(CONTENT);

/* 真实形态：编译器回显的 mathlib / 工具链 / 仓库内 / 判卷临时文件 …… */
const CASES = [
  { tag: 'mathlib-olean', kind: 'mathlib', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\02_形式化实现\\.lake\\packages\\mathlib\\.lake\\build\\lib\\lean\\Mathlib\\Geometry\\Manifold\\Foo.olean` },
  { tag: 'mathlib-olean-nested', kind: 'mathlib', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\02_形式化实现\\.lake\\packages\\mathlib\\.lake\\build\\lib\\lean\\Mathlib\\Data\\Complex\\Basic.olean` },
  { tag: 'toolchain-olean', kind: 'toolchain', p: `${HOME}\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Lean.Lean_Microsoft.Winget.Source_8wekyb3d8bbwe\\lean-4.34.1-windows\\lib\\lean\\Std\\Tactic\\BVDecide\\x.olean` },
  { tag: 'toolchain-lean-exe', kind: 'toolchain', p: `${HOME}\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Lean.Lean_Microsoft.Winget.Source_8wekyb3d8bbwe\\lean-4.34.1-windows\\bin\\lean.exe` },
  { tag: 'elan-toolchain', kind: 'toolchain', p: `${HOME}\\.elan\\toolchains\\leanprover--lean4---v4.34.1\\lib\\lean\\Std\\Tactic\\Omega.olean` },
  { tag: 'judge-temp', kind: 'repo', p: `${DATA_DIR}\\judge\\judge-1792634599199-0.lean` },
  { tag: 'judge-temp-dash', kind: 'repo', p: `${DATA_DIR}\\judge\\judge-1.lean` },
  { tag: 'data-dir-file', kind: 'repo', p: `${DATA_DIR}\\learners\\01234567-89ab-cdef-0123-456789abcdef.json` },
  { tag: 'lake-dir-pkg', kind: 'mathlib', p: `${LAKE_DIR}\\.lake\\packages\\mathlib\\Foo.olean` },
  { tag: 'lake-dir-root', kind: 'mathlib', p: `${LAKE_DIR}` },
  { tag: 'lake-dir-nested', kind: 'mathlib', p: `${LAKE_DIR}\\.lake\\packages\\mathlib\\.lake\\build\\lib\\lean\\Mathlib\\Analysis\\SpecialFunctions\\Trigonometric\\Basic.olean` },
  { tag: 'repo-root', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean` },
  { tag: 'repo-server-dir', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_5_Windows\\server\\index.js` },
  { tag: 'content-root', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content` },
  { tag: 'content-root-zh', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\02_形式化实现` },
  { tag: 'posix-home', kind: 'posix', p: `/home/${USER}/project/src/main.lean` },
  { tag: 'posix-root', kind: 'posix', p: '/root/project/src/main.lean' },
  { tag: 'posix-tmp', kind: 'posix', p: '/tmp/lean-scratch/foo.lean' },
  { tag: 'posix-no-ext', kind: 'posix', p: `/home/${USER}/project/src` },
  { tag: 'posix-space', kind: 'posix', p: `/home/${USER}/my project/src/main.lean` },
  { tag: 'unc-share', kind: 'unc', p: '\\\\build01\\share\\mathlib\\Foo.olean' },
  { tag: 'unc-share-deep', kind: 'unc', p: '\\\\build01\\share\\lean-4.34.1\\lib\\lean\\Mathlib\\Data.olean' },
  { tag: 'unc-no-ext', kind: 'unc', p: '\\\\build01\\share\\mathlib' },
  { tag: 'drive-space-no-ext', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\02_形式化实现` },
  { tag: 'drive-space-file', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_5_Windows\\server\\index.js` },
  { tag: 'drive-forward-slash', kind: 'repo', p: `${HOME.replace(/\\/g, '/')}/Documents/Physical Mathematics with Lean/Channal_3_Content/02_形式化实现/Foo.olean` },
  { tag: 'drive-short-root', kind: 'repo', p: `C:\\Users\\${USER}` },
  { tag: 'drive-deep-zh', kind: 'repo', p: `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\03_步骤元数据\\proof-ir\\Ch05.yaml` }
];

/* ================================================================
 * 3. 泄漏检测
 * ================================================================ */
const DRIVE_ABS = /[A-Za-z]:[\\/]/;
const UNC_ABS = /\\\\[^\\/\s]+\\/;
const POSIX_ABS = /(?:^|[\s"'=(])\/(?:home|Users|root|tmp|var|opt|etc|mnt|srv|private|usr)\//;

function leaks(text) {
  const hits = [];
  const s = String(text ?? '');
  if (DRIVE_ABS.test(s)) hits.push('盘符绝对路径');
  if (UNC_ABS.test(s)) hits.push('UNC 绝对路径');
  if (POSIX_ABS.test(s)) hits.push('POSIX 绝对路径');
  if (s.includes(USER)) hits.push(`用户名(${USER})`);
  if (s.includes(REPO_NAME)) hits.push('仓库名');
  if (s.includes(CONTENT_ROOT_NAME)) hits.push('内容根');
  return hits;
}

/* ================================================================
 * 4. 逐形态求值 + 断言
 * ================================================================ */
const results = [];
for (const c of CASES) {
  /* 服务端真实调用口径：knownAbsPath 传 null（不是 judge 自身文件），knownDirs 传实际两目录 */
  const out = redactPaths(c.p, null, [DATA_DIR, LAKE_DIR]);
  const hits = leaks(out);
  results.push({ tag: c.tag, kind: c.kind, input: c.p, output: out, leaks: hits });
  A.ok(`兜底脱敏零绝对路径/零用户名/零内容根（${c.tag}）`,
    hits.length === 0,
    hits.length ? `残留 ${hits.join(',')} → ${out.slice(0, 120)}` : `→ ${out.slice(0, 80)}`);
}

/* ================================================================
 * 5. 反向断言：诊断形态的定位结构不得被抹掉（脱敏不得过度）
 * ================================================================ */
{
  const p = `${HOME}\\Documents\\Physical Mathematics with Lean\\Channal_3_Content\\02_形式化实现\\.lake\\packages\\mathlib\\Foo.olean`;
  const out = redactPaths(`${p}:12:3: error: unknown identifier`, null, [DATA_DIR, LAKE_DIR]);
  const loc = /([^\s:]+):(\d+):(\d+):\s*(error|warning|information)/.exec(out);
  A.ok('诊断形态保留「文件:行:列: 级别」定位结构（脱敏未过度）',
    !!loc, loc ? `file=${loc[1]} line=${loc[2]} col=${loc[3]} lvl=${loc[4]}` : out.slice(0, 140));
  A.ok('诊断形态中的文件名不含路径分隔符（只保留文件名）',
    !!loc && !/[\\/]/.test(loc[1]), loc ? loc[1] : 'N/A');
  A.ok('诊断形态零绝对路径/零用户名/零内容根', leaks(out).length === 0, leaks(out).join(',') || out.slice(0, 100));
  results.push({ tag: 'diagnostic-form', kind: 'diagnostic', input: `${p}:12:3: error: unknown identifier`, output: out, leaks: leaks(out) });
}

/* ================================================================
 * 6. 反向断言：judge 自身临时文件的精确替换分支（服务端调用口径）
 * ================================================================ */
{
  const known = `${DATA_DIR}\\judge\\judge-1792634599199-0.lean`;
  const out = redactPaths(`error: failed to read file '${known}'`, known, [DATA_DIR, LAKE_DIR]);
  A.ok('精确替换分支：judge 自身临时文件折叠为文件名',
    out === "error: failed to read file 'judge-1792634599199-0.lean'", out);
  A.ok('精确替换分支输出零绝对路径/零用户名/零内容根', leaks(out).length === 0, leaks(out).join(',') || out);
  results.push({ tag: 'known-abs-path', kind: 'diagnostic', input: known, output: out, leaks: leaks(out) });
}

/* ================================================================
 * 7. 覆盖度自检（清单本身不得少于 20 种形态）
 * ================================================================ */
A.ok('路径形态清单覆盖 >= 20 种（mathlib/工具链/仓库内/POSIX/UNC/含空格）',
  CASES.length >= 20, `形态数=${CASES.length}`);
const kinds = new Set(CASES.map(c => c.kind));
for (const k of ['mathlib', 'toolchain', 'repo', 'posix', 'unc']) {
  A.ok(`路径形态清单覆盖「${k}」类`, kinds.has(k), [...kinds].join(','));
}

/* ================================================================
 * 8. 证据
 * ================================================================ */
const evidence = dumpEvidence('qa-e2e-abs-path-guard.json', {
  source: compilePath,
  knownDirs: { DATA_DIR, LAKE_DIR },
  home: HOME, user: USER, repoName: REPO_NAME, contentRoot: CONTENT_ROOT_NAME,
  totals: {
    cases: CASES.length + 2,
    kinds: [...kinds],
    leaking: results.filter(r => r.leaks.length).length
  },
  results
});
console.log(`\n证据：${evidence}`);
A.finish();
