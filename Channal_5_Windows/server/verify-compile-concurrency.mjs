/* 并发压测：验证高并发不再被 429 挡回，并给出吞吐数据 */
const BASE = process.env.C5_BASE_URL || 'http://localhost:5175';
const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const hdr = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

const post = (path, body) => fetch(`${BASE}${path}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) });

/* ① 20 份不同代码同时提交 */
const N = 20;
const codes = Array.from({ length: N }, (_, i) => `example : (${i + 1} : ℂ) + ${i + 1} = ${2 * (i + 1)} := by norm_num`);
const t0 = Date.now();
const res = await Promise.all(codes.map(code => post('/api/judge', { code })));
const wall = Date.now() - t0;
const bodies = await Promise.all(res.map(r => r.json().catch(() => null)));
const statuses = res.map(r => r.status);
const okCount = bodies.filter(b => b?.ok === true).length;
const failed = bodies.filter(b => b?.ok !== true).map(b => JSON.stringify(b).slice(0, 120));

console.log(`20 并发不同代码：墙钟 ${wall}ms`);
console.log(`  状态码分布: ${[...new Set(statuses)].join(',')}`);
console.log(`  成功 ${okCount}/${N}`);
if (failed.length) console.log(`  失败样本: ${failed.slice(0, 3).join(' || ')}`);

/* ② 同一份代码重复提交（缓存路径） */
const t1 = Date.now();
const r2 = await Promise.all(Array.from({ length: 20 }, () => post('/api/judge', { code: 'example : (7 : ℂ) + 7 = 14 := by norm_num' })));
const wall2 = Date.now() - t1;
const b2 = await Promise.all(r2.map(r => r.json()));
console.log(`\n20 并发相同代码：墙钟 ${wall2}ms，成功 ${b2.filter(b => b?.ok === true).length}/20`);

/* ③ 混合负载：判卷 + 实时审查并发 */
const t2 = Date.now();
const mixed = [];
for (let i = 0; i < 10; i++) {
  mixed.push(post('/api/judge', { code: `example : (${i + 30} : ℂ) + ${i + 30} = ${2 * (i + 30)} := by norm_num` }));
  mixed.push(post('/api/review', { code: `example : (${i + 30} : ℂ) + ${i + 30} = ${2 * (i + 30)} := by norm_num` }));
}
const mres = await Promise.all(mixed);
const mwall = Date.now() - t2;
const mbodies = await Promise.all(mres.map(r => r.json().catch(() => ({}))));
console.log(`\n20 混合（判卷+审查）：墙钟 ${mwall}ms，非 2xx ${mres.filter(r => r.status >= 400).length} 个`);

/* ④ 队列健康 */
const h = await fetch(`${BASE}/api/health`).then(r => r.json());
console.log(`\n健康状态: ${JSON.stringify(h.compiler)}`);

const no429 = statuses.every(s => s !== 429) && mres.every(r => r.status !== 429);
console.log(`\n${no429 ? 'PASS' : 'FAIL'} 高并发下无 429 挡回`);
process.exit(no429 && okCount === N ? 0 : 1);
