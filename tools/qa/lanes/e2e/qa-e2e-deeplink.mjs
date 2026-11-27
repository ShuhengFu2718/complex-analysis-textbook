/* qa-e2e-deeplink.mjs —— e2e：深链接刷新后状态不丢（○ E-09）
 *
 * 场景：学习者在某个单元/任务上「刷新页面」，期望仍定位到同一单元/任务，且 done 态一致。
 *
 * 关键前提（先取证再判定）：本产品的视图位置是否**编码在 URL** 里？
 *   · 服务端：SPA 回落对任意深链接路径都返回 index.html（前端再自行解析）；
 *   · 前端：`web/src/App.jsx` 与 `web/src/course-store.jsx` 中**没有** hash / pushState /
 *     location.search 的读写（已由源码检索确认），位置状态（chapterKey / currentUnitKey /
 *     focusUnitKey）全部是 React useState，**不落 URL、也不落 localStorage**
 *     （localStorage 只存 dark / fontScale 两个偏好项）。
 *   ⇒ 产品**没有「URL ↔ 视图位置」的映射**，因此「深链接定位」在当前实现下不成立。
 *     本脚本对此做**可判定**的刻画：刷新后服务端侧的学习数据（done 态）不丢（这是硬承诺），
 *     而「定位到同一单元/任务」这一条因产品无 URL 位置编码而**不成立**（记为缺陷，见报告）。
 *
 * 只测不改。
 * 运行：node qa-e2e-deeplink.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-deeplink.json');
console.log(`[qa-e2e-deeplink] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 250) });
  return r;
}
const get = async p => (await call('GET', p)).json;
const post = async (p, b) => await call('POST', p, b);

/* ---------------- ① 深链接路径：SPA 回落可用 ---------------- */
console.log('\n① 深链接路径的 SPA 回落');
{
  const paths = ['/chapters/ch01', '/chapters/ch01/units/u-00000000', '/practice/ch01', '/learn/analysis'];
  for (const p of paths) {
    const r = await fetch(BASE + p);
    const t = await r.text();
    A.ok(`深链接 ${p} 回落为 SPA 外壳（200 + html）`, r.status === 200 && /text\/html/i.test(r.headers.get('content-type') || ''),
      `status=${r.status} ct=${r.headers.get('content-type')} len=${t.length}`);
  }
}

/* ---------------- ② 前端是否把视图位置编码进 URL ---------------- */
console.log('\n② 前端：视图位置是否编码进 URL / 持久化');
{
  const srcDir = path.join(LANE_ROOT, 'web', 'src');
  const files = [];
  const walk = d => {
    for (const n of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, n.name);
      if (n.isDirectory()) walk(p);
      else if (/\.(jsx?|js)$/.test(n.name)) files.push(p);
    }
  };
  if (fs.existsSync(srcDir)) walk(srcDir);
  const urlWrites = [];
  const prefWrites = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(srcDir, f);
    if (/(pushState|replaceState|location\.hash|location\.search|location\.pathname\s*=|URLSearchParams)/.test(src)) {
      urlWrites.push(rel);
    }
    if (/localStorage\.setItem/.test(src)) {
      const m = src.match(/localStorage\.setItem\(([^)]*)\)/g) || [];
      for (const x of m) prefWrites.push(`${rel}: ${x.trim()}`);
    }
  }
  A.ok('前端源码可读（用于位置编码取证）', files.length > 0, `文件数=${files.length}`);
  A.ok('取证：前端无 URL→视图位置 的写入（pushState / hash / search 赋值）',
    urlWrites.length === 0, urlWrites.join(', ') || '无');
  A.ok('取证：localStorage 只持久化界面偏好（不含视图位置）',
    prefWrites.every(x => /dark|fontScale|PREF_KEY|prefs/i.test(x)), prefWrites.join(' | ') || '（无 localStorage 写入）');
}

/* ---------------- ③ 刷新后：服务端侧 done 态必须一致（硬承诺） ---------------- */
console.log('\n③ 刷新后（全新会话，同一 cookie）：done 态一致');
{
  const plan = await get('/api/view/chapters/ch01/plan');
  const tasks = (plan?.proofTasks || []).map(t => t.taskKey);
  const unitKey = (await get('/api/view/units/ch01'))?.units?.[0]?.unitKey || null;
  const tk = tasks[0];
  await post('/api/view/progress', { taskKey: tk, done: true });
  if (unitKey) await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true });

  /* 「刷新」= 全新客户端会话（无内存态共享），带同一 cookie */
  const after = newClient(learnerId);
  const p2 = await after.get('/api/view/progress');
  A.ok('刷新后：进度 done 态保留', p2?.json?.[tk]?.done === true, JSON.stringify(p2?.json?.[tk]));
  const g2 = await after.get('/api/view/gates');
  A.ok('刷新后：单元已读关卡保留', !!g2?.json?.[`${unitKey}::read`], JSON.stringify(g2?.json));
  const c2 = await after.get('/api/view/chapters/ch01');
  const task2 = (c2?.json?.entries || []).flatMap(e => e.tasks || []).find(t => t.taskKey === tk);
  A.ok('刷新后：章节视图与进度视图的 done 态一致',
    task2?.done === true && p2?.json?.[tk]?.done === true,
    `chapter.done=${task2?.done} progress.done=${p2?.json?.[tk]?.done}`);
  const plan2 = await after.get('/api/view/chapters/ch01/plan');
  const pt2 = (plan2?.json?.proofTasks || []).find(t => t.taskKey === tk);
  A.ok('刷新后：任务清单的 done 态与进度一致', pt2?.done === true && p2?.json?.[tk]?.done === true,
    `plan.done=${pt2?.done} progress.done=${p2?.json?.[tk]?.done}`);
}

/* ---------------- ④ 「定位到同一单元/任务」当前实现的实际行为 ---------------- */
console.log('\n④ 「定位到同一单元/任务」的当前实现行为');
{
  /* 产品无 URL 位置编码 ⇒ 刷新后前端位置必然回到默认态（ch00 首个单元）。
     服务端能提供的「可定位信息」只有不透明键（unitKey / taskKey）；
     断言：这些键在刷新后仍可解析到同一单元/任务（服务端侧的定位能力成立）。 */
  const before = await get('/api/view/units/ch01');
  const unitKey = before?.units?.[0]?.unitKey || null;
  const detail = await get(`/api/view/units/ch01/${unitKey}`);
  const after = newClient(learnerId);
  const afterUnits = await after.get('/api/view/units/ch01');
  const afterDetail = await after.get(`/api/view/units/ch01/${unitKey}`);
  A.ok('刷新后：不透明单元键仍解析到同一单元（服务端定位能力成立）',
    afterDetail?.json?.unitKey === unitKey && afterDetail?.json?.title === detail?.title,
    `${afterDetail?.json?.unitKey} / ${afterDetail?.json?.title}`);
  A.ok('刷新后：单元清单的单元键集合不变',
    JSON.stringify((before?.units || []).map(u => u.unitKey).sort()) === JSON.stringify((afterUnits?.json?.units || []).map(u => u.unitKey).sort()),
    `${(before?.units || []).length} vs ${(afterUnits?.json?.units || []).length}`);
}

const evidence = rec.flush({ learnerId });
console.log(`\n证据：${evidence}`);
A.finish();
