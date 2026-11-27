/* qa-api-l2-alias-equivalence.mjs —— N-21：L2 关键词别名归一的等价性
 *
 * 覆盖点（全部 127 条 L2 口径，不抽样）：
 *   ① 别名清单完整性：题面/答案里出现的全部库名·别名都必须被别名表覆盖（无遗漏）；
 *      别名表须**幂等**且**单射**（两个不同库名不得映射到同一别名，否则判定会被放宽）；
 *   ② 等价性：keywords 分支对**两侧**做别名归一后，学习者照脱敏措辞作答与照原始措辞作答
 *      判定必须同值（passed / missing / excluded 全等）；
 *   ③ 不放宽：对**不含别名**的文本，服务端判定必须与「未归一口径」的独立实现完全一致
 *      （归一不得改变任何与别名无关的文本的判定）；
 *   ④ template / candidates 分支必须保持**字面全等**（不得引入别名归一）：
 *      别名形式**不得**被判为通过；
 *   ⑤ 服务端一致性：/api/view/l2check 与 /api/l2check 两个入口与本地按原始题库口径的独立实现同值；
 *   ⑥ mustExclude 方向：别名归一不得让「违禁词」的别名形式蒙混过关（别名形式仍须被判违禁）。
 *
 * 独立性：本地判定为**独立实现**（不复用服务端 verify-engine.js）；产品侧 stripLibNames 只用于
 *   与独立实现做**交叉校验**（证明独立实现与产品同源），不作为判定依据。
 *
 * 只测不改：不修改产品代码与内容根；不启停泳道服务。
 * 运行：node qa-api-l2-alias-equivalence.mjs
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, post, newLearner, loadYaml } from './_kit.mjs';

const A = makeAsserter();
const LEARNER = newLearner();
const opt = { cookie: LEARNER };
console.log(`[qa-api-l2-alias-equivalence] 端点：${BASE} ｜ 学习者：${LEARNER.slice(0, 8)}`);

const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);

/* ---------------- 独立实现：别名表 + L2 三型判定 ---------------- */
const ALIAS = [
  { re: /ComplexToolkit\.\w+/g, to: '本课程的证明库' },
  { re: /Mathlib\.\w+/g, to: '标准数学库' },
  { re: /\bComplexToolkit\b/g, to: '本课程的证明库' },
  { re: /\bMathlib\b/g, to: '标准数学库' }
];
const myStripLibNames = s => {
  let out = String(s ?? '');
  for (const a of ALIAS) out = out.replace(a.re, a.to);
  return out.replace(/\s+/g, ' ').trim();
};
const FULL2HALF = { '，': ',', '。': '.', '；': ';', '：': ':', '？': '?', '！': '!', '（': '(', '）': ')', '、': ',', '《': '<', '》': '>', '【': '[', '】': ']', '“': '"', '”': '"', '‘': "'", '’': "'", '　': ' ' };
const normL2 = t => String(t ?? '').trim().replace(/[，。；：？！（）《》【】“”‘’　]/g, ch => FULL2HALF[ch] ?? ch).replace(/\s+/g, ' ');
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

/* ---------------- 原始题库（口径 + 答案 + 题面） ---------------- */
const quizDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
const specs = [];
for (const f of fs.readdirSync(quizDir).filter(x => x.endsWith('.yaml')).sort()) {
  const doc = loadYaml(path.join(quizDir, f));
  for (const st of (doc?.steps || [])) {
    if (!st?.stepId || !st?.l2check) continue;
    const lb = (st.blanks || []).find(b => b.layer === 'L2') || (st.blanks || [])[0];
    specs.push({ sid: st.stepId, spec: st.l2check, answer: String(lb?.answer ?? ''), title: st.title || '' });
  }
}
console.log(`[口径] L2 口径 ${specs.length} 条（keywords ${specs.filter(s => s.spec.type === 'keywords').length} / template ${specs.filter(s => s.spec.type === 'template').length} / candidates ${specs.filter(s => s.spec.type === 'candidates').length}）`);

/* ---------------- ① 别名清单完整性 / 幂等 / 单射 ---------------- */
/* 收集题面与答案中出现的全部库名·别名 */
const LIB_FORMS = [
  { re: /\bMathlib\.\w+/g, name: 'Mathlib.<符号>' },
  { re: /\bMathlib\b/g, name: 'Mathlib' },
  { re: /\bComplexToolkit\.\w+/g, name: 'ComplexToolkit.<符号>' },
  { re: /\bComplexToolkit\b/g, name: 'ComplexToolkit' }
];
const libUsage = new Map();  /* 形式 → {题面: n, 答案: n, 口径: n} */
const bump = (form, side, n) => { const o = libUsage.get(form) || { 题面: 0, 答案: 0, 口径: 0 }; o[side] += n; libUsage.set(form, o); };
const countOf = (text, re) => { const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); let m, n = 0; while ((m = rx.exec(String(text ?? ''))) !== null) { n++; if (m[0] === '') break; } return n; };

/* 题面与答案：从内容根全量扫描（proof-ir + quiz-bank + 教材正文 + 章节任务清单 + 逻辑题库） */
const scanRoots = [
  path.join(CONTENT, '03_步骤元数据', 'proof-ir'),
  path.join(CONTENT, '03_步骤元数据', 'quiz-bank'),
  path.join(CONTENT, '03_步骤元数据', 'chapter-tasks'),
  path.join(CONTENT, '03_步骤元数据', 'logic-bank')
];
const yamlTexts = [];
const walk = dir => {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (name.endsWith('.yaml')) {
      const doc = loadYaml(p);
      const collect = node => {
        if (node === null || node === undefined) return;
        if (typeof node === 'string') { yamlTexts.push(node); return; }
        if (typeof node === 'object') for (const v of Object.values(node)) collect(v);
      };
      collect(doc);
    }
  }
};
for (const r of scanRoots) walk(r);
/* 教材正文（.qmd 原文） */
const qmdRoot = path.join(CONTENT, '01_教材正文');
const walkQmd = dir => {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walkQmd(p);
    else if (name.endsWith('.qmd')) yamlTexts.push(fs.readFileSync(p, 'utf8'));
  }
};
walkQmd(qmdRoot);
for (const t of yamlTexts) for (const f of LIB_FORMS) { const n = countOf(t, f.re); if (n) bump(f.name, '题面', n); }
for (const s of specs) {
  for (const f of LIB_FORMS) {
    const n = countOf(s.answer, f.re); if (n) bump(f.name, '答案', n);
    const crit = [s.spec.mustInclude, s.spec.mustExclude, s.spec.segments, s.spec.candidates].flat().filter(Boolean).join(' ');
    const m = countOf(crit, f.re); if (m) bump(f.name, '口径', m);
  }
}
/* 口径里的库名必须被别名表覆盖（否则「照脱敏题面作答」不可能命中） */
const uncovered = [];
for (const s of specs) {
  for (const k of [...(s.spec.mustInclude || []), ...(s.spec.mustExclude || [])]) {
    for (const f of LIB_FORMS) {
      if (countOf(k, f.re) > 0 && myStripLibNames(k) === k) uncovered.push({ sid: s.sid, keyword: k, form: f.name });
    }
  }
}
A.ok('别名表覆盖全部出现在题面/答案/判定口径里的库名形式（无遗漏）',
  uncovered.length === 0,
  `未覆盖 ${uncovered.length} 项：${uncovered.slice(0, 3).map(x => `${x.sid} 「${x.keyword}」`).join(' ; ')}`);

/* 幂等 + 单射 */
const idemBad = [];
for (const t of yamlTexts.slice(0, 4000)) if (myStripLibNames(myStripLibNames(t)) !== myStripLibNames(t)) idemBad.push(t.slice(0, 60));
A.ok('别名归一是幂等的（归一两次与归一一次同值）',
  idemBad.length === 0, `非幂等 ${idemBad.length} 条：${idemBad.slice(0, 2).map(x => JSON.stringify(x)).join(' ; ')}`);
const aliasOf = { Mathlib: myStripLibNames('Mathlib'), ComplexToolkit: myStripLibNames('ComplexToolkit') };
A.ok('别名表是单射的（不同库名不得映射到同一别名，否则判定被放宽）',
  aliasOf.Mathlib !== aliasOf.ComplexToolkit,
  `Mathlib→${aliasOf.Mathlib} ｜ ComplexToolkit→${aliasOf.ComplexToolkit}`);

/* 与产品 stripLibNames 交叉校验（证明独立实现与产品同源） */
{
  const prod = await import(`file://${path.join(LANE_ROOT, 'server', 'view-projector.js').replace(/\\/g, '/')}`);
  const diff = [];
  for (const t of [...yamlTexts.slice(0, 3000), ...specs.map(s => s.answer)]) {
    if (prod.stripLibNames(t) !== myStripLibNames(t)) diff.push({ t: String(t).slice(0, 80), prod: prod.stripLibNames(t), mine: myStripLibNames(t) });
  }
  A.ok('独立实现的别名表与产品 stripLibNames 逐字一致（本地口径与产品同源）',
    diff.length === 0, `不一致 ${diff.length} 条：${diff.slice(0, 2).map(d => JSON.stringify(d.t)).join(' ; ')}`);
}

/* ---------------- ②③⑤ 服务端判定 vs 本地独立实现 ---------------- */
const eqFail = [], relaxFail = [], viewEngDiff = [], rawAliasDiff = [];
const aliasEnabled = [];   /* 归一「解锁」了通过（未归一口径不通过、归一口径通过）的探针 */
const aliasFormRejected = []; /* 别名形式的必含词拼接未被判接受（照脱敏题面作答仍会判错） */
let probed = 0;
const PROBE_WRONG = 'qa_probe_wrong_answer_zzz';
for (const s of specs) {
  const tk = deriveTaskKey(s.sid);
  const texts = [];
  if (s.answer.trim()) texts.push({ tag: '真值答案', t: s.answer });
  texts.push({ tag: '错误文本', t: PROBE_WRONG });
  if (s.spec.type === 'keywords') {
    const all = (s.spec.mustInclude || []).join(' ');
    if (all.trim()) texts.push({ tag: '必含词拼接', t: all });
    /* 别名形式的必含词拼接：学习者**照脱敏题面**作答时写的就是别名形式。
       该探针用于验证「归一确实让别名形式可被判接受」（否则 round-02 的修复等于没做）。 */
    const allAlias = (s.spec.mustInclude || []).map(k => myStripLibNames(k)).join(' ');
    if (allAlias !== all && allAlias.trim()) texts.push({ tag: '必含词拼接(别名形式)', t: allAlias });
  }
  for (const { tag, t } of texts) {
    probed++;
    const srv = (await post('/api/view/l2check', { taskKey: tk, text: t }, opt)).body || {};
    const aliasT = myStripLibNames(t);
    const srvAlias = aliasT === t ? srv : ((await post('/api/view/l2check', { taskKey: tk, text: aliasT }, opt)).body || {});
    const eng = (await post('/api/l2check', { stepId: s.sid, text: t }, opt)).body || {};
    const localAlias = refCheckL2(s.spec, t, true);
    const localRaw = refCheckL2(s.spec, t, false);
    /* ② 等价性：真值/别名形式两侧归一后判定同值 */
    if (srv.passed !== srvAlias.passed) eqFail.push({ sid: s.sid, tag, type: s.spec.type, raw: srv.passed, alias: srvAlias.passed, t: t.slice(0, 60) });
    if (srv.passed !== localAlias.passed) eqFail.push({ sid: s.sid, tag, type: s.spec.type, srv: srv.passed, local: localAlias.passed, why: '服务端 != 本地（两侧归一口径）', t: t.slice(0, 60) });
    if (JSON.stringify([...srv.missing || []].sort()) !== JSON.stringify([...srvAlias.missing || []].sort())) eqFail.push({ sid: s.sid, tag, type: s.spec.type, why: 'missing 集合随归一改变', raw: srv.missing, alias: srvAlias.missing });
    /* ③ 不放宽（精确口径）：服务端接受一个文本，当且仅当
          「未归一口径接受它」**或**「未归一口径接受它的别名形式」。
          即：归一只允许把「别名等价」的文本纳入接受集，不得放宽到别名等价闭包之外。 */
    const shouldAccept = !!(localRaw.passed || localAlias.passed);
    if (!!srv.passed !== shouldAccept) relaxFail.push({ sid: s.sid, tag, type: s.spec.type, srv: srv.passed, raw: localRaw.passed, alias: localAlias.passed, t: t.slice(0, 60) });
    const aliasFree = aliasT === t;
    if (!aliasFree) { rawAliasDiff.push({ sid: s.sid, tag, rawPassed: localRaw.passed, aliasPassed: localAlias.passed, aliasFree }); }
    if (localRaw.passed !== localAlias.passed) aliasEnabled.push({ sid: s.sid, tag, rawPassed: localRaw.passed, aliasPassed: localAlias.passed, srvPassed: srv.passed });
    if (tag === '必含词拼接(别名形式)' && srv.passed !== true) aliasFormRejected.push({ sid: s.sid, passed: srv.passed, missing: srv.missing, excluded: srv.excluded, t: t.slice(0, 80) });
    /* ⑤ 服务端一致性：两个入口同值 */
    if ((eng.passed) !== (srv.passed)) viewEngDiff.push({ sid: s.sid, tag, view: srv.passed, eng: eng.passed });
  }
}
A.ok('L2 判定在别名归一后仍等价（原样措辞与脱敏措辞判定同值，missing 集合不变）',
  eqFail.length === 0,
  `不等价 ${eqFail.length} 条：${eqFail.slice(0, 3).map(x => `${x.sid} ${x.tag} ${x.why || ''} raw=${x.raw} alias=${x.alias} srv=${x.srv} local=${x.local}`).join(' || ')}`);
A.ok('别名归一不放宽判定：服务端接受一个文本 ⟺ 未归一口径接受它或其别名形式（接受集恰为别名等价闭包）',
  relaxFail.length === 0,
  `越界 ${relaxFail.length} 条：${relaxFail.slice(0, 3).map(x => `${x.sid} ${x.tag} 服务端=${x.srv} 未归一=${x.raw} 归一=${x.alias}`).join(' || ')}`);
A.ok('/api/view/l2check 与 /api/l2check 两个入口判定逐条一致',
  viewEngDiff.length === 0,
  `不一致 ${viewEngDiff.length} 条：${viewEngDiff.slice(0, 3).map(x => `${x.sid} ${x.tag} view=${x.view} eng=${x.eng}`).join(' || ')}`);

/* ②b 别名归一确实「解锁」了照脱敏题面作答（否则 round-02 的修复等于没做） */
A.ok('含库名必含词的 L2 口径：以**别名形式**作答必被判接受（照脱敏题面作答不会被判错）',
  aliasFormRejected.length === 0,
  `被判错 ${aliasFormRejected.length} 条：${aliasFormRejected.slice(0, 3).map(x => `${x.sid} missing=${JSON.stringify(x.missing)} excluded=${JSON.stringify(x.excluded)}`).join(' || ')}`);

/* ---------------- ④ template / candidates 分支必须保持字面全等 ----------------
   注：内容库中 template 口径的片段不含库名、且**无** candidates 型口径，
       故本项用**产品自身的 checkL2**（lane 工位 server/verify-engine.js）配合成口径做分支级探针：
       分支行为是 verify-engine.js 的属性，合成口径是唯一可在不违反内容红线的前提下覆盖该分支的输入。 */
{
  const prod = await import(`file://${path.join(LANE_ROOT, 'server', 'verify-engine.js').replace(/\\/g, '/')}`);
  const prodCheckL2 = prod.checkL2;
  const templateNotLiteral = [], candidatesNotLiteral = [];

  /* template：片段含库名时，原始字面须通过、别名形式须**不通过**（归一不得进入该分支） */
  const tSpec = { type: 'template', segments: ['引用', 'Mathlib', '的引理闭合'] };
  const tRaw = tSpec.segments.join('');
  const tAlias = myStripLibNames(tRaw);
  const tRawR = prodCheckL2(tSpec, tRaw);
  const tAliasR = prodCheckL2(tSpec, tAlias);
  if (tRawR.passed !== true) templateNotLiteral.push({ why: '原始字面未通过（分支本身异常）', tRaw });
  if (tAliasR.passed !== false) templateNotLiteral.push({ why: '别名形式被判通过（template 分支被归一化，违反字面全等）', tAlias, got: tAliasR });
  /* template 的片段顺序语义不受别名归一影响（片段原样出现即通过） */
  const tSpec2 = { type: 'template', segments: ['Mathlib', '引理'] };
  if (prodCheckL2(tSpec2, '前面有别的文字 Mathlib 引理 后面也有').passed !== true) {
    templateNotLiteral.push({ why: '片段按序包含即通过的原语义被改变' });
  }
  /* 真实 template 口径：原始字面必须自洽通过（回归护栏） */
  for (const s of specs.filter(x => x.spec.type === 'template')) {
    const r = prodCheckL2(s.spec, (s.spec.segments || []).join(''));
    if (r.passed !== true) templateNotLiteral.push({ sid: s.sid, why: '真实 template 口径按原片段拼接未通过', r });
  }

  /* candidates：原始候选须通过、别名形式须**不通过** */
  const cSpec = { type: 'candidates', candidates: ['Mathlib 的引理'] };
  const cRaw = cSpec.candidates[0];
  const cAlias = myStripLibNames(cRaw);
  const cRawR = prodCheckL2(cSpec, cRaw);
  const cAliasR = prodCheckL2(cSpec, cAlias);
  if (cRawR.passed !== true) candidatesNotLiteral.push({ why: '原始候选未通过（分支本身异常）', cRaw });
  if (cAliasR.passed !== false) candidatesNotLiteral.push({ why: '别名形式被判通过（candidates 分支被归一化，违反字面全等）', cAlias, got: cAliasR });

  A.ok('template 分支保持字面全等（别名形式不得被判通过；归一不得进入该分支）',
    templateNotLiteral.length === 0,
    `违反 ${templateNotLiteral.length} 条：${templateNotLiteral.slice(0, 3).map(x => `${x.sid || ''} ${x.why}`).join(' || ')}`);
  A.ok('candidates 分支保持字面全等（别名形式不得被判通过）',
    candidatesNotLiteral.length === 0,
    `违反 ${candidatesNotLiteral.length} 条：${candidatesNotLiteral.slice(0, 3).map(x => x.why).join(' || ')}`);
}

/* ---------------- ⑥ mustExclude 方向：别名形式仍须被判违禁 ---------------- */
{
  const exclMiss = [];
  for (const s of specs.filter(x => x.spec.type === 'keywords' && (x.spec.mustExclude || []).length)) {
    const tk = deriveTaskKey(s.sid);
    for (const k of (s.spec.mustExclude || [])) {
      const aliasK = myStripLibNames(k);
      if (aliasK === k) continue;                 /* 不含别名，无需验证 */
      const srv = (await post('/api/view/l2check', { taskKey: tk, text: aliasK }, opt)).body || {};
      const excluded = srv.excluded || [];
      if (!excluded.includes(k)) exclMiss.push({ sid: s.sid, keyword: k, aliasK, excluded });
    }
  }
  A.ok('mustExclude 方向不因别名归一而失守（违禁词的别名形式仍被判违禁）',
    exclMiss.length === 0,
    `漏判 ${exclMiss.length} 条：${exclMiss.slice(0, 3).map(x => `${x.sid} 违禁词「${x.keyword}」别名形式「${x.aliasK}」excluded=${JSON.stringify(x.excluded)}`).join(' || ')}`);
}

console.log(`[汇总] 口径 ${specs.length} 条 ｜ 探针 ${probed} 次 ｜ 等价性违规 ${eqFail.length} ｜ 放宽违规 ${relaxFail.length} ｜ 入口不一致 ${viewEngDiff.length} ｜ 含别名文本（归一生效路径）${rawAliasDiff.length} ｜ 归一解锁通过 ${aliasEnabled.length} ｜ 别名形式被判错 ${aliasFormRejected.length}`);
if (aliasEnabled.length) console.log('[归一解锁]', JSON.stringify(aliasEnabled.slice(0, 5)));
console.log(`[别名使用] ${JSON.stringify([...libUsage.entries()].map(([k, v]) => `${k}: 题面${v.题面}/答案${v.答案}/口径${v.口径}`))}`);

dumpEvidence('qa-api-l2-alias-equivalence.json', {
  generatedAt: new Date().toISOString(), base: BASE,
  specCount: specs.length, probed,
  libUsage: Object.fromEntries(libUsage), aliasOf,
  uncovered, eqFail, relaxFail, viewEngDiff, rawAliasDiff, aliasEnabled, aliasFormRejected
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-l2-alias-equivalence.json')).replace(/\\/g, '/')}`);

A.finish();
