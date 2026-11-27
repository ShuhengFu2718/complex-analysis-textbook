/* qa-content-difficulty-gate.mjs —— 章节任务清单 difficulty 越界自动拦截（round-02 · C-07）
 *
 * 历史：round-02 时 77/227 越出 1–3 区间且无校验。release_v161 ADJ-MA-01 口径修正：
 *   规范区间改为 **1–5**（内容扩至 14 章后难度分档延伸；实测分布 1×29/2×53/3×68/4×55/5×22 全部落入新区间），
 *   门禁对越界（含缺失/非整数）仍必须报红——注入实验改用 6。
 *
 * 两层判据：
 *   ① 内容侧：统计越界条目（逐条带文件 + 序号 + 取值），确认「越界事实」本身可定位；
 *   ② 门禁侧（决定性）：在**自己工位内的内容副本**上注入一个 difficulty=6，
 *      跑 tools/verify-content.mjs（指向副本），门禁必须变红且报出该条 difficulty 越界。
 *      不红 ⇒ 门禁对 difficulty 取值域无任何自动校验（越界内容可以长期存活）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { CT_DIR, listYaml, readYamlFile, yaml } from './qa-content-lib.mjs';

const A = makeAsserter();

/* 《章节任务清单规范》§1.1 字段表：proofTasks[].difficulty 必填｜整数｜1–5（ADJ-MA-01） */
const RANGE = [1, 5];

const files = listYaml(CT_DIR);
const rows = [];
const violations = [];
const dist = {};
for (const f of files) {
  const d = readYamlFile(path.join(CT_DIR, f));
  (d.proofTasks || []).forEach((t, i) => {
    const v = t.difficulty;
    dist[v] = (dist[v] || 0) + 1;
    const rec = { file: f, index: i, stepId: t.stepId, difficulty: v, layer: t.layer };
    rows.push(rec);
    if (typeof v !== 'number' || !Number.isInteger(v) || v < RANGE[0] || v > RANGE[1]) {
      violations.push(rec);
    }
  });
}
const byFile = {};
for (const v of violations) byFile[v.file] = (byFile[v.file] || 0) + 1;

/* ---------------- 门禁注入实验（内容副本在工位内，共享根只读） ---------------- */
const gateScript = path.join(LANE_ROOT, 'tools', 'verify-content.mjs');
const workRoot = path.join(LANE_ROOT, 'tmp-content-copy-difficulty');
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
    try { fs.symlinkSync(path.join(unitsSrc, name), path.join(unitsDst, name), 'junction'); }
    catch { fs.cpSync(path.join(unitsSrc, name), path.join(unitsDst, name), { recursive: true }); }
  }
}
function runGate(contentDir) {
  const r = spawnSync(process.execPath, [gateScript], {
    cwd: LANE_ROOT, encoding: 'utf8', env: { ...process.env, C5_CONTENT_DIR: contentDir },
    maxBuffer: 32 * 1024 * 1024
  });
  return { exitCode: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
}
let injection = null;
try {
  buildCopy();
  const baseline = runGate(workRoot);
  /* 注入：把第一个证明任务的 difficulty 改成 5（越界）——用 YAML 反序列化再序列化，
     保证改的确实是 proofTasks[0].difficulty（而不是别的 difficulty 字段） */
  const ctDir = path.join(workRoot, '03_步骤元数据', 'chapter-tasks');
  const target = fs.readdirSync(ctDir).filter(x => x.endsWith('.yaml')).sort()[0];
  const ctFile = path.join(ctDir, target);
  const doc = readYamlFile(ctFile);
  const victim = (doc.proofTasks || [])[0];
  const before = victim?.difficulty;
  doc.proofTasks[0].difficulty = 6;
  fs.writeFileSync(ctFile, yaml.dump(doc, { lineWidth: 200, noRefs: true }), 'utf8');
  /* 注入是否真的落地（复读校验） */
  const reread = readYamlFile(ctFile);
  const landed = reread.proofTasks?.[0]?.difficulty === 6;
  const after = runGate(workRoot);
  const all = after.stdout + after.stderr;
  injection = {
    target, victimStepId: victim?.stepId, before, injectedValue: 6, injectionLanded: landed,
    baselineExitCode: baseline.exitCode,
    afterExitCode: after.exitCode,
    gateTurnsRed: after.exitCode !== 0,
    reportsDifficulty: /difficulty/.test(all),
    reportSnippet: (all.match(/^.*difficulty.*$/gm) || []).slice(0, 6),
    stdout: after.stdout.slice(0, 1500), stderr: after.stderr.slice(0, 1500)
  };
} catch (e) {
  injection = { error: e.message };
} finally {
  try { fs.rmSync(workRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}

/* 门禁源码静态佐证：是否存在 difficulty 取值域断言 */
const gateSource = fs.readFileSync(gateScript, 'utf8');
const gateStatic = {
  mentionsDifficulty: /difficulty/.test(gateSource),
  hasRangeAssertion: /difficulty[^\n]*(<|>|<=|>=)[^\n]*5/.test(gateSource)
};

dumpEvidence('difficulty-gate.json', {
  range: RANGE, total: rows.length, violations: violations.length,
  distribution: dist, byFile, violationsDetail: violations,
  injection, gateStatic
});

/* ---------------- 断言 ---------------- */
A.ok('章节任务清单 proofTasks[].difficulty 取值全部落在规范区间 1–5（ADJ-MA-01）',
  violations.length === 0,
  `越界 ${violations.length}/${rows.length} 条，分布 ${JSON.stringify(dist)}；例：${violations.slice(0, 3).map(v => `${v.file}#${v.index}(${v.stepId})=${v.difficulty}`).join('；')}`);
A.ok('越界条目逐条可定位（文件 + 序号 + 步骤 + 取值）',
  violations.every(v => v.file && v.index !== undefined && v.stepId && v.difficulty !== undefined),
  `缺定位字段 ${violations.filter(v => !(v.file && v.stepId)).length} 条`);
A.ok('门禁对 difficulty 取值域有静态断言（verify-content.mjs 检查 1–5）',
  gateStatic.hasRangeAssertion,
  `verify-content.mjs 中出现 difficulty：${gateStatic.mentionsDifficulty}；存在区间断言：${gateStatic.hasRangeAssertion}`);
A.ok('门禁注入实验：注入 difficulty=6（越出 1–5）后 verify-content.mjs 必须变红',
  !!injection && injection.injectionLanded === true && injection.gateTurnsRed === true,
  injection && injection.error ? `实验失败：${injection.error}`
    : `注入落地 ${injection?.injectionLanded}；注入前退出码 ${injection?.baselineExitCode} → 注入后 ${injection?.afterExitCode}；报出 difficulty：${injection?.reportsDifficulty}`);
A.ok('门禁变红的原因确为 difficulty 越界（而非其它无关问题）',
  !!injection && injection.reportsDifficulty === true,
  `注入后门禁输出未提及 difficulty；注入前退出码 ${injection?.baselineExitCode}`);

console.log(`[difficulty-gate] 证明任务 ${rows.length} 条，difficulty 越界 ${violations.length} 条，分布 ${JSON.stringify(dist)}`);
console.log(`[difficulty-gate] 越界分布（按章）：${JSON.stringify(byFile)}`);
console.log(`[difficulty-gate] 注入实验：${injection?.gateTurnsRed ? '门禁变红 ✓' : '门禁未变红 ✗'}（注入前 ${injection?.baselineExitCode} → 注入后 ${injection?.afterExitCode}）`);
console.log(`[difficulty-gate] 证据：${path.join(EVIDENCE_DIR, 'difficulty-gate.json')}`);
A.finish();
