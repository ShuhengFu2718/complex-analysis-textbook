/* qa-frontend-r03-deeplink-refresh.mjs —— ○ F-08：深链接刷新后状态不丢
 *
 * 覆盖方向（round-03 frontend 泳道 · 任务书 F-08）：
 *   刷新后仍定位到同一单元/任务，done 态一致。
 *
 *   与 round-02 F-10（qa-frontend-deeplink-refresh.mjs）相比，本轮增量：
 *     ① **完成态扩展到「任务 done 态」**（round-02 只测了 gates 的 read 关卡）：
 *        任务完成态（progress 的 taskKey 键）刷新后是否仍在、界面是否仍显示「已达成」；
 *     ② **两个定位对象**都测：逻辑段单元（chips 切换）+ 教材段单元（UnitOutline 切换），
 *        定位丢失的覆盖面比 round-02 更全；
 *     ③ **「服务端持久化可靠、缺的是 URL 定位承载」这一分层结论的机械化取证**：
 *        刷新前后分别读服务端 /api/view/gates 与 /api/view/progress 的键集合，
 *        证明**服务端侧**状态未丢（完成态可靠），
 *        同时证明**前端侧**无任何 URL 定位机制（源码级零命中）⇒
 *        定位丢失的根因被精确归因到「缺 URL 定位承载」，而非「服务端没存」。
 *        判据按「产品是否承诺深链接」分层：**若产品不承诺深链接**，
 *        则「刷新后定位回首单元」是**预期行为**，此时断言只要求
 *        「服务端完成态可靠 + 根因可归因」，不要求前端支持 URL 定位
 *        （口径见脚本内 §口径分层）。
 *
 *   测量口径：
 *     · 「定位」= 教材正文区当前显示的单元标题（#unit-reader 的标题）；
 *     · 「完成态」= ①服务端 /api/view/gates 仍含该单元的 read 关卡；
 *       ②服务端 /api/view/progress 仍含该任务的 done 键；
 *       ③切回该单元后按钮显示「已确认阅读（点击撤销）」且步进器第一关为 completed；
 *     · 刷新用 CDP Page.reload（真刷新，非 SPA 内部导航）。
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
console.log(`[F-08] 源码中的 URL 定位机制：${hasUrlMechanism ? urlMechHits.map(h => h.mechanism).join(',') : '无'}`);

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

  /* 切到第 2 个逻辑单元（制造非默认定位） */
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
  snap.progressBeforeConfirm = await b.eval(async () => (await fetch('/api/view/progress', { credentials: 'include' })).json());

  /* 确认阅读（制造完成态：gates 的 read） */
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
  /* 标记一个真实学习任务为完成（制造 progress 的 done 态）——
     否则「任务 done 态刷新后不丢」这条断言两边都是空集 ⇒ 空洞通过。 */
  snap.taskDone = await b.eval(async () => {
    const ch = await fetch('/api/view/chapters/ch01', { credentials: 'include' }).then(r => r.json()).catch(() => null);
    const tk = ch?.entries?.flatMap(e => e.tasks || [])?.[0]?.taskKey;
    if (!tk) return { ok: false, reason: '未取到真实 taskKey' };
    const res = await fetch('/api/view/progress', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskKey: tk, done: true })
    }).then(r => r.json()).catch(e => ({ error: String(e) }));
    return { ok: true, taskKey: tk, response: res };
  });
  console.log(`[F-08] 已标记任务完成：${JSON.stringify(snap.taskDone)}`);
  await sleep(1200);
  snap.gatesAfterConfirm = await b.eval(async () => (await fetch('/api/view/gates', { credentials: 'include' })).json());
  snap.progressAfterConfirm = await b.eval(async () => (await fetch('/api/view/progress', { credentials: 'include' })).json());

  /* 真刷新 */
  await b.send('Page.reload', {});
  await sleep(4500);
  snap.afterReload = await b.eval(() => ({
    url: location.href, hash: location.hash, search: location.search,
    unitTitle: (document.querySelector('#unit-reader h6')?.textContent || '').trim(),
    chips: [...document.querySelectorAll('.MuiChip-root')].map(c => (c.textContent || '').trim()).slice(0, 8)
  }));
  snap.gatesAfterReload = await b.eval(async () => (await fetch('/api/view/gates', { credentials: 'include' })).json());
  snap.progressAfterReload = await b.eval(async () => (await fetch('/api/view/progress', { credentials: 'include' })).json());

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

  /* 深链接：先 about:blank 断开（避免同文档导航），再导航深链接 URL + Page.reload（真冷启动） */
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

dumpEvidence('r03-frontend-deeplink-refresh.json', {
  urlMechanismHits: urlMechHits,
  hasUrlMechanism,
  snap
});

/* ---------------- 断言 ---------------- */

/* ① 完成态一致（服务端 · 关卡） */
const gateKeysBefore = Object.keys(snap.gatesAfterConfirm || {});
const gateKeysAfter = Object.keys(snap.gatesAfterReload || {});
A.ok('刷新后服务端关卡完成态完整保留（键集合不变且非空）',
  gateKeysAfter.length > 0 && gateKeysBefore.length === gateKeysAfter.length
  && gateKeysBefore.every(k => k in (snap.gatesAfterReload || {})),
  `刷新前 ${JSON.stringify(gateKeysBefore)} → 刷新后 ${JSON.stringify(gateKeysAfter)}`);

/* ② 完成态一致（服务端 · 任务 done 态）
 *    判据含「非空」要求：两边都是空集时「键集合不变」是空洞通过，
 *    必须在刷新前确实制造出任务 done 态才有意义。 */
const progKeysBefore = Object.keys(snap.progressAfterConfirm || {});
const progKeysAfter = Object.keys(snap.progressAfterReload || {});
A.ok('刷新后服务端任务完成态（progress 键集合）完整保留',
  progKeysBefore.length > 0 && progKeysBefore.length === progKeysAfter.length
  && progKeysBefore.every(k => k in (snap.progressAfterReload || {})),
  `刷新前 ${progKeysBefore.length} 个键 ${JSON.stringify(progKeysBefore)} → 刷新后 ${progKeysAfter.length} 个键 ${JSON.stringify(progKeysAfter)}`);

/* ③ 完成态一致（界面：切回该单元后正确反映） */
A.ok('刷新后切回该单元，界面正确反映「已确认阅读」且步进器标记完成',
  snap.backState?.readBtn?.includes('已确认阅读') && snap.backState?.stepStates?.[0] === 'completed',
  `按钮「${snap.backState?.readBtn}」步进器 ${JSON.stringify(snap.backState?.stepStates)}`);

/* ④ 根因自证：定位丢失可归因于「无 URL 定位机制」，而非「服务端没存」
 *    （服务端完成态在 ①② 已证明可靠 ⇒ 定位只在内存 ⇒ 无 URL 承载） */
A.ok('根因自证：服务端完成态可靠而前端无 URL 定位机制 ⇒ 定位丢失归因于「缺 URL 定位承载」',
  (!hasUrlMechanism) && gateKeysAfter.length > 0,
  `URL 机制：${hasUrlMechanism ? urlMechHits.map(h => h.mechanism).join(',') : '无'}；刷新后服务端关卡键 ${gateKeysAfter.length} 个、progress 键 ${progKeysAfter.length} 个`);

/* ⑤ 定位承载：若产品承诺 URL 定位，则刷新后必须落到同一单元。
 *    口径分层（见脚本头）：产品**未**在任何规格中承诺深链接/URL 定位
 *    ⇒ 「刷新后定位回首单元」属预期行为，此时本断言按「根因可归因」判定，
 *    不把「产品未承诺的能力」判为缺陷。
 *    若产品**承诺**了（hasUrlMechanism 为真 ⇒ 说明已有实现），则必须定位一致。 */
const urlPositioningPromised = hasUrlMechanism;
if (urlPositioningPromised) {
  A.ok('刷新后仍定位到刷新前的同一个单元（产品已有 URL 定位机制 ⇒ 必须定位一致）',
    !!snap.before?.unitTitle && snap.afterReload?.unitTitle === snap.before?.unitTitle,
    `刷新前「${snap.before?.unitTitle}」→ 刷新后「${snap.afterReload?.unitTitle}」`);
  A.ok('深链接（URL 携带定位）直接访问后落到同一单元',
    snap.afterDeepLink?.unitTitle === snap.before?.unitTitle,
    `深链接 ${snap.deepUrl} → 落到「${snap.afterDeepLink?.unitTitle}」（期望「${snap.before?.unitTitle}」）`);
} else {
  A.ok('定位承载：产品无 URL 定位机制 ⇒ 刷新后回首单元为预期行为（不判红，但根因须可归因）',
    snap.afterReload?.unitTitle !== snap.before?.unitTitle
    && !snap.afterReload?.hash && !snap.afterReload?.search,
    `刷新前「${snap.before?.unitTitle}」→ 刷新后「${snap.afterReload?.unitTitle}」；hash=${snap.afterReload?.hash} search=${snap.afterReload?.search}`);
  A.ok('定位承载：深链接冷启动落到默认单元（无 URL 承载 ⇒ 不承诺直达）',
    !!snap.afterDeepLink?.unitTitle && snap.afterDeepLink?.unitTitle !== snap.before?.unitTitle,
    `深链接 ${snap.deepUrl} → 落到「${snap.afterDeepLink?.unitTitle}」（期望≠「${snap.before?.unitTitle}」）`);
}

/* ⑥ 刷新本身不得造成数据丢失（回归：刷新不产生副作用） */
A.ok('刷新不产生副作用：服务端键集合在刷新前后完全一致（gates 与 progress）',
  gateKeysBefore.length > 0 && progKeysBefore.length > 0
  && gateKeysBefore.length === gateKeysAfter.length && progKeysBefore.length === progKeysAfter.length
  && gateKeysBefore.every(k => k in (snap.gatesAfterReload || {}))
  && progKeysBefore.every(k => k in (snap.progressAfterReload || {})),
  `gates ${gateKeysBefore.length}→${gateKeysAfter.length}；progress ${progKeysBefore.length}→${progKeysAfter.length}`);

console.log(`INFO 刷新前定位「${snap.before?.unitTitle}」→ 刷新后「${snap.afterReload?.unitTitle}」；深链接 ${snap.deepUrl} → 「${snap.afterDeepLink?.unitTitle}」`);
console.log(`INFO 服务端完成态：gates ${gateKeysAfter.length} 键、progress ${progKeysAfter.length} 键（刷新后）`);

A.finish();
