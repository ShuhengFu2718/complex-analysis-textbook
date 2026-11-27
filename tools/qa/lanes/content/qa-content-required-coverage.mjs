/* qa-content-required-coverage.mjs —— 登记项 requiredCoverage 的自动校验（round-02 · C-04）
 *
 * 目标（ideas.md「Content」段 ★ C-04）：
 *   「共形映射示例」登记了但无对应可视化，且无任何自动化校验
 *   → 每条 requiredCoverage 都有可执行校验：缺项即红。
 *
 * 两层判据：
 *   ① 覆盖判据（内容侧）：登记的每个覆盖对象，至少有一条**已过质量门**的可视化条目
 *      在 title / caption / altText / elementLabels / serves.note 中同时含其全部特征词。
 *   ② 门禁判据（工程侧）：tools/verify-content.mjs 必须对 requiredCoverage 做逐项校验
 *      （当前只校验 minItems）——用**注入实验**证明：往内容副本里删掉一条覆盖对象对应的
 *      可视化登记，门禁必须变红；不红即「登记了但没人检查」。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { REGISTRY, VIZ_DIR, readYamlFile, yaml } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 覆盖对象 → 特征词（随脚本归档，便于后续轮次调整口径） ---------------- */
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

const indexFile = path.join(VIZ_DIR, 'index.yaml');
const doc = readYamlFile(indexFile);
const items = Array.isArray(doc) ? doc : (doc?.items || []);
const gatePass = v => !!(v.caption && v.altText && v.gate
  && v.gate.mathCorrect === true && v.gate.labeled === true && v.gate.readable === true && v.gate.gainful === true);
const online = items.filter(gatePass);

const requiredCoverage = REGISTRY.visualization?.requiredCoverage || [];
const coverageReport = requiredCoverage.map(topic => {
  const tokens = COVERAGE_TOKENS[topic] || [topic];
  const hits = online.filter(v => {
    const txt = [v.title, v.caption, v.altText, v.serves?.note, ...(v.elementLabels || [])].filter(Boolean).join(' | ');
    return tokens.every(t => txt.includes(t));
  }).map(v => ({ vizId: v.vizId, title: v.title, servesUnits: v.serves?.units || [] }));
  return { topic, tokens, hits, covered: hits.length > 0 };
});
const uncovered = coverageReport.filter(c => !c.covered);

/* ---------------- 门禁覆盖判据：注入实验 ----------------
 * 在**自己工位内的内容副本**上做实验（共享内容根只读）：
 *   ① 复制内容根的可视化登记 + 其余门禁依赖目录（用目录联接避免复制大文件）；
 *   ② 删掉「共形映射示例」对应的可视化条目（这里取覆盖了它的条目；若本就无覆盖，则改为
 *      把一条已覆盖的条目的标题改成不含特征词，制造一个确定缺失）；
 *   ③ 跑 tools/verify-content.mjs（指向副本），看门禁是否变红。
 * 若不红 ⇒ 登记项 requiredCoverage 没有任何自动化校验。
 */
const gateScript = path.join(LANE_ROOT, 'tools', 'verify-content.mjs');
const workRoot = path.join(LANE_ROOT, 'tmp-content-copy');
function buildCopy() {
  fs.rmSync(workRoot, { recursive: true, force: true });
  fs.mkdirSync(workRoot, { recursive: true });
  /* 只复制门禁会读写的小目录；教材正文（qmd）用只读联接代替复制 */
  for (const sub of ['03_步骤元数据', '06_可视化']) {
    fs.cpSync(path.join(CONTENT, sub), path.join(workRoot, sub), { recursive: true });
  }
  const unitsSrc = path.join(CONTENT, '01_教材正文', '_units');
  const unitsDst = path.join(workRoot, '01_教材正文', '_units');
  fs.mkdirSync(unitsDst, { recursive: true });
  for (const name of fs.readdirSync(unitsSrc)) {
    try { fs.symlinkSync(path.join(unitsSrc, name), path.join(unitsDst, name), 'junction'); }
    catch { /* 无权限时退化为复制 */ fs.cpSync(path.join(unitsSrc, name), path.join(unitsDst, name), { recursive: true }); }
  }
}
function runGate(contentDir) {
  const r = spawnSync(process.execPath, [gateScript], {
    cwd: LANE_ROOT, encoding: 'utf8',
    env: { ...process.env, C5_CONTENT_DIR: contentDir },
    maxBuffer: 32 * 1024 * 1024
  });
  return {
    exitCode: r.status,
    stdout: String(r.stdout || ''),
    stderr: String(r.stderr || ''),
    mentionsCoverage: /requiredCoverage|覆盖对象|共形映射示例/.test(String(r.stdout || '') + String(r.stderr || ''))
  };
}
let injection = null;
try {
  buildCopy();
  const baseline = runGate(workRoot);
  /* 注入：把「第一条已覆盖对象」的**全部**覆盖命中条目的**全部覆盖承载文本**
   * （title/caption/altText/elementLabels/serves.note——与门禁 verify-content.mjs 的
   *   覆盖匹配字段逐字同集）替换为不含任何特征词的中性串，使该覆盖对象确定缺失。
   * ⚠ round-06 教训（C 档口径修正）：旧实现只改 victim 的 title——门禁与本校验的
   *   覆盖匹配都作用于「title+caption+altText+note+elementLabels」并集，caption/labels
   *   仍含特征词 ⇒ 门禁照常判覆盖 ⇒ 注入实验恒不红（假哨兵）。 */
  const idxCopy = path.join(workRoot, '06_可视化', 'index.yaml');
  const docCopy = readYamlFile(idxCopy);
  const listCopy = Array.isArray(docCopy) ? docCopy : (docCopy?.items || []);
  const victimTopic = coverageReport.find(c => c.covered);
  const victimVizIds = victimTopic ? victimTopic.hits.map(h => h.vizId) : [];
  const newTitle = '【注入实验】文本不含任何登记覆盖对象的特征词';
  /* 用 YAML 反序列化再序列化，确保改的确实是这些条目的覆盖承载文本 */
  const neutral = d => {
    const l = Array.isArray(d) ? d : (d?.items || []);
    for (const v of l) {
      if (!victimVizIds.includes(v.vizId)) continue;
      v.title = newTitle;
      if (v.caption !== undefined) v.caption = newTitle;
      if (v.altText !== undefined) v.altText = newTitle;
      if (v.elementLabels !== undefined) v.elementLabels = [newTitle];
      if (v.serves?.note !== undefined) v.serves.note = newTitle;
    }
    return d;
  };
  fs.writeFileSync(idxCopy, yaml.dump(neutral(docCopy), { lineWidth: 200, noRefs: true }), 'utf8');
  /* 注入是否真的落地（复读校验：victim 命中条目的全部承载文本已中性化） */
  const reread = readYamlFile(idxCopy);
  const rl = Array.isArray(reread) ? reread : (reread?.items || []);
  const tokens = victimTopic ? victimTopic.tokens : [];
  const stillCovering = rl.filter(v => {
    const txt = [v.title, v.caption, v.altText, v.serves?.note, ...(v.elementLabels || [])].filter(Boolean).join(' | ');
    return tokens.every(t => txt.includes(t));
  });
  const landed = victimVizIds.length > 0 && stillCovering.length === 0;
  const after = runGate(workRoot);
  injection = {
    baselineExitCode: baseline.exitCode, baselineMentionsCoverage: baseline.mentionsCoverage,
    victimVizIds, victimTopic: victimTopic?.topic, injectionLanded: landed, stillCoveringAfterInject: stillCovering.map(v => v.vizId),
    afterExitCode: after.exitCode, afterMentionsCoverage: after.mentionsCoverage,
    afterStdout: after.stdout.slice(0, 2000), afterStderr: after.stderr.slice(0, 2000),
    gateTurnsRed: after.exitCode !== 0,
    redBecauseOfCoverage: /requiredCoverage|覆盖对象/.test(after.stdout + after.stderr)
  };
} catch (e) {
  injection = { error: e.message };
} finally {
  try { fs.rmSync(workRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}

/* 门禁源码里是否出现 requiredCoverage 的引用（静态佐证） */
const gateSource = fs.readFileSync(gateScript, 'utf8');
const gateStatic = {
  referencesRequiredCoverage: /requiredCoverage/.test(gateSource),
  referencesMinItems: /minItems/.test(gateSource)
};

dumpEvidence('required-coverage.json', {
  requiredCoverage, coverageReport, uncovered,
  counts: { total: items.length, online: online.length },
  injection, gateStatic
});

/* ---------------- 断言 ---------------- */
A.ok('登记的 requiredCoverage 逐项有已过质量门的可视化覆盖',
  uncovered.length === 0,
  uncovered.map(c => `「${c.topic}」（特征词 ${c.tokens.join('+')}）无覆盖`).join('; '));
A.ok('门禁对 requiredCoverage 有静态引用（verify-content.mjs 逐项校验）',
  gateStatic.referencesRequiredCoverage,
  `verify-content.mjs 中出现 requiredCoverage：${gateStatic.referencesRequiredCoverage}`);
A.ok('门禁注入实验：制造覆盖缺失后 verify-content.mjs 必须变红（登记项有人检查）',
  !!injection && injection.gateTurnsRed === true && injection.injectionLanded !== false,
  injection && injection.error ? `实验失败：${injection.error}`
    : `注入落地=${injection?.injectionLanded}（中性化后仍覆盖的条目：${(injection?.stillCoveringAfterInject || []).join('、') || '无'}）；注入前退出码 ${injection?.baselineExitCode}，注入后退出码 ${injection?.afterExitCode}`);
A.ok('门禁变红的原因确为覆盖对象缺失（而非其它无关问题）',
  !!injection && injection.redBecauseOfCoverage === true,
  `注入后输出未提及覆盖对象；注入前退出码 ${injection?.baselineExitCode}`);

console.log(`[required-coverage] 登记覆盖对象 ${requiredCoverage.length} 项；未覆盖 ${uncovered.length} 项：${uncovered.map(c => c.topic).join('、') || '无'}`);
console.log(`[required-coverage] 注入实验：${injection?.gateTurnsRed ? '门禁变红 ✓' : '门禁未变红 ✗'}（注入前 ${injection?.baselineExitCode} → 注入后 ${injection?.afterExitCode}）`);
console.log(`[required-coverage] 证据：${path.join(EVIDENCE_DIR, 'required-coverage.json')}`);
A.finish();
