/* qa-frontend-gate-anchors-browser.mjs —— F-04：浏览器级断言（四关卡步进器与锚点是否存在）
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「浏览器级断言：四关卡步进器与锚点是否存在」）：
 *   在**真实浏览器**里断言 gates.js 自述的关卡阶梯在 UI 上真实可达：
 *   ① 知识点段四关（阅读讲解 → 理解检查 → 形式化关卡 → 要点小结）的**步进器**存在，
 *      且四关**锚点**（gate-read / gate-formal / gate-summary 等）在 DOM 中真实存在；
 *   ② 步进器点击后**锚点可达**（滚动到对应区块）；
 *   ③ 关卡**状态正确**（完成态与已落库状态一致）。
 *
 *   参照物：web/src/gates.js 文件头（前端唯一口径源）自述：
 *     「知识点段四关：① 阅读讲解（确认类）→ ② 理解检查 → ③ 形式化关卡 → ④ 要点小结」
 *     「逻辑段两关：① 阅读讲解（确认类）→ ② 完成练习」
 *
 *   产物侧交叉核对：入库产物（web/dist）中是否存在这些锚点串
 *     —— 产物里没有 ⇒ 该关卡在已发布版本中根本不存在（不是「渲染不出来」，是「没有」）。
 *
 * 只读：只驱动浏览器访问泳道服务，不改任何产品文件；学习数据写在泳道隔离数据目录内。
 * 退出码：0 全部通过；1 存在失败项。
 */
import path from 'node:path';
import fs from 'node:fs';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep } from './_browser.mjs';

const A = makeAsserter();

/* gates.js 自述的关卡阶梯（唯一口径源）
 * v1.6.1 design FE-5：quiz 关不再与 formal 共用 gate-formal 锚点，改挂独立锚点 gate-quiz
 * （理解检查与形式化判卷同在练习视图的任务卡作答区，锚点分别落在任务卡清单与标题行）。 */
const ENTRY_GATES = [
  { key: 'read', label: '阅读讲解', anchor: 'gate-read' },
  { key: 'quiz', label: '理解检查', anchor: 'gate-quiz' },
  { key: 'formal', label: '形式化关卡', anchor: 'gate-formal' },
  { key: 'summary', label: '要点小结', anchor: 'gate-summary' }
];
const LOGIC_GATES = [
  { key: 'read', label: '阅读讲解', anchor: 'gate-read' },
  { key: 'exercises', label: '完成练习', anchor: 'gate-exercises' }
];

/* ---------------- 产物侧交叉核对 ---------------- */
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');
const walk = (dir, exts, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some(e => n.endsWith(e))) out.push(p);
  }
  return out;
};
const bundle = walk(DIST, ['.js']).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const anchorInBundle = {};
for (const g of [...ENTRY_GATES, ...LOGIC_GATES]) anchorInBundle[g.anchor] = bundle.includes(g.anchor);

/* ---------------- 浏览器侧 ---------------- */
const b = await launch({ width: 1440, height: 900 });
let entryDom = null, logicDom = null, logicAfterRead = null, jumpResult = null;
try {
  /* 起点屏 → 选「零基础入门」（逻辑段） */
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
    stepStates: [...document.querySelectorAll('.MuiStep-root')].map(s => (s.className || '').includes('Mui-completed') ? 'completed' : 'todo'),
    unitReader: !!document.getElementById('unit-reader')
  }));
  console.log(`[F-04] 逻辑段：锚点 ${JSON.stringify(logicDom.gateIds)}，步进器 ${logicDom.stepperCount} 个，标签 ${JSON.stringify(logicDom.stepperLabels)}`);

  /* 步进器点击 → 锚点可达 */
  jumpResult = await b.eval(() => {
    const lb = [...document.querySelectorAll('.MuiStepButton-root')];
    const t = lb.find(x => (x.textContent || '').includes('阅读讲解'));
    if (!t) return { clicked: false };
    const before = document.getElementById('study-scroll')?.scrollTop;
    t.click();
    return { clicked: true, before };
  });
  await sleep(1200);
  const afterJump = await b.eval(() => {
    const sc = document.getElementById('study-scroll');
    const el = document.getElementById('gate-read');
    const sr = sc?.getBoundingClientRect(), er = el?.getBoundingClientRect();
    return {
      scrollTop: Math.round(sc?.scrollTop || 0),
      anchorTop: er ? Math.round(er.top - (sr?.top || 0)) : null,
      anchorExists: !!el
    };
  });
  jumpResult = { ...jumpResult, after: afterJump };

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

  /* 知识点段：切到「已有 Lean 基础」起点（analysis 段，含知识点与证明任务） */
  await b.eval(() => {
    /* 顶栏「返回课程首页」→ 重回起点屏 */
    const home = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title') || '').includes('返回课程首页'));
    if (home) home.click();
  });
  await sleep(2500);
  await b.eval(() => {
    const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '直接进入复分析学习阶段');
    let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
  });
  await sleep(4500);
  /* 切到练习视图（知识点任务所在处） */
  await b.eval(() => {
    const btn = [...document.querySelectorAll('button')].find(x => /^练习/.test((x.textContent || '').trim()));
    if (btn) btn.click();
  });
  await sleep(2500);
  entryDom = await b.eval(() => ({
    url: location.href,
    gateIds: [...document.querySelectorAll('[id^=gate-]')].map(e => e.id),
    stepperCount: document.querySelectorAll('.MuiStepper-root').length,
    stepperLabels: [...document.querySelectorAll('.MuiStepLabel-label')].map(e => (e.textContent || '').trim()),
    hasGateFormal: !!document.getElementById('gate-formal'),
    hasGateSummary: !!document.getElementById('gate-summary'),
    hasGateRead: !!document.getElementById('gate-read')
  }));
  console.log(`[F-04] 知识点段：锚点 ${JSON.stringify(entryDom.gateIds)}，步进器 ${entryDom.stepperCount} 个，标签 ${JSON.stringify(entryDom.stepperLabels)}`);
} finally {
  b.close();
}

dumpEvidence('frontend-gate-anchors-browser.json', {
  entryGateSpec: ENTRY_GATES,
  logicGateSpec: LOGIC_GATES,
  anchorInBundle,
  logicDom, logicAfterRead, jumpResult, entryDom
});

/* ---------------- 断言 ---------------- */

/* ① 逻辑段两关：步进器 + 锚点存在 */
const logicAnchorIds = new Set(logicDom?.gateIds || []);
A.ok('逻辑段两关的步进器存在（阅读讲解 / 完成练习）',
  logicDom?.stepperCount >= 1 && LOGIC_GATES.every(g => logicDom.stepperLabels.includes(g.label)),
  `步进器 ${logicDom?.stepperCount} 个，标签 ${JSON.stringify(logicDom?.stepperLabels)}`);

A.ok('逻辑段两关的锚点在 DOM 中存在且可跳转',
  LOGIC_GATES.every(g => logicAnchorIds.has(g.anchor)),
  `DOM 锚点 ${JSON.stringify(logicDom?.gateIds)}`);

A.ok('步进器点击后锚点可达（滚动到目标区块）',
  jumpResult?.clicked && jumpResult?.after?.anchorExists && Math.abs(jumpResult.after.anchorTop) < 200,
  `点击后 anchorTop=${jumpResult?.after?.anchorTop}`);

/* ② 知识点段四关：步进器 + 锚点存在 */
const entryAnchorIds = new Set(entryDom?.gateIds || []);
A.ok('知识点段四关的步进器存在（阅读讲解/理解检查/形式化关卡/要点小结）',
  (entryDom?.stepperCount || 0) >= 1 && ENTRY_GATES.every(g => (entryDom?.stepperLabels || []).includes(g.label)),
  `步进器 ${entryDom?.stepperCount} 个，标签 ${JSON.stringify(entryDom?.stepperLabels)}`);

A.ok('知识点段四关的锚点在 DOM 中存在',
  ENTRY_GATES.every(g => entryAnchorIds.has(g.anchor)),
  `DOM 锚点 ${JSON.stringify(entryDom?.gateIds)}`);

/* ③ 产物侧交叉核对：锚点串必须在入库产物中 */
const missingAnchorsInBundle = Object.entries(anchorInBundle).filter(([, v]) => !v).map(([k]) => k);
A.ok('关卡锚点串全部出现在入库构建产物中（gate-read/gate-formal/gate-summary 等）', missingAnchorsInBundle.length === 0,
  `产物中缺失：${missingAnchorsInBundle.join(', ')}`);

/* ④ 关卡状态正确：确认阅读后步进器第一关标记为完成 */
A.ok('确认阅读后步进器第一关标记为完成（状态正确）',
  logicAfterRead?.stepStates?.[0] === 'completed' && logicAfterRead?.readBtn?.includes('已确认阅读'),
  `步进器状态 ${JSON.stringify(logicAfterRead?.stepStates)}，按钮「${logicAfterRead?.readBtn}」`);

console.log(`INFO 产物锚点命中：${JSON.stringify(anchorInBundle)}`);

A.finish();
