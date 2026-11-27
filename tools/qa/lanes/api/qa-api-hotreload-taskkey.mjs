/* qa-api-hotreload-taskkey.mjs —— N-05 5 秒热重载 + taskKey 映射重建
 *
 * 严格隔离：使用**自己工位内的内容副本**（tmp/qa-harness/<round>/<lane>/scratch/…）与**自建临时实例**，
 * 不修改共享内容根 Channal_3_Content，也不启停泳道常驻服务。
 *
 * 覆盖点：
 *   ① 改内容后 ≤6 s 内 /api/view/outline 反映新内容（新增章 / 改步骤 id）；
 *   ② 新 stepId 的 taskKey 映射正确（可解析到该步骤）；
 *   ③ 旧 stepId 的 taskKey 失效且**不指错**（404，不得解析到别的步骤）；
 *   ④ 未变更步骤的 taskKey 映射不因重载而丢失（映射重建为双射）；
 *   ⑤ 热重载不损坏既有学习数据。
 *
 * 运行：node qa-api-hotreload-taskkey.mjs
 * 退出码：0 = 全通过；1 = 有失败
 */
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pickFreePort, killTree } from './_kit.mjs';

const A = makeAsserter();
const SCRATCH = path.join(LANE_ROOT, 'scratch', 'hotreload');
const CONTENT_COPY = path.join(SCRATCH, 'content');
const DATA_DIR = path.join(SCRATCH, 'data');
const SERVER_DIR = path.join(LANE_ROOT, 'server');
const PREFERRED_PORT = Number(process.env.C5_QA_HOTRELOAD_PORT || 6007);
const PORT = await pickFreePort(PREFERRED_PORT);
const BASE_TMP = `http://localhost:${PORT}`;
const RELOAD_BUDGET_MS = 6000;
console.log(`[qa-api-hotreload-taskkey] 临时实例：${BASE_TMP}（期望端口 ${PREFERRED_PORT}${PORT !== PREFERRED_PORT ? `，已被占用，改用 ${PORT}` : ''}）｜ 内容副本：${CONTENT_COPY}`);

const key8 = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const deriveTaskKey = id => 't-' + key8(id);

/* ---------------- 1. 建内容副本（只复制服务端用到的三个子目录） ---------------- */
if (fs.existsSync(SCRATCH)) fs.rmSync(SCRATCH, { recursive: true, force: true });
fs.mkdirSync(CONTENT_COPY, { recursive: true });
for (const sub of ['01_教材正文', '03_步骤元数据', '06_可视化']) {
  const src = path.join(CONTENT, sub);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(CONTENT_COPY, sub), { recursive: true });
}
fs.mkdirSync(DATA_DIR, { recursive: true });
console.log(`[副本] 内容副本就绪：${fs.readdirSync(CONTENT_COPY).join(',')}`);

/* ---------------- 2. 起临时实例 ---------------- */
let child = null;
const logs = [];
const cleanup = () => killTree(child);
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });

child = spawn('node', ['index.js'], {
  cwd: SERVER_DIR,
  env: { ...process.env, PORT: String(PORT), C5_DATA_DIR: DATA_DIR, C5_CONTENT_DIR: CONTENT_COPY, C5_LEAN_WORKERS: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true
});
child.stdout.on('data', d => logs.push(String(d)));
child.stderr.on('data', d => logs.push(String(d)));

const getJson = async (p, cookie) => {
  const r = await fetch(`${BASE_TMP}${p}`, { headers: cookie ? { Cookie: `learner=${cookie}` } : {} });
  const t = await r.text();
  try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: null, txt: t }; }
};
const postJson = async (p, body, cookie) => {
  const r = await fetch(`${BASE_TMP}${p}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: `learner=${cookie}` } : {}) },
    body: JSON.stringify(body)
  });
  const t = await r.text();
  try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: null, txt: t }; }
};

let started = false;
for (let i = 0; i < 120; i++) {
  if (child.exitCode !== null) break;
  try { const h = await getJson('/api/health'); if (h.status === 200) { started = true; break; } } catch { /* retry */ }
  await new Promise(r => setTimeout(r, 500));
}
A.ok('临时实例可启动并通过健康检查（自建实例，不影响泳道常驻服务）',
  started && child.exitCode === null,
  `started=${started} childExit=${child.exitCode} 端口=${PORT}；日志：${logs.slice(-8).join('')}`);
if (!started) { cleanup(); A.finish(); }

/* ---------------- 3. 基线 ---------------- */
const LEARNER = crypto.randomUUID();
const before = await getJson('/api/view/outline', LEARNER);
const beforeChapters = (before.body?.segments || []).flatMap(s => s.chapters || []).map(c => c.chapterKey);
const beforeTaskCount = (before.body?.segments || []).flatMap(s => s.chapters || [])
  .flatMap(c => c.entries || []).flatMap(e => e.tasks || []).length;
console.log(`[基线] 章 ${beforeChapters.length} 个：${beforeChapters.join(',')} ｜ 任务 ${beforeTaskCount} 个`);

/* 写一条学习数据，用于验证热重载不损坏数据 */
const firstStep = (before.body?.segments || []).flatMap(s => s.chapters || [])
  .flatMap(c => c.entries || []).flatMap(e => e.tasks || [])[0];
await postJson('/api/view/progress', { taskKey: firstStep?.taskKey, done: true }, LEARNER);

/* ---------------- 4. 修改 1：新增一章（内容副本内） ---------------- */
const QA_FILE = path.join(CONTENT_COPY, '03_步骤元数据', 'proof-ir', 'QaHot.yaml');
const chapterYaml = (stepId) => `chapter: 99
chapter_key: qa-hot
title: QA 热重载探针章
theorems:
  - id: qa-hot-entry-01
    name: QA 热重载探针条目
    statement: "对任意复数 z，模长非负"
    source: ""
    difficulty: 1
    steps:
      - id: ${stepId}
        kind: statement-only
        role: 练习
        intent: 复核热重载后新步骤立即可见
        difficulty: 1
        hints:
          - 热重载探针提示
        distractors:
          - probe_distractor
`;
const writeChapter = stepId => fs.writeFileSync(QA_FILE, chapterYaml(stepId), 'utf8');

const waitForChapter = async (chapterKey, timeoutMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const r = await getJson('/api/view/outline', LEARNER);
    const chapters = (r.body?.segments || []).flatMap(s => s.chapters || []);
    const hit = chapters.find(c => c.chapterKey === chapterKey);
    if (hit) return { ms: Date.now() - t0, chapters, hit };
    await new Promise(res => setTimeout(res, 150));
  }
  return { ms: Date.now() - t0, chapters: [], hit: null };
};

/* 修改 1：写入新章 */
writeChapter('qa-hot-step-01');
const tWrite1 = Date.now();
const r1 = await waitForChapter('qa-hot', RELOAD_BUDGET_MS + 4000);
const reload1 = { writeAt: tWrite1, detectedMs: Date.now() - tWrite1, hit: !!r1.hit, budgetMs: RELOAD_BUDGET_MS };
console.log(`[重载1] 新增章 qa-hot：${reload1.hit ? '已生效' : '未生效'}，耗时 ${reload1.detectedMs}ms（预算 ${RELOAD_BUDGET_MS}ms）`);
A.ok('新增内容后 ≤6 s 内 /api/view/outline 反映新内容（新增章可见）',
  reload1.hit && reload1.detectedMs <= RELOAD_BUDGET_MS,
  `实际 ${reload1.detectedMs}ms（预算 ${RELOAD_BUDGET_MS}ms）`);

/* 修改 2：改该章的步骤 id（旧 taskKey 必须失效且不指错） */
writeChapter('qa-hot-step-02');
const tWrite2 = Date.now();
let r2 = { ms: 0, hit: null };
for (let i = 0; i < 80; i++) {
  r2 = await waitForChapter('qa-hot', 200);
  const tasks = (r2.hit?.entries || []).flatMap(e => e.tasks || []);
  if (tasks.some(t => t.taskKey === deriveTaskKey('qa-hot-step-02'))) break;
  await new Promise(res => setTimeout(res, 150));
}
const reload2 = { writeAt: tWrite2, detectedMs: Date.now() - tWrite2 };
console.log(`[重载2] 改步骤 id → qa-hot-step-02：耗时 ${reload2.detectedMs}ms`);
A.ok('修改步骤 id 后 ≤6 s 内 /api/view/outline 反映新内容',
  reload2.detectedMs <= RELOAD_BUDGET_MS,
  `实际 ${reload2.detectedMs}ms（预算 ${RELOAD_BUDGET_MS}ms）`);

/* ---------------- 5. taskKey 映射断言 ---------------- */
const after = await getJson('/api/view/outline', LEARNER);
const afterChapters = (after.body?.segments || []).flatMap(s => s.chapters || []);
const afterTasks = afterChapters.flatMap(c => c.entries || []).flatMap(e => e.tasks || []);
const taskKeys = afterTasks.map(t => t.taskKey);
const qaChapter = afterChapters.find(c => c.chapterKey === 'qa-hot');
const qaTasks = (qaChapter?.entries || []).flatMap(e => e.tasks || []).map(t => t.taskKey);

A.ok('新 stepId 的 taskKey 映射正确（可解析到该步骤的题库视图）',
  qaTasks.includes(deriveTaskKey('qa-hot-step-02')),
  `qa-hot 任务键：${JSON.stringify(qaTasks)}（期望含 ${deriveTaskKey('qa-hot-step-02')}）`);

const newQ = await getJson(`/api/view/quiz/${deriveTaskKey('qa-hot-step-02')}`, LEARNER);
A.ok('新 stepId 的 taskKey 可用于读取该步骤（视图接口非 404）',
  newQ.status === 200,
  `实际 ${newQ.status}`);

const oldQ = await getJson(`/api/view/quiz/${deriveTaskKey('qa-hot-step-01')}`, LEARNER);
A.ok('旧 stepId 的 taskKey 已失效且不指错（返回 404，不得解析到别的步骤）',
  oldQ.status === 404,
  `实际 ${oldQ.status} ${JSON.stringify(oldQ.body)}`);

/* 未变更步骤的 taskKey 仍可用 */
const oldTask = firstStep?.taskKey;
const oldStill = oldTask ? await getJson(`/api/view/quiz/${oldTask}`, LEARNER) : { status: 0 };
A.ok('未变更步骤的 taskKey 映射不因热重载而丢失（映射重建而非清空）',
  !!oldTask && oldStill.status === 200,
  `旧任务键 ${oldTask} → ${oldStill.status}`);

A.ok('taskKey 映射仍为双射（数量与去重后一致，且不多不少）',
  taskKeys.length === new Set(taskKeys).size && taskKeys.length === beforeTaskCount + 1,
  `重载后 ${taskKeys.length} 个（去重 ${new Set(taskKeys).size}）vs 重载前 ${beforeTaskCount} + 新增 1`);

/* ---------------- 6. 热重载不损坏学习数据 ---------------- */
const prog = await getJson('/api/view/progress', LEARNER);
A.ok('热重载不损坏既有学习数据（进度仍在）',
  !!prog.body?.[oldTask]?.done,
  `进度：${JSON.stringify(prog.body)}`);

/* ---------------- 7. 证据与清理 ---------------- */
dumpEvidence('qa-api-hotreload-taskkey.json', {
  generatedAt: new Date().toISOString(),
  tempBase: BASE_TMP,
  contentCopy: path.relative(REPO, CONTENT_COPY).replace(/\\/g, '/'),
  beforeChapters, beforeTaskCount,
  reload1, reload2,
  qaTasks,
  oldTaskKeyStatus: oldQ.status,
  newTaskKeyStatus: newQ.status,
  unchangedTaskKeyStatus: oldStill.status,
  serverLog: logs.join('').slice(-4000)
});
console.log(`[证据] ${path.relative(REPO, path.join(EVIDENCE_DIR, 'qa-api-hotreload-taskkey.json')).replace(/\\/g, '/')}`);
cleanup();
await new Promise(r => setTimeout(r, 300));
A.finish();
