/* qa-content-adjudication-ledger.mjs —— 内容违规的研判留痕台账（round-03 · C-01；release_v161 · ADJ-C2-05 适配）
 *
 * ⚠ release_v161 C2 适配（ADJ-C2-05）：C1/C2 内容批次 + 词表「答案面豁免维度」（EXEMPT_FACES，
 *   U-008/U-014）落地后，净化门禁进入收口态「0 违规 + 豁免计数如实上报」。
 *   本脚本随之调整为收口态口径：
 *     · 门禁期望由「红」翻转为「绿（0 违规）」（REL-6 模式预期翻转）；
 *     · 复刻扫描同步实现豁免维度，多重集比对取**非豁免部分**，豁免行与门禁上报的豁免计数对账；
 *     · 豁免行结论恒为「留白名单」并逐条带 EXEMPT_FACES 依据（id + reason）；
 *     · 「三桶非空」断言由收口态不变量替代（非豁免剩余 = 0）。
 *   门禁优先用仓库权威副本 Channal_5_Windows/tools/verify-purity.mjs（泳道 tools/ 是建泳道时的快照）。
 *
 * 目标（ideas.md round-03 候选 ○ N-27 / 本轮 C-01）：
 *   「188 处违规的研判留痕台账」—— 已全部定级，但缺「研判结论」字段
 *   ⇒ 每处违规有「研判结论」（清零 / 留白名单 / 改内容）+ 建议改法，可供研判批量裁定；
 *      **结论与定级表逐条对齐**。
 *
 * 判据（三层，逐层收紧）：
 *   ① 定位完整：188 处违规逐条带「四元组」（文件 / 字段路径 / 命中串 / 规则号）——
 *      与门禁实际输出**多重集全等**（证明台账与门禁所见完全一致，不是另一个口径）；
 *   ② 结论完备：每处违规恰有一个研判结论，取值落在 {清零, 留白名单, 改内容}；
 *      且**结论与定级表逐条对齐**（定级 ⇒ 结论的映射是确定的，无「同定级异结论」）；
 *   ③ 可批量裁定：台账落盘为**机读**格式（JSON + CSV），逐条含可执行的建议改法
 *      （改哪一处 / 改成什么 / 依据），且**不含未决项**（每条都有结论，无「待裁定」）。
 *
 * 结论与定级的对应（本轮口径，须经研判裁定后方可执行）：
 *   · 定级「下发层可消」  → 结论「清零」：由下发层净化消除（内容不动，学习者侧不可见）；
 *   · 定级「属答案本身不可消」→ 结论「留白名单」：属答案面数学内容，登记豁免；
 *   · 定级「须改内容」    → 结论「改内容」：走内容侧研判流程改写（红线③）。
 *
 * 只测不改：本脚本**只读**内容根与门禁输出，不改任何产品文件；
 *   台账产物落在**泳道证据目录**（非产品路径），供研判批量裁定取用。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR, yaml, IR_DIR, QB_DIR, PURITY_RULES, EXEMPT_FACES } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 0. 门禁实际输出（真跑一次） ----------------
 * release_v161 C2 收口态（ADJ-C2-05 适配）：门禁预期为「0 违规 + 答案面豁免计数如实上报」。
 * 门禁优先用仓库权威副本（Channal_5_Windows/tools/verify-purity.mjs，含 EXEMPT_FACES 豁免维度）；
 * 泳道工位内的 tools/ 副本是建泳道时的快照，可能落后于词表/门禁改造。 */
const gateScriptRepo = path.join(REPO, 'Channal_5_Windows', 'tools', 'verify-purity.mjs');
const gateScript = fs.existsSync(gateScriptRepo) ? gateScriptRepo : path.join(LANE_ROOT, 'tools', 'verify-purity.mjs');
const gate = spawnSync(process.execPath, [gateScript], {
  cwd: path.dirname(gateScript), env: { ...process.env, C5_CONTENT_DIR: CONTENT }, encoding: 'utf8'
});
const gateText = String(gate.stderr || '') + String(gate.stdout || '');
const gateHead = gateText.split(/\r?\n/).find(l => l.includes('内部术语泄漏')) || '';
const mCount = gateHead.match(/检出\s*(\d+)\s*处/);
const gateCount = mCount ? Number(mCount[1]) : (gate.status === 0 ? 0 : -1);
const gateExempt = Number(((gateText.match(/答案面豁免命中\s*(\d+)\s*处/) || [])[1] ?? -1));
/* 门禁输出行形如：  - ..\..\..\..\Channal_3_Content\03_步骤元数据\proof-ir\Ch00.yaml:0 [P03 desc] → Mathlib */
const gateHits = [];
for (const l of gateText.split(/\r?\n/)) {
  const m = /^\s+-\s+(.+?):(\d+)\s+\[(P\d+)\s+([^\]]*)\]\s+→\s+(.*)$/.exec(l);
  if (!m) continue;
  let file = m[1].replace(/\\/g, '/');
  const i = file.indexOf('Channal_3_Content/');
  if (i >= 0) file = file.slice(i + 'Channal_3_Content/'.length);
  file = file.replace(/^03_步骤元数据\//, '');
  gateHits.push({ file, ruleId: m[3], match: m[5].trim(), rawLine: l });
}

/* ---------------- 1. 复刻门禁的内容层扫描（**带字段路径**） ---------------- */
/* LEARNER_FIELDS 与 tools/verify-purity.mjs 逐字一致 —— 下方的多重集比对会证明这一点 */
const LEARNER_FIELDS = {
  'proof-ir': new Set(['name', 'statement', 'source', 'intent', 'hints', 'distractors', 'L1', 'L2', 'L3', 'L4']),
  'quiz-bank': new Set(['title', 'prompt', 'walkthrough']),
  'chapter-tasks': new Set(['title', 'summary'])
};
const CJK = /[一-鿿]/;

function collectPaths(node, allowed, out, keyName, segs) {
  if (node == null) return out;
  if (typeof node === 'string') {
    if (!keyName || allowed.has(keyName)) out.push({ path: segs.join('.'), value: node });
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((v, i) => {
      const next = segs.slice();
      if (next.length) next[next.length - 1] += `[${i}]`;
      else next.push(`[${i}]`);
      collectPaths(v, allowed, out, keyName, next);
    });
    return out;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectPaths(v, allowed, out, k, [...segs, k]);
  }
  return out;
}

/* 词表与门禁同源（由 qa-content-lib.mjs 从 web/src/content/purity-lexicon.js 载入） */

/* ---------------- 豁免维度匹配（与 Channal_5_Windows/tools/verify-purity.mjs 同一口径，ADJ-C2-05） ---------------- */
function fileMatches(relKindFile, pattern) {
  const rx = new RegExp('^' + pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*') + '$');
  return rx.test(relKindFile);
}
function segMatch(patSeg, pathSeg) {
  if (patSeg === pathSeg) return true;
  const b = patSeg.indexOf('[');
  if (b < 0) return pathSeg.startsWith(patSeg + '[') && pathSeg.endsWith(']');
  const name = patSeg.slice(0, b), idx = patSeg.slice(b);
  if (!pathSeg.startsWith(name + '[') || !pathSeg.endsWith(']')) return false;
  return idx === '[]' || idx === '[*]' || idx === pathSeg.slice(name.length);
}
function fieldPathMatches(fieldPath, pattern) {
  const psegs = fieldPath.split('.');
  const segs = pattern.split('.');
  if (segs.length > psegs.length) return false;
  return segs.every((s, i) => segMatch(s, psegs[psegs.length - segs.length + i]));
}
function exemptFaceOf(relKindFile, fieldPath, ruleId) {
  const f = EXEMPT_FACES.find(f =>
    typeof f.file === 'string' && fileMatches(relKindFile, f.file) &&
    (f.rules === '*' || (Array.isArray(f.rules) && f.rules.includes(ruleId))) &&
    (Array.isArray(f.fields) && f.fields.some(p => fieldPathMatches(fieldPath, p))));
  return f ? { id: f.id, reason: f.reason } : null;
}

function scanText(text) {
  const hits = [];
  if (!CJK.test(text)) return hits;                 /* 门禁：纯英文标识符不属中文文案 */
  for (const rule of PURITY_RULES) {
    for (const re of rule.patterns) {
      const mm = text.match(re);
      if (mm) hits.push({ ruleId: rule.id, desc: rule.desc, match: mm[0] });
    }
  }
  return hits;
}

const violations = [];
const scanned = { files: 0, texts: 0 };
for (const [kind, allowed] of Object.entries(LEARNER_FIELDS)) {
  const dir = path.join(CONTENT, '03_步骤元数据', kind);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.yaml')).sort()) {
    scanned.files++;
    let doc = null;
    try { doc = yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    for (const t of collectPaths(doc, allowed, [], undefined, [])) {
      scanned.texts++;
      for (const h of scanText(t.value)) {
        const relKindFile = `${kind}/${f}`;
        const face = exemptFaceOf(relKindFile, t.path, h.ruleId);
        violations.push({ kind, file: relKindFile, path: t.path, ruleId: h.ruleId, desc: h.desc, match: h.match, value: t.value, exemptFace: face });
      }
    }
  }
}

/* 多重集比对：门禁所见 == 本台账所见（**非豁免部分**；豁免行由门禁的豁免计数对账） */
const key3 = v => `${v.file} ${v.ruleId} ${v.match}`;
const countMap = arr => { const m = new Map(); for (const x of arr) m.set(key3(x), (m.get(key3(x)) || 0) + 1); return m; };
const mine = countMap(violations.filter(v => !v.exemptFace)), theirs = countMap(gateHits);
const diffList = [];
for (const k of new Set([...mine.keys(), ...theirs.keys()])) {
  const a = mine.get(k) || 0, b = theirs.get(k) || 0;
  if (a !== b) diffList.push({ key: k, mine: a, gate: b });
}

/* ---------------- 2. 定级（沿用 round-02 的三桶口径，独立复算） ---------------- */
/* 下发面映射：与 server/index.js + server/view-projector.js 的实际组装一致
   （transform 取泳道内**实际运行**的 view-projector.js 的真实净化函数）。 */
const { learnerProse, learnerText, learnerSkeleton, stripLibNames } =
  await import(new URL('file://' + path.join(SERVER_DIR, 'view-projector.js').split(path.sep).join('/')).href);
const IDENTITY = s => s;
const DELIVERY = {
  'proof-ir': [
    { re: /^theorems\[\d+\]\.statement$/,           transform: learnerText,   where: '/api/view/chapters/:key · viewEntry.statement' },
    { re: /^theorems\[\d+\]\.name$/,                transform: IDENTITY,      where: '/api/view/outline · entries[].name' },
    { re: /^theorems\[\d+\]\.source$/,              transform: IDENTITY,      where: '/api/view/chapters/:key · viewEntry.source' },
    { re: /^theorems\[\d+\]\.layers\.L3$/,          transform: learnerProse,  where: '/api/quiz/:stepId · taskText' },
    { re: /^theorems\[\d+\]\.layers\.L[124]$/,      transform: null,          where: '定理级 layers.L1/L2/L4 未被任何接口下发' },
    { re: /^theorems\[\d+\]\.exit_check\.L1$/,      transform: stripLibNames, where: '/api/view/chapters/:key · viewEntry.goal' },
    { re: /^theorems\[\d+\]\.exit_check\.L[234]$/,  transform: null,          where: 'exit_check.L2/L3/L4 未被任何接口下发' },
    { re: /^theorems\[\d+\]\.layers_legend\./,      transform: null,          where: '章级 layers_legend 未被任何接口下发' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.intent$/,            transform: stripLibNames, where: '/api/view/chapters/:key · tasks[].intent' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.hints\[\d+\]$/,      transform: stripLibNames, where: '/api/view/chapters/:key · tasks[].hints[]' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.distractors\[\d+\]$/, transform: stripLibNames, where: '/api/view/chapters/:key · tasks[].distractors[]' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.layers\.L[1-4]$/,    transform: stripLibNames, where: '/api/view/chapters/:key · tasks[].layers' }
  ],
  'quiz-bank': [
    { re: /^steps\[\d+\]\.title$/,                     transform: learnerProse, where: '/api/quiz/:stepId · title' },
    { re: /^steps\[\d+\]\.holes\[\d+\]\.prompt$/,       transform: learnerProse, where: '/api/quiz/:stepId · holes[].prompt' },
    { re: /^steps\[\d+\]\.blanks\[\d+\]\.prompt$/,      transform: learnerProse, where: '/api/quiz/:stepId · blanks[].prompt' },
    { re: /^steps\[\d+\]\.reference\.walkthrough\[\d+\]$/, transform: learnerProse, where: '/api/quiz/:stepId/reveal · reference.walkthrough[]' }
  ],
  'chapter-tasks': [
    { re: /^title$/,                   transform: IDENTITY, where: '/api/view/chapter-plan · title' },
    { re: /^studyTask\.title$/,        transform: IDENTITY, where: '/api/view/chapter-plan · studyTask.title' },
    { re: /^studyTask\.summary$/,      transform: IDENTITY, where: '/api/view/chapter-plan · studyTask.summary' },
    { re: /^proofTasks\[\d+\]\.title$/, transform: IDENTITY, where: '/api/view/chapter-plan · proofTasks[].title' }
  ]
};
function deliveryOf(kind, p) {
  for (const d of (DELIVERY[kind] || [])) if (d.re.test(p)) return d;
  return { transform: null, where: '未匹配已知下发面' };
}

/* 判卷答案索引：哪些「库名.符号」是判卷答案的组成部分 */
const LIBQ = /\b(?:ComplexToolkit|Mathlib)\.[A-Za-z_][A-Za-z0-9_']*/g;
const gradedByStep = new Map();
const irTheoremSteps = new Map();
for (const f of fs.readdirSync(IR_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(IR_DIR, f), 'utf8'));
  (doc.theorems || []).forEach((t, ti) => {
    const ids = [];
    for (const s of (t.steps || [])) ids.push(s.id);
    irTheoremSteps.set(`${f}#${ti}`, ids);
  });
}
for (const f of fs.readdirSync(QB_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(QB_DIR, f), 'utf8'));
  for (const s of (doc.steps || [])) {
    const answers = [];
    for (const h of (s.holes || [])) {
      if (h.match === 'candidates') for (const c of (h.candidates || [])) answers.push(String(c));
      else answers.push(String(h.answer ?? ''));
    }
    for (const b of (s.blanks || [])) answers.push(String(b.answer ?? ''));
    const symbols = [...new Set(answers.flatMap(a => a.match(LIBQ) || []))];
    gradedByStep.set(s.stepId, { file: f, answers, symbols });
  }
}
function ownerSteps(v) {
  if (v.kind === 'quiz-bank') {
    const m = /^steps\[(\d+)\]/.exec(v.path);
    if (!m) return [];
    const doc = yaml.load(fs.readFileSync(path.join(QB_DIR, v.file.split('/')[1]), 'utf8'));
    const s = (doc.steps || [])[Number(m[1])];
    return s ? [s.stepId] : [];
  }
  const tm = /^theorems\[(\d+)\]/.exec(v.path);
  if (!tm) return [];
  const file = v.file.split('/')[1];
  const sm = /\.steps\[(\d+)\]/.exec(v.path);
  if (sm) {
    const doc = yaml.load(fs.readFileSync(path.join(IR_DIR, file), 'utf8'));
    const s = (doc.theorems || [])[Number(tm[1])]?.steps?.[Number(sm[1])];
    return s ? [s.id] : [];
  }
  return irTheoremSteps.get(`${file}#${tm[1]}`) || [];
}

/* ---------------- 3. 生成研判结论 + 建议改法 ---------------- */
/* 结论 ⇒ 改法模板（可执行的最小改法建议；不含具体字面量由模板 + 命中串拼出） */
const DECISION = {
  '清零': {
    code: 'CLEAR',
    rule: '由下发层净化消除：学习者侧不可见，内容不变',
    owner: '服务端下发层（Channal_5_Windows/server/view-projector.js）',
    fix: v => `在 view-projector 的对应净化变换中把「${v.match}」替换为中性表述（该字段下发面：${v.deliveryWhere}）；内容侧无需改动。`
  },
  '留白名单': {
    code: 'WHITELIST',
    rule: '属答案面数学内容（判卷答案本身），登记豁免、不改内容',
    owner: '内容 SSOT 维护者（Channal_5_Windows/web/src/content/purity-lexicon.js 词表口径）',
    fix: v => `在词表中为答案面（holes[].answer / candidates / blanks[].answer / reference.code）登记豁免条目，使「${v.match}」在答案面不计入泄漏（散文面仍受管制）。`
  },
  '改内容': {
    code: 'REWRITE',
    rule: '必须改写内容措辞（红线③：须研判留痕 adjudicationRef）',
    owner: '内容 SSOT 维护者 + 研判小组（Channal_3_Content/03_步骤元数据/…）',
    fix: v => `把 ${v.file} 的 ${v.path} 字段中出现的「${v.match}」改写为不含内部术语的等价表述（该字段下发面：${v.deliveryWhere}）；改动须留痕 adjudicationRef。`
  }
};
/* 定级 ⇒ 结论（确定的映射；无「同定级异结论」） */
const DISPOSITION_TO_DECISION = {
  '下发层可消': '清零',
  '属答案本身不可消': '留白名单',
  '内容改': '改内容'
};

const ledger = [];
for (const v of violations) {
  const d = deliveryOf(v.kind, v.path);
  v.deliveryWhere = d.where;
  const transformed = d.transform ? d.transform(v.value) : null;
  const afterHits = transformed === null ? [] : scanText(transformed).filter(h => h.ruleId === v.ruleId).map(h => h.match);
  const symbolsInValue = [...new Set(String(v.value).match(LIBQ) || [])];
  const owners = ownerSteps(v);
  const answerOwners = [];
  for (const sid of owners) {
    const g = gradedByStep.get(sid);
    if (!g) continue;
    for (const sym of symbolsInValue) if (g.symbols.includes(sym)) answerOwners.push({ stepId: sid, symbol: sym });
  }
  /* 定级（与 round-02 同口径：答案面 ⇒ 答案本身不可消；下发层消解 ⇒ 下发层可消；其余 ⇒ 内容改） */
  let disposition, reason;
  if (answerOwners.length) {
    disposition = '属答案本身不可消';
    reason = `命中串所在的文本含「${answerOwners[0].symbol}」，它是 ${answerOwners[0].stepId} 的判卷答案组成部分 —— 脱敏即改坏判卷基准`;
  } else if (transformed !== null && afterHits.length === 0) {
    disposition = '下发层可消';
    reason = `交付面 ${d.where} 的真实变换后不再命中`;
  } else {
    disposition = '内容改';
    reason = transformed === null
      ? `字段未下发（${d.where}），交付层无从消解；门禁仍会报红`
      : `交付面 ${d.where} 的真实变换未覆盖该命中（残留：${afterHits.join('、')}）`;
  }
  /* release_v161 C2（ADJ-C2-03 登记 / ADJ-C2-05 台账适配）：命中落在 EXEMPT_FACES 登记的答案面上
     → round-05 定级「属答案本身不可消」的落地形态，结论恒为「留白名单」，逐条带豁免依据。 */
  const finalDisposition = v.exemptFace ? '属答案本身不可消' : disposition;
  const finalReason = v.exemptFace
    ? `答案面豁免（U-008/U-014，${v.exemptFace.id}）：${v.exemptFace.reason}`
    : reason;
  const decision = DISPOSITION_TO_DECISION[finalDisposition];
  const meta = DECISION[decision];
  ledger.push({
    id: `ADJ-${String(ledger.length + 1).padStart(3, '0')}`,
    kind: v.kind, file: v.file, path: v.path, ruleId: v.ruleId, desc: v.desc,
    match: v.match,
    deliveryWhere: v.deliveryWhere,
    disposition: finalDisposition, dispositionReason: finalReason,
    afterDeliveryHits: afterHits,
    adjudication: {
      decision, decisionCode: meta.code, rule: meta.rule, owner: meta.owner,
      suggestedFix: meta.fix(v),
      status: v.exemptFace ? '已登记豁免（ADJ-C2-03，release_v161）' : '待研判确认'
    },
    symbolsInValue, answerOwners, exemptFace: v.exemptFace
  });
}

/* ---------------- 3.5 与上一轮（round-02）定级表的逐条比对 ---------------- */
/* round-02 的定级表落在**上一轮工位**的证据目录（tmp/qa-harness/02/content/evidence/）。
   本轮工作树已把下发层的「库名中性化」回退（QA-02-content-001 ⇒ U-014），
   ⇒ 同一批违规的「下发层可消 / 内容改」分桶**本应随之变化**。
   本节用 round-02 逐条记录的 `afterDeliveryHits`（当时的真实变换后残留命中）做**数据驱动**的
   归因：分桶变化 ⇔ 下发层净化能力变化；否则就是定级口径本身变了（不可接受）。
   这是 C-01「结论与定级表逐条对齐」的前提：台账必须对齐**当前工作树**的定级，
   而不是沿用上一轮的旧分桶。 */
const PREV_LEDGER = path.join(LANE_ROOT, '..', '..', '02', 'content', 'evidence', 'purity-violations.json');
let prevCompare = { available: false, path: PREV_LEDGER };
if (fs.existsSync(PREV_LEDGER)) {
  const prev = JSON.parse(fs.readFileSync(PREV_LEDGER, 'utf8'));
  const prevByKey = new Map((prev.violations || []).map(v => [`${v.file}|${v.path}|${v.ruleId}|${v.match}`, v]));
  const nowByKey = new Map(ledger.map(r => [`${r.file}|${r.path}|${r.ruleId}|${r.match}`, r]));
  const onlyPrev = [...prevByKey.keys()].filter(k => !nowByKey.has(k));
  const onlyNow = [...nowByKey.keys()].filter(k => !prevByKey.has(k));
  const changed = [];
  for (const [k, p] of prevByKey) {
    const n = nowByKey.get(k);
    if (!n) continue;
    if (p.disposition !== n.disposition) {
      /* round-02 当时：真实变换后是否仍命中该规则（afterDeliveryHits 为空 ⇔ 变换消解了该命中） */
      const prevCleared = Array.isArray(p.afterDeliveryHits) && p.afterDeliveryHits.length === 0;
      const nowCleared = n.afterDeliveryHits.length === 0;
      /* 本轮台账需保留 afterDeliveryHits 供此归因使用 */
      const cause = prevCleared === nowCleared
        ? '定级口径变化（不可解释）'
        : (prevCleared ? '下发层净化回退（原可消 → 现不可消）' : '下发层净化增强（原不可消 → 现可消）');
      changed.push({
        file: n.file, path: n.path, ruleId: n.ruleId, match: n.match,
        prevDisposition: p.disposition, nowDisposition: n.disposition,
        prevDecision: DISPOSITION_TO_DECISION[p.disposition], nowDecision: n.adjudication.decision,
        prevCleared, nowCleared, cause
      });
    }
  }
  const unexplained = changed.filter(c => c.cause === '定级口径变化（不可解释）');
  prevCompare = {
    available: true,
    path: PREV_LEDGER,
    prevCount: (prev.violations || []).length,
    nowCount: ledger.length,
    onlyPrev: onlyPrev.length, onlyNow: onlyNow.length,
    changedCount: changed.length,
    unexplainedCount: unexplained.length,
    byCause: changed.reduce((m, c) => { m[c.cause] = (m[c.cause] || 0) + 1; return m; }, {}),
    changed, unexplained,
    note: 'round-02 把下发层的库名中性化回退（QA-02-content-001 → U-014）后，'
        + '原先「下发层可消」的库名命中回到「内容改」。本轮台账按**当前工作树**定级。'
  };
}

/* ---------------- 4. 台账落盘（机读：JSON + CSV） ---------------- */
const byDecision = {}, byDisposition = {}, byRule = {}, byFile = {};
for (const r of ledger) {
  byDecision[r.adjudication.decision] = (byDecision[r.adjudication.decision] || 0) + 1;
  byDisposition[r.disposition] = (byDisposition[r.disposition] || 0) + 1;
  byRule[r.ruleId] = (byRule[r.ruleId] || 0) + 1;
  byFile[r.file] = (byFile[r.file] || 0) + 1;
}
/* 结论 ↔ 定级 的双向一致性检查（逐条对齐） */
const decisionOfDisposition = new Map();
const misaligned = [];
for (const r of ledger) {
  const expected = DISPOSITION_TO_DECISION[r.disposition];
  if (expected !== r.adjudication.decision) misaligned.push({ id: r.id, disposition: r.disposition, expected, actual: r.adjudication.decision });
  if (decisionOfDisposition.has(r.disposition)) {
    if (decisionOfDisposition.get(r.disposition) !== r.adjudication.decision) {
      misaligned.push({ id: r.id, reason: '同一定级出现不同结论' });
    }
  } else decisionOfDisposition.set(r.disposition, r.adjudication.decision);
}
/* 未决项：无结论 / 结论不在闭集 / 建议改法为空 */
const unresolved = ledger.filter(r =>
  !r.adjudication.decision ||
  !['清零', '留白名单', '改内容'].includes(r.adjudication.decision) ||
  !r.adjudication.suggestedFix || !r.adjudication.suggestedFix.trim());

const csvHeader = 'id,kind,file,path,ruleId,match,disposition,decision,suggestedFix,owner';
const csvRows = ledger.map(r => [
  r.id, r.kind, r.file, r.path, r.ruleId, `"${r.match.replace(/"/g, '""')}"`,
  r.disposition, r.adjudication.decision,
  `"${r.adjudication.suggestedFix.replace(/"/g, '""')}"`,
  `"${r.adjudication.owner.replace(/"/g, '""')}"`
].join(','));
const csv = '﻿' + [csvHeader, ...csvRows].join('\r\n');   /* BOM：Excel 直开 */

dumpEvidence('adjudication-ledger.json', {
  gate: { exitCode: gate.status, head: gateHead.trim(), count: gateCount, exempt: gateExempt, parsedHits: gateHits.length, script: path.relative(REPO, gateScript).replace(/\\/g, '/') },
  fidelity: { diffList, scanned },
  totals: { violations: violations.length, byDecision, byDisposition, byRule, byFile },
  decisionMapping: DISPOSITION_TO_DECISION,
  decisionOfDisposition: Object.fromEntries(decisionOfDisposition),
  misaligned, unresolved, prevCompare,
  ledger
});
fs.writeFileSync(path.join(EVIDENCE_DIR, 'adjudication-ledger.csv'), csv, 'utf8');

/* ---------------- 5. 断言（release_v161 C2 收口态口径，ADJ-C2-05 适配） ---------------- */
const exemptRows = ledger.filter(r => r.exemptFace);
const nonExemptRows = ledger.filter(r => !r.exemptFace);

A.ok('净化门禁当前为绿：0 违规（C1/C2 内容清理 + 答案面豁免维度收口，验收 A11）',
  gate.status === 0 && gateCount === 0, `门禁退出码 ${gate.status}，检出 ${gateCount} 处`);

A.ok('答案面豁免维度生效且计数如实（门禁上报豁免数 == 台账豁免行数）',
  gateExempt >= 0 && gateExempt === exemptRows.length,
  `门禁豁免 ${gateExempt} 处 / 台账豁免行 ${exemptRows.length} 条`);

A.ok('台账与门禁实际输出逐条一致（非豁免部分：文件+规则号+命中串的多重集全等）',
  diffList.length === 0 && gateHits.length === nonExemptRows.length,
  `门禁 ${gateHits.length} 条 / 台账非豁免 ${nonExemptRows.length} 条，差异 ${diffList.length} 项`);

A.ok('非豁免命中清零（「清零/改内容」两桶由 C1/C2 内容批次执行完毕，无剩余）',
  nonExemptRows.length === 0,
  `非豁免台账行 ${nonExemptRows.length} 条`);

A.ok('豁免面全部落在「留白名单」且逐条带 EXEMPT_FACES 依据（id + reason）',
  exemptRows.length > 0 && exemptRows.every(r => r.adjudication.decision === '留白名单' && r.exemptFace.id && r.exemptFace.reason),
  `豁免行 ${exemptRows.length} 条，依据分布 ${JSON.stringify(exemptRows.reduce((m, r) => { m[r.exemptFace.id] = (m[r.exemptFace.id] || 0) + 1; return m; }, {}))}`);

A.ok('每处违规都带完整定位四元组（文件 / 字段路径 / 命中串 / 规则号）',
  ledger.every(r => r.file && r.path && r.match && /^P\d{2}$/.test(r.ruleId)),
  `缺定位信息 ${ledger.filter(r => !(r.file && r.path && r.match && /^P\d{2}$/.test(r.ruleId))).length} 条`);

A.ok('每处违规恰有一个研判结论，取值落在 {清零, 留白名单, 改内容}',
  ledger.every(r => ['清零', '留白名单', '改内容'].includes(r.adjudication.decision)),
  `非法结论 ${ledger.filter(r => !['清零', '留白名单', '改内容'].includes(r.adjudication.decision)).length} 条`);

A.ok('研判结论与定级表逐条对齐（无「同定级异结论」，无错配）',
  misaligned.length === 0,
  `错配 ${misaligned.length} 条：${misaligned.slice(0, 3).map(m => JSON.stringify(m)).join('；')}`);

A.ok('收口态结论分布：豁免面全部「留白名单」、非豁免剩余 0（不再要求三桶非空——内容批次已执行）',
  exemptRows.every(r => r.adjudication.decision === '留白名单') && nonExemptRows.length === 0,
  `结论分布 ${JSON.stringify(byDecision)}`);

A.ok('台账无未决项（每条都有可执行的建议改法）',
  unresolved.length === 0,
  `未决 ${unresolved.length} 条`);

A.ok('台账以机读格式落盘（JSON + CSV），逐条含改法与责任方（可供研判批量裁定）',
  fs.existsSync(path.join(EVIDENCE_DIR, 'adjudication-ledger.json')) &&
  fs.existsSync(path.join(EVIDENCE_DIR, 'adjudication-ledger.csv')) &&
  ledger.every(r => r.adjudication.suggestedFix && r.adjudication.owner),
  `JSON ${fs.existsSync(path.join(EVIDENCE_DIR, 'adjudication-ledger.json'))} / CSV ${fs.existsSync(path.join(EVIDENCE_DIR, 'adjudication-ledger.csv'))}`);

A.ok('与上一轮定级表的差异逐条可解释（无「无法解释的漂移」）',
  !prevCompare.available || prevCompare.unexplainedCount === 0,
  prevCompare.available
    ? `与 round-02 定级表逐条比对：分桶变化 ${prevCompare.changedCount} 条（${JSON.stringify(prevCompare.byCause)}），未解释 ${prevCompare.unexplainedCount} 条`
    : '上一轮定级表不可达（未比对）');

console.log(`[adjudication-ledger] 门禁检出 ${gateCount} 处（豁免 ${gateExempt} 处）；台账 ${ledger.length} 条（豁免行 ${exemptRows.length}）；差异 ${diffList.length} 项`);
console.log(`[adjudication-ledger] 定级分布：${JSON.stringify(byDisposition)}`);
console.log(`[adjudication-ledger] 结论分布：${JSON.stringify(byDecision)}`);
console.log(`[adjudication-ledger] 台账：${path.join(EVIDENCE_DIR, 'adjudication-ledger.json')} + .csv`);
A.finish();
