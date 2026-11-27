/* qa-api-store-data-loss.mjs —— 损坏数据哨兵：分桶/讨论区文件损坏不得被静默清空（QA-04-api-002 常驻守卫）
 *
 * 覆盖点（round-04 new-test-ideas §3(2)，~18 条断言）：
 *   ① 学习者 A 写入 progress/notes/bookmarks → 破坏分桶文件 → 读接口不得 5xx；
 *   ② 损坏件必须被保留为 <file>.corrupt-<ts>（round-04 修复的 preserveCorrupt 路径——本条自此是
 *      QA-04-api-002 的常驻哨兵，预期绿；若红说明修复退化）；
 *   ③ 保留是 **rename 保真**：.corrupt-<ts> 的字节与我写入的损坏字节完全一致（不得重写/截断/删除）；
 *   ④ 保留件里可找回先前的数据（用「前缀损坏」腿：解析必败但正文几乎全存 → 哨兵笔记/书签仍可找回）；
 *   ⑤ 损坏后的写入不得销毁保留件（POST 成功 + .corrupt-* 数量/大小/mtime 原样）；
 *   ⑥ 人工恢复流程可行：把保留件内容修复（写回原始字节）→ 改名回原位 → 数据完整回来；
 *   ⑦ 「文件不存在」（新学习者，返回空分桶是正确语义且**不**产生 .corrupt-*）
 *      与「文件损坏」（产生 .corrupt-*）两腿必须可区分；
 *   ⑧ 全局讨论区 discussions.json 同病同测；
 *   ⑨ 服务端日志必须留下可见信号（[store] 学习数据文件损坏）。
 *
 * 损坏模式说明：preserveCorrupt 保留的是**损坏时的字节**（rename），不是原始数据——
 *   原始数据在「损坏发生那一刻」就已经失去。因此「可找回」断言用**前缀损坏**（毁掉文件头 20 字节）：
 *   JSON 必然解析失败（触发保留路径），而正文里的笔记/书签几乎全存，人工修复有望找回。
 *   「改名回滚 ⇒ 数据完整回来」按修复注释的语义实现为**人工恢复流程**（修复保留件 → 改名回原位）。
 *
 * 现场纪律：每个破坏动作前备份（内存 + .qa-bak-*），测完恢复原状并清掉全部 .corrupt-* / .qa-bak-*
 *   临时件，不污染同泳道其它脚本（讨论区是全局共享的，尤其要恢复）。
 *
 * 只测不改：不修改产品代码与内容根；破坏动作只针对本脚本自建的学习者分桶与讨论区（备份后恢复）。
 * 运行：node qa-api-store-data-loss.mjs（需泳道服务）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, dumpEvidence, makeAsserter, get, post } from './_kit.mjs';

const A = makeAsserter();
console.log(`[qa-api-store-data-loss] 端点：${BASE} ｜ 数据根：${path.join(LANE_ROOT, 'data')}`);

const DATA = path.join(LANE_ROOT, 'data');
const LEARNERS = path.join(DATA, 'learners');
const DISC = path.join(DATA, 'discussions.json');
const learnerFile = id => path.join(LEARNERS, `${id}.json`);
const corruptSiblings = file => {
  const dir = path.dirname(file), base = path.basename(file);
  try { return fs.readdirSync(dir).filter(n => n.startsWith(base + '.corrupt-')).map(n => path.join(dir, n)); }
  catch { return []; }
};
const ts = Date.now();
const baks = [];
const backup = file => { const bak = `${file}.qa-bak-${ts}-${baks.length}`; fs.copyFileSync(file, bak); baks.push({ file, bak }); return bak; };
const steps = [];

/* ================== 前置：造数据（学习者 A：进度 + 2 笔记 + 书签） ================== */
const LEARNER_A = crypto.randomUUID();
const optA = { cookie: LEARNER_A };
const outline = await get('/api/outline', optA);
const stepId = outline.body?.chapters?.[0]?.entries?.[0]?.steps?.[0]?.id;
const entryId = outline.body?.chapters?.[0]?.entries?.[0]?.id;
console.log(`[前置] stepId=${stepId} entryId=${entryId}`);

const MARK_NOTE_1 = `哨兵笔记-挂步骤-${ts}`;
const MARK_NOTE_2 = `哨兵笔记-全局-${ts}`;
const rProg = await post('/api/progress', { stepId, done: true }, optA);
const rNote1 = await post('/api/notes', { stepId, text: MARK_NOTE_1 }, optA);
const rNote2 = await post('/api/notes', { text: MARK_NOTE_2 }, optA);
const rBm = await post('/api/bookmarks', { entryId }, optA);
A.ok('前置造数成功（进度/2 笔记/书签全部 2xx）',
  [rProg, rNote1, rNote2, rBm].every(r => r.status >= 200 && r.status < 300),
  `progress=${rProg.status} notes=${rNote1.status}/${rNote2.status} bookmarks=${rBm.status}`);

const fileA = learnerFile(LEARNER_A);
A.ok('学习者分桶文件已落盘且为合法 JSON',
  fs.existsSync(fileA) && (() => { try { JSON.parse(fs.readFileSync(fileA, 'utf8')); return true; } catch { return false; } })(),
  fileA);
const ORIGINAL_A = fs.readFileSync(fileA, 'utf8');

/* ================== ① 损坏分桶（前缀损坏腿）：读不得 5xx、原文件必须保留 ================== */
console.log('\n---- ① learners 分桶损坏（前缀损坏：解析必败、正文几乎全存） ----');
const bakA = backup(fileA);
const CORRUPT_A = '((((QA-CORRUPTED-A))))' + ORIGINAL_A.slice(22);   /* 毁文件头 22 字节，正文保留 */
fs.writeFileSync(fileA, CORRUPT_A, 'utf8');                          /* 破坏动作（已有备份） */

const gProg = await get('/api/progress', optA);
steps.push({ step: 'corrupt-read-progress', status: gProg.status });
const corrupts1 = corruptSiblings(fileA);
A.ok('损坏分桶的读接口不得 5xx（服务必须仍可用）',
  gProg.status >= 200 && gProg.status < 500, `实际 ${gProg.status}`);

const corruptBytes = corrupts1.length ? fs.readFileSync(corrupts1[0], 'utf8') : '';
A.ok('损坏件被保留为 .corrupt-<ts> 且 rename 保真（字节与写入的损坏字节一致；原位不再存在）',
  corrupts1.length === 1 && !fs.existsSync(fileA) && corruptBytes === CORRUPT_A,
  corrupts1.length ? `保留件 ${path.basename(corrupts1[0])}，字节一致=${corruptBytes === CORRUPT_A}，原位已消失=${!fs.existsSync(fileA)}` : '没有保留件（原数据已销毁！）');

A.ok('保留件里可找回先前的数据（2 条哨兵笔记 + 书签；损坏只毁了文件头，正文仍在）',
  corruptBytes.includes(MARK_NOTE_1) && corruptBytes.includes(MARK_NOTE_2) && corruptBytes.includes(String(entryId)),
  `笔记1=${corruptBytes.includes(MARK_NOTE_1)} 笔记2=${corruptBytes.includes(MARK_NOTE_2)} 书签=${corruptBytes.includes(String(entryId))}`);

/* ================== ② 损坏后的写入不得销毁保留件 ================== */
const snap1 = corrupts1.map(p => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }));
const wProg = await post('/api/progress', { stepId, done: true }, optA);
steps.push({ step: 'corrupt-then-write-progress', status: wProg.status });
A.ok('损坏后的写入可用（POST 2xx，新分桶从空重建是允许的——只要保留件健在）',
  wProg.status >= 200 && wProg.status < 300, `实际 ${wProg.status}`);
await new Promise(r => setTimeout(r, 150));   /* 等落盘 */
const corrupts2 = corruptSiblings(fileA);
const untouched = snap1.length > 0 && corrupts2.length === snap1.length
  && snap1.every(s => fs.existsSync(s.p) && fs.statSync(s.p).size === s.size && fs.statSync(s.p).mtimeMs === s.mtime);
A.ok('后续写入不销毁/不改写保留件（数量/大小/mtime 原样）',
  untouched, `写前 ${snap1.length} 件 -> 写后 ${corrupts2.length} 件，未被动=${untouched}`);

const newBucket = fs.existsSync(fileA) ? (() => { try { return JSON.parse(fs.readFileSync(fileA, 'utf8')); } catch { return null; } })() : null;
A.ok('新分桶合法但不含旧笔记（旧数据只活在保留件里——这正是「静默清空」与「保留待恢复」的分界）',
  !!newBucket && !(newBucket.notes || []).some(n => n.text === MARK_NOTE_1 || n.text === MARK_NOTE_2) && corrupts2.length >= 1,
  `新文件合法=${!!newBucket} 旧笔记混入=${!!newBucket && (newBucket.notes || []).some(n => n.text === MARK_NOTE_1)} 保留件=${corrupts2.length}`);

/* ================== ③ 人工恢复流程：修复保留件 → 改名回原位 → 数据完整回来 ================== */
fs.writeFileSync(corrupts2[0], ORIGINAL_A, 'utf8');   /* 模拟人工修复：把保留件内容修复为原始数据 */
fs.rmSync(fileA, { force: true });
fs.renameSync(corrupts2[0], fileA);
const gNotes = await get('/api/notes', optA);
steps.push({ step: 'human-repair-rollback-notes', status: gNotes.status });
const notesList = Array.isArray(gNotes.body) ? gNotes.body : [];
A.ok('人工恢复流程可行（修复 .corrupt-* → 改名回原位 → 哨兵笔记全部回来）',
  notesList.some(n => n.text === MARK_NOTE_1) && notesList.some(n => n.text === MARK_NOTE_2) && corruptSiblings(fileA).length === 0,
  `恢复后笔记 ${notesList.length} 条，哨兵命中 ${notesList.filter(n => n.text === MARK_NOTE_1 || n.text === MARK_NOTE_2).length}，无新 .corrupt=${corruptSiblings(fileA).length === 0}`);

/* ================== ④ 「文件不存在」与「文件损坏」两腿对拍 ================== */
console.log('\n---- ④ 不存在 vs 损坏 两腿对拍 ----');
const LEARNER_B = crypto.randomUUID();   /* 全新学习者：无分桶文件 */
const gB = await get('/api/progress', { cookie: LEARNER_B });
const bCorrupts = corruptSiblings(learnerFile(LEARNER_B));
A.ok('腿1（文件不存在）：新学习者 GET 200 且返回空对象（正确语义）',
  gB.status === 200 && gB.isJson && gB.body && typeof gB.body === 'object' && Object.keys(gB.body).length === 0,
  `实际 ${gB.status} body=${JSON.stringify(gB.body).slice(0, 60)}`);
A.ok('腿1（文件不存在）：不产生任何 .corrupt-*（与损坏腿行为可区分）',
  bCorrupts.length === 0, `产生 ${bCorrupts.length} 件`);
A.ok('两腿可区分（损坏 → 保留件；不存在 → 无保留件）',
  corrupts1.length >= 1 && bCorrupts.length === 0,
  `损坏腿 ${corrupts1.length} 件 / 不存在腿 ${bCorrupts.length} 件`);

/* ================== ⑤ 全局讨论区 discussions.json 同病同测 ================== */
console.log('\n---- ⑤ discussions.json 损坏（前缀损坏腿） ----');
const MARK_DISC = `哨兵讨论帖-${ts}`;
/* 现场快照必须取在种子帖**之前**：讨论区是全局共享的，恢复要回到「本脚本动手前」的精确状态，
   否则会把种子帖留给后续脚本（round-05 实测：残留 chapterKey:null 帖把 qa-api-local-web-parity
   的「响应结构逐条一致」断言打红——web 侧混入 null 键而本地版全新实例没有）。 */
const discExistedBeforeSeed = fs.existsSync(DISC);
const DISC_ORIGINAL = discExistedBeforeSeed ? fs.readFileSync(DISC, 'utf8') : null;
const seed = await post('/api/discussions', { chapterKey: null, text: MARK_DISC }, optA);
A.ok('前置：讨论区种子帖写入成功且 discussions.json 落盘',
  seed.status >= 200 && seed.status < 300 && fs.existsSync(DISC),
  `POST=${seed.status} 文件=${fs.existsSync(DISC)}`);
const DISC_BEFORE = fs.readFileSync(DISC, 'utf8');   /* 种子后的字节（损坏腿的对拍基准） */
backup(DISC);
const CORRUPT_D = '((((QA-CORRUPTED-D))))' + DISC_BEFORE.slice(22);
fs.writeFileSync(DISC, CORRUPT_D, 'utf8');   /* 破坏动作（已有备份） */

const gDisc = await get('/api/discussions', optA);
steps.push({ step: 'discussions-corrupt-read', status: gDisc.status });
const discCorrupts1 = corruptSiblings(DISC);
A.ok('损坏的 discussions.json 读不得 5xx，且原文件被保留为 .corrupt-<ts>（同病同测：讨论区也不得静默清空）',
  gDisc.status >= 200 && gDisc.status < 500 && discCorrupts1.length === 1,
  `GET=${gDisc.status} 保留件=${discCorrupts1.length}`);

const discBytes = discCorrupts1.length ? fs.readFileSync(discCorrupts1[0], 'utf8') : '';
A.ok('讨论区保留件里能找回哨兵帖（先前的讨论不被静默清空）',
  discBytes.includes(MARK_DISC),
  `哨兵帖命中=${discBytes.includes(MARK_DISC)}`);

const discSnap = discCorrupts1.map(p => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }));
const wDisc = await post('/api/discussions', { chapterKey: null, text: `损坏后新帖-${ts}` }, optA);
steps.push({ step: 'discussions-corrupt-then-write', status: wDisc.status });
const discCorrupts2 = corruptSiblings(DISC);
A.ok('讨论区损坏后仍可发帖，且保留件不被销毁',
  wDisc.status >= 200 && wDisc.status < 300 && discCorrupts2.length === discSnap.length
    && discSnap.every(s => fs.existsSync(s.p) && fs.statSync(s.p).size === s.size && fs.statSync(s.p).mtimeMs === s.mtime),
  `POST=${wDisc.status} 写前/写后保留件 ${discSnap.length}/${discCorrupts2.length}`);

/* ================== ⑥ 服务端日志可见信号 ================== */
let logSignal = '';
try {
  const errLog = path.join(LANE_ROOT, 'logs', 'server.err.log');
  if (fs.existsSync(errLog)) {
    const hits = fs.readFileSync(errLog, 'utf8').split(/\r?\n/).filter(l => l.includes('学习数据文件损坏') || l.includes('.corrupt-'));
    logSignal = hits.slice(-6).join('\n');
  }
} catch { /* 只影响佐证 */ }
A.ok('服务端日志留有可见信号（[store] 学习数据文件损坏 / *.corrupt-*）',
  logSignal.length > 0, logSignal ? logSignal.split(/\r?\n/)[0].slice(0, 100) : '日志无信号');

/* ================== ⑦ 恢复现场 ================== */
console.log('\n---- ⑦ 恢复现场 ----');
let strayCorrupts = [...corruptSiblings(fileA), ...corruptSiblings(DISC)];
for (const p of strayCorrupts) fs.rmSync(p, { force: true });
fs.writeFileSync(fileA, ORIGINAL_A, 'utf8');        /* 恢复学习者 A 的原始分桶 */
/* 恢复讨论区到「本脚本动手前」的精确状态：原先存在 ⇒ 原样字节；原先不存在 ⇒ 删除种子出来的文件
   （不得把 chapterKey:null 的种子帖留给后续脚本） */
if (discExistedBeforeSeed) fs.writeFileSync(DISC, DISC_ORIGINAL, 'utf8');
else fs.rmSync(DISC, { force: true });
for (const { bak } of baks) fs.rmSync(bak, { force: true });

strayCorrupts = [...corruptSiblings(fileA), ...corruptSiblings(DISC)];
const baksLeft = fs.readdirSync(LEARNERS).filter(n => n.includes('.qa-bak-')).length;
const restored = fs.readFileSync(fileA, 'utf8') === ORIGINAL_A
  && (discExistedBeforeSeed ? fs.existsSync(DISC) && fs.readFileSync(DISC, 'utf8') === DISC_ORIGINAL : !fs.existsSync(DISC));
A.ok('现场已恢复（无 .corrupt-* / 无 .qa-bak-* 残留，原文件字节一致）',
  strayCorrupts.length === 0 && baksLeft === 0 && restored,
  `残留 corrupt=${strayCorrupts.length} bak=${baksLeft} 恢复一致=${restored}`);

const gFinal = await get('/api/notes', optA);
const finalNotes = Array.isArray(gFinal.body) ? gFinal.body : [];
A.ok('收尾自检：恢复后学习者 A 的哨兵笔记仍可读（现场恢复未破坏数据）',
  finalNotes.some(n => n.text === MARK_NOTE_1) && finalNotes.some(n => n.text === MARK_NOTE_2),
  `笔记 ${finalNotes.length} 条`);

dumpEvidence('qa-api-store-data-loss.json', {
  generatedAt: new Date().toISOString(), base: BASE,
  learnerA: LEARNER_A, learnerB: LEARNER_B,
  learners: {
    corruptRead: { status: gProg.status, preserved: corrupts1.map(p => path.basename(p)), renameFidelity: corruptBytes === CORRUPT_A, markersFound: [MARK_NOTE_1, MARK_NOTE_2, String(entryId)].map(m => corruptBytes.includes(m)) },
    writeAfterCorrupt: { status: wProg.status, preservedUntouched: untouched, preservedCount: corrupts2.length },
    humanRepairRollback: { status: gNotes.status, notesRecovered: notesList.filter(n => n.text === MARK_NOTE_1 || n.text === MARK_NOTE_2).length },
    legMissing: { status: gB.status, corrupts: bCorrupts.length },
    final: { status: gFinal.status, notes: finalNotes.length }
  },
  discussions: {
    seed: { status: seed.status },
    corruptRead: { status: gDisc.status, preserved: discCorrupts1.map(p => path.basename(p)), markerFound: discBytes.includes(MARK_DISC) },
    writeAfterCorrupt: { status: wDisc.status, preservedCount: discCorrupts2.length }
  },
  serverLogSignal: logSignal,
  steps
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-store-data-loss.json')).replace(/\\/g, '/')}`);

A.finish();
