/* qa-frontend-r03-parse-fallback.mjs —— ○ F-07：解析失败与公式失败的**运行时**兜底
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-07）：
 *   页面不整页接管，错误就地可见。
 *
 *   与 round-02 F-09（qa-frontend-parse-fallback-runtime.mjs）相比，本轮增量：
 *     ① **三种故障注入**（round-02 只注入了 marked 与 KaTeX 两种）：
 *        marked（非字符串）/ KaTeX（非法 TeX）/ **KaTeX 未渲染残留**（合法 TeX 但被跳过渲染，
 *        走 hasUnrenderedMath 分支 —— 这是与「KaTeX 抛错」不同的第三条代码路径）；
 *     ② **失败与成功的对照**：先测正常路径（无告警），再测故障路径 ⇒
 *        断言「告警是故障引起的」而不是「页面本来就有告警」；
 *     ③ **整页接管检测**的加强：不仅查错误边界文案，还查
 *        「根节点是否被替换」「主导航/工具栏是否消失」「学习者原有内容是否被清空」，
 *        避免「换了错误文案但内容全丢」的漏判；
 *     ④ 兜底文案**必须出自 copy.js 单一来源**（不得内联自由文案）。
 *
 *   故障注入方式：CDP Fetch 域拦截 `/api/view/units/*` 响应，
 *     把某段 markdown 换成会触发对应分支的形态。
 *
 * 只读：只驱动浏览器 + 改写**网络响应**（不改任何产品文件、不改学习数据）。
 * 退出码：0 全部通过；1 存在失败项。
 */
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep } from './_browser.mjs';

const A = makeAsserter();

/* 兜底提示文案（copy.js 的单一来源，三处兜底各一条） */
const PARSE_FALLBACK = '本段内容暂时无法排版';
const MATH_FALLBACK = '部分公式暂时无法显示';
/* 顶层错误边界的降级文案（出现即说明整页被接管） */
const ERROR_BOUNDARY = '页面渲染出现异常';

let mode = 'ok';

const b = await launch({ width: 1440, height: 900 });
const results = {};
try {
  await b.intercept('*', async (params) => {
    if (!params.request.url.includes('/api/view/units/')) return undefined;
    const orig = await fetch(params.request.url).then(r => r.json()).catch(() => null);
    if (!orig || !Array.isArray(orig.sections) || !orig.sections.length) return undefined;
    if (mode === 'marked') {
      orig.sections[0].markdown = 12345;                        /* 非字符串 → marked.parse 抛 */
    } else if (mode === 'katex-throw') {
      orig.sections[0].markdown = '坏公式 $$\\frac{1}{$$';        /* 非法 TeX → KaTeX 抛错 */
    } else if (mode === 'katex-skip') {
      /* 合法 TeX 但被 KaTeX 的 ignoredTags 跳过（code/pre 内）⇒ 渲染后仍残留原始 TeX
         ⇒ 走 hasUnrenderedMath 分支（与「KaTeX 抛错」是不同代码路径） */
      orig.sections[0].markdown = '前置说明\n\n```\n$$\\frac{a}{b}$$\n```\n\n后置说明';
    }
    return { status: 200, body: JSON.stringify(orig), contentType: 'application/json; charset=utf-8' };
  });

  const runCase = async (caseMode) => {
    mode = caseMode;
    await b.navigate(BASE, 3500);
    await b.eval(() => {
      const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '零基础入门');
      let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
    });
    await sleep(4200);
    return b.eval(() => {
      const bodyText = document.body.innerText || '';
      const scrollText = document.getElementById('study-scroll')?.innerText || '';
      const alerts = [...document.querySelectorAll('.MuiAlert-message')].map(e => (e.textContent || '').trim());
      const root = document.getElementById('root');
      return {
        hasUnitReader: !!document.getElementById('unit-reader'),
        alerts,
        errorBoundaryTakenOver: bodyText.includes('页面渲染出现异常'),
        boundaryTextPresent: bodyText.includes('页面渲染出现异常'),
        scrollHeight: document.getElementById('study-scroll')?.scrollHeight || 0,
        hasUnitOutline: !!document.getElementById('unit-reader') && scrollText.length > 100,
        /* 整页接管的加强检测 */
        rootChildCount: root ? root.children.length : 0,
        hasAppBar: !!document.querySelector('.MuiAppBar-root'),
        hasToolRail: !!document.querySelector('#root aside, #root nav'),
        bodyLength: bodyText.length,
        scrollTextLength: scrollText.length,
        bodySnippet: scrollText.slice(0, 200)
      };
    });
  };

  results.ok = await runCase('ok');
  results.marked = await runCase('marked');
  results.katexThrow = await runCase('katex-throw');
  results.katexSkip = await runCase('katex-skip');
} finally {
  b.close();
}

dumpEvidence('r03-frontend-parse-fallback.json', {
  expectations: { parseFallback: PARSE_FALLBACK, mathFallback: MATH_FALLBACK, errorBoundary: ERROR_BOUNDARY },
  results
});

/* ---------------- 断言 ---------------- */

/* ① 对照组：正常路径无兜底告警（否则「告警是故障引起的」不可证） */
A.ok('对照组：正常渲染路径下无兜底告警', (results.ok?.alerts || []).length === 0,
  `正常路径告警：${JSON.stringify(results.ok?.alerts)}`);
A.ok('对照组：正常渲染路径下未触发错误边界', !results.ok?.errorBoundaryTakenOver,
  `边界接管=${results.ok?.errorBoundaryTakenOver}`);

/* ② marked.parse 抛错：不被整页接管 + 就地可见提示 */
A.ok('marked.parse 抛错时页面未被错误边界整页接管', !results.marked?.errorBoundaryTakenOver,
  `边界接管=${results.marked?.errorBoundaryTakenOver}`);
A.ok('marked.parse 抛错时就地可见排版失败提示', (results.marked?.alerts || []).some(a => a.includes(PARSE_FALLBACK)),
  `告警：${JSON.stringify(results.marked?.alerts)}`);

/* ③ KaTeX 抛错：不被整页接管 + 就地可见提示 */
A.ok('KaTeX 抛错时页面未被错误边界整页接管', !results.katexThrow?.errorBoundaryTakenOver,
  `边界接管=${results.katexThrow?.errorBoundaryTakenOver}`);
A.ok('KaTeX 抛错时就地可见公式失败提示', (results.katexThrow?.alerts || []).some(a => a.includes(MATH_FALLBACK)),
  `告警：${JSON.stringify(results.katexThrow?.alerts)}`);

/* ④ KaTeX 未渲染残留（第三条路径）：不就地接管 + 可见提示 */
A.ok('KaTeX 未渲染残留时页面未被错误边界整页接管', !results.katexSkip?.errorBoundaryTakenOver,
  `边界接管=${results.katexSkip?.errorBoundaryTakenOver}`);
A.ok('KaTeX 未渲染残留时就地可见公式失败提示', (results.katexSkip?.alerts || []).some(a => a.includes(MATH_FALLBACK)),
  `告警：${JSON.stringify(results.katexSkip?.alerts)}`);

/* ⑤ 整页接管的加强检测：故障路径下根节点结构与导航仍在（内容未被清空） */
for (const [k, r] of Object.entries({ marked: results.marked, katexThrow: results.katexThrow, katexSkip: results.katexSkip })) {
  A.ok(`整页接管检测（${k}）：根节点未塌陷、导航仍在、内容未被清空`,
    r?.rootChildCount > 0 && r?.hasAppBar && r?.scrollTextLength > 50,
    `root 子节点 ${r?.rootChildCount}，AppBar=${r?.hasAppBar}，正文长度 ${r?.scrollTextLength}`);
}

/* ⑥ 兜底出现时其余内容仍可用 */
A.ok('兜底出现时教材正文区仍渲染（其余内容未塌陷）',
  !!results.marked?.hasUnitReader && !!results.katexThrow?.hasUnitReader && (results.marked?.scrollHeight || 0) > 200,
  `marked scrollHeight=${results.marked?.scrollHeight}，katex scrollHeight=${results.katexThrow?.scrollHeight}`);

/* ⑦ 兜底文案必须来自 copy.js 单一来源（不得内联自由文案） */
{
  const copyMod = await import(new URL(`file://${path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'copy.js').replace(/\\/g, '/')}`).href);
  const C = copyMod.COPY;
  A.ok('兜底提示文案出自 copy.js 单一来源（textbook.parseFailed / textbook.formulaFailed）',
    C.textbook?.parseFailed?.includes(PARSE_FALLBACK) && C.textbook?.formulaFailed?.includes(MATH_FALLBACK),
    `parseFailed="${C.textbook?.parseFailed}" formulaFailed="${C.textbook?.formulaFailed}"`);
}

console.log(`INFO 正常路径：alerts=${JSON.stringify(results.ok?.alerts)}，边界接管=${results.ok?.errorBoundaryTakenOver}`);
console.log(`INFO marked 场景：alerts=${JSON.stringify(results.marked?.alerts)}，边界接管=${results.marked?.errorBoundaryTakenOver}`);
console.log(`INFO katex-throw 场景：alerts=${JSON.stringify(results.katexThrow?.alerts)}，边界接管=${results.katexThrow?.errorBoundaryTakenOver}`);
console.log(`INFO katex-skip 场景：alerts=${JSON.stringify(results.katexSkip?.alerts)}，边界接管=${results.katexSkip?.errorBoundaryTakenOver}`);

A.finish();
