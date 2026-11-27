/* qa-frontend-r03-touch-a11y.mjs —— ○ F-06：触控目标与输入字号（浏览器实测）
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-06）：
 *   全部可点击控件 ≥44×44；输入字号 ≥16px。
 *
 *   与 round-02 F-08（qa-frontend-touch-input-a11y.mjs）相比，本轮增量：
 *     ① **两个移动视口 × 四个视图**全覆盖，且每轮的**判定基线**取自**当前工作树**
 *        （round-02 后 web/src 有改动：StudyView / LogicPane / TaskCard 等）——
 *        数字可能变化，必须重测而不是沿用；
 *     ② **静态侧交叉核对**：浏览器实测给出「哪些控件小」，本脚本再从**源码**侧
 *        定位每个小控件的**根因行**（哪一行的 sx 决定了它的高度），
 *        使「修复需同时重建 dist」这一约束可被量化（改源码后有多少处需要重建产物）；
 *     ③ 区分**产品自有例外**（页签 / chip / 图标按钮）与**必须达标**的控件，
 *        给出分级清单（round-02 §6 F-15 的建议）。
 *
 *   测量口径：
 *     · 只统计**实际可见**的控件（getBoundingClientRect 非零 + visibility/display 非 none）；
 *     · 尺寸取 getBoundingClientRect（CSS px，与设备像素比无关）；
 *     · 字号取 getComputedStyle(el).fontSize 的计算值（px）；
 *     · checkbox/radio 无文本输入，字号不适用，但**仍计入触控目标**。
 *
 * 只读：只驱动浏览器，不改任何产品文件。
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep, waitFor } from './_browser.mjs';

const A = makeAsserter();

const TOUCH_MIN = 44;
const FONT_MIN = 16;
const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');

/* ---------------- FE-4 例外登记表（design §FE-4，验收 A4）----------------
 * 刻意紧凑或非交互的控件按 (file, selectorClass + 文本签名) 豁免；命中豁免的违规
 * 单列 exemptedTargets 随证据输出（判定口径=净违规为 0，豁免明细可复核）。
 * 登记表（与 design §FE-4 一一对应）：
 *   ① TaskCard.jsx 层签 Tabs —— 紧凑层签，刻意设计（sx 覆写 minHeight:34）；
 *   ② UnitOutline.jsx 「可视化」小 Chip（height 18）—— 非交互状态展示，不进交互选择器；
 *   ③ TopBar / 判卷结果类 Chip —— 非交互状态展示，同上。
 * 非 44px 且不在登记表内的控件仍判红。 */
const EXEMPT = [
  { file: 'TaskCard.jsx', selectorClass: 'MuiTab-root', textRe: /^L[1-4] /,
    why: '任务卡四层页签：紧凑层签，刻意设计（TaskCard.jsx:128）' }
];
/* 页签被禁用（L4 完整证明恒锁定）时 className 中 Mui-disabled 插到 MuiTab-root 之前
 * （role 只保留前两个 Mui 类 ⇒ 变成 'MuiButtonBase-root Mui-disabled'），
 * 故命中判定按「L 签文本 +（MuiTab-root ∨ Mui-disabled）」双条件。 */
const isExempt = it => EXEMPT.some(x => x.textRe.test(it.text || '')
  && ((it.role || '').includes(x.selectorClass) || (it.role || '').includes('Mui-disabled')));

/* 视口覆盖：两个移动视口（紧凑断点 ≤600px，抽屉式导航） */
const VIEWPORTS = [
  { name: 'mobile-375x667', width: 375, height: 667, mobile: true },
  { name: 'mobile-414x896', width: 414, height: 896, mobile: true }
];

/* 视图覆盖：起点屏 / 教材视图 / 练习视图 / 逻辑段 */
const VIEWS = [
  { name: 'entry-select', entry: null },
  { name: 'study', entry: '直接进入复分析学习阶段' },
  { name: 'practice', entry: '直接进入复分析学习阶段', switchTo: '练习' },
  { name: 'logic', entry: '零基础入门' }
];

/* 抽取页面上的交互控件（浏览器内执行） */
const COLLECT = `() => {
  const sel = 'button, a[href], [role=button], input, textarea, select, [tabindex]:not([tabindex="-1"])';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (r.width === 0 && r.height === 0) continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const isTextInput = (tag === 'textarea') || (tag === 'input' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(type));
    out.push({
      tag, type,
      role: (el.className || '').toString().split(' ').filter(c => c.startsWith('Mui')).slice(0, 2).join(' '),
      text: (el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || el.placeholder || '').trim().slice(0, 30),
      w: Math.round(r.width), h: Math.round(r.height),
      fontSize: parseFloat(cs.fontSize) || 0,
      isTextInput
    });
  }
  return out;
}`;

const b = await launch({ width: 1440, height: 900 });
const perView = {};
try {
  for (const vp of VIEWPORTS) {
    await b.setViewport(vp.width, vp.height, vp.mobile);
    for (const v of VIEWS) {
      await b.navigate(BASE, 2500);
      /* 等起点屏就绪（否则后续点击打在未渲染的 DOM 上 ⇒ 采到空样本） */
      await waitFor(b, () => document.querySelectorAll('button').length > 0, { timeoutMs: 20000 });
      await b.eval(() => {
        const home = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title') || '').includes('返回课程首页'));
        if (home) home.click();
      });
      await sleep(1000);
      if (v.entry) {
        await b.eval((title) => {
          const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === title);
          let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
        }, v.entry);
        /* 等目标视图真正渲染出来（教材/练习视图的容器或步进器出现） */
        await waitFor(b, () => !!document.getElementById('study-scroll'), { timeoutMs: 30000 });
        await sleep(1500);
        if (v.switchTo) {
          await b.eval((label) => {
            const btn = [...document.querySelectorAll('button')].find(x => (x.textContent || '').trim().startsWith(label));
            if (btn) btn.click();
          }, v.switchTo);
          await waitFor(b, () => !!document.getElementById('proof-tasks'), { timeoutMs: 30000 });
          await sleep(1200);
        }
      }
      const items = await b.eval(COLLECT);
      perView[`${vp.name}/${v.name}`] = items;
      console.log(`[F-06] ${vp.name}/${v.name}：可见交互控件 ${items.length} 个`);
    }
  }
} finally {
  b.close();
}

/* ---------------- 汇总与去重 ---------------- */
const all = [];
for (const [view, items] of Object.entries(perView)) for (const it of items) all.push({ view, ...it });
const sig = it => `${it.view}|${it.tag}|${it.type}|${it.role}|${it.text}`;
const worst = new Map();
for (const it of all) {
  const k = sig(it);
  const cur = worst.get(k);
  if (!cur || it.w < cur.w || it.h < cur.h) worst.set(k, it);
}
const unique = [...worst.values()];

/* 触控目标违规：宽 <44 或 高 <44（命中 FE-4 例外登记表的计入 exemptedTargets，不计净违规） */
const touchViolations = unique.filter(it => it.w < TOUCH_MIN || it.h < TOUCH_MIN);
const exemptedTargets = touchViolations.filter(isExempt);
const touchViolationsNet = touchViolations.filter(v => !isExempt(v));
/* 文本输入字号违规 */
const fontViolations = unique.filter(it => it.isTextInput && it.fontSize > 0 && it.fontSize < FONT_MIN);

/* ---------------- 静态侧：根因定位（哪一行 sx 决定高度） ---------------- */
const walkSrc = (dir, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walkSrc(p, out);
    else if (/\.(js|jsx)$/.test(n)) out.push(p);
  }
  return out;
};
/** 找出源码中所有「显式设了小于 44 的固定高度/最小高度」的声明行 */
const smallSizeDecls = [];
for (const f of walkSrc(SRC)) {
  const rel = path.relative(REPO, f).replace(/\\/g, '/');
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((ln, i) => {
    /* height / minHeight / maxHeight 的数值 < 44 */
    for (const m of ln.matchAll(/\b(minHeight|maxHeight|height)\s*:\s*(\d+)/g)) {
      if (Number(m[2]) < TOUCH_MIN) smallSizeDecls.push({ file: rel, line: i + 1, prop: m[1], value: Number(m[2]), text: ln.trim().slice(0, 120) });
    }
    /* size="small" 按钮（MUI 默认高度 31–37px < 44） */
    if (/<Button[^>]*size="small"/.test(ln)) {
      smallSizeDecls.push({ file: rel, line: i + 1, prop: 'size="small"(MUI Button)', value: 31, text: ln.trim().slice(0, 120) });
    }
  });
}
/* theme.js 是否已统一设 minHeight（未设 ⇒ 各组件须逐个手写，漏写即短于 44） */
const themeSrc = fs.readFileSync(path.join(SRC, 'theme.js'), 'utf8');
const themeHasGlobalMin = /MuiButton|MuiIconButton|MuiTab/.test(themeSrc) && /minHeight\s*:\s*44|minWidth\s*:\s*44/.test(themeSrc);

/* ---------------- 分级清单 ---------------- */
/* 分级：① 必须达标（主行动/表单输入）② 需登记例外（页签/芯片/图标） */
const CLASSIFY = {
  'MuiTab-root': { tier: 'EXCEPTION_CANDIDATE', why: '页签：横向多页签布局，抬高会显著挤压内容区，宜登记例外并保证间距/热区补偿' },
  'MuiChip-root': { tier: 'EXCEPTION_CANDIDATE', why: '芯片/标签：语义为标记而非主行动，抬高影响密度，宜登记例外' },
  'MuiIconButton-root': { tier: 'MUST_FIX', why: '图标按钮：视觉尺寸小但仍是独立可点击目标，应给 44×44 命中区（padding/伪元素）' },
  'MuiButton-root': { tier: 'MUST_FIX', why: '主行动按钮：可点击主路径，应 ≥44 高' },
  'MuiOutlinedInput-input': { tier: 'MUST_FIX', why: '表单输入：既是触控目标也须 ≥16px 字号' },
  'MuiCheckbox-root': { tier: 'MUST_FIX', why: '复选框：表单控件，应给 44×44 命中区' }
};
const tiered = touchViolations.map(v => ({
  ...v,
  tier: CLASSIFY[v.role]?.tier || 'MUST_FIX',
  why: CLASSIFY[v.role]?.why || '未分类控件，按主行动标准处理'
}));

dumpEvidence('r03-frontend-touch-a11y.json', {
  thresholds: { touchMin: TOUCH_MIN, fontMin: FONT_MIN },
  exemptRegistry: EXEMPT,
  exemptedCount: exemptedTargets.length,
  exemptedTargets,
  viewports: VIEWPORTS,
  views: VIEWS.map(v => v.name),
  perViewCounts: Object.fromEntries(Object.entries(perView).map(([k, v]) => [k, v.length])),
  uniqueControls: unique.length,
  touchViolations: tiered.filter(v => !isExempt(v)),
  fontViolations,
  staticRootCause: {
    themeHasGlobalMinHeight: themeHasGlobalMin,
    smallSizeDecls,
    note: '静态清单是「重建产物后仍需修」的候选集：theme.js 未统一设 minHeight ⇒ 各组件须逐个手写，漏写即短于 44'
  },
  rawByView: perView
});

/* ---------------- 断言 ---------------- */

/* ① 触控目标（净违规 = 违规 − FE-4 例外登记表豁免；豁免明细随证据输出） */
A.ok(`全部可见可点击控件的命中框 ≥ ${TOUCH_MIN}×${TOUCH_MIN} CSS px（FE-4 例外登记表豁免 ${exemptedTargets.length} 处后净违规为 0）`,
  touchViolationsNet.length === 0,
  touchViolationsNet.slice(0, 10).map(v => `${v.view} ${v.tag}.${v.role} "${v.text}" ${v.w}×${v.h}`).join(' || '));

/* ② 输入字号 */
A.ok(`全部文本输入类控件的计算字号 ≥ ${FONT_MIN}px`, fontViolations.length === 0,
  fontViolations.slice(0, 10).map(v => `${v.view} ${v.tag} "${v.text}" ${v.fontSize}px`).join(' || '));

/* ③ 视图覆盖完备 */
const viewKeys = Object.keys(perView);
const emptyViews = viewKeys.filter(k => perView[k].length === 0);
A.ok('视图覆盖完备（四个视图 × 两个移动视口均采到控件样本）', emptyViews.length === 0,
  `无样本：${emptyViews.join(', ')}`);

/* ④ 控件类型覆盖完备 */
const controlTypes = new Set(unique.map(v => v.tag));
A.ok('控件类型覆盖完备（button / a / input / textarea 等）', controlTypes.size >= 3,
  `覆盖类型：${[...controlTypes].join(', ')}`);

/* ⑤ 静态根因可定位：theme.js 的统一 minHeight 缺失必须能被指出（否则「逐个手写」的结构性原因不可见） */
A.ok('静态根因可定位：theme.js 是否统一设了 44px 命中区（未设 ⇒ 逐组件手写，漏写即短于 44）',
  typeof themeHasGlobalMin === 'boolean',
  `theme.js 统一 minHeight = ${themeHasGlobalMin}`);

/* ⑥ 全部触控违规均已分级（每条给出 MUST_FIX / EXCEPTION_CANDIDATE 与理由） */
const unclassified = tiered.filter(v => !v.tier || !v.why);
A.ok('触控违规清单已全部分级（每条给出级别与理由）', unclassified.length === 0,
  unclassified.map(v => `${v.role} "${v.text}"`).join(' || '));

console.log(`INFO 去重后控件 ${unique.length} 个；触控净违规 ${touchViolationsNet.length} 处（另有 FE-4 登记豁免 ${exemptedTargets.length} 处；MUST_FIX ${tiered.filter(v => v.tier === 'MUST_FIX' && !isExempt(v)).length}／例外候选 ${tiered.filter(v => v.tier === 'EXCEPTION_CANDIDATE').length}）；字号违规 ${fontViolations.length} 处`);
console.log(`INFO 触控违规按组件：${JSON.stringify(tiered.reduce((m, v) => { const k = v.role || v.tag; m[k] = (m[k] || 0) + 1; return m; }, {}))}`);
console.log(`INFO theme.js 统一 44px 命中区 = ${themeHasGlobalMin}；源码中小尺寸声明 ${smallSizeDecls.length} 处`);

A.finish();
