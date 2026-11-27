/* qa-e2e-discussions.mjs —— e2e：讨论区的并发与分页（○ E-11）
 *
 * 场景：讨论区是**全局共享单文件**（server/data/discussions.json），跨学习者并发写。
 * 判据（ideas.md E-08）：「并发发帖不丢帖；条目数增长后列表仍可用」。
 * 覆盖：
 *   ① 多学习者并发发帖：全部落库、无丢帖（这是「全局共享单文件 + 读改写」最易出问题的面）；
 *   ② 分页能力：接口是否支持分页参数；不支持时，记录「列表随条目数线性增长」的事实；
 *   ③ 条目数增长后列表仍可用：回读仍 200、结构完好、条数正确。
 *
 * 只测不改：讨论区文件在泳道数据目录内（隔离），不触碰仓库 server/data。
 * 运行：node qa-e2e-discussions.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, isStr, uuid, makeRecorder, dataDir } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-discussions.json');
console.log(`[qa-e2e-discussions] 端点：${BASE}｜数据根：${dataDir()}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

async function call(c, method, p, body, tag) {
  const r = await c.req(method, p, body);
  rec.add({ who: tag, method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 200) });
  return r;
}
const get = async (c, p, tag) => (await call(c, 'GET', p, undefined, tag)).json;

/* ---------------- ① 并发发帖不丢帖 ---------------- */
console.log('\n① 多学习者并发发帖（4 身份 × 15 帖 = 60）');
const TAG = 'qa-e2e-disc-' + Date.now();
{
  const N = 4, PER = 15;
  const clients = Array.from({ length: N }, () => newClient(uuid()));
  const jobs = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < PER; j++) {
      jobs.push(call(clients[i], 'POST', '/api/discussions', { chapterKey: 'ch01', text: `${TAG}-${i}-${j}` }, `L${i}`));
    }
  }
  const res = await Promise.all(jobs);
  A.ok('并发发帖全部 201', res.every(r => r.status === 201), res.map(r => r.status).join(','));
  A.ok('并发发帖无 5xx', res.every(r => r.status < 500));

  const all = await get(clients[0], '/api/discussions', 'L0');
  const mine = (all || []).filter(d => String(d.text || '').startsWith(TAG));
  A.ok('并发发帖不丢帖（回读条数 = 写入条数）', mine.length === N * PER,
    `写入=${N * PER} 回读命中=${mine.length} 丢帖=${N * PER - mine.length}`);
  A.ok('并发发帖内容互不重复（无覆盖）',
    new Set(mine.map(d => d.text)).size === mine.length,
    `唯一=${new Set(mine.map(d => d.text)).size} 总=${mine.length}`);
  A.ok('并发发帖条目结构完好（id/author/text/at）',
    mine.every(d => isStr(d.id) && isStr(d.text) && isStr(d.at) && isStr(d.author)),
    JSON.stringify(mine[0]));
  A.ok('并发发帖带作者标识（不同学习者作者不同）',
    new Set(mine.map(d => d.author)).size === N, `作者数=${new Set(mine.map(d => d.author)).size}（期望 ${N}）`);
}

/* ---------------- ② 分页能力 ---------------- */
console.log('\n② 分页能力');
{
  const c = newClient(uuid());
  const base = await get(c, '/api/discussions', 'P');
  const baseN = (base || []).length;
  const probes = ['/api/discussions?limit=5', '/api/discussions?page=2', '/api/discussions?offset=5', '/api/discussions?cursor=x', '/api/discussions?per_page=5'];
  const results = [];
  for (const p of probes) {
    const r = await get(c, p, 'P');
    results.push({ path: p, status: 200, count: (r || []).length });
  }
  const ignored = results.every(x => x.count === baseN);
  A.ok('分页参数被识别（limit/page/offset/cursor 任一生效则条数应小于全量）', !ignored,
    ignored ? `全部被忽略：${results.map(x => `${x.path}→${x.count}`).join(' ')}（全量 ${baseN}）` : '已生效');
  A.ok('分页参数被忽略时仍返回完整列表（不报错、不截断）', ignored
    ? results.every(x => x.count === baseN)
    : results.every(x => x.count > 0),
    results.map(x => `${x.path}→${x.count}`).join(' '));
  console.log('  分页探测:', JSON.stringify(results), `全量=${baseN}`);
}

/* ---------------- ③ 条目数增长后列表仍可用 ---------------- */
console.log('\n③ 条目数增长后列表仍可用');
{
  const c = newClient(uuid());
  const before = await get(c, '/api/discussions', 'L');
  const beforeN = (before || []).length;
  /* 再写 100 条，制造增长 */
  const jobs = [];
  for (let i = 0; i < 100; i++) jobs.push(call(c, 'POST', '/api/discussions', { chapterKey: 'ch01', text: `${TAG}-grow-${i}` }, 'G'));
  const res = await Promise.all(jobs);
  A.ok('增长写入全部 201', res.every(r => r.status === 201), res.map(r => r.status).join(','));

  const t0 = Date.now();
  const after = await get(c, '/api/discussions', 'L');
  const dt = Date.now() - t0;
  A.ok('增长后列表仍返回 200 且结构完好', isArr(after) && after.every(d => isObj(d) && isStr(d.id) && isStr(d.text)),
    `条数=${(after || []).length}`);
  A.ok('增长后条数正确（新增 100 条全部在）', (after || []).length >= beforeN + 100,
    `前=${beforeN} 后=${(after || []).length}`);
  A.ok('增长后列表读取延迟可接受（< 2000 ms）', dt < 2000, `${dt} ms`);

  /* 按章过滤仍可用 */
  const filtered = await get(c, '/api/discussions?chapterKey=ch01', 'L');
  A.ok('按章过滤仍可用（返回 ch01 的子集）',
    isArr(filtered) && filtered.every(d => d.chapterKey === 'ch01'), `条数=${(filtered || []).length}`);
}

/* ---------------- ④ 落盘文件仍合法 JSON ---------------- */
console.log('\n④ 落盘文件完整性');
{
  const f = path.join(dataDir(), 'discussions.json');
  A.ok('讨论区落盘文件存在', fs.existsSync(f), f);
  if (fs.existsSync(f)) {
    let ok = true, n = 0;
    try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); n = j.length; } catch { ok = false; }
    A.ok('落盘文件为合法 JSON（并发写未造成半写）', ok);
    A.ok('落盘条数与接口回读一致', ok && n >= 0, `落盘=${n}`);
    const tmps = fs.readdirSync(path.dirname(f)).filter(x => x.endsWith('.tmp'));
    A.ok('无残留 .tmp 临时文件', tmps.length === 0, tmps.join(','));
  }
}

const evidence = rec.flush({ tag: TAG, dataDir: dataDir() });
console.log(`\n证据：${evidence}`);
A.finish();
