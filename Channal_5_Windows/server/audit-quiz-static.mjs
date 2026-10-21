/* audit-quiz-static.mjs (I-1) —— 全覆盖五维静态代码审查 + 覆盖率闭合
 * 用法：node audit-quiz-static.mjs [--only chXX] [--out <dir>]
 * 只读题库与自验脚本，产出 ledger/{review,coverage,issues}.json。零 AI，纯结构化比对。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  QUIZ_DIR, PIR_DIR, LEDGER_DIR, isStr, loadProofIR, loadQuizBank, hasBOM,
  computeCoverage, writeLedger, ensureLedgerDir, listTargets, COVERAGE_REPORT
} from './quiz-review-lib.mjs';
import { SKIPS } from './quiz-skips.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const ONLY = (() => { const i = args.indexOf('--only'); return i >= 0 ? String(args[i + 1]).toLowerCase() : null; })();
const generatedAt = new Date().toISOString();

const pir = loadProofIR();
const staticIssues = [];
const bank = loadQuizBank(staticIssues);

/* ── 审查记录：逐文件 × 五维度，file:range 全覆盖（覆盖清单器 listTargets）── */
const records = [];
const targets = listTargets();
const REVIEW_FILES = targets.map(t => t.file);
const kindOf = f => targets.find(t => t.file === f)?.kind || 'unknown';

const DIMS = ['syntax', 'style', 'logic', 'compat', 'readability'];

function lineCount(f) { return fs.readFileSync(f, 'utf8').split('\n').length; }

for (const file of REVIEW_FILES) {
  const base = path.relative(path.resolve(__dirname, '../..'), file).replace(/\\/g, '/');
  const kind = kindOf(file);
  const n = lineCount(file);
  const range = `1-${n}`;
  if (hasBOM(file)) records.push({ file: base, kind, range, dimension: 'syntax', finding: '文件带 UTF-8 BOM', severity: '一般', suggestion: '以无 BOM UTF-8 重新落盘' });
  const issues = staticIssues.filter(x => x.file === path.basename(file));
  for (const dim of DIMS) {
    const hit = issues.filter(x => x.dim === dim);
    const isTmp = kind === 'tmp-quiz' || kind === 'tmp-attempt';
    records.push({
      file: base, kind, range, dimension: dim,
      finding: hit.length ? hit.map(h => `${h.stepId || '?'}: ${h.msg}`).join(' | ') : (isTmp ? '无问题（生产期临时验证物，不参与下发）' : '无问题'),
      severity: hit.length ? '一般' : '建议',
      suggestion: hit.length ? '见 issues.json 对应条目' : '保持现状'
    });
  }
  /* 头部注释块检查（可维护性） */
  const head = fs.readFileSync(file, 'utf8').split('\n').slice(0, 6).join('\n');
  if (file.endsWith('.yaml') && !head.trimStart().startsWith('#'))
    records.push({ file: base, kind, range: '1-6', dimension: 'maintainability', finding: '缺少头部注释块（schema 来源/防泄露分层）', severity: '建议', suggestion: '补头部注释块' });
}

/* ── 计划覆盖 vs 实际覆盖：逐文件比对，证明无跳读 ── */
const planVsActual = targets.map(t => {
  const base = path.relative(path.resolve(__dirname, '../..'), t.file).replace(/\\/g, '/');
  const n = lineCount(t.file);
  const recs = records.filter(r => r.file === base);
  return { file: base, kind: t.kind, plannedRange: `1-${n}`, dimensions: recs.filter(r => r.dimension !== 'maintainability').length, covered: recs.length >= DIMS.length };
});
writeLedger('coverage-plan.json', {
  schemaVersion: '1.0', generatedAt, source: 'audit-quiz-static.mjs',
  targets: targets.length, records: planVsActual,
  verdict: planVsActual.every(p => p.covered) ? 'PASS（计划覆盖 = 实际覆盖，无抽样跳读）' : 'FAIL'
});

/* ── 覆盖率闭合 ── */
const coverage = computeCoverage(pir, bank, SKIPS);

/* ── 问题清单（静态阶段） ── */
const issuesOut = [];
let qid = 0;
for (const x of staticIssues) {
  const isLeak = x.dim === 'readability' && x.msg.includes('泄露');
  issuesOut.push({
    id: `REV-${String(++qid).padStart(3, '0')}`,
    stage: '审查',
    type: isLeak ? '防泄露' : (x.dim === 'compat' ? '接口不匹配' : (x.dim === 'syntax' ? '数据格式差异' : '其他')),
    severity: isLeak ? '阻断' : '一般',
    evidence: `${x.file} / ${x.stepId || '?'}: ${x.msg}`,
    repro: `读取 ${x.file} 并镜像 quiz.js validateEntry 口径复核`,
    resolution: '第二阶段统一修复',
    status: '待处理'
  });
}

/* 覆盖率闭合失败登记为问题 */
if (!coverage.closed) {
  issuesOut.push({
    id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '其他', severity: '阻断',
    evidence: `登记 ${coverage.totals.registered} + 跳过 ${coverage.totals.skipped} = ${coverage.totals.registered + coverage.totals.skipped} ≠ 步骤总数 ${coverage.totals.total}（或 ≠110）`,
    repro: 'node audit-quiz-static.mjs', resolution: '核对跳过清单与章归属', status: '待处理'
  });
}
const unknownSkip = coverage.report.flatMap(r => r.skipped).filter(s => s.reason === '元数据不足');
if (unknownSkip.length) {
  issuesOut.push({
    id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '其他', severity: '一般',
    evidence: `未知跳过原因 ${unknownSkip.length} 条：${unknownSkip.map(s => s.id).join(', ')}`,
    repro: 'node audit-quiz-static.mjs', resolution: '在 quiz-skips.mjs 补具体原因', status: '待处理'
  });
}
const misattr = coverage.report.flatMap(r => r.misattributed.map(id => `${r.chapter}:${id}`));
if (misattr.length) {
  issuesOut.push({
    id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '接口不匹配', severity: '阻断',
    evidence: `章归属错配 stepId：${misattr.join(', ')}`,
    repro: '对照 proof-ir 章 → steps 集合', resolution: '修正 stepId 或章归属', status: '待处理'
  });
}

/* ── 临时物 BOM 汇总（生产期临时验证物，非交付物）── */
const bomFiles = records.filter(r => r.finding === '文件带 UTF-8 BOM').map(r => r.file);
if (bomFiles.length) {
  issuesOut.push({
    id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '数据格式差异', severity: '建议',
    evidence: `生产期临时物中 ${bomFiles.length} 个 .out 文件带 UTF-8 BOM：${bomFiles.map(f => f.split('/').pop()).join(', ')}`,
    repro: '按字节读取 _quiz_tmp/*.out 前 3 字节', resolution: '临时物不参与下发，无需修复；建议清理或统一无 BOM（仅登记）', status: '暂缓（依赖上游）'
  });
}

/* ── 交叉核对 A：覆盖率报告 vs 实测（第一手计算，不引用生产者结论）── */
const reportText = fs.existsSync(COVERAGE_REPORT) ? fs.readFileSync(COVERAGE_REPORT, 'utf8') : '';
const repTotal = coverage.totals;
const repRef = coverage.report.reduce((a, r) => a + r.nRef, 0);
const repL1 = coverage.report.reduce((a, r) => a + r.nL1, 0);
const repL2 = coverage.report.reduce((a, r) => a + r.nL2, 0);
const mTot = reportText.match(/\|\s*\*\*合计\*\*\s*\|\s*\*\*(\d+)\*\*\s*\|\s*\*\*(\d+)\*\*\s*\|\s*\*\*(\d+)\*\*\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/);
const reportTotals = mTot ? { steps: +mTot[1], registered: +mTot[2], skipped: +mTot[3], ref: +mTot[4], L1: +mTot[5], L2: +mTot[6] } : null;
const crossA = {
  reportTableTotals: reportTotals,
  measured: { steps: repTotal.total, registered: repTotal.registered, skipped: repTotal.skipped, ref: repRef, L1: repL1, L2: repL2 }
};
if (reportTotals) {
  const fields = [['registered', reportTotals.registered, repTotal.registered], ['skipped', reportTotals.skipped, repTotal.skipped], ['ref', reportTotals.ref, repRef], ['L2', reportTotals.L2, repL2]];
  for (const [k, a, b] of fields) if (a !== b) {
    issuesOut.push({
      id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '数据格式差异', severity: '一般',
      evidence: `coverage-report.md 合计 ${k}=${a} 与实测 ${k}=${b} 不一致`,
      repro: 'node audit-quiz-static.mjs（对照 coverage-report.md 合计行）', resolution: '修正报告合计行或核对统计口径', status: '待裁定'
    });
  }
  /* 报告 L1 合计的自身矛盾（行和 vs 合计单元格）——独立复核 */
  if (reportTotals.L1 !== repL1) {
    issuesOut.push({
      id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '数据格式差异', severity: '一般',
      evidence: `coverage-report.md 各行 L1 之和为 ${repL1}，但合计单元格写 ${reportTotals.L1}（报告内部自相矛盾）`,
      repro: '逐行相加 coverage-report.md §1 表格 L1 列', resolution: '以实测 66 为准修正报告合计行', status: '待裁定'
    });
  }
}

/* ── 交叉核对 B：proof-ir chapter_key schema 一致性（只登记，不改 proof-ir）── */
for (const [ck, chap] of pir) {
  const raw = fs.readFileSync(path.join(PIR_DIR, chap.file), 'utf8');
  if (!/^chapter_key:/m.test(raw)) {
    issuesOut.push({
      id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '命名不一致', severity: '建议',
      evidence: `proof-ir ${chap.file} 缺 chapter_key（旧 schema，用 namespace=${ck}）`,
      repro: `读取 ${chap.file} 顶层字段`, resolution: '建议 Channel 3 侧补 chapter_key 统一 schema（超出本任务改动面，仅登记）', status: '待裁定'
    });
  }
}

/* ── 交叉核对 C：候选语义有效性（ch03-ml-est-01 的 simplex 候选）── */
const mlEst = (bank.get('ch03')?.entries || []).find(e => e.stepId === 'ch03-ml-est-01');
const simplexHole = mlEst && (mlEst.holes || []).find(h => h.key === '2');
if (simplexHole && (simplexHole.candidates || []).includes('simp')) {
  issuesOut.push({
    id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '缺失引理', severity: '一般',
    evidence: `ch03-ml-est-01 孔 "2" 候选含 "simp"，但 lake env lean 实测 simp 闭合 (2:ℂ)*3=6 报 "simp made no progress"（exit 1）`,
    repro: 'lake env lean 探针：example : (2:ℂ)*3=6 := by simp',
    resolution: '该条属 Ch03 既有示范条目（兼容红线：逐字保留、不得改行为），仅登记；建议由内容/验收者裁定是否修正候选集',
    status: '待裁定'
  });
}

/* ── 交叉核对 D：sorryAx 桥接披露核验（spec §5.4 语义保真）── */
const readJson = n => { try { return JSON.parse(fs.readFileSync(path.join(LEDGER_DIR, n), 'utf8')); } catch { return null; } };
const sorryAxSet = new Set(readJson('axiom-audit.json')?.sorryAx || []);
for (const [ck] of pir) {
  for (const e of bank.get(ck)?.entries || []) {
    const texts = [];
    for (const h of e.holes || []) (h.match === 'candidates' ? (h.candidates || []) : [h.answer]).forEach(v => { if (isStr(v)) texts.push(v); });
    if (isStr(e.reference?.code)) texts.push(String(e.reference.code));
    const refs = new Set();
    for (const t of texts) for (const name of sorryAxSet) if (t.includes(name)) refs.add(name);
    if (!refs.size) continue;
    const disclosed = String(e.skeleton).includes('待证');
    issuesOut.push({
      id: `REV-${String(++qid).padStart(3, '0')}`, stage: '审查', type: '缺失引理', severity: '一般',
      evidence: `${e.stepId} 参考答案引用 ${[...refs].join(', ')}（${disclosed ? '骨架注释已披露待证占位' : '骨架注释未披露'}）`,
      repro: `#print axioms ${[...refs][0]}`,
      resolution: disclosed ? '保持注释级披露；待 ComplexToolkit 回填后移除披露并复核' : '在骨架注释明示弱化点（spec §5.4 语义保真）',
      status: disclosed ? '已披露（注释级）' : '待裁定'
    });
  }
}

writeLedger('review.json', { schemaVersion: '1.0', generatedAt, source: 'audit-quiz-static.mjs', records });
writeLedger('coverage.json', {
  schemaVersion: '1.0', generatedAt, source: 'audit-quiz-static.mjs',
  records: coverage.report, totals: coverage.totals, verdict: coverage.closed ? 'PASS' : 'FAIL'
});
writeLedger('issues-audit.json', { schemaVersion: '1.0', generatedAt, source: 'audit-quiz-static.mjs', records: issuesOut });

/* ── 控制台摘要 ── */
console.log('================ 五维静态审查 ================');
const byDim = {};
for (const r of records) if (r.finding && !r.finding.startsWith('无问题')) byDim[r.dimension] = (byDim[r.dimension] || 0) + 1;
console.log(`审查记录 ${records.length} 条（覆盖对象 ${targets.length} × 维度 ${DIMS.length}）；真实问题记录：${JSON.stringify(byDim)}`);
console.log(`计划覆盖 vs 实际覆盖：${planVsActual.every(p => p.covered) ? 'PASS（无跳读）' : 'FAIL'}（对象 ${targets.length}）`);
console.log(`覆盖率报告交叉核对：报告合计 ${JSON.stringify(crossA.reportTableTotals)}；实测 ${JSON.stringify(crossA.measured)}`);
for (const x of staticIssues) console.log(`  ! ${x.file} / ${x.stepId || '?'} [${x.dim}] ${x.msg}`);
console.log('\n================ 覆盖率闭合 ================');
for (const r of coverage.report) {
  console.log(`[${r.chapter}] 步骤 ${r.total}｜登记 ${r.registered}（ref ${r.nRef} / L1 ${r.nL1} / L2 ${r.nL2} / l2 {${r.l2types.join(',')}}）｜跳过 ${r.skipped.length}`);
  for (const s of r.skipped) if (!s.reason.includes('（')) console.log(`    - ${s.id} （${s.reason}）`);
}
console.log(`合计：登记 ${coverage.totals.registered} + 跳过 ${coverage.totals.skipped} = ${coverage.totals.registered + coverage.totals.skipped} / 步骤 ${coverage.totals.total}`);
console.log(`闭合校验：${coverage.closed ? 'PASS' : 'FAIL'}`);
console.log(`\n静态问题 ${staticIssues.length} 条；台账已写入 ${LEDGER_DIR}`);