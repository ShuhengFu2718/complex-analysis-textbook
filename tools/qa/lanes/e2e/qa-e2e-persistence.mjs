/* qa-e2e-persistence.mjs —— e2e：学习数据持久化与恢复
 *
 * 覆盖点：
 *   ① 写入 progress / notes / bookmarks / answers / learnMode / learningEntry / gates，
 *      逐项确认写入响应结构正确；
 *   ② **独立客户端会话**回读：用另一个全新的 HTTP 客户端（不复用任何内存态）带同一
 *      learner cookie 读取，确认全部数据仍在；
 *   ③ **服务端落盘**回读：直接读泳道数据目录 <data>/learners/<learnerId>.json，
 *      确认服务端已把数据原子写到磁盘（而不是只在内存里）；
 *   ④ **独立进程读盘**（等价「重启服务后恢复」）：另起一个 node 进程，复用服务端自身的
 *      store.js 读取路径（同一 C5_DATA_DIR）读回该学习者，确认读到的内容与 HTTP 会话一致。
 *      —— 本泳道按规约不得启停服务，故以「冷进程从同一数据根读盘」等价替代重启验证。
 *
 * 运行：node qa-e2e-persistence.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import {
  isObj, isArr, isStr, stable, uuid,
  deriveTaskKey, deriveEntryKey,
  TASK_KEY_RE, ENTRY_KEY_RE, UNIT_KEY_RE,
  makeRecorder, readLearnerFile, readLearnerViaServerModule, learnerFile, dataDir
} from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-persistence.json');
console.log(`[qa-e2e-persistence] 端点：${BASE}｜数据根：${dataDir()}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

/* ---------------- 准备素材（任务键 / 知识点键 / 槽位 / 单元键） ---------------- */
const session1 = newClient(uuid());   /* 写入会话 */
const learnerId = session1.id;

async function get(p) {
  const r = await session1.get(p);
  return { status: r.status, json: r.json, text: r.text };
}
async function post(p, b) {
  const r = await session1.post(p, b);
  rec.add({ method: 'POST', path: p, request: b, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r) });
  return { status: r.status, json: r.json, text: r.text };
}

const planCh01 = (await get('/api/view/chapters/ch01/plan')).json;
const proofTasks = (planCh01?.proofTasks || []).filter(t => t.hasQuiz);
A.ok('取得证明任务键用于写入', proofTasks.length > 0, `proofTasks=${proofTasks.length}`);

const outline = (await get('/api/view/outline')).json;
const entryKeys = (outline?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey);
A.ok('取得知识点键用于写入', entryKeys.length > 0, `entryKeys=${entryKeys.length}`);

const units = (await get('/api/view/units/ch01')).json;
const unitKey = (units?.units || [])[0]?.unitKey || null;
A.ok('取得单元键用于写入关卡', UNIT_KEY_RE.test(unitKey || ''), String(unitKey));

/* 作答槽位：取关卡声明的 blanks（槽位与所属关卡配套） */
const quizOwner = proofTasks[0];
const quiz = (await get(`/api/view/quiz/${quizOwner?.taskKey}`)).json;
const blank = (quiz?.blanks || [])[0] || null;

/* 内部 stepId ↔ 不透明 taskKey 的映射（由 /api/outline 取 stepId，按服务端同一派生规则复算） */
const engineering = (await get('/api/outline')).json;
const stepToTask = new Map();   /* stepId → taskKey */
const taskToStep = new Map();   /* taskKey → stepId */
for (const c of (engineering?.chapters || [])) {
  for (const e of (c.entries || [])) {
    for (const s of (e.steps || [])) {
      const tk = deriveTaskKey(s.id);
      stepToTask.set(s.id, tk);
      taskToStep.set(tk, s.id);
    }
  }
}
A.ok('工程接口可取 stepId 并复算出不透明任务键', stepToTask.size > 0, `steps=${stepToTask.size}`);

/* 内部 entryId ↔ 不透明 entryKey 的映射（同源派生） */
const keyToEntry = new Map();
for (const c of (engineering?.chapters || [])) {
  for (const e of (c.entries || [])) keyToEntry.set(deriveEntryKey(e.id), e.id);
}

/* ---------------- ① 写入 ---------------- */
console.log('\n① 写入学习数据');
const writeTaskKeys = proofTasks.slice(0, 2).map(t => t.taskKey);
const writeEntryKeys = entryKeys.slice(0, 2);
const notesText = ['持久化测试笔记甲', '持久化测试笔记乙'];

for (const tk of writeTaskKeys) {
  const w = await post('/api/view/progress', { taskKey: tk, done: true });
  A.ok(`进度写入 ${tk} 返回 200`, w.status === 200, `status=${w.status}`);
  A.ok(`进度写入 ${tk} 回显正确`, w.json?.taskKey === tk && w.json?.done === true, JSON.stringify(w.json));
}
for (const t of notesText) {
  const w = await post('/api/view/notes', { taskKey: writeTaskKeys[0], text: t });
  A.ok(`笔记写入「${t}」返回 201`, w.status === 201, `status=${w.status}`);
  A.ok('笔记写入回显含 id/text/at', isStr(w.json?.id) && isStr(w.json?.text) && isStr(w.json?.at), JSON.stringify(w.json));
}
for (const ek of writeEntryKeys) {
  const w = await post('/api/view/bookmarks', { entryKey: ek });
  A.ok(`收藏写入 ${ek} 返回 200`, w.status === 200, `status=${w.status}`);
  A.ok(`收藏写入 ${ek} 回显含该知识点`, (w.json?.bookmarks || []).includes(ek), JSON.stringify(w.json?.bookmarks));
}
if (isObj(blank) && isStr(blank.layer) && isStr(blank.slotKey)) {
  const w = await post('/api/view/answers', {
    taskKey: quizOwner.taskKey, layer: blank.layer, slotKey: blank.slotKey, text: '持久化测试作答'
  });
  A.ok('作答写入返回 201', w.status === 201, `status=${w.status} body=${String(w.text || '').slice(0, 160)}`);
} else {
  A.ok('作答写入（关卡未声明槽位）', false, 'quiz.blanks 为空');
}
{
  const w = await post('/api/learnmode', { learnMode: 'L2' });
  A.ok('学习模式写入返回 200', w.status === 200, `status=${w.status}`);
  A.ok('学习模式回显 L2', w.json?.learnMode === 'L2', String(w.json?.learnMode));
}
{
  const w = await post('/api/view/learnentry', { learningEntry: 'lean' });
  A.ok('学习起点写入返回 200', w.status === 200, `status=${w.status}`);
}
if (UNIT_KEY_RE.test(unitKey || '')) {
  const w = await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true });
  A.ok('确认类关卡写入返回 200', w.status === 200, `status=${w.status}`);
  A.ok('关卡键为 scopeKey::read', w.json?.key === `${unitKey}::read`, String(w.json?.key));
}

/* ---------------- ② 独立客户端会话回读 ---------------- */
console.log('\n② 独立客户端会话回读');
const session2 = newClient(learnerId);   /* 全新客户端对象，无任何内存态共享 */
const read2 = async p => {
  const r = await session2.get(p);
  rec.add({ method: 'GET', path: p, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r) });
  return { status: r.status, json: r.json };
};

{
  const me = await read2('/api/me');
  A.ok('独立会话身份与写入会话一致', me.json?.learnerId === learnerId, String(me.json?.learnerId));

  const vp = await read2('/api/view/progress');
  A.ok('进度：两条写入均在', writeTaskKeys.every(tk => vp.json?.[tk]?.done === true),
    writeTaskKeys.map(tk => `${tk}=${JSON.stringify(vp.json?.[tk])}`).join(' '));

  const vn = await read2('/api/view/notes');
  A.ok('笔记：两条写入均在', notesText.every(t => (vn.json || []).some(n => n.text === t)),
    JSON.stringify((vn.json || []).map(n => n.text)));

  const vb = await read2('/api/view/bookmarks');
  A.ok('收藏：两条写入均在', writeEntryKeys.every(ek => (vb.json || []).includes(ek)),
    JSON.stringify(vb.json));

  const va = await read2('/api/view/answers');
  const answerKeys = Object.keys(va.json || {});
  A.ok('作答：写入仍在', answerKeys.some(k => k.startsWith(`${quizOwner.taskKey}::`)), answerKeys.join(','));
  A.ok('作答内容一致', answerKeys.some(k => va.json[k]?.text === '持久化测试作答'));

  const lm = await read2('/api/learnmode');
  A.ok('学习模式：L2 仍在', lm.json?.learnMode === 'L2', String(lm.json?.learnMode));

  const le = await read2('/api/view/learnentry');
  A.ok('学习起点：lean 仍在', le.json?.learningEntry === 'lean', String(le.json?.learningEntry));

  const vg = await read2('/api/view/gates');
  A.ok('确认类关卡：仍在', isObj(vg.json?.[`${unitKey}::read`]), JSON.stringify(vg.json));
}

/* ---------------- ③ 服务端落盘回读 ---------------- */
console.log('\n③ 服务端落盘回读');
const onDisk = readLearnerFile(learnerId);
A.ok('学习者数据文件已落盘', !!onDisk, learnerFile(learnerId));
if (onDisk) {
  A.ok('落盘文件为合法 JSON（无半写）', !onDisk.__corrupt, onDisk.__corrupt ? String(onDisk.raw).slice(0, 120) : '');
  const diskStepIds = writeTaskKeys.map(tk => taskToStep.get(tk)).filter(Boolean);
  A.ok('落盘：进度按内部 stepId 记账且 done=true',
    diskStepIds.every(sid => onDisk.progress?.[sid]?.done === true),
    diskStepIds.map(sid => `${sid}=${JSON.stringify(onDisk.progress?.[sid])}`).join(' '));
  A.ok('落盘：笔记两条均在', notesText.every(t => (onDisk.notes || []).some(n => n.text === t)),
    JSON.stringify((onDisk.notes || []).map(n => n.text)));
  const diskEntryIds = writeEntryKeys.map(ek => keyToEntry.get(ek)).filter(Boolean);
  A.ok('落盘：收藏按内部 entryId 记账且两条均在',
    diskEntryIds.length === writeEntryKeys.length && diskEntryIds.every(eid => (onDisk.bookmarks || []).includes(eid)),
    `${JSON.stringify(diskEntryIds)} vs ${JSON.stringify(onDisk.bookmarks)}`);
  A.ok('落盘：作答键为 stepId::layer::slotKey',
    Object.keys(onDisk.answers || {}).some(k => k.startsWith(`${taskToStep.get(quizOwner.taskKey)}::`)),
    Object.keys(onDisk.answers || {}).join(','));
  A.ok('落盘：学习模式 L2', onDisk.learnMode === 'L2', String(onDisk.learnMode));
  A.ok('落盘：学习起点 lean', onDisk.learningEntry === 'lean', String(onDisk.learningEntry));
  A.ok('落盘：确认类关卡', isObj(onDisk.gates?.[`${unitKey}::read`]), JSON.stringify(onDisk.gates));

  const st = fs.statSync(learnerFile(learnerId));
  A.ok('落盘文件修改时间在本轮测试内（证明是本次写入刷盘）',
    st.mtimeMs > Date.now() - 10 * 60 * 1000, new Date(st.mtimeMs).toISOString());
  A.ok('无残留 .tmp 临时文件', !fs.existsSync(learnerFile(learnerId) + '.tmp'));
}

/* ---------------- ④ 独立进程读盘（等价重启恢复） ---------------- */
console.log('\n④ 独立进程读盘（等价「服务重启后恢复」）');
{
  const fresh = readLearnerViaServerModule(learnerId);
  rec.add({ method: 'PROCESS', path: 'node -e readLearner(<id>)', status: 0, contentType: '', body: fresh });
  A.ok('独立进程可从数据根读回学习者（无模拟错误）', !fresh.error, String(fresh.error || ''));
  if (!fresh.error) {
    A.ok('独立进程读回：进度保留', writeTaskKeys.every(tk => fresh.progress?.[taskToStep.get(tk)]?.done === true),
      JSON.stringify(fresh.progress));
    A.ok('独立进程读回：笔记保留', notesText.every(t => (fresh.notes || []).some(n => n.text === t)));
    A.ok('独立进程读回：收藏保留', (fresh.bookmarks || []).length === writeEntryKeys.length);
    A.ok('独立进程读回：作答保留', Object.keys(fresh.answers || {}).length > 0);
    A.ok('独立进程读回：学习模式保留', fresh.learnMode === 'L2', String(fresh.learnMode));
    A.ok('独立进程读回：学习起点保留', fresh.learningEntry === 'lean', String(fresh.learningEntry));
    A.ok('独立进程读回：确认类关卡保留', isObj(fresh.gates?.[`${unitKey}::read`]));
  }
}

/* ---------------- ⑤ 独立进程读回 与 HTTP 会话读回 等价 ---------------- */
console.log('\n⑤ 两种回读口径等价');
{
  const s2 = newClient(learnerId);
  const hp = await s2.get('/api/view/progress');
  const onDiskNow = readLearnerFile(learnerId);
  const diskAsView = {};
  for (const [sid, v] of Object.entries(onDiskNow?.progress || {})) {
    const tk = deriveTaskKey(sid);
    if (tk) diskAsView[tk] = v;
  }
  A.ok('HTTP 会话读回 == 落盘文件投影（键与值逐项一致）',
    stable(hp.json) === stable(diskAsView),
    `http=${stable(hp.json).slice(0, 200)} disk=${stable(diskAsView).slice(0, 200)}`);
}

const evidence = rec.flush({ learnerId, dataDir: dataDir() });
console.log(`\n证据：${evidence}`);
A.finish();
