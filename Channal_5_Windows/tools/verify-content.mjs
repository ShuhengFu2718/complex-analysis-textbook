/* verify-content.mjs —— 内容核验（tasks §4.10）
 *
 * 结构核验：单元五部分齐备性、示例存在性、可视化质量门四项登记、逻辑单元与题库对齐。
 * 下限核验：以 v15-registry.json 的登记值为准，核验每章单元数 / 正文规模、逻辑题量、
 *           可视化条目数与覆盖对象。
 * 与净化门禁（verify-purity.mjs）并列独立、互不掩盖。
 *
 * 用法：node tools/verify-content.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
/* js-yaml 由 server 侧依赖提供（tools 目录无独立依赖；发行版内 server/node_modules 随包） */
const yaml = (await import(new URL(`file://${path.join(ROOT, 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs').replace(/\\/g, '/')}`).href)).default;

/* 内容根解析（默认行为与改造前一致）：
 *   1. C5_CONTENT_DIR 显式覆盖
 *   2. ROOT/../Channal_3_Content（仓库布局）
 *   3. ROOT/Channal_3_Content（发行版布局：安装根/tools → 安装根/Channal_3_Content）
 */
function resolveContentDir() {
  const candidates = [];
  if (process.env.C5_CONTENT_DIR) candidates.push(path.resolve(process.env.C5_CONTENT_DIR));
  candidates.push(path.resolve(ROOT, '../Channal_3_Content'));
  candidates.push(path.join(ROOT, 'Channal_3_Content'));
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, '01_教材正文'))) return c;
  }
  return candidates[0];
}
const CONTENT = resolveContentDir();
const UNITS_ROOT = path.join(CONTENT, '01_教材正文', '_units');
const VIZ_DIR = path.join(CONTENT, '06_可视化');
const BANK_DIR = path.join(CONTENT, '03_步骤元数据', 'logic-bank');
const IR_DIR = path.join(CONTENT, '03_步骤元数据', 'proof-ir');
const QB_DIR = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
const PLAN_DIR = path.join(CONTENT, '03_步骤元数据', 'chapter-tasks');

const REGISTRY = JSON.parse(fs.readFileSync(path.join(ROOT, 'v15-registry.json'), 'utf8'));

const PARTS = ['引入', '严格陈述', '讲解与推理', '示例', '要点小结'];
/* 可选段：存在即按对应分段呈现，缺失不记未达标（登记开启后转为强制） */
const EXERCISE_PART = '习题与练习';
/* 示例类型：正文以「例 N（类型：标题）」标注，三类须在章内齐备 */
const EXAMPLE_KINDS = [
  { key: 'computation', desc: '计算型', re: /例\s*\d+（[^）]*计算/ },
  { key: 'discrimination', desc: '概念辨析型', re: /例\s*\d+（[^）]*(辨析|概念)/ },
  { key: 'application', desc: '应用型', re: /例\s*\d+（[^）]*(应用|物理)/ }
];
const problems = [];
const report = { chapters: [], logic: [], viz: null, plans: [] };

/* ---- 教材单元结构 + 下限核验 ---- */
function checkChapter(dirName) {
  const dir = path.join(UNITS_ROOT, dirName);
  const idxFile = path.join(dir, 'index.yaml');
  if (!fs.existsSync(idxFile)) { problems.push(`${dirName}: 缺少 index.yaml`); return; }
  let idx;
  try { idx = yaml.load(fs.readFileSync(idxFile, 'utf8')); } catch (e) { problems.push(`${dirName}: index.yaml 解析失败 ${e.message}`); return; }
  const units = idx.units || [];
  const minUnits = REGISTRY.textbook?.minUnitsPerChapter ?? 1;
  if (units.length < minUnits) problems.push(`${dirName}: 单元数 ${units.length} < 登记下限 ${minUnits}`);

  let noExample = 0;
  const chapterKinds = new Set();
  for (const u of units) {
    const f = path.join(dir, `${u.unitId}.qmd`);
    if (!fs.existsSync(f)) { problems.push(`${dirName}: 缺少单元正文 ${u.unitId}.qmd`); continue; }
    const body = fs.readFileSync(f, 'utf8');
    const lines = body.split(/\r?\n/).length;
    const minLines = REGISTRY.textbook?.minBodyLinesPerUnit ?? 0;
    if (lines < minLines) problems.push(`${u.unitId}: 正文 ${lines} 行 < 登记下限 ${minLines}`);
    const missing = PARTS.filter(p => !new RegExp(`^##\\s+${p}\\s*$`, 'm').test(body));
    if (missing.length) problems.push(`${u.unitId}: 缺少五部分 [${missing.join('、')}]`);
    /* 示例：按编号去重计数；类型在章内累计 */
    const exNums = new Set([...body.matchAll(/例\s*(\d+)/g)].map(m => m[1]));
    const minEx = REGISTRY.textbook?.minExamplesPerUnit ?? 1;
    if (exNums.size < minEx) { noExample++; problems.push(`${u.unitId}: 示例数 ${exNums.size} < 登记下限 ${minEx}`); }
    for (const k of EXAMPLE_KINDS) if (k.re.test(body)) chapterKinds.add(k.key);
    /* 习题段：可选段，登记开启后转为强制 */
    if (REGISTRY.textbook?.requireExerciseSection
      && !new RegExp(`^##\\s+${EXERCISE_PART}\\s*$`, 'm').test(body)) {
      problems.push(`${u.unitId}: 缺少「${EXERCISE_PART}」段`);
    }
    if (!Array.isArray(u.objectives) || !u.objectives.length) problems.push(`${u.unitId}: 缺少学习目标`);
    /* v1.6：单元与知识点的绑定（概念型单元须显式标注 conceptual 豁免）
     * 仅对已接入编排层的章节生效——未接入的章节尚无条目可绑定。 */
    const minRefs = REGISTRY.textbook?.minEntryRefsPerUnit ?? 0;
    const inPipeline = fs.existsSync(path.join(PLAN_DIR, `${dirName}.yaml`));
    if (minRefs > 0 && inPipeline) {
      const refs = Array.isArray(u.entryRefs) ? u.entryRefs : [];
      if (!refs.length && u.conceptual !== true) {
        problems.push(`${u.unitId}: 未关联任何知识点，且未标注 conceptual 豁免`);
      }
      if (refs.length && u.conceptual === true) {
        problems.push(`${u.unitId}: 已关联知识点，不应再标注 conceptual 豁免`);
      }
    }
  }
  /* 章内示例类型须齐备（登记值 3 = 计算型 / 概念辨析型 / 应用型）
   * 逻辑入门段不采用「计算型/辨析型/应用型」标注，按登记豁免。 */
  const needKinds = REGISTRY.textbook?.requiredExampleKindsPerChapter ?? 0;
  const exemptSegs = new Set(REGISTRY.textbook?.exampleKindsExemptSegments || []);
  if (needKinds > 0 && !exemptSegs.has(idx.segment)) {
    const present = EXAMPLE_KINDS.filter(k => chapterKinds.has(k.key));
    if (present.length < needKinds) {
      const missing = EXAMPLE_KINDS.filter(k => !chapterKinds.has(k.key)).map(k => k.desc);
      problems.push(`${dirName}: 示例类型覆盖 ${present.length} < 登记下限 ${needKinds}（缺 ${missing.join('、')}）`);
    }
  }
  report.chapters.push({ chapterKey: dirName, units: units.length, noExample, kinds: [...chapterKinds] });
}

if (fs.existsSync(UNITS_ROOT)) {
  for (const name of fs.readdirSync(UNITS_ROOT).sort()) {
    if (fs.statSync(path.join(UNITS_ROOT, name)).isDirectory()) checkChapter(name);
  }
}

/* ---- v1.6 章节任务清单：交叉校验、层分布、题库覆盖率 ---- */

const ALLOWED_LAYERS = new Set(['L1', 'L2', 'L3']);
const LAYER_MIN = REGISTRY.chapterTask?.layerMixMin || { L1: 0.20, L2: 0.20, L3: 0.20 };
const COURSE_MIN = REGISTRY.chapterTask?.courseLayerMixMin || { L1: 0.30, L2: 0.20, L3: 0.15 };
const courseMix = { L1: 0, L2: 0, L3: 0 };
let courseTaskTotal = 0;

function loadYamlSafe(file, label) {
  try { return yaml.load(fs.readFileSync(file, 'utf8')); }
  catch (e) { problems.push(`${label}: 解析失败 ${e.message}`); return null; }
}

if (fs.existsSync(PLAN_DIR)) {
  for (const f of fs.readdirSync(PLAN_DIR).filter(x => x.endsWith('.yaml')).sort()) {
    const ch = path.basename(f, '.yaml');
    const plan = loadYamlSafe(path.join(PLAN_DIR, f), f);
    if (!plan) continue;
    const irFile = path.join(IR_DIR, `${ch}.yaml`);
    if (!fs.existsSync(irFile)) { problems.push(`${ch}: 缺少步骤元数据 ${ch}.yaml`); continue; }
    const ir = loadYamlSafe(irFile, `${ch}.yaml`) || {};
    const qbFile = path.join(QB_DIR, `${ch}.yaml`);
    const qb = fs.existsSync(qbFile) ? (loadYamlSafe(qbFile, `${ch}.yaml`) || {}) : {};
    const idxFile = path.join(UNITS_ROOT, ch, 'index.yaml');
    const idx = fs.existsSync(idxFile) ? (loadYamlSafe(idxFile, `${ch}/index.yaml`) || {}) : { units: [] };

    const unitIds = new Set((idx.units || []).map(u => u.unitId));
    const entryIds = new Set((ir.theorems || []).map(t => t.id));
    const stepOwner = new Map();
    const formalStepIds = new Set();
    let formalSteps = 0;
    for (const t of ir.theorems || []) {
      /* 阻塞条目（blocked_declaration_absent）没有 Lean 声明，题库无法为其挖空；
       * 覆盖率分母只计「已形式化」的步骤，阻塞步骤在章节任务清单里以 noQuiz 豁免登记。 */
      const blocked = t.generic_formal_status === 'blocked_declaration_absent';
      for (const s of t.steps || []) {
        stepOwner.set(s.id, t.id);
        if (!s.role && !blocked) { formalSteps++; formalStepIds.add(s.id); }
      }
    }
    const quizMap = new Map((qb.steps || []).map(s => [s.stepId, s]));

    /* 学习任务：恰好一条，且覆盖该章全部教材单元 */
    const st = plan.studyTask;
    if (!st || typeof st !== 'object') problems.push(`${ch}: 缺少学习任务`);
    else {
      if (!st.taskId) problems.push(`${ch}: 学习任务缺 taskId`);
      if (!st.title) problems.push(`${ch}: 学习任务缺 title`);
      if (!st.summary) problems.push(`${ch}: 学习任务缺 summary`);
      const list = Array.isArray(st.unitIds) ? st.unitIds : [];
      if (!list.length) problems.push(`${ch}: 学习任务缺 unitIds`);
      for (const id of list) if (!unitIds.has(id)) problems.push(`${ch}: 学习任务指向不存在的教材单元 ${id}`);
      for (const id of unitIds) if (!list.includes(id)) problems.push(`${ch}: 学习任务未覆盖教材单元 ${id}`);
    }

    /* 证明任务：数量区间 + 交叉校验 */
    const tasks = Array.isArray(plan.proofTasks) ? plan.proofTasks : [];
    const minT = REGISTRY.chapterTask?.minProofTasksPerChapter ?? 0;
    const maxT = REGISTRY.chapterTask?.maxProofTasksPerChapter ?? Infinity;
    if (tasks.length < minT) problems.push(`${ch}: 证明任务数 ${tasks.length} < 登记下限 ${minT}`);
    if (tasks.length > maxT) problems.push(`${ch}: 证明任务数 ${tasks.length} > 登记上限 ${maxT}`);

    const seenStep = new Set(), seenOrder = new Set();
    const mix = { L1: 0, L2: 0, L3: 0 };
    const support = { L1: false, L2: false, L3: false };
    let plannedQuizHit = 0;
    let plannedQuizHitInScope = 0;   /* 与分母同一总体的命中数（见下方注释） */
    for (const t of tasks) {
      if (!t || !stepOwner.has(t.stepId)) { problems.push(`${ch}: 证明任务指向不存在的步骤 ${t.stepId}`); continue; }
      if (seenStep.has(t.stepId)) { problems.push(`${ch}: 证明任务步骤重复 ${t.stepId}`); continue; }
      seenStep.add(t.stepId);
      /* v1.6.1 BE-3（A9）：difficulty 值域门禁——《章节任务清单规范》§1.1 字段表：
         proofTasks[].difficulty 必填｜整数｜1–5（ADJ-MA-01 口径修正，原 1–3 为 7 章时代口径）。
         越界（含缺失/非整数）即报红并指名步骤（qa-content-difficulty-gate / gate-injection 同口径）。 */
      if (!Number.isInteger(t.difficulty) || t.difficulty < 1 || t.difficulty > 5) {
        problems.push(`${ch}: 证明任务 difficulty 越界 ${t.stepId}=${JSON.stringify(t.difficulty)}（规范区间 1–5）`);
      }
      if (t.entryId && t.entryId !== stepOwner.get(t.stepId)) problems.push(`${ch}: 证明任务的知识点与步骤不匹配 ${t.stepId}`);
      if (t.entryId && !entryIds.has(t.entryId)) problems.push(`${ch}: 证明任务指向不存在的知识点 ${t.entryId}`);
      if (!unitIds.has(t.unitId)) problems.push(`${ch}: 证明任务指向不存在的教材单元 ${t.unitId}`);
      if (!ALLOWED_LAYERS.has(t.layer)) { problems.push(`${ch}: 证明任务教学层非法 ${t.stepId}`); continue; }
      if (seenOrder.has(t.order)) problems.push(`${ch}: 证明任务序号重复 ${t.order}`);
      seenOrder.add(t.order);
      if (!t.title) problems.push(`${ch}: 证明任务缺 title ${t.stepId}`);
      mix[t.layer]++;
      const q = quizMap.get(t.stepId);
      if (!q) {
        support.L1 = true; support.L2 = true;
        if (t.noQuiz !== true) problems.push(`${ch}: 无题库任务未标注豁免 ${t.stepId}`);
      } else {
        plannedQuizHit++;
        /* 覆盖率的分子必须与分母**同一总体**（QA-01-content-009）：
         * 分母只计「已形式化的正式步骤」，而分子原本把**折叠子步 / 阻塞步**上的带题库任务也算进去
         * （ch06 有 2 个：ch06-jordan-01、ch06-multivalued-01）⇒ 分子分母不同源，覆盖率被高报
         * （ch06 登记 90%，按分母总体实为 70%）。此处只把落在分母总体内的命中计入分子。 */
        if (formalStepIds.has(t.stepId)) plannedQuizHitInScope++;
        support.L3 = true;
        const bl = new Set((q.blanks || []).map(b => b.layer));
        if (bl.has('L1')) support.L1 = true;
        if (bl.has('L2') || q.l2check) support.L2 = true;
        if (t.noQuiz === true) problems.push(`${ch}: 有题库任务不应标注豁免 ${t.stepId}`);
      }
    }
    /* 序号连续 */
    const sortedOrders = [...seenOrder].sort((a, b) => a - b);
    if (sortedOrders.length && (sortedOrders[0] !== 1 || sortedOrders[sortedOrders.length - 1] !== sortedOrders.length)) {
      problems.push(`${ch}: 证明任务序号不连续`);
    }

    /* 层分布：可交付的层必须出现且占比达标；不可交付的层不得出现 */
    const N = tasks.length || 1;
    for (const l of ['L1', 'L2', 'L3']) {
      if (support[l]) {
        if (mix[l] === 0) problems.push(`${ch}: 可交付的 ${l} 层未出现在证明任务中`);
        else if (mix[l] / N < LAYER_MIN[l] - 1e-9) {
          problems.push(`${ch}: ${l} 层占比 ${(mix[l] / N * 100).toFixed(0)}% < 登记下限 ${(LAYER_MIN[l] * 100).toFixed(0)}%`);
        }
      } else if (mix[l] > 0) {
        problems.push(`${ch}: ${l} 层不可交付却出现了 ${mix[l]} 个任务`);
      }
    }

    /* 题库覆盖率（分母为该章已形式化的正式步骤；全章无形式化声明时本项不适用） */
    const cov = formalSteps ? plannedQuizHitInScope / formalSteps : 1;
    const minCov = REGISTRY.quizBank?.minQuizCoverageOfSteps ?? 0;
    if (cov < minCov - 1e-9) {
      problems.push(`${ch}: 题库覆盖率 ${(cov * 100).toFixed(0)}% < 登记下限 ${(minCov * 100).toFixed(0)}%`);
    }

    courseMix.L1 += mix.L1; courseMix.L2 += mix.L2; courseMix.L3 += mix.L3;
    courseTaskTotal += tasks.length;
    report.plans.push({ chapterKey: ch, tasks: tasks.length, mix, support, coverage: cov });
  }
}

/* 全课程层分布 */
if (courseTaskTotal > 0) {
  for (const l of ['L1', 'L2', 'L3']) {
    const s = courseMix[l] / courseTaskTotal;
    if (s < COURSE_MIN[l] - 1e-9) {
      problems.push(`全课程: ${l} 层占比 ${(s * 100).toFixed(0)}% < 登记下限 ${(COURSE_MIN[l] * 100).toFixed(0)}%`);
    }
  }
}

/* ---- 逻辑单元与题库对齐 ---- */
if (fs.existsSync(BANK_DIR)) {
  for (const f of fs.readdirSync(BANK_DIR).filter(x => x.endsWith('.yaml')).sort()) {
    let bank;
    try { bank = yaml.load(fs.readFileSync(path.join(BANK_DIR, f), 'utf8')); } catch (e) { problems.push(`${f}: 解析失败 ${e.message}`); continue; }
    const exs = bank.exercises || [];
    const minEx = REGISTRY.logicBank?.minExercisesPerUnit ?? 0;
    if (exs.length < minEx) problems.push(`${f}: 题量 ${exs.length} < 登记下限 ${minEx}`);
    const types = new Set(exs.map(e => e.type));
    const need = REGISTRY.logicBank?.requiredTypes || [];
    const missingTypes = need.filter(t => !types.has(t));
    if (missingTypes.length) problems.push(`${f}: 缺少题型 [${missingTypes.join('、')}]`);
    for (const e of exs) {
      if (e.gradable === false) continue;   // 自评题无需 answer / match
      if (e.answer === undefined || e.answer === null) problems.push(`${f}: 题 ${e.id} 缺少 answer`);
      if (!e.match) problems.push(`${f}: 题 ${e.id} 缺少 match`);
    }
    report.logic.push({ file: f, count: exs.length, types: [...types] });
  }
}

/* ---- 可视化质量门与覆盖 ---- */
const vizIdx = path.join(VIZ_DIR, 'index.yaml');
if (fs.existsSync(vizIdx)) {
  let list = [];
  try { const y = yaml.load(fs.readFileSync(vizIdx, 'utf8')); list = Array.isArray(y) ? y : (y.items || []); } catch (e) { problems.push(`可视化 index.yaml 解析失败 ${e.message}`); }
  const online = list.filter(it => it.caption && it.altText && it.gate && it.gate.mathCorrect && it.gate.labeled && it.gate.readable && it.gate.gainful);
  const minItems = REGISTRY.visualization?.minItems ?? 0;
  if (online.length < minItems) problems.push(`可视化上线条目 ${online.length} < 登记下限 ${minItems}`);
  for (const it of online) {
    if (!fs.existsSync(path.join(VIZ_DIR, it.asset))) problems.push(`可视化 ${it.vizId}: 图形资源缺失`);
    const svg = fs.existsSync(path.join(VIZ_DIR, it.asset)) ? fs.readFileSync(path.join(VIZ_DIR, it.asset), 'utf8') : '';
    if (/#[0-9a-fA-F]{3,6}\b/.test(svg) && !/var\(--viz-/.test(svg)) problems.push(`可视化 ${it.vizId}: 疑似写死色值`);
    if (/#[0-9a-fA-F]{3,6}\b/.test(svg)) problems.push(`可视化 ${it.vizId}: SVG 含写死十六进制色值`);
  }
  /* v1.6.1 BE-3（A9）：requiredCoverage 逐项覆盖门禁——登记的每个覆盖对象必须存在
     至少一条已过质量门的可视化条目，在 title/caption/altText/elementLabels/serves.note
     中同时含其全部特征词。判据与 tools/qa/lanes/content/qa-content-required-coverage.mjs
     / qa-content-gate-injection.mjs 逐字对齐（特征词表随脚本归档，两处同步维护）。 */
  const COVERAGE_TOKENS = {
    '复平面与复数的几何表示': ['复平面', '复数'],
    '复数四则运算的几何意义': ['复数', '几何'],
    '复映射的几何效果': ['复映射'],
    '围道与积分方向': ['围道', '方向'],
    '幂级数收敛圆盘': ['幂级数', '收敛'],
    'Laurent 环域': ['Laurent', '环域'],
    '留数与孤立奇点': ['留数', '孤立奇点'],
    '辐角原理': ['辐角'],
    '实积分围道': ['实积分', '围道'],
    '共形映射示例': ['共形']
  };
  const requiredCoverage = REGISTRY.visualization?.requiredCoverage || [];
  for (const topic of requiredCoverage) {
    const tokens = COVERAGE_TOKENS[topic] || [topic];
    const hit = online.find(v => {
      const txt = [v.title, v.caption, v.altText, v.serves?.note, ...(v.elementLabels || [])].filter(Boolean).join(' | ');
      return tokens.every(t => txt.includes(t));
    });
    if (!hit) {
      problems.push(`可视化: 登记覆盖对象「${topic}」无已过质量门的可视化覆盖（requiredCoverage 校验；特征词 ${tokens.join('+')}）`);
    }
  }
  report.viz = { total: list.length, online: online.length, requiredCoverage: requiredCoverage.length };
} else {
  problems.push('缺少可视化 index.yaml');
}

/* ---- 输出 ---- */
console.log('[content] 教材章：', report.chapters.map(c => `${c.chapterKey}(${c.units})`).join(' '));
console.log('[content] 逻辑题库：', report.logic.map(l => `${l.file}(${l.count})`).join(' '));
console.log('[content] 章节任务清单：', report.plans.map(p => `${p.chapterKey}(${p.tasks}任务 L${p.mix.L1}/L${p.mix.L2}/L${p.mix.L3} 题库${(p.coverage * 100).toFixed(0)}%)`).join(' '));
console.log('[content] 可视化：', JSON.stringify(report.viz));
if (problems.length) {
  console.error(`[content] 检出 ${problems.length} 项未达标：`);
  for (const p of problems.slice(0, 100)) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('[content] 通过：结构核验与下限核验全部达标');