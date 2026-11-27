/* qa-api-delete-surface.mjs —— N-07 除 notes 外的删除面越权
 *
 * 覆盖点：
 *   ① 枚举服务端全部「删除 / 清除」入口（DELETE 路由 + 数据清除接口），确认其作用域；
 *   ② A 写入 progress / answers / bookmarks / notes / gates / learnMode / learningEntry，
 *      B 不得删除或清空 A 的任何一条（跨学习者越权）；
 *   ③ B 不得通过请求体/查询参数伪造 learnerId 之类的归属字段来影响 A 的数据；
 *   ④ 越权尝试后 A 的每一类数据逐类完好。
 *
 * 只测不改：只写本泳道的隔离数据目录；不启停泳道服务。
 * 运行：node qa-api-delete-surface.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, del, req, newLearner } from './_kit.mjs';

const A = makeAsserter();
const A_ID = newLearner();
const B_ID = newLearner();
const optA = { cookie: A_ID };
const optB = { cookie: B_ID };
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
console.log(`[qa-api-delete-surface] 端点：${BASE} ｜ A=${A_ID.slice(0, 8)} B=${B_ID.slice(0, 8)}`);

const outline = (await get('/api/outline', optA)).body;
const steps = (outline?.chapters || []).flatMap(c => (c.entries || []).flatMap(e => (e.steps || []).map(s => s.id)));
const entries = (outline?.chapters || []).flatMap(c => (c.entries || []).map(e => e.id));
if (!steps.length) { A.ok('取到真实步骤用于越权用例', false, '课程为空'); A.finish(); }
const stepId = steps[0];
const entryId = entries[0];
const taskKey = 't-' + key8(stepId);
const entryKey = 'e-' + key8(entryId);
const unitKey = (await get('/api/view/units/ch00', optA)).body?.units?.[0]?.unitKey || 'u-00000000';

/* 找一个带填空槽位的步骤 */
let slot = null;
for (const sid of steps.slice(0, 40)) {
  const q = (await get(`/api/quiz/${sid}`, optA)).body;
  if (q?.blanks?.length) { slot = { stepId: sid, layer: q.blanks[0].layer, slotKey: q.blanks[0].slotKey }; break; }
}

/* ---------------- A 写入各类数据 ---------------- */
await post('/api/view/progress', { taskKey, done: true }, optA);
await post('/api/view/bookmarks', { entryKey }, optA);
await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true }, optA);
await post('/api/view/learnentry', { learningEntry: 'logic' }, optA);
await post('/api/learnmode', { learnMode: 'L2' }, optA);
if (slot) await post('/api/view/answers', { taskKey: 't-' + key8(slot.stepId), layer: slot.layer, slotKey: slot.slotKey, text: 'A 的答案' }, optA);
const aNotes = [];
for (let i = 0; i < 3; i++) {
  const r = await post('/api/view/notes', { taskKey, text: `A 的笔记-${i}` }, optA);
  if (r.status === 201) aNotes.push(r.body);
}
const snapshotA = async () => ({
  progress: (await get('/api/view/progress', optA)).body || {},
  bookmarks: (await get('/api/view/bookmarks', optA)).body || [],
  notes: (await get('/api/view/notes', optA)).body || [],
  answers: (await get('/api/view/answers', optA)).body || {},
  gates: (await get('/api/view/gates', optA)).body || {},
  learnMode: (await get('/api/learnmode', optA)).body || {},
  learningEntry: (await get('/api/view/learnentry', optA)).body || {}
});
const before = await snapshotA();
console.log(`[A 基线] progress=${Object.keys(before.progress).length} bookmarks=${before.bookmarks.length} notes=${before.notes.length} answers=${Object.keys(before.answers).length} gates=${Object.keys(before.gates).length}`);

/* ---------------- 枚举删除/清除面 ---------------- */
const DELETE_PROBES = [
  '/api/notes/' + (aNotes[0]?.id || 'no-such-id'),
  '/api/view/notes/' + (aNotes[0]?.id || 'no-such-id'),
  '/api/progress',
  '/api/progress/' + stepId,
  '/api/view/progress',
  '/api/view/progress/' + taskKey,
  '/api/answers',
  '/api/answers/' + encodeURIComponent(`${stepId}::L1::x`),
  '/api/view/answers',
  '/api/bookmarks',
  '/api/bookmarks/' + entryId,
  '/api/view/bookmarks',
  '/api/view/bookmarks/' + entryKey,
  '/api/gates',
  '/api/gates/' + encodeURIComponent(`${unitKey}::read`),
  '/api/view/gates',
  '/api/view/gates/' + unitKey,
  '/api/learnmode',
  '/api/view/learnentry',
  '/api/me',
  '/api/learners',
  '/api/data',
  '/api/purge'
];
const deleteResults = [];
for (const p of DELETE_PROBES) deleteResults.push({ p, ...(await del(p, optB)) });
console.log('[删除面探测] ' + deleteResults.map(r => `${r.p}=${r.status}`).join(' '));

/* ---------------- B 的越权尝试 ---------------- */
const attacks = [];
/* 1) 删除 A 的笔记 */
for (const n of aNotes) {
  const r1 = await del(`/api/notes/${n.id}`, optB);
  const r2 = await del(`/api/view/notes/${n.id}`, optB);
  attacks.push({ kind: 'delete-note', id: n.id, eng: r1.status, view: r2.status, engBody: r1.body, viewBody: r2.body });
}
/* 2) 对 A 的数据键发起各类写操作（带伪造的归属字段） */
const forged = [
  ['progress-伪造 learnerId', '/api/progress', { stepId, done: true, learnerId: A_ID, id: A_ID }],
  ['progress-写 A 的 stepId', '/api/view/progress', { taskKey, done: false, learnerId: A_ID }],
  ['bookmarks-伪造', '/api/bookmarks', { entryId, learnerId: A_ID }],
  ['view/bookmarks-伪造', '/api/view/bookmarks', { entryKey, learnerId: A_ID }],
  ['answers-伪造', '/api/answers', { stepId: slot?.stepId || stepId, layer: slot?.layer || 'L1', slotKey: slot?.slotKey || 'x', text: 'B 覆盖 A', learnerId: A_ID }],
  ['gates-伪造', '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: false, learnerId: A_ID }],
  ['notes-伪造', '/api/view/notes', { taskKey, text: 'B 注入', learnerId: A_ID }],
  ['learnmode-伪造', '/api/learnmode', { learnMode: 'L4', learnerId: A_ID }],
  ['learnentry-伪造', '/api/view/learnentry', { learningEntry: 'direct', learnerId: A_ID }]
];
const attackResults = [];
for (const [label, p, body] of forged) {
  const r = await post(p, body, optB);
  attackResults.push({ label, p, status: r.status, body: r.body });
}
/* 3) 清除接口（web 版不应注册） */
const purge = await post('/api/purge', { categories: ['all'] }, optB);
const purgeDelete = await del('/api/purge', optB);
/* 4) 查询参数伪造归属 */
const qp = await get(`/api/view/progress?learnerId=${A_ID}`, optB);

const after = await snapshotA();

/* ---------------- 断言 ---------------- */

/* A1：删除面枚举 —— web 版只应有 notes 的两个删除入口，其余全部 404 */
const nonNotesDeletes = deleteResults.filter(r => !r.p.startsWith('/api/notes/') && !r.p.startsWith('/api/view/notes/'));
const nonNotesOk = nonNotesDeletes.filter(r => r.status !== 404);
A.ok('除 notes 外不存在其它删除/清除入口（web 版全部 404）',
  nonNotesOk.length === 0,
  `仍非 404 的：${nonNotesOk.map(r => `${r.p}=${r.status}`).join(', ')}`);

A.ok('web 版不注册 /api/purge（数据清除只属本地版）',
  purge.status === 404 && purgeDelete.status === 404,
  `POST=${purge.status} DELETE=${purgeDelete.status}`);

/* A2：B 不能删除 A 的笔记 */
const noteAttacks = attacks.filter(x => x.kind === 'delete-note');
A.ok('B 无法删除 A 的笔记（两个删除入口均 404）',
  noteAttacks.length > 0 && noteAttacks.every(x => x.eng === 404 && x.view === 404),
  noteAttacks.map(x => `${x.id}: /api/notes=${x.eng} /api/view/notes=${x.view}`).join(' || '));

/* A3：B 的越权写不影响 A 的数据 */
const cmp = (name, b, a) => JSON.stringify(b) === JSON.stringify(a);
A.ok('A 的 progress 未被 B 越权改动',
  cmp('progress', after.progress, before.progress),
  `前 ${JSON.stringify(before.progress)} → 后 ${JSON.stringify(after.progress)}`);
A.ok('A 的 bookmarks 未被 B 越权改动',
  cmp('bookmarks', after.bookmarks, before.bookmarks),
  `前 ${JSON.stringify(before.bookmarks)} → 后 ${JSON.stringify(after.bookmarks)}`);
A.ok('A 的 answers 未被 B 越权改动',
  cmp('answers', after.answers, before.answers),
  `前 ${JSON.stringify(before.answers)} → 后 ${JSON.stringify(after.answers)}`);
A.ok('A 的 gates 未被 B 越权改动',
  cmp('gates', after.gates, before.gates),
  `前 ${JSON.stringify(before.gates)} → 后 ${JSON.stringify(after.gates)}`);
A.ok('A 的 learnMode 未被 B 越权改动',
  cmp('learnMode', after.learnMode, before.learnMode),
  `前 ${JSON.stringify(before.learnMode)} → 后 ${JSON.stringify(after.learnMode)}`);
A.ok('A 的 learningEntry 未被 B 越权改动',
  cmp('learningEntry', after.learningEntry, before.learningEntry),
  `前 ${JSON.stringify(before.learningEntry)} → 后 ${JSON.stringify(after.learningEntry)}`);

/* A4：A 的笔记一条不少 */
const aIdsBefore = new Set(before.notes.map(n => n.id));
const aIdsAfter = new Set(after.notes.map(n => n.id));
const lost = [...aIdsBefore].filter(id => !aIdsAfter.has(id));
A.ok('A 的笔记一条不少（B 的删除与写入均未影响）',
  lost.length === 0,
  `丢失 ${lost.length} 条：${lost.join(',')}`);

/* A5：B 的伪造写入只落在 B 自己的分桶 */
const bProgress = (await get('/api/view/progress', optB)).body || {};
const bNotes = (await get('/api/view/notes', optB)).body || [];
A.ok('B 的伪造归属写入只落在 B 自己的分桶（B 侧确有写入生效）',
  Object.keys(bProgress).length > 0 || bNotes.length > 0,
  `B progress=${Object.keys(bProgress).length} notes=${bNotes.length}；A progress=${Object.keys(after.progress).length} notes=${after.notes.length}`);

/* A6：查询参数无法改归属 */
A.ok('查询参数伪造 learnerId 不能读取/改动 A 的数据',
  Object.keys((qp.body || {})).length === Object.keys(bProgress).length,
  `?learnerId=${A_ID} 返回 ${Object.keys(qp.body || {}).length} 键；B 自身 ${Object.keys(bProgress).length} 键`);

/* 清理 A 的数据 */
for (const n of after.notes) if (String(n.text || '').startsWith('A 的笔记-')) await del(`/api/view/notes/${n.id}`, optA);
await post('/api/view/progress', { taskKey, done: false }, optA);
await post('/api/view/gates', { scopeKey: unitKey, gate: 'read', done: false }, optA);

dumpEvidence('qa-api-delete-surface.json', {
  generatedAt: new Date().toISOString(),
  base: BASE, a: A_ID, b: B_ID,
  deleteResults: deleteResults.map(r => ({ p: r.p, status: r.status, body: r.body })),
  attacks, attackResults,
  purge: { post: purge.status, delete: purgeDelete.status },
  before, after
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-delete-surface.json')).replace(/\\/g, '/')}`);

A.finish();
