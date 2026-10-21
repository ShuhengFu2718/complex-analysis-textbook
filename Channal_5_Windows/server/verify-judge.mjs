/* 判卷/审查编译类断言（真实 lake 编译，冷启动慢；单独运行） */
const BASE = process.env.C5_BASE_URL || 'http://localhost:5175';
console.log(`[verify-judge] 端点：${BASE}`);
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};
const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const hdr = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };
const post = (path, body) => fetch(`${BASE}${path}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) }).then(r => r.json());

/* 1. 自由实验判卷（v1.1 契约：无 level 字段） */
const j1 = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' });
check('judge free ok (no level)', j1.ok === true && j1.level === undefined, JSON.stringify(j1).slice(0, 200));

/* 2. 关卡判卷：全部挖空填参考答案 → 编译过 + 关卡过 */
const j2 = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
check('judge level pass', j2.ok === true && j2.level?.passed === true, JSON.stringify(j2).slice(0, 200));

/* 3. 关卡判卷：编译通过但挖空不匹配 → mismatch 定位（exact id h 可编译，不在候选集合） */
const j3 = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact id h' } });
check('judge level mismatch locate', j3.ok === true && j3.level?.passed === false && j3.level?.reason === 'mismatch'
  && j3.level?.failedHoles?.[0]?.key === '1' && j3.level?.failedHoles?.[0]?.type === 'candidates', JSON.stringify(j3).slice(0, 200));

/* 4. 关卡判卷：编译失败 → reason=compile 无 failedHoles */
const j4 = await post('/api/judge', { stepId: 'ch03-cauchy-rect-01', fills: { '1': 'linarith' } });
check('judge level compile fail', j4.ok === false && j4.level?.reason === 'compile', JSON.stringify(j4).slice(0, 120));

/* 5. fills 键不符 → 400 */
const j5 = await fetch(`${BASE}/api/judge`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-cauchy-rect-01', fills: { '99': 'x' } }) });
check('judge unknown-slot 400', j5.status === 400);

/* 6. review：编译通过（无 level 字段） */
const r1 = await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 2 := by norm_num' });
check('review ok (no level)', r1.ok === true && r1.level === undefined && Array.isArray(r1.diagnostics), JSON.stringify(r1).slice(0, 160));

/* 7. review：sorry 检测 */
const r2 = await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 2 := by sorry' });
check('review sorry detected', r2.goal?.hasSorry === true, JSON.stringify(r2).slice(0, 160));

/* 8. review：错误定位（行列） */
const r3 = await post('/api/review', { code: 'example : (1 : ℂ) + 1 = 3 := by norm_num' });
check('review error located', r3.ok === false && r3.diagnostics?.some(d => d.level === 'error' && d.line > 0), JSON.stringify(r3).slice(0, 200));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);