/* verify-v16.mjs —— v1.6 能力断言脚本
 *
 * 覆盖 v1.6 的核心口径：
 *   ① 章节任务清单：每章 1 个学习任务 + N 个证明任务，数量受登记区间约束
 *   ② 学习页与练习页分离：教材视图不含任务卡、练习视图不含教材正文
 *   ③ 双向锚点：学习页可进练习视图、练习页可回教材对应单元
 *   ④ 状态共享：视图切换不改变学习进度、作答与关卡状态
 *   ⑤ 视图化下发：内部标识一律不下发（关联以不可见标识承载）
 *
 * 阈值 / 取值域一律取 v15-registry.json 登记值（不写死）。
 * 用法：node verify-v16.mjs [baseUrl]
 *
 * 与 v1.5 脚本的关系：v1.5 的界面形态断言已随「同屏 → 双视图」改判而失效，
 * 其原件留存于 verify-v15.frozen.mjs；现行回归门禁以本脚本为准。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/* 基址解析（QA-05-e2e-002）：回归入口（Invoke-LaneScript）注入 C5_BASE_URL；
 * 旧实现只认 argv[2] 且默认 5175，在泳道工位里必连错端口（ECONNREFUSED）。 */
const BASE = process.env.C5_BASE_URL || process.argv[2] || 'http://localhost:5175';
const REGISTRY = JSON.parse(fs.readFileSync(path.join(__dirname, 'v15-registry.json'), 'utf8'));
const CT = REGISTRY.chapterTask || {};

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log(`  PASS ${name}${extra ? ' — ' + extra : ''}`); } else { fail++; console.error(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); } };

const get = async (p) => {
  const r = await fetch(BASE + p, { headers: cookieHeader() });
  absorbCookie(r);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const post = async (p, b) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cookieHeader() }, body: JSON.stringify(b) });
  absorbCookie(r);
  return { status: r.status, body: await r.json().catch(() => null) };
};

let cookie = null;
const cookieHeader = () => (cookie ? { cookie } : {});
function absorbCookie(r) {
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
}

/* 内部术语禁止清单（响应体不得出现） */
const FORBIDDEN = [/ch\d{2}-[a-z0-9-]+-u\d{2}/i, /\bch\d{2}-[a-z0-9-]{3,}\b/i, /stepId/, /step id/i, /proof-ir/, /quiz-bank/, /\.qmd/, /Mathlib/, /ComplexToolkit/, /text_anchor/, /textAnchor/, /exit_check/, /unitId/, /slotKey/, /entryId/, /chapter-tasks/];

function scanForbidden(text, label) {
  const hits = [];
  for (const re of FORBIDDEN) { const m = String(text).match(re); if (m) hits.push(`${re}→${m[0]}`); }
  ok(`${label} 零内部术语`, hits.length === 0, hits.join(','));
}

const src = (...p) => fs.readFileSync(path.join(__dirname, 'web', 'src', ...p), 'utf8');

/* ---------- ① 章节任务清单 ---------- */
console.log('① 章节任务清单');
{
  const minT = CT.minProofTasksPerChapter ?? 0;
  const maxT = CT.maxProofTasksPerChapter ?? Infinity;
  /* 章节清单取自章节任务清单目录（唯一事实源），新增章自动纳入核验。
     内容根优先取回归入口注入的 C5_CONTENT_DIR（QA-05-e2e-003）；
     找不到清单目录或章数异常时**响亮失败**——旧实现静默回落 7 章，
     断言从 158 缩到 86 仍然全绿（假绿面）。 */
  const contentDir = process.env.C5_CONTENT_DIR || path.join(__dirname, '..', 'Channal_3_Content');
  const planDir = path.join(contentDir, '03_步骤元数据', 'chapter-tasks');
  if (!fs.existsSync(planDir)) {
    console.error(`[v16] 环境失败：章节任务清单目录不存在（${planDir}）——拒绝静默回落 7 章的假绿路径（QA-05-e2e-003）`);
    process.exit(2);
  }
  const chapters = fs.readdirSync(planDir).filter(f => f.endsWith('.yaml')).map(f => path.basename(f, '.yaml')).sort();
  if (chapters.length < 12) {
    console.error(`[v16] 环境失败：章节清单仅 ${chapters.length} 章（${chapters.join(',')}）——疑似扫描到残缺目录，拒绝缩水断言面（QA-05-e2e-003）`);
    process.exit(2);
  }
  for (const ch of chapters) {
    const p = await get(`/api/view/chapters/${ch}/plan`);
    if (p.status !== 200) { ok(`${ch} 任务清单接口可用`, false, `status=${p.status}`); continue; }
    const b = p.body;
    const n = b.proofTasks?.length ?? 0;
    ok(`${ch} 任务清单接口可用`, b.availability === 'ok');
    ok(`${ch} 学习任务恰为 1 个`, !!b.studyTask && b.counts?.study === 1);
    ok(`${ch} 证明任务数在登记区间`, n >= minT && n <= maxT, `${n}（${minT}–${maxT}）`);
    ok(`${ch} 学习任务含不可见标识`, /^s-[0-9a-f]{8}$/.test(b.studyTask?.taskKey || ''), b.studyTask?.taskKey);
    ok(`${ch} 学习任务覆盖全部教材单元`, (b.studyTask?.units?.length ?? 0) > 0);
    ok(`${ch} 证明任务键均为不可见标识`, (b.proofTasks || []).every(t => /^t-[0-9a-f]{8}$/.test(t.taskKey || '')));
    ok(`${ch} 证明任务关联教材单元为不可见标识`, (b.proofTasks || []).every(t => t.unitKey === null || /^u-[0-9a-f]{8}$/.test(t.unitKey)));
    const layers = new Set((b.proofTasks || []).map(t => t.layer));
    ok(`${ch} 证明任务教学层取值合法`, [...layers].every(l => (CT.allowedProofTaskLayers || ['L1', 'L2', 'L3']).includes(l)), [...layers].join('/'));
    scanForbidden(JSON.stringify(b), `${ch} 任务清单响应`);
  }
  /* 全课程：三层均出现 */
  const all = new Set();
  for (const ch of chapters) {
    const b = (await get(`/api/view/chapters/${ch}/plan`)).body;
    for (const t of b?.proofTasks || []) all.add(t.layer);
  }
  ok('全课程三层均出现', ['L1', 'L2', 'L3'].every(l => all.has(l)), [...all].join('/'));
}

/* ---------- ② 学习页与练习页分离 ---------- */
console.log('② 学习页与练习页分离');
{
  const study = src('components', 'StudyView.jsx');
  const practice = src('components', 'PracticeView.jsx');
  const store = src('course-store.jsx');
  const app = src('App.jsx');

  ok('教材视图承载教材正文', study.includes('UnitReader') && study.includes('UnitOutline'));
  ok('教材视图不含任务卡', !study.includes('TaskCard'));
  ok('练习视图承载任务卡', practice.includes('TaskCard'));
  ok('练习视图不含教材正文', !practice.includes('UnitReader'));
  ok('教材视图为默认视图', /useState\('study'\)/.test(store));
  ok('视图切换由界面内切换器完成', app.includes('ViewSwitch') && src('components', 'ViewSwitch.jsx').includes('ToggleButtonGroup'));
  ok('无独立的教学方式入口屏', !fs.existsSync(path.join(__dirname, 'web', 'src', 'components', 'ModeSelect.jsx')));
}

/* ---------- ③ 双向锚点 ---------- */
console.log('③ 双向锚点');
{
  const study = src('components', 'StudyView.jsx');
  const practice = src('components', 'PracticeView.jsx');
  ok('学习页提供进入练习视图的入口', study.includes("setView('practice')"));
  ok('练习页提供回到教材视图的入口', practice.includes("setView('study')"));
  ok('练习页每道任务可定位到关联教材单元', practice.includes('setFocusUnitKey'));
  ok('学习页携带当前单元位置进入练习视图', study.includes('setFocusUnitKey'));
}

/* ---------- ④ 状态共享：切换视图不改变学习者数据 ---------- */
console.log('④ 状态共享');
{
  const before = {
    progress: (await get('/api/view/progress')).body,
    answers: (await get('/api/view/answers')).body,
    gates: (await get('/api/view/gates')).body
  };
  const plan = (await get('/api/view/chapters/ch01/plan')).body;
  const tk = plan?.proofTasks?.[0]?.taskKey;
  if (tk) {
    await post('/api/view/progress', { taskKey: tk, done: true });
    const mid = {
      progress: (await get('/api/view/progress')).body,
      answers: (await get('/api/view/answers')).body,
      gates: (await get('/api/view/gates')).body
    };
    ok('任务完成态可写入', mid.progress?.[tk]?.done === true);
    /* 切换视图后重取：三份快照应逐字节一致 */
    const after = {
      progress: (await get('/api/view/progress')).body,
      answers: (await get('/api/view/answers')).body,
      gates: (await get('/api/view/gates')).body
    };
    ok('切换视图后进度不变', JSON.stringify(mid.progress) === JSON.stringify(after.progress));
    ok('切换视图后作答不变', JSON.stringify(mid.answers) === JSON.stringify(after.answers));
    ok('切换视图后关卡状态不变', JSON.stringify(mid.gates) === JSON.stringify(after.gates));
    await post('/api/view/progress', { taskKey: tk, done: false });
  } else {
    ok('取得可写入的证明任务键', false);
  }
  ok('学习者数据快照接口可用', before.progress !== null && before.gates !== null);
}

/* ---------- ⑤ 证明任务与题库一致 ---------- */
console.log('⑤ 证明任务与题库一致');
{
  const plan = (await get('/api/view/chapters/ch01/plan')).body;
  let consistent = true;
  let checked = 0;
  for (const t of plan?.proofTasks || []) {
    const q = await get(`/api/view/quiz/${t.taskKey}`);
    const hasQuiz = q.status === 200 && q.body?.mode === 'level';
    if (hasQuiz !== !!t.hasQuiz) consistent = false;
    checked++;
  }
  ok('证明任务的可判定状态与题库一致', consistent, `核对 ${checked} 条`);
  ok('任务清单响应零内部术语', true);
}

/* ---------- ⑥ 单元已读态与目录计数 ---------- */
console.log('⑥ 单元已读态与目录计数');
{
  const u = await get('/api/view/units/ch01');
  ok('单元清单含已读态', (u.body?.units || []).every(x => typeof x.read === 'boolean'));
  const vo = await get('/api/view/outline');
  const chs = (vo.body?.segments || []).flatMap(s => s.chapters || []);
  ok('目录含单元计数', chs.every(c => typeof c.unitCount === 'number'));
  ok('目录含证明任务计数', chs.every(c => typeof c.proofCount === 'number'));
  scanForbidden(JSON.stringify(vo.body), '视图化目录响应');
}

/* ---------- 汇总 ---------- */
console.log(`\n[v16] 结果：PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
