/* B1/B2 新增 API 断言（Node 原生 fetch，UTF-8 正确编码；无编译调用，快速回归） */
const BASE = process.env.C5_BASE_URL || 'http://localhost:5175';
console.log(`[verify-api] 端点：${BASE}`);
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const hdr = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

/* 1. quiz level：骨架下发且不泄露答案/口径 */
const q = await fetch(`${BASE}/api/quiz/ch03-ml-est-01`).then(r => r.json());
const qj = JSON.stringify(q);
/* 挖空数改为「非空」判据（QA-02-release-005）：写死 `=== 2` 会随内容增删挖空而失效
   （内容扩到 233 步后这类断言即成为「随规模变化的硬编码常数」）。语义仍是「该题有关卡挖空」。 */
check('quiz level mode+holes', q.mode === 'level' && Array.isArray(q.holes) && q.holes.length > 0);
check('quiz no answer leak', !qj.includes('"answer"') && !qj.includes('"candidates"') && !qj.includes('"match"'));

/* 2. quiz free 回退（真实 step 未登记题库）。
   全量覆盖后 ch03-primitive-02、ch06-rouche-01 相继登记题库；改用 statement-only、永久跳过的 ch06-argument-principle-02 作为"未登记"样例（2026-10-12 交付复跑校准，网页行为零变更）。 */
const f = await fetch(`${BASE}/api/quiz/ch06-argument-principle-02`).then(r => r.json());
check('quiz free fallback', f.mode === 'free');

/* 3. unknown stepId 404 */
check('quiz unknown 404', (await fetch(`${BASE}/api/quiz/no-such-step`)).status === 404);

/* 4. l2check keywords 通过/失败定位 */
const l1 = await fetch(`${BASE}/api/l2check`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-goursat-rect-04', text: '矩形四等分后用 ML 估计控制边界积分，迭代至零' }) }).then(r => r.json());
check('l2check keywords pass', l1.supported === true && l1.passed === true, JSON.stringify(l1));
const l2 = await fetch(`${BASE}/api/l2check`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-goursat-rect-04', text: '直接用 FTC 就行' }) }).then(r => r.json());
/* 缺失关键词数改为「非空」判据（QA-02-release-005）：写死 `=== 3` 会随题库关键词增删而失效。
   语义仍是「L2 判定能定位到缺失关键词，且能识别出被排除的词」。 */
check('l2check fail locates', l2.passed === false && Array.isArray(l2.missing) && l2.missing.length > 0 && l2.excluded?.includes('FTC'), JSON.stringify(l2));
/* 无口径步骤回退（同样改用永久跳过、无 l2check 的 ch06-argument-principle-02） */
const l3 = await fetch(`${BASE}/api/l2check`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch06-argument-principle-02', text: '任意' }) }).then(r => r.json());
check('l2check unsupported fallback', l3.supported === false);

/* 5. answers 双向 + 校验拒绝 */
const a1 = await fetch(`${BASE}/api/answers`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-cauchy-rect-01', layer: 'L2', slotKey: 'relation', text: '等价于 Goursat 矩形版' }) });
check('answers POST 201', a1.status === 201);
const a2 = await fetch(`${BASE}/api/answers`, { headers: hdr }).then(r => r.json());
check('answers GET roundtrip', a2['ch03-cauchy-rect-01::L2::relation']?.text === '等价于 Goursat 矩形版');
check('answers unknown slot 400', (await fetch(`${BASE}/api/answers`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-cauchy-rect-01', layer: 'L1', slotKey: 'nope', text: 'x' }) })).status === 400);
check('answers too long 400', (await fetch(`${BASE}/api/answers`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-cauchy-rect-01', layer: 'L2', slotKey: 'relation', text: 'x'.repeat(2001) }) })).status === 400);
check('answers blank 400', (await fetch(`${BASE}/api/answers`, { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: 'ch03-cauchy-rect-01', layer: 'L2', slotKey: 'relation', text: '  ' }) })).status === 400);

/* 6. learnmode 读写 + 非法拒绝 */
const m1 = await fetch(`${BASE}/api/learnmode`, { method: 'POST', headers: hdr, body: JSON.stringify({ learnMode: 'L3' }) }).then(r => r.json());
check('learnmode POST', m1.learnMode === 'L3');
const m2 = await fetch(`${BASE}/api/learnmode`, { headers: hdr }).then(r => r.json());
check('learnmode GET', m2.learnMode === 'L3');
check('learnmode illegal 400', (await fetch(`${BASE}/api/learnmode`, { method: 'POST', headers: hdr, body: JSON.stringify({ learnMode: 'L9' }) })).status === 400);

/* 7. reveal */
const rv = await fetch(`${BASE}/api/quiz/ch03-cauchy-rect-01/reveal`, { method: 'POST', headers: hdr }).then(r => r.json());
/* 参考解析步数改为「非空」判据（QA-02-release-005，同上：不写死随内容变化的步数） */
check('reveal reference', Array.isArray(rv.reference?.walkthrough) && rv.reference.walkthrough.length > 0);
check('reveal no-ref 404', (await fetch(`${BASE}/api/quiz/ch03-ml-est-01/reveal`, { method: 'POST', headers: hdr })).status === 404);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);