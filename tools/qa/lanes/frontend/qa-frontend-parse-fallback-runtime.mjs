/* qa-frontend-parse-fallback-runtime.mjs —— F-09：marked.parse / KaTeX 抛错的运行时兜底
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「marked.parse / KaTeX 抛错的可见兜底」）：
 *   round-01 F-27 / F-28 已把兜底做成「就地可见」（不抛给顶层错误边界接管整页）。
 *   本轮做**运行时复验**（round-01 只做了静态 + 临时脚本自检）：
 *   在真实浏览器里**注入真实故障**（改写单元详情响应，让解析器真的抛），断言：
 *   ① marked.parse 抛错 → 页面**不被整页接管**（错误边界未触发），
 *      且**就地可见**地提示「本段内容暂时无法排版…」；
 *   ② KaTeX 抛错 → 同样不被整页接管，且就地可见地提示「部分公式暂时无法显示…」；
 *   ③ 兜底出现时**其余内容仍可用**（教材正文区、章任务清单、导航未塌陷）。
 *
 *   故障注入方式：CDP Fetch 域拦截 `/api/view/units/*` 响应，
 *   把某段 markdown 换成会触发对应异常的形态：
 *     · marked：非字符串（marked.parse 对非 string 抛 TypeError）；
 *     · KaTeX ：非法公式（renderMathInElement 解析失败抛错）。
 *
 * 只读：只驱动浏览器 + 改写**网络响应**（不改任何产品文件、不改学习数据）。
 * 退出码：0 全部通过；1 存在失败项。
 */
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep } from './_browser.mjs';

const A = makeAsserter();

/* 兜底提示文案（copy.js 的单一来源，两处兜底各一条） */
const PARSE_FALLBACK = '本段内容暂时无法排版';
const MATH_FALLBACK = '部分公式暂时无法显示';
/* 顶层错误边界的降级文案（出现即说明整页被接管） */
const ERROR_BOUNDARY = '页面渲染出现异常';

let mode = 'marked';

const b = await launch({ width: 1440, height: 900 });
const results = {};
try {
  /* 故障注入：拦截单元详情响应，按 mode 改写 markdown */
  await b.intercept('*', async (params) => {
    if (!params.request.url.includes('/api/view/units/')) return undefined;
    const orig = await fetch(params.request.url).then(r => r.json()).catch(() => null);
    if (!orig || !Array.isArray(orig.sections) || !orig.sections.length) return undefined;
    if (mode === 'marked') {
      orig.sections[0].markdown = 12345;                        /* 非字符串 → marked.parse 抛 */
    } else if (mode === 'katex') {
      orig.sections[0].markdown = '坏公式 $$\\frac{1}{$$';        /* 非法 TeX → KaTeX 抛 */
    }
    return { status: 200, body: JSON.stringify(orig), contentType: 'application/json; charset=utf-8' };
  });

  const runCase = async (caseMode) => {
    mode = caseMode;
    await b.navigate(BASE, 3500);
    /* 选逻辑段起点（有单元正文，最容易命中 UnitReader） */
    await b.eval(() => {
      const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '零基础入门');
      let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
    });
    await sleep(4200);
    return b.eval(() => {
      const bodyText = document.body.innerText || '';
      const scrollText = document.getElementById('study-scroll')?.innerText || '';
      const alerts = [...document.querySelectorAll('.MuiAlert-message')].map(e => (e.textContent || '').trim());
      return {
        hasUnitReader: !!document.getElementById('unit-reader'),
        alerts,
        errorBoundaryTakenOver: bodyText.includes('页面渲染出现异常'),
        boundaryTextPresent: bodyText.includes('页面渲染出现异常'),
        scrollHeight: document.getElementById('study-scroll')?.scrollHeight || 0,
        hasUnitOutline: !!document.getElementById('unit-reader') && scrollText.length > 100,
        bodySnippet: scrollText.slice(0, 160)
      };
    });
  };

  results.marked = await runCase('marked');
  results.katex = await runCase('katex');
} finally {
  b.close();
}

dumpEvidence('frontend-parse-fallback-runtime.json', {
  expectations: { parseFallback: PARSE_FALLBACK, mathFallback: MATH_FALLBACK, errorBoundary: ERROR_BOUNDARY },
  results
});

/* ---------------- 断言 ---------------- */

/* ① marked.parse 抛错：不被整页接管 + 就地可见提示 */
A.ok('marked.parse 抛错时页面未被错误边界整页接管', !results.marked?.errorBoundaryTakenOver,
  `边界接管=${results.marked?.errorBoundaryTakenOver}`);
A.ok('marked.parse 抛错时就地可见排版失败提示', (results.marked?.alerts || []).some(a => a.includes(PARSE_FALLBACK)),
  `告警：${JSON.stringify(results.marked?.alerts)}`);

/* ② KaTeX 抛错：不被整页接管 + 就地可见提示 */
A.ok('KaTeX 抛错时页面未被错误边界整页接管', !results.katex?.errorBoundaryTakenOver,
  `边界接管=${results.katex?.errorBoundaryTakenOver}`);
A.ok('KaTeX 抛错时就地可见公式失败提示', (results.katex?.alerts || []).some(a => a.includes(MATH_FALLBACK)),
  `告警：${JSON.stringify(results.katex?.alerts)}`);

/* ③ 兜底出现时其余内容仍可用 */
A.ok('兜底出现时教材正文区仍渲染（其余内容未塌陷）',
  !!results.marked?.hasUnitReader && !!results.katex?.hasUnitReader && (results.marked?.scrollHeight || 0) > 200,
  `marked scrollHeight=${results.marked?.scrollHeight}，katex scrollHeight=${results.katex?.scrollHeight}`);

/* ④ 兜底文案必须来自 copy.js 单一来源（不得内联自由文案） */
{
  const copyMod = await import(new URL(`file://${path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'content', 'copy.js').replace(/\\/g, '/')}`).href);
  const C = copyMod.COPY;
  A.ok('兜底提示文案出自 copy.js 单一来源（textbook.parseFailed / textbook.formulaFailed）',
    C.textbook?.parseFailed?.includes(PARSE_FALLBACK) && C.textbook?.formulaFailed?.includes(MATH_FALLBACK),
    `parseFailed="${C.textbook?.parseFailed}" formulaFailed="${C.textbook?.formulaFailed}"`);
}

console.log(`INFO marked 场景：alerts=${JSON.stringify(results.marked?.alerts)}，边界接管=${results.marked?.errorBoundaryTakenOver}`);
console.log(`INFO katex 场景：alerts=${JSON.stringify(results.katex?.alerts)}，边界接管=${results.katex?.errorBoundaryTakenOver}`);

A.finish();
