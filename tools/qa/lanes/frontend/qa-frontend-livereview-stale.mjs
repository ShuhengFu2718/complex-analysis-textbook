/* qa-frontend-livereview-stale.mjs —— useLiveReview 实时审查状态机（浏览器级，P1）
 *
 * 落实 tmp/qa-harness/04/new-test-ideas.md §3(6)：
 *   web/src/hooks/useLiveReview.js 是前端唯一的网络副作用 hook，此前零断言。
 *   本脚本打开练习视图的 L3（填空证明）页签，用 CDP Fetch 域拦截 /api/view/review
 *   注入**可控延迟 / 可控失败**的响应，对状态机的 8 项口径逐一钉住：
 *     ① 去抖 >=2s（<2s 不发请求，>=2s 后恰好一次）；
 *     ② 停顿期内连续输入 → 计时重置，只发一次；
 *     ③ 单在途不排队（现实延迟下在途再触发不得并发第二个请求）；
 *     ④ stale 语义（在途修改 → 旧响应带 stale=true 且最终显示新结果）；
 *        ④b 乱序探针：旧响应晚到时不得覆盖已到达的新结果（规格口径，见断言 11）；
 *     ⑤ 失败静默但保留旧结果（429 / 500 / 网络中断 → state 回 done，旧 review 不清空）；
 *     ⑥ 不写完成状态（全程零 POST /api/view/progress + GET 前后一致）；
 *     ⑦ 组件卸载后无在途回调改状态（React 18 已移除 unmounted 告警，
 *        断言口径取「响应落地后零未捕获异常 + 页面仍可用」）；
 *     ⑧ 控制台零未捕获异常。
 *
 *   被测 hook 的行为若与本脚本断言冲突，按 round-05 任务书四档分类：
 *   产品缺陷登记 QA-05-frontend-NNN，断言口径错则修脚本并记录（见台账 §⑦ 口径修正）。
 *
 *   ⚠ 测试面事实（开发期探针 probe-l3 / probe-reqcount / probe-timing 实测）：
 *     · 练习视图 16 张任务卡全部带 L3 页签（quiz.mode='level'，挖空位是
 *       TextField multiline 渲染出的 textarea）；
 *     · **9 张 designatedLayer=L3 的任务卡挂载即各发一次实时审查**（无任何用户输入，
 *       reviewCode=assemble(skeleton,{}) 非空 ⇒ 去抖后自动发出）——每个场景先等
 *       「初始批次全部落地 + 2.6s 静默」再清零计数，否则计数与 marker 归属被污染；
 *       该挂载即触发行为本身登记为产品缺陷（见台账 QA-05-frontend-002）；
 *     · App.jsx 两个视图（study/practice）常驻挂载、切显隐 ⇒ 卸载必须走
 *       「返回课程首页」（learningEntry=null → Shell 整棵卸载），切视图不算卸载；
 *     · 学习者 learningEntry 已设置时刷新直接进 Shell——openL3 不再绕「回首页→重选
 *       起点」，避免 Shell 二次挂载产生第二个初始批次（首轮脚本的 6s「停顿」
 *       正是 waitReqs 等一个已被 openL3 意外清零延迟的快速响应等到 8s 超时）；
 *     · 全程拦截 ⇒ 不触达真实判卷（legacy 路径单次编译 ~26s，会拖死脚本）。
 *
 * 只读：只驱动浏览器 + 改写网络响应（不改任何产品文件、不写学习数据）。
 * 退出码：0 全部通过；1 存在失败项。
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { launch, sleep, waitFor } from './_browser.mjs';

const A = makeAsserter();

const DEBOUNCE_MS = 2000;          /* useLiveReview.js 的 DEBOUNCE_MS */
const TOL = 120;                   /* 计时容差（页面求值往返 + 调度抖动） */
const STALE_TEXT = '结果已过期（修改后自动复查）';
const REQ_TEXT = '正在检查…';
const DEBOUNCE_TEXT = '输入停顿后自动检查';
const FAST = { delayMs: 0, status: 200, fail: false };

/* ---------------- 拦截器：可控延迟 / 可控失败 + 请求日志 + 并发观测 ---------------- */
const cfg = { ...FAST };
const log = { reqs: [], active: 0, maxActive: 0, progressPosts: 0, progressGets: 0 };
const stamps = [];   /* 全程调度时间戳（证据：定位停顿 / 复现路径） */
const st = k => stamps.push({ k, at: Date.now() });
let seq = 0;
const markerOf = () => `QA-MK-${++seq}`;
const okBody = marker => JSON.stringify({
  ok: false,
  diagnostics: [{ line: 1, column: 3, message: marker, level: 'error' }],
  goal: { hasSorry: false, hasOpenGoals: false },
  output: marker, ms: 5
});

const b = await launch({ width: 1440, height: 900 });
const ev = {};   /* 各场景证据 */

/* 页面内：往挖空位 textarea 写值（React 受控输入须走原生 setter + input 事件） */
const SETFILL = `(val) => {
  const card = [...document.querySelectorAll('[id^=task-]')].find(c => {
    const t = c.querySelector('[role=tab][aria-selected=true]');
    return t && (t.textContent || '').includes('L3');
  });
  if (!card) return { ok: false, why: 'no-card' };
  const ta = card.querySelector('textarea');
  if (!ta) return { ok: false, why: 'no-textarea' };
  const proto = ta.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, val);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  return { ok: true, value: ta.value };
}`;
/* 页面内：读审查状态快照（caption / stale 标签 / 各 marker / 边界接管） */
const SNAP = `(m1, m2) => {
  const card = [...document.querySelectorAll('[id^=task-]')].find(c => {
    const t = c.querySelector('[role=tab][aria-selected=true]');
    return t && (t.textContent || '').includes('L3');
  });
  const scope = card || document.body;
  const text = scope.innerText || '';
  const body = document.body.innerText || '';
  return {
    hasCard: !!card,
    caption: [${JSON.stringify(REQ_TEXT)}, ${JSON.stringify(DEBOUNCE_TEXT)}, ${JSON.stringify(STALE_TEXT)}].find(s => text.includes(s)) || '',
    staleShown: text.includes(${JSON.stringify(STALE_TEXT)}),
    markerA: m1 ? text.includes(m1) : false,
    markerB: m2 ? text.includes(m2) : false,
    errorBoundary: body.includes('页面渲染出现异常'),
    backendDown: body.includes('后端服务暂不可用'),
    hasButtons: document.querySelectorAll('button').length > 0
  };
}`;

/* Node 侧：等请求日志满足条件 */
const waitReqs = async (pred, timeoutMs = 12000) => {
  const dl = Date.now() + timeoutMs;
  while (Date.now() < dl) {
    if (pred(log)) return true;
    await sleep(120);
  }
  return pred(log);
};
/* Node 侧：轮询 DOM 直到条件满足（返回最后一次快照） */
const pollSnap = async (m1, m2, pred, timeoutMs = 8000) => {
  const dl = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < dl) {
    last = await b.eval(SNAP, m1, m2);
    if (pred(last)) return { ok: true, snap: last };
    await sleep(150);
  }
  return { ok: false, snap: last };
};

/** 打开练习视图第一张卡的 L3 页签，等**初始批次全部落地 + 2.6s 静默**，
 *  再把响应配置切换为 scenarioCfg 并清零计数。
 *  初始阶段一律用快速成功响应（不 carry 场景延迟——首轮教训：openL3 清掉了
 *  场景延迟 ⇒ S3/S4 的「在途检测」等到 8s 超时，修改落在响应之后，stale 场景空转）。 */
async function openL3(scenarioCfg = FAST) {
  Object.assign(cfg, FAST);           /* 初始批次：快速成功 */
  log.reqs = []; log.active = 0; log.maxActive = 0;
  await b.navigate(BASE, 2500);
  await waitFor(b, () => document.querySelectorAll('button').length > 0, { timeoutMs: 20000 });
  /* 首次访问（学习者尚无起点）才会看到起点屏；已有起点则刷新后直接进 Shell，
     不再绕「回首页→重选起点」——那会让 Shell 挂载两次、初始批次翻倍 */
  await b.eval(() => {
    const t = [...document.querySelectorAll('p,span,h6,div')].find(e => (e.textContent || '').trim() === '直接进入复分析学习阶段');
    if (!t) return false;
    let n = t; for (let i = 0; i < 6 && n; i++) { const btn = n.querySelector?.('button'); if (btn) { btn.click(); return true; } n = n.parentElement; }
    return false;
  });
  await waitFor(b, () => !!document.getElementById('study-scroll'), { timeoutMs: 30000 });
  await sleep(1000);
  /* 切到练习视图（两个视图常驻挂载，这里只切可见性；卡片在挂载时就已各发初始审查） */
  await b.eval(() => {
    const btn = [...document.querySelectorAll('button')].find(x => (x.textContent || '').trim().startsWith('练习'));
    if (btn) btn.click();
  });
  await waitFor(b, () => !!document.getElementById('proof-tasks'), { timeoutMs: 30000 });
  await sleep(600);
  /* 确保第一张卡在 L3 页签（多数卡 designatedLayer=L3 已就位；点一下幂等） */
  const clicked = await b.eval(() => {
    const card = document.querySelector('[id^=task-]');
    if (!card) return false;
    const tab = [...card.querySelectorAll('[role=tab]')].find(t => (t.textContent || '').includes('L3') && t.getAttribute('aria-disabled') !== 'true');
    if (!tab) return false;
    if (tab.getAttribute('aria-selected') !== 'true') tab.click();
    return true;
  });
  if (!clicked) throw new Error('未找到可用 L3 页签');
  await waitFor(b, () => {
    const card = [...document.querySelectorAll('[id^=task-]')].find(c => {
      const t = c.querySelector('[role=tab][aria-selected=true]');
      return t && (t.textContent || '').includes('L3');
    });
    return !!(card && card.querySelector('textarea'));
  }, { timeoutMs: 15000 });
  /* 初始批次（~9 张 designatedLayer=L3 卡各一发，无用户输入）：全部落地 + 静默 */
  const initOk = await waitReqs(l => l.reqs.length >= 1 && l.active === 0, 12000);
  const settle = await pollSnap(null, null, s => s.caption === '' || s.staleShown, 8000);
  const initCount = log.reqs.length;
  const initTaskKeys = [...new Set(log.reqs.map(r => r.taskKey))];
  let quietMs = 0;
  const quietDl = Date.now() + 25000;
  let seenN = log.reqs.length;
  while (Date.now() < quietDl) {
    await sleep(300);
    if (log.reqs.length === seenN && log.active === 0) {
      quietMs += 300;
      if (quietMs >= 2600) break;    /* > 去抖窗的静默 ⇒ 初始批次确定收尾 */
    } else { quietMs = 0; seenN = log.reqs.length; }
  }
  const quiesced = quietMs >= 2600;
  Object.assign(cfg, scenarioCfg);   /* 场景配置在静默后再生效（此刻无在途请求） */
  st(`openL3-clear init=${initCount} quiesced=${quiesced} delay=${cfg.delayMs}`);
  log.reqs = []; log.active = 0; log.maxActive = 0;
  return { initOk, settled: settle.ok, initCount, initTaskKeys, quiesced };
}

try {
  /* 唯一的 Fetch 拦截器（_browser.mjs 只把 requestPaused 派发给第一个注册的处理器，
     因此 review 与 progress 的分流必须在同一个处理器内完成） */
  await b.intercept('*', async (params) => {
    const url = params.request.url;
    if (!url.includes('/api/view/review')) {
      if (url.includes('/api/view/progress')) {
        if (params.request.method === 'POST') log.progressPosts++;
        else log.progressGets++;
      }
      return undefined;   /* 放行 */
    }
    log.active++;
    log.maxActive = Math.max(log.maxActive, log.active);
    const marker = markerOf();
    let taskKey = '?';
    try { taskKey = JSON.parse(params.request.postData || '{}').taskKey || '?'; } catch { /* ignore */ }
    log.reqs.push({ at: Date.now(), marker, taskKey, body: params.request.postData || '' });
    st(`review-enter ${marker} ${taskKey} active=${log.active} delay=${cfg.delayMs}`);
    await sleep(cfg.delayMs);
    log.active--;
    st(`review-exit ${marker} active=${log.active}`);
    if (cfg.fail) {
      /* 网络级失败：直接 failRequest（处理器返回后包装器会再 continueRequest，
         对已终结的请求必报错但被捕获忽略——不影响结果） */
      try { await b.send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'ConnectionReset' }); } catch { /* ignore */ }
      return { netFailed: true };
    }
    const body = cfg.status === 429
      ? JSON.stringify({ busy: true, error: '判卷排队已满，请稍后重试' })
      : cfg.status >= 400 ? JSON.stringify({ error: '内部错误' }) : okBody(marker);
    return { status: cfg.status, body, contentType: 'application/json; charset=utf-8' };
  });

  /* ============ 场景 1：去抖 >=2s，恰好一次 ============ */
  {
    const o = await openL3();
    const t0 = Date.now();
    st('s1-typed');
    const typed = await b.eval(SETFILL, 'qa-ring');
    await sleep(1150);                                   /* <2s：不得发请求 */
    const earlyCount = log.reqs.length;
    const fired = await waitReqs(l => l.reqs.length >= 1, 6000);
    const fireAt = log.reqs[0]?.at || 0;
    await sleep(900);                                    /* settle 后仍恰好一次 */
    ev.s1 = {
      open: o, typed, earlyCount, fired,
      fireDelayMs: fireAt - t0, total: log.reqs.length, maxActive: log.maxActive,
      body: log.reqs[0]?.body || '',
      reqs: log.reqs.map(({ at, marker, taskKey }) => ({ at, marker, taskKey }))
    };
    A.ok('去抖①：输入后 <2s 不发请求（1150ms 时计数为 0）', earlyCount === 0,
      `1150ms 时请求数=${earlyCount}`);
    A.ok('去抖②：>=2s 后发出请求且延迟不低于 2000-容差', fired && (fireAt - t0) >= DEBOUNCE_MS - TOL,
      `fire-输入间隔 ${fireAt - t0}ms（DEBOUNCE_MS=${DEBOUNCE_MS}, 容差 ${TOL}）`);
    A.ok('去抖③：settle 后恰好一次（无重复请求）', log.reqs.length === 1 && log.maxActive === 1,
      `总数=${log.reqs.length}，maxActive=${log.maxActive}`);
    let bodyOk = false; const bodyStr = ev.s1.body;
    try { const j = JSON.parse(bodyStr); bodyOk = typeof j.taskKey === 'string' && typeof j.code === 'string' && j.code.includes('qa-ring'); } catch { /* ignore */ }
    A.ok('请求体形状：{taskKey, code} 且 code 含新填内容', bodyOk,
      `body=${bodyStr.slice(0, 120)}`);
  }

  /* ============ 场景 2：停顿期内连续输入 → 计时重置，只发一次 ============ */
  {
    const o = await openL3();
    const t0 = Date.now();
    st('s2-typed-1');
    await b.eval(SETFILL, 'qa-a');
    await sleep(650);
    await b.eval(SETFILL, 'qa-b');       /* 重置计时 */
    const tLast = Date.now();
    await sleep(700);
    await b.eval(SETFILL, 'qa-c');       /* 再次重置 */
    const tLast2 = Date.now();
    await sleep(800);                    /* 距首输入 2150ms，距末次 800ms：仍不得发 */
    const midCount = log.reqs.length;
    const fired = await waitReqs(l => l.reqs.length >= 1, 8000);
    const fireAt = log.reqs[0]?.at || 0;
    await sleep(900);
    ev.s2 = { open: o, midCount, fired, fireAfterLastMs: fireAt - tLast2, total: log.reqs.length, t0, tLast, tLast2, reqs: log.reqs.map(({ at, marker, taskKey }) => ({ at, marker, taskKey })) };
    A.ok('连续输入①：停顿期内计数重置（距首输入 2150ms、距末次 800ms 仍 0 请求）', midCount === 0,
      `midCount=${midCount}（t0=${t0}, tLast2=${tLast2}, 采样点距首输入 2150ms）`);
    A.ok('连续输入②：只发一次且距末次输入 >=2000-容差', fired && log.reqs.length === 1 && (fireAt - tLast2) >= DEBOUNCE_MS - TOL,
      `总数=${log.reqs.length}，fire-末次输入=${fireAt - tLast2}ms`);
  }

  /* ============ 场景 3：单在途不排队（现实延迟 1200ms） ============ */
  {
    const o = await openL3({ delayMs: 1200, status: 200, fail: false });
    const t0 = Date.now();
    st('s3-typed');
    await b.eval(SETFILL, 'qa-solo');
    const inFlight = await waitReqs(l => l.reqs.length >= 1 && l.active >= 1, 8000);
    const tMod = Date.now();
    st('s3-inflight-detected');
    await b.eval(SETFILL, 'qa-solo-2');  /* 在途时修改 */
    st('s3-modify-done');
    await waitReqs(l => l.reqs.length >= 2 && l.active === 0, 12000);   /* 等两发都落地 */
    st('s3-both-done');
    const fire2At = log.reqs[1]?.at || 0;
    await sleep(400);
    ev.s3 = { open: o, inFlight, tMod, fire2AfterModMs: fire2At - tMod, total: log.reqs.length, maxActive: log.maxActive, reqs: log.reqs.map(({ at, marker, taskKey }) => ({ at, marker, taskKey })) };
    A.ok('单在途①：在途再触发不并发第二个请求（maxActive 恒 1）', inFlight && log.maxActive === 1,
      `inFlight=${inFlight}，maxActive=${log.maxActive}，总数=${log.reqs.length}`);
    A.ok('单在途②：第二发在修改后 >=2s 才发出（触发被去抖吸收，不排队）', inFlight && (fire2At - tMod) >= DEBOUNCE_MS - TOL,
      `第二发距修改 ${fire2At - tMod}ms`);
  }

  /* ============ 场景 4a：stale 语义（旧响应先到：标 stale 且最终被新结果取代） ============ */
  {
    const o = await openL3({ delayMs: 1200, status: 200, fail: false });
    st('s4a-typed');
    await b.eval(SETFILL, 'qa-stale-a');
    const inFlight = await waitReqs(l => l.reqs.length >= 1 && l.active >= 1, 8000);
    st('s4a-inflight-detected');
    const mkOld = log.reqs[0].marker;
    await b.eval(SETFILL, 'qa-stale-b');            /* 在途修改 → 旧响应将带 stale=true */
    st('s4a-modify-done');
    /* 等旧响应落地（stale 标签 + 旧 marker 可见），且要在新响应到达前观察到 */
    const staleSeen = await pollSnap(mkOld, null, s => s.staleShown && s.markerA, 9000);
    await waitReqs(l => l.reqs.length >= 2 && l.active === 0, 10000);
    const mkNewReal = log.reqs[1]?.marker || null;   /* 第二发已落地后才能取到 marker */
    await sleep(600);
    const fin = await b.eval(SNAP, mkOld, mkNewReal);
    ev.s4a = { open: o, inFlight, mkOld, mkNew: mkNewReal, staleSeen: staleSeen.ok, fin, reqs: log.reqs.map(({ at, marker, taskKey }) => ({ at, marker, taskKey })) };
    A.ok('stale①：在途修改后旧响应带 stale=true 且 UI 可见（结果已过期 + 旧诊断）', inFlight && staleSeen.ok,
      `inFlight=${inFlight}，stale 可见=${staleSeen.ok}（旧 marker=${mkOld}）`);
    A.ok('stale②：新结果到达后取代旧结果（显示新 marker、stale 标签消失、旧 marker 不再显示）',
      inFlight && fin.markerB && !fin.staleShown && !fin.markerA,
      `markerNew=${fin.markerB} stale=${fin.staleShown} markerOld=${fin.markerA}`);
  }

  /* ============ 场景 4b：乱序探针（旧响应晚到：不得覆盖已到达的新结果） ============ */
  {
    const o = await openL3({ delayMs: 3500, status: 200, fail: false });
    st('s4b-typed');
    await b.eval(SETFILL, 'qa-ooo-a');
    const inFlight = await waitReqs(l => l.reqs.length >= 1 && l.active >= 1, 8000);
    st('s4b-inflight-detected');
    const mkOld = log.reqs[0].marker;
    await b.eval(SETFILL, 'qa-ooo-b');              /* 在途修改 */
    st('s4b-modify-done');
    /* 第二发将在修改后 ~2s 发出：把它调成快响应（200ms）→ 新结果先到、旧的后到 */
    Object.assign(cfg, { delayMs: 200, status: 200, fail: false });
    await waitReqs(l => l.reqs.length >= 2, 10000);
    const mkNew = log.reqs[1]?.marker || null;
    /* 先确认新结果确实到达并显示过（fresh，无 stale 标签） */
    const freshShown = await pollSnap(mkOld, mkNew, s => s.markerB && !s.staleShown, 6000);
    /* 等旧响应（在途那个 3.5s 延迟的）落地：active 归零 */
    await waitReqs(l => l.active === 0, 12000);
    await sleep(1000);
    const fin = await b.eval(SNAP, mkOld, mkNew);
    ev.s4b = { open: o, inFlight, mkOld, mkNew, freshShown: freshShown.ok, fin, reqs: log.reqs.map(({ at, marker, taskKey }) => ({ at, marker, taskKey })) };
    A.ok('乱序：旧响应晚到不得覆盖新结果（最终应显示新 marker 且无 stale 标签）',
      inFlight && freshShown.ok && fin.markerB && !fin.staleShown && !fin.markerA,
      `新结果先到并显示过=${freshShown.ok}；最终 markerOld=${fin.markerA} markerNew=${fin.markerB} stale=${fin.staleShown}` +
      (fin.markerA && fin.staleShown ? ' ⇒ 旧响应把新结果顶掉了（产品缺陷，见台账）' : ''));
  }

  /* ============ 场景 5：失败静默但保留旧结果（429 / 500 / 网络中断） ============ */
  {
    const o = await openL3();
    /* 先取一次基线 progress（GET），并种一个成功审查结果 */
    const progBefore = await b.eval(`() => fetch('/api/view/progress').then(r => r.json()).then(j => JSON.stringify(j))`);
    st('s5-seed-typed');
    await b.eval(SETFILL, 'qa-keep');
    await waitReqs(l => l.reqs.length >= 1 && l.active === 0, 8000);
    const mkKeep = log.reqs[0].marker;
    const kept = await pollSnap(mkKeep, null, s => s.markerA, 6000);   /* 成功结果已显示 */

    const cases = [];
    const failCase = async (name, set) => {
      set();
      st('s5-case-' + name + '-typed');
      await b.eval(SETFILL, 'qa-keep-' + name);
      const arrived = await waitReqs(l => l.reqs.length >= 1 && l.active === 0, 8000);
      const backToDone = await pollSnap(mkKeep, null, s => s.caption === '' && s.markerA, 6000);
      const snap = backToDone.snap || {};
      cases.push({ name, arrived, backToDone: backToDone.ok, kept: !!snap.markerA, caption: snap.caption, backendDown: !!snap.backendDown, errorBoundary: !!snap.errorBoundary });
      log.reqs = [];   /* 每个失败例独立计数 */
      return backToDone.ok && !!snap.markerA;
    };
    const r429 = await failCase('429', () => Object.assign(cfg, { delayMs: 0, status: 429, fail: false }));
    const r500 = await failCase('500', () => Object.assign(cfg, { delayMs: 0, status: 500, fail: false }));
    const rNet = await failCase('netfail', () => Object.assign(cfg, { delayMs: 0, status: 200, fail: true }));
    const progAfter = await b.eval(`() => fetch('/api/view/progress').then(r => r.json()).then(j => JSON.stringify(j))`);
    ev.s5 = { open: o, keptShown: kept.ok, mkKeep, cases, progBefore, progAfter };
    A.ok('失败静默①：429 → state 回 done 且旧 review 保留', r429, JSON.stringify(cases[0]));
    A.ok('失败静默②：500 → state 回 done 且旧 review 保留（全局 backend-down 提示属产品设计，不计失败）', r500,
      JSON.stringify(cases[1]));
    A.ok('失败静默③：网络中断 → state 回 done 且旧 review 保留', rNet, JSON.stringify(cases[2]));
    A.ok('失败静默④：三次失败注入均不整页接管（无错误边界）', cases.every(c => !c.errorBoundary),
      JSON.stringify(cases.map(c => ({ n: c.name, eb: c.errorBoundary }))));
    A.ok('不写完成状态②：GET /api/view/progress 前后一致', progBefore === progAfter,
      `before=${String(progBefore).slice(0, 100)} after=${String(progAfter).slice(0, 100)}`);
  }

  /* ============ 场景 7：组件卸载后无在途回调改状态 ============ */
  {
    const o = await openL3();
    Object.assign(cfg, { delayMs: 3000, status: 200, fail: false });
    st('s7-typed');
    await b.eval(SETFILL, 'qa-unmount');
    const inFlight = await waitReqs(l => l.reqs.length >= 1 && l.active >= 1, 8000);
    st('s7-inflight-detected');
    const consoleBefore = b.consoleIssues.length;
    await b.eval(() => {
      const home = [...document.querySelectorAll('button')].find(x => (x.getAttribute('title') || '').includes('返回课程首页'));
      if (home) home.click();
    });
    st('s7-unmounted');
    const landed = await waitReqs(l => l.active === 0, 12000);   /* 延迟响应在卸载后落地 */
    await sleep(1200);
    const newLines = b.consoleIssues.slice(consoleBefore);
    const snap = await b.eval(SNAP, null, null);
    ev.s7 = { open: o, inFlight, landed, newLines, snap };
    A.ok('卸载①：在途响应落地后零未捕获异常 / 零 unmounted 告警（React 18 无该告警类，口径=零异常）',
      landed && !newLines.some(l => l.startsWith('[exception]') || /unmount|state update/i.test(l)),
      `落地=${landed}，新增控制台=${JSON.stringify(newLines)}`);
    A.ok('卸载②：卸载后页面仍可用（起点屏渲染、无错误边界）', snap.hasButtons && !snap.errorBoundary,
      `buttons=${snap.hasButtons} 边界=${snap.errorBoundary}`);
  }

  /* ============ 场景 8：全程控制台零未捕获异常 ============ */
  ev.consoleAll = b.consoleIssues.slice();
  A.ok('全程控制台零未捕获异常（Runtime.exceptionThrown）',
    !b.consoleIssues.some(l => l.startsWith('[exception]')),
    JSON.stringify(b.consoleIssues.filter(l => l.startsWith('[exception]')).slice(0, 3)));

  /* ============ 场景 6：不写完成状态（跨场景累计，放在最后统计） ============ */
  ev.s6 = { progressPosts: log.progressPosts, progressGets: log.progressGets };
  A.ok('不写完成状态①：全程零 POST /api/view/progress（实时审查不落任何完成态）',
    log.progressPosts === 0, `POST=${log.progressPosts}（GET=${log.progressGets} 属读路径，不计）`);
} finally {
  b.close();
}

dumpEvidence('frontend-livereview-stale.json', {
  hook: 'Channal_5_Windows/web/src/hooks/useLiveReview.js',
  constants: { DEBOUNCE_MS, TOL, staleText: STALE_TEXT },
  scenarios: ev,
  stamps
});

console.log(`INFO 场景计数：S1=${JSON.stringify(ev.s1 && { total: ev.s1.total, fireDelayMs: ev.s1.fireDelayMs })} S2=${JSON.stringify(ev.s2 && { total: ev.s2.total, fireAfterLastMs: ev.s2.fireAfterLastMs })} S3=${JSON.stringify(ev.s3 && { maxActive: ev.s3.maxActive, fire2AfterModMs: ev.s3.fire2AfterModMs })}`);
console.log(`INFO S4a=${JSON.stringify(ev.s4a && { inFlight: ev.s4a.inFlight, staleSeen: ev.s4a.staleSeen, fin: ev.s4a.fin })}`);
console.log(`INFO S4b=${JSON.stringify(ev.s4b && { inFlight: ev.s4b.inFlight, freshShown: ev.s4b.freshShown, fin: ev.s4b.fin })}`);
console.log(`INFO S5=${JSON.stringify(ev.s5 && ev.s5.cases)} progressBefore=${ev.s5?.progBefore} progressAfter=${ev.s5?.progAfter}`);
console.log(`INFO S7=${JSON.stringify(ev.s7 && { landed: ev.s7.landed, newLines: ev.s7.newLines })}`);
console.log(`INFO 控制台记录（全量）=${JSON.stringify(ev.consoleAll)}`);

A.finish();
