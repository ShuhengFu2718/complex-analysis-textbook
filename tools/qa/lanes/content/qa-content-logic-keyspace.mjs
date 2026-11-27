/* qa-content-logic-keyspace.mjs —— logic 题库键空间一致性（round-02 · C-08）
 *
 * 目标（ideas.md「Content」段 ○ C-07 / 本轮 C-08）：
 *   server/logic.js 的 allExerciseIds 与 gradableExerciseIds 键空间不一致（裸 id vs 复合 id）
 *   → 两集合键空间统一，或显式声明差异并被门禁覆盖。
 *   （round-01 已把两处统一为复合键 `unitId::exerciseId`；本轮做**防回归**验证。）
 *
 * 判据：
 *   ① 两个导出集合的键形态一致（都必须是 `unitId::exerciseId`）；
 *   ② 键空间可解析：每个键都能反解出 (unitId, exerciseId) 且对应真实练习；
 *   ③ 全集 ⊆ 可判集（gradable 过滤只应排除自评题）；
 *   ④ 消费方（path.js 的 summarizeLogicAnswers / logicPathContext）使用同一键空间。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BASE, REPO, LANE_ROOT, EVIDENCE_DIR, CONTENT, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR, LB_DIR, listYaml, readYamlFile } from './qa-content-lib.mjs';

const A = makeAsserter();

/* 导入泳道内实际运行的 logic.js（加载器 + 导出集合） */
const logic = await import(new URL('file://' + path.join(SERVER_DIR, 'logic.js').split(path.sep).join('/')).href);
const all = logic.allExerciseIds();
const gradable = logic.gradableExerciseIds();

/* 内容侧真值（logic-bank） */
const bankExercises = [];
for (const f of listYaml(LB_DIR)) {
  const d = readYamlFile(path.join(LB_DIR, f));
  for (const e of (d.exercises || [])) {
    bankExercises.push({ file: f, unitId: d.unitId, id: e.id, gradable: e.gradable !== false, type: e.type });
  }
}
const bankAll = new Set(bankExercises.map(e => `${e.unitId}::${e.id}`));
const bankGradable = new Set(bankExercises.filter(e => e.gradable).map(e => `${e.unitId}::${e.id}`));

/* 键形态判定 */
const COMPOSITE = /^[A-Za-z0-9_-]+::[A-Za-z0-9_-]+$/;
const BARE = /^[A-Za-z0-9_-]+$/;
const classify = set => {
  let composite = 0, bare = 0, other = 0;
  for (const k of set) {
    if (COMPOSITE.test(k)) composite++;
    else if (BARE.test(k)) bare++;
    else other++;
  }
  return { composite, bare, other, size: set.size };
};
const allShape = classify(all);
const gradableShape = classify(gradable);

/* 键可反解 */
const unresolvedAll = [...all].filter(k => {
  const i = k.indexOf('::');
  if (i < 0) return true;
  const unitId = k.slice(0, i), exId = k.slice(i + 2);
  return !bankExercises.some(e => e.unitId === unitId && e.id === exId);
});
const unresolvedGradable = [...gradable].filter(k => !bankAll.has(k));

/* 集合关系 */
const subsetOk = [...all].every(k => gradable.has(k));
const missingFromAll = [...bankAll].filter(k => !all.has(k));
const missingFromGradable = [...bankGradable].filter(k => !gradable.has(k));
const extraInGrable = [...gradable].filter(k => !bankGradable.has(k));
const extraInAll = [...all].filter(k => !bankAll.has(k));

/* 消费方：path.js 的自评题排除是否用同一键空间 */
const pathSrc = fs.readFileSync(path.join(SERVER_DIR, 'path.js'), 'utf8');
const pathUsesComposite = /::/.test(pathSrc);
const pathSplitComposite = /split\(\s*['"]::['"]\s*\)/.test(pathSrc);

/* 自评题（gradable=false）必须只出现在全集、不在可判集 */
const selfAssess = bankExercises.filter(e => !e.gradable).map(e => `${e.unitId}::${e.id}`);
const selfAssessLeak = selfAssess.filter(k => gradable.has(k));

dumpEvidence('logic-keyspace.json', {
  allShape, gradableShape,
  allSample: [...all].slice(0, 5), gradableSample: [...gradable].slice(0, 5),
  bankCounts: { exercises: bankExercises.length, units: new Set(bankExercises.map(e => e.unitId)).size, selfAssess: selfAssess.length },
  unresolvedAll, unresolvedGradable, subsetOk, missingFromAll, missingFromGradable, extraInGrable, extraInAll,
  pathUsesComposite, pathSplitComposite, selfAssessLeak,
  byType: bankExercises.reduce((m, e) => { m[e.type] = (m[e.type] || 0) + 1; return m; }, {})
});

/* ---------------- 断言 ---------------- */
A.ok('allExerciseIds 的键全部是复合键 `unitId::exerciseId`',
  allShape.bare === 0 && allShape.other === 0 && allShape.composite === allShape.size,
  `复合 ${allShape.composite} / 裸 id ${allShape.bare} / 其它 ${allShape.other}`);
A.ok('gradableExerciseIds 的键全部是复合键 `unitId::exerciseId`',
  gradableShape.bare === 0 && gradableShape.other === 0 && gradableShape.composite === gradableShape.size,
  `复合 ${gradableShape.composite} / 裸 id ${gradableShape.bare} / 其它 ${gradableShape.other}`);
A.ok('两个集合的键空间一致（同一形态、同一分隔符）',
  allShape.composite === allShape.size && gradableShape.composite === gradableShape.size
    && [...all].every(k => k.includes('::')) && [...gradable].every(k => k.includes('::')),
  `all 复合 ${allShape.composite}/${allShape.size}，gradable 复合 ${gradableShape.composite}/${gradableShape.size}`);
A.ok('每个键都能反解到内容侧真实练习（无悬挂键）',
  unresolvedAll.length === 0 && unresolvedGradable.length === 0,
  `悬挂：all ${unresolvedAll.slice(0, 5).join('、')}；gradable ${unresolvedGradable.slice(0, 5).join('、')}`);
A.ok('可判集 ⊆ 全集（自评题只从可判集排除）',
  subsetOk && selfAssessLeak.length === 0,
  `自评题泄漏 ${selfAssessLeak.length} 条`);
A.ok('服务端的两个集合与内容侧 logic-bank 真值完全一致',
  missingFromAll.length === 0 && missingFromGradable.length === 0 && extraInAll.length === 0 && extraInGrable.length === 0,
  `全集缺 ${missingFromAll.length} 多 ${extraInAll.length}；可判集缺 ${missingFromGradable.length} 多 ${extraInGrable.length}`);
A.ok('消费方 path.js 使用同一复合键空间（自评题排除不会静默失效）',
  pathUsesComposite && pathSplitComposite,
  `path.js 含 :: ${pathUsesComposite}；按 :: 拆分 ${pathSplitComposite}`);

console.log(`[logic-keyspace] 全集 ${all.size} 键（复合 ${allShape.composite}），可判集 ${gradable.size} 键（复合 ${gradableShape.composite}）`);
console.log(`[logic-keyspace] 内容侧 logic-bank：${bankExercises.length} 题 / ${new Set(bankExercises.map(e => e.unitId)).size} 单元 / 自评题 ${selfAssess.length}`);
console.log(`[logic-keyspace] 证据：${path.join(EVIDENCE_DIR, 'logic-keyspace.json')}`);
A.finish();
