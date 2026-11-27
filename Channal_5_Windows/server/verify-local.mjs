/* B3-7b 本地版集成断言（前提：server 以 edition=local 配置运行）：
   身份与 cookie 无关 / purge 按类与全部 / 身份保留 / 越界拒绝 / 课程题库完好 / 两版判卷一致性由 verify-judge 在两版分别运行核对 */
const BASE = process.env.C5_BASE_URL || 'http://localhost:5175';
console.log(`[verify-local] 端点：${BASE}`);
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};
const j = r => (r.ok ? r.json() : r.json().then(e => Promise.reject(new Error(e.error || r.statusText))));
const post = (path, body) => fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/* 1. edition 下发 local */
const e = await fetch(`${BASE}/api/edition`).then(j);
check('local edition fields', e.edition === 'local' && e.dataManagement === true && e.about.editionLabel === '本地版', JSON.stringify(e));

/* 2. 身份与浏览器 cookie 无关（换 cookie 同身份） */
const me1 = await fetch(`${BASE}/api/me`).then(j);
const me2 = await fetch(`${BASE}/api/me`, { headers: { Cookie: 'learner=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' } }).then(j);
check('identity cookie-independent', me1.learnerId === me2.learnerId);

/* 3. purge 按类：仅该类被清 */
await post('/api/progress', { stepId: 'ch03-goursat-rect-04', done: true });
const pg = await fetch(`${BASE}/api/progress`).then(j);
check('progress written before purge', Object.keys(pg).length > 0);
const pr = await post('/api/purge', { categories: ['progress'] }).then(j);
check('purge progress ok', pr.results?.[0]?.ok === true, JSON.stringify(pr));
const pg2 = await fetch(`${BASE}/api/progress`).then(j);
check('progress cleared', Object.keys(pg2).length === 0);
const bm = await post('/api/bookmarks', { entryId: 'ch03-ftc' }).then(j);
check('bookmark unaffected by progress purge', bm.bookmarks?.includes('ch03-ftc') === true);
await post('/api/purge', { categories: ['bookmarks'] });

/* 4. purge 全部七类（frontendPrefs 前端执行不经 API）→ 等价全新学习者但身份保留 */
const prAll = await post('/api/purge', { categories: ['progress', 'notes', 'bookmarks', 'answers', 'learnMode', 'discussions', 'judgeTemp'] }).then(j);
check('purge all 7 classes ok', prAll.results?.length === 7 && prAll.results.every(r => r.ok), JSON.stringify(prAll));
const me3 = await fetch(`${BASE}/api/me`).then(j);
check('identity preserved after purge-all', me3.learnerId === me1.learnerId);
const pg3 = await fetch(`${BASE}/api/progress`).then(j);
check('all cleared equivalent to fresh', Object.keys(pg3).length === 0);

/* 5. 越界类别 400 */
check('purge unknown category 400', (await post('/api/purge', { categories: ['nope'] })).status === 400);
check('purge empty 400', (await post('/api/purge', { categories: [] })).status === 400);

/* 6. 课程与题库物理不可达：清除后课程库完好
   判据与内容规模解耦：v1.6 起内容已由 7 章扩到 15 章，不得再硬编码章数（QA-01-release-001）。
   改为结构性判据：章数 > 0 ＋ 关键章 ch03 存在 ＋ 每章都有条目。
   课程库被破坏（清空 / 缺章 / 条目掏空）时该断言仍必失败，不是恒真。 */
const o = await fetch(`${BASE}/api/outline`).then(j);
const chapters = Array.isArray(o.chapters) ? o.chapters : [];
const chKeys = chapters.map(c => c?.key);
const entryTotal = chapters.reduce((n, c) => n + (Array.isArray(c?.entries) ? c.entries.length : 0), 0);
check('course intact after purge',
  chapters.length > 0 && chKeys.includes('ch03') &&
  chapters.every(c => Array.isArray(c?.entries) && c.entries.length > 0),
  `chapters=${chapters.length} entries=${entryTotal} keys=${chKeys.join(',')}`);
const q = await fetch(`${BASE}/api/quiz/ch03-ml-est-01`).then(j);
/* 挖空数改为「非空」判据（QA-02-release-005）：不写死随内容变化的规模常数 */
check('quiz intact after purge', q.mode === 'level' && Array.isArray(q.holes) && q.holes.length > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);