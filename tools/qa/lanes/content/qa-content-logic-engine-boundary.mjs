/* qa-content-logic-engine-boundary.mjs —— 逻辑判定引擎归一化边界（round-05 · new-test-ideas §3(4)）
 *
 * 被测代码 = 泳道工位内的 server/logic-engine.js 副本（纯函数，needServer=false）：
 *   normalize       —— 全半角 / 空白 / 大小写归一
 *   judgeExercise   —— 六题型判定（set-equal / seq-equal / grid-equal / normalized-equal / in-closed-set）
 *
 * 与既有 qa-content-logic-parity 的分工：
 *   parity  只做「真值答案 → 对 / 构造错误 → 错」两向对拍（从不构造边界写法）；
 *   本脚本补**归一化口径的单元级边界**：
 *     ① normalize 的 null/空白/全半角/大小写矩阵；
 *     ② 多选分隔切分（toList 切分集 [,;；]）—— 全角逗号 `，` 不在切分集内，
 *        `"A，B"` 被当成**一个**选项 ⇒ set-equal 判错（预期红 ⇒ QA-05-content-001）；
 *     ③ set-equal 去重 / seq-equal 顺序敏感 / toBool 接收集 —— 显式钉住，防止口径被静默改动；
 *     ④ in-closed-set 传数组的串化行为 —— 钉住事实（单元素数组意外命中、多元素数组永不命中）；
 *     ⑤ judgeExercise 降级分支（gradable=false / 缺 answer / 缺 match / 未知 match）
 *        必须返回 gradable=false 且**不回发 answer**；
 *     ⑥ 题库全量真值 + 边界写法（多空格 / 小写 / 重复项 / 全角分号）回归；
 *        全角逗号作答的题库面破坏范围另记入证据（qa-content-logic-engine-boundary.json）。
 */
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR, LB_DIR, listYaml, readYamlFile } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 载入被测引擎（工位副本优先） ---------------- */
const engine = await import(new URL('file://' + path.join(SERVER_DIR, 'logic-engine.js').split(path.sep).join('/')).href);
const { normalize, judgeExercise } = engine;

/* ---------------- 题库真值 ---------------- */
const bankExercises = [];
for (const f of listYaml(LB_DIR)) {
  const d = readYamlFile(path.join(LB_DIR, f));
  for (const e of (d.exercises || [])) bankExercises.push({ file: f, unitId: d.unitId, ex: e });
}
const gradableBank = bankExercises.filter(b => b.ex.gradable !== false);

/* 合成一个最小练习（不依赖题库形态） */
const mk = (match, answer) => ({ match, answer });

/* ================================================================
 * 1) normalize 归一化矩阵
 * ================================================================ */
const N = {
  nullish: [normalize(null), normalize(undefined)],
  ws: normalize('  A \t B   C  '),
  fwComma: normalize('A，B'),
  fwParen: normalize('（A，B）'),
  lower: normalize('AbC'),              // ASCII 大小写折叠（全角字母不在半角化表内，不测）
  keep: normalize('x 大于 3'),
};

/* ================================================================
 * 2) 多选分隔与切分边界（toList 切分集 = [,;；]，不含全角逗号）
 * ================================================================ */
const J_fwComma = judgeExercise(mk('set-equal', ['A', 'B']), 'A，B');      // 预期红（QA-05-content-001）
const J_fwSemi = judgeExercise(mk('set-equal', ['A', 'B']), 'A；B');       // 对照：全角分号在切分集内
const J_mixed = judgeExercise(mk('set-equal', ['A', 'B']), ' a , B ; ');
const J_numStr = judgeExercise(mk('set-equal', [0, 2]), '0, 2');
const J_numArr = judgeExercise(mk('set-equal', [0, 2]), [0, 2]);

/* 题库面：set-equal 数组答案的题，用全角逗号串接作答的破坏范围（evidence only） */
const fwCommaBankFails = [];
for (const b of gradableBank) {
  if (b.ex.match === 'set-equal' && Array.isArray(b.ex.answer) && b.ex.answer.length > 1) {
    const joined = b.ex.answer.join('，');
    const r = judgeExercise(b.ex, joined);
    if (r.correct !== true) fwCommaBankFails.push(`${b.unitId}::${b.ex.id}：作答 "${joined}" 判 correct=${r.correct}`);
  }
}

/* ================================================================
 * 3) 集合 / 顺序语义（钉住）
 * ================================================================ */
const J_dedup = judgeExercise(mk('set-equal', ['A', 'B']), ['A', 'A', 'B']);       // Set 去重 ⇒ 同值
const J_orderFree = judgeExercise(mk('set-equal', ['A', 'B']), 'B, A');            // 集合口径顺序不敏感
const J_seqOrder = judgeExercise(mk('seq-equal', ['A', 'B']), ['B', 'A']);         // 顺序敏感 ⇒ 错
const J_seqLen = judgeExercise(mk('seq-equal', ['A', 'B']), ['A']);                // 元素数不同 ⇒ 错
const J_seqStr = judgeExercise(mk('seq-equal', ['A', 'B']), 'a, b');               // 字符串/数组等价
const J_emptySet = judgeExercise(mk('set-equal', []), '');                         // 两个空集相等（钉住）

/* ================================================================
 * 4) toBool 接收集（经 grid-equal 观察；toBool 未导出）
 *    answer=[[true]] 时 correct===true ⇔ toBool(v)===true
 *    answer=[[false]] 时 correct===true ⇔ toBool(v)===false
 * ================================================================ */
const boolOf = v => judgeExercise(mk('grid-equal', [[true]]), [[v]]).correct;
const falseOf = v => judgeExercise(mk('grid-equal', [[false]]), [[v]]).correct;
const TRUE_SET = [true, '真', 'true', 'TRUE', 'True', '1', 't', 'T', '  true  '];
const FALSE_SET = ['', null, 'false', 'FALSE', '0', '是', '对', 'yes', '01', 1, undefined];
const trueSetBad = TRUE_SET.filter(v => boolOf(v) !== true);
const falseSetBad = FALSE_SET.filter(v => falseOf(v) !== true);

/* ================================================================
 * 5) in-closed-set 数组作答边界（钉住事实）
 * ================================================================ */
const J_icsHit = judgeExercise(mk('in-closed-set', ['A', 'B']), 'B');
const J_icsMiss = judgeExercise(mk('in-closed-set', ['A', 'B']), 'C');
const J_icsSingle = judgeExercise(mk('in-closed-set', ['A', 'B']), ['A']);      // 单元素数组 → normalize='a' 意外命中
const J_icsMulti = judgeExercise(mk('in-closed-set', ['A', 'B']), ['A', 'B']);  // 多元素数组 → 'a,b' 永不命中

/* ================================================================
 * 6) judgeExercise 降级分支：一律 gradable=false 且不回发 answer
 * ================================================================ */
const D_selfEval = judgeExercise({ gradable: false, answer: 'x', match: 'set-equal', knowledgePoint: 'kp' }, 'x');
const D_noAnswer = judgeExercise({ match: 'set-equal' }, 'x');
const D_noMatch = judgeExercise({ answer: 'x' }, 'x');
const D_unknown = judgeExercise({ answer: 'x', match: '__no_such_match__' }, 'x');
const degradeCases = [
  ['gradable=false', D_selfEval], ['缺 answer', D_noAnswer],
  ['缺 match', D_noMatch], ['未知 match', D_unknown],
];
const degradeBad = degradeCases.filter(([n, r]) => r.gradable !== false || Object.prototype.hasOwnProperty.call(r, 'answer'));

/* ================================================================
 * 7) 题库全量真值 / 负向 / 边界写法回归
 * ================================================================ */
const selfJudgeFails = gradableBank.filter(b => judgeExercise(b.ex, b.ex.answer).correct !== true)
  .map(b => `${b.unitId}::${b.ex.id}（match=${b.ex.match}）`);

function wrongAnswer(ex) {
  const a = ex.answer;
  switch (ex.match) {
    case 'set-equal':
      if (Array.isArray(a)) return a.map((_, i) => `__no_such_option_${i}__`);
      if (typeof a === 'boolean') return !a;
      if (typeof a === 'string') return `${a}__`;
      return '__definitely_wrong__';
    case 'seq-equal': return [...a].reverse().map(x => `${x}__`);
    case 'grid-equal': return a.map((row, i) => row.map((v, j) => (i === 0 && j === 0 ? !v : v)));
    case 'normalized-equal': return '__definitely_wrong__';
    case 'in-closed-set': return '__definitely_wrong__';
    default: return '__definitely_wrong__';
  }
}
const negativeFails = gradableBank.filter(b => judgeExercise(b.ex, wrongAnswer(b.ex)).correct !== false)
  .map(b => `${b.unitId}::${b.ex.id}（match=${b.ex.match}）`);

/* 边界写法变体：多空格 / 小写 / 重复项（set-equal）/ 等价字符串布尔（grid）。
 * 注意①：**不含全角逗号分隔** —— 那是已知缺陷面（QA-05-content-001），单独在证据里记破坏范围。
 * 注意②：选项内本身含分隔符（逗号/分号，如 "l(y,x)"）的题**不能用串接字符串**作边界变体
 *        —— toList 按 [,;；] 切分，串接后无法还原原选项。此类题改用**数组形态**变体
 *        （逐项小写 + 首尾空白），同样覆盖归一化口径而不再触碰切分。 */
const hasDelimiter = s => /[,;；，]/.test(String(s));
function boundaryVariant(ex) {
  const a = ex.answer;
  switch (ex.match) {
    case 'set-equal': {
      if (Array.isArray(a)) {
        const items = a.map(x => String(x).toLowerCase());
        const dup = [...items, items[0]];                  // 追加重复项：去重语义下仍应判对
        return a.some(hasDelimiter) ? dup : dup.join(', ');
      }
      if (typeof a === 'boolean') return a;
      if (typeof a === 'string') return ` ${String(a).toLowerCase()}  `;
      return a;
    }
    case 'seq-equal': {
      const items = a.map(x => String(x).toLowerCase());   // 保序，不重排不重复
      return a.some(hasDelimiter) ? items : items.join(' , ');
    }
    case 'grid-equal': return a.map(row => row.map(v => (v ? '真' : 'false'))); // 布尔 → 等价字符串写法
    case 'normalized-equal': return `  ${String(a).toLowerCase().replace(/ /g, '   ')}  `;
    case 'in-closed-set': return `  ${String(a).toLowerCase()}  `;
    default: return a;
  }
}
const boundaryFails = gradableBank.filter(b => {
  const v = boundaryVariant(b.ex);
  return judgeExercise(b.ex, v).correct !== true;
}).map(b => `${b.unitId}::${b.ex.id}（match=${b.ex.match}，作答=${JSON.stringify(boundaryVariant(b.ex))}）`);

/* ---------------- 证据 ---------------- */
dumpEvidence('logic-engine-boundary.json', {
  engineFile: path.join(SERVER_DIR, 'logic-engine.js'),
  bank: { total: bankExercises.length, gradable: gradableBank.length, byMatch: gradableBank.reduce((m, b) => { m[b.ex.match] = (m[b.ex.match] || 0) + 1; return m; }, {}) },
  normalize: N,
  fullwidthComma: {
    synthetic: { submitted: 'A，B', answer: ['A', 'B'], match: 'set-equal', result: J_fwComma, expect: 'correct=true（现状 false ⇒ QA-05-content-001）' },
    bankFails: fwCommaBankFails, bankFailCount: fwCommaBankFails.length,
    note: 'toList 切分集 [,;；] 不含全角逗号，normalize 的 ，→, 发生在切分之后 ⇒ 整串被当一个选项',
  },
  pinned: {
    setEqualDedup: J_dedup, setEqualOrderFree: J_orderFree, emptySetEquals: J_emptySet,
    seqOrderSensitive: J_seqOrder, seqLengthMustMatch: J_seqLen, seqStringForm: J_seqStr,
    toBoolTrueSet: Object.fromEntries(TRUE_SET.map(v => [JSON.stringify(v), boolOf(v)])),
    toBoolFalseSet: Object.fromEntries(FALSE_SET.map(v => [JSON.stringify(v), falseOf(v)])),
    inClosedSet: { hit: J_icsHit, miss: J_icsMiss, singleArrayAccidentallyHits: J_icsSingle, multiArrayNeverHits: J_icsMulti },
  },
  degrade: Object.fromEntries(degradeCases.map(([n, r]) => [n, r])),
  regressions: { selfJudgeFails, negativeFails, boundaryFails, fwCommaBankFails },
});

/* ---------------- 断言 ---------------- */
/* 1) normalize */
A.ok('normalize 对 null/undefined 归一为空串（不崩、不留 "null"）',
  N.nullish.every(s => s === ''), `null→${JSON.stringify(N.nullish[0])} undefined→${JSON.stringify(N.nullish[1])}`);
A.ok('normalize 折叠首尾与内部连续空白为单空格', N.ws === 'a b c', `实得 ${JSON.stringify(N.ws)}`);
A.ok('normalize 全角逗号映射为半角逗号', N.fwComma === 'a,b', `实得 ${JSON.stringify(N.fwComma)}`);
A.ok('normalize 全角圆括号映射为半角圆括号', N.fwParen === '(a,b)', `实得 ${JSON.stringify(N.fwParen)}`);
A.ok('normalize 大小写折叠为小写（ASCII）', N.lower === 'abc', `实得 ${JSON.stringify(N.lower)}`);
A.ok('normalize 不误伤中文与数字（负向对照）', N.keep === 'x 大于 3', `实得 ${JSON.stringify(N.keep)}`);

/* 2) 多选分隔切分 */
A.ok('全角逗号分隔的多选作答必须判对（set-equal）',
  J_fwComma.gradable === true && J_fwComma.correct === true,
  `作答 "A，B" 对答案 ["A","B"]：gradable=${J_fwComma.gradable} correct=${J_fwComma.correct} —— ` +
  `toList 切分集 [,;；] 不含全角逗号，整串被当一个选项（缺陷 QA-05-content-001，题库面 ${fwCommaBankFails.length} 题同判错，见证据）`);
A.ok('全角分号分隔的多选作答判对（对照：；在切分集内）', J_fwSemi.correct === true,
  `作答 "A；B"：correct=${J_fwSemi.correct}`);
A.ok('半角逗号/分号混用 + 项内空白的作答判对', J_mixed.correct === true,
  `作答 " a , B ; "：correct=${J_mixed.correct}`);
A.ok('数值选项多选：字符串 "0, 2" 与数组 [0,2] 同判对', J_numStr.correct === true && J_numArr.correct === true,
  `字符串 correct=${J_numStr.correct}，数组 correct=${J_numArr.correct}`);

/* 3) 集合 / 顺序语义（钉住） */
A.ok('set-equal 重复项被去重（["A","A","B"] 与 ["A","B"] 同值）——钉住宽松语义',
  J_dedup.correct === true, `correct=${J_dedup.correct}（宽松与否由产品裁定，此处仅钉住现状）`);
A.ok('set-equal 顺序不敏感（"B, A" 对 ["A","B"] 判对）', J_orderFree.correct === true, `correct=${J_orderFree.correct}`);
A.ok('seq-equal 顺序敏感（["B","A"] 对 ["A","B"] 判错）', J_seqOrder.correct === false, `correct=${J_seqOrder.correct}`);
A.ok('seq-equal 元素数不同判错（["A"] 对 ["A","B"]）', J_seqLen.correct === false, `correct=${J_seqLen.correct}`);
A.ok('seq-equal 字符串作答与数组作答等价（"a, b" ≡ ["A","B"]）', J_seqStr.correct === true, `correct=${J_seqStr.correct}`);
A.ok('set-equal 空作答与空答案是两个空集相等——钉住边界', J_emptySet.gradable === true && J_emptySet.correct === true,
  `gradable=${J_emptySet.gradable} correct=${J_emptySet.correct}`);

/* 4) toBool 接收集（显式断言，防止口径被静默放宽/收紧） */
A.ok(`toBool 真值接受集 = {true, "真", "true"(任意大小写), "1", "t", "T"}（含两侧空白容忍）`,
  trueSetBad.length === 0, `未按预期判真的输入：${trueSetBad.map(v => JSON.stringify(v)).join('、')}`);
A.ok(`toBool 假值拒绝集含 {"", null, undefined, "false", "0", "是", "对", "yes", "01", 数字 1}`,
  falseSetBad.length === 0, `未按预期判假的输入：${falseSetBad.map(v => JSON.stringify(v)).join('、')}`);
A.ok(`toBool 接受 "真" 但不接受 "是"/"对"（中文真值面极窄）——钉住`,
  boolOf('真') === true && falseOf('是') === true && falseOf('对') === true,
  `"真"→${boolOf('真')}，"是"判假=${falseOf('是')}，"对"判假=${falseOf('对')}`);
A.ok(`toBool 不接受前后缀污染（"01"/"truelly" 判假，锚定全等）`,
  falseOf('01') === true && falseOf('truelly') === true,
  `"01"判假=${falseOf('01')}，"truelly"判假=${falseOf('truelly')}`);

/* 5) in-closed-set 数组边界（钉住事实，处置口径交产品） */
A.ok('in-closed-set 字符串作答：命中判对 / 集外判错', J_icsHit.correct === true && J_icsMiss.correct === false,
  `命中 correct=${J_icsHit.correct}，集外 correct=${J_icsMiss.correct}`);
A.ok('in-closed-set 单元素数组作答意外命中（数组被串化为单项）——钉住',
  J_icsSingle.correct === true,
  `["A"] 对闭集 ["A","B"]：correct=${J_icsSingle.correct}（normalize(['A'])='a' 恰好命中；处置口径待产品裁定）`);
A.ok('in-closed-set 多元素数组与答案同值仍判错（串化后永不命中）——钉住',
  J_icsMulti.correct === false,
  `["A","B"] 对 ["A","B"]：correct=${J_icsMulti.correct}（normalize(['A','B'])='a,b' 不在闭集内）`);

/* 6) 降级分支 */
A.ok('降级分支（gradable=false/缺 answer/缺 match/未知 match）一律 gradable=false 且不回发 answer',
  degradeBad.length === 0,
  degradeBad.length ? `异常分支：${degradeBad.map(([n, r]) => `${n}(gradable=${r.gradable}, 含answer=${Object.prototype.hasOwnProperty.call(r, 'answer')})`).join('、')}` : '四分支全部合规');

/* 7) 题库全量回归 */
A.ok('题库全量真值回归：每道可判题以自身答案作答必须判对',
  selfJudgeFails.length === 0, `${gradableBank.length} 道中异常 ${selfJudgeFails.length} 道：${selfJudgeFails.slice(0, 5).join('；')}`);
A.ok('题库全量负向回归：构造错误作答必须判错（防恒真）',
  negativeFails.length === 0, `异常 ${negativeFails.length} 道：${negativeFails.slice(0, 5).join('；')}`);
A.ok('题库边界写法回归：多空格/小写/重复项/等价字符串布尔变体全部判对',
  boundaryFails.length === 0, `异常 ${boundaryFails.length} 道：${boundaryFails.slice(0, 5).join('；')}`);

console.log(`[logic-engine-boundary] 题库 ${bankExercises.length} 题（可判 ${gradableBank.length}）；全角逗号题库面判错 ${fwCommaBankFails.length} 题（QA-05-content-001）`);
console.log(`[logic-engine-boundary] 证据：${path.join(EVIDENCE_DIR, 'logic-engine-boundary.json')}`);
A.finish();
