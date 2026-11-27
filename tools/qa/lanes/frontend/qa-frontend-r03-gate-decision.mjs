/* qa-frontend-r03-gate-decision.mjs —— ★ F-01：四关卡步进器与锚点（浏览器级）+ 「接线还是删死代码」的可判定结论
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-01）：
 *   在**真实浏览器**里核对 gates.js 自述的关卡阶梯在 UI 上是否真实可达，并给出
 *   「该接线（补实现）还是该删死代码（废弃口径）」的**可判定**结论。
 *
 *   ① 逻辑段两关（阅读讲解 / 完成练习）：步进器存在、锚点存在且可跳转、状态正确；
 *   ② 知识点段四关（阅读讲解 / 理解检查 / 形式化关卡 / 要点小结）：
 *      步进器与三锚点（gate-read / gate-formal / gate-summary）在 DOM 中是否存在；
 *   ③ 产物侧交叉核对：三个锚点串是否出现在**已入库产物** web/dist 中
 *      （产物里没有 ⇒ 不是「渲染不出来」，是「已发布版本里根本没有这段代码」）；
 *   ④ **可判定裁决**（本脚本的核心增量，见下方「裁决规则」）：
 *      对 gates.js 的每个导出口径函数给出 (a) 已接线 / (b) 已废弃且自洽 / (c) 口径悬空
 *      三态判定，并据**当前版本规格**给出「接线 / 删死代码」的二择一结论。
 *
 *   裁决规则（机械可判定，逐条落证）：
 *     R1「要么接线、要么自洽废弃」：gates.js 的每个导出口径函数必须满足
 *          (a) 至少一个 import 点（该函数进入产物可达图）**或**
 *          (b) gates.js 文件头注释不再宣称该口径（口径与实现一致）。
 *          二者必居其一；皆不满足 ⇒ 口径悬空（头注释宣称四关、产物里却不存在）。
 *     R2「删死代码的前提」：只有当**当前版本规格**不再要求该口径时，才可删死代码。
 *          规格仍要求 ⇒ 结论只能是「接线」；删死代码须先改规格（连带改 gates.js 头注释）。
 *
 *   事实来源：
 *     · 规格：.codeartsdoer/specs/webapp_v1_6/tasks.md（当前版本，gates.js 的「保留 / 修订」口径）
 *             .codeartsdoer/specs/desktop_updater/ISSUES.md（四关阶梯的原始定义与验收条件）
 *     · 实现：Channal_5_Windows/web/src/gates.js（前端唯一口径源）
 *     · 产物：Channal_5_Windows/web/dist（已入库构建产物）
 *
 * 只读：只驱动浏览器访问泳道服务 + 读源码/规格/产物，不改任何产品文件。
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep } from './_browser.mjs';

const A = makeAsserter();

/* ---------------- 规格与实现的事实来源 ---------------- */
const GATES_SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'gates.js');
const SRC_ROOT = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
const SPEC_V16 = path.join(REPO, '.codeartsdoer', 'specs', 'webapp_v1_6', 'tasks.md');
const SPEC_ISSUES = path.join(REPO, '.codeartsdoer', 'specs', 'desktop_updater', 'ISSUES.md');

const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(REPO, f).replace(/\\/g, '/');
const walk = (dir, exts, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some(e => n.endsWith(e))) out.push(p);
  }
  return out;
};

/* ---------------- ① 规格口径（当前版本是否要求「保留既有知识点关卡口径」） ---------------- */
const specV16 = read(SPEC_V16);
const specIssues = read(SPEC_ISSUES);
/* 当前版本 tasks.md 中 gates.js 所在行 —— 「保留 / 修订 / 新增」口径的唯一出处 */
const gatesSpecLine = specV16.split(/\r?\n/).find(l => l.includes('gates.js')) || '';
/* 「保留既有知识点关卡口径」= 当前版本仍要求知识点段关卡口径存在 */
const specRetainsEntryGates = /保留既有知识点关卡口径/.test(gatesSpecLine);
/* 四关阶梯的原始定义与验收条件（ISSUES.md 问题2） */
const issuesGateLine = specIssues.split(/\r?\n/).find(l => l.includes('知识点段每 entry 四关')) || '';
const issuesAcceptLine = specIssues.split(/\r?\n/).find(l => l.includes('四关 Stepper')) || '';
const issuesRequiresFourGates = /知识点段每 entry 四关/.test(specIssues) && /三锚点齐全/.test(specIssues);
console.log(`[F-01] 当前规格 gates.js 口径行：${gatesSpecLine.trim().slice(0, 120)}`);
console.log(`[F-01] 规格要求保留知识点关卡口径 = ${specRetainsEntryGates}；四关原始定义存在 = ${issuesRequiresFourGates}`);

/* ---------------- ② 实现侧：gates.js 的导出口径函数 + import 点 + 头注释宣称 ---------------- */
const gatesSrc = read(GATES_SRC);
const gatesHeader = gatesSrc.slice(0, gatesSrc.indexOf('*/') + 2);   /* 文件头注释块 */
const exportedFns = [...gatesSrc.matchAll(/^export function ([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
console.log(`[F-01] gates.js 导出口径函数：${exportedFns.join(', ')}`);

/* import 点：web/src 中除 gates.js 自身以外，引用该函数名的文件 */
const importSites = {};
for (const f of walk(SRC_ROOT, ['.js', '.jsx'])) {
  if (path.resolve(f) === path.resolve(GATES_SRC)) continue;
  const src = read(f);
  for (const fn of exportedFns) {
    const re = new RegExp(`import\\s*\\{[^}]*\\b${fn}\\b[^}]*\\}\\s*from\\s*['"][^'"]*gates\\.js['"]`);
    if (re.test(src)) (importSites[fn] ||= []).push({ file: rel(f), line: src.split(/\r?\n/).findIndex(l => re.test(l)) + 1 });
  }
}

/* 头注释是否宣称该口径：按函数名与口径关键词判定 */
const HEADER_CLAIMS = {
  entryGates: { must: ['知识点段四关'], keywords: ['知识点段四关', '理解检查', '形式化关卡'] },
  logicUnitGates: { must: ['逻辑段两关'], keywords: ['逻辑段两关'] },
  chapterTaskGates: { must: ['章节级关卡'], keywords: ['章节级关卡'] }
};
const headerClaims = {};
for (const fn of exportedFns) {
  const spec = HEADER_CLAIMS[fn];
  headerClaims[fn] = spec
    ? { claimed: spec.must.every(k => gatesHeader.includes(k)), evidence: spec.keywords.filter(k => gatesHeader.includes(k)) }
    : { claimed: false, evidence: [] };
}

/* ---------------- ③ 产物侧：锚点串是否存在于已入库产物 ---------------- */
const bundle = walk(DIST, ['.js']).map(read).join('\n');
const ANCHORS = {
  entryGates: ['gate-read', 'gate-formal', 'gate-summary'],
  logicUnitGates: ['gate-read', 'gate-exercises'],
  chapterTaskGates: ['study-task', 'proof-tasks']
};
const anchorInBundle = {};
for (const [fn, list] of Object.entries(ANCHORS)) {
  anchorInBundle[fn] = Object.fromEntries(list.map(a => [a, bundle.includes(a)]));
}

/* ---------------- ④ 可判定裁决 ---------------- */
/* 某口径函数的三态：wired（已接线）/ retired（已废弃且自洽）/ dangling（口径悬空） */
const verdicts = {};
for (const fn of exportedFns) {
  const wired = (importSites[fn] || []).length > 0;
  const claimed = headerClaims[fn].claimed;
  const state = wired ? 'wired' : (!claimed ? 'retired' : 'dangling');
  /* R2：规格仍要求 ⇒ 结论只能是「接线」 */
  const specRequires = fn === 'entryGates'
    ? specRetainsEntryGates
    : (fn === 'logicUnitGates' ? true : true);   /* 逻辑段 / 章节级口径在当前版本仍在用 */
  const decision = state === 'dangling'
    ? (specRequires ? '接线' : '删死代码')
    : (state === 'wired' ? '保持现状' : '已废弃，无需动作');
  verdicts[fn] = {
    state, wired, headerClaimed: claimed, headerEvidence: headerClaims[fn].evidence,
    importSites: importSites[fn] || [], specRequires, decision,
    anchorsInBundle: anchorInBundle[fn] || {}
  };
  console.log(`[F-01] 口径函数 ${fn}：state=${state} import点=${(importSites[fn] || []).length} 头注释宣称=${claimed} 裁决=${decision}`);
}
const overallDecision = Object.entries(verdicts)
  .filter(([, v]) => v.state === 'dangling')
  .map(([k, v]) => `${k} → ${v.decision}`).join('；') || '无悬空口径';

/* ---------------- ⑤ 浏览器侧实测 ---------------- */
const ENTRY_GATES = [
  { key: 'read', label: '阅读讲解', anchor: 'gate-read' },
  { key: 'quiz', label: '理解检查', anchor: 'gate-formal' },
  { key: 'formal', label: '形式化关卡', anchor: 'gate-formal' },
  { key: 'summary', label: '要点小结', anchor: 'gate-summary' }
];
const LOGIC_GATES = [
  { key: 'read', label: '阅读讲解', anchor: 'gate-read' },
  { key: 'exercises', label: '完成练习', anchor: 'gate-exercises' }
];

const b = await launch({ width: 1440, height: 900 });
let logicDom = null, logicAfterRead = null, jumpResult = null, studyDom = null, practiceDom = null;
try {
  /* --- 逻辑段（零基础入门）--- */
  await b.navigate(BASE, 4000);
  await b.eval(() => {
    const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '零基础入门');
    let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
  });
  await sleep(4500);

  logicDom = await b.eval(() => ({
    url: location.href,
    gateIds: [...document.querySelectorAll('[id^=gate-]')].map(e => e.id),
    stepperCount: document.querySelectorAll('.MuiStepper-root').length,
    stepperLabels: [...document.querySelectorAll('.MuiStepLabel-label')].map(e => (e.textContent || '').trim()),
    stepStates: [...document.querySelectorAll('.MuiStep-root')].map(s => (s.className || '').includes('Mui-completed') ? 'completed' : 'todo')
  }));
  console.log(`[F-01] 逻辑段：锚点 ${JSON.stringify(logicDom.gateIds)}，步进器 ${logicDom.stepperCount} 个，标签 ${JSON.stringify(logicDom.stepperLabels)}`);

  /* 步进器点击 → 锚点可达 */
  jumpResult = await b.eval(() => {
    const t = [...document.querySelectorAll('.MuiStepButton-root')].find(x => (x.textContent || '').includes('阅读讲解'));
    if (!t) return { clicked: false };
    const before = document.getElementById('study-scroll')?.scrollTop;
    t.click();
    return { clicked: true, before };
  });
  await sleep(1200);
  jumpResult = { ...jumpResult, after: await b.eval(() => {
    const sc = document.getElementById('study-scroll');
    const el = document.getElementById('gate-read');
    const sr = sc?.getBoundingClientRect(), er = el?.getBoundingClientRect();
    return { scrollTop: Math.round(sc?.scrollTop || 0), anchorTop: er ? Math.round(er.top - (sr?.top || 0)) : null, anchorExists: !!el };
  }) };

  /* 确认阅读 → 步进器完成态 */
  await b.eval(() => {
    const btn = [...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('我已读完本单元讲解'));
    if (btn) btn.click();
  });
  await sleep(2500);
  logicAfterRead = await b.eval(() => ({
    stepStates: [...document.querySelectorAll('.MuiStep-root')].map(s => (s.className || '').includes('Mui-completed') ? 'completed' : 'todo'),
    readBtn: ([...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('已确认阅读') || (x.textContent || '').includes('我已读完本单元讲解'))?.textContent || '').trim()
  }));

  /* --- 知识点段（已有 Lean 基础 → 复分析学习阶段）--- */
  await b.eval(() => {
    const home = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title') || '').includes('返回课程首页'));
    if (home) home.click();
  });
  await sleep(2500);
  await b.eval(() => {
    const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '直接进入复分析学习阶段');
    let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
  });
  await sleep(4500);

  const snapView = () => ({
    url: location.href,
    gateIds: [...document.querySelectorAll('[id^=gate-]')].map(e => e.id),
    stepperCount: document.querySelectorAll('.MuiStepper-root').length,
    stepperLabels: [...document.querySelectorAll('.MuiStepLabel-label')].map(e => (e.textContent || '').trim()),
    hasGateRead: !!document.getElementById('gate-read'),
    hasGateFormal: !!document.getElementById('gate-formal'),
    hasGateSummary: !!document.getElementById('gate-summary'),
    hasStudyTask: !!document.getElementById('study-task'),
    hasProofTasks: !!document.getElementById('proof-tasks')
  });
  studyDom = await b.eval(snapView);
  console.log(`[F-01] 知识点段·教材视图：锚点 ${JSON.stringify(studyDom.gateIds)}，步进器 ${studyDom.stepperCount} 个`);

  await b.eval(() => {
    const btn = [...document.querySelectorAll('button')].find(x => /^练习/.test((x.textContent || '').trim()));
    if (btn) btn.click();
  });
  await sleep(2500);
  practiceDom = await b.eval(snapView);
  console.log(`[F-01] 知识点段·练习视图：锚点 ${JSON.stringify(practiceDom.gateIds)}，步进器 ${practiceDom.stepperCount} 个`);
} finally {
  b.close();
}

/* ---------------- 证据 ---------------- */
dumpEvidence('r03-frontend-gate-decision.json', {
  spec: {
    gatesSpecLine: gatesSpecLine.trim(),
    specRetainsEntryGates,
    issuesGateLine: issuesGateLine.trim().slice(0, 300),
    issuesAcceptLine: issuesAcceptLine.trim().slice(0, 300),
    issuesRequiresFourGates
  },
  implementation: {
    gatesFile: rel(GATES_SRC),
    gatesHeader: gatesHeader.trim(),
    exportedFns,
    importSites,
    headerClaims
  },
  bundle: { anchorInBundle },
  verdicts,
  overallDecision,
  browser: { logicDom, logicAfterRead, jumpResult, studyDom, practiceDom },
  entryGateSpec: ENTRY_GATES,
  logicGateSpec: LOGIC_GATES
});

/* ---------------- 断言 ---------------- */

/* ① 逻辑段两关：步进器 + 锚点存在且可跳转 + 状态正确（基线能力，不应退化） */
const logicAnchorIds = new Set(logicDom?.gateIds || []);
A.ok('逻辑段两关的步进器存在（阅读讲解 / 完成练习）',
  logicDom?.stepperCount >= 1 && LOGIC_GATES.every(g => (logicDom?.stepperLabels || []).includes(g.label)),
  `步进器 ${logicDom?.stepperCount} 个，标签 ${JSON.stringify(logicDom?.stepperLabels)}`);

A.ok('逻辑段两关的锚点在 DOM 中存在',
  LOGIC_GATES.every(g => logicAnchorIds.has(g.anchor)),
  `DOM 锚点 ${JSON.stringify(logicDom?.gateIds)}`);

A.ok('步进器点击后锚点可达（滚动到目标区块）',
  jumpResult?.clicked && jumpResult?.after?.anchorExists && Math.abs(jumpResult.after.anchorTop) < 200,
  `点击后 anchorTop=${jumpResult?.after?.anchorTop}`);

A.ok('确认阅读后步进器第一关标记为完成（状态正确）',
  logicAfterRead?.stepStates?.[0] === 'completed' && logicAfterRead?.readBtn?.includes('已确认阅读'),
  `步进器状态 ${JSON.stringify(logicAfterRead?.stepStates)}，按钮「${logicAfterRead?.readBtn}」`);

/* ② 知识点段四关：步进器与三锚点（教材视图 + 练习视图合并判定） */
const entryAnchorIds = new Set([...(studyDom?.gateIds || []), ...(practiceDom?.gateIds || [])]);
const entrySteppers = (studyDom?.stepperCount || 0) + (practiceDom?.stepperCount || 0);
A.ok('知识点段四关的步进器存在（阅读讲解/理解检查/形式化关卡/要点小结）',
  entrySteppers >= 1 && ENTRY_GATES.every(g => [...(studyDom?.stepperLabels || []), ...(practiceDom?.stepperLabels || [])].includes(g.label)),
  `教材视图步进器 ${studyDom?.stepperCount} 个（标签 ${JSON.stringify(studyDom?.stepperLabels)}）；练习视图步进器 ${practiceDom?.stepperCount} 个（标签 ${JSON.stringify(practiceDom?.stepperLabels)}）`);

A.ok('知识点段四关的锚点在 DOM 中存在（gate-read / gate-formal / gate-summary）',
  ENTRY_GATES.every(g => entryAnchorIds.has(g.anchor)),
  `DOM 锚点 ${JSON.stringify([...entryAnchorIds])}`);

/* ③ 产物侧：已入库产物中必须有这三个锚点串 */
const missingBundle = Object.entries(anchorInBundle.entryGates).filter(([, v]) => !v).map(([k]) => k);
A.ok('知识点段三锚点串全部出现在入库构建产物中（gate-read/gate-formal/gate-summary）', missingBundle.length === 0,
  `产物中缺失：${missingBundle.join(', ')}`);

/* ④ 可判定裁决 —— R1「要么接线、要么自洽废弃」 */
const dangling = Object.entries(verdicts).filter(([, v]) => v.state === 'dangling');
A.ok('R1：gates.js 每个导出口径函数要么已接线、要么头注释已自洽废弃（无口径悬空）', dangling.length === 0,
  dangling.map(([k, v]) => `${k}：import点=${v.importSites.length}、头注释仍宣称「${v.headerEvidence.join('/')}」`).join(' || '));

/* ⑤ 可判定裁决 —— R2 结论与规格一致（裁决本身可判定、且与证据自洽） */
const decisionConsistent = Object.entries(verdicts).every(([, v]) =>
  v.state !== 'dangling' || v.decision === (v.specRequires ? '接线' : '删死代码'));
A.ok('R2：悬空口径的裁决与当前版本规格一致（规格仍要求 ⇒ 只能接线，不得删死代码）', decisionConsistent,
  `裁决：${overallDecision}`);

/* ⑥ 裁决的证据链完整（round-06 预期翻转，QA-2 agent · release_v161 FE-5）：
 *    本断言登记于 round-03 缺陷态（entryGates 死代码、产物零锚点），其「产物缺失」前提
 *    已被 release_v161 的 FE-5 接线修复推翻 —— gate-formal / gate-summary 现已入库。
 *    翻转为「已接线」方向的证据链：规格要求 + 头注释宣称 + 产物锚点在场 三项同时成立。
 *    哨兵价值保留：若产物锚点重新缺失（接线被回退/被 tree-shake），本断言立刻转红。 */
const entryVerdict = verdicts.entryGates || {};
A.ok('裁决证据链完整（规格要求 + 头注释宣称 + 产物锚点在场 ⇒「接线」裁决成立且已落地）',
  !!(entryVerdict.specRequires && entryVerdict.headerClaimed && entryVerdict.anchorsInBundle
    && entryVerdict.anchorsInBundle['gate-formal'] === true && entryVerdict.anchorsInBundle['gate-summary'] === true),
  `specRequires=${entryVerdict.specRequires}、头注释宣称=${entryVerdict.headerClaimed}、产物 gate-formal=${entryVerdict.anchorsInBundle?.['gate-formal']}、产物 gate-summary=${entryVerdict.anchorsInBundle?.['gate-summary']}`);

console.log(`INFO 可判定裁决：${overallDecision}`);
console.log(`INFO 产物锚点命中：${JSON.stringify(anchorInBundle)}`);
console.log(`INFO 规格依据：${gatesSpecLine.trim().slice(0, 100)}`);

A.finish();
