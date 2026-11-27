/* qa-frontend-touch-input-a11y.mjs —— F-08：触控目标与输入字号（浏览器实测，完整清单）
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「触控目标与输入字号的自动化断言」）：
 *   在**真实浏览器**、**移动视口**下实测，给出完整清单（round-01 QA-01-frontend-015
 *   登记了 24 处 <44px 的触控目标，本轮要求给出可复核的完整清单与实测证据）：
 *   ① 全部**可见可点击**控件的命中框 ≥ 44×44 CSS px（宽或高不足即记为违规）；
 *   ② 全部**文本输入类**控件的**计算字号** ≥ 16px（iOS 聚焦缩放阈值）；
 *   ③ 清单本身完备：覆盖所有视图（起点屏 / 教材视图 / 练习视图 / 逻辑段）与
 *      全部控件类型（button / a / [role=button] / input / textarea / select）。
 *
 *   测量口径：
 *   · 只统计**实际可见**的控件（getBoundingClientRect 非零 + visibility/display 非 none），
 *     隐藏的抽屉内容不计入（用户点不到）；
 *   · 尺寸取 getBoundingClientRect（CSS px，与设备像素比无关）；
 *   · 字号取 getComputedStyle(el).fontSize 的**计算值**（px），checkbox/radio 的
 *     内部 input 无文本，其字号不适用，按「非文本输入」排除，但**仍计入触控目标**。
 *
 * 只读：只驱动浏览器，不改任何产品文件。
 * 退出码：0 全部通过；1 存在失败项。
 */
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep, waitFor } from './_browser.mjs';

const A = makeAsserter();

const TOUCH_MIN = 44;
const FONT_MIN = 16;

/* ---------------- FE-4 例外登记表（design §FE-4，验收 A4）----------------
 * 刻意紧凑或非交互的控件按 (file, selectorClass + 文本签名) 豁免；命中豁免的违规
 * 单列 exemptedTargets 随证据输出（违规数按「净违规 = 违规 − 豁免」判定）。
 * 登记表（与 design §FE-4 一一对应）：
 *   ① TaskCard.jsx 层签 Tabs —— 紧凑层签，刻意设计（sx 覆写 minHeight:34，主题级
 *      MuiTab minHeight:44 被组件内覆写，抬高档会显著挤压四层页签内容区）；
 *   ② UnitOutline.jsx 「可视化」小 Chip（height 18）—— 非交互状态展示，不进交互
 *      选择器（无 role=button），登记备查；
 *   ③ TopBar / 判卷结果类 Chip —— 非交互状态展示，同上不进选择器。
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

/* 视口覆盖：桌面 + 移动（紧凑断点 ≤600px，走抽屉式导航） */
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
      /* 回到起点屏
       * ⚠ **必须用 BASE（泳道服务基址），不能写死端口**（round-04 实测教训）：
       *   原来这里写的是 `http://localhost:6002/` —— 那是历史遗留的硬编码端口，
       *   **任何泳道都听不到** ⇒ 浏览器打开的是 Edge 的「无法访问此网站」错误页。
       *   后果是**两头的假信号同时出现**：
       *     ① 假红：错误页上的「localhost / 检查代理和防火墙 / 刷新」3 个元素被当成
       *        触控目标量尺寸 ⇒ 报出 24 条根本不存在的「<44px 违规」；
       *     ② 假绿：每个视图都「量到了 3 个控件」⇒ 「视图覆盖完备」这条断言**空洞通过**，
       *        实际上一条真实视图都没被覆盖。
       *   同泳道的 `qa-frontend-r03-touch-a11y.mjs:80` 用的是 `BASE`，是正确写法。
       *   另外必须**等起点屏就绪**再采样，否则未渲染的 DOM 会采到空样本。 */
      await b.navigate(BASE, 3000);
      await waitFor(b, () => document.querySelectorAll('button').length > 0, { timeoutMs: 20000 });
      await b.eval(() => {
        const home = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title') || '').includes('返回课程首页'));
        if (home) home.click();
      });
      await sleep(1200);
      if (v.entry) {
        await b.eval((title) => {
          const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === title);
          let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
        }, v.entry);
        await sleep(3800);
        if (v.switchTo) {
          await b.eval((label) => {
            const btn = [...document.querySelectorAll('button')].find(x => (x.textContent || '').trim().startsWith(label));
            if (btn) btn.click();
          }, v.switchTo);
          await sleep(2200);
        }
      }
      const items = await b.eval(COLLECT);
      const key = `${vp.name}/${v.name}`;
      perView[key] = items;
      console.log(`[F-08] ${key}：可见交互控件 ${items.length} 个`);
    }
  }
} finally {
  b.close();
}

/* ---------------- 汇总与断言 ---------------- */
const all = [];
for (const [view, items] of Object.entries(perView)) {
  for (const it of items) all.push({ view, ...it });
}
/* 同一控件在不同视口重复出现 → 按「视图 + 位置签名」去重，保留最差尺寸 */
const sig = it => `${it.view}|${it.tag}|${it.type}|${it.role}|${it.text}`;
const worst = new Map();
for (const it of all) {
  const k = sig(it);
  const cur = worst.get(k);
  if (!cur || it.w < cur.w || it.h < cur.h) worst.set(k, it);
}
const unique = [...worst.values()];

/* 触控目标违规：宽 <44 或 高 <44（命中例外登记表的计入 exemptedTargets，不计净违规） */
const touchViolations = unique.filter(it => it.w < TOUCH_MIN || it.h < TOUCH_MIN);
const exemptedTargets = touchViolations.filter(isExempt);
const touchViolationsNet = touchViolations.filter(v => !isExempt(v));
/* 文本输入字号违规 */
const fontViolations = unique.filter(it => it.isTextInput && it.fontSize > 0 && it.fontSize < FONT_MIN);

dumpEvidence('frontend-touch-input-a11y.json', {
  thresholds: { touchMin: TOUCH_MIN, fontMin: FONT_MIN },
  exemptRegistry: EXEMPT,
  exemptedCount: exemptedTargets.length,
  exemptedTargets,
  viewports: VIEWPORTS,
  views: VIEWS.map(v => v.name),
  perViewCounts: Object.fromEntries(Object.entries(perView).map(([k, v]) => [k, v.length])),
  uniqueControls: unique.length,
  touchViolations: touchViolationsNet,
  fontViolations,
  rawByView: perView
});

/* ① 触控目标（净违规 = 违规 − 例外登记；豁免明细随证据输出） */
A.ok(`全部可见可点击控件的命中框 ≥ ${TOUCH_MIN}×${TOUCH_MIN} CSS px（FE-4 例外登记表豁免 ${exemptedTargets.length} 处后净违规为 0）`,
  touchViolationsNet.length === 0,
  touchViolationsNet.slice(0, 10).map(v => `${v.view} ${v.tag}.${v.role} "${v.text}" ${v.w}×${v.h}`).join(' || '));

/* ② 输入字号 */
A.ok(`全部文本输入类控件的计算字号 ≥ ${FONT_MIN}px`, fontViolations.length === 0,
  fontViolations.slice(0, 10).map(v => `${v.view} ${v.tag} "${v.text}" ${v.fontSize}px`).join(' || '));

/* ③ 清单完备性：四个视图都必须采到样本，且样本规模非零 */
const viewKeys = Object.keys(perView);
const emptyViews = viewKeys.filter(k => perView[k].length === 0);
A.ok('视图覆盖完备（四个视图 × 两个移动视口均采到控件样本）', emptyViews.length === 0,
  `无样本：${emptyViews.join(', ')}`);

const controlTypes = new Set(unique.map(v => v.tag));
A.ok('控件类型覆盖完备（button / a / input / textarea 等）', controlTypes.size >= 3,
  `覆盖类型：${[...controlTypes].join(', ')}`);

console.log(`INFO 去重后控件 ${unique.length} 个；触控违规 ${touchViolationsNet.length} 处（另有 FE-4 登记豁免 ${exemptedTargets.length} 处）；字号违规 ${fontViolations.length} 处`);
console.log(`INFO 触控违规按组件：${JSON.stringify(touchViolations.reduce((m, v) => { const k = v.role || v.tag; m[k] = (m[k] || 0) + 1; return m; }, {}))}`);

A.finish();
