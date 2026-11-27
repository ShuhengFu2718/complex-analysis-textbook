/* qa-formal-review-isolation.mjs —— L4 形式化：/api/review 隔离性与 /api/judge ↔ /api/review 互不污染
 *
 * 覆盖点（ideas.md「形式化 / /api/review 隔离」）：
 *   ① /api/review 响应不含 level 字段（README v1.3 契约：审查不产生关卡结论）
 *   ② /api/judge 与 /api/review 互不污染：连续调用后结论不被上一次影响
 *
 * 判据来源：
 *   Channal_5_Windows/README.md:112 「POST /api/review … 响应**不含 level 字段**」
 *   Channal_5_Windows/server/index.js:handleReview（只回 ok/diagnostics/goal/output/ms）
 *
 * 运行：node qa-formal-review-isolation.mjs
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-review-isolation] 端点：${BASE}`);

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function post(p, body) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: HDR, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, keys: j ? Object.keys(j) : [] };
}
async function get(p) {
  const r = await fetch(`${BASE}${p}`, { headers: { Cookie: HDR.Cookie } });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, body: j };
}

const records = [];
/* 注意：字段缺失必须保留为 undefined（不能用 ?? null 归一），
   否则「响应不含 level 字段」这类断言会把「键不存在」误判成「键存在且为 null」。 */
const hasKey = (obj, k) => !!obj && Object.prototype.hasOwnProperty.call(obj, k);
const note = (name, r, extra = {}) => {
  const b = r.body || {};
  const row = {
    name, httpStatus: r.status, responseKeys: r.keys,
    ok: hasKey(b, 'ok') ? b.ok : undefined,
    level: hasKey(b, 'level') ? b.level : undefined,
    goal: hasKey(b, 'goal') ? b.goal : undefined,
    error: hasKey(b, 'error') ? b.error : undefined,
    ...extra,
  };
  records.push(row);
  console.log(`  · ${name} → status=${r.status} keys=[${r.keys.join(',')}] ok=${row.ok} level=${JSON.stringify(row.level)} goal=${JSON.stringify(row.goal)}`);
  return row;
};

/* =====================================================================
 * ① /api/review 响应不含 level 字段（覆盖多种情形）
 * ===================================================================== */
const REVIEW_CASES = [
  ['review 编译通过', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' }],
  ['review sorry', { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' }],
  ['review 编译失败', { code: 'example : (1 : ℂ) + 1 = 3 := by norm_num' }],
  ['review 未解目标', { code: 'example : (1 : ℕ) = 2 := by trivial' }],
  ['review 空 code', { code: '' }],
  ['review 带 stepId', { stepId: 'ch03-goursat-rect-04', code: 'example : True := by trivial' }],
  ['review 夹带 fills', { stepId: 'ch03-goursat-rect-04', code: 'example : True := by trivial', fills: { '1': 'exact h' } }],
];
for (const [name, body] of REVIEW_CASES) {
  const r = await post('/api/review', body);
  const row = note(name, r);
  A.ok(`review 隔离 / ${name}：响应不含 level 字段`, !hasKey(r.body, 'level') && !r.keys.includes('level'),
    `实际 keys=[${r.keys.join(',')}]`);
  A.ok(`review 隔离 / ${name}：响应不含 passed 字段`, !hasKey(r.body, 'passed') && !r.keys.includes('passed'),
    `实际 keys=[${r.keys.join(',')}]`);
}

/* review 空 code 应 400 */
{
  const r = await post('/api/review', { code: '' });
  A.ok('review 隔离 / 空 code：应 400 且带 error', r.status === 400 && typeof r.body?.error === 'string',
    `实际 status=${r.status} body=${JSON.stringify(r.body)}`);
}

/* review 未知 stepId：不应 5xx（review 不校验 stepId） */
{
  const r = await post('/api/review', { stepId: 'no-such-step-xyz', code: 'example : True := by trivial' });
  A.ok('review 隔离 / 未知 stepId：不得 5xx', r.status < 500, `实际 status=${r.status} body=${JSON.stringify(r.body)}`);
}

/* =====================================================================
 * ② /api/judge 的两种模式：关卡模式有 level，自由模式没有
 * ===================================================================== */
{
  const r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
  const row = note('judge 关卡模式（fills）', r);
  A.ok('judge 模式 / 关卡模式：必须含 level 字段', row.level !== undefined, `实际 keys=[${r.keys.join(',')}]`);
}
{
  const r = await post('/api/judge', { code: 'example : True := by trivial' });
  const row = note('judge 自由模式（code）', r);
  A.ok('judge 模式 / 自由模式：不得含 level 字段', !hasKey(r.body, 'level'), `实际 keys=[${r.keys.join(',')}]`);
}

/* =====================================================================
 * ③ 互不污染：连续调用序列
 * ===================================================================== */
const seq = [];

/* 3.1 先让 judge 给出一个「关卡未通过」的结论 */
seq.push(note('seq1 judge 关卡填错', await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact id h' } })));
/* 3.2 紧接着 review 一段正确代码：结论必须与 3.1 无关 */
seq.push(note('seq2 review 正确', await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' })));
/* 3.3 judge 自由模式正确 */
seq.push(note('seq3 judge 自由正确', await post('/api/judge', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' })));
/* 3.4 judge 关卡全对：不得被 3.1 的失败结论污染 */
seq.push(note('seq4 judge 关卡全对', await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } })));
/* 3.5 review sorry → goal.hasSorry=true */
seq.push(note('seq5 review sorry', await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' })));
/* 3.6 review 正确 → goal.hasSorry 必须回到 false（不得被 3.5 污染） */
seq.push(note('seq6 review 正确（复查）', await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' })));
/* 3.7 judge sorry 后再 judge 正确：不得被污染 */
seq.push(note('seq7 judge sorry', await post('/api/judge', { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' })));
seq.push(note('seq8 judge 正确（复查）', await post('/api/judge', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' })));

A.ok('互不污染 / seq2：review 正确 → ok=true 且 hasSorry=false',
  seq[1].ok === true && seq[1].goal?.hasSorry === false, `实际 ${JSON.stringify(seq[1])}`);
A.ok('互不污染 / seq4：judge 关卡全对 → level.passed=true（不受 seq1 影响）',
  seq[3].level?.passed === true, `实际 ${JSON.stringify(seq[3].level)}`);
A.ok('互不污染 / seq5：review sorry → goal.hasSorry=true',
  seq[4].goal?.hasSorry === true, `实际 ${JSON.stringify(seq[4].goal)}`);
A.ok('互不污染 / seq6：review 正确 → hasSorry 必须回到 false（不受 seq5 影响）',
  seq[5].goal?.hasSorry === false, `实际 ${JSON.stringify(seq[5].goal)}`);
A.ok('互不污染 / seq6：review 正确 → ok=true', seq[5].ok === true, `实际 ok=${seq[5].ok}`);
A.ok('互不污染 / seq8：judge 正确 → ok=true（不受 seq7 影响）',
  seq[7].ok === true, `实际 ok=${seq[7].ok}`);

/* 3.9 同一份代码：judge 与 review 的编译结论（ok）必须一致 */
{
  const code = 'example : (1 : ℂ) + 1 = 3 := by norm_num';
  const j = await post('/api/judge', { code });
  const rv = await post('/api/review', { code });
  A.ok('judge/review 一致性：同一份代码的 ok 结论必须一致',
    j.body?.ok === rv.body?.ok, `judge ok=${j.body?.ok} / review ok=${rv.body?.ok}`);
  A.ok('judge/review 一致性：judge 不得含 level，review 不得含 level',
    j.body?.level === undefined && rv.body?.level === undefined,
    `judge keys=[${j.keys.join(',')}] review keys=[${rv.keys.join(',')}]`);
}

/* =====================================================================
 * ④ review 无副作用（不写学习数据）
 * ===================================================================== */
const SNAP_PATHS = ['/api/progress', '/api/notes', '/api/bookmarks', '/api/answers', '/api/learnmode'];
const before = {};
for (const p of SNAP_PATHS) before[p] = JSON.stringify((await get(p)).body);
await post('/api/review', { stepId: 'ch03-goursat-rect-04', code: 'example : True := by sorry' });
await post('/api/review', { code: 'example : True := by trivial' });
for (const p of SNAP_PATHS) {
  const after = JSON.stringify((await get(p)).body);
  A.ok(`review 无副作用 / ${p}：调用前后内容一致`, after === before[p],
    `前=${String(before[p]).slice(0, 160)} / 后=${String(after).slice(0, 160)}`);
}

/* =====================================================================
 * ⑤ judge 同样不写学习数据
 * ===================================================================== */
const b2 = {};
for (const p of SNAP_PATHS) b2[p] = JSON.stringify((await get(p)).body);
await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
await post('/api/judge', { code: 'example : True := by trivial' });
for (const p of SNAP_PATHS) {
  const after = JSON.stringify((await get(p)).body);
  A.ok(`judge 无副作用 / ${p}：调用前后内容一致`, after === b2[p],
    `前=${String(b2[p]).slice(0, 160)} / 后=${String(after).slice(0, 160)}`);
}

/* =====================================================================
 * 证据
 * ===================================================================== */
const evPath = dumpEvidence('qa-formal-review-isolation.json', {
  lane: 'formal', script: 'qa-formal-review-isolation.mjs', base: BASE,
  generatedAt: new Date().toISOString(), records,
});
console.log(`[qa-formal-review-isolation] 证据：${evPath}`);
A.finish();
