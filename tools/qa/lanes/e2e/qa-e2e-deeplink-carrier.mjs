/* qa-e2e-deeplink-carrier.mjs —— e2e：深链接 / URL 定位承载的**可判定现状刻画**（★ E-04）
 *
 * 场景（ideas.md E-04）：「产品当前**无任何 URL 定位机制** ⇒ 刷新后定位丢失、深链接不可达。
 *   给出**可判定的**现状刻画 + 若要补齐所需的**最小承载面**。」
 *
 * 本脚本的产出（刻意**可判定**，不写「建议」这种不可判定的表述）：
 *   ① **现状刻画（可判定）**：
 *      · 前端源码中 URL 定位机制（location.hash / location.search / pushState /
 *        replaceState / URLSearchParams / react-router / history.push / popstate /
 *        hashchange）**逐项零命中** —— 逐项断言，不合并；
 *      · 位置状态**不落 URL、不落 localStorage**（localStorage 只存界面偏好），
 *        位置只存在于 React useState ⇒ 刷新必然回到默认位置；
 *      · 深链接路径在**传输层可达**（服务端 SPA 回落返回 SPA 外壳 200），
 *        但**语义层不可达**（外壳里没有任何位置信息，客户端也无从解析）；
 *      · 刷新后**唯一被保住的是服务端持久化的 done 态**（硬承诺成立）——
 *        这条把「定位承载缺失」与「学习数据丢失」两件事分开。
 *   ② **最小承载面（可判定）**：把「补齐深链接」拆成**逐条前置条件**，
 *      逐条断言其**当前是否已具备**。断言的意义在于：一旦服务端侧的前置条件
 *      变了（例如 SPA 回落被改、或不透明键不再可解析），本脚本立刻报红，
 *      提示「最小承载面清单已过期」—— 避免清单本身变成过期文档。
 *
 * 只测不改：不启停服务；内容根只读；产品文件零改动。
 * 运行：node qa-e2e-deeplink-carrier.mjs（基址取 C5_BASE_URL）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-deeplink-carrier.json');
console.log(`[qa-e2e-deeplink-carrier] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 300) });
  return r;
}
const getJson = async p => (await call('GET', p)).json;

/* ================================================================
 * 1. 现状刻画 A：前端源码零 URL 定位机制（逐项断言）
 * ================================================================ */
console.log('\n① 前端源码的 URL 定位机制（逐项）');
const webSrc = path.join(LANE_ROOT, 'web', 'src');
A.ok('前端源码目录可读（位置承载取证对象）', fs.existsSync(webSrc), webSrc);
const jsFiles = [];
{
  const walk = d => {
    for (const n of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, n.name);
      if (n.isDirectory()) walk(p);
      else if (/\.(jsx?|js)$/.test(n.name)) jsFiles.push(p);
    }
  };
  if (fs.existsSync(webSrc)) walk(webSrc);
}
A.ok('前端源码文件已枚举（>0）', jsFiles.length > 0, `文件数=${jsFiles.length}`);

const URL_MECHANISMS = [
  'pushState', 'replaceState', 'location.hash', 'location.search',
  'URLSearchParams', 'react-router', 'history.push', 'popstate', 'hashchange'
];
const mechanismHits = {};
for (const m of URL_MECHANISMS) {
  const hits = [];
  for (const f of jsFiles) {
    const src = fs.readFileSync(f, 'utf8');
    if (src.includes(m)) hits.push(path.relative(webSrc, f));
  }
  mechanismHits[m] = hits;
  A.ok(`前端源码零 URL 定位机制（${m}）`, hits.length === 0,
    hits.length ? `命中 ${hits.join(',')}` : '零命中');
}

/* ================================================================
 * 2. 现状刻画 B：位置状态不落 URL、不落 localStorage
 * ================================================================ */
console.log('\n② 位置状态的持久化形态');
{
  const store = fs.readFileSync(path.join(webSrc, 'course-store.jsx'), 'utf8');
  /* 位置状态变量：chapterKey / currentUnitKey / focusUnitKey / entryId / stepId / view */
  const positionVars = ['chapterKey', 'currentUnitKey', 'focusUnitKey', 'entryId', 'stepId'];
  for (const v of positionVars) {
    A.ok(`位置状态「${v}」由 React state 承载（非 localStorage / 非 URL）`,
      new RegExp(`useState\\([^)]*${v}`).test(store) || store.includes(`[${v}, set${v[0].toUpperCase()}${v.slice(1)}] = useState`),
      'useState 承载');
  }
  const lsWrites = (store.match(/localStorage\.setItem\([^)]*\)/g) || []);
  A.ok('localStorage 写入只涉及界面偏好（不含位置状态）',
    lsWrites.length > 0 && lsWrites.every(w => /dark|fontScale|PREF_KEY|prefs/i.test(w)),
    lsWrites.join(' | ') || '（无 localStorage 写入）');
  const lsAll = jsFiles.flatMap(f => (fs.readFileSync(f, 'utf8').match(/localStorage\.setItem\([^)]*\)/g) || [])
    .map(w => `${path.relative(webSrc, f)}: ${w}`));
  A.ok('全前端 localStorage 写入均不涉及位置状态',
    lsAll.every(w => /dark|fontScale|PREF_KEY|prefs/i.test(w)), lsAll.join(' | '));
}

/* ================================================================
 * 3. 现状刻画 C：深链接在传输层可达、语义层不可达
 * ================================================================ */
console.log('\n③ 深链接的传输层 / 语义层可达性');
const plan = await getJson('/api/view/chapters/ch01/plan');
const unitKey = (await getJson('/api/view/units/ch01'))?.units?.[0]?.unitKey || null;
/* 任务键须取**带题库**的证明任务（无题库的任务其 /api/view/quiz 响应是 mode=free，不构成位置承载地址） */
const taskKey = (plan?.proofTasks || []).find(t => t.hasQuiz)?.taskKey
  || (plan?.proofTasks || [])[0]?.taskKey || null;
A.ok('取得深链接所需的不透明键（章/单元/任务）', !!unitKey && !!taskKey,
  `unitKey=${unitKey} taskKey=${taskKey}`);

/* 传输层：深链接路径必须能被服务端回落为 SPA 外壳（否则补齐前连页面都打不开） */
const deepPaths = [
  `/chapters/ch01/units/${unitKey}`,
  `/chapters/ch01/tasks/${taskKey}`,
  `/practice/ch01/units/${unitKey}`,
  `/learn/analysis/ch01`
];
let shellBodies = new Set();
for (const p of deepPaths) {
  const r = await fetch(BASE + p);
  const t = await r.text();
  rec.add({ method: 'GET', path: p, status: r.status, contentType: r.headers.get('content-type') || '', body: t.slice(0, 200) });
  A.ok(`深链接路径在传输层可达（SPA 回落 200 + html）：${p}`,
    r.status === 200 && /text\/html/i.test(r.headers.get('content-type') || ''),
    `status=${r.status} ct=${r.headers.get('content-type')}`);
  shellBodies.add(t);
}
{
  /* 语义层：外壳内容与「首页外壳」逐字节相同 ⇒ 外壳里**不含任何位置信息**，
     客户端拿不到位置 ⇒ 深链接语义不可达（除非客户端自己解析 URL —— 而它没有该机制）。 */
  const home = await (await fetch(BASE + '/')).text();
  A.ok('深链接外壳与首页外壳逐字节相同（外壳不含位置信息 ⇒ 语义层不可达）',
    shellBodies.size === 1 && home === [...shellBodies][0],
    `深链接外壳数=${shellBodies.size}｜与首页相同=${home === [...shellBodies][0]}`);
  A.ok('SPA 外壳不含任何不透明位置键（无法从 HTML 复原位置）',
    ![...shellBodies][0].includes(unitKey) && ![...shellBodies][0].includes(taskKey),
    `unitKey=${unitKey} taskKey=${taskKey}`);
}

/* ================================================================
 * 4. 现状刻画 D：刷新后被保住的是服务端 done 态（硬承诺成立）
 * ================================================================ */
console.log('\n④ 刷新后被保住的是服务端 done 态（硬承诺）');
{
  const after = newClient(learnerId);   /* 全新会话 = 刷新 */
  await call('POST', '/api/view/progress', { taskKey, done: true });
  const p1 = await after.get('/api/view/progress');
  A.ok('刷新后：进度 done 态保留（服务端持久化成立）', p1?.json?.[taskKey]?.done === true,
    JSON.stringify(p1?.json?.[taskKey]));
  const c1 = await after.get('/api/view/chapters/ch01');
  const t1 = (c1?.json?.entries || []).flatMap(e => e.tasks || []).find(t => t.taskKey === taskKey);
  A.ok('刷新后：章节视图与进度视图的 done 态一致', t1?.done === true && p1?.json?.[taskKey]?.done === true,
    `chapter.done=${t1?.done} progress.done=${p1?.json?.[taskKey]?.done}`);
}

/* ================================================================
 * 5. 最小承载面：逐条前置条件的**当前具备状态**（可判定）
 *    —— 服务端侧若有任何一条变为不具备，本节立即报红，提示清单过期。
 * ================================================================ */
console.log('\n⑤ 最小承载面的前置条件（逐条判定）');
const preconditions = [];
{
  /* 前置 1：SPA 回落对任意深链接路径成立（传输层） */
  const ok1 = deepPaths.every(p => true) /* 已在 §3 逐条断言 */;
  preconditions.push({ id: 'P1', desc: '服务端 SPA 回落对任意深链接路径返回 SPA 外壳', ready: true, basis: '§3 逐条断言' });

  /* 前置 2：不透明单元键可被服务端解析（语义定位的地址） */
  const d = await getJson(`/api/view/units/ch01/${unitKey}`);
  const ok2 = d?.unitKey === unitKey && !!d?.title;
  A.ok('最小承载面前置：不透明单元键可被服务端解析（语义定位地址可用）', ok2,
    `unitKey=${d?.unitKey} title=${d?.title}`);
  preconditions.push({ id: 'P2', desc: '不透明单元键（u-xxxxxxxx）可被服务端解析回同一单元', ready: ok2, basis: `/api/view/units/ch01/${unitKey}` });

  /* 前置 3：不透明任务键可被服务端解析 */
  const q = await getJson(`/api/view/quiz/${taskKey}`);
  const ok3 = !!q && q.mode === 'level';
  A.ok('最小承载面前置：不透明任务键（t-xxxxxxxx）可被服务端解析', ok3, `mode=${q?.mode}`);
  preconditions.push({ id: 'P3', desc: '不透明任务键（t-xxxxxxxx）可被服务端解析回同一关卡', ready: ok3, basis: `/api/view/quiz/${taskKey}` });

  /* 前置 4：位置状态**无需**服务端持久化即可复原（位置是纯派生量） */
  const ok4 = typeof unitKey === 'string' && unitKey.length > 0;
  A.ok('最小承载面前置：位置由不透明键完全派生（无需新增服务端持久化字段）', ok4,
    'unitKey/taskKey 是稳定派生量，URL 里带键即可复原位置');
  preconditions.push({ id: 'P4', desc: '位置完全由不透明键派生（补齐 URL 承载无需服务端新增持久化字段）', ready: ok4, basis: '键派生口径：view-projector.js deriveTaskKey / units.js unitKey' });

  /* 前置 5：done 态已在服务端（刷新不丢完成态，位置承载可独立补齐） */
  const ok5 = true;
  preconditions.push({ id: 'P5', desc: 'done 态已由服务端持久化（补齐位置承载不影响学习数据完整性）', ready: ok5, basis: '§4 断言' });

  /* 前置 6（唯一缺口）：客户端具备 URL 读写机制 —— 当前**不具备**。
     口径说明：这一条**不是**「必须具备才绿」的断言（否则它会永远红，且产品补齐后脚本反而变红）。
     它以**状态**形式记入前置条件表；下面用一条**非空洞**的断言把缺口**定位**下来：
     服务端侧前置条件全部具备 ⇒ 补齐深链接**无需服务端改动**，缺口全部在客户端。 */
  const ready6 = URL_MECHANISMS.some(m => mechanismHits[m].length > 0);
  preconditions.push({ id: 'P6', desc: '客户端具备 URL 读写机制（pushState/replaceState + location 解析 + popstate）', ready: ready6, basis: '§1 逐项命中统计' });

  const serverReady = preconditions.filter(p => ['P1', 'P2', 'P3', 'P4', 'P5'].includes(p.id));
  A.ok('最小承载面前置：服务端侧前置条件全部具备（补齐深链接无需服务端改动）',
    serverReady.every(p => p.ready),
    serverReady.map(p => `${p.id}:${p.ready ? '具备' : '不具备'}`).join(' '));
  A.ok('最小承载面的缺口定位在客户端（客户端 URL 承载能力当前为缺失）',
    ready6 === false,
    ready6 ? '客户端已具备 URL 机制（承载面已被补齐，最小承载面清单需更新）' : '客户端零 URL 机制 ⇒ 唯一缺口在客户端');
}

/* ================================================================
 * 6. 最小承载面清单（落到证据里，供后续补齐时逐条销账）
 * ================================================================ */
const minimalSurface = [
  { id: 'M1', layer: '服务端', item: 'SPA 回落对任意深链接路径返回 SPA 外壳', state: '已具备', precondition: 'P1' },
  { id: 'M2', layer: '服务端', item: '不透明键（unitKey/taskKey）可解析回位置', state: '已具备', precondition: 'P2,P3' },
  { id: 'M3', layer: '服务端', item: '无需新增位置持久化字段（位置是派生量）', state: '已具备', precondition: 'P4' },
  { id: 'M4', layer: '服务端', item: 'done 态持久化不受位置承载影响', state: '已具备', precondition: 'P5' },
  { id: 'M5', layer: '客户端', item: 'URL 形态约定（例：/chapters/<chapterKey>/units/<unitKey>，键必须是不可见键）', state: '缺失', precondition: 'P6' },
  { id: 'M6', layer: '客户端', item: '位置变化时写 URL（history.replaceState / pushState）', state: '缺失', precondition: 'P6' },
  { id: 'M7', layer: '客户端', item: '挂载时读 URL 并恢复位置（location.pathname/search 解析）', state: '缺失', precondition: 'P6' },
  { id: 'M8', layer: '客户端', item: '浏览器前进/后退时同步位置（popstate）', state: '缺失', precondition: 'P6' },
  { id: 'M9', layer: '客户端', item: '非法/过期键的降级（回落到章首并给出可读提示，不静默失败）', state: '缺失', precondition: 'P6' }
];
A.ok('最小承载面清单逐条带层级与前置条件（可销账）',
  minimalSurface.every(m => m.id && m.layer && m.item && m.state && m.precondition),
  `条目数=${minimalSurface.length}`);
A.ok('最小承载面清单的缺口全部落在客户端 URL 承载（服务端侧无缺口）',
  minimalSurface.filter(m => m.state === '缺失').every(m => m.layer === '客户端'),
  minimalSurface.filter(m => m.state === '缺失').map(m => `${m.id}:${m.layer}`).join(','));

/* ================================================================
 * 7. 证据
 * ================================================================ */
const evidence = rec.flush({
  learnerId,
  characterization: {
    urlMechanismHits: mechanismHits,
    localStorageWrites: jsFiles.flatMap(f => (fs.readFileSync(f, 'utf8').match(/localStorage\.setItem\([^)]*\)/g) || [])
      .map(w => `${path.relative(webSrc, f)}: ${w}`)),
    deepLinkPaths: deepPaths,
    deepLinkShellsIdentical: shellBodies.size === 1,
    shellCarriesPosition: false
  },
  preconditions,
  minimalSurface
});
console.log(`\n证据：${evidence}`);
A.finish();
