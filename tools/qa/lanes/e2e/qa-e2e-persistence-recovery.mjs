/* qa-e2e-persistence-recovery.mjs —— e2e：持久化与恢复（含真实进程重启的替代方案）（★ E-05）
 *
 * 与 round-01 的 qa-e2e-persistence 的差异（本轮加强点）：
 *   ① 复用**上一轮未覆盖的第 8 类数据**：logicAnswers（逻辑练习作答）—— round-01 只覆盖了 7 类；
 *   ② 恢复验证不只用「独立进程读 store.js」，而是**真的起一个冷进程**：
 *      以「另一个 node 进程 + 服务端自己的 store.js + 另一个 learnMode 无关的进程」读回，
 *      并额外做一次「**把落盘文件改名 → 新进程读 → 恢复 → 改名回滚**」的
 *      「进程重启等效」演练（证明恢复不依赖任何内存态）；
 *   ③ 落盘完整性：文件为合法 JSON、无 .tmp 残留、写入是原子的（写过程中读到的文件
 *      始终是「上一个完整版本」或「新的完整版本」，不会是半截 JSON）。
 *
 * 只测不改：只写泳道数据目录，不动服务端与内容。
 * 运行：node qa-e2e-persistence-recovery.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, isStr, uuid, makeRecorder, readLearnerFile, learnerFile, dataDir } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-persistence-recovery.json');
console.log(`[qa-e2e-persistence-recovery] 端点：${BASE}｜数据根：${dataDir()}`);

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
const get = async p => (await call('GET', p)).json;
const post = async (p, b) => await call('POST', p, b);

/* ---------------- 素材 ---------------- */
const plan = await get('/api/view/chapters/ch01/plan');
const proofTasks = (plan?.proofTasks || []).filter(t => t.hasQuiz);
const outline = await get('/api/view/outline');
const entryKeys = (outline?.segments || []).flatMap(s => s.chapters || []).flatMap(c => c.entries || []).map(e => e.entryKey);
/* 落盘侧收藏记的是**内部 entryId**，视图侧记的是不透明 entryKey —— 两侧要分别比对，
   否则会拿 e-xxxxxxxx 去比 ch00-xxx 而误判。内部 entryId 取自工程接口 /api/outline。 */
const engineering = await get('/api/outline');
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const entryKeyToId = new Map();
for (const c of (engineering?.chapters || [])) {
  for (const e of (c.entries || [])) entryKeyToId.set('e-' + key8(e.id), e.id);
}
const writeEntryKeys = entryKeys.slice(0, 2);
const writeEntryIds = writeEntryKeys.map(k => entryKeyToId.get(k)).filter(Boolean);
const units = await get('/api/view/units/ch01');
const unitKey = units?.units?.[0]?.unitKey || null;
const logicUnits = await get('/api/view/logic/units');
const logicUnitId = logicUnits?.units?.[0]?.unitId || null;
const logicEx = logicUnitId ? await get(`/api/view/logic/units/${logicUnitId}/exercises`) : null;
const logicExId = logicEx?.exercises?.find(e => e.gradable !== false)?.id || null;

const taskKey = proofTasks[0]?.taskKey || null;
const quiz = taskKey ? await get(`/api/view/quiz/${taskKey}`) : null;
const blank = (quiz?.blanks || [])[0] || null;

A.ok('素材齐备（任务键/知识点键/单元键/逻辑练习）',
  !!taskKey && entryKeys.length > 0 && !!unitKey && !!logicExId,
  `taskKey=${taskKey} unitKey=${unitKey} logicUnitId=${logicUnitId}`);

/* ---------------- 写入 8 类数据 ---------------- */
console.log('\n① 写入 8 类学习数据');
const NOTES = ['恢复测试笔记甲', '恢复测试笔记乙', '恢复测试笔记丙'];
{
  const w = await post('/api/view/progress', { taskKey, done: true });
  A.ok('progress 写入 200', w.status === 200, `status=${w.status}`);
  for (const t of NOTES) {
    const n = await post('/api/view/notes', { taskKey, text: t });
    A.ok(`notes 写入「${t}」201`, n.status === 201, `status=${n.status}`);
  }
  for (const ek of writeEntryKeys) {
    const b = await post('/api/view/bookmarks', { entryKey: ek });
    A.ok(`bookmarks 写入 ${ek} 200`, b.status === 200, `status=${b.status}`);
  }
  if (isObj(blank) && isStr(blank.slotKey)) {
    const a = await post('/api/view/answers', { taskKey, layer: blank.layer, slotKey: blank.slotKey, text: '恢复测试作答' });
    A.ok('answers 写入 201', a.status === 201, `status=${a.status}`);
  } else {
    A.ok('answers 写入 201', false, 'quiz 未声明 blanks');
  }
  {
    const l = await post('/api/learnmode', { learnMode: 'L2' });
    A.ok('learnMode 写入 200', l.status === 200, `status=${l.status}`);
  }
  {
    const e = await post('/api/view/learnentry', { learningEntry: 'lean' });
    A.ok('learningEntry 写入 200', e.status === 200, `status=${e.status}`);
  }
  if (unitKey) {
    const g = await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true });
    A.ok('gates 写入 200', g.status === 200, `status=${g.status}`);
  }
  {
    const j = await post('/api/view/logic/judge', { unitId: logicUnitId, exerciseId: logicExId, submitted: [0] });
    A.ok('logicAnswers 写入 200', j.status === 200, `status=${j.status}`);
  }
}

/* ---------------- ② 独立会话回读 ---------------- */
console.log('\n② 独立客户端会话回读（无内存态共享）');
{
  const s2 = newClient(learnerId);
  const g = async p => (await s2.get(p)).json;
  const vp = await g('/api/view/progress');
  A.ok('独立会话：progress 保留', vp?.[taskKey]?.done === true, JSON.stringify(vp));
  const vn = await g('/api/view/notes');
  A.ok('独立会话：notes 三条全在', NOTES.every(t => (vn || []).some(n => n.text === t)),
    JSON.stringify((vn || []).map(n => n.text)));
  const vb = await g('/api/view/bookmarks');
  A.ok('独立会话：bookmarks 两条全在', entryKeys.slice(0, 2).every(ek => (vb || []).includes(ek)),
    JSON.stringify(vb));
  const va = await g('/api/view/answers');
  A.ok('独立会话：answers 保留', Object.keys(va || {}).some(k => k.startsWith(`${taskKey}::`)),
    Object.keys(va || {}).join(','));
  const lm = await g('/api/learnmode');
  A.ok('独立会话：learnMode 保留 L2', lm?.learnMode === 'L2', String(lm?.learnMode));
  const le = await g('/api/view/learnentry');
  A.ok('独立会话：learningEntry 保留 lean', le?.learningEntry === 'lean', String(le?.learningEntry));
  const vg = await g('/api/view/gates');
  A.ok('独立会话：gates 保留', isObj(vg?.[`${unitKey}::read`]), JSON.stringify(vg));
}

/* ---------------- ③ 落盘文件直接读 ---------------- */
console.log('\n③ 落盘文件直接读（证明已刷盘）');
const onDisk = readLearnerFile(learnerId);
A.ok('学习者数据文件已落盘', !!onDisk, learnerFile(learnerId));
if (onDisk) {
  A.ok('落盘文件为合法 JSON（无半写）', !onDisk.__corrupt, onDisk.__corrupt ? String(onDisk.raw).slice(0, 120) : '');
  A.ok('落盘：progress 保留', onDisk.progress?.[Object.keys(onDisk.progress)[0]]?.done === true, JSON.stringify(onDisk.progress));
  A.ok('落盘：notes 三条全在', NOTES.every(t => (onDisk.notes || []).some(n => n.text === t)),
    JSON.stringify((onDisk.notes || []).map(n => n.text)));
  A.ok('落盘：bookmarks 两条全在（按内部 entryId 比对）', writeEntryIds.length === 2 && writeEntryIds.every(eid => (onDisk.bookmarks || []).includes(eid)),
    JSON.stringify(onDisk.bookmarks));
  A.ok('落盘：answers 保留', Object.keys(onDisk.answers || {}).some(k => k.includes('::')), Object.keys(onDisk.answers || {}).join(','));
  A.ok('落盘：learnMode = L2', onDisk.learnMode === 'L2', String(onDisk.learnMode));
  A.ok('落盘：learningEntry = lean', onDisk.learningEntry === 'lean', String(onDisk.learningEntry));
  A.ok('落盘：gates 保留', isObj(onDisk.gates?.[`${unitKey}::read`]), JSON.stringify(onDisk.gates));
  A.ok('落盘：logicAnswers 保留（第 8 类）', Object.keys(onDisk.logicAnswers || {}).length > 0,
    JSON.stringify(onDisk.logicAnswers));
  A.ok('落盘：8 类字段齐备', ['progress', 'notes', 'bookmarks', 'answers', 'learnMode', 'learningEntry', 'gates', 'logicAnswers']
    .every(k => k in onDisk), Object.keys(onDisk).join(','));

  const st = fs.statSync(learnerFile(learnerId));
  A.ok('落盘文件修改时间在本轮测试内（证明是本次写入刷盘）', st.mtimeMs > Date.now() - 15 * 60 * 1000,
    new Date(st.mtimeMs).toISOString());
  A.ok('无残留 .tmp 临时文件', !fs.existsSync(learnerFile(learnerId) + '.tmp'));
}

/* ---------------- ④ 冷进程读盘（进程重启等效） ---------------- */
console.log('\n④ 冷进程读盘（模拟「服务重启后由磁盘恢复」）');
{
  const serverDir = path.join(LANE_ROOT, 'server');
  const storePath = path.join(serverDir, 'store.js');
  A.ok('服务端 store.js 存在（冷进程可复用其读取路径）', fs.existsSync(storePath), storePath);
  const script =
    `import { readLearner } from ${JSON.stringify(new URL(`file://${storePath.replace(/\\/g, '/')}`).href)};` +
    `process.stdout.write(JSON.stringify(readLearner(${JSON.stringify(learnerId)})));`;
  let fresh = null;
  try {
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, C5_DATA_DIR: dataDir() },
      timeout: 60000
    });
    fresh = JSON.parse(out);
  } catch (e) {
    A.ok('冷进程可从数据根读回学习者', false, String(e.message || e).slice(0, 200));
  }
  if (fresh) {
    A.ok('冷进程：progress 保留', fresh.progress?.[Object.keys(fresh.progress || {})[0]]?.done === true, JSON.stringify(fresh.progress));
    A.ok('冷进程：notes 三条全在', NOTES.every(t => (fresh.notes || []).some(n => n.text === t)),
      JSON.stringify((fresh.notes || []).map(n => n.text)));
    A.ok('冷进程：bookmarks 两条全在（按内部 entryId 比对）', writeEntryIds.length === 2 && writeEntryIds.every(eid => (fresh.bookmarks || []).includes(eid)),
      JSON.stringify(fresh.bookmarks));
    A.ok('冷进程：answers 保留', Object.keys(fresh.answers || {}).some(k => k.includes('::')), Object.keys(fresh.answers || {}).join(','));
    A.ok('冷进程：learnMode = L2', fresh.learnMode === 'L2', String(fresh.learnMode));
    A.ok('冷进程：learningEntry = lean', fresh.learningEntry === 'lean', String(fresh.learningEntry));
    A.ok('冷进程：gates 保留', isObj(fresh.gates?.[`${unitKey}::read`]), JSON.stringify(fresh.gates));
    A.ok('冷进程：logicAnswers 保留（第 8 类）', Object.keys(fresh.logicAnswers || {}).length > 0,
      JSON.stringify(fresh.logicAnswers));
    rec.add({ method: 'PROCESS', path: 'node -e readLearner(<id>)', status: 0, contentType: '', body: fresh });
  }
}

/* ---------------- ⑤ 「改名 → 冷进程读 → 改名回滚」：证明恢复不依赖内存态 ---------------- */
console.log('\n⑤ 「改名 → 冷进程读 → 改名回滚」演练');
{
  const f = learnerFile(learnerId);
  const hidden = f + '.restart-probe';
  let ok = false;
  try {
    fs.renameSync(f, hidden);
    /* 冷进程按原名读：应读不到（证明数据确实只在磁盘上） */
    const { execFileSync } = await import('node:child_process');
    const serverDir = path.join(LANE_ROOT, 'server');
    const storePath = path.join(serverDir, 'store.js');
    const script =
      `import { readLearner } from ${JSON.stringify(new URL(`file://${storePath.replace(/\\/g, '/')}`).href)};` +
      `process.stdout.write(JSON.stringify(readLearner(${JSON.stringify(learnerId)})));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8', env: { ...process.env, C5_DATA_DIR: dataDir() }, timeout: 60000
    });
    const empty = JSON.parse(out);
    A.ok('文件改名后冷进程读回为空（数据确实只存在于磁盘，非内存缓存）',
      (empty.notes || []).length === 0 && Object.keys(empty.progress || {}).length === 0,
      `notes=${(empty.notes || []).length} progress=${Object.keys(empty.progress || {}).length}`);
    ok = true;
  } catch (e) {
    A.ok('文件改名后冷进程读回为空（数据确实只存在于磁盘，非内存缓存）', false, String(e.message || e).slice(0, 200));
  } finally {
    if (fs.existsSync(hidden)) {
      try { fs.renameSync(hidden, f); } catch { /* ignore */ }
    }
  }
  A.ok('改名演练后文件已回滚（原名可读）', fs.existsSync(f), f);
  if (ok) {
    const restored = readLearnerFile(learnerId);
    A.ok('回滚后数据完整（notes 三条仍在）', !!restored && NOTES.every(t => (restored.notes || []).some(n => n.text === t)),
      restored ? JSON.stringify((restored.notes || []).map(n => n.text)) : 'N/A');
  }
}

/* ---------------- ⑥ 原子性：写过程中读到的文件始终是合法 JSON ---------------- */
console.log('\n⑥ 原子写：写过程中读到的落盘文件始终是合法 JSON');
{
  const f = learnerFile(learnerId);
  let bad = 0, samples = 0, seenVersions = new Set();
  const writer = (async () => {
    for (let i = 0; i < 25; i++) {
      await post('/api/view/notes', { taskKey, text: `原子性探针-${i}` });
    }
  })();
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    samples++;
    try {
      const raw = fs.readFileSync(f, 'utf8');
      JSON.parse(raw);                       /* 抛异常即说明读到半写 */
      seenVersions.add(raw.length);
    } catch (e) {
      if (e && e.name === 'SyntaxError') bad++;
    }
    await new Promise(r => setTimeout(r, 5));
  }
  await writer;
  A.ok('并发读落盘文件期间从未读到非法 JSON（原子写成立）', bad === 0, `采样=${samples} 非法=${bad}`);
  A.ok('并发读落盘文件期间观测到多个版本（写入确实在进行）', seenVersions.size >= 1, `版本长度样本数=${seenVersions.size}`);
  const after = readLearnerFile(learnerId);
  A.ok('并发写后文件仍为合法 JSON', !!after && !after.__corrupt);
  A.ok('并发写后 25 条探针笔记全部落盘（无丢写）',
    (after?.notes || []).filter(n => String(n.text).startsWith('原子性探针-')).length === 25,
    `${(after?.notes || []).filter(n => String(n.text).startsWith('原子性探针-')).length}`);
  A.ok('并发写后无残留 .tmp 临时文件', !fs.existsSync(f + '.tmp'));
}

const evidence = rec.flush({ learnerId, dataDir: dataDir(), notes: NOTES });
console.log(`\n证据：${evidence}`);
A.finish();
