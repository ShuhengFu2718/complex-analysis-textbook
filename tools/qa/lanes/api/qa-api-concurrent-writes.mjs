/* qa-api-concurrent-writes.mjs —— N-06 并发同 cookie 写
 *
 * 覆盖点：
 *   ① 同一学习者（同一 cookie）并发写 progress / notes / answers / bookmarks / gates / discussions：
 *      无 5xx、无半写状态、落盘文件合法、无 .tmp 残留、无丢失更新；
 *   ② 写入过程中持续轮询落盘文件，任何时刻都必须是合法 JSON（不得出现截断/半写）；
 *   ③ 讨论区（全局共享单文件）并发发帖不丢帖。
 *
 * 只测不改：只写本泳道的隔离数据目录（<lane>/data），不碰 Channal_5_Windows/server/data。
 * 运行：node qa-api-concurrent-writes.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, newLearner } from './_kit.mjs';

const A = makeAsserter();
const DATA_DIR = process.env.C5_DATA_DIR || path.join(LANE_ROOT, 'data');
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
console.log(`[qa-api-concurrent-writes] 端点：${BASE} ｜ 学习者：${LEARNER} ｜ 数据目录：${DATA_DIR}`);

/* ---------------- 取真实标识 ---------------- */
const outline = (await get('/api/outline', opt)).body;
const steps = (outline?.chapters || []).flatMap(c => (c.entries || []).flatMap(e => (e.steps || []).map(s => s.id)));
const entries = (outline?.chapters || []).flatMap(c => (c.entries || []).map(e => e.id));
if (!steps.length) { A.ok('取到真实步骤用于并发写', false, '课程为空'); A.finish(); }

/* 找一个带填空槽位的步骤 */
let slot = null;
for (const sid of steps.slice(0, 40)) {
  const q = (await get(`/api/quiz/${sid}`, opt)).body;
  if (q?.blanks?.length) { slot = { stepId: sid, layer: q.blanks[0].layer, slotKey: q.blanks[0].slotKey }; break; }
}
const unitKey = (await get('/api/view/units/ch00', opt)).body?.units?.[0]?.unitKey || 'u-00000000';
console.log(`[前置] steps=${steps.length} entries=${entries.length} slot=${JSON.stringify(slot)} unitKey=${unitKey}`);

/* ---------------- 构造并发写 ---------------- */
const N_PROGRESS = 20, N_NOTES = 30, N_ANSWERS = 10, N_BOOKMARKS = 6, N_GATES = 6, N_DISCUSSIONS = 10;
const plan = [];
for (let i = 0; i < N_PROGRESS; i++) plan.push(['progress', steps[i % steps.length], { taskKey: 't-' + key8(steps[i % steps.length]), done: true }]);
for (let i = 0; i < N_NOTES; i++) plan.push(['notes', null, { taskKey: 't-' + key8(steps[i % steps.length]), text: `并发笔记-${i}` }]);
if (slot) for (let i = 0; i < N_ANSWERS; i++) plan.push(['answers', slot.stepId, { taskKey: 't-' + key8(slot.stepId), layer: slot.layer, slotKey: slot.slotKey, text: `并发答案-${i}` }]);
for (let i = 0; i < N_BOOKMARKS; i++) plan.push(['bookmarks', entries[i % entries.length], { entryKey: 'e-' + key8(entries[i % entries.length]) }]);
for (let i = 0; i < N_GATES; i++) plan.push(['gates', null, { scopeKey: unitKey, gate: i % 2 === 0 ? 'read' : 'summary', done: true }]);
for (let i = 0; i < N_DISCUSSIONS; i++) plan.push(['discussions', null, { chapterKey: 'ch00', text: `并发发帖-${i}` }]);

const ROUTE = {
  progress: '/api/view/progress', notes: '/api/view/notes', answers: '/api/view/answers',
  bookmarks: '/api/view/bookmarks', gates: '/api/view/gates', discussions: '/api/discussions'
};

/* 轮询落盘文件，捕捉半写状态 */
const learnerFile = path.join(DATA_DIR, 'learners', `${LEARNER}.json`);
const discussionsFile = path.join(DATA_DIR, 'discussions.json');
let pollStop = false;
const halfWrites = [];
const poll = setInterval(() => {
  if (pollStop) return;
  for (const f of [learnerFile, discussionsFile]) {
    try {
      if (!fs.existsSync(f)) continue;
      const txt = fs.readFileSync(f, 'utf8');
      try { JSON.parse(txt); } catch (e) { halfWrites.push({ file: path.basename(f), error: e.message, sample: txt.slice(0, 120) }); }
    } catch { /* 文件正在 rename：读不到不算半写 */ }
  }
}, 5);

const t0 = Date.now();
const results = await Promise.all(plan.map(async ([kind, , body]) => {
  const r = await post(ROUTE[kind], body, opt);
  return { kind, status: r.status, body: r.body };
}));
const elapsed = Date.now() - t0;
pollStop = true;
clearInterval(poll);

/* ---------------- 断言 ---------------- */
const serverErrors = results.filter(r => r.status >= 500);
A.ok('并发同 cookie 写中不存在 5xx',
  serverErrors.length === 0,
  serverErrors.slice(0, 5).map(r => `${r.kind}=${r.status}`).join(', '));

const unexpected = results.filter(r => ![200, 201].includes(r.status));
A.ok('并发写的响应码均为预期（200/201）',
  unexpected.length === 0,
  unexpected.slice(0, 5).map(r => `${r.kind}=${r.status} ${JSON.stringify(r.body)}`).join(' || '));

/* 落盘文件合法 */
let fileValid = true, fileErr = '';
try { JSON.parse(fs.readFileSync(learnerFile, 'utf8')); } catch (e) { fileValid = false; fileErr = e.message; }
A.ok('并发写后学习者分桶文件是合法 JSON',
  fileValid, fileErr);

A.ok('并发写过程中未出现半写状态（轮询落盘文件始终可解析）',
  halfWrites.length === 0,
  `半写 ${halfWrites.length} 次：${halfWrites.slice(0, 2).map(h => `${h.file} ${h.error}`).join(' || ')}`);

/* 无 .tmp 残留 */
const tmpFiles = [];
const walk = dir => {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.tmp')) tmpFiles.push(path.relative(DATA_DIR, p).replace(/\\/g, '/'));
  }
};
walk(DATA_DIR);
A.ok('并发写后数据目录无 .tmp 残留',
  tmpFiles.length === 0,
  tmpFiles.join(', '));

/* 无丢失更新 */
const notes = (await get('/api/view/notes', opt)).body || [];
const noteTexts = new Set(notes.map(n => n.text));
const missingNotes = [];
for (let i = 0; i < N_NOTES; i++) if (!noteTexts.has(`并发笔记-${i}`)) missingNotes.push(i);
A.ok('并发写的笔记全部落库（无丢失更新）',
  missingNotes.length === 0,
  `缺失 ${missingNotes.length} 条：${missingNotes.slice(0, 5).join(',')}`);

const progress = (await get('/api/view/progress', opt)).body || {};
const missingProgress = [];
for (let i = 0; i < N_PROGRESS; i++) {
  const tk = 't-' + key8(steps[i % steps.length]);
  if (!progress[tk]?.done) missingProgress.push(tk);
}
A.ok('并发写的进度全部落库（无丢失更新）',
  missingProgress.length === 0,
  `缺失 ${missingProgress.length} 个：${missingProgress.slice(0, 5).join(',')}`);

if (slot) {
  const answers = (await get('/api/view/answers', opt)).body || {};
  const key = `${'t-' + key8(slot.stepId)}::${slot.layer}::${slot.slotKey}`;
  A.ok('并发写的答案槽位可回读（最后一次写入生效）',
    !!answers[key],
    `键 ${key} → ${JSON.stringify(answers[key])}`);
}

/* 讨论区是全局共享单文件：并发发帖不得丢帖 */
const discussions = (await get('/api/discussions', opt)).body || [];
const discTexts = new Set(discussions.map(d => d.text));
const missingDisc = [];
for (let i = 0; i < N_DISCUSSIONS; i++) if (!discTexts.has(`并发发帖-${i}`)) missingDisc.push(i);
A.ok('并发发帖不丢帖（全局共享 discussions.json 无丢失更新）',
  missingDisc.length === 0,
  `缺失 ${missingDisc.length} 条：${missingDisc.slice(0, 5).join(',')}`);

/* 清理本次写入的笔记（避免污染后续轮次） */
for (const n of notes) {
  if (String(n.text || '').startsWith('并发笔记-')) await fetch(`${BASE}/api/view/notes/${n.id}`, { method: 'DELETE', headers: { Cookie: `learner=${LEARNER}` } });
}

dumpEvidence('qa-api-concurrent-writes.json', {
  generatedAt: new Date().toISOString(),
  base: BASE, learner: LEARNER, dataDir: DATA_DIR,
  planSize: plan.length, elapsedMs: elapsed,
  statusCounts: results.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}),
  serverErrors, unexpected, halfWrites, tmpFiles, missingNotes, missingProgress, missingDisc
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-concurrent-writes.json')).replace(/\\/g, '/')}`);

A.finish();
