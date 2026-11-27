/* qa-api-answerability-criteria.mjs —— N-20（上）：脱敏后「照题面作答」的全量可答性 —— 口径与空位面
 *
 * 覆盖点（全部 151 题 × 全部 273 空位，不抽样）：
 *   ① 全量下发题面非空：原文非空 ⇒ 下发非空（不可答即红灯）；
 *   ② 全量空位可写：按题库真值逐空位写入 /api/view/answers ⇒ 全部 201，且回显逐字相同；
 *   ③ 全量 L2 判定口径：服务端判定 == 本地按**原始题库**口径**独立实现**的计算（真值答案 + 别名形式答案）；
 *   ④ 照题面可答：L2 必含关键词在**下发题面**中必须以「原样」或「别名形式」出现（学习者可照抄），
 *      且照抄该措辞必须命中该必含关键词（净化与判卷口径同源）；
 *   ⑤ 挖空位线索保全：题面与参考答案共享的词元不得因脱敏丢失（学习者照题面能推出同一答案）；
 *   ⑥ 本地挖空位口径全量计算（原始题库，**独立实现**）——供 N-20（下）的 level.passed 对拍。
 *
 * 独立性说明：本地口径**不复用**服务端 verify-engine.js / view-projector.js 的任何函数，
 *   别名归一表也按规格独立实现（myStripLibNames），避免「用产品代码验产品代码」的同义反复。
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 运行：node qa-api-answerability-criteria.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, newLearner, loadYaml } from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-answerability-criteria] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);

/* ---------------- 本地独立实现：别名归一 + L2 三型判定 + 挖空位判定 ---------------- */
const myStripLibNames = s => String(s ?? '')
  .replace(/ComplexToolkit\.\w+/g, '本课程的证明库')
  .replace(/Mathlib\.\w+/g, '标准数学库')
  .replace(/\bComplexToolkit\b/g, '本课程的证明库')
  .replace(/\bMathlib\b/g, '标准数学库')
  .replace(/\s+/g, ' ')
  .trim();
const FULL2HALF = { '，': ',', '。': '.', '；': ';', '：': ':', '？': '?', '！': '!', '（': '(', '）': ')', '、': ',', '《': '<', '》': '>', '【': '[', '】': ']', '“': '"', '”': '"', '‘': "'", '’': "'", '　': ' ' };
const normL2 = t => String(t ?? '').trim().replace(/[，。；：？！（）、《》【】“”‘’　]/g, ch => FULL2HALF[ch] ?? ch).replace(/\s+/g, ' ');
/** L2 三型判定（alias=true 时两侧都做库名别名归一，对应 round-02 修复后的服务端契约） */
function refCheckL2(spec, text, alias) {
  const t = normL2(text);
  const N = s => (alias ? myStripLibNames(s) : s);
  if (spec.type === 'keywords') {
    const ta = N(t);
    const missing = (spec.mustInclude || []).filter(k => !ta.includes(N(normL2(k))));
    const excluded = (spec.mustExclude || []).filter(k => ta.includes(N(normL2(k))));
    return { passed: missing.length === 0 && excluded.length === 0, missing, excluded };
  }
  if (spec.type === 'template') {
    let pos = 0;
    for (let i = 0; i < (spec.segments || []).length; i++) {
      const seg = normL2(spec.segments[i]);
      const idx = t.indexOf(seg, pos);
      if (idx < 0) return { passed: false, failedSegment: { index: i, content: spec.segments[i] } };
      pos = idx + seg.length;
    }
    return { passed: true };
  }
  if (spec.type === 'candidates') {
    return (spec.candidates || []).some(c => normL2(c) === t) ? { passed: true } : { passed: false };
  }
  return { passed: false };
}
/** 挖空位判定（原始题库口径的独立实现） */
function refCheckFills(quiz, fills) {
  const keys = quiz.holes.map(h => h.key);
  const unknown = Object.keys(fills || {}).filter(k => !keys.includes(k));
  if (unknown.length) return { ok: false, error: `unknown-slot: ${unknown.join(',')}` };
  const failedHoles = [];
  for (const h of quiz.holes) {
    const v = String(fills[h.key] ?? '').trim();
    const hit = h.match === 'candidates' ? h.candidates.some(c => String(c).trim() === v) : String(h.answer).trim() === v;
    if (!hit) failedHoles.push({ key: h.key, type: h.match });
  }
  return { ok: true, passed: failedHoles.length === 0, failedHoles };
}

/* ---------------- 原始题库（直接读 YAML，独立于服务端加载器） ---------------- */
const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
const bank = new Map();
for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = loadYaml(path.join(quizDir, f));
  for (const st of (doc?.steps || [])) {
    if (!st || !st.stepId) continue;
    bank.set(st.stepId, {
      stepId: st.stepId,
      title: st.title || null,
      skeleton: String(st.skeleton || ''),
      holes: (st.holes || []).map(h => ({
        key: String(h.key), prompt: h.prompt || null,
        answer: h.match === 'candidates' ? '' : String(h.answer ?? '').trim(),
        match: h.match === 'candidates' ? 'candidates' : 'exact',
        candidates: h.match === 'candidates' ? (h.candidates || []).map(c => String(c).trim()) : []
      })),
      blanks: (st.blanks || []).map(b => ({ layer: b.layer, slotKey: b.slotKey, prompt: b.prompt || '', answer: String(b.answer ?? '') })),
      l2check: st.l2check || null,
      reference: st.reference || null
    });
  }
}
console.log(`[题库] 原始题库条目 ${bank.size} 条`);

/* proof-ir：取每步的原始题面（entry.layers.L3），用于「下发层是否丢失判定线索」的归因 */
const proofDir = path.join(CONTENT, '03_步骤元数据', 'proof-ir');
const l3ByStep = new Map();
for (const f of fs.readdirSync(proofDir).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = loadYaml(path.join(proofDir, f));
  for (const t of (doc?.theorems || [])) {
    for (const s of (t?.steps || [])) {
      if (s?.id && s?.layers?.L3) l3ByStep.set(s.id, String(s.layers.L3));
    }
  }
}
console.log(`[proof-ir] 含 layers.L3 的步骤 ${l3ByStep.size} 条`);

/** 真值填答：exact 用参考答案；candidates 取「出现在参考代码里」的那个候选（否则首个候选） */
function truthFills(quiz) {
  const fills = {};
  const refCode = String(quiz.reference?.code || '');
  for (const h of quiz.holes) {
    if (h.match === 'candidates') fills[h.key] = h.candidates.find(c => refCode.includes(c)) || h.candidates[0];
    else fills[h.key] = h.answer;
  }
  return fills;
}
const tokenize = s => {
  const out = new Set();
  for (const m of String(s ?? '').matchAll(/\d+(?:\.\d+)?/g)) out.add(m[0]);
  for (const m of String(s ?? '').matchAll(/[一-鿿]{2,}/g)) out.add(m[0]);
  for (const m of String(s ?? '').matchAll(/`[^`]+`/g)) out.add(m[0]);
  for (const m of String(s ?? '').matchAll(/[A-Za-z_][A-Za-z0-9_'.]*/g)) out.add(m[0]);
  return out;
};
/** 已知「与判卷无关的净化跨度」——这些跨度被改写不算线索丢失 */
const SANITIZED_SPANS = [
  /[（(]\s*关卡\s*ch\d{2}-[a-z0-9-]+\s*[)）]/g,
  /\bch\d{2}-[a-z0-9][a-z0-9-]*\b/g,
  /\bquiz-bank\b/gi, /\bproof-ir\b/gi, /\.lean\b/gi,
  /\blemma\s*:/gi, /Chapters\/\S*/g, /待回填/g
];
const maskKnown = s => SANITIZED_SPANS.reduce((acc, re) => acc.replace(re, ' '), String(s ?? ''));

/* ---------------- 逐题采集 ---------------- */
const emptyServed = [], clueLost = [], writeFail = [], echoDiff = [];
const l2Mismatch = [], l2AliasMismatch = [], l2LostByProjection = [], l2NeverInPrompt = [], l2ShownRejected = [];
const l2RawDivergence = [];   /* 观察项：题库自带答案不满足自身「未归一」口径（内容侧） */
const localVerdicts = [];
let blanksTotal = 0, holesTotal = 0, l2Checked = 0, l2Keywords = 0;

for (const [sid, q] of bank) {
  const tk = deriveTaskKey(sid);
  const served = (await get(`/api/view/quiz/${tk}`, opt)).body || {};
  const servedHolePrompt = h => String(served.holes?.find(x => x.key === h.key)?.prompt ?? '');
  const servedBlankPrompt = b => String(served.blanks?.find(x => x.layer === b.layer && x.slotKey === b.slotKey)?.prompt ?? '');

  /* ① 下发面非空 */
  if (q.title && !String(served.title || '').trim()) emptyServed.push({ sid, field: 'title' });
  for (const h of q.holes) {
    if (!h.prompt) continue;
    const s = served.holes?.find(x => x.key === h.key)?.prompt;
    if (s === undefined || s === null || !String(s).trim()) emptyServed.push({ sid, field: `holes.${h.key}.prompt` });
  }
  for (const b of q.blanks) {
    if (!b.prompt) continue;
    const s = served.blanks?.find(x => x.layer === b.layer && x.slotKey === b.slotKey)?.prompt;
    if (s === undefined || s === null || !String(s).trim()) emptyServed.push({ sid, field: `blanks.${b.layer}/${b.slotKey}.prompt` });
  }

  /* ⑤ 线索保全 */
  for (const h of q.holes) {
    holesTotal++;
    if (!h.prompt) continue;
    const s = servedHolePrompt(h);
    const ans = h.match === 'candidates' ? h.candidates.join(' ') : h.answer;
    const shared = [...tokenize(maskKnown(h.prompt))].filter(t => tokenize(ans).has(t) && t.length > 1);
    const lost = shared.filter(t => !tokenize(s).has(t));
    if (lost.length) clueLost.push({ sid, where: `holes.${h.key}`, lost, raw: h.prompt, served: s });
  }
  for (const b of q.blanks) {
    blanksTotal++;
    if (!b.prompt) continue;
    const s = servedBlankPrompt(b);
    const shared = [...tokenize(maskKnown(b.prompt))].filter(t => tokenize(b.answer).has(t) && t.length > 1);
    const lost = shared.filter(t => !tokenize(s).has(t));
    if (lost.length) clueLost.push({ sid, where: `blanks.${b.layer}/${b.slotKey}`, lost, raw: b.prompt, served: s });
  }

  /* ② 全量空位按真值写入 */
  for (const b of q.blanks) {
    const r = await post('/api/view/answers', { taskKey: tk, layer: b.layer, slotKey: b.slotKey, text: b.answer }, opt);
    if (r.status !== 201) writeFail.push({ sid, slot: `${b.layer}/${b.slotKey}`, status: r.status, body: r.body });
  }

  /* ③ L2 判定口径 */
  if (q.l2check && q.blanks.length) {
    const lb = q.blanks.find(b => b.layer === 'L2') || q.blanks[0];
    const text = lb.answer;
    if (text && text.trim()) {
      l2Checked++;
      const local = refCheckL2(q.l2check, text, true);
      const srv = (await post('/api/view/l2check', { taskKey: tk, text }, opt)).body || {};
      if (!srv || srv.supported === false) l2Mismatch.push({ sid, why: '服务端未支持该口径', local });
      else if (srv.passed !== local.passed) l2Mismatch.push({ sid, local: local.passed, server: srv.passed, type: q.l2check.type, missing: srv.missing, localMissing: local.missing, text: text.slice(0, 60) });
      /* 观察项：未归一口径下题库自带答案是否满足自身口径（内容侧一致性，非本泳道职责） */
      const raw = refCheckL2(q.l2check, text, false);
      if (raw.passed !== local.passed) l2RawDivergence.push({ sid, type: q.l2check.type, rawPassed: raw.passed, aliasPassed: local.passed, missing: raw.missing });

      /* 别名形式（学习者照脱敏题面作答） */
      const aliasText = myStripLibNames(text);
      if (aliasText !== text) {
        const localA = refCheckL2(q.l2check, aliasText, true);
        const srvA = (await post('/api/view/l2check', { taskKey: tk, text: aliasText }, opt)).body || {};
        if ((srvA?.passed) !== localA.passed) l2AliasMismatch.push({ sid, local: localA.passed, server: srvA?.passed, type: q.l2check.type, missing: srvA?.missing });
      }
      /* ④ 必含关键词可从下发题面推出 + 照抄措辞必命中该关键词
         归因分两类：
           l2LostByProjection —— 关键词在**原始题面**中存在、却在下发题面中消失 ⇒ 下发层丢失判定线索（本泳道缺陷）
           l2NeverInPrompt    —— 关键词在原始题面中也不存在 ⇒ 内容侧未在题面给出判定线索（content 泳道 / U-002 研判） */
      if (q.l2check.type === 'keywords') {
        const 题面 = [served.title, served.taskText, ...(served.holes || []).map(x => x.prompt), ...(served.blanks || []).map(x => x.prompt)]
          .filter(x => typeof x === 'string').join('\n');
        const 原始题面 = [q.title, l3ByStep.get(sid) || '', ...q.holes.map(h => h.prompt || ''), ...q.blanks.map(b => b.prompt || '')]
          .filter(x => typeof x === 'string').join('\n');
        for (const k of (q.l2check.mustInclude || [])) {
          l2Keywords++;
          const raw = String(k), alias = myStripLibNames(raw);
          const inDelivered = 题面.includes(raw) || 题面.includes(alias);
          const inOriginal = 原始题面.includes(raw) || 原始题面.includes(alias);
          if (!inDelivered) {
            const rec = { sid, keyword: raw, alias, inOriginal, 答案含该词: String(lb.answer || '').includes(raw), 题面样本: 题面.slice(0, 80) };
            if (inOriginal) l2LostByProjection.push(rec); else l2NeverInPrompt.push(rec);
            continue;
          }
          const shown = 题面.includes(raw) ? raw : alias;
          const srvShown = (await post('/api/view/l2check', { taskKey: tk, text: shown }, opt)).body || {};
          const miss = srvShown?.missing || [];
          if (miss.includes(raw) || miss.includes(shown)) l2ShownRejected.push({ sid, keyword: raw, shown, missing: miss });
        }
      }
    }
  }
  /* ⑥ 本地挖空位口径全量计算 */
  const tf = truthFills(q);
  const lv = refCheckFills(q, tf);
  localVerdicts.push({ sid, fills: tf, localPassed: lv.passed, failedHoles: lv.failedHoles });
}

/* ② 回显逐字一致 */
const echo = (await get('/api/view/answers', opt)).body || {};
let echoChecked = 0;
for (const [sid, q] of bank) {
  const tk = deriveTaskKey(sid);
  for (const b of q.blanks) {
    const k = `${tk}::${b.layer}::${b.slotKey}`;
    if (!(k in echo)) continue;
    echoChecked++;
    if (String(echo[k].text) !== String(b.answer)) echoDiff.push({ sid, slot: `${b.layer}/${b.slotKey}`, sent: b.answer, got: echo[k].text });
  }
}

console.log(`[全量] 题 ${bank.size} ｜ 挖空位 ${holesTotal} ｜ 空位 ${blanksTotal} ｜ L2 口径 ${l2Checked} 条（必含关键词 ${l2Keywords} 个）｜ 回显核对 ${echoChecked}`);
console.log(`[结果] 下发面清空 ${emptyServed.length} ｜ 线索丢失 ${clueLost.length} ｜ 写入失败 ${writeFail.length} ｜ 回显不一致 ${echoDiff.length} ｜ L2 不一致 ${l2Mismatch.length} ｜ 别名形式不一致 ${l2AliasMismatch.length} ｜ 关键词被下发层丢失 ${l2LostByProjection.length} ｜ [内容侧] 关键词原题面即无 ${l2NeverInPrompt.length} ｜ 照抄措辞未命中 ${l2ShownRejected.length} ｜ [观察] 未归一口径分歧 ${l2RawDivergence.length}`);

A.ok('全量下发题面非空（原文非空而下发为空即不可答）',
  emptyServed.length === 0,
  `清空 ${emptyServed.length} 条：${emptyServed.slice(0, 3).map(e => `${e.sid} ${e.field}`).join(' ; ')}`);

A.ok('脱敏未吃掉题面与参考答案共享的线索词（照下发题面能推出同一答案）',
  clueLost.length === 0,
  clueLost.slice(0, 3).map(i => `${i.sid} ${i.where} 丢失 ${JSON.stringify(i.lost)}`).join(' || '));

A.ok('全部空位按题库真值可写入视图侧（答案口径与空位语义未变）',
  writeFail.length === 0,
  `失败 ${writeFail.length}/${blanksTotal}：${writeFail.slice(0, 3).map(x => `${x.sid} ${x.slot}=${x.status}`).join(' ; ')}`);

A.ok('学习者答案回显与写入内容逐字相同（回显面不得改写学习者自写内容）',
  echoDiff.length === 0,
  `不一致 ${echoDiff.length}/${echoChecked}：${echoDiff.slice(0, 2).map(x => `${x.sid} ${x.slot}`).join(' ; ')}`);

A.ok('脱敏不改变 L2 判定口径（服务端判定 == 本地按原始题库口径独立计算的结果）',
  l2Mismatch.length === 0,
  l2Mismatch.slice(0, 3).map(x => `${x.sid} 本地=${x.local} 服务端=${x.server}`).join(' || '));

A.ok('脱敏不改变 L2 判定口径（学习者照脱敏措辞作答时服务端与本地仍同值）',
  l2AliasMismatch.length === 0,
  l2AliasMismatch.slice(0, 3).map(x => `${x.sid} 本地=${x.local} 服务端=${x.server}`).join(' || '));

A.ok('L2 必含关键词未被下发层丢失（原始题面里有该词则下发题面必须仍在：净化与判卷口径同源）',
  l2LostByProjection.length === 0,
  `被下发层丢失 ${l2LostByProjection.length} 个：${l2LostByProjection.slice(0, 3).map(x => `${x.sid} 关键词「${x.keyword}」`).join(' ; ')}`);

A.ok('照下发题面给出的措辞作答必命中该必含关键词（题面措辞与判定口径同源）',
  l2ShownRejected.length === 0,
  `未命中 ${l2ShownRejected.length} 条：${l2ShownRejected.slice(0, 3).map(x => `${x.sid} 关键词「${x.keyword}」照抄「${x.shown}」missing=${JSON.stringify(x.missing)}`).join(' ; ')}`);

dumpEvidence('qa-api-answerability-criteria.json', {
  generatedAt: new Date().toISOString(), base: BASE,
  totals: { steps: bank.size, holes: holesTotal, blanks: blanksTotal, l2Checked, l2Keywords, echoChecked },
  emptyServed, clueLost, writeFail, echoDiff,
  l2: { mismatch: l2Mismatch, aliasMismatch: l2AliasMismatch, lostByProjection: l2LostByProjection, neverInPrompt: l2NeverInPrompt, shownRejected: l2ShownRejected, rawDivergence: l2RawDivergence },
  localVerdicts
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-answerability-criteria.json')).replace(/\\/g, '/')}`);

A.finish();
