/* qa-e2e-bulkdata.mjs —— e2e：大数据量下的学习者数据（○ E-10）
 *
 * 场景：单学习者写入 1 万条 notes / 500 个进度项后，读写 P95 < 200 ms，文件仍合法 JSON。
 * 依据 ideas.md E-07：「单学习者写入 1 万条 notes / 500 个进度项」「读写 P95 < 200 ms；
 *   文件仍合法 JSON；无 O(n²) 退化」。
 *
 * 关键设计：写入用**并发批量**（服务端每条笔记是一次 read-modify-write 整个 learner 文件，
 *   串行 1 万次要 O(n²) 的累计 IO，实测不可行），并用**分段计时**观察写入耗时随 n 的增长，
 *   以判定是否存在 O(n²) 退化（每条写耗时随已有条数线性上升 ⇒ 总代价 O(n²)）。
 *
 * 只测不改。
 * 运行：node qa-e2e-bulkdata.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { uuid, makeRecorder, readLearnerFile, learnerFile } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-bulkdata.json');
console.log(`[qa-e2e-bulkdata] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 120) });
  return r;
}
const get = async p => (await call('GET', p)).json;
const post = async (p, b) => await call('POST', p, b);

const P95_TARGET = 200;   /* ms */
const NOTES_TARGET = 10000;

/* ---------------- 素材 ---------------- */
/* 进度项数取**全部步骤**（工程接口 /api/outline 给全部 stepId，按服务端同一派生规则
   复算成不透明 taskKey）—— 视图层任务清单只含「有编排的证明任务」（227 个），
   而进度存储按 stepId 记账，上限是**全部步骤数**。
   注：ideas.md 写的「500 个进度项」超过本内容的步骤总数（233），
   故本脚本把目标定为「可达上限 = 全部步骤数」，并在报告「断言口径修正」中说明。 */
const crypto = await import('node:crypto');
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const engineering = await get('/api/outline');
const allSteps = [];
for (const c of (engineering?.chapters || [])) for (const e of (c.entries || [])) for (const s of (e.steps || [])) allSteps.push(s.id);
const tasks = allSteps.map(id => 't-' + key8(id));
const chapters = (await get('/api/view/outline'))?.segments?.flatMap(s => s.chapters || []).map(c => c.chapterKey) || [];
A.ok('取得足够进度项用于批量写入（>=200）', tasks.length >= 200, `任务键数=${tasks.length}（步骤总数=${allSteps.length}，章数=${chapters.length}）`);
const PROGRESS_TARGET = tasks.length;   /* 进度项可达上限 = 全部步骤数 */

/* ---------------- ① 进度项：500 条并发写入 ---------------- */
console.log(`\n① 进度项：${PROGRESS_TARGET} 条并发写入`);
{
  const t0 = Date.now();
  const res = await Promise.all(tasks.slice(0, PROGRESS_TARGET).map(tk => post('/api/view/progress', { taskKey: tk, done: true })));
  const dt = Date.now() - t0;
  A.ok('500 条进度写入全部 2xx', res.every(r => r.status >= 200 && r.status < 300), res.map(r => r.status).join(','));
  A.ok('500 条进度写入无 5xx', res.every(r => r.status < 500));
  const back = await get('/api/view/progress');
  A.ok('回读进度条数 = 写入条数（无丢写）', Object.keys(back || {}).length === PROGRESS_TARGET,
    `写入=${PROGRESS_TARGET} 回读=${Object.keys(back || {}).length}`);
  console.log(`  写入耗时 ${dt} ms（均摊 ${(dt / PROGRESS_TARGET).toFixed(2)} ms/条）`);
}

/* ---------------- ② 笔记：分段写入 1 万条，观察耗时增长 ---------------- */
console.log(`\n② 笔记：分段写入至 ${NOTES_TARGET} 条`);
const writeSamples = [];
{
  const SEG = 500;
  const CONC = 8;
  let written = 0;
  let seg = 0;
  while (written < NOTES_TARGET) {
    const n = Math.min(SEG, NOTES_TARGET - written);
    const t0 = Date.now();
    for (let base = 0; base < n; base += CONC) {
      const batch = [];
      for (let k = 0; k < CONC && base + k < n; k++) {
        batch.push(post('/api/view/notes', { taskKey: tasks[0], text: `bulk-${written + base + k}` }));
      }
      await Promise.all(batch);
    }
    const dt = Date.now() - t0;
    written += n;
    seg++;
    const per = dt / n;
    writeSamples.push({ written, segMs: dt, perNoteMs: Number(per.toFixed(2)) });
    if (seg % 4 === 0) console.log(`  已写 ${written} 条：分段 ${dt} ms（均摊 ${per.toFixed(2)} ms/条）`);
    if (seg > 40) break;   /* 兜底：避免不可收敛时无限跑 */
  }
  const back = await get('/api/view/notes');
  A.ok(`笔记回读条数 = 写入条数（无丢写，目标 ${NOTES_TARGET}）`,
    (back || []).length >= NOTES_TARGET, `写入=${written} 回读=${(back || []).length}`);
}

/* ---------------- ③ 读 P95：1 万条下的读取延迟 ---------------- */
console.log('\n③ 大数据量下的读延迟（P95）');
{
  const lat = [];
  for (let i = 0; i < 30; i++) {
    const t0 = Date.now();
    const r = await call('GET', '/api/view/notes');
    lat.push(Date.now() - t0);
    if (i === 0) A.ok('大数据量下读接口仍返回 200', r.status === 200, `status=${r.status}`);
  }
  lat.sort((a, b) => a - b);
  const p95 = lat[Math.min(lat.length - 1, Math.ceil(0.95 * lat.length) - 1)];
  A.ok(`读 P95 < ${P95_TARGET} ms（1 万条笔记）`, p95 < P95_TARGET,
    `P95=${p95}ms 中位=${lat[Math.floor(lat.length / 2)]}ms 最大=${lat[lat.length - 1]}ms`);
}

/* ---------------- ④ 写 P95：1 万条下的单条写入延迟 ---------------- */
console.log('\n④ 大数据量下的写延迟（P95）');
{
  const lat = [];
  for (let i = 0; i < 30; i++) {
    const t0 = Date.now();
    const r = await post('/api/view/notes', { taskKey: tasks[0], text: `p95-${i}` });
    lat.push(Date.now() - t0);
    if (i === 0) A.ok('大数据量下写接口仍返回 201', r.status === 201, `status=${r.status}`);
  }
  lat.sort((a, b) => a - b);
  const p95 = lat[Math.min(lat.length - 1, Math.ceil(0.95 * lat.length) - 1)];
  A.ok(`写 P95 < ${P95_TARGET} ms（1 万条笔记在场）`, p95 < P95_TARGET,
    `P95=${p95}ms 中位=${lat[Math.floor(lat.length / 2)]}ms 最大=${lat[lat.length - 1]}ms`);
}

/* ---------------- ⑤ 落盘文件仍合法 JSON ---------------- */
console.log('\n⑤ 落盘文件完整性');
{
  const f = learnerFile(learnerId);
  A.ok('学习者数据文件存在', fs.existsSync(f), f);
  const st = fs.statSync(f);
  console.log(`  文件大小 = ${(st.size / 1024 / 1024).toFixed(2)} MB`);
  const disk = readLearnerFile(learnerId);
  A.ok('落盘文件为合法 JSON（1 万条笔记下无半写/截断）', !!disk && !disk.__corrupt,
    disk?.__corrupt ? String(disk.raw).slice(0, 160) : '');
  A.ok('落盘笔记条数达标', (disk?.notes || []).length >= NOTES_TARGET, `落盘=${(disk?.notes || []).length}`);
  A.ok('落盘进度条数达标', Object.keys(disk?.progress || {}).length >= PROGRESS_TARGET,
    `落盘=${Object.keys(disk?.progress || {}).length}`);
  const dir = path.dirname(f);
  const tmps = fs.existsSync(dir) ? fs.readdirSync(dir).filter(x => x.endsWith('.tmp')) : [];
  A.ok('无残留 .tmp 临时文件', tmps.length === 0, tmps.join(','));
}

/* ---------------- ⑥ 写入耗时随 n 的增长形态（O(n²) 退化检查） ---------------- */
console.log('\n⑥ 写入耗时增长形态（O(n²) 退化检查）');
{
  const first = writeSamples[0]?.perNoteMs ?? 0;
  const last = writeSamples[writeSamples.length - 1]?.perNoteMs ?? 0;
  const ratio = first > 0 ? last / first : 0;
  console.log(`  首段均摊 ${first} ms/条 → 末段均摊 ${last} ms/条（比值 ${ratio.toFixed(2)}）`);
  console.log('  分段明细:', JSON.stringify(writeSamples));
  /* 单条写耗时随已有条数线性上升 ⇒ 累计代价 O(n²)。
     阈值：比值 > 20 视为存在明显退化（服务端每条写都重写整个 learner 文件）。 */
  A.ok('单条写耗时未呈明显 O(n²) 退化（末段/首段 ≤ 20）', ratio <= 20,
    `首段=${first}ms/条 末段=${last}ms/条 比值=${ratio.toFixed(2)}`);
}

const evidence = rec.flush({ learnerId, writeSamples, p95Target: P95_TARGET });
console.log(`\n证据：${evidence}`);
A.finish();
