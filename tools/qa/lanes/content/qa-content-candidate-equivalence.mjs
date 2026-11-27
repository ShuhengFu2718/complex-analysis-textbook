/* qa-content-candidate-equivalence.mjs —— 题库候选的语义等价性（round-02 · C-06）
 *
 * 目标（ideas.md「Content」段 ○ C-06）：
 *   「候选两两语义等价；等价但不在候选表的写法给出可定位提示」
 *   —— round-01 只验了候选能编译（可编译性），本轮补「语义等价」与「等价写法的可定位提示」。
 *
 * 三层判据：
 *   ① 语义有效性（可判定）：把每个候选填进该题的骨架，用 Lean 4.34.1 实际编译。
 *      同一命题（同一骨架）下**每个**候选都能闭合目标 ⇒ 它们对该目标是等价的答案；
 *      任一候选编译失败 ⇒ 该候选与其它候选不等价（不是同一命题的完整证明）。
 *   ② 语义等价性（可判定）：候选之间两两 —— 各自闭合同一目标 ⇒ 两两等价；
 *      只要有一个候选不闭合，就存在「不等价」的一对（给出定位）。
 *   ③ 等价但不在候选表的写法（可定位提示）：从 walkthrough / prompt 里抽出「另一条等价写法」，
 *      同样编译一遍：能编译 ⇒ 语义上确实等价；若它不在候选表里 ⇒ 给出「文件 + 步骤 + 挖空位 +
 *      该写法」的定位提示（学习者写了它会被判错）。
 *
 * 另附「判定口径」对照：内容多处声明「等效写法皆可 / 等效候选皆可」，
 *   而 server/verify-engine.js 的 checkFills 对 match=candidates 做的是**字面全等**比对。
 *   本脚本用真实的 checkFills 做一次对照实验，把该矛盾变成可复现断言。
 *
 * 工具链：Lean 4.34.1（winget 安装）。LEAN_PATH 指向内容根 02_形式化实现/.lake 的**已构建**产物
 *   （只读使用，不写内容根）；探针 .lean 文件写在泳道工位临时目录内，实验后清理。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR, yaml, QB_DIR } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 0. 工具链与只读 LEAN_PATH ---------------- */
const FORMAL_DIR = path.join(CONTENT, '02_形式化实现');
const LAKE = path.join(FORMAL_DIR, '.lake');
const leanExe = (() => {
  const c = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['lean'], { encoding: 'utf8' });
  const first = String(c.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0];
  return first || null;
})();
const leanPathDirs = [];
if (fs.existsSync(path.join(LAKE, 'build', 'lib', 'lean'))) leanPathDirs.push(path.join(LAKE, 'build', 'lib', 'lean'));
if (fs.existsSync(path.join(LAKE, 'packages'))) {
  for (const p of fs.readdirSync(path.join(LAKE, 'packages'))) {
    const d = path.join(LAKE, 'packages', p, '.lake', 'build', 'lib', 'lean');
    if (fs.existsSync(d)) leanPathDirs.push(d);
  }
}
const LEAN_PATH = leanPathDirs.join(path.delimiter);

/* ---------------- 1. 收集全部 candidates 挖空位 ---------------- */
const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const holes = [];
for (const f of fs.readdirSync(QB_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(QB_DIR, f), 'utf8'));
  for (const s of (doc.steps || [])) {
    for (const h of (s.holes || [])) {
      if (h.match !== 'candidates') continue;
      holes.push({
        file: f, stepId: s.stepId, key: h.key, prompt: h.prompt || '',
        candidates: (h.candidates || []).map(String),
        skeleton: String(s.skeleton || ''),
        walkthrough: (s.reference?.walkthrough || []).map(String),
        holesAll: (s.holes || []).map(x => ({ key: x.key, match: x.match, answer: x.answer, candidates: x.candidates || [] }))
      });
    }
  }
}

/* ---------------- 2. 构造探针（一个批次文件，一次编译） ---------------- */
const probes = [];
/** 由骨架 + 各洞填充生成 Lean 源码 */
function buildSkeletonSource(hole, fill) {
  return String(hole.skeleton).replace(HOLE_RE, (_m, k) => {
    if (k === hole.key) return fill;
    const other = hole.holesAll.find(x => x.key === k);
    if (!other) return '';
    if (other.match === 'candidates') return (other.candidates || [])[0] || '';
    return String(other.answer ?? '');
  });
}
for (const hole of holes) {
  for (const cand of hole.candidates) {
    probes.push({
      id: `${hole.stepId}#${hole.key}#${hole.candidates.indexOf(cand)}`,
      kind: 'candidate', hole, code: cand,
      source: buildSkeletonSource(hole, cand)
    });
  }
}
/* 对照组（自检）：故意不闭合目标的写法必须被判为「不等价」 */
probes.push({
  id: '__control__bad',
  kind: 'control', hole: null, code: 'exact z',
  source: 'example (z : ℂ) : z = 0 := by\n  exact z\n'
});
/* 对照组（自检）：含 sorry 的写法不算有效证明 */
probes.push({
  id: '__control__sorry',
  kind: 'control', hole: null, code: 'sorry',
  source: 'example (z : ℂ) : z = z := by\n  sorry\n'
});

/* 抽取「另一条等价写法」：从 walkthrough / prompt 里取**纯 ASCII 的 tactic 片段**
   （中文叙述部分不属于 Lean 代码，必须截断，否则探针必然编译失败）。 */
const TACTIC_RE = /\b(exact|apply|simp|rw|field_simp|linarith|nlinarith|ring|ring_nf|assumption|norm_num|norm_cast|refine|constructor|rcases|obtain)\b([A-Za-z0-9_.\[\]<>()⟨⟩,^|\s*]*)/g;
function extractAlternatives(hole) {
  const out = [];
  const texts = [...hole.walkthrough, hole.prompt];
  for (const t of texts) {
    let m;
    TACTIC_RE.lastIndex = 0;
    while ((m = TACTIC_RE.exec(t)) !== null) {
      let frag = (m[1] + (m[2] || '')).trim();
      frag = frag.replace(/[*`]/g, '').replace(/[\s,\[\]]+$/, '').trim();
      if (!frag) continue;
      /* 片段必须是不含中文的合法 Lean 记号串 */
      if (/[^\x21-\x7E⟨⟩\s]/.test(frag)) continue;
      out.push({ fragment: frag, source: t });
    }
  }
  const seen = new Set();
  return out.filter(x => (seen.has(x.fragment) ? false : (seen.add(x.fragment), true)));
}
for (const hole of holes) {
  for (const alt of extractAlternatives(hole)) {
    if (hole.candidates.includes(alt.fragment)) continue;
    probes.push({
      id: `${hole.stepId}#${hole.key}#ALT#${alt.fragment}`,
      kind: 'alternative', hole, code: alt.fragment, altSource: alt.source,
      source: buildSkeletonSource(hole, alt.fragment)
    });
  }
}

/* 生成批次文件并记录行区间 */
const HEADER = ['import Mathlib', 'import ComplexToolkit', 'open Complex', 'namespace QAProbe', ''].join('\n');
const bodyLines = [];
const lineIndex = [];       // { probe, startLine }
let cur = HEADER.split('\n').length;   // 1-based
for (const p of probes) {
  const src = p.source.split('\n');
  /* 标记行占 cur+1，探针源码占 cur+2 … cur+1+src.length */
  lineIndex.push({ probe: p, startLine: cur + 2, endLine: cur + 1 + src.length });
  bodyLines.push(`-- QA-PROBE ${p.id}`);
  bodyLines.push(...src);
  cur += src.length + 1;
}
bodyLines.push('end QAProbe');
const batchSource = [...HEADER.split('\n'), ...bodyLines].join('\n');
const tmpDir = path.join(LANE_ROOT, 'tmp-lean-probe');
fs.mkdirSync(tmpDir, { recursive: true });
const batchFile = path.join(tmpDir, 'CandidateProbe.lean');
fs.writeFileSync(batchFile, batchSource, 'utf8');

/* ---------------- 3. 一次编译，解析每个探针的结果 ---------------- */
let compile = { available: false, exitCode: null, stdout: '', stderr: '', elapsedMs: 0 };
if (leanExe && LEAN_PATH) {
  const t0 = Date.now();
  const r = spawnSync(leanExe, [batchFile], {
    cwd: tmpDir, encoding: 'utf8',
    env: { ...process.env, LEAN_PATH, PATH: process.env.PATH },
    maxBuffer: 64 * 1024 * 1024
  });
  compile = {
    available: true, exitCode: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || ''),
    elapsedMs: Date.now() - t0
  };
}
const errLines = [];
/* Lean 的诊断信息写到 stdout（不是 stderr）——两者都要扫 */
for (const l of [...compile.stdout.split(/\r?\n/), ...compile.stderr.split(/\r?\n/)]) {
  const m = /^(.*?):(\d+):(\d+):\s*(error|warning|information)\s*:?\s*(.*)$/.exec(l);
  if (m) errLines.push({ file: m[1], line: Number(m[2]), col: Number(m[3]), kind: m[4], msg: m[5] });
}
for (const p of probes) {
  const li = lineIndex.find(x => x.probe === p);
  const errs = errLines.filter(e => e.line >= li.startLine && e.line <= li.endLine);
  p.errors = errs.map(e => `${e.line}:${e.col} ${e.kind}: ${e.msg}`);
  p.ok = errs.length === 0;
  p.usesSorry = /\bsorry\b/.test(p.code);
  /* sorry 视为「无效证明」 */
  p.valid = p.ok && !p.usesSorry;
  p.startLine = li.startLine; p.endLine = li.endLine;
}

/* ---------------- 4. 判定 ---------------- */
const candidateResults = [];
for (const hole of holes) {
  const ps = probes.filter(p => p.kind === 'candidate' && p.hole === hole);
  const invalid = ps.filter(p => !p.valid);
  candidateResults.push({
    file: hole.file, stepId: hole.stepId, key: hole.key, prompt: hole.prompt,
    candidates: hole.candidates,
    results: ps.map(p => ({ code: p.code, valid: p.valid, errors: p.errors })),
    pairwiseEquivalent: invalid.length === 0,
    invalid: invalid.map(p => ({ code: p.code, errors: p.errors }))
  });
}
const notEquivalent = candidateResults.filter(r => !r.pairwiseEquivalent);

/* 等价但不在候选表：编译通过且不在候选表里的写法 */
const altResults = [];
for (const p of probes.filter(x => x.kind === 'alternative')) {
  if (p.valid) altResults.push({
    file: p.hole.file, stepId: p.hole.stepId, key: p.hole.key,
    fragment: p.code, candidates: p.hole.candidates,
    prompt: p.hole.prompt,
    hint: `${p.hole.file} → ${p.hole.stepId} → 挖空位 ${p.hole.key}：等价写法「${p.code}」可闭合目标但不在候选表 ${JSON.stringify(p.hole.candidates)} 中`
  });
}

/* ---------------- 5. 判定口径对照实验（真实 checkFills） ---------------- */
const { checkFills } = await import(new URL('file://' + path.join(SERVER_DIR, 'verify-engine.js').split(path.sep).join('/')).href);
const gradingProbes = [];
for (const hole of holes) {
  if (!hole.candidates.length) continue;
  const listed = hole.candidates[0];
  const eq = altResults.find(a => a.stepId === hole.stepId && a.key === hole.key);
  if (!eq) continue;
  const quiz = { holes: [{ key: hole.key, match: 'candidates', candidates: hole.candidates }] };
  const rListed = checkFills(quiz, { [hole.key]: listed });
  const rAlt = checkFills(quiz, { [hole.key]: eq.fragment });
  gradingProbes.push({
    stepId: hole.stepId, key: hole.key, listed, alternative: eq.fragment,
    listedPassed: rListed.passed, alternativePassed: rAlt.passed
  });
}
/* 内容声明「等效写法皆可 / 等效候选皆可」的位置 */
const equivalencePromises = [];
for (const hole of holes) {
  const all = [hole.prompt, ...hole.walkthrough].join(' ');
  if (/等效.{0,6}皆可|等价写法皆可|等效候选皆可|写法皆可/.test(all)) {
    equivalencePromises.push({ file: hole.file, stepId: hole.stepId, key: hole.key, prompt: hole.prompt });
  }
}

dumpEvidence('candidate-equivalence.json', {
  toolchain: { lean: leanExe, leanPathDirs: leanPathDirs.length, available: compile.available, exitCode: compile.exitCode, elapsedMs: compile.elapsedMs, errors: errLines.length },
  totals: {
    holes: holes.length,
    candidates: probes.filter(p => p.kind === 'candidate').length,
    invalidCandidates: notEquivalent.length,
    alternativesTested: probes.filter(p => p.kind === 'alternative').length,
    equivalentsMissingFromTable: altResults.length,
    equivalencePromises: equivalencePromises.length
  },
  candidateResults, notEquivalent, altResults, equivalencePromises, gradingProbes,
  controls: probes.filter(p => p.kind === 'control').map(p => ({ id: p.id, valid: p.valid, errors: p.errors })),
  rawStderr: compile.stderr.split(/\r?\n/).slice(0, 120),
  lineIndex: lineIndex.map(x => ({ id: x.probe.id, start: x.startLine, end: x.endLine })),
  batchSource
});

/* 清理临时探针目录（不留在工位里） */
try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }

/* ---------------- 断言 ---------------- */
A.ok('Lean 工具链可用且探针批次编译完成（只读使用内容根的已构建产物）',
  compile.available && compile.exitCode !== null,
  `lean=${leanExe || '未找到'} 退出码 ${compile.exitCode}，耗时 ${compile.elapsedMs}ms`);
A.ok('等价性检查器自检有效（对照组：写不闭合目标的候选必须被判为不等价）',
  probes.find(p => p.id === '__control__bad')?.valid === false,
  `对照组 valid=${probes.find(p => p.id === '__control__bad')?.valid}`);
A.ok('等价性检查器自检有效（对照组：含 sorry 的写法不算有效证明）',
  probes.find(p => p.id === '__control__sorry')?.valid === false,
  `对照组 valid=${probes.find(p => p.id === '__control__sorry')?.valid}`);
A.ok('每个 candidates 挖空位的候选两两语义等价（每个候选都能闭合同一目标）',
  notEquivalent.length === 0,
  `不等价挖空位 ${notEquivalent.length} 个：${notEquivalent.map(r => `${r.stepId}#${r.key}(${r.invalid.map(i => i.code).join('|')})`).join('；')}`);
A.ok('内容声明的等价写法全部在候选表内（缺失者逐条可定位）',
  altResults.length === 0,
  `等价但未列入 ${altResults.length} 条：${altResults.slice(0, 4).map(a => `${a.stepId}#${a.key}:${a.fragment}`).join('；')}`);
A.ok('判定口径与内容声明一致：等效写法被判对（checkFills 字面全等 vs 声明「等效写法皆可」）',
  gradingProbes.every(g => g.alternativePassed === true),
  `等价写法被判错 ${gradingProbes.filter(g => !g.alternativePassed).length}/${gradingProbes.length} 处`);

console.log(`[candidate-equivalence] candidates 挖空位 ${holes.length} 个，候选 ${probes.filter(p => p.kind === 'candidate').length} 条`);
console.log(`[candidate-equivalence] 语义不等价的挖空位 ${notEquivalent.length} 个；等价但未列入候选表的写法 ${altResults.length} 条`);
console.log(`[candidate-equivalence] 声明「等效写法皆可」的挖空位 ${equivalencePromises.length} 个；其中等价写法被判错 ${gradingProbes.filter(g => !g.alternativePassed).length} 处`);
console.log(`[candidate-equivalence] 证据：${path.join(EVIDENCE_DIR, 'candidate-equivalence.json')}`);
A.finish();
