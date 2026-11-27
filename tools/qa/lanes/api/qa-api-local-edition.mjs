/* qa-api-local-edition.mjs —— L2 API 契约：本地版（edition=local）数据清除与身份保留
 *
 * 目标服务：本地版实例（edition.json: edition=local / identity=local-file / dataManagement=true）
 *   基址发现（不硬编码端口）：
 *     ① 环境变量 C5_LOCAL_BASE_URL 优先
 *     ② 否则从泳道工位日志 logs/server-local.out.log 的启动行中解析
 *     ③ 都拿不到 → **自建临时本地版实例**（round-06 修复，QA-05/04 连续两轮 BLOCKED 的收口）：
 *        与 qa-api-local-web-parity 同手法 —— 复制工位 server/ 代码、独立数据目录、
 *        写 edition=local 的 edition.json、空闲端口起服务、健康检查就绪后开测；
 *        自建失败才记 BLOCKED（退出码 2），既不算通过也不算失败。
 *   自建实例全程隔离：数据目录在工位 scratch/ 下，测完杀进程树（process 'exit' 钩子兜底）。
 *
 * 覆盖点：
 *   ① 发行版下发：edition=local / dataManagement=true / editionLabel=本地版
 *   ② 身份与 cookie 无关（local-file 身份）：换任意 cookie 仍是同一学习者
 *   ③ purge 按类清除：只清指定类，其它类不受影响
 *   ④ purge 全部：十类封闭枚举全部清空
 *   ⑤ purge 后身份保留（learnerId 不变）
 *   ⑥ purge 后等价于全新学习者
 *   ⑦ 越界类别 / 空类别 / 非数组 → 400
 *   ⑧ purge 不得损坏课程与题库（用 purge 前快照对比，不硬编码章数）
 *
 * 约束（只测不改）：只调用 API，不改任何仓库文件；不触碰判卷链路。
 *
 * 运行：node qa-api-local-edition.mjs
 * 退出码：0 = 全通过；1 = 有失败断言；2 = BLOCKED（环境不满足）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { LANE_ROOT, REPO, ROUND, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { pickFreePort, killTree } from './_kit.mjs';

/* ---------------- 本地版基址发现（不硬编码端口） ---------------- */

/** 从某份服务启动日志中解析基址 */
function baseFromLog(logPath) {
  try {
    const txt = fs.readFileSync(logPath, 'utf8');
    const m = txt.match(/on (https?:\/\/[^\s（(]+)/);
    return m ? m[1].replace(/\/+$/, '') : null;
  } catch { return null; }
}

/** 候选日志：① 泳道工位 logs/ ② 同轮次各泳道工位 logs/（脚本在仓库内直跑时工位根解析不到时的兜底） */
function candidateLogs() {
  const out = [path.join(LANE_ROOT, 'logs', 'server-local.out.log')];
  const roundRoot = path.join(REPO, 'tmp', 'qa-harness', ROUND);
  try {
    for (const lane of fs.readdirSync(roundRoot)) {
      const p = path.join(roundRoot, lane, 'logs', 'server-local.out.log');
      if (!out.includes(p)) out.push(p);
    }
  } catch { /* 轮次目录不存在则无兜底 */ }
  return out;
}

let LOCAL_BASE = null;
let selfBuilt = null;      /* 自建实例信息：{ port, dataDir, serverDir, pid }（null = 外部实例） */
let blockedReason = null;

const envBase = process.env.C5_LOCAL_BASE_URL;
if (envBase) {
  LOCAL_BASE = envBase.replace(/\/+$/, '');
} else {
  for (const log of candidateLogs()) {
    const b = baseFromLog(log);
    if (b) { LOCAL_BASE = b; break; }
  }
}

if (!LOCAL_BASE) {
  /* ---------- ③ 自建临时本地版实例（隔离数据目录，测完回收） ----------
   * 手法与 qa-api-local-web-parity 一致：复制工位 server/ 代码（剥掉 web 版 edition.json /
   * package 清单）、写 edition=local 的 edition.json、空闲端口起 node index.js、轮询 /api/health。
   * v15-constants.js 读 `<server>/../v15-registry.json` —— 副本父目录 = LANE_ROOT，工位已带，无需复制。 */
  const SCRATCH = path.join(LANE_ROOT, 'scratch', 'local-edition-run');
  const LOCAL_SERVER_DIR = path.join(LANE_ROOT, 'server', 'local-edition-run');
  const DATA_DIR = path.join(SCRATCH, 'data');
  const PORT = await pickFreePort(6007);
  if (!PORT) {
    blockedReason = '自建本地版实例失败：无空闲端口（6007 及备选全部被占）';
  } else {
    try {
      fs.rmSync(SCRATCH, { recursive: true, force: true });
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.mkdirSync(LOCAL_SERVER_DIR, { recursive: true });
      const SERVER_SRC = path.join(LANE_ROOT, 'server');
      for (const name of fs.readdirSync(SERVER_SRC)) {
        if (!/\.(js|mjs|json)$/.test(name)) continue;
        if (name === 'edition.json' || name === 'package.json' || name === 'package-lock.json') continue;
        fs.copyFileSync(path.join(SERVER_SRC, name), path.join(LOCAL_SERVER_DIR, name));
      }
      const ver = (() => { try { return fs.readFileSync(path.join(LANE_ROOT, 'VERSION'), 'utf8').trim(); } catch { return '0.0.0'; } })();
      fs.writeFileSync(path.join(LOCAL_SERVER_DIR, 'edition.json'), JSON.stringify({
        edition: 'local', identity: 'local-file', dataManagement: true,
        about: {
          version: ver, editionLabel: '本地版',
          dataLocations: ['本机分桶文件 server/data/learners/<id>.json'],
          purgeNote: '本版为本地版：可按类清除学习数据。'
        }
      }, null, 2), 'utf8');

      const logs = [];
      const child = spawn('node', ['index.js'], {
        cwd: LOCAL_SERVER_DIR,
        env: { ...process.env, PORT: String(PORT), C5_DATA_DIR: DATA_DIR, C5_CONTENT_DIR: CONTENT, C5_LEAN_WORKERS: '0' },
        stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
      });
      child.stdout.on('data', d => logs.push(String(d)));
      child.stderr.on('data', d => logs.push(String(d)));
      process.on('exit', () => killTree(child));            /* A.finish() → process.exit 也会触发，收尾不漏 */
      process.on('SIGINT', () => { killTree(child); process.exit(130); });

      let started = false;
      for (let i = 0; i < 120 && child.exitCode === null; i++) {
        try {
          const r = await fetch(`http://localhost:${PORT}/api/health`);
          if (r.status === 200) { started = true; break; }
        } catch { /* retry */ }
        await new Promise(rr => setTimeout(rr, 500));
      }
      if (started) {
        LOCAL_BASE = `http://localhost:${PORT}`;
        selfBuilt = { port: PORT, dataDir: DATA_DIR, serverDir: LOCAL_SERVER_DIR, pid: child.pid };
      } else {
        blockedReason = `自建本地版实例未通过健康检查（childExit=${child.exitCode}）；启动日志尾部：${logs.join('').slice(-600)}`;
        killTree(child);
      }
    } catch (e) {
      blockedReason = `自建本地版实例异常：${e && e.message}`;
    }
  }
}

if (!LOCAL_BASE) {
  console.error(`BLOCKED: ${blockedReason || '未发现本地版实例基址（既无 C5_LOCAL_BASE_URL，也无 logs/server-local.out.log 启动记录）'}`);
  console.error('BLOCKED: 本地版数据清除用例未执行（既不计通过也不计失败）');
  process.exit(2);
}

console.log(`[qa-api-local-edition] 端点：${LOCAL_BASE}${selfBuilt ? `（自建临时实例 :${selfBuilt.port}，测完自动回收）` : '（外部实例）'}`);

const A = makeAsserter();
const ok = (name, cond, extra = '') => {
  const r = A.ok(name, cond, extra);
  if (!r) console.log(`FAIL ${name}${extra ? ' — ' + extra : ''}`);
  return r;
};

/* ---------------- HTTP 助手 ---------------- */

const J = async r => {
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { __notJson: t.slice(0, 200) }; }
};
const call = async (p, { method = 'GET', body } = {}) => {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${LOCAL_BASE}${p}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: r.status, ct: r.headers.get('content-type') || '', body: await J(r) };
};
const get = async p => (await call(p)).body;
const post = async (p, body) => call(p, { method: 'POST', body });

/* ---------------- ① 发行版下发 ---------------- */

const ed = await get('/api/edition');
ok('本地版：/api/edition 下发 edition=local', ed?.edition === 'local', JSON.stringify(ed));
ok('本地版：/api/edition 下发 dataManagement=true', ed?.dataManagement === true, JSON.stringify(ed));
ok('本地版：/api/edition 下发 editionLabel=本地版', ed?.about?.editionLabel === '本地版', JSON.stringify(ed?.about));

/* ---------------- ② 身份与 cookie 无关 ---------------- */

const me1 = await get('/api/me');
const me2 = await (await call('/api/me', { })).body;   /* 本地版不带 cookie */
const me3 = (await fetch(`${LOCAL_BASE}/api/me`, { headers: { Cookie: 'learner=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' } }).then(r => r.json()));
ok('本地版：身份与 cookie 无关（不带 cookie 与带任意 cookie 同一人）',
  me1?.learnerId === me3?.learnerId && me1?.learnerId === me2?.learnerId,
  `me1=${JSON.stringify(me1)} me3=${JSON.stringify(me3)}`);

/* ---------------- 前置：真实标识与课程快照 ---------------- */

const outlineBefore = await get('/api/outline');
const chapters = outlineBefore?.chapters || [];
const stepId = chapters[0]?.entries?.[0]?.steps?.[0]?.id;
const entryId = chapters[0]?.entries?.[0]?.id;
ok('前置数据：本地版可读课程目录', chapters.length > 0 && !!stepId && !!entryId,
  `章数=${chapters.length} stepId=${stepId} entryId=${entryId}`);

let blankSlot = null;
let quizStepId = null;
{
  let scanned = 0;
  outer:
  for (const c of chapters) {
    for (const e of c.entries || []) {
      for (const s of e.steps || []) {
        if (scanned++ >= 40) break outer;
        const q = await get(`/api/quiz/${s.id}`);
        if (q?.mode === 'level' && !quizStepId) quizStepId = s.id;
        if (q?.blanks?.length && !blankSlot) {
          blankSlot = { stepId: s.id, layer: q.blanks[0].layer, slotKey: q.blanks[0].slotKey };
        }
        if (quizStepId && blankSlot) break outer;
      }
    }
  }
}
ok('前置数据：本地版可读题库（有 level 题与填空槽位）', !!quizStepId && !!blankSlot,
  `quizStep=${quizStepId} slot=${JSON.stringify(blankSlot)}`);

const h8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const entryKey = entryId ? 'e-' + h8(entryId) : null;

/* ---------------- 造数据 ---------------- */

await post('/api/progress', { stepId, done: true });
await post('/api/notes', { stepId, text: '本地版探针笔记' });
await post('/api/bookmarks', { entryId });
if (blankSlot) {
  await post('/api/answers', {
    stepId: blankSlot.stepId, layer: blankSlot.layer, slotKey: blankSlot.slotKey, text: '本地版答案'
  });
}
await post('/api/learnmode', { learnMode: 'L3' });
await post('/api/view/gates', { scopeKey: entryKey, gate: 'read', done: true });
await post('/api/view/learnentry', { learningEntry: 'lean' });
await post('/api/discussions', { chapterKey: chapters[0]?.key || 'ch03', text: '本地版讨论探针' });

const seeded = {
  progress: Object.keys(await get('/api/progress') || {}).length,
  notes: (await get('/api/notes') || []).length,
  bookmarks: (await get('/api/bookmarks') || []).length,
  answers: Object.keys(await get('/api/answers') || {}).length,
  learnMode: (await get('/api/learnmode'))?.learnMode,
  gates: Object.keys(await get('/api/view/gates') || {}).length,
  learningEntry: (await get('/api/view/learnentry'))?.learningEntry,
  discussions: (await get('/api/discussions') || []).length
};
ok('前置数据：本地版各类数据均已写入',
  seeded.progress > 0 && seeded.notes > 0 && seeded.bookmarks > 0 && seeded.answers > 0
  && seeded.learnMode === 'L3' && seeded.gates > 0 && seeded.learningEntry === 'lean' && seeded.discussions > 0,
  JSON.stringify(seeded));

/* ---------------- ③ purge 按类 ---------------- */

const pr1 = await post('/api/purge', { categories: ['progress'] });
ok('purge 按类：清除 progress 返回 200 且结果 ok', pr1.status === 200 && pr1.body?.results?.[0]?.ok === true,
  `实际 ${pr1.status} ${JSON.stringify(pr1.body)}`);
ok('purge 按类：progress 已清空', Object.keys(await get('/api/progress') || {}).length === 0);
ok('purge 按类：notes 未被 progress 清除波及', (await get('/api/notes') || []).length === seeded.notes,
  `notes=${(await get('/api/notes') || []).length} 期望 ${seeded.notes}`);
ok('purge 按类：bookmarks 未被 progress 清除波及', (await get('/api/bookmarks') || []).length === seeded.bookmarks);
ok('purge 按类：answers 未被 progress 清除波及', Object.keys(await get('/api/answers') || {}).length === seeded.answers);
ok('purge 按类：learnMode 未被 progress 清除波及', (await get('/api/learnmode'))?.learnMode === 'L3');
ok('purge 按类：gates 未被 progress 清除波及', Object.keys(await get('/api/view/gates') || {}).length === seeded.gates);
ok('purge 按类：learningEntry 未被 progress 清除波及', (await get('/api/view/learnentry'))?.learningEntry === 'lean');

const pr2 = await post('/api/purge', { categories: ['notes'] });
ok('purge 按类：清除 notes 返回 200 且结果 ok', pr2.status === 200 && pr2.body?.results?.[0]?.ok === true,
  `实际 ${pr2.status} ${JSON.stringify(pr2.body)}`);
ok('purge 按类：notes 已清空', (await get('/api/notes') || []).length === 0);
ok('purge 按类：bookmarks 未被 notes 清除波及', (await get('/api/bookmarks') || []).length === seeded.bookmarks);

/* ---------------- ⑦ 越界类别 ---------------- */

const badCat = await post('/api/purge', { categories: ['nope'] });
ok('purge 越界：未知类别 → 400', badCat.status === 400, `实际 ${badCat.status} ${JSON.stringify(badCat.body)}`);
const mixedCat = await post('/api/purge', { categories: ['progress', 'nope'] });
ok('purge 越界：合法与非法类别混合 → 400（整体拒绝）', mixedCat.status === 400,
  `实际 ${mixedCat.status} ${JSON.stringify(mixedCat.body)}`);
const emptyCat = await post('/api/purge', { categories: [] });
ok('purge 越界：空类别数组 → 400', emptyCat.status === 400, `实际 ${emptyCat.status} ${JSON.stringify(emptyCat.body)}`);
const notArray = await post('/api/purge', { categories: 'progress' });
ok('purge 越界：categories 非数组 → 400', notArray.status === 400, `实际 ${notArray.status} ${JSON.stringify(notArray.body)}`);

/* ---------------- ④⑤⑥ purge 全部 + 身份保留 + 等价全新 ---------------- */

const ALL_CATS = ['progress', 'notes', 'bookmarks', 'answers', 'learnMode', 'learningEntry', 'logicAnswers', 'gates', 'discussions', 'judgeTemp'];
const prAll = await post('/api/purge', { categories: ALL_CATS });
ok('purge 全部：十类封闭枚举全部返回 ok',
  prAll.status === 200 && prAll.body?.results?.length === ALL_CATS.length
  && prAll.body.results.every(r => r.ok === true),
  `实际 ${prAll.status} 结果数=${prAll.body?.results?.length} ${JSON.stringify(prAll.body)}`);

const meAfter = await get('/api/me');
ok('purge 全部：身份保留（learnerId 不变）', meAfter?.learnerId === me1?.learnerId,
  `清前 ${me1?.learnerId} -> 清后 ${meAfter?.learnerId}`);

ok('purge 全部：progress 已清空', Object.keys(await get('/api/progress') || {}).length === 0);
ok('purge 全部：notes 已清空', (await get('/api/notes') || []).length === 0);
ok('purge 全部：bookmarks 已清空', (await get('/api/bookmarks') || []).length === 0);
ok('purge 全部：answers 已清空', Object.keys(await get('/api/answers') || {}).length === 0);
ok('purge 全部：learnMode 已清空', (await get('/api/learnmode'))?.learnMode === null,
  JSON.stringify(await get('/api/learnmode')));
ok('purge 全部：gates 已清空', Object.keys(await get('/api/view/gates') || {}).length === 0);
ok('purge 全部：learningEntry 已清空', (await get('/api/view/learnentry'))?.learningEntry === null);
ok('purge 全部：discussions 已清空', (await get('/api/discussions') || []).length === 0);
ok('purge 全部：等价于全新学习者（工程侧 + 视图侧均为空）',
  Object.keys(await get('/api/progress') || {}).length === 0
  && (await get('/api/notes') || []).length === 0
  && (await get('/api/bookmarks') || []).length === 0
  && Object.keys(await get('/api/answers') || {}).length === 0
  && Object.keys(await get('/api/view/progress') || {}).length === 0
  && (await get('/api/view/notes') || []).length === 0
  && (await get('/api/view/bookmarks') || []).length === 0);

/* ---------------- ⑧ 课程与题库完好 ---------------- */

const outlineAfter = await get('/api/outline');
ok('purge 全部：课程目录完好（章数与清空前一致）',
  (outlineAfter?.chapters || []).length === chapters.length,
  `清前 ${chapters.length} -> 清后 ${(outlineAfter?.chapters || []).length}`);
ok('purge 全部：课程条目完好（首章条目 id 一致）',
  outlineAfter?.chapters?.[0]?.entries?.[0]?.id === chapters[0]?.entries?.[0]?.id);
if (quizStepId) {
  const q = await get(`/api/quiz/${quizStepId}`);
  ok('purge 全部：题库完好（quiz 仍为 level 且骨架未丢）',
    q?.mode === 'level' && !!q?.skeleton, JSON.stringify({ mode: q?.mode, holes: q?.holes?.length }));
}

/* ---------------- 证据落盘 ---------------- */

dumpEvidence('qa-api-local-edition.evidence.json', {
  localBase: LOCAL_BASE,
  selfBuilt,
  edition: ed,
  identity: { before: me1?.learnerId, after: meAfter?.learnerId },
  seeded,
  purgeProgress: pr1.body, purgeNotes: pr2.body, purgeAll: prAll.body,
  badCategory: { status: badCat.status, body: badCat.body },
  course: { chaptersBefore: chapters.length, chaptersAfter: (outlineAfter?.chapters || []).length }
});

A.finish();
