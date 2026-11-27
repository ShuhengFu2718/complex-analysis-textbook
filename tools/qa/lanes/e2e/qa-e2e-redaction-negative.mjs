/* qa-e2e-redaction-negative.mjs —— e2e：判卷脱敏的**负向面**：规则不得误伤正常输出（★ round-05 新增）
 *
 * 覆盖点（对照 new-test-ideas.md §3(3)）：
 *   ① 相对路径必须原样保留 —— redactPaths 的兜底正则 ③/④（compile.js:92-96）对
 *      「不含盘符、但含 ≥2 个正斜杠」的相对路径会整体吞掉中间段：
 *        `a/b/c.lean:3:1: error: boom`        → `ac.lean:3:1: error: boom`      （丢 `b/`）
 *        `Chapters/03_步骤元数据/proof-ir/Ch01.yaml` → `ChaptersCh01.yaml`      （丢全部目录段）
 *        `readFile (data/raw/2024/report.csv)` → `readFile (datareport.csv)`    （丢 `raw/2024/`）
 *      ⇒ 判卷/错误输出里**合法的相对定位被撕碎**，学习者无法按输出回溯文件。
 *      这是与 QA-04-api-005（兜底**漏脱**绝对路径）同族但**独立**的面：本条是**误伤**。
 *      登记为 QA-05-e2e-001（P0）。本组断言在修复前**预期红**。
 *      注意不对称性：Windows 反斜杠相对路径（无盘符）目前**不受影响**（兜底全部锚定盘符或前导 `/`）。
 *   ② 散文斜杠（and/or、input/output、a/b、真/假）不得被吃 —— 当前绿，须守住（防修复时矫枉过正）。
 *   ③ 阴性对照：绝对路径**仍要**被脱敏（盘符/POSIX 根；诊断形态保留 行:列 定位；knownAbsPath/knownDirs）。
 *   ④ 变异自证：
 *      M1 = 放宽兜底 ④ 的量词（`+`→`*`）⇒ 散文断言组会变红（证明组②非恒真）；
 *      M2 = 恒等函数（直接 return 原文）⇒ 绝对路径断言组会变红（证明组③非恒真）。
 *   ⑤ `Mathlib` 等点分命名空间（代码面标识）不得被当作路径抹掉。
 *
 * 手法：沿用 qa-e2e-judge-redaction.mjs:180-185 的「源码抽取 + data:text/javascript 求值」。
 * 纯函数，**不需要服务**（needServer=false；回归计划按泳道整组起服务不影响本脚本）。
 *
 * 只测不改。
 * 运行：node qa-e2e-redaction-negative.mjs
 * 退出码：0 = 全通过；1 = 有失败（组①在产品修复前预期贡献失败项）
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, LANE_ROOT, ROUND, LANE, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log('[qa-e2e-redaction-negative] 纯函数断言（无服务依赖）');

/* ---------------- 证据 ---------------- */
const rows = [];
function run(redact, input, knownAbsPath, knownDirs) {
  const output = redact(input, knownAbsPath ?? null, knownDirs ?? []);
  rows.push({ input: String(input), output: String(output), changed: output !== input });
  return output;
}

/* ---------------- ① 提取被测函数（与 qa-e2e-judge-redaction 同法） ---------------- */
const laneCompile = path.join(LANE_ROOT, 'server', 'compile.js');
const repoCompile = path.join(REPO, 'Channal_5_Windows', 'server', 'compile.js');
/* 优先测**工位副本**（回归时实际被服务加载的代码）；工位缺失（仓库内直跑）时回落仓库副本并在证据里标注 */
const compilePath = fs.existsSync(laneCompile) ? laneCompile : repoCompile;
A.ok('被测 compile.js 可读（优先工位副本）', fs.existsSync(compilePath),
  `${compilePath}${compilePath === repoCompile ? '（回落仓库副本）' : ''}`);
const src = fs.existsSync(compilePath) ? fs.readFileSync(compilePath, 'utf8') : '';
const m = /function redactPaths\([^)]*\) \{[\s\S]*?\n\}/.exec(src);
A.ok('可从源码提取 redactPaths 函数', !!m, m ? `提取成功（${m[0].length} 字符）` : '提取失败');
let redactPaths = null;
if (m) {
  const mod = await import('data:text/javascript,' + encodeURIComponent(
    `import path from 'node:path';\n${m[0]}\nexport { redactPaths };`
  ));
  redactPaths = mod.redactPaths;
  A.ok('提取的 redactPaths 可调用（求值不抛异常）', typeof redactPaths === 'function',
    typeof redactPaths === 'function' ? String(redactPaths('x/y/z.lean:1:2: error: e')) : 'N/A');
} else {
  A.ok('提取的 redactPaths 可调用（求值不抛异常）', false, '提取失败，无法求值');
}

if (redactPaths) {
  /* ---------------- ② 相对路径必须原样保留（预期红：QA-05-e2e-001） ---------------- */
  console.log('\n=== ① 相对路径原样保留（修复前预期红 → QA-05-e2e-001）===');
  const keepRel = [
    ['POSIX 相对诊断形态（多段目录 + 行:列）', 'a/b/c.lean:3:1: error: boom'],
    ['POSIX 相对路径（含中文目录段，YAML 内容面）', 'Chapters/03_步骤元数据/proof-ir/Ch01.yaml'],
    ['代码面 readFile(相对路径)（探针实证样本）', '  |  def f := readFile (data/raw/2024/report.csv)'],
    ['代码面 readFile(两段相对路径)', 'readFile (Chapters/Ch01/intro.md)'],
    ['POSIX 相对诊断形态（另一组目录名）', 'proofs/step2/main.lean:4:2: error: unknown tactic'],
    ['无扩展名相对路径', 'data/lean/cache hit'],
    ['Windows 反斜杠相对路径（无盘符，诊断形态）', 'Chapters\\foo.lean:1:0: error: x'],
    ['Windows 反斜杠相对路径（无盘符，普通文本）', 'web\\src\\index.js']
  ];
  for (const [tag, input] of keepRel) {
    const out = run(redactPaths, input);
    A.ok(`相对路径不被误伤：${tag}`, out === input,
      out === input ? '原样保留' : `被撕碎 → ${JSON.stringify(out)}`);
  }

  /* ---------------- ③ 散文斜杠不得被吃（当前绿，守住） ---------------- */
  console.log('\n=== ② 散文斜杠不被吃（当前绿）===');
  const keepProse = ['and/or', 'input/output', 'a/b', 'on/off switch: 真/假'];
  for (const p of keepProse) {
    const out = run(redactPaths, p);
    A.ok(`散文斜杠不被吃：${JSON.stringify(p)}`, out === p,
      out === p ? '原样保留' : `被改写 → ${JSON.stringify(out)}`);
  }

  /* ---------------- ④ 阴性对照：绝对路径仍要被脱敏（当前绿，守住） ---------------- */
  console.log('\n=== ③ 阴性对照：绝对路径仍被脱敏（当前绿）===');
  {
    const out = run(redactPaths, 'C:\\Users\\x\\AppData\\y.olean');
    A.ok('盘符绝对路径（带扩展名）折叠为文件名', out === 'y.olean', `→ ${JSON.stringify(out)}`);
  }
  {
    const out = run(redactPaths, '/usr/local/lib/Mathlib/Foo.olean');
    A.ok('POSIX 根绝对路径（带扩展名）折叠为文件名', out === 'Foo.olean', `→ ${JSON.stringify(out)}`);
  }
  {
    const out = run(redactPaths, 'C:\\a\\b\\c.lean:10:5: error: x');
    A.ok('Windows 诊断形态：折叠为文件名且保留 行:列 定位', out === 'c.lean:10:5: error: x', `→ ${JSON.stringify(out)}`);
  }
  {
    const out = run(redactPaths, '/usr/lib/m/x.lean:3:1: error: y');
    A.ok('POSIX 诊断形态：折叠为文件名且保留 行:列 定位', out === 'x.lean:3:1: error: y', `→ ${JSON.stringify(out)}`);
  }
  {
    const known = 'C:\\repo x\\tmp\\judge-9461717900421-05.lean';
    const out = run(redactPaths, `error: failed to read file '${known}'`, known);
    A.ok('knownAbsPath 精确替换：judge 自身临时文件折叠为文件名',
      out === "error: failed to read file 'judge-9461717900421-05.lean'", `→ ${JSON.stringify(out)}`);
  }
  {
    const dir = 'C:\\repo x\\data';
    const out = run(redactPaths, 'loading C:\\repo x\\data\\y.olean and more', null, [dir]);
    A.ok('knownDirs 精确替换：已知目录折叠为 <server> 且不含原目录串',
      out.includes('<server>') && !out.includes(dir), `→ ${JSON.stringify(out)}`);
  }
  {
    const mixed = 'error at C:\\Users\\bob\\Documents\\repo\\a.lean:2:3: error: bad tactic; see and/or input/output';
    const out = run(redactPaths, mixed);
    A.ok('混合文本：绝对路径被脱敏 且 散文斜杠同时保留',
      out === 'error at a.lean:2:3: error: bad tactic; see and/or input/output', `→ ${JSON.stringify(out)}`);
  }

  /* ---------------- ⑤ 变异自证：证明本脚本非恒真 ---------------- */
  console.log('\n=== ④ 变异自证（非恒真证明）===');
  /* M1：拆掉兜底 ④ 的 POSIX 锚（ABSL）并放宽量词（`+`→`*`）—— 「让兜底更激进」的合理回归方向。
     round-05 起 ④ 改为 new RegExp(ABSL + ...) 锚定实现（QA-05-e2e-001 修复），
     锚的存在使 `and/or` 内部的 `/or` 不可匹配 —— 变异必须同时去掉锚与量词，
     否则散文不会翻红（变异无判别力）。变异后单斜杠散文 `/or` 被吃 ⇒ 组③断言翻红 ⇒ 证明非恒真。 */
  const M1_ANCHOR = String.raw`s = s.replace(new RegExp(ABSL + '(\\/(?:[^\\s"\':\\/]+\\/)+)([^\\s"\':]+)', 'g'), '$2');`;
  const M1_REPLACE = String.raw`s = s.replace(/(\/(?:[^\s"':\/]*\/)*)([^\s"':\/]+)/g, '$2');`;
  const m1src = m[0].replace(M1_ANCHOR, M1_REPLACE);
  A.ok('变异 M1 成功施加（兜底④的锚点串真实存在于产品源码）', m1src !== m[0],
    m1src !== m[0] ? '锚已拆 + 量词 +→* 已替换' : '锚点未命中（源码已变？需更新本脚本锚点）');
  if (m1src !== m[0]) {
    const mod1 = await import('data:text/javascript,' + encodeURIComponent(
      `import path from 'node:path';\n${m1src}\nexport { redactPaths };`
    ));
    const m1Prose = [mod1.redactPaths('and/or', null), mod1.redactPaths('input/output', null)];
    rows.push({ mutation: 'M1-量词放宽', input: 'and/or', output: m1Prose[0], changed: true });
    A.ok('M1（放宽兜底量词）下散文断言会翻红（and/or、input/output 被吃）',
      m1Prose.every(s => s !== 'and/or' && s !== 'input/output'),
      `and/or→${JSON.stringify(m1Prose[0])} input/output→${JSON.stringify(m1Prose[1])}`);
  }
  /* M2：恒等函数（第一行直接 return 原文）—— 「修复时把脱敏整体删掉/短路」的回归方向。
     变异后绝对路径不再脱敏 ⇒ 组④（阴性对照）断言翻红 ⇒ 证明组④断言有判别力。 */
  const M2_ANCHOR = 'function redactPaths(text, knownAbsPath, knownDirs = []) {';
  const m2src = m[0].replace(M2_ANCHOR, M2_ANCHOR + '\n  return String(text);');
  A.ok('变异 M2 成功施加（函数签名锚点真实存在）', m2src !== m[0], '已注入恒等短路');
  if (m2src !== m[0]) {
    const mod2 = await import('data:text/javascript,' + encodeURIComponent(
      `import path from 'node:path';\n${m2src}\nexport { redactPaths };`
    ));
    const m2out = mod2.redactPaths('C:\\Users\\x\\AppData\\y.olean', null);
    rows.push({ mutation: 'M2-恒等函数', input: 'C:\\Users\\x\\AppData\\y.olean', output: m2out, changed: false });
    A.ok('M2（恒等函数）下绝对路径断言会翻红（y.olean 用例不再脱敏）', m2out !== 'y.olean',
      `→ ${JSON.stringify(m2out)}`);
  }

  /* ---------------- ⑥ Mathlib 命名空间不被当路径抹掉 ---------------- */
  console.log('\n=== ⑤ Mathlib 命名空间不被抹掉（当前绿）===');
  const keepNs = [
    ['import 语句', 'import Mathlib'],
    ['点分命名空间', 'Mathlib.Analysis.Complex.Basic'],
    ['open 指令', 'open ComplexToolkit in theorem t : True := trivial']
  ];
  for (const [tag, input] of keepNs) {
    const out = run(redactPaths, input);
    A.ok(`Lean 命名空间不被抹掉：${tag}`, out === input,
      out === input ? '原样保留' : `被改写 → ${JSON.stringify(out)}`);
  }
}

/* ---------------- 证据落盘 ---------------- */
const evidence = dumpEvidence('qa-e2e-redaction-negative.json', {
  script: 'qa-e2e-redaction-negative.mjs',
  round: ROUND, lane: LANE,
  compilePath,
  rows,
  expectedRed: '组②（POSIX 相对路径不被误伤）在产品修复前预期红 → QA-05-e2e-001（P0，误伤面；与 QA-04-api-005 漏脱面同族独立）'
});
console.log(`\n证据：${evidence}`);
A.finish();
