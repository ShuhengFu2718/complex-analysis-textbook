/* qa-content-candidate-kit.mjs —— 题库候选分析共享件（round-03 · C-05 / C-06）
 *
 * 提供三件能力：
 *   ① 收集全部 `match: candidates` 挖空位（含骨架 / 其余洞的填法 / 假设名）；
 *   ② **自动生成参数变体**（§2）：只对「括号内每一项都是骨架里的假设名」的候选做
 *      排列 / 去项 / 去括号 的机械变形 —— 不引入任何人工枚举的写法；
 *   ③ 用本机 Lean 一次性编译一个批次文件，逐探针解析诊断（按行区间归属）。
 *
 * 工具链：本机 Lean 4.34.1（winget）；LEAN_PATH 只读引用内容根 `02_形式化实现/.lake`
 *   的**已构建** olean（不写内容根、不开第二个 Lean 工作池）——与 round-02 同法。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { yaml } from './qa-content-lib.mjs';

export const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;

/* ---------------- ① 收集 candidates 挖空位 ---------------- */
export function collectCandidateHoles(quizDir) {
  const holes = [];
  for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = requireYaml(path.join(quizDir, f));
    for (const s of (doc.steps || [])) {
      for (const h of (s.holes || [])) {
        if (h.match !== 'candidates') continue;
        holes.push({
          file: f,
          stepId: s.stepId,
          title: s.title || null,
          key: h.key,
          prompt: h.prompt || '',
          candidates: (h.candidates || []).map(String),
          skeleton: String(s.skeleton || ''),
          walkthrough: (s.reference?.walkthrough || []).map(String),
          allHoles: (s.holes || []).map(x => ({
            key: x.key,
            match: x.match,
            answer: x.answer,
            candidates: x.candidates || []
          }))
        });
      }
    }
  }
  return holes;
}

/* js-yaml 走服务端同一份依赖（与服务端解析口径一致）—— 由 qa-content-lib.mjs 注入 */
export function requireYaml(file) { return yaml.load(fs.readFileSync(file, 'utf8')); }

/* ---------------- 骨架里的假设名（用于判定「括号内是假设名」） ---------------- */
export function skeletonHypotheses(skeleton) {
  const names = new Set();
  const re = /\(([^()]*)\)/g;
  let m;
  while ((m = re.exec(String(skeleton))) !== null) {
    const inner = m[1];
    /* 形如 `hz : z ≠ 0` 或 `{f : ℂ → ℂ}` 的绑定 */
    const bind = /([A-Za-z_][A-Za-z0-9_']*)\s*(?::|∈|:=|:=)/;
    const parts = inner.split(/[,;]/);
    for (const p of parts) {
      const mm = bind.exec(p.trim());
      if (mm) names.add(mm[1]);
    }
    /* 隐式花括号绑定：{f : ℂ → ℂ} {z : ℂ} */
    const curly = /\{([^}]*)\}/g;
    let cm;
    while ((cm = curly.exec(inner)) !== null) {
      const cm2 = bind.exec(cm[1].trim());
      if (cm2) names.add(cm2[1]);
    }
  }
  return names;
}

/* ---------------- ② 自动生成参数变体 ---------------- */
/** 全排列（元素数 ≤ 4，候选表规模可控） */
function permutations(arr) {
  if (arr.length <= 1) return [arr];
  if (arr.length > 4) return [arr];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const p of permutations(rest)) out.push([arr[i], ...p]);
  }
  return out;
}

/**
 * 对单个候选做**机械**参数变形（不含任何人工枚举的写法）：
 *   仅当 `tactic [a, b, …]` 且 a..b **全部**是骨架里的假设名时才变形：
 *     · 全排列（假设顺序变体）
 *     · 去掉其中任意一项（子集变体）
 *     · 去掉整个括号（裸 tactic 变体）
 *   否则（括号里是引理名 / 应用式 / 无括号）不生成变体 —— 避免制造无意义写法。
 */
export function mutateCandidate(cand, hypNames) {
  const out = new Set();
  const src = String(cand).trim();
  const m = /^([A-Za-z_][A-Za-z0-9_']*)\s*\[([^\]]*)\]$/.exec(src);
  if (!m) return out;
  const tac = m[1];
  const elems = m[2].split(',').map(s => s.trim()).filter(Boolean);
  if (!elems.length) return out;
  if (!elems.every(e => hypNames.has(e))) return out;   /* 不是假设名组合 ⇒ 不变形 */
  for (const p of permutations(elems)) out.add(`${tac} [${p.join(', ')}]`);
  for (let i = 0; i < elems.length; i++) {
    const sub = elems.filter((_, j) => j !== i);
    if (sub.length) out.add(`${tac} [${sub.join(', ')}]`);
  }
  out.add(tac);                                           /* 裸 tactic */
  out.delete(src);                                        /* 与原写法相同的剔除 */
  return [...out];
}

/** 为一个挖空位生成全部变体（跨候选去重） */
export function variantsForHole(hole) {
  const hyps = skeletonHypotheses(hole.skeleton);
  const out = new Map();     /* variant -> {sources: [candidateIdx], generatedFrom: candidate} */
  hole.candidates.forEach((c, idx) => {
    for (const v of mutateCandidate(c, hyps)) {
      if (hole.candidates.includes(v)) continue;          /* 已在候选表内 ⇒ 不是「漏写」 */
      if (!out.has(v)) out.set(v, { variant: v, generatedFrom: c, fromCandidateIndex: idx });
    }
  });
  return [...out.values()];
}

/** 把候选洞的骨架按给定填法渲染成 Lean 源码 */
export function renderSkeleton(hole, fill) {
  return String(hole.skeleton).replace(HOLE_RE, (_m, k) => {
    if (k === hole.key) return fill;
    const other = hole.allHoles.find(x => x.key === k);
    if (!other) return '';
    if (other.match === 'candidates') return (other.candidates || [])[0] || '';
    return String(other.answer ?? '');
  });
}

/* ---------------- ③ Lean 批次编译 ---------------- */
export function resolveLeanToolchain(contentRoot) {
  const lake = path.join(contentRoot, '02_形式化实现', '.lake');
  const c = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['lean'], { encoding: 'utf8' });
  const leanExe = String(c.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0] || null;
  const dirs = [];
  const buildLib = path.join(lake, 'build', 'lib', 'lean');
  if (fs.existsSync(buildLib)) dirs.push(buildLib);
  const pkgs = path.join(lake, 'packages');
  if (fs.existsSync(pkgs)) {
    for (const p of fs.readdirSync(pkgs)) {
      const d = path.join(pkgs, p, '.lake', 'build', 'lib', 'lean');
      if (fs.existsSync(d)) dirs.push(d);
    }
  }
  return { leanExe, LEAN_PATH: dirs.join(path.delimiter), leanPathDirs: dirs.length, lakeExists: fs.existsSync(lake) };
}

/**
 * 一次编译整个批次；按行区间把诊断归属到每个探针。
 * 探针源码自成一个 `example … := by <code>`，任一探针报错不影响其它探针。
 *
 * ⚠ 重试（本机环境的必要措施，非产品缺陷）：
 *   并行泳道的 Lean 工作池常驻时，本机可用虚拟内存被压到 ~1 GB，
 *   Lean 会**偶发**地无法 mmap 自己的 `.olean.private`（报 `failed to read file`），
 *   且该失败与被测内容无关（同一命令重跑即通过）。
 *   ⇒ 识别该特征并重试；重试仍失败则记为环境阻塞（`envBlocked`），**不得**把它
 *   当作「探针无效」的证据（否则会把环境抖动误报成内容缺陷）。
 */
export function compileBatch({ leanExe, LEAN_PATH, tmpDir, probes, header, maxAttempts = 6 }) {
  const HEADER = (header || ['import Mathlib', 'import ComplexToolkit', 'open Complex', 'namespace QAProbe', '']).join('\n');
  const bodyLines = [];
  const lineIndex = [];
  let cur = HEADER.split('\n').length;
  for (const p of probes) {
    const src = String(p.source).split('\n');
    lineIndex.push({ probe: p, startLine: cur + 2, endLine: cur + 1 + src.length });
    bodyLines.push(`-- QA-PROBE ${p.id}`);
    bodyLines.push(...src);
    cur += src.length + 1;
  }
  bodyLines.push('end QAProbe');
  const batchSource = [...HEADER.split('\n'), ...bodyLines].join('\n');
  fs.mkdirSync(tmpDir, { recursive: true });
  const batchFile = path.join(tmpDir, 'CandidateProbe.lean');
  fs.writeFileSync(batchFile, batchSource, 'utf8');

  const attempts = [];
  let compile = { available: false, exitCode: null, stdout: '', stderr: '', elapsedMs: 0 };
  let envBlocked = false;
  if (leanExe && LEAN_PATH) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const t0 = Date.now();
      const r = spawnSync(leanExe, [batchFile], {
        cwd: tmpDir, encoding: 'utf8',
        env: { ...process.env, LEAN_PATH, PATH: process.env.PATH },
        maxBuffer: 128 * 1024 * 1024
      });
      compile = {
        available: true, exitCode: r.status,
        stdout: String(r.stdout || ''), stderr: String(r.stderr || ''),
        elapsedMs: Date.now() - t0, attempt
      };
      const all = compile.stdout + compile.stderr;
      const mmapFailure = /failed to read file/.test(all);
      attempts.push({ attempt, exitCode: compile.exitCode, elapsedMs: compile.elapsedMs, mmapFailure });
      if (!mmapFailure) break;
      envBlocked = attempt === maxAttempts;
      if (envBlocked) break;
      /* 让出一点内存给并行的 Lean 工作池，再试 */
      try { execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Seconds 3']); } catch { /* ignore */ }
    }
  }
  const diags = [];
  for (const l of [...compile.stdout.split(/\r?\n/), ...compile.stderr.split(/\r?\n/)]) {
    const m = /^(.*?):(\d+):(\d+):\s*(error|warning|information)\s*:?\s*(.*)$/.exec(l);
    if (m) diags.push({ file: m[1], line: Number(m[2]), col: Number(m[3]), kind: m[4], msg: m[5] });
  }
  for (const p of probes) {
    const li = lineIndex.find(x => x.probe === p);
    const errs = diags.filter(e => e.line >= li.startLine && e.line <= li.endLine);
    p.errors = errs.map(e => `${e.line}:${e.col} ${e.kind}: ${e.msg}`);
    p.hasError = errs.some(e => e.kind === 'error');
    /* Lean 侧「未闭合目标」表现为 error（unsolved goals）；含 sorry 为 warning
       （Lean 4.34 的消息格式是 `declaration uses `sorry``，反引号；旧版本用单引号，
         两种都接受，避免因引号风格差异把 sorry 漏判成「有效证明」）。 */
    p.usesSorry = errs.some(e => /declaration uses [`']sorry[`']/.test(e.msg))
      || /\bsorry\b/.test(String(p.code || ''));
    p.valid = !p.hasError && !p.usesSorry;
    p.startLine = li.startLine;
    p.endLine = li.endLine;
  }
  return { compile, diags, lineIndex, batchSource, batchFile, attempts, envBlocked };
}
