/* qa-formal-level-fills.mjs —— L4 形式化：关卡 fills 边界与 level 字段自洽
 *
 * 覆盖点（ideas.md「形式化 / 关卡 fills 边界」）：
 *   键不全 / 多余键 / 大小写不一致 / 等价写法
 *   以及 level 字段语义自洽（passed 与 level.passed 不得矛盾）
 *
 * 题库口径来源（只读共享内容根，脚本内不复制、不修改）：
 *   Channal_3_Content/03_步骤元数据/quiz-bank/Ch03.yaml
 *     ch03-goursat-rect-04 : 1 孔，match=candidates，候选 ["exact h","assumption"]
 *     ch03-ml-est-01       : 2 孔，1=exact "norm_num"，2=candidates ["norm_num"]（ADJ-C2-04 后：坏候选 "simp" 已删）
 *     ch03-cauchy-rect-01  : 1 孔，match=exact "norm_num"
 *     ch03-primitive-02    : 2 孔，均 match=exact（"rw [add_comm]" / "norm_num"）
 *
 * 判定链（server/verify-engine.js:checkFills + server/index.js:handleJudge）：
 *   ① 未知键 → 400 unknown-slot
 *   ② 组装骨架 → 编译
 *   ③ 编译失败 → level={passed:false, reason:'compile', failedHoles:[]}
 *      编译通过 → level={passed: 逐孔匹配全中, reason: passed?null:'mismatch', failedHoles:[未命中孔]}
 *
 * 运行：node qa-formal-level-fills.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { BASE, REPO, LANE_ROOT, CONTENT, EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';

/* js-yaml 定位：兼容「仓库内直跑」与「工位内被调用」两种位置
 * （_ctx.mjs 的 LANE 推导取自 _ctx.mjs 自身所在目录，仓库内直跑时 LANE 会算成 'lanes'，
 *   故此处不依赖 LANE_ROOT，改用多候选探测） */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const YAML_CANDIDATES = [
  path.join(HERE, '..', 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(HERE, '..', '..', '..', 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(REPO, 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'index.js'),
].filter(p => fs.existsSync(p));
const yamlMod = await import(pathToFileURL(YAML_CANDIDATES[0]).href);
const yaml = yamlMod.default ?? yamlMod;

const A = makeAsserter();
console.log(`[qa-formal-level-fills] 端点：${BASE}`);

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function post(p, body) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: HDR, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j, keys: j ? Object.keys(j) : [], text: txt };
}

const records = [];
function rec(name, r, extra = {}) {
  const b = r.body || {};
  const row = {
    name, httpStatus: r.status, responseKeys: r.keys,
    ok: b.ok ?? null, level: b.level ?? null,
    reason: b.level?.reason ?? null, failedHoles: b.level?.failedHoles ?? null,
    error: b.error ?? null, outputHead: String(b.output || '').slice(0, 160),
    ...extra,
  };
  records.push(row);
  console.log(`  · ${name} → status=${r.status} ok=${row.ok} reason=${row.reason} failedHoles=${JSON.stringify(row.failedHoles)}`);
  return row;
}

/* =====================================================================
 * ① 基准：全对 → 通过
 * ===================================================================== */
let r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h' } });
let row = rec('全对（candidates 首个候选）', r);
A.ok('关卡 / 全对：ok=true', row.ok === true, `实际 ok=${row.ok} ${row.outputHead}`);
A.ok('关卡 / 全对：level.passed=true', row.level?.passed === true, `实际 level=${JSON.stringify(row.level)}`);
A.ok('关卡 / 全对：level.reason=null', row.level?.reason === null, `实际 reason=${row.level?.reason}`);
A.ok('关卡 / 全对：level.failedHoles 为空', Array.isArray(row.level?.failedHoles) && row.level.failedHoles.length === 0, `实际 ${JSON.stringify(row.level?.failedHoles)}`);

/* =====================================================================
 * ② 等价写法：candidates 里的另一个候选也应通过
 * ===================================================================== */
r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'assumption' } });
row = rec('等价写法（candidates 第二个候选 "assumption"）', r);
A.ok('关卡 / 等价写法：候选表内写法必须判通过', row.ok === true && row.level?.passed === true,
  `实际 ok=${row.ok} level=${JSON.stringify(row.level)} ${row.outputHead}`);

/* 前后空白等价（checkFills 走 trim） */
r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': '  exact h  ' } });
row = rec('等价写法（前后空白 "  exact h  "）', r);
A.ok('关卡 / 空白等价：trim 后命中候选必须判通过', row.ok === true && row.level?.passed === true,
  `实际 ok=${row.ok} level=${JSON.stringify(row.level)} ${row.outputHead}`);

/* =====================================================================
 * ③ 大小写不一致：必须判未通过（口径为字面/候选精确比对，大小写敏感）
 * ===================================================================== */
r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'Exact h' } });
row = rec('大小写不一致（candidates："Exact h"）', r);
A.ok('关卡 / 大小写不一致：不得判通过', row.level?.passed !== true && row.ok !== true,
  `实际 ok=${row.ok} level=${JSON.stringify(row.level)}`);

r = await post('/api/judge', { stepId: 'ch03-cauchy-rect-01', fills: { '1': 'Norm_Num' } });
row = rec('大小写不一致（exact："Norm_Num"）', r);
A.ok('关卡 / 大小写不一致（exact 口径）：不得判通过', row.level?.passed !== true,
  `实际 level=${JSON.stringify(row.level)}`);

/* =====================================================================
 * ④ 键不全：不得判通过
 * ===================================================================== */
r = await post('/api/judge', { stepId: 'ch03-ml-est-01', fills: { '1': 'norm_num' } });
row = rec('键不全（ch03-ml-est-01 只填 1/2 孔）', r);
A.ok('关卡 / 键不全：不得判通过（level.passed≠true）', row.level?.passed !== true,
  `实际 level=${JSON.stringify(row.level)}`);
A.ok('关卡 / 键不全：不得出现 ok=true 且 passed=true 的组合', !(row.ok === true && row.level?.passed === true),
  `实际 ok=${row.ok} level=${JSON.stringify(row.level)}`);
/* 定位信息现在有两个通道（QA-01-formal-010 修复后）：
   · reason='mismatch' → failedHoles（口径不匹配，编译通过）
   · reason='compile'  → unfilledHoles（未填/未过口径导致骨架编译不过；failedHoles 按既有不变量保持为空）
   断言的**严格度不变**：仍要求「必须能定位到未通过的挖空位」，只是识别两个通道。 */
A.ok('关卡 / 键不全：必须能定位到未通过的挖空位（failedHoles 或 unfilledHoles 非空）',
  (Array.isArray(row.level?.failedHoles) && row.level.failedHoles.length > 0) ||
  (Array.isArray(row.level?.unfilledHoles) && row.level.unfilledHoles.length > 0),
  `实际 failedHoles=${JSON.stringify(row.level?.failedHoles)} unfilledHoles=${JSON.stringify(row.level?.unfilledHoles)}（reason=${row.reason}）`);

r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: {} });
row = rec('键不全（空 fills 对象）', r);
A.ok('关卡 / 空 fills：不得判通过', row.level?.passed !== true, `实际 level=${JSON.stringify(row.level)}`);

/* =====================================================================
 * ⑤ 多余键：必须 400 unknown-slot
 * ===================================================================== */
r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact h', '9': 'x' } });
row = rec('多余键（"9" 不在挖空位声明内）', r);
A.ok('关卡 / 多余键：HTTP 400', r.status === 400, `实际 status=${r.status} body=${JSON.stringify(r.body)}`);
A.ok('关卡 / 多余键：错误体含 unknown-slot', typeof row.error === 'string' && row.error.includes('unknown-slot'),
  `实际 error=${JSON.stringify(row.error)}`);

/* =====================================================================
 * ⑥ 空串 / 非字符串填答
 * ===================================================================== */
r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': '' } });
row = rec('空串填答', r);
A.ok('关卡 / 空串填答：不得判通过', row.level?.passed !== true, `实际 level=${JSON.stringify(row.level)}`);

r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 123 } });
row = rec('非字符串填答（数字 123）', r);
A.ok('关卡 / 非字符串填答：不得判通过，且不得 5xx', row.level?.passed !== true && r.status < 500,
  `实际 status=${r.status} level=${JSON.stringify(row.level)}`);

r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: [] });
row = rec('fills 为数组（非对象语义）', r);
A.ok('关卡 / fills 为数组：不得 5xx', r.status < 500, `实际 status=${r.status}`);
A.ok('关卡 / fills 为数组：不得判通过', row.level?.passed !== true, `实际 level=${JSON.stringify(row.level)}`);

r = await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: 'exact h' });
row = rec('fills 为字符串（非对象）', r);
A.ok('关卡 / fills 为字符串：应 400 code required（不进入关卡模式）',
  r.status === 400 && typeof row.error === 'string', `实际 status=${r.status} body=${JSON.stringify(r.body)}`);

/* =====================================================================
 * ⑦ 键顺序无关：同样 fills 换个键序，结论必须一致
 *    （canonical 填答取候选表首个候选：hole2 = "norm_num"）
 * ===================================================================== */
const mlAll = await post('/api/judge', { stepId: 'ch03-ml-est-01', fills: { '1': 'norm_num', '2': 'norm_num' } });
const mlRev = await post('/api/judge', { stepId: 'ch03-ml-est-01', fills: { '2': 'norm_num', '1': 'norm_num' } });
rec('两孔全对（键序 A）', mlAll);
rec('两孔全对（键序 B）', mlRev);
A.ok('关卡 / 键顺序无关：结论必须一致',
  mlAll.body?.ok === mlRev.body?.ok && mlAll.body?.level?.passed === mlRev.body?.level?.passed
  && JSON.stringify(mlAll.body?.level?.failedHoles) === JSON.stringify(mlRev.body?.level?.failedHoles),
  `A=${JSON.stringify(mlAll.body?.level)} / B=${JSON.stringify(mlRev.body?.level)}`);
A.ok('关卡 / 两孔全对：level.passed=true', mlAll.body?.level?.passed === true, `实际 level=${JSON.stringify(mlAll.body?.level)}`);

/* =====================================================================
 * ⑦b 候选表外的坏写法必须如实判不通过（round-06 预期翻转，QA-2 agent）
 *     原 ch03-ml-est-01 hole2 候选表 = ["norm_num", "simp"]，其中 "simp" 不可编译
 *     （QA-04-content-007）——release_v161 ADJ-C2-04 已把它从候选表删除（现=["norm_num"]）。
 *     原断言「候选表内非首选写法必须判通过」以坏候选在表内为前提，随删除失效；
 *     翻转为「被删除的坏候选提交后必须 ok=false / level.passed=false」——
 *     既钉住删除生效，又钉住判卷对坏写法的诚实语义（round-05 的 3 条红即此根因）。
 * ===================================================================== */
{
  const r2 = await post('/api/judge', { stepId: 'ch03-ml-est-01', fills: { '1': 'norm_num', '2': 'simp' } });
  const row2 = rec('候选表外已删坏写法（hole2="simp"，ADJ-C2-04 后候选表=["norm_num"]）', r2);
  A.ok('关卡 / 已删坏候选：simp 必须判不通过（候选表修复生效 + 判卷诚实）',
    row2.ok === false && row2.level?.passed === false,
    `实际 ok=${row2.ok} level=${JSON.stringify(row2.level)} ${row2.outputHead}`);
}

/* =====================================================================
 * ⑧ exact 口径的语义等价写法（口径过窄，记录用）
 * ===================================================================== */
r = await post('/api/judge', { stepId: 'ch03-cauchy-rect-01', fills: { '1': 'exact by norm_num' } });
row = rec('exact 口径的语义等价写法（"exact by norm_num" vs 答案 "norm_num"）', r);
A.ok('关卡 / exact 口径：语义等价写法按当前口径（字面全等）判未通过',
  row.level?.passed !== true, `实际 level=${JSON.stringify(row.level)}`);

/* =====================================================================
 * ⑨ level 字段语义自洽
 * ===================================================================== */
const SELF_CHECKS = [
  ['全对', mlAll.body],
  ['填错', (await post('/api/judge', { stepId: 'ch03-goursat-rect-04', fills: { '1': 'exact id h' } })).body],
  ['编译失败', (await post('/api/judge', { stepId: 'ch03-cauchy-rect-01', fills: { '1': 'linarith' } })).body],
];
for (const [tag, b] of SELF_CHECKS) {
  A.ok(`level 自洽 / ${tag}：level.passed=true ⇒ ok=true`,
    !(b?.level?.passed === true) || b?.ok === true, `实际 ok=${b?.ok} level=${JSON.stringify(b?.level)}`);
  A.ok(`level 自洽 / ${tag}：ok=false ⇒ level.passed=false`,
    b?.ok !== false || b?.level?.passed === false, `实际 ok=${b?.ok} level=${JSON.stringify(b?.level)}`);
  A.ok(`level 自洽 / ${tag}：level.passed=true ⇒ level.reason=null`,
    b?.level?.passed !== true || b?.level?.reason === null, `实际 level=${JSON.stringify(b?.level)}`);
  A.ok(`level 自洽 / ${tag}：level.passed=false ⇒ level.reason ∈ {mismatch, compile}`,
    b?.level?.passed !== false || ['mismatch', 'compile'].includes(b?.level?.reason),
    `实际 level=${JSON.stringify(b?.level)}`);
  A.ok(`level 自洽 / ${tag}：reason=compile ⇒ failedHoles 为空数组`,
    b?.level?.reason !== 'compile' || (Array.isArray(b?.level?.failedHoles) && b.level.failedHoles.length === 0),
    `实际 level=${JSON.stringify(b?.level)}`);
  A.ok(`level 自洽 / ${tag}：reason=mismatch ⇒ failedHoles 非空且含 key/type`,
    b?.level?.reason !== 'mismatch'
    || (Array.isArray(b?.level?.failedHoles) && b.level.failedHoles.length > 0
      && b.level.failedHoles.every(h => h && typeof h.key === 'string' && typeof h.type === 'string')),
    `实际 level=${JSON.stringify(b?.level)}`);
}

/* 自由模式（code，不带 fills）必须没有 level 字段 */
const freeJudge = await post('/api/judge', { code: 'example : True := by trivial' });
A.ok('level 自洽 / 自由模式：响应不含 level 字段', freeJudge.body?.level === undefined,
  `实际 keys=[${freeJudge.keys.join(',')}]`);
records.push({ name: '自由模式（code）', httpStatus: freeJudge.status, responseKeys: freeJudge.keys, ok: freeJudge.body?.ok ?? null, level: freeJudge.body?.level ?? null });

/* =====================================================================
 * ⑩ 题库候选可编译性全量扫描
 *    契约（README v1.2「先编译后匹配」）：挖空口径匹配的候选必须能编译通过，
 *    否则学习者按题库给出的「等效候选」作答反被判「未通过（编译失败）」。
 *    覆盖：全部题库条目 × 每个孔的每个候选（含 exact 答案）= 全部合法填答组合。
 * ===================================================================== */
{
  const QUIZ_DIR = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
  const entries = [];
  for (const f of fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8'));
    for (const s of (doc.steps || [])) entries.push({ file: f, ...s });
  }
  console.log(`  题库条目数：${entries.length}`);
  const bad = [];
  let variants = 0;
  const t0 = Date.now();
  for (const e of entries) {
    const holes = e.holes || [];
    const base = {};
    for (const h of holes) {
      base[h.key] = h.match === 'candidates'
        ? (h.candidates || []).find(x => typeof x === 'string' && x.trim())
        : h.answer;
    }
    for (const h of holes) {
      const vs = h.match === 'candidates'
        ? (h.candidates || []).filter(x => typeof x === 'string' && x.trim())
        : [h.answer];
      for (const v of vs) {
        variants++;
        const rr = await post('/api/judge', { stepId: e.stepId, fills: { ...base, [h.key]: v } });
        const passed = rr.status === 200 && rr.body?.ok === true && rr.body?.level?.passed === true;
        if (!passed) {
          const item = {
            stepId: e.stepId, file: e.file, hole: h.key, variant: v,
            status: rr.status, ok: rr.body?.ok ?? null, reason: rr.body?.level?.reason ?? null,
            output: String(rr.body?.output || rr.body?.error || '').slice(0, 200),
          };
          bad.push(item);
          console.log(`  ✗ ${e.stepId} hole=${h.key} variant=${JSON.stringify(v)} → status=${rr.status} ok=${item.ok} reason=${item.reason} ${item.output.slice(0, 120)}`);
        }
      }
    }
  }
  console.log(`  候选扫描：${variants} 个合法填答变体，未通过 ${bad.length}，耗时 ${Date.now() - t0}ms`);
  records.push({ name: '题库候选可编译性全量扫描', entries: entries.length, variants, bad });
  for (const b of bad) {
    A.ok(`候选扫描 / ${b.stepId} hole=${b.hole} 候选 ${JSON.stringify(b.variant)}：题库列出的候选必须判通过`,
      false, `status=${b.status} ok=${b.ok} reason=${b.reason} ${b.output.slice(0, 160)}`);
  }
  A.ok(`候选扫描 / 全部 ${variants} 个合法填答变体必须判通过（不得有题库候选不可编译）`,
    bad.length === 0, `未通过 ${bad.length} 个：${bad.map(b => `${b.stepId}#${b.hole}=${JSON.stringify(b.variant)}`).join('; ')}`);
}

/* =====================================================================
 * 证据
 * ===================================================================== */
const evPath = dumpEvidence('qa-formal-level-fills.json', {
  lane: 'formal', script: 'qa-formal-level-fills.mjs', base: BASE,
  generatedAt: new Date().toISOString(), records,
});
console.log(`[qa-formal-level-fills] 证据：${evPath}`);
A.finish();
