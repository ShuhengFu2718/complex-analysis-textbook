/* B3 发行版断言（web 版基线）：/api/edition 只读下发 + /api/purge 未注册 404 双保险 */
/* 基址可由 C5_BASE_URL 覆盖：并行泳道回归时各自指向隔离端口（默认仍为 5175） */
const BASE = process.env.C5_BASE_URL || 'http://localhost:5175';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};

const e = await fetch(`${BASE}/api/edition`).then(r => r.json());
check('edition readonly fields', e.edition === 'web' && e.dataManagement === false && !!e.about?.version && !!e.about?.editionLabel, JSON.stringify(e));
check('web purge 404 (not registered)', (await fetch(`${BASE}/api/purge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categories: ['progress'] }) })).status === 404);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);