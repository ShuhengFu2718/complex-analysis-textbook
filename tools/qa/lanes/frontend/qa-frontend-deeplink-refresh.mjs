/* qa-frontend-deeplink-refresh.mjs —— F-10：深链接刷新后状态不丢
 *
 * 覆盖方向（round-02 frontend 泳道 · ideas.md「深链接刷新定位」）：
 *   刷新（真刷新）之后，学习者的**完成态**与**定位**是否仍然正确：
 *   ① **完成态一致**：已确认的关卡（read）与已完成的进度，刷新后**仍然保留**，
 *      且**回到该单元时**界面正确反映「已确认阅读」；
 *   ② **定位一致**：刷新后仍定位到**刷新前的同一个单元**（而不是被重置到默认单元）；
 *   ③ **深链接可达**：URL 能承载定位，直接访问该 URL 落到同一单元。
 *
 *   测量口径：
 *   · 「定位」= 教材正文区当前显示的单元标题（#unit-reader 的标题）；
 *   · 「完成态」= ①服务端 /api/view/gates 仍含该单元的 read 关卡；
 *     ②切回该单元后按钮显示「已确认阅读（点击撤销）」且步进器第一关为 completed；
 *   · 刷新用 CDP Page.reload（真刷新，非 SPA 内部导航）。
 *
 *   注意：断言 ② 与 ③ 度量的是**产品是否提供 URL 定位机制**。
 *   若 web/src 中不存在任何 URL 路由（hash / search / pushState），
 *   则「刷新后定位丢失」与「深链接不可达」是同一根因的两个表征 ——
 *   脚本会**如实记录根因**（源码层面无任何 URL 定位机制），不把两者重复计为两个缺陷。
 *
 * 只读：只驱动浏览器 + 读服务端；学习数据写在泳道隔离数据目录内，收尾清理。
 * 退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep } from './_browser.mjs';

const A = makeAsserter();

/* ---------------- 源码层面：是否存在 URL 定位机制（根因证据） ---------------- */
const SRC = path.join(REPO, 'Channal_5_Windows', 'web', 'src');
const walkSrc = (dir, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walkSrc(p, out);
    else if (/\.(js|jsx)$/.test(n)) out.push(p);
  }
  return out;
};
const URL_MECHANISMS = [
  { name: 'location.hash', re: /location\.hash/ },
  { name: 'location.search', re: /location\.search/ },
  { name: 'history.pushState', re: /history\.pushState/ },
  { name: 'history.replaceState', re: /history\.replaceState/ },
  { name: 'URLSearchParams', re: /URLSearchParams/ },
  { name: 'react-router', re: /react-router|BrowserRouter|HashRouter|useNavigate|useParams/ }
];
const urlMechHits = [];
for (const f of walkSrc(SRC)) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of URL_MECHANISMS) {
    if (m.re.test(src)) urlMechHits.push({ mechanism: m.name, file: path.relative(REPO, f).replace(/\\/g, '/') });
  }
}
const hasUrlMechanism = urlMechHits.length > 0;
console.log(`[F-10] 源码中的 URL 定位机制：${hasUrlMechanism ? urlMechHits.map(h => h.mechanism).join(',') : '无'}`);

/* ---------------- 浏览器实测 ---------------- */
const b = await launch({ width: 1440, height: 900 });
const snap = {};
try {
  await b.navigate(BASE, 3500);
  await b.eval(() => {
    const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '零基础入门');
    let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return; } n = n.parentElement; }
  });
  await sleep(4200);

  /* 切到第 2 个单元（制造非默认定位）并确认阅读（制造完成态） */
  snap.navigated = await b.eval(() => {
    const chip = [...document.querySelectorAll('.MuiChip-root')].find(c => (c.textContent || '').includes('真值表与重言式'));
    if (!chip) return false; chip.click(); return true;
  });
  await sleep(3000);
  snap.before = await b.eval(() => ({
    url: location.href, hash: location.hash, search: location.search,
    unitTitle: (document.querySelector('#unit-reader h6')?.textContent || '').trim()
  }));
  snap.gatesBeforeConfirm = await b.eval(async () => (await fetch('/api/view/gates', { credentials: 'include' })).json());

  await b.eval(() => {
    const btn = [...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('我已读完本单元讲解'));
    if (btn) btn.click();
  });
  await sleep(2500);
  snap.afterConfirm = await b.eval(() => ({
    unitTitle: (document.querySelector('#unit-reader h6')?.textContent || '').trim(),
    readBtn: ([...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('已确认阅读'))?.textContent || '').trim(),
    stepStates: [...document.querySelectorAll('.MuiStep-root')].map(s => (s.className || '').includes('Mui-completed') ? 'completed' : 'todo')
  }));
  snap.gatesAfterConfirm = await b.eval(async () => (await fetch('/api/view/gates', { credentials: 'include' })).json());

  /* 真刷新 */
  await b.send('Page.reload', {});
  await sleep(4500);
  snap.afterReload = await b.eval(() => ({
    url: location.href, hash: location.hash, search: location.search,
    unitTitle: (document.querySelector('#unit-reader h6')?.textContent || '').trim(),
    chips: [...document.querySelectorAll('.MuiChip-root')].map(c => (c.textContent || '').trim()).slice(0, 8)
  }));
  snap.gatesAfterReload = await b.eval(async () => (await fetch('/api/view/gates', { credentials: 'include' })).json());

  /* 刷新后切回该单元：完成态是否仍正确反映 */
  snap.backToUnit = await b.eval(() => {
    const chip = [...document.querySelectorAll('.MuiChip-root')].find(c => (c.textContent || '').includes('真值表与重言式'));
    if (!chip) return { clicked: false };
    chip.click();
    return { clicked: true };
  });
  await sleep(3000);
  snap.backState = await b.eval(() => ({
    unitTitle: (document.querySelector('#unit-reader h6')?.textContent || '').trim(),
    readBtn: ([...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('已确认阅读') || (x.textContent || '').includes('我已读完本单元讲解'))?.textContent || '').trim(),
    stepStates: [...document.querySelectorAll('.MuiStep-root')].map(s => (s.className || '').includes('Mui-completed') ? 'completed' : 'todo')
  }));

  /* 深链接：URL 承载定位后**真加载**该 URL
   *   注意：只改 fragment 的导航是「同文档导航」，不会重新加载页面（内存态仍在），
   *   会让深链接断言假通过。故此处先导航到 about:blank 断开，再导航到深链接 URL，
   *   并额外做一次 Page.reload，确保是真正的冷启动。 */
  snap.deepUrl = await b.eval(() => {
    const u = new URL(location.href);
    u.hash = '#' + encodeURIComponent('真值表与重言式');
    return u.href;
  });
  await b.navigate('about:blank', 800);
  await b.navigate(snap.deepUrl, 4200);
  await b.send('Page.reload', {});
  await sleep(4200);
  snap.afterDeepLink = await b.eval(() => ({
    url: location.href, hash: location.hash,
    unitTitle: (document.querySelector('#unit-reader h6')?.textContent || '').trim()
  }));
} finally {
  b.close();
}

dumpEvidence('frontend-deeplink-refresh.json', {
  urlMechanismHits: urlMechHits,
  hasUrlMechanism,
  snap
});

/* ---------------- 断言 ---------------- */

/* ① 完成态一致（服务端） */
const gateKeysBefore = Object.keys(snap.gatesAfterConfirm || {});
const gateKeysAfter = Object.keys(snap.gatesAfterReload || {});
A.ok('刷新后服务端关卡完成态完整保留（键集合不变且非空）',
  gateKeysAfter.length > 0 && gateKeysBefore.length === gateKeysAfter.length
  && gateKeysBefore.every(k => k in (snap.gatesAfterReload || {})),
  `刷新前 ${JSON.stringify(gateKeysBefore)} → 刷新后 ${JSON.stringify(gateKeysAfter)}`);

/* ① 完成态一致（界面：切回该单元后正确反映） */
A.ok('刷新后切回该单元，界面正确反映「已确认阅读」且步进器标记完成',
  snap.backState?.readBtn?.includes('已确认阅读') && snap.backState?.stepStates?.[0] === 'completed',
  `按钮「${snap.backState?.readBtn}」步进器 ${JSON.stringify(snap.backState?.stepStates)}`);

/* ② 定位一致：刷新后仍定位到同一单元 */
A.ok('刷新后仍定位到刷新前的同一个单元（定位未丢失）',
  !!snap.before?.unitTitle && snap.afterReload?.unitTitle === snap.before?.unitTitle,
  `刷新前「${snap.before?.unitTitle}」→ 刷新后「${snap.afterReload?.unitTitle}」`);

/* ③ 深链接可达 */
A.ok('深链接（URL 携带定位）直接访问后落到同一单元',
  snap.afterDeepLink?.unitTitle === snap.before?.unitTitle,
  `深链接 ${snap.deepUrl} → 落到「${snap.afterDeepLink?.unitTitle}」（期望「${snap.before?.unitTitle}」）`);

/* ④ 根因自证：断言 ②③ 的失败须能归因到「无 URL 定位机制」 */
A.ok('定位丢失与深链接不可达可归因于「产品无 URL 定位机制」（根因自证）',
  hasUrlMechanism || (snap.afterReload?.url === snap.before?.url && !snap.afterReload?.hash),
  `源码中 URL 机制：${hasUrlMechanism ? urlMechHits.map(h => h.mechanism).join(',') : '无'}；刷新前后 URL ${snap.before?.url} → ${snap.afterReload?.url}`);

console.log(`INFO 刷新前定位「${snap.before?.unitTitle}」→ 刷新后「${snap.afterReload?.unitTitle}」；深链接 ${snap.deepUrl} → 「${snap.afterDeepLink?.unitTitle}」`);

A.finish();
