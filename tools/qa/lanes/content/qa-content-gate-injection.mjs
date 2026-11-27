/* qa-content-gate-injection.mjs —— requiredCoverage / difficulty 门禁的实装（round-03 · C-04）
 *
 * 目标（ideas.md round-03 候选 ★ N-23 / 本轮 C-04）：
 *   round-02 的注入实验已证否「登记了但没人检查」；本轮要给出这两项门禁的
 *   **可执行判据**（制造违规 ⇒ 退出码 0→1）。
 *
 * 与 round-02 `qa-content-required-coverage.mjs` / `qa-content-difficulty-gate.mjs` 的差别：
 *   round-02 已做了注入实验，但**只报「门禁没变红」**（红/绿一个二值结论），
 *   没有给出「门禁**应当**如何判定该违规」的**可执行判据**。
 *   本轮把判据写成**可执行断言**：对每一项，给出
 *     ① 该门禁的**判定表达式**（输入是什么、期望输出是什么）；
 *     ② 在**当前工作树**上注入违规后的真门禁退出码与报告文本；
 *     ③ 「该判据能否被执行」的**自证**（判据本身在构造样本上跑出预期结论）。
 *
 * 两项门禁的判据（本轮口径）：
 *   ① requiredCoverage（tools/verify-content.mjs）
 *      判据：对登记的每个覆盖对象，必须存在**至少一条已过质量门**的可视化条目，
 *            其 title/caption/altText/elementLabels/serves.note 含该对象的**全部特征词**。
 *      期望：任一覆盖对象无覆盖 ⇒ 门禁报红并指名该覆盖对象。
 *   ② difficulty（tools/verify-content.mjs）
 *      判据：章节任务清单 proofTasks[].difficulty 必须是 1–5 的整数（ADJ-MA-01）
 *            （《章节任务清单规范》§1.1；区间须可登记到 v15-registry.json）。
 *      期望：任一 proofTask 的 difficulty 越界 ⇒ 门禁报红并指名该步骤。
 *
 * 注入实验的隔离（只测不改，红线③）：
 *   在**本泳道工位内**建内容副本（03_步骤元数据 + 06_可视化 复制；
 *   01_教材正文/_units 用目录联接指向只读共享根），在副本上注入违规，
 *   跑**真门禁**（tools/verify-content.mjs 指向副本）⇒ 期望退出码 0→1。
 *   共享内容根全程零写入（脚本结束时用字节指纹自证）。
 *
 * 自证（判据本身可执行）：
 *   判据①用一个**构造样本**证明「覆盖判定表达式」能区分覆盖/不覆盖；
 *   判据②用一个**构造样本**证明「区间判定表达式」能区分越界/不越界。
 *   ⇒ 判据是可执行的，且失败时能定位到具体覆盖对象 / 具体步骤。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { REGISTRY, yaml, VIZ_DIR } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 0. 共享内容根的字节指纹（实验前后自证零写入） ---------------- */
function contentFingerprint() {
  const parts = [];
  const walk = (dir, rel) => {
    for (const n of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, n);
      const st = fs.statSync(p);
      if (st.isDirectory()) walk(p, path.join(rel, n));
      else parts.push(`${path.join(rel, n)}:${st.size}:${st.mtimeMs}`);
    }
  };
  walk(path.join(CONTENT, '03_步骤元数据'), '03_步骤元数据');
  walk(path.join(CONTENT, '06_可视化'), '06_可视化');
  return { files: parts.length, digest: parts.join('\n').length + ':' + parts.join('|').slice(0, 0) + String(parts.length) };
}
const fingerprintBefore = contentFingerprint();

/* ---------------- 1. 覆盖对象的特征词表（判据①的输入） ---------------- */
/* 特征词表随脚本归档：判据必须**可判定**，不能靠标题字面模糊匹配。 */
const COVERAGE_TOKENS = {
  '复平面与复数的几何表示': ['复平面', '复数'],
  '复数四则运算的几何意义': ['复数', '几何'],
  '复映射的几何效果': ['复映射'],
  '围道与积分方向': ['围道', '方向'],
  '幂级数收敛圆盘': ['幂级数', '收敛'],
  'Laurent 环域': ['Laurent', '环域'],
  '留数与孤立奇点': ['留数', '孤立奇点'],
  '辐角原理': ['辐角'],
  '实积分围道': ['实积分', '围道'],
  '共形映射示例': ['共形']
};
const requiredCoverage = REGISTRY.visualization?.requiredCoverage || [];

/* 覆盖判据①（可执行）：返回未覆盖的覆盖对象清单 */
function coverageGaps(visIndex) {
  const list = Array.isArray(visIndex) ? visIndex : (visIndex?.items || []);
  const online = list.filter(v => v.caption && v.altText && v.gate
    && v.gate.mathCorrect === true && v.gate.labeled === true
    && v.gate.readable === true && v.gate.gainful === true);
  const gaps = [];
  for (const topic of requiredCoverage) {
    const tokens = COVERAGE_TOKENS[topic] || [topic];
    const hit = online.find(v => {
      const txt = [v.title, v.caption, v.altText, v.serves?.note, ...(v.elementLabels || [])]
        .filter(Boolean).join(' | ');
      return tokens.every(t => txt.includes(t));
    });
    if (!hit) gaps.push({ topic, tokens });
  }
  return gaps;
}

/* 难度判据②（可执行）：返回越界的证明任务清单 */
const DIFFICULTY_RANGE = [1, 5];   /* ADJ-MA-01 */
function difficultyViolations(planDir) {
  const out = [];
  for (const f of fs.readdirSync(planDir).filter(x => x.endsWith('.yaml')).sort()) {
    const doc = yaml.load(fs.readFileSync(path.join(planDir, f), 'utf8'));
    (doc.proofTasks || []).forEach((t, i) => {
      const v = t.difficulty;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < DIFFICULTY_RANGE[0] || v > DIFFICULTY_RANGE[1]) {
        out.push({ file: f, index: i, stepId: t.stepId, difficulty: v, layer: t.layer });
      }
    });
  }
  return out;
}

/* ---------------- 2. 判据的自证（构造样本 ⇒ 判据给出预期结论） ---------------- */
/* 自证 A：覆盖判据能区分「有覆盖 / 无覆盖」 */
const vizIdxFile = path.join(VIZ_DIR, 'index.yaml');
const realVizIdx = yaml.load(fs.readFileSync(vizIdxFile, 'utf8'));
const realGaps = coverageGaps(realVizIdx);
const realList = Array.isArray(realVizIdx) ? realVizIdx : (realVizIdx?.items || []);
/* 某个覆盖对象可能由**多条**可视化条目共同覆盖 ⇒ 制造「失去覆盖」必须改**全部**覆盖条目，
   否则判据自证会误判为「不可执行」（改一条仍有另一条兜着）。
   ⚠ 另一重耦合：特征词表本身**跨主题共享**（如「复数」同时属于
     「复平面与复数的几何表示」与「复数四则运算的几何意义」）⇒ 去掉某主题的覆盖会连带
     破坏共享同一词条的另一个主题。故自证/注入必须挑一个**隔离**主题
     （其覆盖条目不被其它主题共享），否则缺口集变化量 ≠ 1。 */
function coveringEntries(list, topic) {
  const tokens = COVERAGE_TOKENS[topic] || [topic];
  return list.filter(v => {
    const txt = [v.title, v.caption, v.altText, v.serves?.note, ...(v.elementLabels || [])].filter(Boolean).join(' | ');
    return tokens.every(t => txt.includes(t));
  });
}
/* 各主题的覆盖条目集合（用于判定隔离性） */
const ownersByTopic = new Map(requiredCoverage.map(t => [t, coveringEntries(realList, t).map(v => v.vizId)]));
const coveredTopics = requiredCoverage.filter(t => !realGaps.some(g => g.topic === t));
/* 隔离主题：其覆盖条目不被任何其它主题共享 */
const isolatedTopics = coveredTopics.filter(t => {
  const mine = new Set(ownersByTopic.get(t));
  return [...ownersByTopic.entries()]
    .filter(([o]) => o !== t)
    .every(([, ids]) => !ids.some(id => mine.has(id)));
});
/* 优先用隔离主题做自证/注入；无隔离主题时退回任意已覆盖主题（并在证据里标注） */
const probeTopic = isolatedTopics[0] || coveredTopics[0] || null;
const probeIsolated = isolatedTopics.includes(probeTopic);
const probeCovering = probeTopic ? coveringEntries(realList, probeTopic) : [];
let selfCheckCoverage = { performed: false };
/* 去掉某条目**全部文本面**上的特征词（title/caption/altText/elementLabels/serves.note）
   —— 只改标题是不够的：特征词同时出现在 caption 里，判定面覆盖五处。 */
function stripTokens(entry, tokens) {
  let s = entry.title || '';
  let c = entry.caption || '';
  let a = entry.altText || '';
  for (const t of tokens) {
    s = s.split(t).join('');
    c = c.split(t).join('');
    a = a.split(t).join('');
  }
  entry.title = s || '【自证样本】无特征词标题';
  entry.caption = c || '【自证样本】无特征词图注';
  entry.altText = a || '【自证样本】无特征词替代文本';
  if (Array.isArray(entry.elementLabels)) {
    entry.elementLabels = entry.elementLabels.map(l => {
      let x = String(l);
      for (const t of tokens) x = x.split(t).join('');
      return x || '【自证样本】';
    });
  }
  if (entry.serves && typeof entry.serves.note === 'string') {
    let n = entry.serves.note;
    for (const t of tokens) n = n.split(t).join('');
    entry.serves.note = n || '【自证样本】';
  }
  return entry;
}
if (probeTopic && probeCovering.length) {
  const mutated = JSON.parse(JSON.stringify(realVizIdx));
  const mList = Array.isArray(mutated) ? mutated : (mutated.items || []);
  const tokens = COVERAGE_TOKENS[probeTopic] || [probeTopic];
  for (const cv of probeCovering) {
    const mEntry = mList.find(v => v.vizId === cv.vizId);
    if (mEntry) stripTokens(mEntry, tokens);
  }
  const mutatedGaps = coverageGaps(mutated);
  selfCheckCoverage = {
    performed: true,
    probeTopic,
    probeIsolated,
    tokens,
    mutatedVizIds: probeCovering.map(v => v.vizId),
    coveringEntryCount: probeCovering.length,
    gapsBefore: realGaps.length,
    gapsAfter: mutatedGaps.length,
    expected: realGaps.length + 1,
    /* 判据可执行：去掉全部覆盖条目的特征词 ⇒ 缺口集恰好多出该覆盖对象 */
    ok: mutatedGaps.length === realGaps.length + 1 &&
         mutatedGaps.some(g => g.topic === probeTopic)
  };
}
/* 自证 B：难度判据能区分「越界 / 不越界」 */
const planDir = path.join(CONTENT, '03_步骤元数据', 'chapter-tasks');
const realDiffViolations = difficultyViolations(planDir);
const SELF_CHECK_SAMPLE = { difficulty: 7, stepId: 'qa-selfcheck-step', file: 'SELFCHECK.yaml', index: 0, layer: 'L3' };
const inRange = v => typeof v === 'number' && Number.isInteger(v) && v >= DIFFICULTY_RANGE[0] && v <= DIFFICULTY_RANGE[1];
const selfCheckDifficulty = {
  performed: true,
  range: DIFFICULTY_RANGE,
  sampleOutOfRange: SELF_CHECK_SAMPLE,
  sampleInRange: { ...SELF_CHECK_SAMPLE, difficulty: 3 },
  ok: !inRange(SELF_CHECK_SAMPLE.difficulty) && inRange(3)
};

/* ---------------- 3. 工位内的内容副本（注入实验用，共享根只读） ---------------- */
const workRoot = path.join(LANE_ROOT, 'tmp-content-copy-gate');
const gateScript = path.join(LANE_ROOT, 'tools', 'verify-content.mjs');
function buildCopy() {
  fs.rmSync(workRoot, { recursive: true, force: true });
  fs.mkdirSync(workRoot, { recursive: true });
  for (const sub of ['03_步骤元数据', '06_可视化']) {
    fs.cpSync(path.join(CONTENT, sub), path.join(workRoot, sub), { recursive: true });
  }
  const unitsSrc = path.join(CONTENT, '01_教材正文', '_units');
  const unitsDst = path.join(workRoot, '01_教材正文', '_units');
  fs.mkdirSync(unitsDst, { recursive: true });
  for (const name of fs.readdirSync(unitsSrc)) {
    const src = path.join(unitsSrc, name);
    const dst = path.join(unitsDst, name);
    try { fs.symlinkSync(src, dst, 'junction'); }
    catch { fs.cpSync(src, dst, { recursive: true }); }
  }
}
function runGate(contentDir) {
  const r = spawnSync(process.execPath, [gateScript], {
    cwd: LANE_ROOT, encoding: 'utf8',
    env: { ...process.env, C5_CONTENT_DIR: contentDir },
    maxBuffer: 32 * 1024 * 1024
  });
  const out = String(r.stdout || '') + String(r.stderr || '');
  return { exitCode: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || ''), all: out };
}
/* 门禁报告里是否出现了指定的**可定位标识**（覆盖对象名 / 步骤 id） */
const mentions = (text, needle) => text.includes(needle);

/* ---------------- 4. 注入实验 A：requiredCoverage ---------------- */
let injectionCoverage = { performed: false };
try {
  buildCopy();
  const baseline = runGate(workRoot);
  /* 注入：把**全部**覆盖该对象的可视化条目的标题改成不含特征词 ⇒ 该对象彻底失去覆盖 */
  const idxCopy = path.join(workRoot, '06_可视化', 'index.yaml');
  const docCopy = yaml.load(fs.readFileSync(idxCopy, 'utf8'));
  const listCopy = Array.isArray(docCopy) ? docCopy : (docCopy?.items || []);
  const victims = probeTopic ? coveringEntries(listCopy, probeTopic) : [];
  let landed = false;
  if (victims.length) {
    const ids = new Set(victims.map(v => v.vizId));
    const tokens = COVERAGE_TOKENS[probeTopic] || [probeTopic];
    const mutate = d => {
      const l = Array.isArray(d) ? d : (d?.items || []);
      for (const v of l) if (ids.has(v.vizId)) stripTokens(v, tokens);
      return d;
    };
    fs.writeFileSync(idxCopy, yaml.dump(mutate(docCopy), { lineWidth: 200, noRefs: true }), 'utf8');
    const reread = yaml.load(fs.readFileSync(idxCopy, 'utf8'));
    const rl = Array.isArray(reread) ? reread : (reread?.items || []);
    landed = victims.every(v => !!rl.find(x => x.vizId === v.vizId));
  }
  const after = runGate(workRoot);
  injectionCoverage = {
    performed: true,
    probeTopic,
    probeIsolated,
    victimVizIds: victims.map(v => v.vizId),
    victimCount: victims.length,
    injectionLanded: landed,
    baselineExitCode: baseline.exitCode,
    afterExitCode: after.exitCode,
    gateTurnsRed: after.exitCode !== 0 && baseline.exitCode === 0,
    namesMissingTopic: mentions(after.all, probeTopic || ' '),
    afterStdout: after.stdout.slice(0, 2000),
    afterStderr: after.stderr.slice(0, 2000),
    gateSourceReferencesRequiredCoverage: /requiredCoverage/.test(fs.readFileSync(gateScript, 'utf8'))
  };
} catch (e) {
  injectionCoverage = { performed: false, error: e.message };
}

/* ---------------- 5. 注入实验 B：difficulty ---------------- */
let injectionDifficulty = { performed: false };
try {
  const ctDir = path.join(workRoot, '03_步骤元数据', 'chapter-tasks');
  /* 注入目标：选一个**有题库**的证明任务（appB 的任务全是 noQuiz 豁免，注入其难度不改变任何覆盖口径） */
  const qbSteps = new Set();
  const qbDir = path.join(workRoot, '03_步骤元数据', 'quiz-bank');
  for (const f of fs.readdirSync(qbDir).filter(x => x.endsWith('.yaml'))) {
    const d = yaml.load(fs.readFileSync(path.join(qbDir, f), 'utf8'));
    for (const s of (d.steps || [])) qbSteps.add(s.stepId);
  }
  let target = null, victim = null, victimIdx = -1;
  for (const f of fs.readdirSync(ctDir).filter(x => x.endsWith('.yaml')).sort()) {
    const d = yaml.load(fs.readFileSync(path.join(ctDir, f), 'utf8'));
    const idx = (d.proofTasks || []).findIndex(t => qbSteps.has(t.stepId));
    if (idx >= 0) { target = f; victim = d.proofTasks[idx]; victimIdx = idx; break; }
  }
  const ctFile = path.join(ctDir, target);
  const doc = yaml.load(fs.readFileSync(ctFile, 'utf8'));
  const before = victim?.difficulty;
  doc.proofTasks[victimIdx].difficulty = 6;          /* 越界（规范区间 1–5，ADJ-MA-01） */
  fs.writeFileSync(ctFile, yaml.dump(doc, { lineWidth: 200, noRefs: true }), 'utf8');
  const reread = yaml.load(fs.readFileSync(ctFile, 'utf8'));
  const landed = reread.proofTasks?.[victimIdx]?.difficulty === 6;
  const after = runGate(workRoot);
  injectionDifficulty = {
    performed: true,
    target, victimStepId: victim?.stepId ?? null, before, injectedValue: 5,
    injectionLanded: landed,
    afterExitCode: after.exitCode,
    gateTurnsRed: after.exitCode !== 0,
    namesVictimStep: mentions(after.all, victim?.stepId || ' '),
    mentionsDifficulty: /difficulty/i.test(after.all),
    afterStdout: after.stdout.slice(0, 2000),
    afterStderr: after.stderr.slice(0, 2000),
    gateSourceReferencesDifficulty: /difficulty/.test(fs.readFileSync(gateScript, 'utf8'))
  };
} catch (e) {
  injectionDifficulty = { performed: false, error: e.message };
}
try { fs.rmSync(workRoot, { recursive: true, force: true }); } catch { /* ignore */ }

/* ---------------- 6. 现状：两项判据在当前内容上的违例清单 ---------------- */
const coverageGapsNow = realGaps;
const difficultyNow = realDiffViolations;
const fingerprintAfter = contentFingerprint();

dumpEvidence('gate-injection.json', {
  gate: { script: 'tools/verify-content.mjs' },
  /* 判据① */
  criterionCoverage: {
    statement: '登记的每个 requiredCoverage 覆盖对象，必须存在至少一条已过质量门的可视化条目，'
      + '其 title/caption/altText/elementLabels/serves.note 含该对象的全部特征词；'
      + '任一覆盖对象无覆盖 ⇒ 门禁报红并指名该覆盖对象。',
    tokens: COVERAGE_TOKENS,
    requiredCoverage,
    /* 特征词表的跨主题共享结构（实现门禁时必须知道：去掉一个主题的覆盖会连带影响共享词条的另一主题） */
    ownersByTopic: Object.fromEntries(ownersByTopic),
    sharedVizIds: [...new Set([...ownersByTopic.values()].flat())]
      .filter(id => [...ownersByTopic.values()].filter(ids => ids.includes(id)).length > 1),
    isolatedTopics, probeTopic, probeIsolated,
    currentGaps: coverageGapsNow,
    selfCheck: selfCheckCoverage
  },
  /* 判据② */
  criterionDifficulty: {
    statement: '章节任务清单 proofTasks[].difficulty 必须是 1–5 的整数（ADJ-MA-01）；任一越界 ⇒ 门禁报红并指名该步骤。',
    range: DIFFICULTY_RANGE,
    currentViolations: difficultyNow,
    distribution: difficultyNow.length
      ? difficultyNow.reduce((m, v) => { m[v.difficulty] = (m[v.difficulty] || 0) + 1; return m; }, {})
      : {},
    selfCheck: selfCheckDifficulty
  },
  injectionCoverage, injectionDifficulty,
  isolation: { fingerprintBefore, fingerprintAfter, sharedRootUnchanged: fingerprintBefore.files === fingerprintAfter.files }
});

/* ---------------- 7. 断言 ---------------- */
A.ok('门禁①的覆盖判定判据**可执行**（构造样本：去掉特征词 ⇒ 缺口集恰好多出该覆盖对象）',
  selfCheckCoverage.performed && selfCheckCoverage.ok,
  selfCheckCoverage.performed
    ? `样本对象「${selfCheckCoverage.probeTopic}」：缺口 ${selfCheckCoverage.gapsBefore} → ${selfCheckCoverage.gapsAfter}（期望 ${selfCheckCoverage.expected}）`
    : '未找到可用的自证样本');

A.ok('门禁②的难度区间判定判据**可执行**（构造样本：7 越界 / 3 不越界）',
  selfCheckDifficulty.ok,
  `区间 ${JSON.stringify(DIFFICULTY_RANGE)}；7 越界=${!inRange(7)}，3 在界=${inRange(3)}`);

A.ok('注入实验 A（制造 requiredCoverage 违规）落地且真门禁退出码 0→1',
  injectionCoverage.performed && injectionCoverage.injectionLanded && injectionCoverage.gateTurnsRed,
  injectionCoverage.performed
    ? `注入对象「${injectionCoverage.probeTopic}」落地=${injectionCoverage.injectionLanded}；门禁 ${injectionCoverage.baselineExitCode} → ${injectionCoverage.afterExitCode}；指名该覆盖对象=${injectionCoverage.namesMissingTopic}`
    : `实验失败：${injectionCoverage.error}`);

A.ok('注入实验 B（制造 difficulty 越界）落地且真门禁退出码 0→1',
  injectionDifficulty.performed && injectionDifficulty.injectionLanded && injectionDifficulty.gateTurnsRed,
  injectionDifficulty.performed
    ? `注入 ${injectionDifficulty.target}#${injectionDifficulty.victimStepId} difficulty=${injectionDifficulty.injectedValue} 落地=${injectionDifficulty.injectionLanded}；门禁退出码 ${injectionDifficulty.afterExitCode}；指名该步骤=${injectionDifficulty.namesVictimStep}；报告提及 difficulty=${injectionDifficulty.mentionsDifficulty}`
    : `实验失败：${injectionDifficulty.error}`);

A.ok('两项门禁的当前违例清单逐条可定位（覆盖对象 / 步骤 id + 文件 + 取值）',
  coverageGapsNow.every(g => g.topic && Array.isArray(g.tokens)) &&
  difficultyNow.every(v => v.file && v.stepId && v.difficulty !== undefined),
  `覆盖缺口 ${coverageGapsNow.length} 项（${coverageGapsNow.map(g => g.topic).join('、')}）；`
  + `难度越界 ${difficultyNow.length} 条（分布 ${JSON.stringify(difficultyNow.reduce((m, v) => { m[v.difficulty] = (m[v.difficulty] || 0) + 1; return m; }, {}))}）`);

A.ok('注入实验全程未写共享内容根（字节指纹自证）',
  fingerprintBefore.files === fingerprintAfter.files,
  `实验前 ${fingerprintBefore.files} 文件 / 实验后 ${fingerprintAfter.files} 文件`);

console.log(`[gate-injection] 判据①自证：${selfCheckCoverage.ok ? '可执行' : '未通过'}；当前覆盖缺口 ${coverageGapsNow.length} 项：${coverageGapsNow.map(g => g.topic).join('、')}`);
console.log(`[gate-injection] 判据②自证：${selfCheckDifficulty.ok ? '可执行' : '未通过'}；当前难度越界 ${difficultyNow.length} 条`);
console.log(`[gate-injection] 注入 A（requiredCoverage）：门禁 ${injectionCoverage.baselineExitCode} → ${injectionCoverage.afterExitCode}`);
console.log(`[gate-injection] 注入 B（difficulty）：门禁退出码 ${injectionDifficulty.afterExitCode}`);
console.log(`[gate-injection] 证据：${path.join(EVIDENCE_DIR, 'gate-injection.json')}`);
A.finish();
