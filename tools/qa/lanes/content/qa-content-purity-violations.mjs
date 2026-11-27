/* qa-content-purity-violations.mjs —— 净化门禁扩面后的真实违规清单（round-02 · C-01）
 *
 * 目标（ideas.md「Content」段 ★ C-01）：
 *   净化门禁扩面后的**真实违规清单**：每条违规有定位（文件 + 字段路径 + 命中串 + 规则号）
 *   与处置结论（内容改 / 下发层可消 / 属答案本身不可消）。
 *
 * 方法（只测不改）：
 *   ① 复刻 tools/verify-purity.mjs 的内容层扫描（同样的 LEARNER_FIELDS、同样的遍历语义），
 *      但**带字段路径**，使每条违规可定位；
 *   ② 实际跑一次门禁（子进程），把门禁的输出与本脚本的清单做**多重集比对**，
 *      证明本清单与门禁所见完全一致（不是另一个口径）；
 *   ③ 处置结论由「服务端真实下发变换」判定：导入泳道内实际运行的 server/view-projector.js
 *      （learnerProse / learnerSkeleton / stripLibNames / learnerText），对该字段施加其真实
 *      对应的变换后重扫 —— 命中消失即「下发层可消」；
 *   ④ 若命中串是**判卷答案本身的一部分**（同一题的 hole.answer / candidates / blanks.answer
 *      里含同一个「库名.符号」），则下发层不能盲脱敏（脱敏即改坏判卷基准）⇒
 *      「属答案本身不可消」（C-05 的白名单口径证据）。
 *
 * 判据来源：
 *   · 词表：Channal_5_Windows/web/src/content/purity-lexicon.js（P01–P13）
 *   · 下发面与变换：Channal_5_Windows/server/index.js、server/chapter-plan.js、server/view-projector.js
 *   · 判卷比对：Channal_5_Windows/server/verify-engine.js（checkFills 用原始答案比对）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR, yaml, PURITY_RULES, IR_DIR, QB_DIR, CT_DIR } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 0. 真实下发变换（取泳道内实际运行的 server 副本） ---------------- */
const proj = await import(new URL('file://' + path.join(SERVER_DIR, 'view-projector.js').split(path.sep).join('/')).href);
const { learnerProse, learnerSkeleton, learnerText, stripLibNames } = proj;

/* ---------------- 1. 复刻门禁的内容层扫描（带字段路径） ---------------- */
/* LEARNER_FIELDS 必须与 tools/verify-purity.mjs 完全一致；
   本脚本末尾用「与门禁实际输出的多重集比对」反向证明这一致性。 */
const LEARNER_FIELDS = {
  'proof-ir': new Set(['name', 'statement', 'source', 'intent', 'hints', 'distractors', 'L1', 'L2', 'L3', 'L4']),
  'quiz-bank': new Set(['title', 'prompt', 'walkthrough']),
  'chapter-tasks': new Set(['title', 'summary'])
};

/** 与门禁 collectLearnerText 同语义（字符串的**直接父键**在白名单内才收集），额外记录字段路径。 */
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

const CJK = /[一-鿿]/;

/** 对一段文本按词表逐规则扫描，返回命中项（与门禁 scanFile 的匹配语义一致）。 */
function scanText(text, ruleFilter = null) {
  const hits = [];
  if (!CJK.test(text)) return hits;               /* 门禁：纯英文标识符不属中文文案 */
  for (const rule of PURITY_RULES) {
    if (ruleFilter && rule.id !== ruleFilter) continue;
    for (const re of rule.patterns) {
      const mm = text.match(re);
      if (mm) hits.push({ ruleId: rule.id, desc: rule.desc, match: mm[0] });
    }
  }
  return hits;
}

/* 内容根扫描（与门禁 ④b 同范围） */
const violations = [];
const scanned = { files: 0, texts: 0 };
for (const [kind, allowed] of Object.entries(LEARNER_FIELDS)) {
  const dir = path.join(CONTENT, '03_步骤元数据', kind);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.yaml')).sort()) {
    const abs = path.join(dir, f);
    scanned.files++;
    let doc = null;
    try { doc = yaml.load(fs.readFileSync(abs, 'utf8')); } catch { continue; }
    for (const t of collectPaths(doc, allowed, [], undefined, [])) {
      scanned.texts++;
      for (const h of scanText(t.value)) {
        violations.push({
          kind, file: `${kind}/${f}`, path: t.path, ruleId: h.ruleId, desc: h.desc,
          match: h.match, value: t.value
        });
      }
    }
  }
}

/* ---------------- 2. 交付面与「真实变换」映射 ---------------- */
/* 交付面来自 server/index.js 与 server/chapter-plan.js 的实际组装代码。 */
const DELIVERY = {
  'proof-ir': [
    { re: /^theorems\[\d+\]\.statement$/,      delivered: true, transform: s => learnerText(s),    where: '/api/view/chapters/:key · viewEntry.statement' },
    { re: /^theorems\[\d+\]\.name$/,           delivered: true, transform: s => s,                 where: '/api/view/outline · entries[].name' },
    { re: /^theorems\[\d+\]\.source$/,         delivered: true, transform: s => s,                 where: '/api/view/chapters/:key · viewEntry.source' },
    { re: /^theorems\[\d+\]\.layers\.L3$/,     delivered: true, transform: s => learnerProse(s),   where: '/api/quiz/:stepId · taskText' },
    { re: /^theorems\[\d+\]\.layers\.L[124]$/, delivered: false, transform: null,               where: '定理级 layers.L1/L2/L4 未被任何接口下发' },
    { re: /^theorems\[\d+\]\.exit_check\.L1$/, delivered: true, transform: s => stripLibNames(s), where: '/api/view/chapters/:key · viewEntry.goal' },
    { re: /^theorems\[\d+\]\.exit_check\.L[234]$/, delivered: false, transform: null,           where: 'exit_check.L2/L3/L4 未被任何接口下发' },
    { re: /^theorems\[\d+\]\.layers_legend\./, delivered: false, transform: null,               where: '章级 layers_legend 未被任何接口下发' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.intent$/,             delivered: true, transform: s => stripLibNames(s), where: '/api/view/chapters/:key · tasks[].intent' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.hints\[\d+\]$/,       delivered: true, transform: s => stripLibNames(s), where: '/api/view/chapters/:key · tasks[].hints[]' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.distractors\[\d+\]$/, delivered: true, transform: s => stripLibNames(s), where: '/api/view/chapters/:key · tasks[].distractors[]' },
    { re: /^theorems\[\d+\]\.steps\[\d+\]\.layers\.L[1-4]$/,     delivered: true, transform: s => stripLibNames(s), where: '/api/view/chapters/:key · tasks[].layers' }
  ],
  'quiz-bank': [
    { re: /^steps\[\d+\]\.title$/,                        delivered: true, transform: s => learnerProse(s), where: '/api/quiz/:stepId · title' },
    { re: /^steps\[\d+\]\.holes\[\d+\]\.prompt$/,          delivered: true, transform: s => learnerProse(s), where: '/api/quiz/:stepId · holes[].prompt' },
    { re: /^steps\[\d+\]\.blanks\[\d+\]\.prompt$/,         delivered: true, transform: s => learnerProse(s), where: '/api/quiz/:stepId · blanks[].prompt' },
    { re: /^steps\[\d+\]\.reference\.walkthrough\[\d+\]$/, delivered: true, transform: s => learnerProse(s), where: '/api/quiz/:stepId/reveal · reference.walkthrough[]' }
  ],
  'chapter-tasks': [
    { re: /^title$/,                    delivered: true, transform: s => s, where: '/api/view/chapter-plan · title' },
    { re: /^studyTask\.title$/,         delivered: true, transform: s => s, where: '/api/view/chapter-plan · studyTask.title' },
    { re: /^studyTask\.summary$/,       delivered: true, transform: s => s, where: '/api/view/chapter-plan · studyTask.summary' },
    { re: /^proofTasks\[\d+\]\.title$/, delivered: true, transform: s => s, where: '/api/view/chapter-plan · proofTasks[].title' }
  ]
};
function deliveryOf(kind, p) {
  for (const d of (DELIVERY[kind] || [])) if (d.re.test(p)) return d;
  return { delivered: false, transform: null, where: '未匹配已知下发面' };
}

/* ---------------- 3. 判卷答案索引（用于「属答案本身不可消」的判定） ----------------
 * 判卷用服务端内存中的**原始答案**比对（server/verify-engine.js checkFills），
 * 因此答案侧出现「库名.符号」时，任何脱敏都会改坏判卷基准。 */
const LIBQ = /\b(?:ComplexToolkit|Mathlib)\.[A-Za-z_][A-Za-z0-9_']*/g;
const gradedByStep = new Map();     // stepId -> { file, answers: [string], symbols: [string] }
const irStepOwner = new Map();      // stepId -> { file, theoremIndex, stepIndex }
const irTheoremSteps = new Map();   // `${file}#${theoremIndex}` -> [stepId]
for (const f of fs.readdirSync(IR_DIR).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = yaml.load(fs.readFileSync(path.join(IR_DIR, f), 'utf8'));
  (doc.theorems || []).forEach((t, ti) => {
    const ids = [];
    (t.steps || []).forEach((s, si) => { ids.push(s.id); irStepOwner.set(s.id, { file: f, theoremIndex: ti, stepIndex: si }); });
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

/** 某条违规归属的「题目步」集合 */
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

/* ---------------- 4. 处置结论 ---------------- */
/** 命中串的类别（便于报告归类，不影响判定） */
function tokenClass(ruleId, match) {
  if (ruleId === 'P01') return '内部步骤标识';
  if (ruleId === 'P02') return '文件名/目录名';
  if (ruleId === 'P03') {
    if (/^(Mathlib|ComplexToolkit)$/.test(match)) return '库名';
    if (match === '.lean') return 'Lean 文件后缀';
    if (match === 'Chapters/') return 'Lean 目录';
    if (match === 'sorry') return 'Lean 占位符';
    return 'Lean 工具链';
  }
  if (ruleId === 'P05') return '内部字段名';
  if (ruleId === 'P08') return '内容组织实现术语';
  if (ruleId === 'P09') return '占位/过程性文字';
  return `规则 ${ruleId}`;
}

for (const v of violations) {
  const d = deliveryOf(v.kind, v.path);
  v.delivery = d.delivered;
  v.deliveryWhere = d.where;
  v.afterDeliveryHits = [];
  if (d.delivered && d.transform) v.afterDeliveryHits = scanText(d.transform(v.value), v.ruleId).map(h => h.match);

  /* 该字段原文里出现的「库名.符号」 */
  const symbolsInValue = [...new Set(String(v.value).match(LIBQ) || [])];
  v.symbolsInValue = symbolsInValue;

  /* 归属题目步的判卷答案里是否含同样的符号 */
  const owners = ownerSteps(v);
  const answerOwners = [];
  for (const sid of owners) {
    const g = gradedByStep.get(sid);
    if (!g) continue;
    for (const sym of symbolsInValue) {
      if (g.symbols.includes(sym)) answerOwners.push({ stepId: sid, symbol: sym, file: g.file });
    }
  }
  v.answerOwners = answerOwners;
  v.tokenClass = tokenClass(v.ruleId, v.match);

  if (answerOwners.length) {
    v.disposition = '属答案本身不可消';
    v.reason = `命中串所在文本含「${answerOwners[0].symbol}」，它是 ${answerOwners[0].stepId} 的判卷答案组成部分 —— 脱敏即改坏判卷基准，须走「答案侧库名白名单」口径`;
  } else if (d.delivered && v.afterDeliveryHits.length === 0) {
    v.disposition = '下发层可消';
    v.reason = `交付面 ${d.where} 的真实变换后，同一规则不再命中`;
  } else if (d.delivered) {
    v.disposition = '内容改';
    v.reason = `交付面 ${d.where} 的真实变换未覆盖该命中（残留：${v.afterDeliveryHits.join('、')}）`;
  } else {
    v.disposition = '内容改';
    v.reason = `字段未下发（${d.where}），交付层无从消解；门禁仍会报红`;
  }
}

/* ---------------- 5. 与门禁实际输出比对（口径忠实性） ----------------
 * round-06（REL-6 翻转先例，仿 candidate-gate/level-fills）：内容层清理已收口
 * （ADJ-C1-ANS/ADJ-C2-03：verify-purity 的 EXEMPT_FACES 答案面豁免生效），
 * 门禁常态从「红（188 处）」翻转为「绿（0 违规 + 豁免 N 处）」。本脚本复刻扫描
 * 不实现豁免维度 ⇒ 复刻命中 = 应被豁免的答案面集合；与门禁的一致性判据随之翻转：
 *   · 绿：复刻命中数 == 门禁「答案面豁免命中」计数，且全部定级为「属答案本身不可消」；
 *   · 红（回归哨兵）：门禁报红时复刻清单必须与门禁输出多重集全等（原断言语义保留）。 */
const gatePath = path.join(LANE_ROOT, 'tools', 'verify-purity.mjs');
const gate = spawnSync(process.execPath, [gatePath], {
  cwd: LANE_ROOT, env: { ...process.env, C5_CONTENT_DIR: CONTENT }, encoding: 'utf8'
});
const gateOut = `${String(gate.stdout || '')}\n${String(gate.stderr || '')}`;
const gateLines = gateOut.split(/\r?\n/);
const gateFailHead = gateLines.find(l => l.includes('内部术语泄漏')) || '';
const gatePassHead = gateLines.find(l => l.includes('零违规')) || '';
const gateCount = Number((gateFailHead.match(/检出\s*(\d+)\s*处/) || [])[1] || -1);
const gateExempt = Number((gatePassHead.match(/答案面豁免命中\s*(\d+)\s*处/) || [])[1] || -1);
const gateGreen = gate.status === 0;
const gateHits = [];
for (const l of gateLines) {
  const m = /^\s+-\s+(.+?):(\d+)\s+\[(P\d+)\s+([^\]]*)\]\s+→\s+(.*)$/.exec(l);
  if (!m) continue;
  let file = m[1].replace(/\\/g, '/');
  const i = file.indexOf('Channal_3_Content/');
  if (i >= 0) file = file.slice(i + 'Channal_3_Content/'.length);
  file = file.replace(/^03_步骤元数据\//, '');   /* → quiz-bank/Ch05.yaml，与本脚本同键 */
  gateHits.push({ file, ruleId: m[3], match: m[5].trim() });
}
const keyOf = v => `${v.file} ${v.ruleId} ${v.match}`;
const countMap = arr => { const m = new Map(); for (const x of arr) m.set(keyOf(x), (m.get(keyOf(x)) || 0) + 1); return m; };
const mine = countMap(violations), theirs = countMap(gateHits);
const diffList = [];
for (const k of new Set([...mine.keys(), ...theirs.keys()])) {
  const a = mine.get(k) || 0, b = theirs.get(k) || 0;
  if (a !== b) diffList.push({ key: k, mine: a, gate: b });
}

/* ---------------- 6. 统计 ---------------- */
const byRule = {}, byDisposition = {}, byFile = {}, byPath = {};
for (const v of violations) {
  byRule[v.ruleId] = (byRule[v.ruleId] || 0) + 1;
  byDisposition[v.disposition] = (byDisposition[v.disposition] || 0) + 1;
  byFile[v.file] = (byFile[v.file] || 0) + 1;
  byPath[`${v.kind}/${v.path}`] = (byPath[`${v.kind}/${v.path}`] || 0) + 1;
}
/* 每条违规的「可定位四元组」抽样（报告用） */
const sample = violations.slice(0, 40).map(v => ({
  file: v.file, path: v.path, ruleId: v.ruleId, match: v.match, disposition: v.disposition
}));

dumpEvidence('purity-violations.json', {
  gate: { exitCode: gate.status, green: gateGreen, failHead: gateFailHead.trim(), passHead: gatePassHead.trim(),
          count: gateCount, exempt: gateExempt, parsedHits: gateHits.length },
  fidelity: { diffList, scanned },
  totals: { violations: violations.length, byRule, byDisposition, byFile, byPath },
  violations, sample
});

/* ---------------- 断言 ---------------- */
A.ok('净化门禁当前为绿（退出码 0、内容源零违规——ADJ-C1-ANS/ADJ-C2-03 答案面豁免后内容层清理收口；门禁回红即内容回归，本断言立即转红）',
  gateGreen, `门禁退出码 ${gate.status}，检出 ${gateCount} 处`);
A.ok('本脚本复刻扫描与门禁口径对齐：复刻命中恰为「答案面豁免」集合（条数与门禁豁免计数一致，且全部属答案本身不可消——任何非答案面违规复现即此断言红）',
  gateGreen && gateExempt >= 0 && violations.length === gateExempt
    && violations.every(v => v.disposition === '属答案本身不可消'),
  `门禁豁免 ${gateExempt} 处 / 本脚本复刻 ${violations.length} 处；非答案面结论 ${violations.filter(v => v.disposition !== '属答案本身不可消').length} 条`);
A.ok('每条违规都有可定位信息（文件 + 字段路径 + 命中串 + 规则号）',
  violations.every(v => v.file && v.path && v.match && /^P\d{2}$/.test(v.ruleId)),
  `缺项 ${violations.filter(v => !(v.file && v.path && v.match && /^P\d{2}$/.test(v.ruleId))).length} 条`);
A.ok('每条违规都有处置结论（内容改 / 下发层可消 / 属答案本身不可消）',
  violations.every(v => ['内容改', '下发层可消', '属答案本身不可消'].includes(v.disposition)),
  `非法结论 ${violations.filter(v => !['内容改', '下发层可消', '属答案本身不可消'].includes(v.disposition)).length} 条`);
A.ok('处置结论与真实下发变换自洽（下发层可消者，变换后必须不再命中）',
  violations.filter(v => v.disposition === '下发层可消').every(v => v.afterDeliveryHits.length === 0),
  `矛盾 ${violations.filter(v => v.disposition === '下发层可消' && v.afterDeliveryHits.length).length} 条`);
A.ok('「属答案本身不可消」的每条都能指出具体题目的判卷答案出处',
  violations.filter(v => v.disposition === '属答案本身不可消').every(v => v.answerOwners.length > 0),
  `缺出处 ${violations.filter(v => v.disposition === '属答案本身不可消' && !v.answerOwners.length).length} 条`);
A.ok('门禁与复刻清单一致性哨兵：门禁报红时复刻必须与之多重集全等且全部完成定级（门禁为绿时以豁免计数口径核验，无「未定级」残留）',
  (gateGreen
    ? (gateExempt >= 0 && violations.length === gateExempt && violations.every(v => !!v.disposition))
    : (diffList.length === 0 && gateHits.length === violations.length && violations.length === gateCount
       && violations.every(v => !!v.disposition))),
  gateGreen
    ? `豁免 ${gateExempt} / 已定级 ${violations.length}`
    : `门禁 ${gateHits.length} 条 / 本脚本 ${violations.length} 条，差异 ${diffList.length} 项`);

console.log(`[purity-violations] 门禁为绿（exit 0，豁免 ${gateExempt} 处）；本脚本复刻答案面 ${violations.length} 处`);
console.log(`[purity-violations] 规则分布：${JSON.stringify(byRule)}`);
console.log(`[purity-violations] 处置分布：${JSON.stringify(byDisposition)}`);
console.log(`[purity-violations] 证据：${path.join(EVIDENCE_DIR, 'purity-violations.json')}`);
A.finish();
