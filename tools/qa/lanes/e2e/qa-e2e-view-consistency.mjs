/* qa-e2e-view-consistency.mjs —— e2e：三视图状态一致（工程接口 ↔ 视图化接口 ↔ 视图化读投影）
 *
 * 产品把学习者界面上的「关联」统一收敛为不透明键（taskKey / entryKey / unitKey），
 * 而工程侧接口（/api/progress、/api/answers、/api/bookmarks、/api/notes）保留内部 stepId。
 * 两者必须是**同一份状态的两种投影**，不是两份独立数据。
 *
 * 覆盖点：
 *   ① /api/progress（stepId 键）↔ /api/view/progress（taskKey 键）：键集一一对应、值逐项相同；
 *   ② /api/answers ↔ /api/view/answers：键 <stepId|viewKey>::layer::slotKey 映射一致、值相同；
 *   ③ /api/bookmarks ↔ /api/view/bookmarks：集合等价（entryId ↔ entryKey）；
 *   ④ /api/notes ↔ /api/view/notes：同一条笔记的 id/text/at 相同，taskKey 与 stepId 对应；
 *   ⑤ 视图化读投影一致：/api/view/chapters/:ch、/api/view/outline、/api/view/chapters/:ch/plan
 *      三处的 done 标记，与 /api/progress 的完成态逐条一致；
 *   ⑥ 单元已读态（/api/view/units/:ch 的 read）与 /api/view/gates 的关卡记录一致；
 *   ⑦ 视图化响应不得出现内部标识（stepId/entryId 等）。
 *
 * 键派生口径：taskKey = 't-' + sha256(stepId).slice(0,8)；entryKey = 'e-' + sha256(entryId).slice(0,8)
 * （服务端 view-projector.js 的稳定派生；测试侧独立复算以校验「纯重命名」性质）
 *
 * 运行：node qa-e2e-view-consistency.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import {
  isObj, isArr, isStr, stable, uuid,
  deriveTaskKey, deriveEntryKey,
  TASK_KEY_RE, ENTRY_KEY_RE, UNIT_KEY_RE,
  scanInternal, makeRecorder
} from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-view-consistency.json');
console.log(`[qa-e2e-view-consistency] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const client = newClient(uuid());
async function get(p) {
  const r = await client.get(p);
  rec.add({ method: 'GET', path: p, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r) });
  return { status: r.status, json: r.json, text: r.text };
}
async function post(p, b) {
  const r = await client.post(p, b);
  rec.add({ method: 'POST', path: p, request: b, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r) });
  return { status: r.status, json: r.json, text: r.text };
}

/* ---------------- 素材与映射表 ---------------- */
const engineering = (await get('/api/outline')).json;
const stepToTask = new Map();
const taskToStep = new Map();
for (const c of (engineering?.chapters || [])) {
  for (const e of (c.entries || [])) {
    for (const s of (e.steps || [])) {
      const tk = deriveTaskKey(s.id);
      stepToTask.set(s.id, tk);
      taskToStep.set(tk, s.id);
    }
  }
}
const keyToEntry = new Map();
for (const c of (engineering?.chapters || [])) {
  for (const e of (c.entries || [])) keyToEntry.set(deriveEntryKey(e.id), e.id);
}
A.ok('可从工程接口复算全部不透明键映射', stepToTask.size > 0 && keyToEntry.size > 0,
  `steps=${stepToTask.size} entries=${keyToEntry.size}`);
A.ok('不透明任务键无碰撞', new Set(stepToTask.values()).size === stepToTask.size);
A.ok('不透明知识点键无碰撞', new Set(keyToEntry.keys()).size === keyToEntry.size);

const chapterKey = 'ch01';
const plan = (await get(`/api/view/chapters/${chapterKey}/plan`)).json;
const proofTasks = (plan?.proofTasks || []).filter(t => TASK_KEY_RE.test(t.taskKey || ''));
A.ok('取得证明任务键', proofTasks.length > 0, `n=${proofTasks.length}`);

/* ---------------- 写入一批状态 ---------------- */
console.log('\n⓪ 写入用于比对的状态');
const writeTasks = proofTasks.slice(0, 3).map(t => t.taskKey);
for (const tk of writeTasks) {
  const w = await post('/api/view/progress', { taskKey: tk, done: true });
  A.ok(`进度写入 ${tk} 成功`, w.status === 200 && w.json?.done === true, `status=${w.status}`);
}
const quizOwner = proofTasks.find(t => t.hasQuiz) || proofTasks[0];
const quiz = (await get(`/api/view/quiz/${quizOwner.taskKey}`)).json;
const blank = (quiz?.blanks || [])[0] || null;
if (isObj(blank)) {
  const w = await post('/api/view/answers', {
    taskKey: quizOwner.taskKey, layer: blank.layer, slotKey: blank.slotKey, text: '一致性测试作答'
  });
  A.ok('作答写入成功', w.status === 201, `status=${w.status}`);
}
const outlineView = (await get('/api/view/outline')).json;
const someEntryKey = (outlineView?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey).find(k => ENTRY_KEY_RE.test(k || ''));
if (someEntryKey) {
  const w = await post('/api/view/bookmarks', { entryKey: someEntryKey });
  A.ok('收藏写入成功', w.status === 200, `status=${w.status}`);
}
const wn = await post('/api/view/notes', { taskKey: writeTasks[0], text: '一致性测试笔记' });
A.ok('笔记写入成功', wn.status === 201, `status=${wn.status}`);
const unitsCh = (await get(`/api/view/units/${chapterKey}`)).json;
const aUnitKey = (unitsCh?.units || [])[0]?.unitKey || null;
if (UNIT_KEY_RE.test(aUnitKey || '')) {
  const w = await post('/api/view/gates', { scopeKey: aUnitKey, gate: 'read', done: true });
  A.ok('确认类关卡写入成功', w.status === 200, `status=${w.status}`);
}

/* ---------------- ① 进度：工程接口 ↔ 视图化接口 ---------------- */
console.log('\n① 进度双视图等价');
{
  const eng = (await get('/api/progress')).json;
  const view = (await get('/api/view/progress')).json;
  A.ok('两个进度接口均返回对象', isObj(eng) && isObj(view));

  const engKeys = Object.keys(eng || {});
  const viewKeys = Object.keys(view || {});
  A.ok('视图化进度键数与工程接口一致', viewKeys.length === engKeys.length,
    `view=${viewKeys.length} eng=${engKeys.length}`);
  A.ok('视图化进度键全部为不透明任务键', viewKeys.every(k => TASK_KEY_RE.test(k)),
    viewKeys.filter(k => !TASK_KEY_RE.test(k)).join(','));
  A.ok('工程接口键全部为内部 stepId（非不透明键）', engKeys.every(k => !TASK_KEY_RE.test(k)),
    engKeys.filter(k => TASK_KEY_RE.test(k)).join(','));

  const derived = engKeys.map(sid => deriveTaskKey(sid));
  A.ok('视图化键集 == 工程键集按派生规则重命名后的像', stable([...derived].sort()) === stable([...viewKeys].sort()),
    `派生=${derived.slice(0, 4).join(',')} 视图=${viewKeys.slice(0, 4).join(',')}`);
  const missing = derived.filter(k => !(k in (view || {})));
  A.ok('无工程侧完成项在视图侧丢失', missing.length === 0, missing.join(','));
  const extra = viewKeys.filter(k => !derived.includes(k));
  A.ok('无视图侧凭空多出的键', extra.length === 0, extra.join(','));

  const diff = [];
  for (const [sid, v] of Object.entries(eng || {})) {
    const tk = deriveTaskKey(sid);
    if (stable(view?.[tk]) !== stable(v)) diff.push(`${sid}→${tk}`);
  }
  A.ok('逐项值（done/at）完全相同', diff.length === 0, diff.join(','));
  A.ok('刚写入的 3 个任务在两个视图中均 done=true',
    writeTasks.every(tk => view?.[tk]?.done === true && eng?.[taskToStep.get(tk)]?.done === true));
}

/* ---------------- ② 作答双视图等价 ---------------- */
console.log('\n② 作答双视图等价');
{
  const eng = (await get('/api/answers')).json;
  const view = (await get('/api/view/answers')).json;
  const engKeys = Object.keys(eng || {});
  const viewKeys = Object.keys(view || {});
  A.ok('两个作答接口键数一致', viewKeys.length === engKeys.length, `view=${viewKeys.length} eng=${engKeys.length}`);
  const derived = engKeys.map(k => {
    const [sid, layer, slot] = k.split('::');
    const tk = deriveTaskKey(sid);
    return tk ? `${tk}::${layer}::${slot}` : null;
  }).filter(Boolean);
  A.ok('视图化作答键集 == 工程键集重命名后的像',
    stable([...derived].sort()) === stable([...viewKeys].sort()),
    `派生=${derived.join(',')} 视图=${viewKeys.join(',')}`);
  const diff = [];
  for (const k of engKeys) {
    const [sid, layer, slot] = k.split('::');
    const tk = deriveTaskKey(sid);
    if (!tk) continue;
    if (stable(view?.[`${tk}::${layer}::${slot}`]) !== stable(eng[k])) diff.push(k);
  }
  A.ok('逐条作答内容完全相同', diff.length === 0, diff.join(','));
}

/* ---------------- ③ 收藏双视图等价 ---------------- */
console.log('\n③ 收藏双视图等价');
{
  const eng = (await get('/api/bookmarks')).json;
  const view = (await get('/api/view/bookmarks')).json;
  A.ok('两个收藏接口均为数组', isArr(eng) && isArr(view));
  A.ok('收藏条数一致', eng.length === view.length, `eng=${eng.length} view=${view.length}`);
  A.ok('视图化收藏键全部为不透明知识点键', view.every(k => ENTRY_KEY_RE.test(k)), view.filter(k => !ENTRY_KEY_RE.test(k)).join(','));
  const derived = eng.map(eid => deriveEntryKey(eid));
  A.ok('视图化收藏集合 == 工程收藏集合重命名后的像',
    stable([...derived].sort()) === stable([...view].sort()),
    `派生=${derived.join(',')} 视图=${view.join(',')}`);
}

/* ---------------- ④ 笔记双视图等价 ---------------- */
console.log('\n④ 笔记双视图等价');
{
  const eng = (await get('/api/notes')).json;
  const view = (await get('/api/view/notes')).json;
  A.ok('两个笔记接口均为数组', isArr(eng) && isArr(view));
  A.ok('笔记条数一致', eng.length === view.length, `eng=${eng.length} view=${view.length}`);
  const diff = [];
  for (const n of eng) {
    const v = (view || []).find(x => x.id === n.id);
    if (!v) { diff.push(`${n.id}(缺失)`); continue; }
    const expectTk = n.stepId ? deriveTaskKey(n.stepId) : null;
    if (v.text !== n.text || v.at !== n.at || (v.taskKey || null) !== expectTk) {
      diff.push(`${n.id}(taskKey=${v.taskKey} 期望=${expectTk})`);
    }
  }
  A.ok('逐条笔记 id/text/at 与 taskKey↔stepId 映射一致', diff.length === 0, diff.join(','));
  A.ok('视图化笔记不泄露 stepId', scanInternal(JSON.stringify(view)).length === 0,
    scanInternal(JSON.stringify(view)).join(','));
}

/* ---------------- ⑤ 视图化读投影一致 ---------------- */
console.log('\n⑤ 视图化读投影一致（章节条目 / 目录 / 任务清单）');
{
  const eng = (await get('/api/progress')).json;
  const doneSet = new Set(Object.entries(eng || {}).filter(([, v]) => v?.done === true).map(([sid]) => sid));

  const chView = (await get(`/api/view/chapters/${chapterKey}`)).json;
  const chTasks = (chView?.entries || []).flatMap(e => e.tasks || []);
  const chBad = chTasks.filter(t => {
    const sid = taskToStep.get(t.taskKey);
    return !sid || (t.done === true) !== doneSet.has(sid);
  });
  A.ok('章节条目视图的 done 与工程进度逐条一致', chBad.length === 0 && chTasks.length > 0,
    `tasks=${chTasks.length} 不一致=${chBad.length}`);

  const olView = (await get('/api/view/outline')).json;
  const olTasks = (olView?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).flatMap(e => e.tasks || []);
  const olBad = olTasks.filter(t => {
    const sid = taskToStep.get(t.taskKey);
    return !sid || (t.done === true) !== doneSet.has(sid);
  });
  A.ok('目录视图的 done 与工程进度逐条一致', olBad.length === 0 && olTasks.length > 0,
    `tasks=${olTasks.length} 不一致=${olBad.length}`);

  const planView = (await get(`/api/view/chapters/${chapterKey}/plan`)).json;
  const planTasks = planView?.proofTasks || [];
  const planBad = planTasks.filter(t => {
    const sid = taskToStep.get(t.taskKey);
    return !sid || (t.done === true) !== doneSet.has(sid);
  });
  A.ok('任务清单视图的 done 与工程进度逐条一致', planBad.length === 0 && planTasks.length > 0,
    `tasks=${planTasks.length} 不一致=${planBad.length}`);
  A.ok('任务清单计数 proofDone 与 done 实际条数一致',
    planView?.counts?.proofDone === planTasks.filter(t => t.done === true).length,
    `counts=${JSON.stringify(planView?.counts)}`);
  A.ok('任务清单计数 proofTotal 与任务条数一致',
    planView?.counts?.proofTotal === planTasks.length);
}

/* ---------------- ⑥ 单元已读态 ↔ 关卡记录 ---------------- */
console.log('\n⑥ 单元已读态与关卡记录一致');
{
  const gates = (await get('/api/view/gates')).json;
  const units = (await get(`/api/view/units/${chapterKey}`)).json;
  const bad = (units?.units || []).filter(u => {
    const g = gates?.[`${u.unitKey}::read`];
    const readByGate = !!g;
    return (u.read === true) !== readByGate;
  });
  A.ok('单元 read 与 gates[unitKey::read] 一一对应', bad.length === 0,
    bad.map(u => `${u.unitKey}(read=${u.read})`).join(','));
  A.ok('刚写入关卡的单元 read=true',
    UNIT_KEY_RE.test(aUnitKey || '') && (units?.units || []).find(u => u.unitKey === aUnitKey)?.read === true,
    `unitKey=${aUnitKey}`);
  A.ok('关卡记录含 at 时间戳', isObj(gates?.[`${aUnitKey}::read`]) && isStr(gates[`${aUnitKey}::read`].at));
}

/* ---------------- ⑦ 视图化响应零内部标识 ---------------- */
console.log('\n⑦ 视图化响应零内部标识');
{
  const paths = [
    '/api/view/progress', '/api/view/answers', '/api/view/bookmarks', '/api/view/notes',
    '/api/view/gates', '/api/view/outline', `/api/view/chapters/${chapterKey}`,
    `/api/view/chapters/${chapterKey}/plan`, `/api/view/units/${chapterKey}`
  ];
  const hits = [];
  for (const p of paths) {
    const r = await get(p);
    const h = scanInternal(r.text ?? '');
    if (h.length) hits.push(`${p}:${h.join(',')}`);
  }
  A.ok('九个视图化接口响应均零内部标识', hits.length === 0, hits.join(' | '));
}

const evidence = rec.flush();
console.log(`\n证据：${evidence}`);
A.finish();
