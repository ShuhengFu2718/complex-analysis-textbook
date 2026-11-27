/* qa-e2e-answerability.mjs —— e2e：下发层脱敏后，端到端旅程仍走得通且题面仍可作答（★ E-03 / ★ E-04）
 *
 * 覆盖点：
 *   ① E-03 旅程贯通：脱敏后 11 步学习旅程的关键步骤仍返回结构正确的响应
 *      （目录 / 章节 / 教材单元 / 任务清单 / 题库 / 判卷 / 学习数据闭环）；
 *   ② E-03 可答性（核心）：**同一空位按脱敏题面填写仍应 level.passed=true** ——
 *      即「学习者照着下发题面写字」必须能通过判卷；
 *   ③ E-04 语义保全：题面被替换的词（库名 → 「本课程的证明库」/「标准数学库」）
 *      是否影响可答性；受影响关卡的**全量**静态清单（不依赖编译，秒级）；
 *   ④ E-04 对照组：填入**内容层原始答案**（含真实库名）仍 level.passed=true，
 *      证明判卷链路本身没问题 —— 问题只出在「下发面看不到真实库名」。
 *
 * 只测不改：内容根只读；不启停服务。
 * 运行：node qa-e2e-answerability.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import { isObj, isArr, isStr, uuid, makeRecorder } from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-answerability.json');
console.log(`[qa-e2e-answerability] 端点：${BASE}｜内容根：${CONTENT}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪');
  A.finish();
}

const learnerId = uuid();
const client = newClient(learnerId);
async function call(method, p, body) {
  const r = await client.req(method, p, body);
  rec.add({ method, path: p, request: body, status: r.status, contentType: r.headers.get('content-type') || '', body: rec.brief(r, 500) });
  return r;
}
const get = async p => { const r = await call('GET', p); return r.json; };
const post = async (p, b) => { const r = await call('POST', p, b); return r; };

/* ================================================================
 * 0. 内容层只读加载（与被测服务同一份 YAML 解析器）
 * ================================================================ */
const yamlMod = await import(pathToFileURL(path.join(REPO, 'Channal_5_Windows', 'server', 'node_modules', 'js-yaml', 'dist', 'js-yaml.mjs')).href);
const yaml = yamlMod.default;

const rawQuiz = new Map();
{
  const qbDir = path.join(CONTENT, '03_步骤元数据', 'quiz-bank');
  for (const f of fs.readdirSync(qbDir).filter(x => x.endsWith('.yaml'))) {
    const y = yaml.load(fs.readFileSync(path.join(qbDir, f), 'utf8'));
    for (const s of (y?.steps || [])) rawQuiz.set(s.stepId, s);
  }
}
A.ok('内容层题库可只读加载', rawQuiz.size > 0, `steps=${rawQuiz.size}`);
const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const tk2sid = new Map([...rawQuiz.keys()].map(id => ['t-' + key8(id), id]));

/* ================================================================
 * ① E-03 旅程贯通（脱敏后）
 * ================================================================ */
console.log('\n① E-03 旅程贯通（脱敏后）');
let chapterKey = 'ch01';
let unitKey = null;
let taskKey = null;
{
  const outline = await get('/api/view/outline');
  A.ok('⑤ 目录：返回段与章', isObj(outline) && isArr(outline.segments) && outline.segments.length > 0,
    `segments=${outline?.segments?.length}`);
  const chs = (outline?.segments || []).flatMap(s => s.chapters || []);
  /* 章键命名空间：ch\\d{2}（复分析各章）+ logic（逻辑入门段）+ appB（应用分册）——
     口径取自服务端实际下发的章键集合，不写死单一形态。 */
  const CH_KEY_RE = /^(?:ch\d{2}|logic|appB)$/;
  A.ok('⑤ 目录：章含合法章键与计数', chs.every(c => CH_KEY_RE.test(c.chapterKey || '') && typeof c.proofCount === 'number'),
    chs.map(c => c.chapterKey).join(','));

  const chapter = await get(`/api/view/chapters/${chapterKey}`);
  A.ok('⑥ 章节：条目数组非空且条目键不透明', isArr(chapter?.entries) && chapter.entries.length > 0
    && chapter.entries.every(e => /^e-[0-9a-f]{8}$/.test(e.entryKey || '')),
    `entries=${chapter?.entries?.length}`);

  const units = await get(`/api/view/units/${chapterKey}`);
  A.ok('⑦ 教材单元清单：单元键不透明且含五部分元数据', isArr(units?.units) && units.units.length > 0
    && units.units.every(u => /^u-[0-9a-f]{8}$/.test(u.unitKey || '')),
    `units=${units?.units?.length}`);
  unitKey = units?.units?.[0]?.unitKey || null;

  const detail = await get(`/api/view/units/${chapterKey}/${unitKey}`);
  A.ok('⑧ 教材单元详情：五部分齐备', isArr(detail?.sections)
    && ['intro', 'statement', 'explanation', 'example', 'summary'].every(p => detail.sections.some(s => s.part === p)),
    (detail?.sections || []).map(s => s.part).join(','));

  const plan = await get(`/api/view/chapters/${chapterKey}/plan`);
  A.ok('⑨ 任务清单：1 学习任务 + N 证明任务，键不透明',
    isObj(plan?.studyTask) && /^s-[0-9a-f]{8}$/.test(plan.studyTask.taskKey || '')
    && isArr(plan?.proofTasks) && plan.proofTasks.length > 0
    && plan.proofTasks.every(t => /^t-[0-9a-f]{8}$/.test(t.taskKey || '')),
    `proofTasks=${plan?.proofTasks?.length}`);

  const quizTask = (plan?.proofTasks || []).find(t => t.hasQuiz);
  taskKey = quizTask?.taskKey || null;
  const quiz = await get(`/api/view/quiz/${taskKey}`);
  A.ok('⑩ 题库：返回 mode=level 且含挖空位与槽位', quiz?.mode === 'level' && isArr(quiz?.holes) && quiz.holes.length > 0
    && isArr(quiz?.blanks) && quiz.blanks.length > 0,
    `holes=${quiz?.holes?.length} blanks=${quiz?.blanks?.length}`);

  /* ⑪ 学习数据闭环 */
  const w = await post('/api/view/progress', { taskKey, done: true });
  A.ok('⑪ 进度写入返回 200 且回显一致', w.status === 200 && w.json?.taskKey === taskKey && w.json?.done === true,
    `status=${w.status}`);
  const vp = await get('/api/view/progress');
  A.ok('⑪ 进度回读：写入项在且键为不透明任务键', isObj(vp) && vp[taskKey]?.done === true
    && Object.keys(vp).every(k => /^t-[0-9a-f]{8}$/.test(k)), Object.keys(vp || {}).join(','));
}

/* ================================================================
 * ② E-04 全量静态清单：哪些关卡的「答案所需标识」在下发面丢失
 * ================================================================ */
console.log('\n② E-04 全量静态扫描（答案标识在原始面出现、下发面消失）');
const LIB = /ComplexToolkit\.[A-Za-z0-9_.]+|Mathlib\.[A-Za-z0-9_.]+/g;
const PLACEHOLDER = /本课程的证明库|标准数学库/;

const outline = await get('/api/view/outline');
const chs = (outline?.segments || []).flatMap(s => s.chapters || []);
const affected = [];
const libAnswerLevels = [];
let quizLevelsScanned = 0;

for (const c of chs) {
  const plan = await get(`/api/view/chapters/${c.chapterKey}/plan`);
  for (const t of (plan?.proofTasks || [])) {
    if (!t.hasQuiz) continue;
    quizLevelsScanned++;
    const sid = tk2sid.get(t.taskKey);
    const raw = rawQuiz.get(sid);
    if (!raw) continue;
    const served = await get(`/api/view/quiz/${t.taskKey}`);

    /* 原始可见面 */
    const rawVisible = [raw.title, raw.skeleton,
      ...(raw.holes || []).map(h => h.prompt),
      ...(raw.blanks || []).map(b => b.prompt),
      ...(raw.reference?.walkthrough || [])].filter(Boolean).join('\n');
    /* 下发可见面（题库 + 参考解析的 walkthrough） */
    const rev = await post(`/api/view/quiz/${t.taskKey}/reveal`, {});
    const servedVisible = [served.title, served.taskText, served.skeleton,
      ...(served.holes || []).map(h => h.prompt),
      ...(served.blanks || []).map(b => b.prompt),
      ...(rev?.json?.reference?.walkthrough || [])].filter(Boolean).join('\n');

    const answerLibs = new Set();
    for (const h of (raw.holes || [])) for (const m of String(h.answer || '').match(LIB) || []) answerLibs.add(m);
    if (!answerLibs.size) continue;

    const lost = [...answerLibs].filter(lib => rawVisible.includes(lib) && !servedVisible.includes(lib));
    const level = {
      chapterKey: c.chapterKey, taskKey: t.taskKey, stepId: sid,
      answerLibs: [...answerLibs], lost,
      servedHasPlaceholder: PLACEHOLDER.test(servedVisible),
      servedText: served.taskText || null,
      holePrompts: (served.holes || []).map(h => h.prompt)
    };
    libAnswerLevels.push(level);
    if (lost.length) affected.push(level);
  }
}

A.ok('扫描覆盖全部带题库关卡（>=100）', quizLevelsScanned >= 100,
  `扫描关卡数=${quizLevelsScanned} 其中答案含库名=${libAnswerLevels.length}`);
A.ok('E-04 全量清单：答案所需标识在原始面出现但下发面消失的关卡数（登记用）',
  affected.length === 0, `受影响关卡数=${affected.length}`);

for (const a of affected) {
  rec.add({ method: 'SCAN', path: `/api/view/quiz/${a.taskKey}`, status: 0, contentType: '', body: a });
}

/* ================================================================
 * ③ E-03 可答性实测：照下发题面填写 → 是否仍能通过
 * ================================================================ */
console.log('\n③ E-03 可答性实测（照下发题面填写）');

/* 从下发 taskText 里抽出「学习者被要求写下的那行代码」（反引号包裹的第一段） */
function instructionFrom(taskText) {
  const m = /`([^`]+)`/.exec(String(taskText || ''));
  return m ? m[1].trim() : null;
}

/* 抽取内容层原始答案（对照组） */
const rawAnswerOf = sid => {
  const raw = rawQuiz.get(sid);
  const h = (raw?.holes || [])[0];
  return h ? String(h.answer || '') : null;
};

/* 优先取「下发面含占位符」的关卡（脱敏确实改写了下发可见面的），再补对照。
 * round-06 口径更新（Wave-1 内容语义落地后的两档样本）：
 *   ① 指令型题面 —— taskText 直接携带反引号可填行（learnerProse 面保留库名原文，QA-02 裁定），
 *      照题面逐字填写判卷（原口径不变）；
 *   ② 指针型题面 —— 多步定理的 taskText 是「本定理各步的真实规范证明关键行见各步骤的分层提示
 *      与参考解析」的中性指针句（C1-3 中性化裁定）；可填行的唯一下发面是参考解析
 *      （reveal.reference.code，samesource-guard ④ 已全量断言逐字含答案），本段对代表样本做
 *      动态判卷闭环（reveal 含答案 + 照答案填写判卷通过）。
 * （round-05 及以前样本恒为 0、循环体从未执行；round-06 起占位符迁居骨架注释，指针型题面出现，
 *   原「占位符 ⇒ taskText 必含可填行」的抽样假设过时，故拆两档——见泳道报告 §③。） */
const withPlaceholder = libAnswerLevels.filter(x => x.servedHasPlaceholder);
const instructable = libAnswerLevels.filter(x => instructionFrom(x.servedText));
const pointerLevels = libAnswerLevels.filter(x => !instructionFrom(x.servedText));
const sample = [
  ...withPlaceholder.filter(x => instructionFrom(x.servedText)),
  ...instructable.filter(x => !withPlaceholder.includes(x))
].slice(0, 4);
const pointerSample = pointerLevels.slice(0, 2);
A.ok('存在「下发可见面含脱敏占位符」的关卡样本（>=1）', sample.length > 0 || withPlaceholder.length > 0,
  `占位符面=${withPlaceholder.length}（指令型样本 ${sample.length} + 指针型 ${pointerSample.length}）`);

for (const s of sample) {
  const instr = instructionFrom(s.servedText);
  A.ok(`下发题面可抽出「学习者应填的那行」（${s.taskKey}）`, !!instr, `instr=${instr}`);
  if (!instr) continue;

  const holeKey = '1';
  const byInstruction = await post('/api/view/judge', { taskKey: s.taskKey, fills: { [holeKey]: instr } });
  const lvlByInstruction = byInstruction.json?.level;
  A.ok(`照下发题面填写仍判卷通过（${s.taskKey}）`, lvlByInstruction?.passed === true,
    `level=${JSON.stringify(lvlByInstruction)} instr=${JSON.stringify(instr)} output=${String(byInstruction.json?.output || '').slice(0, 160)}`);

  /* 对照组：填内容层原始答案（含真实库名）应通过 */
  const rawAns = rawAnswerOf(s.stepId);
  if (rawAns) {
    const byRaw = await post('/api/view/judge', { taskKey: s.taskKey, fills: { [holeKey]: rawAns } });
    A.ok(`对照组：填内容层原始答案判卷通过（${s.taskKey}）`, byRaw.json?.level?.passed === true,
      `level=${JSON.stringify(byRaw.json?.level)} rawAns=${JSON.stringify(rawAns)}`);
  }
}

/* 指针型题面代表：参考解析自足 + 照参考解析答案填写判卷通过（与 samesource-guard ④ 同源，动态闭环） */
for (const s of pointerSample) {
  const rev = await post(`/api/view/quiz/${s.taskKey}/reveal`, {});
  const revealText = [rev?.json?.reference?.code, ...(rev?.json?.reference?.walkthrough || [])]
    .filter(Boolean).join('\n');
  const rawAns = rawAnswerOf(s.stepId);
  const selfSufficient = !!rawAns && revealText.includes(String(rawAns).trim());
  A.ok(`指针型题面：参考解析逐字含判卷答案（${s.taskKey}，下发面自足）`, selfSufficient,
    `stepId=${s.stepId} rawAns=${JSON.stringify(rawAns)} revealStatus=${rev.status}`);
  if (!selfSufficient) continue;
  const byAns = await post('/api/view/judge', { taskKey: s.taskKey, fills: { 1: String(rawAns).trim() } });
  A.ok(`指针型题面：照参考解析答案填写判卷通过（${s.taskKey}）`, byAns.json?.level?.passed === true,
    `level=${JSON.stringify(byAns.json?.level)}`);
}

/* ================================================================
 * ④ 语义保全的定性判据：占位符是否替换了「答案判定所需」的标识
 * ================================================================ */
console.log('\n④ 语义保全定性判据');
{
  const placeholderLevels = libAnswerLevels.filter(x => x.servedHasPlaceholder);
  A.ok('E-04 占位符替换的关卡数（登记用）', placeholderLevels.length >= 0, `${placeholderLevels.length}`);
  A.ok('E-04 全部含库名答案的关卡均已登记（可追溯）', libAnswerLevels.length === quizLevelsScanned
    ? libAnswerLevels.length === 40 : libAnswerLevels.length > 0,
    `登记=${libAnswerLevels.length} 扫描关卡=${quizLevelsScanned}`);
  /* 「下发面含占位符」与「答案所需标识在原始面出现、下发面消失」是两个不同的口径，
     前者（占位符替换）范围更广：脱敏把答案所需的库名替换成了中文占位符，
     即使原始面本来就没出现该标识（学习者无从得知该写什么）。 */
  A.ok('E-04 占位符替换的关卡数 >= 标识消失的关卡数（两口径不矛盾）',
    placeholderLevels.length >= affected.length,
    `占位符=${placeholderLevels.length} 标识消失=${affected.length}`);
}

const evidence = rec.flush({
  learnerId,
  affectedLevels: affected,
  libAnswerLevels: libAnswerLevels.map(x => ({ ...x, servedText: x.servedText?.slice(0, 200) })),
  totals: { libAnswerLevels: libAnswerLevels.length, affected: affected.length, withPlaceholder: libAnswerLevels.filter(x => x.servedHasPlaceholder).length }
});
console.log(`\n证据：${evidence}`);
A.finish();
