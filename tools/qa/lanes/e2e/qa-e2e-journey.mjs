/* qa-e2e-journey.mjs —— e2e：完整学习旅程 11 步（每步校验「响应结构」，不只看 200）
 *
 * 旅程定义（11 步，顺序即学习者真实动线）：
 *   ①  健康与身份           GET  /api/health, GET /api/me
 *   ②  学习起点（读）       GET  /api/view/learnentry
 *   ③  学习起点（写）       POST /api/view/learnentry
 *   ④  学习路径             GET  /api/view/path
 *   ⑤  视图化目录           GET  /api/view/outline
 *   ⑥  章节条目             GET  /api/view/chapters/:chapterKey
 *   ⑦  教材单元清单         GET  /api/view/units/:chapterKey
 *   ⑧  教材单元详情         GET  /api/view/units/:chapterKey/:unitKey
 *   ⑨  章节任务清单         GET  /api/view/chapters/:chapterKey/plan
 *   ⑩  关卡题库与判定       GET  /api/view/quiz/:taskKey + POST /api/view/judge（对/错各一次）
 *   ⑪  学习数据闭环         POST/GET progress / answers / bookmarks / notes / gates
 *
 * 每步都断言：HTTP 码、Content-Type、字段存在性、字段类型、语义自洽（如计数与数组长度一致、
 * 键格式为不透明标识、路径段序列与学习起点一致、写入后回读一致），并对教材视图类响应
 * 追加「零内部术语」扫描。
 *
 * 判卷说明：本泳道 C5_LEAN_WORKERS=0，走串行编译路径，单次判卷约 24 s，
 * 故旅程中只做「一正一负」两次代表性判定，完整判卷语义矩阵由 formal 泳道负责。
 *
 * 运行：node qa-e2e-journey.mjs（基址取 C5_BASE_URL，默认 http://localhost:5216）
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { newClient, waitHealthy } from './qa-e2e-lib.mjs';
import {
  isObj, isArr, isStr, isNum, isBool,
  scanInternal, bannedKeysIn, stable,
  TASK_KEY_RE, ENTRY_KEY_RE, UNIT_KEY_RE, STUDY_KEY_RE,
  FORBIDDEN_INTERNAL, makeRecorder, uuid
} from './_qa-e2e-kit.mjs';

const A = makeAsserter();
const rec = makeRecorder('qa-e2e-journey.json');
console.log(`[qa-e2e-journey] 端点：${BASE}`);

if (!await waitHealthy(30000)) {
  A.ok('服务就绪（/api/health 200）', false, '服务未就绪，后续步骤跳过');
  A.finish();
}

/* 教材视图类响应：零内部术语（与 verify-v15/v16 同源清单） */
const SCAN_TEXT = FORBIDDEN_INTERNAL;
/* 题库/作答类响应含 slotKey（产品契约内的槽位键），扫描时剔除该项，其余同口径 */
const SCAN_QUIZ = FORBIDDEN_INTERNAL.filter(r => r.source !== 'slotKey');

/* 学习者身份必须是合法 UUID：服务端对非法 learner cookie 会在**每个请求**上重新生成
 * 随机身份（identity.js:53-58），写入会落进一次性临时桶，测试将无法读到自己的数据。 */
const learnerId = uuid();
const client = newClient(learnerId);

/** 发一次请求并登记证据 */
async function req(method, path, body) {
  const res = await client.req(method, path, body);
  const entry = rec.add({
    method, path,
    request: body === undefined ? undefined : body,
    status: res.status,
    contentType: res.headers.get('content-type') || '',
    body: rec.brief(res)
  });
  return { ...res, ct: res.headers.get('content-type') || '', entry };
}

/** 结构断言：JSON 对象 + 必填字段类型 */
function expectShape(res, name, spec) {
  A.ok(`${name} 响应为 JSON 对象`, isObj(res.json) && res.ct.includes('json'),
    `status=${res.status} ct=${res.ct}`);
  if (!isObj(res.json)) return false;
  let all = true;
  for (const [key, type] of Object.entries(spec)) {
    const v = res.json[key];
    const good =
      type === 'array' ? isArr(v)
        : type === 'object' ? isObj(v)
          : type === 'string' ? isStr(v)
            : type === 'number' ? isNum(v)
              : type === 'boolean' ? isBool(v)
                : type === 'any' ? v !== undefined
                  : v === type;
    if (!good) { all = false; A.ok(`${name}.${key} 存在且类型为 ${type}`, false, `实际=${JSON.stringify(v)}`); }
  }
  if (all) A.ok(`${name} 字段齐备且类型正确`, true, Object.keys(spec).join(','));
  return all;
}

/** 零内部术语断言 */
function expectNoInternal(name, res, list = SCAN_TEXT) {
  const hits = scanInternal(res.text ?? JSON.stringify(res.json), { extra: list });
  A.ok(`${name} 零内部术语`, hits.length === 0, hits.join(','));
}

/**
 * 由「骨架 + 参考代码」反推挖空位填答：
 * 骨架中 ⟦HOLE:k⟧ 之前的最后一条非空行即为与参考代码共有的锚点行（如 `example … := by`），
 * 参考代码中该锚点之后的部分即为填答内容。
 */
function deriveFill(skeleton, referenceCode) {
  const m = /⟦HOLE:([^⟧]+)⟧/.exec(String(skeleton || ''));
  if (!m) return null;
  const before = String(skeleton).slice(0, m.index);
  const anchor = before.split('\n').map(l => l.trim()).filter(Boolean).pop() || '';
  if (!anchor) return null;
  const idx = String(referenceCode || '').indexOf(anchor);
  if (idx < 0) return null;
  const after = String(referenceCode).slice(idx + anchor.length);
  return { holeKey: m[1], fill: after.replace(/\n+$/, '') };
}

/* ---------------- 旅程状态 ---------------- */
let chapterKey = 'ch01';
let unitKey = null;
let plan = null;
let quizTask = null;   /* { taskKey, quiz } */
let entryKey = null;

/* ============ ① 健康与身份 ============ */
console.log('\n① 健康与身份');
{
  const h = await req('GET', '/api/health');
  expectShape(h, '健康', { ok: 'boolean', courseLoadedAt: 'string', compiler: 'object' });
  A.ok('健康响应 ok=true', h.json?.ok === true, String(h.json?.ok));
  A.ok('课程加载时间戳为 ISO8601', /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(h.json?.courseLoadedAt || '')),
    String(h.json?.courseLoadedAt));
  A.ok('编译器状态含 mode 字段', isStr(h.json?.compiler?.mode), JSON.stringify(h.json?.compiler));

  const me = await req('GET', '/api/me');
  expectShape(me, '身份', { learnerId: 'string', short: 'string' });
  A.ok('身份与请求 cookie 一致', me.json?.learnerId === learnerId, `${me.json?.learnerId} != ${learnerId}`);
  A.ok('short 为 learnerId 前 4 位', me.json?.short === learnerId.slice(0, 4), String(me.json?.short));
}

/* ============ ② 学习起点（读） ============ */
console.log('\n② 学习起点（读）');
{
  const r = await req('GET', '/api/view/learnentry');
  expectShape(r, '学习起点', { learningEntry: 'any' });
  const v = r.json?.learningEntry;
  A.ok('学习起点取值合法（null|logic|lean|direct）',
    v === null || ['logic', 'lean', 'direct'].includes(v), String(v));
  expectNoInternal('学习起点', r);
}

/* ============ ③ 学习起点（写） ============ */
console.log('\n③ 学习起点（写）');
{
  const w = await req('POST', '/api/view/learnentry', { learningEntry: 'logic' });
  A.ok('写入学习起点返回 200', w.status === 200, `status=${w.status}`);
  expectShape(w, '学习起点写入', { learningEntry: 'string' });
  A.ok('写入后回显一致', w.json?.learningEntry === 'logic', String(w.json?.learningEntry));

  const back = await req('GET', '/api/view/learnentry');
  A.ok('学习起点写入后回读一致', back.json?.learningEntry === 'logic', String(back.json?.learningEntry));
}

/* ============ ④ 学习路径 ============ */
console.log('\n④ 学习路径');
{
  const r = await req('GET', '/api/view/path');
  expectShape(r, '学习路径', { current: 'any', segments: 'array' });
  const segs = r.json?.segments || [];
  A.ok('路径段数与起点一致（logic → 3 段）', segs.length === 3, `实际 ${segs.length}`);
  A.ok('路径段序为 logic>lean>analysis',
    stable(segs.map(s => s.key)) === stable(['logic', 'lean', 'analysis']),
    segs.map(s => s.key).join('>'));
  A.ok('每段含 key/title/status/progress',
    segs.every(s => isStr(s.key) && isStr(s.title) && isStr(s.status) && isObj(s.progress)),
    JSON.stringify(segs.map(s => ({ k: s.key, s: s.status }))));
  A.ok('段状态取值合法（done|in-progress|pending）',
    segs.every(s => ['done', 'in-progress', 'pending'].includes(s.status)),
    segs.map(s => s.status).join(','));
  A.ok('current 指向某一实际段', segs.some(s => s.key === r.json?.current), String(r.json?.current));
  expectNoInternal('学习路径', r);
}

/* ============ ⑤ 视图化目录 ============ */
console.log('\n⑤ 视图化目录');
{
  const r = await req('GET', '/api/view/outline');
  expectShape(r, '视图化目录', { segments: 'array' });
  const segs = r.json?.segments || [];
  const chs = segs.flatMap(s => s.chapters || []);
  A.ok('目录含章', chs.length > 0, `章数=${chs.length}`);
  A.ok('每章字段齐备（chapterKey/title/unitCount/proofCount/unitDoneCount/proofDoneCount）',
    chs.every(c => isStr(c.chapterKey) && isStr(c.title) && isNum(c.unitCount) && isNum(c.proofCount)
      && isNum(c.unitDoneCount) && isNum(c.proofDoneCount)),
    JSON.stringify(chs[0] && Object.keys(chs[0])));
  A.ok('目录计数自洽（已读 ≤ 总量）',
    chs.every(c => c.unitDoneCount <= c.unitCount && c.proofDoneCount <= c.proofCount),
    chs.filter(c => c.unitDoneCount > c.unitCount || c.proofDoneCount > c.proofCount).map(c => c.chapterKey).join(','));
  const tasks = chs.flatMap(c => (c.entries || []).flatMap(e => e.tasks || []));
  A.ok('目录任务键为不透明标识', tasks.every(t => TASK_KEY_RE.test(t.taskKey || '')),
    tasks.filter(t => !TASK_KEY_RE.test(t.taskKey || '')).map(t => t.taskKey).slice(0, 3).join(','));
  A.ok('目录任务 done 为布尔', tasks.every(t => isBool(t.done)));
  expectNoInternal('视图化目录', r);
}

/* ============ ⑥ 章节条目 ============ */
console.log('\n⑥ 章节条目');
{
  const r = await req('GET', `/api/view/chapters/${chapterKey}`);
  expectShape(r, '章节条目', { chapterKey: 'string', title: 'string', entries: 'array' });
  A.ok('响应回显请求的章键', r.json?.chapterKey === chapterKey, String(r.json?.chapterKey));
  const entries = r.json?.entries || [];
  A.ok('章节含知识点条目', entries.length > 0, `entries=${entries.length}`);
  A.ok('知识点键为不透明标识', entries.every(e => ENTRY_KEY_RE.test(e.entryKey || '')),
    entries.filter(e => !ENTRY_KEY_RE.test(e.entryKey || '')).map(e => e.entryKey).slice(0, 3).join(','));
  const tasks = entries.flatMap(e => e.tasks || []);
  A.ok('条目任务键为不透明标识', tasks.every(t => TASK_KEY_RE.test(t.taskKey || '')));
  A.ok('任务 availableLayers 取值合法',
    tasks.every(t => isArr(t.availableLayers) && t.availableLayers.every(l => ['L1', 'L2', 'L3', 'L4'].includes(l))),
    JSON.stringify(tasks[0]?.availableLayers));
  A.ok('任务 done/hasQuiz 为布尔', tasks.every(t => isBool(t.done) && isBool(t.hasQuiz)));
  expectNoInternal('章节条目', r);
}

/* ============ ⑦ 教材单元清单 ============ */
console.log('\n⑦ 教材单元清单');
{
  const r = await req('GET', `/api/view/units/${chapterKey}`);
  expectShape(r, '教材单元清单', { chapterKey: 'string', availability: 'string', units: 'array' });
  A.ok('单元清单可用（availability=ok）', r.json?.availability === 'ok', String(r.json?.availability));
  const units = r.json?.units || [];
  A.ok('单元清单非空', units.length > 0, `units=${units.length}`);
  A.ok('单元键为不透明标识', units.every(u => UNIT_KEY_RE.test(u.unitKey || '')),
    units.filter(u => !UNIT_KEY_RE.test(u.unitKey || '')).map(u => u.unitKey).slice(0, 3).join(','));
  A.ok('单元字段齐备（order/title/objectives/supportLayers/hasVisualization/read）',
    units.every(u => isNum(u.order) && isStr(u.title) && isArr(u.objectives)
      && isArr(u.supportLayers) && isBool(u.hasVisualization) && isBool(u.read)),
    JSON.stringify(units[0] && Object.keys(units[0])));
  unitKey = units[0]?.unitKey || null;
  expectNoInternal('教材单元清单', r);
}

/* ============ ⑧ 教材单元详情 ============ */
console.log('\n⑧ 教材单元详情');
{
  const r = await req('GET', `/api/view/units/${chapterKey}/${unitKey}`);
  expectShape(r, '教材单元详情', {
    unitKey: 'string', title: 'string', sections: 'array',
    visualizations: 'array', formalTasks: 'array', navigation: 'object', availability: 'string'
  });
  A.ok('详情回显请求的单元键', r.json?.unitKey === unitKey, `${r.json?.unitKey} != ${unitKey}`);
  const parts = (r.json?.sections || []).map(s => s.part);
  A.ok('单元五部分齐备',
    ['intro', 'statement', 'explanation', 'example', 'summary'].every(p => parts.includes(p)),
    parts.join(','));
  A.ok('每部分含 heading 与 markdown',
    (r.json?.sections || []).every(s => isStr(s.heading) && isStr(s.markdown)));
  A.ok('可视化条目字段齐备（vizId/title/caption/svg）',
    (r.json?.visualizations || []).every(v => isStr(v.vizId) && isStr(v.title) && isStr(v.caption) && isStr(v.svg)));
  A.ok('导航字段结构正确（prev/next 可为 null 或含 unitKey/title）',
    isObj(r.json?.navigation)
    && [r.json.navigation.prev, r.json.navigation.next].every(x => x === null || (isObj(x) && isStr(x.unitKey) && isStr(x.title))));
  A.ok('单元形式化任务键为不透明标识',
    (r.json?.formalTasks || []).every(t => TASK_KEY_RE.test(t.taskKey || '')));
  expectNoInternal('教材单元详情', r);
}

/* ============ ⑨ 章节任务清单 ============ */
console.log('\n⑨ 章节任务清单');
{
  const r = await req('GET', `/api/view/chapters/${chapterKey}/plan`);
  expectShape(r, '章节任务清单', {
    chapterKey: 'string', title: 'string', availability: 'string',
    studyTask: 'object', proofTasks: 'array', counts: 'object'
  });
  plan = r.json;
  A.ok('任务清单可用（availability=ok）', r.json?.availability === 'ok', String(r.json?.availability));
  const st = r.json?.studyTask;
  A.ok('学习任务恰为 1 个且键为不透明标识',
    !!st && STUDY_KEY_RE.test(st.taskKey || '') && isArr(st.units) && st.units.length > 0,
    JSON.stringify(st && { k: st.taskKey, units: st.units?.length }));
  A.ok('学习任务单元键为不透明标识', (st?.units || []).every(u => UNIT_KEY_RE.test(u.unitKey || '')));
  const pts = r.json?.proofTasks || [];
  A.ok('证明任务键为不透明标识', pts.every(t => TASK_KEY_RE.test(t.taskKey || '')));
  A.ok('证明任务教学层取值合法（L1|L2|L3）',
    pts.every(t => ['L1', 'L2', 'L3'].includes(t.layer)),
    [...new Set(pts.map(t => t.layer))].join('/'));
  A.ok('证明任务 done/hasQuiz 为布尔', pts.every(t => isBool(t.done) && isBool(t.hasQuiz)));
  const c = r.json?.counts || {};
  A.ok('计数自洽（study=1）', c.study === 1, String(c.study));
  A.ok('计数自洽（proof = proofTasks.length = proofTotal）',
    c.proof === pts.length && c.proofTotal === pts.length,
    `counts.proof=${c.proof} proofTotal=${c.proofTotal} len=${pts.length}`);
  A.ok('计数自洽（proofDone = 已完成证明任务数）',
    c.proofDone === pts.filter(t => t.done === true).length,
    `counts.proofDone=${c.proofDone} 实算=${pts.filter(t => t.done === true).length}`);
  expectNoInternal('章节任务清单', r);

  /* 泄露面统计：逐章扫描各关卡的题干（taskText），统计含内部标识的关卡数
   * （taskText 未经视图化净化层，直接取自 proof-ir 的 L3 层文本） */
  {
    const leakTasks = [];
    for (const ch of ['ch00', 'ch01', 'ch02', 'ch03', 'ch04', 'ch05', 'ch06']) {
      const p = await req('GET', `/api/view/chapters/${ch}/plan`);
      for (const t of (p.json?.proofTasks || []).filter(x => x.hasQuiz)) {
        const q = await client.get(`/api/view/quiz/${t.taskKey}`);
        const hits = scanInternal(q.text ?? '', { extra: SCAN_QUIZ });
        if (hits.length) leakTasks.push({ ch, taskKey: t.taskKey, hits });
      }
    }
    rec.add({ method: 'SCAN', path: '/api/view/quiz/*', status: 0, contentType: '', body: { leakCount: leakTasks.length, leakTasks } });
    A.ok('全部关卡题干零内部术语（不得泄露内部步骤标识/库名/题库名）', leakTasks.length === 0,
      `泄露关卡数=${leakTasks.length}，示例：${leakTasks.slice(0, 3).map(x => `${x.ch}/${x.taskKey}[${x.hits.join(',')}]`).join(' | ')}`);
  }

  /* 供第 ⑩ 步挑选关卡：需要「单挖空 + 有题库」，并尽量从题库参考代码反推出一个单行填答，
   * 以便判卷步骤能同时验证「正例通过」与「反例不通过」，且不与具体内容硬耦合。 */
  const candidates = [];
  for (const ch of [chapterKey, 'ch00', 'ch02']) {
    const chPlan = ch === chapterKey ? plan : (await req('GET', `/api/view/chapters/${ch}/plan`)).json;
    for (const t of ((chPlan?.proofTasks) || []).filter(x => x.hasQuiz)) {
      const q = await req('GET', `/api/view/quiz/${t.taskKey}`);
      if (q.status !== 200 || !isObj(q.json)) continue;
      const holes = q.json.holes || [];
      if (holes.length !== 1) continue;
      const cand = { taskKey: t.taskKey, quiz: q.json, skeleton: String(q.json.skeleton || ''), chapter: ch, fill: null, holeKey: holes[0].key };
      const rv = await req('POST', `/api/view/quiz/${t.taskKey}/reveal`, {});
      const refCode = isStr(rv.json?.reference?.code) ? rv.json.reference.code : null;
      const d = refCode ? deriveFill(cand.skeleton, refCode) : null;
      if (d && !d.fill.replace(/^\n+/, '').includes('\n')) { cand.fill = d.fill; cand.holeKey = d.holeKey; }
      candidates.push(cand);
      if (cand.fill) break;
    }
    if (candidates.some(c => c.fill)) break;
  }
  quizTask = candidates.find(c => c.fill) || candidates[0] || null;
  A.ok('找到可判定的关卡（单挖空 + 有题库）', !!quizTask,
    `候选 ${candidates.length} 个，选中 ${quizTask?.taskKey || '无'}`);
  A.ok('可从题库参考反推出单行填答（判卷正例可执行）', !!quizTask?.fill,
    `fill=${JSON.stringify(quizTask?.fill)}`);
  if (quizTask) {
    A.ok('关卡题库可读且声明挖空位', isArr(quizTask.quiz.holes) && quizTask.quiz.holes.length === 1);
    A.ok('挖空位含 key 与 prompt',
      (quizTask.quiz.holes || []).every(h => isStr(h.key) && isStr(h.prompt)));
    A.ok('关卡骨架含占位符 ⟦HOLE:n⟧', /⟦HOLE:[^⟧]+⟧/.test(String(quizTask.quiz.skeleton || '')));
    A.ok('题库响应不下发答案/候选/口径',
      bannedKeysIn(quizTask.quiz, ['answer', 'candidates', 'match', 'reference']).length === 0,
      bannedKeysIn(quizTask.quiz, ['answer', 'candidates', 'match', 'reference']).join(','));
    A.ok('题库响应零内部术语（slotKey 除外）',
      scanInternal(JSON.stringify(quizTask.quiz), { extra: SCAN_QUIZ }).length === 0,
      scanInternal(JSON.stringify(quizTask.quiz), { extra: SCAN_QUIZ }).join(','));
  }
}

/* ============ ⑩ 关卡题库与判定 ============ */
console.log('\n⑩ 关卡题库与判定');
if (!quizTask) {
  A.ok('关卡判定（缺少可用关卡，无法执行）', false, '第 ⑨ 步未选到关卡');
} else {
  const holeKey = quizTask.holeKey || quizTask.quiz.holes[0].key;
  let good = null;
  /* 正例：填入由参考代码反推的标准填答 */
  if (!quizTask.fill) {
    A.ok('正确填答判卷（缺少可反推的填答，跳过正例）', false, `taskKey=${quizTask.taskKey}`);
  } else {
    good = await req('POST', '/api/view/judge', { taskKey: quizTask.taskKey, fills: { [holeKey]: quizTask.fill } });
    A.ok('正确填答判卷返回 200', good.status === 200, `status=${good.status}`);
    expectShape(good, '判卷响应', { ok: 'boolean', output: 'string', ms: 'number', level: 'object' });
    A.ok('正确填答编译通过（ok=true）', good.json?.ok === true,
      `ok=${good.json?.ok} fill=${JSON.stringify(quizTask.fill)} output=${String(good.json?.output || '').slice(0, 200)}`);
    A.ok('正确填答关卡判定通过（level.passed=true）', good.json?.level?.passed === true,
      JSON.stringify(good.json?.level));
    A.ok('通过时 level.reason 为 null', good.json?.level?.reason === null, String(good.json?.level?.reason));
    A.ok('level.failedHoles 为数组', isArr(good.json?.level?.failedHoles));
    A.ok('判卷耗时已上报（ms 为正数）', isNum(good.json?.ms) && good.json.ms >= 0, String(good.json?.ms));
  }

  /* 反例：填入不存在的 tactic —— 必须判不通过 */
  const bad = await req('POST', '/api/view/judge', { taskKey: quizTask.taskKey, fills: { [holeKey]: 'definitely_not_a_tactic_xyz' } });
  A.ok('错误填答判卷返回 200', bad.status === 200, `status=${bad.status}`);
  expectShape(bad, '判卷响应（错误填答）', { ok: 'boolean', output: 'string', ms: 'number', level: 'object' });
  A.ok('错误填答关卡判定不通过（level.passed=false）', bad.json?.level?.passed === false,
    JSON.stringify(bad.json?.level));
  A.ok('未通过时 level.reason 非空', isStr(bad.json?.level?.reason) && bad.json.level.reason.length > 0,
    String(bad.json?.level?.reason));

  /* 判卷输出是直接呈现给学习者的内容，不得泄露服务端绝对路径（含用户主目录/数据目录结构） */
  const PATH_LEAK = /(?:[A-Za-z]:[\\/][^\n]*)|(?:(?:\s|^)\/(?:home|Users|var|tmp|opt|root|etc|mnt|srv|private)\/[^\n]*)/;
  for (const [tag, res] of [['正确填答', good], ['错误填答', bad]]) {
    if (!res) continue;
    const outText = String(res.json?.output || '');
    if (!outText || outText === '(无输出，编译通过)') continue;
    A.ok(`${tag}的判卷输出不含服务端绝对路径`, !PATH_LEAK.test(outText),
      outText.split('\n')[0].slice(0, 200));
  }
}

/* ============ ⑪ 学习数据闭环 ============ */
console.log('\n⑪ 学习数据闭环');
{
  const pt = (plan?.proofTasks || []).find(t => t.hasQuiz) || (plan?.proofTasks || [])[0];
  const tk = pt?.taskKey;
  A.ok('取得可用于写入的证明任务键', TASK_KEY_RE.test(tk || ''), String(tk));

  if (TASK_KEY_RE.test(tk || '')) {
    const w = await req('POST', '/api/view/progress', { taskKey: tk, done: true });
    A.ok('进度写入返回 200', w.status === 200, `status=${w.status}`);
    expectShape(w, '进度写入', { taskKey: 'string', done: 'boolean' });
    A.ok('进度写入回显 taskKey 一致', w.json?.taskKey === tk, String(w.json?.taskKey));
    A.ok('进度写入回显 done=true', w.json?.done === true);
  }

  const vp = await req('GET', '/api/view/progress');
  expectShape(vp, '视图化进度', {});
  A.ok('视图化进度以不透明任务键为键',
    Object.keys(vp.json || {}).every(k => TASK_KEY_RE.test(k)),
    Object.keys(vp.json || {}).filter(k => !TASK_KEY_RE.test(k)).slice(0, 3).join(','));
  A.ok('刚写入的任务出现在视图化进度中', isObj(vp.json?.[tk]) && vp.json[tk].done === true,
    JSON.stringify(vp.json?.[tk]));
  expectNoInternal('视图化进度', vp);

  /* 作答（L1 槽位）：槽位必须与所属关卡（taskKey）配套，故用第 ⑩ 步选中的关卡 */
  const blank = quizTask?.quiz?.blanks?.[0];
  const tkQuiz = quizTask?.taskKey || null;
  if (isObj(blank) && isStr(blank.layer) && isStr(blank.slotKey) && TASK_KEY_RE.test(tkQuiz || '')) {
    const a = await req('POST', '/api/view/answers', {
      taskKey: tkQuiz, layer: blank.layer, slotKey: blank.slotKey, text: '旅程测试作答'
    });
    A.ok('作答写入返回 201', a.status === 201, `status=${a.status} body=${String(a.text || '').slice(0, 160)}`);
    expectShape(a, '作答写入', { slotKey: 'string', text: 'string', submittedAt: 'string' });
    const va = await req('GET', '/api/view/answers');
    A.ok('视图化作答含刚写入的槽位',
      isObj(va.json) && Object.keys(va.json).some(k => k.startsWith(`${tkQuiz}::`)),
      Object.keys(va.json || {}).join(','));
    A.ok('视图化作答键格式为 taskKey::layer::slotKey',
      Object.keys(va.json || {}).every(k => /^t-[0-9a-f]{8}::L[12]::[^:]+$/.test(k)),
      Object.keys(va.json || {}).slice(0, 3).join(','));
  } else {
    A.ok('取得可用于写入作答的槽位', false, '关卡未声明 blanks');
  }

  /* 收藏：需要一个 entryKey（由目录里的知识点派生） */
  const outline = await req('GET', '/api/view/outline');
  const chs = (outline.json?.segments || []).flatMap(s => s.chapters || []);
  const firstEntry = chs.flatMap(c => c.entries || [])[0];
  entryKey = firstEntry?.entryKey || null;
  if (ENTRY_KEY_RE.test(entryKey || '')) {
    const b = await req('POST', '/api/view/bookmarks', { entryKey });
    A.ok('收藏写入返回 200', b.status === 200, `status=${b.status}`);
    expectShape(b, '收藏写入', { bookmarks: 'array' });
    A.ok('收藏回显含刚收藏的知识点', (b.json?.bookmarks || []).includes(entryKey),
      JSON.stringify(b.json?.bookmarks));
    const vb = await req('GET', '/api/view/bookmarks');
    A.ok('视图化收藏含刚收藏的知识点', (vb.json || []).includes(entryKey), JSON.stringify(vb.json));
  } else {
    A.ok('取得可用于收藏的知识点键', false, String(entryKey));
  }

  /* 笔记 */
  if (TASK_KEY_RE.test(tk || '')) {
    const n = await req('POST', '/api/view/notes', { taskKey: tk, text: '旅程测试笔记' });
    A.ok('笔记写入返回 201', n.status === 201, `status=${n.status}`);
    expectShape(n, '笔记写入', { id: 'string', taskKey: 'string', text: 'string', at: 'string' });
    const vn = await req('GET', '/api/view/notes');
    A.ok('视图化笔记含刚写入的笔记',
      (vn.json || []).some(x => x.id === n.json?.id && x.text === '旅程测试笔记'),
      JSON.stringify((vn.json || []).slice(0, 2)));
    A.ok('视图化笔记按时间倒序', (vn.json || []).every((x, i, arr) => i === 0 || arr[i - 1].at >= x.at));
  }

  /* 确认类关卡 */
  if (UNIT_KEY_RE.test(unitKey || '')) {
    const g = await req('POST', '/api/view/gates', { scopeKey: unitKey, gate: 'read', done: true });
    A.ok('关卡写入返回 200', g.status === 200, `status=${g.status}`);
    expectShape(g, '关卡写入', { key: 'string', done: 'boolean' });
    A.ok('关卡键格式为 scopeKey::gate', g.json?.key === `${unitKey}::read`, String(g.json?.key));
    const vg = await req('GET', '/api/view/gates');
    A.ok('视图化关卡含刚写入的关卡', isObj(vg.json?.[`${unitKey}::read`]),
      JSON.stringify(vg.json));
  }

  /* 学习模式（非视图化接口） */
  const lm = await req('POST', '/api/learnmode', { learnMode: 'L3' });
  A.ok('学习模式写入返回 200', lm.status === 200, `status=${lm.status}`);
  expectShape(lm, '学习模式写入', { learnMode: 'string' });
  const lmGet = await req('GET', '/api/learnmode');
  A.ok('学习模式回读一致', lmGet.json?.learnMode === 'L3', String(lmGet.json?.learnMode));
}

const evidence = rec.flush({ journeySteps: 11, learnerId });
console.log(`\n证据：${evidence}`);
A.finish();
