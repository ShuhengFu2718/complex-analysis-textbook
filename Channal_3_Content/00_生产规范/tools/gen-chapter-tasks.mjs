/* 章节任务清单生成器（编排辅助）
 *
 * ⚠ 生成的 chapter-tasks/*.yaml 是**唯一事实源**，本脚本只是编排辅助；
 *   清单一经人工修订，不得再直接运行本脚本覆盖（会丢失人工改动）。
 *   新增章节时：先在本文件的 BINDING 中补齐该章的「单元 → 条目」人工判定，
 *   再运行本脚本生成初稿，随后人工校订标题、层与顺序。
 *
 * 输入：_units/<ch>/index.yaml（单元）、proof-ir/<ch>.yaml（条目与步骤）、quiz-bank/<ch>.yaml（题库）
 * 输出：回填 index.yaml 的 entryRefs / conceptual 字段；生成 chapter-tasks/<ch>.yaml
 *
 * 绑定表 BINDING 由人工逐章判定（教材单元 ↔ 形式化条目），是本脚本唯一的编辑输入。
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from '../../../Channal_5_Windows/server/node_modules/js-yaml/index.js';
import { stripLibNames } from '../../../Channal_5_Windows/server/view-projector.js';

const ROOT = path.resolve(process.argv[2]);
const IR = path.join(ROOT, '03_步骤元数据/proof-ir');
const QB = path.join(ROOT, '03_步骤元数据/quiz-bank');
const UNITS = path.join(ROOT, '01_教材正文/_units');
const OUT = path.join(ROOT, '03_步骤元数据/chapter-tasks');

/* ---------- 人工判定：单元 → 条目 ---------- */
const BINDING = {
  ch00: {
    'ch00-u01': { conceptual: true, entries: [] },
    'ch00-u02': { entries: ['ch00-add-comm', 'ch00-mul-distrib', 'ch00-norm-num', 'ch00-exercise-mul-comm'] },
    'ch00-u03': { entries: ['ch00-field-simp', 'ch00-linarith', 'ch00-exercise-frac-mul'] },
    'ch00-u04': { entries: ['ch00-conj-conj', 'ch00-normsq-nonneg'] },
    'ch00-u05': { entries: ['ch00-calc', 'ch00-rw'] },
    'ch00-u06': { entries: ['ch00-ext-crit', 'ch00-mul-conj', 'ch00-normsq-add', 'ch00-conj-conj', 'ch00-normsq-nonneg'] }
  },
  ch01: {
    'ch01-u01': { entries: ['ch01-field-nonzero', 'ch01-mul-conj'] },
    'ch01-u02': { entries: ['ch01-star-add', 'ch01-star-star', 'ch01-conj-mul', 'ch01-sub-conj', 'ch01-add-conj'] },
    'ch01-u03': { entries: ['ch01-normSq-nonneg', 'ch01-normSq-mul', 'ch01-normSq-star', 'ch01-mul-conj'] },
    'ch01-u04': { entries: ['ch01-triangle-ineq', 'ch01-reverse-triangle-ineq'] },
    'ch01-u05': { entries: ['ch01-euler'] },
    'ch01-u06': { entries: ['ch01-compact-closed'] },
    'ch01-u07': { conceptual: true, entries: [] }
  },
  ch02: {
    'ch02-u01': { entries: ['ch02-holomorphic-continuousAt', 'ch02-holomorphicOn-real-differentiableOn'] },
    'ch02-u02': { entries: ['ch02-holomorphic-real-differentiableAt', 'ch02-differentiable-sq', 'ch02-differentiable-exp', 'ch02-differentiableAt-inv', 'ch02-differentiableAt-add', 'ch02-differentiableAt-mul', 'ch02-differentiableAt-comp', 'ch02-differentiableAt-div'] },
    'ch02-u03': { entries: ['ch02-differentiableAt-iff-real-and-cauchyRiemann'] },
    'ch02-u04': { entries: ['ch02-differentiableAt-of-real-and-cauchyRiemann', 'ch02-not-differentiableAt-conj', 'ch02-not-differentiableAt-normSq'] },
    'ch02-u05': { entries: ['ch02-amplitwist-conformal'] },
    'ch02-u06': { entries: ['ch02-cauchyRiemann-coordinates'] },
    'ch02-u07': { entries: ['ch02-amplitwist-conformal'] }
  },
  ch03: {
    'ch03-u01': { conceptual: true, entries: [] },
    'ch03-u02': { entries: ['ch03-ml-estimate'] },
    'ch03-u03': { entries: ['ch03-ftc', 'ch03-path-independence'] },
    'ch03-u04': { entries: ['ch03-goursat-rect', 'ch03-goursat-triangle'] },
    'ch03-u05': { entries: ['ch03-disk-hasPrimitives', 'ch03-cauchy-disk', 'ch03-cauchy-rect'] },
    'ch03-u06': { entries: ['ch03-circle-inv', 'ch03-log-branch'] },
    'ch03-u07': { entries: ['ch03-path-independence'] }
  },
  ch04: {
    'ch04-u01': { entries: ['ch04-cauchy-formula'] },
    'ch04-u02': { entries: ['ch04-higher-deriv'] },
    'ch04-u03': { entries: ['ch04-cauchy-estimate'] },
    'ch04-u04': { entries: ['ch04-liouville', 'ch04-fta'] },
    'ch04-u05': { entries: ['ch04-max-mod', 'ch04-max-mod-region'] },
    'ch04-u06': { entries: ['ch04-morera', 'ch04-uniform-conv'] },
    'ch04-u07': { entries: ['ch04-schwarz-reflect', 'ch04-parametric-int'] },
    'ch04-u08': { conceptual: true, entries: [] }
  },
  ch05: {
    'ch05-u01': { entries: ['ch05-cauchy-hadamard', 'ch05-radius-ratio'] },
    'ch05-u02': { entries: ['ch05-power-series-analytic', 'ch05-power-series-integral'] },
    'ch05-u03': { entries: ['ch05-analytic-iff-taylor', 'ch05-taylor-coeff'] },
    'ch05-u04': { entries: ['ch05-isolated-zeros', 'ch05-identity-theorem', 'ch05-identity-theorem-seq'] },
    'ch05-u05': { entries: ['ch05-laurent-expansion', 'ch05-laurent-coeff', 'ch05-laurent-unique'] },
    'ch05-u06': { entries: ['ch05-singularity-classification', 'ch05-removable-singularity', 'ch05-order-zero', 'ch05-order-pole', 'ch05-order-mul'] },
    'ch05-u07': { conceptual: true, entries: [] },
    'ch05-u08': { entries: ['ch05-laurent-expansion'] }
  },
  ch06: {
    'ch06-u01': { entries: ['ch06-residue-def', 'ch06-two-pi-i', 'ch06-residue-thm'] },
    'ch06-u02': { entries: ['ch06-simple-pole', 'ch06-pole-order'] },
    'ch06-u03': { entries: ['ch06-infinity'] },
    'ch06-u04': { entries: ['ch06-argument-principle', 'ch06-rouche', 'ch06-fta'] },
    'ch06-u05': { entries: ['ch06-real-rational', 'ch06-trig-rational'] },
    'ch06-u06': { entries: ['ch06-jordan'] },
    'ch06-u07': { entries: ['ch06-multivalued'] },
    'ch06-u08': { entries: ['ch06-residue-def'] }
  },
  ch09: {
    'ch09-u01': { entries: ['ch09-laurent-expansion'] },
    'ch09-u02': { entries: ['ch09-jensen'] },
    'ch09-u03': { entries: ['ch09-weierstrass'] },
    'ch09-u04': { entries: ['ch09-hadamard'] },
    'ch09-u05': { entries: ['ch09-zero-distribution'] },
    'ch09-u06': { entries: ['ch09-mittag-leffler'] },
    'ch09-u07': { entries: ['ch09-gamma-product'] }
  },
  ch08: {
    'ch08-u01': { entries: ['ch08-conformal-def'] },
    'ch08-u02': { entries: ['ch08-mobius-crossratio'] },
    'ch08-u03': { entries: ['ch08-mobius-group'] },
    'ch08-u04': { entries: ['ch08-riemann-map'] },
    'ch08-u05': { entries: ['ch08-schwarz-reflection'] },
    'ch08-u06': { entries: ['ch08-sc-formula'] },
    'ch08-u07': { entries: ['ch08-harmonic-conformal', 'ch08-poisson-dirichlet'] }
  },
  ch07: {
    'ch07-u01': { entries: ['ch07-gamma-def', 'ch07-gamma-basic'] },
    'ch07-u02': { entries: ['ch07-gamma-funeq'] },
    'ch07-u03': { entries: ['ch07-beta-gamma'] },
    'ch07-u04': { entries: ['ch07-zeta-def'] },
    'ch07-u05': { entries: ['ch07-zeta-ext'] },
    'ch07-u06': { entries: ['ch07-zeta-funeq', 'ch07-zeta-special'] },
    'ch07-u07': { entries: ['ch07-zeta-zeros'] }
  },
  ch10: {
    'ch10-u01': { entries: ['ch10-fourier-def'] },
    'ch10-u02': { entries: ['ch10-fourier-inversion'] },
    'ch10-u03': { entries: ['ch10-paley-wiener'] },
    'ch10-u04': { entries: ['ch10-poisson-summation'] },
    'ch10-u05': { entries: ['ch10-theta-modular', 'ch10-zeta-funeq'] },
    'ch10-u06': { entries: ['ch10-heat-equation'] }
  },
  ch11: {
    'ch11-u01': { entries: ['ch11-asymptotic-notation'] },
    'ch11-u02': { entries: ['ch11-laplace', 'ch11-gaussian-integral'] },
    'ch11-u03': { entries: ['ch11-stirling'] },
    'ch11-u04': { entries: ['ch11-bessel'] },
    'ch11-u05': { entries: ['ch11-airy'] },
    'ch11-u06': { entries: ['ch11-hardy-ramanujan'] }
  },
  ch12: {
    'ch12-u01': { entries: ['ch12-elliptic-def'] },
    'ch12-u02': { entries: ['ch12-liouville'] },
    'ch12-u03': { entries: ['ch12-weierstrass-periodic'] },
    'ch12-u04': { entries: ['ch12-weierstrass-ode'] },
    'ch12-u05': { entries: ['ch12-weierstrass-analytic'] },
    'ch12-u06': { entries: ['ch12-addition', 'ch12-eisenstein'] }
  },
  ch13: {
    'ch13-u01': { entries: ['ch13-theta-def'] },
    'ch13-u02': { entries: ['ch13-theta-periodic', 'ch13-theta-transform'] },
    'ch13-u03': { entries: ['ch13-theta-product'] },
    'ch13-u04': { entries: ['ch13-theta-generating'] },
    'ch13-u05': { entries: ['ch13-theta-four-squares'] },
    'ch13-u06': { entries: ['ch13-theta-physics'] }
  },
  appB: {
    'appB-u01': { entries: ['appb-simply-connected'] },
    'appB-u02': { entries: ['appb-winding'] },
    'appB-u03': { entries: ['appb-jordan'] },
    'appB-u04': { entries: ['appb-cauchy-general'] },
    'appB-u05': { entries: ['appb-residue-jordan'] }
  }
};

/* ---------- 学习任务摘要 ---------- */
const SUMMARY = {
  ch00: '建立「命题即类型、证明即项」的基本直觉，并掌握复数恒等式的四种基本战术。',
  ch01: '掌握复数与复平面的代数结构、共轭与模的运算律，以及复平面的拓扑基础。',
  ch02: '从复极限与复导数出发，导出 Cauchy–Riemann 方程，掌握全纯性的判别与几何意义。',
  ch03: '掌握复积分的定义与基本性质，借 Goursat 定理建立 Cauchy 积分定理与原函数理论。',
  ch04: '以 Cauchy 积分公式为核心，推出 Liouville 定理、代数基本定理、最大模原理与 Morera 定理。',
  ch05: '掌握幂级数的收敛与解析性、Taylor 与 Laurent 展开，以及孤立奇点的分类。',
  ch06: '掌握留数的定义与计算、辐角原理与 Rouché 定理，并用留数计算各类实积分。',
  ch09: '从 Laurent 展开出发，说明零点的分布与增长，用 Weierstrass 初等因子与 Mittag–Leffler 主部构造整函数与亚纯函数。',
  ch08: '从保角映射的几何性质出发，建立交比这一完全不变量与 Schwarz 反射原理，最后落到调和性与 Poisson 公式。',
  ch07: '从 Gamma 函数的积分定义出发，建立函数方程、反射公式与 Beta 关系，再经由 Zeta 的级数表示、解析延拓与函数方程，最终落到零点与素数分布。',
  ch10: '从 Fourier 变换的定义出发，建立 Riemann–Lebesgue 引理与反演公式，借 Poisson 求和公式进入求和与模变换，最终落到 Zeta 函数方程与热方程的复分析解法。',
  ch11: '从渐近记号出发，经 Laplace 方法与 Stirling 公式建立「主项加余项」的分析框架，再经 Bessel 与 Airy 展示复驻点与转折点的威力，最后以分拆函数的渐近说明生成函数的算术内容。',
  ch12: '从双周期函数与周期格出发，建立椭圆函数版 Liouville 定理与零点极点配平原理，再以 Weierstrass ℘ 函数为载体给出周期奇偶性、代数微分方程、解析性与加法定理，最终落到椭圆积分反演与 Eisenstein 级数的模性质。',
  ch13: '从 Jacobi theta 函数的定义与收敛性出发，建立周期性与模变换律，再经乘积公式与 Jacobi 恒等式获得代数核心，最后用生成函数导出二平方和与四平方和的表示数公式，并说明其在环面热核与配分函数中的物理角色。',
  appB: '作为第 3、4 章的理论补注，系统给出单连通性的等价刻画、绕数的整数性与留数统一、Jordan 曲线定理的结构，以及 Cauchy 定理的一般形式与留数定理的统一图景。'
};

/* ---------- 层分配规则 ---------- */
const CONCEPTUAL = new Set(['conceptual', 'conceptual-distinction', 'library-bridge', 'direct-inference',
  'reference', '引用', 'definition', 'statement-only', 'identity']);
const EXPRESSION = new Set(['computation', 'algebraic-identity', 'inequality-derivation', 'estimate',
  '计算', 'algebraic-manipulation', 'rewrite', 'contradiction', 'exact', 'construction', '构造']);

/* 每层可交付性：L3 需题库挖空位（有题库条目必带挖空位）；L1/L2 需对应填空槽或 L2 判定口径；
 * 无题库的步骤只能出纸笔层自检题。 */
function supportOf(step, q) {
  const bl = new Set((q?.blanks || []).map(b => b.layer));
  return {
    L1: !q || bl.has('L1'),
    L2: !q || bl.has('L2') || !!q.l2check,
    L3: !!q
  };
}

/* 任务标题：由步骤的学习者意图派生（intent 本身即学习者文案，TaskCard 现有标题同源）。
 * 截断到首句，长度封顶；intent 缺失时回落到中文条目名。 */
function titleOf(intent, entryName) {
  let t = stripLibNames(intent || '');
  t = t.split(/[。；]/)[0].trim();
  if (t.length > 36) t = t.slice(0, 35).trim() + '…';
  if (t.length < 4 && /[一-鿿]/.test(String(entryName || ''))) t = String(entryName);
  return t || String(entryName || '学习任务');
}

/* 目标混合比例（略高于登记下限，为下限留余量）；最低比例为硬约束 */
const TARGET = { L1: 0.30, L2: 0.30, L3: 0.40 };
const MIN = { L1: 0.20, L2: 0.20, L3: 0.20 };

function assignLayers(tasks) {
  const N = tasks.length;

  /* 可交付层：至少有一个步骤能承载该层。不可交付层的配额为 0（例：某章题库全为战术选择型，无表述层）。 */
  const caps = { L1: 0, L2: 0, L3: 0 };
  for (const t of tasks) for (const l of ['L1', 'L2', 'L3']) if (t.support[l]) caps[l]++;
  let deliverable = ['L1', 'L2', 'L3'].filter(l => caps[l] > 0);

  /* 某层的可承载步骤太少时，该层不进入本章的混合口径（避免把 1 条任务算成 100%） */
  deliverable = deliverable.filter(l => caps[l] >= Math.max(1, Math.ceil(N * MIN[l] / 2)));

  /* 1) 最低配额 */
  const quota = { L1: 0, L2: 0, L3: 0 };
  for (const l of deliverable) quota[l] = Math.min(caps[l], Math.ceil(N * MIN[l]));
  /* 2) 余量按目标比例分配，尊重可交付上限 */
  let rest = N - deliverable.reduce((a, l) => a + quota[l], 0);
  let guard = 0;
  while (rest > 0 && guard++ < 1000) {
    const wsum = deliverable.reduce((a, l) => a + (TARGET[l] ?? 0), 0) || 1;
    const l = deliverable
      .filter(x => quota[x] < caps[x])
      .sort((a, b) => (quota[a] / TARGET[a]) - (quota[b] / TARGET[b]) || quota[a] - quota[b])[0];
    if (!l) break;
    quota[l]++; rest--;
    void wsum;
  }
  /* 3) 兜底：余量仍有余时，任意可交付且未超上限的层 */
  guard = 0;
  while (rest > 0 && guard++ < 1000) {
    const l = deliverable.find(x => quota[x] < caps[x]);
    if (!l) break;
    quota[l]++; rest--;
  }

  const used = { L1: 0, L2: 0, L3: 0 };
  for (const t of tasks) {
    const pref = CONCEPTUAL.has(t.kind) ? ['L1', 'L2', 'L3']
      : EXPRESSION.has(t.kind) ? ['L2', 'L1', 'L3']
        : ['L3', 'L2', 'L1'];
    const pick = pref.find(l => t.support[l] && used[l] < quota[l])
      ?? pref.find(l => t.support[l])
      ?? 'L1';
    t.layer = pick;
    used[pick]++;
  }

  /* 修正轮：从超额层挪一个步骤到欠缺层 */
  for (let g = 0; g < 500; g++) {
    const over = ['L1', 'L2', 'L3'].find(l => used[l] > quota[l]);
    if (!over) break;
    const under = ['L1', 'L2', 'L3'].find(l => used[l] < quota[l]);
    if (!under) break;
    const cands = tasks.filter(t => t.layer === over && t.support[under]);
    if (!cands.length) break;
    cands[0].layer = under;
    used[over]--; used[under]++;
  }
  return { quota, used, caps, deliverable };
}

/* ---------- 主流程 ---------- */
const chs = Object.keys(BINDING);
fs.mkdirSync(OUT, { recursive: true });

const report = [];
for (const ch of chs) {
  const ir = yaml.load(fs.readFileSync(path.join(IR, `${ch}.yaml`), 'utf8'));
  const qbF = path.join(QB, `${ch}.yaml`);
  const qb = fs.existsSync(qbF) ? yaml.load(fs.readFileSync(qbF, 'utf8')) : { steps: [] };
  const qbMap = new Map((qb.steps || []).map(s => [s.stepId, s]));
  const idxPath = path.join(UNITS, ch, 'index.yaml');
  const idxText = fs.readFileSync(idxPath, 'utf8');
  const idx = yaml.load(idxText);

  /* 1) 回填 entryRefs / conceptual：以单元块为单位重写（幂等：先清除该块内已有的 conceptual 行） */
  const eol = idxText.includes('\r\n') ? '\r\n' : '\n';   /* 保留原文件换行符 */
  let outLines = idxText.split(/\r?\n/);
  const unitById = new Map(idx.units.map(u => [u.unitId, u]));
  for (const [unitId, spec] of Object.entries(BINDING[ch])) {
    const u = unitById.get(unitId);
    if (!u) throw new Error(`${ch}: 未知单元 ${unitId}`);
    /* 定位该单元块：自 `- unitId: X` 起，至下一个 `- unitId:` 或文末 */
    const start = outLines.findIndex(l => l.trim() === `- unitId: ${unitId}`);
    if (start < 0) throw new Error(`${ch}: 未找到单元块 ${unitId}`);
    let end = outLines.length;
    for (let i = start + 1; i < outLines.length; i++) {
      if (/^\s*-\s+unitId:/.test(outLines[i])) { end = i; break; }
    }
    const block = outLines.slice(start, end);
    const refIdx = block.findIndex(l => l.trim().startsWith('entryRefs:'));
    if (refIdx < 0) throw new Error(`${ch}: 单元块 ${unitId} 内未找到 entryRefs 行`);
    const indent = block[refIdx].match(/^\s*/)[0];
    /* 清除该块内已有的 conceptual 行（保证重跑幂等） */
    for (let i = block.length - 1; i >= 0; i--) {
      if (block[i].trim().startsWith('conceptual:')) block.splice(i, 1);
      if (i === refIdx) break;
    }
    const refIdx2 = block.findIndex(l => l.trim().startsWith('entryRefs:'));
    block[refIdx2] = `${indent}entryRefs: ${spec.entries.length ? `[${spec.entries.join(', ')}]` : '[]'}`;
    if (spec.conceptual) block.splice(refIdx2 + 1, 0, `${indent}conceptual: true`);
    outLines.splice(start, end - start, ...block);
    u.entryRefs = spec.entries;
    if (spec.conceptual) u.conceptual = true;
  }
  fs.writeFileSync(idxPath, outLines.join(eol), 'utf8');

  /* 2) 条目 → 归属单元（首个列出该条目的单元为其"主讲单元"） */
  const homeOf = new Map();
  for (const u of idx.units) {
    for (const e of u.entryRefs || []) if (!homeOf.has(e)) homeOf.set(e, u.unitId);
  }

  /* 3) 编排证明任务：按单元序 → 条目序 → 步骤序 */
  const taskList = [];
  const used = new Set();
  for (const u of idx.units) {
    for (const t of ir.theorems || []) {
      if (!(u.entryRefs || []).includes(t.id)) continue;
      const formal = (t.steps || []).filter(s => !s.role);
      formal.forEach((s, i) => {
        if (used.has(s.id)) return;
        used.add(s.id);
        const q = qbMap.get(s.id);
        const task = {
          order: 0,
          stepId: s.id,
          entryId: t.id,
          unitId: homeOf.get(t.id) || u.unitId,
          kind: s.kind,
          support: supportOf(s, q),
          title: titleOf(s.intent, t.name),
          difficulty: s.difficulty ?? t.difficulty ?? 1
        };
        if (!q) task.noQuiz = true;
        taskList.push(task);
      });
    }
  }
  const mixInfo = assignLayers(taskList);
  taskList.forEach((t, i) => { t.order = i + 1; delete t.kind; delete t.support; });

  /* 4) 落盘章节任务清单 */
  const doc = {
    chapterKey: ch,
    title: ir.title,
    studyTask: {
      taskId: `${ch}-study`,
      title: '本章教材精读',
      summary: SUMMARY[ch],
      unitIds: idx.units.map(u => u.unitId)
    },
    proofTasks: taskList
  };
  const header = `# Channel 3 · 章节任务清单 · ${ch}　${ir.title}\n#\n# 本文件是本章「一个学习任务 + 若干证明任务」的唯一事实源。\n# 字段与校验规则见 00_生产规范/章节任务清单规范.md。\n# proofTasks[].stepId 必须命中 proof-ir，entryId 必须命中 proof-ir 条目，unitId 必须命中教材单元索引。\n\n`;
  fs.writeFileSync(path.join(OUT, `${ch}.yaml`),
    (header + yaml.dump(doc, { lineWidth: 120, noRefs: true, quotingType: '"' })).split('\n').join('\r\n'), 'utf8');

  /* 5) 统计 */
  const mix = { L1: 0, L2: 0, L3: 0 };
  for (const t of taskList) mix[t.layer]++;
  const noQ = taskList.filter(t => t.noQuiz).length;
  const noEntry = (ir.theorems || []).filter(t => !homeOf.has(t.id)).map(t => t.id);
  const share = { L1: mix.L1 / taskList.length, L2: mix.L2 / taskList.length, L3: mix.L3 / taskList.length };
  const MIN = { L1: 0.20, L2: 0.20, L3: 0.20 };
  /* 混合比例在该章「可交付的层」上核验；不可交付的层不得出现任务 */
  const mixOk = mixInfo.deliverable.every(l => share[l] >= MIN[l] - 1e-9)
    && ['L1', 'L2', 'L3'].every(l => mixInfo.deliverable.includes(l) || mix[l] === 0);
  report.push({ ch, units: idx.units.length, tasks: taskList.length, mix, share, mixOk, noQuizTasks: noQ, unboundEntries: noEntry, caps: mixInfo.caps, deliverable: mixInfo.deliverable });
}

console.log('章  单元  任务   L1  L2  L3   无题  混合  可交付层  步骤上限(L1/L2/L3)  未绑定条目');
for (const r of report) {
  console.log(`${r.ch}  ${String(r.units).padStart(3)}  ${String(r.tasks).padStart(4)}  ${String(r.mix.L1).padStart(3)} ${String(r.mix.L2).padStart(3)} ${String(r.mix.L3).padStart(3)}   ${String(r.noQuizTasks).padStart(3)}  ${r.mixOk ? '达标' : '未达标'}  ${r.deliverable.join('/').padEnd(9)}  ${r.caps.L1}/${r.caps.L2}/${r.caps.L3}   ${r.unboundEntries.join(',') || '-'}`);
}
const tot = report.reduce((a, r) => a + r.tasks, 0);
const tm = report.reduce((a, r) => ({ L1: a.L1 + r.mix.L1, L2: a.L2 + r.mix.L2, L3: a.L3 + r.mix.L3 }), { L1: 0, L2: 0, L3: 0 });
console.log(`\n合计任务=${tot}  L1=${tm.L1}(${Math.round(tm.L1 / tot * 100)}%)  L2=${tm.L2}(${Math.round(tm.L2 / tot * 100)}%)  L3=${tm.L3}(${Math.round(tm.L3 / tot * 100)}%)`);
