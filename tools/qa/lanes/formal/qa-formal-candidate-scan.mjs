/* qa-formal-candidate-scan.mjs —— M-05：题库候选可编译性扫描「纳入必跑集」
 *
 * 覆盖点（ideas.md round-02 ★ M-05）：
 *   ① 全量题库条目 × 每个挖空位的每个合法候选，逐个编译，登记全部不可编译候选；
 *   ② 证明该扫描**已被纳入必跑回归集**（server/verify-quiz-full.mjs 默认即跑）。
 *
 * 背景（round-01 QA-01-formal-006 → unresolved.md U-002）：
 *   ch03-ml-est-01 孔 2 的候选 "simp" 不可编译（内容问题，本泳道只测不改）。
 *   必跑回归的盲区：server/verify-quiz-full.mjs 的「逐个候选正向编译」只在
 *   EXHAUSTIVE_CANDIDATES=1 时才跑，默认关闭 ⇒ 同类问题会持续漏网。
 *   本脚本把「默认即覆盖」钉成断言（静态 + 经验两条证据）。
 *
 * 断言（round-06 ADJ-C2-04 预期翻转后）：
 *   ① 全量扫描：所有失败变体必须落在已登记的已知内容缺陷清单内；
 *      登记清单为空（唯一坏候选 ch03-ml-est-01 "simp" 已删）⇒ 全量扫描必须零失败
 *   ② 静态：verify-quiz-full.mjs 不得把候选扫描放在「默认关闭」的环境变量开关之后
 *   ③ 经验：不设 EXHAUSTIVE_CANDIDATES 时 verify-quiz-full 默认跑必须全绿（exit 0）；
 *      EXHAUSTIVE=1 跑的失败数不得超过登记清单长度（现 0）
 *
 * 运行：node qa-formal-candidate-scan.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();
console.log(`[qa-formal-candidate-scan] 端点：${BASE}`);

/* js-yaml 定位：兼容「仓库内直跑」与「工位内被调用」两种位置 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const YAML_CANDIDATES = [
  path.join(LANE_ROOT, 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(HERE, '..', 'server', 'node_modules', 'js-yaml', 'index.js'),
  path.join(REPO, 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'index.js'),
].filter(p => fs.existsSync(p));
if (!YAML_CANDIDATES.length) { console.error('找不到 js-yaml'); process.exit(2); }
const yamlMod = await import(pathToFileURL(YAML_CANDIDATES[0]).href);
const yaml = yamlMod.default ?? yamlMod;

const SERVER_DIR = path.join(LANE_ROOT, 'server');
const VERIFY_FULL = path.join(SERVER_DIR, 'verify-quiz-full.mjs');

const me = await fetch(`${BASE}/api/me`).then(r => r.json());
const HDR = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };

async function post(p, body) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: HDR, body: JSON.stringify(body) });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { }
  return { status: r.status, wallMs: Date.now() - t0, body: j };
}

/* =====================================================================
 * 已知内容缺陷清单（内容侧问题，本泳道只测不改；见 QA-01-formal-006 / U-002）
 *   每项：stepId / 挖空位 / 候选写法
 *
 * round-06 预期翻转（QA-2 agent，REL-6 式，与 qa-formal-r3-candidate-gate 同批）：
 *   唯一登记项 ch03-ml-est-01 孔 2 候选 "simp" 已在 release_v161 内容清理中修复
 *   （ADJ-C2-04：candidates ["norm_num","simp"]→["norm_num"]，QA-04-content-007 关闭）。
 *   ⇒ KNOWN_BAD 置空；「坏候选必须复现 / 默认跑必须发现坏候选」两条旧断言翻转为
 *   「登记清单为空 ⇒ 全量扫描必须零失败」。清单的哨兵价值保留：
 *   未来任何不可编译候选都会因「未登记失败变体」断言而红。
 * ===================================================================== */
const KNOWN_BAD = [
  /* { stepId: 'ch03-ml-est-01', hole: '2', variant: 'simp', ref: 'QA-04-content-007 —— 已由 ADJ-C2-04 修复（candidates 删 simp），2026-10-27 起登记清空' }, */
];

/* =====================================================================
 * ① 全量候选可编译性扫描
 * ===================================================================== */
const QUIZ_DIR = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
const entries = [];
for (const f of fs.readdirSync(QUIZ_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8'));
  for (const s of (doc.steps || [])) entries.push({ file: f, ...s });
}
console.log(`  题库文件：${new Set(entries.map(e => e.file)).size} 个，登记条目：${entries.length} 条`);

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
      if (typeof v !== 'string' || !v.trim()) continue;
      variants++;
      const rr = await post('/api/judge', { stepId: e.stepId, fills: { ...base, [h.key]: v } });
      const passed = rr.status === 200 && rr.body?.ok === true && rr.body?.level?.passed === true;
      if (!passed) {
        bad.push({
          stepId: e.stepId, file: e.file, hole: h.key, variant: v,
          status: rr.status, ok: rr.body?.ok ?? null, reason: rr.body?.level?.reason ?? null,
          output: String(rr.body?.output || rr.body?.error || '').slice(0, 200),
        });
        console.log(`  ✗ ${e.stepId} hole=${h.key} variant=${JSON.stringify(v)} → status=${rr.status} ok=${rr.body?.ok} ${String(rr.body?.output || '').slice(0, 100)}`);
      }
    }
  }
}
console.log(`  候选扫描：${variants} 个合法填答变体，失败 ${bad.length} 个，耗时 ${Date.now() - t0}ms`);

const key = b => `${b.stepId}#${b.hole}=${b.variant}`;
const knownKeys = new Set(KNOWN_BAD.map(key));

for (const b of bad) {
  A.ok(`候选扫描 / ${b.stepId} hole=${b.hole} 候选 ${JSON.stringify(b.variant)}：失败变体必须已登记为已知内容缺陷`,
    knownKeys.has(key(b)),
    `未登记的失败变体：${key(b)} status=${b.status} ok=${b.ok} ${b.output.slice(0, 140)}`);
}
/* round-06 预期翻转（ADJ-C2-04）：登记清单已清空 ⇒ 断言对象从「登记项仍须复现」
   改为「登记清单为空且全量扫描零失败」（原断言在清单为空时是恒真空转，须显式钉住空清单语义） */
A.ok('候选扫描 / 已登记坏候选清单为空（ADJ-C2-04 修复后无已知不可编译候选）',
  KNOWN_BAD.length === 0,
  `KNOWN_BAD 应为空清单（ch03-ml-est-01 "simp" 已删），实际 ${KNOWN_BAD.length} 项`);
A.ok('候选扫描 / 全量候选变体必须零失败（登记清单为空 ⇒ 不允许任何不可编译候选）',
  bad.length === 0,
  `全量扫描失败变体 ${bad.length} 个：${bad.map(key).join('; ') || '（无）'}`);
A.ok('候选扫描 / 全量变体必须逐个编译（覆盖完整性：变体数 = 各孔候选数之和）',
  variants > 0 && variants === entries.reduce((acc, e) => acc + (e.holes || []).reduce((a, h) => a + (h.match === 'candidates' ? (h.candidates || []).filter(x => typeof x === 'string' && x.trim()).length : 1), 0), 0),
  `实际扫描变体数=${variants}`);
A.ok('候选扫描 / 失败变体总数必须与已登记缺陷数一致',
  bad.length === KNOWN_BAD.length,
  `实际失败 ${bad.length} 个：${bad.map(key).join('; ')}；已登记 ${KNOWN_BAD.length} 个`);

/* =====================================================================
 * ② 静态：verify-quiz-full.mjs 不得把候选扫描放在「默认关闭」开关之后
 * ===================================================================== */
let staticInfo = null;
if (fs.existsSync(VERIFY_FULL)) {
  const src = fs.readFileSync(VERIFY_FULL, 'utf8');
  const guardLines = src.split('\n')
    .map((l, i) => ({ n: i + 1, l }))
    .filter(x => /EXHAUSTIVE/.test(x.l));
  const hasGuard = /if\s*\(\s*EXHAUSTIVE\s*\)/.test(src);
  const defaultOff = /EXHAUSTIVE_CANDIDATES\s*===\s*['"]1['"]/.test(src);
  staticInfo = { hasGuard, defaultOff, guardLines: guardLines.map(x => `${x.n}: ${x.l.trim()}`) };
  console.log(`  verify-quiz-full.mjs：EXHAUSTIVE 守卫=${hasGuard} 默认关闭=${defaultOff}`);
  A.ok('必跑集 / verify-quiz-full.mjs：候选可编译性扫描不得默认关闭（必须无条件执行）',
    !(hasGuard && defaultOff),
    `检测到默认关闭的候选扫描开关：${JSON.stringify(staticInfo.guardLines)}`);
} else {
  A.ok('必跑集 / verify-quiz-full.mjs：文件必须存在（否则无法核验必跑集覆盖）', false,
    `找不到 ${VERIFY_FULL}`);
}

/* =====================================================================
 * ③ 经验：不设 EXHAUSTIVE_CANDIDATES 时，verify-quiz-full 也能发现已知坏候选
 *    （只跑 Ch03：已知坏候选就在 Ch03；避免全量 2400s）
 * ===================================================================== */
function runVerifyFull(chapter, exhaustive) {
  return new Promise(resolve => {
    const env = { ...process.env };
    if (exhaustive) env.EXHAUSTIVE_CANDIDATES = '1'; else delete env.EXHAUSTIVE_CANDIDATES;
    const t0 = Date.now();
    const child = spawn('node', ['verify-quiz-full.mjs', chapter], { cwd: SERVER_DIR, env, windowsHide: true });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('error', e => resolve({ exit: null, out: out + `\n[spawn error] ${e.message}`, ms: Date.now() - t0 }));
    child.on('close', c => resolve({ exit: c, out, ms: Date.now() - t0 }));
  });
}

/* 只跑 Ch03（历史坏候选所在章、候选最密集）对照默认 vs EXHAUSTIVE=1；避免全量 2400s。
   round-06：KNOWN_BAD 清空后固定取 ch03（原实现从 KNOWN_BAD[0] 推导，空清单会抛错） */
const chapter = (KNOWN_BAD[0]?.stepId ? String(KNOWN_BAD[0].stepId).split('-')[0] : '') || 'ch03';
const rPlain = await runVerifyFull(chapter, false);
const rExh = await runVerifyFull(chapter, true);
const tail = s => (s.out.split('\n').filter(Boolean).slice(-6).join(' | ')).slice(0, 400);
const sum = s => {
  const m = /(\d+)\s+passed,\s*(\d+)\s+failed/.exec(s.out);
  return m ? { passed: +m[1], failed: +m[2] } : null;
};
const sPlain = sum(rPlain), sExh = sum(rExh);
console.log(`  verify-quiz-full ${chapter} 默认：exit=${rPlain.exit} 汇总=${JSON.stringify(sPlain)}`);
console.log(`  verify-quiz-full ${chapter} EXHAUSTIVE=1：exit=${rExh.exit} 汇总=${JSON.stringify(sExh)}`);

/* round-06 预期翻转（ADJ-C2-04）：坏候选已删 ⇒ 默认跑必须全绿（exit 0 且 failed=0）；
   「默认即覆盖」的结构性证明由 ② 静态守卫 + 全量扫描段承担 */
A.ok('必跑集 / 经验：默认执行 verify-quiz-full 必须全绿（已登记坏候选已于 ADJ-C2-04 删除）',
  rPlain.exit === 0 && (sPlain?.failed ?? 99) === 0,
  `默认跑 ${chapter}：exit=${rPlain.exit} failed=${sPlain?.failed}；尾部=${tail(rPlain)}`);
A.ok('必跑集 / 经验：开启 EXHAUSTIVE_CANDIDATES 后失败数不得超过已登记坏候选数（不得有新的未知坏候选）',
  (sExh?.failed ?? 99) <= KNOWN_BAD.length,
  `EXHAUSTIVE=1 的失败数=${sExh?.failed}（登记坏候选 ${KNOWN_BAD.length} 个）；尾部=${tail(rExh)}`);

const evPath = dumpEvidence('qa-formal-candidate-scan.json', {
  lane: 'formal', script: 'qa-formal-candidate-scan.mjs', base: BASE,
  generatedAt: new Date().toISOString(),
  entries: entries.length, variants, bad, knownBad: KNOWN_BAD,
  staticInfo, verifyFull: { chapter, plain: { exit: rPlain.exit, summary: sPlain }, exhaustive: { exit: rExh.exit, summary: sExh } },
});
console.log(`[qa-formal-candidate-scan] 证据：${evPath}`);
A.finish();
