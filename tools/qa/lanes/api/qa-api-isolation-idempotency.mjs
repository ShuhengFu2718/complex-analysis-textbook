/* qa-api-isolation-idempotency.mjs —— L2 API 契约：学习者数据隔离（越权）与写入幂等
 *
 * 覆盖点：
 *   ① 越权：cookie A 写入的数据，cookie B 必须读不到、删不掉
 *      （progress / notes / view-notes / bookmarks / answers / learnMode / gates / learningEntry）
 *   ② 幂等：progress 重复写、bookmarks 重复 toggle、answers 覆盖写、notes 重复写、
 *      gates 重复写、learnmode 重复写 —— 不得产生重复条目，语义明确且可重复
 *   ③ 讨论区 author 伪造：请求体带 author / id / role 时，服务端必须强制使用学习者短标识并忽略请求体
 *
 * 约束（只测不改）：
 *   · 不调用 /api/judge、/api/view/judge、/api/review —— 判卷链路留给 formal 泳道
 *   · 不改任何仓库文件；学习数据只写服务进程的隔离数据目录
 *   · 讨论区为全班共享区（设计如此），因此隔离断言不适用于 discussions，只断言作者不可伪造
 *
 * 运行：node qa-api-isolation-idempotency.mjs
 *   基址：C5_BASE_URL 环境变量（默认 http://localhost:5211）
 * 退出码：0 = 全通过；1 = 有失败断言
 */
import crypto from 'node:crypto';
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';

console.log(`[qa-api-isolation-idempotency] 端点：${BASE}`);

const A = makeAsserter();
/** 失败时同时补一行到 stdout：让 results.jsonl 的 failedAssertions 能带上失败断言名 */
const ok = (name, cond, extra = '') => {
  const r = A.ok(name, cond, extra);
  if (!r) console.log(`FAIL ${name}${extra ? ' — ' + extra : ''}`);
  return r;
};

/* ---------------- HTTP 助手 ---------------- */

const J = async r => {
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { __notJson: t.slice(0, 200) }; }
};
const call = async (path, { method = 'GET', body, cookie } = {}) => {
  const headers = { Cookie: `learner=${cookie}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${BASE}${path}`, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: r.status, ct: r.headers.get('content-type') || '', body: await J(r) };
};

/* ---------------- 三个独立身份 ---------------- */

const idA = crypto.randomUUID();
const idB = crypto.randomUUID();
const idC = crypto.randomUUID();
const shortA = idA.slice(0, 4);
const shortC = idC.slice(0, 4);

/* ---------------- 真实标识发现（不硬编码内容 id） ---------------- */

const outline = (await call('/api/outline', { cookie: idA })).body;
const chapters = outline?.chapters || [];
const stepId = chapters[0]?.entries?.[0]?.steps?.[0]?.id;
const entryId = chapters[0]?.entries?.[0]?.id;
/* 第二个条目：书签 toggle 幂等用例独占使用，避免与「越权」阶段的写入互相抵消
   （/api/bookmarks 与 /api/view/bookmarks 写的是同一份 data.bookmarks，都是 toggle 语义） */
const entryId2 = chapters[0]?.entries?.[1]?.id || chapters[1]?.entries?.[0]?.id || null;

/* 找一个声明了填空槽位的步骤（answers 写入需要合法槽位） */
let blankSlot = null;
{
  let scanned = 0;
  outer:
  for (const c of chapters) {
    for (const e of c.entries || []) {
      for (const s of e.steps || []) {
        if (scanned++ >= 60) break outer;
        const q = (await call(`/api/quiz/${s.id}`, { cookie: idA })).body;
        if (q?.blanks?.length) {
          blankSlot = { stepId: s.id, layer: q.blanks[0].layer, slotKey: q.blanks[0].slotKey };
          break outer;
        }
      }
    }
  }
}

/* 不透明键派生（view-projector.js：t-/e- + sha256 前 8 位十六进制） */
const h8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const toTaskKey = id => 't-' + h8(id);
const toEntryKey = id => 'e-' + h8(id);

const taskKey = stepId ? toTaskKey(stepId) : null;
const entryKey = entryId ? toEntryKey(entryId) : null;
const entryKey2 = entryId2 ? toEntryKey(entryId2) : null;

ok('前置数据：可发现真实 stepId / entryId / taskKey / entryKey',
  !!(stepId && entryId && taskKey && entryKey),
  `stepId=${stepId} entryId=${entryId}`);
ok('前置数据：可发现声明了填空槽位的步骤', !!blankSlot,
  `slot=${blankSlot ? JSON.stringify(blankSlot) : '未找到'}`);
ok('前置数据：可发现第二个条目（书签 toggle 幂等用例独占使用）', !!entryId2, `entryId2=${entryId2}`);

if (!stepId || !entryId || !blankSlot || !entryId2) {
  console.log('\n前置数据缺失，后续用例无法执行');
  A.finish();
}

/* ================= ① 越权：A 写，B 读不到 / 删不掉 ================= */

const NOTE_TEXT = 'A 的隔离探针笔记';
await call('/api/progress', { method: 'POST', cookie: idA, body: { stepId, done: true } });
await call('/api/notes', { method: 'POST', cookie: idA, body: { stepId, text: NOTE_TEXT } });
await call('/api/bookmarks', { method: 'POST', cookie: idA, body: { entryId } });
await call('/api/answers', {
  method: 'POST', cookie: idA,
  body: { stepId: blankSlot.stepId, layer: blankSlot.layer, slotKey: blankSlot.slotKey, text: 'A 的答案' }
});
await call('/api/learnmode', { method: 'POST', cookie: idA, body: { learnMode: 'L3' } });
await call('/api/view/gates', { method: 'POST', cookie: idA, body: { scopeKey: entryKey, gate: 'read', done: true } });
await call('/api/view/learnentry', { method: 'POST', cookie: idA, body: { learningEntry: 'lean' } });
await call('/api/view/progress', { method: 'POST', cookie: idA, body: { taskKey, done: true } });
await call('/api/view/notes', { method: 'POST', cookie: idA, body: { taskKey, text: 'A 的视图笔记' } });
/* 视图化书签与工程侧书签写的是同一份 data.bookmarks（同为 toggle），此处不再重复 toggle，改在断言中回读 */

/* A 侧自检：先确认数据确实写进去了（否则下面的隔离断言无意义） */
const aProgress = (await call('/api/progress', { cookie: idA })).body;
const aNotes = (await call('/api/notes', { cookie: idA })).body;
const aBookmarks = (await call('/api/bookmarks', { cookie: idA })).body;
const aAnswers = (await call('/api/answers', { cookie: idA })).body;
const aViewBookmarks = (await call('/api/view/bookmarks', { cookie: idA })).body;
ok('前置数据：A 的写入已生效（progress/notes/bookmarks/answers 非空）',
  Object.keys(aProgress || {}).length > 0 && (aNotes || []).length > 0
  && (aBookmarks || []).length > 0 && Object.keys(aAnswers || {}).length > 0,
  `progress=${Object.keys(aProgress || {}).length} notes=${(aNotes || []).length} `
  + `bookmarks=${(aBookmarks || []).length} answers=${Object.keys(aAnswers || {}).length}`);
ok('视图化书签：工程侧收藏在视图侧以不透明 entryKey 回读',
  (aViewBookmarks || []).includes(entryKey),
  `视图侧=${JSON.stringify(aViewBookmarks)} 期望含 ${entryKey}`);

const bProgress = (await call('/api/progress', { cookie: idB })).body;
const bNotes = (await call('/api/notes', { cookie: idB })).body;
const bBookmarks = (await call('/api/bookmarks', { cookie: idB })).body;
const bAnswers = (await call('/api/answers', { cookie: idB })).body;
const bLearnMode = (await call('/api/learnmode', { cookie: idB })).body;
const bGates = (await call('/api/view/gates', { cookie: idB })).body;
const bEntry = (await call('/api/view/learnentry', { cookie: idB })).body;
const bViewProgress = (await call('/api/view/progress', { cookie: idB })).body;
const bViewNotes = (await call('/api/view/notes', { cookie: idB })).body;
const bViewBookmarks = (await call('/api/view/bookmarks', { cookie: idB })).body;
const bViewAnswers = (await call('/api/view/answers', { cookie: idB })).body;

ok('越权：B 读不到 A 的 progress', Object.keys(bProgress || {}).length === 0, JSON.stringify(bProgress));
ok('越权：B 读不到 A 的 notes', (bNotes || []).length === 0, JSON.stringify(bNotes));
ok('越权：B 读不到 A 的 bookmarks', (bBookmarks || []).length === 0, JSON.stringify(bBookmarks));
ok('越权：B 读不到 A 的 answers', Object.keys(bAnswers || {}).length === 0, JSON.stringify(bAnswers));
ok('越权：B 读不到 A 的 learnMode', bLearnMode?.learnMode === null, JSON.stringify(bLearnMode));
ok('越权：B 读不到 A 的 gates', Object.keys(bGates || {}).length === 0, JSON.stringify(bGates));
ok('越权：B 读不到 A 的 learningEntry', bEntry?.learningEntry === null, JSON.stringify(bEntry));
ok('越权：B 读不到 A 的视图化 progress', Object.keys(bViewProgress || {}).length === 0, JSON.stringify(bViewProgress));
ok('越权：B 读不到 A 的视图化 notes', (bViewNotes || []).length === 0, JSON.stringify(bViewNotes));
ok('越权：B 读不到 A 的视图化 bookmarks', (bViewBookmarks || []).length === 0, JSON.stringify(bViewBookmarks));
ok('越权：B 读不到 A 的视图化 answers', Object.keys(bViewAnswers || {}).length === 0, JSON.stringify(bViewAnswers));

/* B 尝试删除 A 的笔记 */
const aNoteId = aNotes?.[0]?.id;
const delByB = await call(`/api/notes/${aNoteId}`, { method: 'DELETE', cookie: idB });
ok('越权：B 删不掉 A 的笔记（404）', delByB.status === 404, `实际 ${delByB.status} ${JSON.stringify(delByB.body)}`);
const aNotesAfter = (await call('/api/notes', { cookie: idA })).body;
ok('越权：B 删除尝试后 A 的笔记仍在', (aNotesAfter || []).length === (aNotes || []).length,
  `A 笔记数 ${(aNotes || []).length} -> ${(aNotesAfter || []).length}`);

const aViewNoteId = (await call('/api/view/notes', { cookie: idA })).body?.[0]?.id;
const vdelByB = await call(`/api/view/notes/${aViewNoteId}`, { method: 'DELETE', cookie: idB });
ok('越权：B 删不掉 A 的视图化笔记（404）', vdelByB.status === 404, `实际 ${vdelByB.status} ${JSON.stringify(vdelByB.body)}`);
const aViewNotesAfter = (await call('/api/view/notes', { cookie: idA })).body;
ok('越权：B 删除尝试后 A 的视图化笔记仍在', (aViewNotesAfter || []).length > 0,
  `A 视图笔记数 ${(aViewNotesAfter || []).length}`);

/* A 的写入不得让 B 的数据变空（反向） */
ok('隔离：B 的学习者数据仍为空（A 的写入未污染 B）',
  Object.keys(bProgress || {}).length === 0 && (bNotes || []).length === 0
  && (bBookmarks || []).length === 0 && Object.keys(bAnswers || {}).length === 0,
  `progress=${JSON.stringify(bProgress)} notes=${(bNotes || []).length}`);

/* ================= ② 幂等 ================= */

/* 2.1 progress 重复写 */
await call('/api/progress', { method: 'POST', cookie: idA, body: { stepId, done: true } });
await call('/api/progress', { method: 'POST', cookie: idA, body: { stepId, done: true } });
const p2 = (await call('/api/progress', { cookie: idA })).body;
ok('幂等：progress 重复写 done=true 只产生一条记录', Object.keys(p2 || {}).length === 1,
  `键：${Object.keys(p2 || {}).join(',')}`);
ok('幂等：progress 重复写后仍为完成态', p2?.[stepId]?.done === true, JSON.stringify(p2?.[stepId]));

await call('/api/progress', { method: 'POST', cookie: idA, body: { stepId, done: false } });
await call('/api/progress', { method: 'POST', cookie: idA, body: { stepId, done: false } });
const p3 = (await call('/api/progress', { cookie: idA })).body;
ok('幂等：progress 重复写 done=false 后条目被清除', !(stepId in (p3 || {})), JSON.stringify(p3));

/* 2.2 bookmarks 重复 toggle（语义：toggle；不得出现重复条目）
   —— 使用与「越权」阶段不同的条目，避免与前序写入互相抵消 */
const bmTarget = entryId2 || entryId;
const bm1 = (await call('/api/bookmarks', { method: 'POST', cookie: idA, body: { entryId: bmTarget } })).body;
const bm2 = (await call('/api/bookmarks', { method: 'POST', cookie: idA, body: { entryId: bmTarget } })).body;
const bm3 = (await call('/api/bookmarks', { method: 'POST', cookie: idA, body: { entryId: bmTarget } })).body;
ok('幂等：bookmarks 第 1 次 toggle 后含目标条目', (bm1?.bookmarks || []).includes(bmTarget), JSON.stringify(bm1));
ok('幂等：bookmarks 第 2 次 toggle 后移除目标条目', !(bm2?.bookmarks || []).includes(bmTarget), JSON.stringify(bm2));
ok('幂等：bookmarks 第 3 次 toggle 后重新含目标条目', (bm3?.bookmarks || []).includes(bmTarget), JSON.stringify(bm3));
ok('幂等：bookmarks 任意次 toggle 后无重复条目',
  new Set(bm3?.bookmarks || []).size === (bm3?.bookmarks || []).length, JSON.stringify(bm3));
const bBookmarksAfterToggle = (await call('/api/bookmarks', { cookie: idB })).body;
ok('幂等：bookmarks toggle 不影响其它学习者的收藏',
  Array.isArray(bBookmarksAfterToggle) && bBookmarksAfterToggle.length === 0,
  `B 的收藏=${JSON.stringify(bBookmarksAfterToggle)}`);

/* 2.3 answers 覆盖写（同一槽位） */
await call('/api/answers', {
  method: 'POST', cookie: idA,
  body: { stepId: blankSlot.stepId, layer: blankSlot.layer, slotKey: blankSlot.slotKey, text: '第一次答案' }
});
await call('/api/answers', {
  method: 'POST', cookie: idA,
  body: { stepId: blankSlot.stepId, layer: blankSlot.layer, slotKey: blankSlot.slotKey, text: '第二次答案' }
});
const ans = (await call('/api/answers', { cookie: idA })).body;
const ansKey = `${blankSlot.stepId}::${blankSlot.layer}::${blankSlot.slotKey}`;
ok('幂等：answers 覆盖写后同一槽位只有一条记录',
  Object.keys(ans || {}).filter(k => k === ansKey).length === 1, `键：${Object.keys(ans || {}).join(',')}`);
ok('幂等：answers 覆盖写后保留最后一次内容', ans?.[ansKey]?.text === '第二次答案', JSON.stringify(ans?.[ansKey]));

/* 2.4 notes 重复写（追加语义：两条独立记录、互不覆盖、id 唯一） */
const nBefore = (await call('/api/notes', { cookie: idA })).body || [];
await call('/api/notes', { method: 'POST', cookie: idA, body: { stepId, text: '重复笔记' } });
await call('/api/notes', { method: 'POST', cookie: idA, body: { stepId, text: '重复笔记' } });
const nAfter = (await call('/api/notes', { cookie: idA })).body || [];
ok('幂等：notes 重复写产生两条独立追加记录', nAfter.length === nBefore.length + 2,
  `写前 ${nBefore.length} -> 写后 ${nAfter.length}`);
ok('幂等：notes 各条 id 唯一（无互相覆盖）',
  new Set(nAfter.map(n => n.id)).size === nAfter.length,
  `唯一 id ${new Set(nAfter.map(n => n.id)).size} / 共 ${nAfter.length}`);
ok('幂等：notes 重复写内容未被后写覆盖',
  nAfter.filter(n => n.text === '重复笔记').length === 2,
  `内容为「重复笔记」的条数：${nAfter.filter(n => n.text === '重复笔记').length}`);

/* 2.5 gates 重复写 */
await call('/api/view/gates', { method: 'POST', cookie: idA, body: { scopeKey: entryKey, gate: 'read', done: true } });
await call('/api/view/gates', { method: 'POST', cookie: idA, body: { scopeKey: entryKey, gate: 'read', done: true } });
const g = (await call('/api/view/gates', { cookie: idA })).body;
ok('幂等：gates 重复写只产生一个键', Object.keys(g || {}).filter(k => k === `${entryKey}::read`).length === 1,
  `键：${Object.keys(g || {}).join(',')}`);

/* 2.6 learnmode 重复写 */
await call('/api/learnmode', { method: 'POST', cookie: idA, body: { learnMode: 'L2' } });
await call('/api/learnmode', { method: 'POST', cookie: idA, body: { learnMode: 'L2' } });
const lm = (await call('/api/learnmode', { cookie: idA })).body;
ok('幂等：learnmode 重复写为单值', lm?.learnMode === 'L2', JSON.stringify(lm));

/* 2.7 视图化 progress 重复写 */
await call('/api/view/progress', { method: 'POST', cookie: idA, body: { taskKey, done: true } });
await call('/api/view/progress', { method: 'POST', cookie: idA, body: { taskKey, done: true } });
const vp = (await call('/api/view/progress', { cookie: idA })).body;
ok('幂等：视图化 progress 重复写只产生一个键', Object.keys(vp || {}).filter(k => k === taskKey).length === 1,
  `键：${Object.keys(vp || {}).join(',')}`);

/* ================= ③ 讨论区 author 伪造 ================= */

const FORGED_AUTHOR = '课程管理员';
const FORGED_ID = 'forged-discussion-id';
const d1 = await call('/api/discussions', {
  method: 'POST', cookie: idA,
  body: { chapterKey: chapters[0]?.key || 'ch03', text: 'A 的讨论内容', author: FORGED_AUTHOR, id: FORGED_ID, role: 'teacher' }
});
ok('讨论区：POST /api/discussions 返回 201', d1.status === 201, `实际 ${d1.status} ${JSON.stringify(d1.body)}`);
ok('讨论区：请求体 author 被忽略，服务端强制学习者短标识',
  d1.body?.author === `学生-${shortA}`, `期望 学生-${shortA}，实际 ${JSON.stringify(d1.body?.author)}`);
ok('讨论区：请求体 id 被忽略，服务端自行生成',
  d1.body?.id !== FORGED_ID && typeof d1.body?.id === 'string' && d1.body.id.length === 36,
  `实际 id=${JSON.stringify(d1.body?.id)}`);
ok('讨论区：响应不含请求体注入的 role 字段', !('role' in (d1.body || {})), JSON.stringify(d1.body));

const d2 = await call('/api/discussions', {
  method: 'POST', cookie: idC,
  body: { chapterKey: chapters[0]?.key || 'ch03', text: 'C 的讨论内容', author: FORGED_AUTHOR }
});
ok('讨论区：不同学习者的 author 短标识不同',
  d2.body?.author === `学生-${shortC}` && d2.body.author !== d1.body?.author,
  `A=${JSON.stringify(d1.body?.author)} C=${JSON.stringify(d2.body?.author)}`);

const dList = (await call('/api/discussions', { cookie: idB })).body || [];
const stored = dList.find(d => d.id === d1.body?.id);
ok('讨论区：落库后 author 仍为服务端强制值（不可伪造）',
  stored?.author === `学生-${shortA}`, JSON.stringify(stored));
ok('讨论区：共享区中不存在 author 为「课程管理员」的记录',
  !dList.some(d => d.author === FORGED_AUTHOR),
  `命中 ${dList.filter(d => d.author === FORGED_AUTHOR).length} 条`);

/* ================= 证据落盘 ================= */

dumpEvidence('qa-api-isolation-idempotency.evidence.json', {
  base: BASE,
  identities: { A: idA, B: idB, C: idC },
  discovered: { stepId, entryId, taskKey, entryKey, blankSlot },
  isolation: {
    aProgressKeys: Object.keys(aProgress || {}),
    aNotesCount: (aNotes || []).length,
    aBookmarks: aBookmarks, aAnswersKeys: Object.keys(aAnswers || {}),
    bProgressKeys: Object.keys(bProgress || {}),
    bNotesCount: (bNotes || []).length,
    bBookmarks: bBookmarks, bAnswersKeys: Object.keys(bAnswers || {}),
    bLearnMode, bGates, bLearningEntry: bEntry
  },
  deleteAttempts: { byB: delByB.status, viewByB: vdelByB.status },
  discussion: { aAuthor: d1.body?.author, cAuthor: d2.body?.author, forgedUsed: dList.some(d => d.author === FORGED_AUTHOR) }
});

/* ================= 清理本脚本写入的数据 ================= */

for (const n of (await call('/api/notes', { cookie: idA })).body || []) {
  await call(`/api/notes/${n.id}`, { method: 'DELETE', cookie: idA });
}
for (const n of (await call('/api/view/notes', { cookie: idA })).body || []) {
  await call(`/api/view/notes/${n.id}`, { method: 'DELETE', cookie: idA });
}
await call('/api/progress', { method: 'POST', cookie: idA, body: { stepId, done: false } });
await call('/api/view/progress', { method: 'POST', cookie: idA, body: { taskKey, done: false } });
await call('/api/view/gates', { method: 'POST', cookie: idA, body: { scopeKey: entryKey, gate: 'read', done: false } });
await call('/api/view/learnentry', { method: 'POST', cookie: idA, body: { learningEntry: 'logic' } });

console.log('\n（讨论区为共享区且无删除接口，遗留讨论条目属预期）');
A.finish();
