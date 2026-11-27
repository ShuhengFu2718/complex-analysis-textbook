/* qa-frontend-scratch-template-guard.mjs —— 自由实验模板防回归守卫（design FE-2，验收 A2）
 *
 * 背景（QA-05-frontend-003 / v1.6.1 design FE-2）：
 *   TaskCard.jsx 的自由实验模板旧值含 `by norm_num` —— 它是 quiz-bank 4 道题的挖空答案
 *   （ch03-ml-est-01::1/h1、ch03-cauchy-rect-01::1/h1、ch03-primitive-02::2/h2、
 *    ch03-circle-inv-06::1/h1），且与某题 reference.code 逐字相同 ⇒ 「填入示例」即等于
 *   把答案递给学习者。v1.6.1 已替换为 `example : True := True.intro`
 *   （Lean core 恒可编译，与题库 125 个唯一答案/候选与全部 reference.code 零重合）。
 *
 * 本脚本钉住三件事（needServer=false，可直接 `node` 执行）：
 *   ① TaskCard.jsx 的 SCRATCH_TEMPLATE 是替换后的新模板（含 True.intro、不含 by norm_num），
 *      旧模板串不得回归；
 *   ② 新模板串与其 Lean 代码行在 quiz-bank 全部 YAML 的**任何字段**（含 holes[].answer、
 *      candidates、reference.code）中零逐字重合（文本级包含判定，比字段级白名单更严）；
 *   ③ 产物面（若 web/dist 已构建）：新模板在 bundle 中、旧模板串不在——
 *      dist 落后于 src 即红（防「改了源码忘重建」的 A2 逃逸）。
 *
 * 只读：不修改任何产品文件。退出码：0 全部通过；1 存在失败项。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO, dumpEvidence, makeAsserter } from '../_ctx.mjs';

const A = makeAsserter();

const TASKCARD = path.join(REPO, 'Channal_5_Windows', 'web', 'src', 'components', 'TaskCard.jsx');
const QUIZ_BANK = path.join(REPO, 'Channal_3_Content', '03_步骤元数据', 'quiz-bank');
const DIST = path.join(REPO, 'Channal_5_Windows', 'web', 'dist');

/* 旧模板特征（防回归锚点）：`(1 : ℂ) + 1 = 2 := by norm_num` */
const OLD_BODY = 'example : (1 : \u2102) + 1 = 2 := by norm_num';
const NEW_BODY = 'example : True := True.intro';
const COLLISION_TOKEN = 'by norm_num';   /* 4 道题的挖空答案，模板中不得再现 */

/* ---------------- ① 源码面：模板已替换 ---------------- */
const src = fs.readFileSync(TASKCARD, 'utf8');
const m = src.match(/const SCRATCH_TEMPLATE = '(.*)';/);
const templateRaw = m ? m[1] : null;
const template = templateRaw ? templateRaw.replace(/\\n/g, '\n') : null;

A.ok('TaskCard.jsx 定义了自由实验模板 SCRATCH_TEMPLATE', templateRaw !== null,
  '未找到 const SCRATCH_TEMPLATE = \'…\' 声明');

const hasNew = template !== null && template.includes(NEW_BODY);
A.ok(`模板已替换为不含判卷口径的新示例（${NEW_BODY}）`, hasNew,
  template === null ? '模板缺失' : `当前模板=${JSON.stringify(template)}`);

const noCollision = template !== null && !template.includes(COLLISION_TOKEN);
A.ok(`模板不含与题库答案撞车的判卷口径（零「${COLLISION_TOKEN}」）`, noCollision,
  '模板仍含 by norm_num（4 道题的挖空答案，QA-05-frontend-003 未收口）');

const oldGone = !src.includes(OLD_BODY);
A.ok('旧模板串已在 TaskCard.jsx 中完全移除（防回归）', oldGone, 'TaskCard.jsx 仍含旧模板串');

/* 模板的 Lean 代码行（去掉引导注释行后逐行拆出），供逐行重合判定 */
const codeLines = template !== null
  ? template.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('--'))
  : [];

/* ---------------- ② 题库面：零逐字重合 ---------------- */
const yamlFiles = fs.existsSync(QUIZ_BANK)
  ? fs.readdirSync(QUIZ_BANK).filter(f => f.endsWith('.yaml')).sort()
  : [];
A.ok('quiz-bank 目录可读且非空（守卫的判定面有效）', yamlFiles.length > 0,
  `未找到 ${path.relative(REPO, QUIZ_BANK)} 下的 YAML`);

const hits = [];
for (const f of yamlFiles) {
  const text = fs.readFileSync(path.join(QUIZ_BANK, f), 'utf8');
  if (template !== null && text.includes(template)) hits.push({ file: f, what: '整段模板' });
  for (const line of codeLines) {
    if (text.includes(line)) hits.push({ file: f, what: `代码行「${line}」` });
  }
}
A.ok('新模板串与 Lean 代码行在 quiz-bank 全部 YAML 中零逐字重合（含答案/候选/参考答案字段）',
  yamlFiles.length > 0 && hits.length === 0,
  hits.slice(0, 6).map(h => `${h.file}: ${h.what}`).join(' || '));

/* ---------------- ③ 产物面：dist 已携带新模板（若已构建） ---------------- */
const assetsDir = path.join(DIST, 'assets');
const bundleFiles = fs.existsSync(assetsDir)
  ? fs.readdirSync(assetsDir).filter(f => f.endsWith('.js')).map(f => path.join(assetsDir, f))
  : [];
if (bundleFiles.length > 0) {
  const bundle = bundleFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
  A.ok('构建产物已携带新模板（example : True := True.intro）', bundle.includes(NEW_BODY),
    'dist 落后于 src：重建后重跑本守卫');
  A.ok(`构建产物零旧模板串（${OLD_BODY}）`, !bundle.includes(OLD_BODY),
    'dist 仍携带旧模板（A2 不通过）');
} else {
  console.log('INFO web/dist 尚未构建：产物面两条断言跳过（构建后重跑本守卫补验 A2）');
}

dumpEvidence('frontend-scratch-template-guard.json', {
  taskCard: path.relative(REPO, TASKCARD).replace(/\\/g, '/'),
  template: template,
  codeLines,
  quizBankFiles: yamlFiles,
  collisionHits: hits,
  distChecked: bundleFiles.length > 0
});

console.log(`INFO 模板=${JSON.stringify(template)}；题库文件 ${yamlFiles.length} 个；重合 ${hits.length} 处；dist 产物面=${bundleFiles.length > 0 ? '已验' : '跳过'}`);

A.finish();
