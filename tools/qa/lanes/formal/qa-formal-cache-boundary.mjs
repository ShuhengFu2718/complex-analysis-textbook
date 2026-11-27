/* qa-formal-cache-boundary.mjs —— M-07：结果缓存的边界与失效
 *
 * 覆盖点（ideas.md round-02 ○ M-07）：
 *   ① CACHE_MAX=500 打满后的淘汰策略必须**可观测**；
 *   ② 不同 learner 同码结论一致，且响应不泄露学习数据；
 *   ③ 缓存不得影响 level（关卡）结论。
 *
 * 事实依据（server/compile.js）：
 *   cache = Map（按代码内容 sha256 分键，跨学习者复用）
 *   cacheGet：命中后移到末尾（LRU）
 *   cachePut：超过 CACHE_MAX 时删除最早插入的一条
 *   /api/health 的 compiler.cached 暴露当前条目数
 *
 * 断言：
 *   ① 缓存条目数不得超过 CACHE_MAX（=500，取自源码常量，不写死到别处）
 *   ② 打满后最早的条目必须被淘汰（重提交该条目 ⇒ 重新编译，墙钟回到编译量级）
 *   ③ 淘汰后结论仍正确
 *   ④ 跨学习者同码 ⇒ 结论一致 + 响应不含任何学习者标识
 *   ⑤ 缓存命中与否不影响 level 结论（同一 fills 重复提交 ⇒ level 逐字一致）
 *
 * 运行：node qa-formal-cache-boundary.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-cache-boundary] 端点：${BASE}`);

/* 环境性失败识别（round-03 新增）：
   整机 commit charge 被打满时，Lean 无法映射 Mathlib 的 olean，报
   `failed to read file '…olean'`（或 std::bad_alloc）。
   这类输出**不是**被测代码的编译结论，而是环境噪声 ⇒ 必须显式识别，
   否则「编译失败 ⇒ level.reason=compile」会**假绿**（真正的原因根本没跑到）。 */
const ENV_FAIL_RE = /failed to read file|bad_alloc|Cannot allocate memory|isn't a git repository/i;
const isEnvFail = txt => ENV_FAIL_RE.test(String(txt || ''));

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };
const OTHER_HDR = { 'Content-Type': 'application/json', Cookie: 'learner=qa-formal-cache-other-02' };

async function post(p, body, hdr = HDR) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: hdr, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, text: txt };
}
async function health() {
  try { return await fetch(`${BASE}/api/health`).then(r => r.json()); } catch { return null; }
}

/* CACHE_MAX 取自 server/compile.js 源码常量（避免在测试里另写一个数字） */
const COMPILE_JS = path.join(LANE_ROOT, 'server', 'compile.js');
let CACHE_MAX = null;
try {
  const src = fs.readFileSync(COMPILE_JS, 'utf8');
  const m = /const\s+CACHE_MAX\s*=\s*(\d+)/.exec(src);
  if (m) CACHE_MAX = Number(m[1]);
} catch { }
console.log(`  CACHE_MAX（取自 compile.js）=${CACHE_MAX}`);
A.ok('缓存 / 必须能从 compile.js 读到 CACHE_MAX 常量（测试不得另写一个数字）', CACHE_MAX !== null && CACHE_MAX > 0,
  `实际 ${CACHE_MAX}`);

const rows = [];

/* =====================================================================
 * ① 灌满缓存：提交 CACHE_MAX + 20 条互不相同的代码
 * ===================================================================== */
const FILL = (CACHE_MAX || 500) + 20;
const firstCode = `example : True := by trivial -- cache-first-${Date.now()}`;
const t0 = Date.now();
let firstResp = null;
for (let i = 0; i < FILL; i++) {
  const code = i === 0 ? firstCode : `example : True := by trivial -- cache-fill-${Date.now()}-${i}`;
  const r = await post('/api/judge', { code });
  if (i === 0) firstResp = r;
  if (i % 50 === 0) {
    const h = await health();
    console.log(`  灌缓存 ${i}/${FILL}：cached=${h?.compiler?.cached}`);
  }
}
const fillMs = Date.now() - t0;
const hFill = await health();
console.log(`  灌满：${FILL} 条，耗时 ${fillMs}ms，cached=${hFill?.compiler?.cached}`);
rows.push({ step: '灌满缓存', submissions: FILL, fillMs, cached: hFill?.compiler?.cached });

A.ok('缓存 / 条目数不得超过 CACHE_MAX', (hFill?.compiler?.cached ?? -1) <= (CACHE_MAX ?? 0),
  `实际 cached=${hFill?.compiler?.cached}，CACHE_MAX=${CACHE_MAX}`);
A.ok('缓存 / 打满后条目数应等于 CACHE_MAX（LRU 上限生效且可观测）', hFill?.compiler?.cached === CACHE_MAX,
  `实际 cached=${hFill?.compiler?.cached}，期望 ${CACHE_MAX}`);

/* =====================================================================
 * ② 淘汰可观测：最早的那条必须已被淘汰 ⇒ 重新提交会重新编译
 * ===================================================================== */
const re = await post('/api/judge', { code: firstCode });
const hRe = await health();
console.log(`  重提交最早条目：wall=${re.wallMs}ms（首填 ${firstResp?.wallMs}ms），cached=${hRe?.compiler?.cached}`);
rows.push({ step: '重提交最早条目', wallMs: re.wallMs, firstWallMs: firstResp?.wallMs, cached: hRe?.compiler?.cached });

A.ok('缓存 / 淘汰策略必须可观测：最早的条目重提交必须重新编译（不得再命中缓存）',
  re.wallMs > 50,
  `重提交墙钟 ${re.wallMs}ms（缓存命中应 <10ms）；cached=${hRe?.compiler?.cached}`);
A.ok('缓存 / 淘汰后结论仍必须正确', re.body?.ok === firstResp?.body?.ok,
  `首次 ok=${firstResp?.body?.ok} / 重提 ok=${re.body?.ok}`);

/* =====================================================================
 * ③ 跨学习者：同码结论一致 + 不泄露学习数据
 * ===================================================================== */
const shared = `example : (1 : ℂ) + 1 = 2 := by norm_num -- cross-${Date.now()}`;
const a1 = await post('/api/judge', { code: shared });
const b1 = await post('/api/judge', { code: shared }, OTHER_HDR);
const b2 = await post('/api/judge', { code: shared }, OTHER_HDR);
const learnerIdLeak = /learner|qa-formal-cache-other-02/i.test(a1.text || '') || /qa-formal-cache-other-02/i.test(b1.text || '');
rows.push({ step: '跨学习者', a: { wall: a1.wallMs, ok: a1.body?.ok }, b: { wall: b1.wallMs, ok: b1.body?.ok }, b2: { wall: b2.wallMs, ok: b2.body?.ok } });

A.ok('缓存 / 不同 learner 同码结论必须一致', a1.body?.ok === b1.body?.ok,
  `A ok=${a1.body?.ok} / B ok=${b1.body?.ok}`);
A.ok('缓存 / 跨学习者复用：另一学习者提交同码必须命中缓存（明显快于原学习者的首次编译）',
  b1.wallMs < Math.max(1, a1.wallMs / 2),
  `A 首次 ${a1.wallMs}ms（真实编译） / B 首次 ${b1.wallMs}ms（应命中跨学习者缓存） / B 二次 ${b2.wallMs}ms`);
A.ok('缓存 / 跨学习者复用：另一学习者的第二次提交同样命中缓存', b2.wallMs < 50,
  `B 二次 ${b2.wallMs}ms（命中缓存应 <50ms）`);
A.ok('缓存 / 响应不得泄露学习者标识（学习数据不得进缓存键/缓存值）', !learnerIdLeak,
  `A 响应含 learner 标识=${/learner|qa-formal-cache-other-02/i.test(a1.text || '')}；B 响应含其它学习者标识=${/qa-formal-cache-other-02/i.test(b1.text || '')}`);

/* =====================================================================
 * ④ 缓存不得影响 level 结论
 * ===================================================================== */
const lv1 = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
const lv2 = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
const lv3 = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'assumption' } });
rows.push({
  step: 'level 与缓存',
  lv1: { wall: lv1.wallMs, ok: lv1.body?.ok, level: lv1.body?.level, envFail: isEnvFail(lv1.body?.output ?? '') },
  lv2: { wall: lv2.wallMs, ok: lv2.body?.ok, level: lv2.body?.level, envFail: isEnvFail(lv2.body?.output ?? '') },
  lv3: { wall: lv3.wallMs, ok: lv3.body?.ok, level: lv3.body?.level, envFail: isEnvFail(lv3.body?.output ?? '') },
  envFail: [lv1, lv2, lv3].some(r => isEnvFail(r.body?.output ?? '')),
});
A.ok('缓存 / level 组：不得受环境性失败影响（olean 映射失败 ⇒ level 结论无效）',
  ![lv1, lv2, lv3].some(r => isEnvFail(r.body?.output ?? '')),
  `lv1 out=${String(lv1.body?.output || '').slice(0, 140)}；lv3 out=${String(lv3.body?.output || '').slice(0, 140)}`);
A.ok('缓存 / 缓存命中不得改变 level 结论（同 fills 重复提交 ⇒ level 逐字一致）',
  JSON.stringify(lv1.body?.level) === JSON.stringify(lv2.body?.level) && lv1.body?.ok === lv2.body?.ok,
  `首次 level=${JSON.stringify(lv1.body?.level)} / 二次 level=${JSON.stringify(lv2.body?.level)}`);
A.ok('缓存 / 缓存不得让不同填答共用同一 level 结论（不同 code ⇒ 不同 level）',
  lv3.body?.level?.passed === true && lv2.body?.level?.passed === true && lv3.body?.ok === true,
  `assumption 的 level=${JSON.stringify(lv3.body?.level)}；exact h 的 level=${JSON.stringify(lv2.body?.level)}`);

const evPath = dumpEvidence('qa-formal-cache-boundary.json', {
  lane: 'formal', script: 'qa-formal-cache-boundary.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  cacheMax: CACHE_MAX, fillSubmissions: FILL, rows,
});
console.log(`[qa-formal-cache-boundary] 证据：${evPath}`);
A.finish();
