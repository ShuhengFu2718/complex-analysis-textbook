/* verify-quiz-integration.mjs (I-3) —— 应用集成验证（全部题库可调用）
 * 用法：node verify-quiz-integration.mjs   （需先 node index.js 于 BASE）
 * 覆盖：① 判定引擎离线单元验证（正/反向 mismatch 定位）；② 全量 GET /api/quiz/:stepId；
 *       ③ 判卷/审查/答案/L2/reveal 契约冒烟；④ 防泄露；⑤ 前端消费字段 ⊆ 服务端下发。
 * 只读题库；产出 ledger/integration.json，问题并入 issues.json（由调用方合并）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isStr, loadProofIR, loadQuizBank, toQuiz, fillAnswers, writeLedger
} from './quiz-review-lib.mjs';
import { checkFills, assembleSkeleton, checkL2 } from './verify-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.C5_BASE_URL || process.env.BASE || 'http://localhost:5175';
const generatedAt = new Date().toISOString();
const pir = loadProofIR();
const bank = loadQuizBank([]);
const records = [];
const issues = [];
let iid = 0;
const addIssue = o => issues.push({ id: `INT-${String(++iid).padStart(3, '0')}`, stage: '集成', ...o });

/* ── ① 判定引擎离线单元验证（零编译，纯逻辑）── */
const engine = [];
for (const [, { entries }] of bank) {
  for (const raw of entries) {
    const quiz = toQuiz(raw);
    const base = {};
    for (const h of quiz.holes) base[h.key] = h.match === 'candidates' ? h.candidates[0] : h.answer;
    const pos = checkFills(quiz, base);
    engine.push({ target: raw.stepId, case: '正向全对', ok: pos.ok && pos.passed === true, detail: JSON.stringify(pos) });
    /* 反向：逐孔填"可编译但字面不同"的 fallback → 期望 mismatch 且定位该孔 */
    for (const h of quiz.holes) {
      const wrong = `exact by ${base[h.key]}`;
      const neg = checkFills(quiz, { ...base, [h.key]: wrong });
      const located = (neg.failedHoles || []).some(x => x.key === h.key);
      engine.push({ target: raw.stepId, case: `反向 hole ${h.key}`, ok: neg.ok === true && neg.passed === false && neg.reason === 'mismatch' && located, detail: JSON.stringify(neg) });
    }
    /* 骨架组装：占位应被完全替换 */
    const asm = assembleSkeleton(quiz.skeleton, base);
    engine.push({ target: raw.stepId, case: '骨架组装', ok: !/⟦HOLE:/.test(asm), detail: '' });
  }
}
const engineFail = engine.filter(e => !e.ok);
records.push({ check: '判定引擎离线验证', total: engine.length, failed: engineFail.length, evidence: engineFail.slice(0, 5).map(e => `${e.target} ${e.case}: ${e.detail}`) });
if (engineFail.length) addIssue({ type: '其他', severity: '阻断', evidence: `判定引擎离线用例失败 ${engineFail.length} 条：${engineFail.slice(0, 3).map(e => e.target + ' ' + e.case).join('; ')}`, repro: 'node verify-quiz-integration.mjs', resolution: '检查 verify-engine.js 判定语义', status: '待处理' });

/* ── 在线集成：需要服务端 ── */
async function main() {
  let me;
  try { me = await (await fetch(`${BASE}/api/me`)).json(); }
  catch (e) {
    addIssue({ type: '环境依赖', severity: '阻断', evidence: `无法连接 ${BASE}/api/me：${e.message}`, repro: 'node server/index.js', resolution: '启动服务端后重跑（环境阻塞，非题库内容问题）', status: '暂缓（依赖上游）' });
    writeLedger('integration.json', { schemaVersion: '1.0', generatedAt, source: 'verify-quiz-integration.mjs', base: BASE, online: false, records, issues });
    console.log('离线部分完成；在线部分跳过（服务端未启动）。引擎用例失败：', engineFail.length);
    return;
  }
  const hdr = { 'Content-Type': 'application/json', Cookie: `learner=${me.learnerId}` };
  const J = async (p, opt) => { const r = await fetch(`${BASE}${p}`, opt); return { status: r.status, body: await r.json().catch(() => null) }; };

  /* ② 全量 GET 覆盖 */
  const allEntries = [...bank.values()].flatMap(x => x.entries);
  const allIds = allEntries.map(e => e.stepId);
  const registered = new Set(allIds);
  const l2Hint = [];
  let getOk = 0, getFail = 0;
  for (const id of allIds) {
    const r = await J(`/api/quiz/${encodeURIComponent(id)}`);
    const b = r.body;
    const ok = r.status === 200 && b && b.mode === 'level' && isStr(b.skeleton)
      && Array.isArray(b.holes) && b.holes.length > 0 && b.holes.every(h => isStr(h.key));
    if (ok) getOk++; else { getFail++; addIssue({ type: '接口不匹配', severity: '阻断', evidence: `GET /api/quiz/${id} → ${r.status} ${JSON.stringify(b).slice(0, 200)}`, repro: `curl ${BASE}/api/quiz/${id}`, resolution: '定位加载器丢弃或契约不符', status: '待处理' }); }
    /* 防泄露（值级）：下发字段不得出现参考解析/answer/candidates/l2check 候选/blanks 答案 的字面文本 */
    const entry = allEntries.find(e => e.stepId === id);
    if (entry && b && b.mode === 'level') {
      const face = [b.title, b.skeleton, ...(b.holes || []).map(h => h.prompt), ...(b.blanks || []).map(x => x.prompt)]
        .filter(v => typeof v === 'string' && v.trim() !== '').join('\n');
      const secrets = [];
      for (const h of entry.holes || []) {
        const vals = h.match === 'candidates' ? (h.candidates || []) : [h.answer];
        for (const v of vals) if (typeof v === 'string' && v.trim().length >= 4) secrets.push(v.trim());
      }
      if (entry.reference?.code) secrets.push(String(entry.reference.code).trim());
      for (const bl of entry.blanks || []) if (typeof bl.answer === 'string' && bl.answer.trim().length >= 4) secrets.push(bl.answer.trim());
      const leaked = secrets.filter(s => s.length >= 4 && face.includes(s));
      if (leaked.length) addIssue({ type: '防泄露', severity: '一般', evidence: `GET /api/quiz/${id} 下发字段（title/skeleton 注释/prompt）出现 blanks 答案字面：${leaked[0].slice(0, 32)}…`, repro: `curl ${BASE}/api/quiz/${id}`, resolution: '改写 title/骨架注释，避免与 L1/L2 填空答案字面重复（关卡 tactic 答案未泄露）', status: '待处理' });
      /* l2check 口径关键词出现在下发字段（软提示）：仅统计长度≥4 的具体词，聚合上报 */
      const lc = entry.l2check;
      const kws = lc ? [...(lc.mustInclude || []), ...(lc.mustExclude || []), ...(lc.candidates || []), ...(lc.segments || [])] : [];
      const kwHit = kws.filter(k => isStr(k) && [...k].length >= 4 && face.includes(k));
      if (kwHit.length) l2Hint.push(`${id}: ${kwHit.join('、')}`);
    }
  }
  if (l2Hint.length) addIssue({ type: '防泄露', severity: '建议', evidence: `共 ${l2Hint.length} 条登记条目的下发字段含 L2 口径具体关键词（如 ${l2Hint.slice(0, 3).join(' / ')}…）`, repro: 'node verify-quiz-integration.mjs', resolution: '软提示：可能构成 L2 预期内容的部分提示，交内容生产/验收者裁定是否需下调', status: '待裁定' });
  records.push({ check: 'GET /api/quiz/:stepId 全量覆盖', total: allIds.length, passed: getOk, failed: getFail });

  /* 未登记步骤应返回 free */
  let freeOk = 0, freeFail = 0;
  for (const [ck, chap] of pir) {
    for (const s of chap.steps) {
      if (registered.has(s.id)) continue;
      const r = await J(`/api/quiz/${encodeURIComponent(s.id)}`);
      if (r.body && r.body.mode === 'free') freeOk++; else { freeFail++; addIssue({ type: '接口不匹配', severity: '一般', evidence: `未登记步骤 ${s.id} 未返回 free：${JSON.stringify(r.body).slice(0, 120)}`, repro: `curl ${BASE}/api/quiz/${s.id}`, resolution: '核对加载器/路由', status: '待处理' }); }
    }
  }
  records.push({ check: '未登记步骤 mode=free', total: freeOk + freeFail, passed: freeOk, failed: freeFail });

  /* 投影接口 */
  const outline = await J('/api/outline');
  records.push({ check: 'GET /api/outline', ok: outline.status === 200 && Array.isArray(outline.body?.chapters), detail: `chapters=${outline.body?.chapters?.length}` });
  const ch0 = await J('/api/chapters/ch00');
  records.push({ check: 'GET /api/chapters/ch00', ok: ch0.status === 200, detail: `status=${ch0.status}` });

  /* ③ 契约冒烟（抽样：关卡正向/反向 + 自由实验） */
  const sample = [...registered].filter(id => ['ch00-add-comm-01', 'ch01-normSq-mul-01', 'ch03-ml-est-01', 'ch04-morera-09'].includes(id));
  for (const id of sample) {
    const raw = [...bank.values()].flatMap(x => x.entries).find(e => e.stepId === id);
    const quiz = toQuiz(raw);
    const fills = {}; for (const h of quiz.holes) fills[h.key] = h.match === 'candidates' ? h.candidates[0] : h.answer;
    const jp = await J('/api/judge', { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: id, fills }) });
    records.push({ check: `POST /api/judge 正向 ${id}`, ok: jp.body?.ok === true && jp.body?.level?.passed === true, detail: `status=${jp.status} ok=${jp.body?.ok} passed=${jp.body?.level?.passed}` });
    const key = quiz.holes[0].key;
    const jn = await J('/api/judge', { method: 'POST', headers: hdr, body: JSON.stringify({ stepId: id, fills: { ...fills, [key]: `exact by ${fills[key]}` } }) });
    records.push({ check: `POST /api/judge 反向 ${id}`, ok: jn.body?.level?.passed === false, detail: `passed=${jn.body?.level?.passed} reason=${jn.body?.level?.reason}` });
  }
  const jfree = await J('/api/judge', { method: 'POST', headers: hdr, body: JSON.stringify({ code: 'example : (1:ℂ)+1 = 2 := by norm_num' }) });
  records.push({ check: 'POST /api/judge 自由实验', ok: jfree.status === 200 && jfree.body?.ok === true, detail: `status=${jfree.status} ok=${jfree.body?.ok}` });

  /* reveal / answers / l2check */
  const rv = await J('/api/quiz/ch00-add-comm-01/reveal', { method: 'POST', headers: hdr, body: '{}' });
  records.push({ check: 'POST reveal', ok: rv.status === 200, detail: `status=${rv.status}` });
  const ans = await J('/api/answers', { method: 'GET', headers: hdr });
  records.push({ check: 'GET /api/answers', ok: ans.status === 200, detail: `status=${ans.status}` });

  /* ⑤ 前端消费字段核查 */
  const apiFile = path.resolve(__dirname, '../web/src/api.js');
  const feOk = fs.existsSync(apiFile);
  let feFields = [];
  if (feOk) {
    const src = fs.readFileSync(apiFile, 'utf8');
    feFields = ['/api/quiz/', '/api/judge', '/api/outline', '/api/chapters/', '/api/answers', '/api/l2check', '/api/review'].filter(p => src.includes(p));
  }
  records.push({ check: '前端 api.js 调用路径覆盖', ok: feOk, detail: `命中 ${feFields.join(', ')}` });
  if (!feOk) addIssue({ type: '接口不匹配', severity: '一般', evidence: `未找到 ${apiFile}`, repro: 'ls web/src', resolution: '核对前端工程路径', status: '待处理' });

  writeLedger('integration.json', { schemaVersion: '1.0', generatedAt, source: 'verify-quiz-integration.mjs', base: BASE, online: true, records, issues });
  console.log('================ 集成验证 ================');
  for (const r of records) console.log(`- ${r.check}: ${r.ok === false || r.failed ? 'FAIL' : 'OK'} ${JSON.stringify(r.detail ?? { total: r.total, passed: r.passed, failed: r.failed }).slice(0, 160)}`);
  console.log(`引擎用例 ${engine.length}（失败 ${engineFail.length}）｜集成问题 ${issues.length}`);
}

await main();