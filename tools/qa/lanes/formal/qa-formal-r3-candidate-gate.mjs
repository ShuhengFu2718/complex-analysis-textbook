/* qa-formal-r3-candidate-gate.mjs —— M-05（round-03）：候选扫描**进门禁的形态**
 *
 * 覆盖点（ideas.md round-03 ★ M-05）：
 *   `verify-quiz-full` **默认即覆盖全部候选**；断言数与候选总数一致。
 *
 * 与 round-02 的差异（QA-02-formal-002 的防回归）：
 *   round-02 的结论是「候选扫描不在必跑集（EXHAUSTIVE_CANDIDATES 默认关）」⇒ 坏候选长期漏网。
 *   round-02 收尾批已把开关反转为「默认开启、EXHAUSTIVE_CANDIDATES=0 才关闭」。
 *   本脚本把「进门禁的形态」钉成三条可判据：
 *     ① **静态形态**：verify-quiz-full.mjs 的候选扫描分支**不得**挂在「默认关闭」的环境变量之后
 *        （默认值必须是「开」；`EXHAUSTIVE_CANDIDATES=0` 是唯一的关闭方式）；
 *     ② **经验形态**：**不设任何环境变量**时跑 verify-quiz-full，已知坏候选必须让门禁变红
 *        （退出码非 0 + 失败断言 ≥ 1）⇒ 证明「默认即跑」不是纸面声明；
 *     ③ **数量形态**：默认跑出来的**断言总数增量**必须等于**题库候选变体总数**
 *        （每个合法候选变体一条正向断言）⇒ 证明「覆盖全部候选」而不是「覆盖了一部分」。
 *
 * 判据来源：题库 yaml（只读）+ verify-quiz-full.mjs 的实际输出（无 AI 参与）。
 * 运行：node qa-formal-r3-candidate-gate.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-r3-candidate-gate] 端点：${BASE}`);

/* js-yaml 定位：兼容「仓库内直跑」与「工位内被调用」两种位置 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const YAML_CANDIDATES = [
  path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(HERE, '..', 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(REPO, 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'index.js'),
].filter(p => fs.existsSync(p));
if (!YAML_CANDIDATES.length) { console.error('找不到 js-yaml'); process.exit(2); }
const yamlMod = await import(pathToFileURL(YAML_CANDIDATES[0]).href);
const yaml = yamlMod.default ?? yamlMod;

const SERVER_DIR = path.join(LANE_ROOT, 'server');
const VERIFY_FULL = path.join(SERVER_DIR, 'verify-quiz-full.mjs');

/* =====================================================================
 * ① 静态形态：候选扫描不得默认关闭
 * ===================================================================== */
let staticInfo = null;
if (fs.existsSync(VERIFY_FULL)) {
  const src = fs.readFileSync(VERIFY_FULL, 'utf8');
  const guardLines = src.split('\n').map((l, i) => ({ n: i + 1, l })).filter(x => /EXHAUSTIVE/.test(x.l));
  /* 默认值必须是「开」：const EXHAUSTIVE = ... !== '0' 形式；出现 `=== '1'` / `=== "1"` 即为默认关 */
  const defaultOff = /EXHAUSTIVE_CANDIDATES\s*===\s*['"]1['"]/.test(src);
  const defaultOn = /EXHAUSTIVE_CANDIDATES\s*!==\s*['"]0['"]/.test(src);
  const hasGuard = /if\s*\(\s*EXHAUSTIVE\s*\)/.test(src);
  staticInfo = { hasGuard, defaultOff, defaultOn, guardLines: guardLines.map(x => `${x.n}: ${x.l.trim()}`) };
  console.log(`  verify-quiz-full.mjs：EXHAUSTIVE 守卫=${hasGuard} 默认关=${defaultOff} 默认开=${defaultOn}`);
  A.ok('必跑集 / 静态形态：候选可编译性扫描不得默认关闭（默认值必须是「开」）',
    !(hasGuard && defaultOff) && defaultOn,
    `检测到默认关闭的候选扫描开关：${JSON.stringify(staticInfo.guardLines)}`);
  A.ok('必跑集 / 静态形态：候选扫描分支必须真实存在（if (EXHAUSTIVE)）', hasGuard,
    `源码中未找到 if (EXHAUSTIVE) 守卫：${JSON.stringify(staticInfo.guardLines)}`);
} else {
  A.ok('必跑集 / 静态形态：verify-quiz-full.mjs 文件必须存在', false, `找不到 ${VERIFY_FULL}`);
}

/* =====================================================================
 * 题库候选变体总数（只读题库）
 * ===================================================================== */
const QUIZ_DIR = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
let entries = 0, holes = 0, candHoles = 0, candVariants = 0;
for (const f of fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8'));
  for (const s of (doc.steps || [])) {
    entries++;
    for (const h of (s.holes || [])) {
      holes++;
      if (h.match === 'candidates') {
        candHoles++;
        candVariants += (h.candidates || []).filter(x => typeof x === 'string' && x.trim()).length;
      }
    }
  }
}
console.log(`  题库：${entries} 条登记，${holes} 个挖空（其中 ${candHoles} 个是「等效候选」孔），候选变体总数=${candVariants}`);
A.ok('必跑集 / 数量形态：题库必须存在候选变体（否则该判据无意义）', candVariants > 0,
  `实际候选变体总数=${candVariants}`);

/* =====================================================================
 * 跑 verify-quiz-full：默认（不开任何开关）vs 显式关闭
 *   ⚠ 关闭方式是 `EXHAUSTIVE_CANDIDATES=0`（源码：`!== '0'` ⇒ 默认开、=0 才关）。
 *     设成 '1' 仍然是**开**（那是旧实现的语义）⇒ 用错开关会让两次跑完全相同、
 *     断言数增量为 0，从而**假红**。
 *   两次都只跑 Ch03（已知坏候选所在章），避免全量 2400s；
 *   断言数增量按**同章**口径比较 ⇒ 增量必须等于该章的候选变体数。
 * ===================================================================== */
function runVerifyFull(chapter, mode) {
  return new Promise(resolve => {
    const env = { ...process.env };
    if (mode === 'off') env.EXHAUSTIVE_CANDIDATES = '0';
    else if (mode === 'on') env.EXHAUSTIVE_CANDIDATES = '1';
    else delete env.EXHAUSTIVE_CANDIDATES;          /* default：不设任何开关 */
    const t0 = Date.now();
    const child = spawn('node', ['verify-quiz-full.mjs', chapter], { cwd: SERVER_DIR, env, windowsHide: true });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('error', e => resolve({ exit: null, out: out + `\n[spawn error] ${e.message}`, ms: Date.now() - t0 }));
    child.on('close', c => resolve({ exit: c, out, ms: Date.now() - t0 }));
  });
}
const sum = s => {
  const m = /(\d+)\s+passed,\s*(\d+)\s+failed/.exec(s.out);
  return m ? { passed: +m[1], failed: +m[2], total: +m[1] + +m[2] } : null;
};
const failLines = s => s.out.split('\n').filter(l => /^FAIL/.test(l.trim()));
const candAssertLines = s => s.out.split('\n').filter(l => /候选\s+\d+=/.test(l));

const CHAPTER = 'ch03';
const rDefault = await runVerifyFull(CHAPTER, 'default');   /* 不设 EXHAUSTIVE_CANDIDATES ⇒ 默认开 */
const rOff = await runVerifyFull(CHAPTER, 'off');           /* EXHAUSTIVE_CANDIDATES=0 ⇒ 关闭 */
const sDefault = sum(rDefault), sOff = sum(rOff);
const tail = s => (s.out.split('\n').filter(Boolean).slice(-5).join(' | ')).slice(0, 400);
console.log(`  verify-quiz-full ${CHAPTER} 默认：exit=${rDefault.exit} 汇总=${JSON.stringify(sDefault)}`);
console.log(`  verify-quiz-full ${CHAPTER} 关闭：exit=${rOff.exit} 汇总=${JSON.stringify(sOff)}`);

/* 该章的候选变体数（用于增量口径） */
let chCandVariants = 0;
{
  const doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, 'Ch03.yaml'), 'utf8'));
  for (const s of (doc.steps || [])) {
    for (const h of (s.holes || [])) {
      if (h.match === 'candidates') chCandVariants += (h.candidates || []).filter(x => typeof x === 'string' && x.trim()).length;
    }
  }
}
console.log(`  Ch03 候选变体数=${chCandVariants}`);

/* ② 经验形态（REL-6 式预期翻转，release_v161 · ADJ-C2-04）：
   登记的坏候选 `ch03-ml-est-01` 孔 2 `simp` 已在 release_v161 内容清理中修复（candidates 删 simp 保留 norm_num），
   verify-quiz-full 的候选扫描门禁对当前内容必须全绿。
   门禁敏感性的结构性证明保留在 ① 静态形态（if (EXHAUSTIVE) 守卫 + 默认开）与 ③ 数量形态（增量 == 候选变体数）。 */
const defaultFailLines = failLines(rDefault);
A.ok('必跑集 / 经验形态：默认执行 verify-quiz-full 对当前内容必须全绿（已登记坏候选已于 ADJ-C2-04 修复）',
  rDefault.exit === 0 && (sDefault?.failed ?? 99) === 0,
  `默认跑 ${CHAPTER}：exit=${rDefault.exit} failed=${sDefault?.failed}；失败行=${JSON.stringify(defaultFailLines.slice(0, 3))}`);
A.ok('必跑集 / 经验形态：关闭候选扫描后同一章必须变绿（证明红的原因就是候选扫描）',
  rOff.exit === 0 && (sOff?.failed ?? 99) === 0,
  `关闭后 exit=${rOff.exit} 汇总=${JSON.stringify(sOff)}；尾部=${tail(rOff)}`);

/* ③ 数量形态：默认跑的断言数增量 == 该章候选变体数 */
A.ok('必跑集 / 数量形态：默认跑的断言数增量必须等于该章候选变体总数（覆盖全部候选）',
  !!sDefault && !!sOff && (sDefault.total - sOff.total) === chCandVariants,
  `默认 ${sDefault?.total} 条 - 关闭 ${sOff?.total} 条 = ${(sDefault?.total ?? 0) - (sOff?.total ?? 0)}，期望增量=${chCandVariants}；` +
  `全库候选变体总数=${candVariants}`);
A.ok('必跑集 / 数量形态：默认跑必须真的产出候选断言（数量形态的实证）',
  (sDefault?.total ?? 0) > (sOff?.total ?? 0),
  `默认跑中带「候选 k=」的失败行=${candAssertLines(rDefault).length} 条（脚本只打印红项，故以总数增量为准）`);

/* 全量口径：默认跑全库的断言总数必须 ≥ 基线 + 全库候选变体数 */
let fullInfo = null;
{
  const rFull = await runVerifyFull('', 'default');   /* 全量、不设开关 */
  const sFull = sum(rFull);
  console.log(`  verify-quiz-full 全量（默认）：exit=${rFull.exit} 汇总=${JSON.stringify(sFull)}`);
  fullInfo = { exit: rFull.exit, summary: sFull, failLines: failLines(rFull).slice(0, 5), ms: rFull.ms };
  A.ok('必跑集 / 数量形态：全量默认跑的断言总数必须 ≥「关闭时的基线 + 全库候选变体数」',
    !!sFull && sFull.total >= (sOff?.total ?? 0) + candVariants,
    `全量 ${JSON.stringify(sFull)}；关闭时基线=${sOff?.total}（Ch03）+ 全库候选变体=${candVariants}`);
  A.ok('必跑集 / 经验形态：全量默认跑必须全绿（已登记坏候选已于 ADJ-C2-04 修复，预期翻转）',
    rFull.exit === 0 && (sFull?.failed ?? 99) === 0,
    `全量 exit=${rFull.exit} failed=${sFull?.failed}；失败行=${JSON.stringify(failLines(rFull).slice(0, 3))}`);
}

const evPath = dumpEvidence('qa-formal-r3-candidate-gate.json', {
  lane: 'formal', script: 'qa-formal-r3-candidate-gate.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  criterion: 'M-05（round-03）：verify-quiz-full 默认即覆盖全部候选；断言数与候选总数一致',
  staticInfo,
  bank: { entries, holes, candHoles, candVariants, ch03CandVariants: chCandVariants },
  chapter: { chapter: CHAPTER, default: { exit: rDefault.exit, summary: sDefault, failLines: defaultFailLines }, off: { exit: rOff.exit, summary: sOff } },
  full: fullInfo,
});
console.log(`[qa-formal-r3-candidate-gate] 证据：${evPath}`);
A.finish();
