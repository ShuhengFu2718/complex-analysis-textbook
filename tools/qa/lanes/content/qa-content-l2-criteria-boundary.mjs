/* qa-content-l2-criteria-boundary.mjs —— checkL2 / checkFills 纯函数分支（round-05 · new-test-ideas §3(7)）
 *
 * 被测代码 = 泳道工位内的 server/verify-engine.js 副本（纯函数，needServer=false）：
 *   checkL2          —— L2 受控自然语言三型判定（keywords / template / candidates）
 *   normalizeL2      —— 16 项全半角映射 + 空白折叠
 *   checkFills       —— 关卡挖空 exact / candidates 比对 + unknown-slot 错误体
 *   assembleSkeleton —— 挖空占位替换
 *
 * 为什么现在没被测到：
 *   qa-formal-level-fills 覆盖 HTTP 层 fills 键集合；qa-api-l2-alias-equivalence 覆盖别名归一；
 *   verify-engine.js 作为纯函数模块没有单元级测试 —— mustExclude 违禁词 / template 顺序敏感与
 *   failedSegment.index / candidates 的 matchHint / normalizeL2 全半角表逐项 / checkFills 错误体
 *   完整性 / assembleSkeleton 未填占位 全部零断言。
 *
 * 本脚本还钉一条**跨模块一致性**：verify-engine.normalizeL2 与 logic-engine.normalize 是两套
 * 独立实现的归一 —— 对共同覆盖字符（， （ ））与空白折叠必须给出相同结果，漂移即红。
 */
import path from 'node:path';
import { EVIDENCE_DIR, dumpEvidence, makeAsserter } from '../_ctx.mjs';
import { SERVER_DIR } from './qa-content-lib.mjs';

const A = makeAsserter();

/* ---------------- 载入被测引擎（工位副本优先） ---------------- */
const fileUrl = f => new URL('file://' + path.join(SERVER_DIR, f).split(path.sep).join('/')).href;
const ve = await import(fileUrl('verify-engine.js'));
const le = await import(fileUrl('logic-engine.js'));
const { checkL2, normalizeL2, checkFills, assembleSkeleton } = ve;
const { normalize } = le;

/* ================================================================
 * 1) checkL2 · keywords 分支（mustInclude / mustExclude 双向）
 * ================================================================ */
const KW_OK = checkL2({ type: 'keywords', mustInclude: ['充分条件', '必要条件'] }, '充分条件与必要条件都满足');
const KW_MISS = checkL2({ type: 'keywords', mustInclude: ['充分条件', '必要条件', '充要条件'] }, '充分条件满足');
const KW_EXCL = checkL2({ type: 'keywords', mustInclude: ['收敛'], mustExclude: ['发散'] }, '该级数收敛且发散');
const KW_EXCL2 = checkL2({ type: 'keywords', mustInclude: ['收敛'], mustExclude: ['发散', '振荡'] }, '收敛但振荡并发散');
const KW_ALIAS_LIB = checkL2({ type: 'keywords', mustInclude: ['Mathlib 极大理想'] }, '标准数学库 极大理想');
const KW_ALIAS_RAW = checkL2({ type: 'keywords', mustInclude: ['Mathlib 极大理想'] }, 'Mathlib 极大理想');
const KW_ALIAS_EXCL = checkL2({ type: 'keywords', mustInclude: ['甲'], mustExclude: ['ComplexToolkit'] }, '甲 本课程的证明库 命中');
const KW_NORM = checkL2({ type: 'keywords', mustInclude: ['条件（充分）'] }, '条件(充分) 已满足');

/* ================================================================
 * 2) checkL2 · template 分支（顺序敏感 + failedSegment.index）
 * ================================================================ */
const SEG3 = ['甲段', '乙段', '丙段'];
const T_OK = checkL2({ type: 'template', segments: SEG3 }, '甲段 之后 乙段 之后 丙段');
const T_REVERSE = checkL2({ type: 'template', segments: SEG3 }, '丙段 乙段 甲段');   // 全反序
const T_NOFIRST = checkL2({ type: 'template', segments: SEG3 }, '乙段 丙段');        // 首片段整体缺失
const T_NOMID = checkL2({ type: 'template', segments: SEG3 }, '甲段 丙段');          // 中间片段缺失
const T_NORM = checkL2({ type: 'template', segments: ['条件（充分）', '结论'] }, '条件(充分) 推出 结论');

/* ================================================================
 * 3) checkL2 · candidates 分支（matchHint）
 * ================================================================ */
const CAND = ['先证充分性，再证必要性', '分别验证两个方向的蕴含'];
const C_HIT = checkL2({ type: 'candidates', candidates: CAND }, '先证充分性，再证必要性');
const C_MISS = checkL2({ type: 'candidates', candidates: CAND }, '随便证一下就行了');
const C_NORM = checkL2({ type: 'candidates', candidates: CAND }, '  先证充分性，再证必要性  ');
const C_TYPE = checkL2({ type: '__no_such_type__' }, '任意');

/* ================================================================
 * 4) normalizeL2 全半角表（逐项） + 空白
 * ================================================================ */
const F2H = {
  '，': ',', '。': '.', '；': ';', '：': ':', '？': '?', '！': '!', '（': '(', '）': ')',
  '、': ',', '《': '<', '》': '>', '【': '[', '】': ']', '“': '"', '”': '"', '‘': "'", '’': "'", '　': ' ',
};
const f2hBad = Object.entries(F2H).filter(([full, half]) => normalizeL2(full) !== half);
const f2hInteriorBad = Object.entries(F2H).filter(([full, half]) => normalizeL2(`a${full}b`) !== (half === ' ' ? 'a b' : `a${half}b`));
const N_nullish = [normalizeL2(null), normalizeL2(undefined)];
const N_ws = normalizeL2('  a \t b   c  ');
const N_case = normalizeL2('AbC');

/* ================================================================
 * 5) 两套归一一致性（verify-engine.normalizeL2 vs logic-engine.normalize）
 *    共同覆盖：全角 ，（）、半角字母数字、空白折叠、trim；
 *    差异面（钉住）：normalizeL2 不做大小写折叠、不映射 。；：？！等（normalize 不映射）。
 * ================================================================ */
const SHARED_CHARS = ['，', '（', '）'];
const sharedCharBad = SHARED_CHARS.map(ch => ({ ch, l2: normalizeL2(ch), le: normalize(ch) }))
  .filter(x => x.l2.toLowerCase() !== x.le);
const CONSISTENCY_PROBES = ['（A，B）', 'x 大于 3（含　全角空格）', '  AbC  DEF  ', 'a，b（c）d', 'ＮｏｔＭａｐｐｅｄ，但共同字符须一致'];
const consistencyBad = CONSISTENCY_PROBES
  .map(s => ({ s, l2: normalizeL2(s).toLowerCase(), le: normalize(s) }))
  .filter(x => x.l2 !== x.le);

/* ================================================================
 * 6) checkFills（unknown-slot 错误体 / 未填挖空位 / exact / candidates）
 * ================================================================ */
const QUIZ = {
  holes: [
    { key: 'h1', match: 'exact', answer: 'apply congrArg' },
    { key: 'h2', match: 'candidates', candidates: ['simp', 'norm_num'] },
  ],
};
const F_UNKNOWN = checkFills(QUIZ, { h1: 'apply congrArg', h9: 'x', h8: 'y' });
const F_UNKNOWN_BODY_OK = F_UNKNOWN.ok === false
  && /unknown-slot/.test(F_UNKNOWN.error || '')
  && (F_UNKNOWN.error || '').includes('h9') && (F_UNKNOWN.error || '').includes('h8')   // 全部未知键
  && (F_UNKNOWN.error || '').includes('h1') && (F_UNKNOWN.error || '').includes('h2'); // 全部已声明键
const F_UNFILLED = checkFills(QUIZ, { h1: 'apply congrArg' });
const F_EXACT_HIT = checkFills(QUIZ, { h1: 'apply congrArg', h2: 'simp' });
const F_EXACT_MISS = checkFills(QUIZ, { h1: 'apply CongrArg', h2: 'simp' });
const F_CAND_MISS = checkFills(QUIZ, { h1: 'apply congrArg', h2: 'field_simp' });
const F_CAND_CASE = checkFills(QUIZ, { h1: 'apply congrArg', h2: 'Simp' });
const F_CAND_INNER_WS = checkFills(QUIZ, { h1: 'apply congrArg', h2: 'si mp' });
const F_CAND_TRIM = checkFills(QUIZ, { h1: ' apply congrArg ', h2: ' simp ' });

/* ================================================================
 * 7) assembleSkeleton（未填占位替换空串，不残留 ⟦HOLE:…⟧）
 * ================================================================ */
const S_EMPTY = assembleSkeleton('前 ⟦HOLE:a⟧ 中 ⟦HOLE:b⟧ 后', {});
const S_FILLED = assembleSkeleton('前 ⟦HOLE:a⟧ 中 ⟦HOLE:b⟧ 后', { a: 'X' });
const S_EXTRA = assembleSkeleton('前 ⟦HOLE:a⟧ 中 ⟦HOLE:b⟧ 后', { a: 'X', zz: 'IGNORED' });

/* ---------------- 证据 ---------------- */
dumpEvidence('l2-criteria-boundary.json', {
  engineFiles: { verifyEngine: path.join(SERVER_DIR, 'verify-engine.js'), logicEngine: path.join(SERVER_DIR, 'logic-engine.js') },
  keywords: { KW_OK, KW_MISS, KW_EXCL, KW_EXCL2, KW_ALIAS_LIB, KW_ALIAS_RAW, KW_ALIAS_EXCL, KW_NORM },
  template: { T_OK, T_REVERSE, T_NOFIRST, T_NOMID, T_NORM },
  candidates: { C_HIT, C_MISS, C_NORM, C_TYPE },
  normalizeL2: { f2hBad, f2hInteriorBad, nullish: N_nullish, ws: N_ws, caseKeep: N_case, table: F2H },
  consistency: { sharedCharBad, consistencyBad, probes: CONSISTENCY_PROBES.map(s => ({ s, l2: normalizeL2(s), le: normalize(s) })) },
  checkFills: {
    unknown: F_UNKNOWN, unknownBodyOk: F_UNKNOWN_BODY_OK,
    unfilled: F_UNFILLED, exactHit: F_EXACT_HIT, exactMiss: F_EXACT_MISS,
    candMiss: F_CAND_MISS, candCase: F_CAND_CASE, candInnerWs: F_CAND_INNER_WS, candTrim: F_CAND_TRIM,
  },
  assembleSkeleton: { S_EMPTY, S_FILLED, S_EXTRA },
});

/* 分组核验辅助：只报本组内的失败项（避免别组已知事实混入文案） */
const grpBad = chars => chars.filter(ch => normalizeL2(ch) !== F2H[ch]).map(ch => `${ch}→${JSON.stringify(normalizeL2(ch))}（期望 ${JSON.stringify(F2H[ch])}）`);

/* ---------------- 断言 ---------------- */
/* 1) keywords */
A.ok('keywords：必含齐全且无违禁词 → passed=true（missing/excluded 均空）',
  KW_OK.passed === true && (KW_OK.missing || []).length === 0 && (KW_OK.excluded || []).length === 0,
  JSON.stringify(KW_OK));
A.ok('keywords：必含缺失 → passed=false 且 missing 列出全部缺失词',
  KW_MISS.passed === false && JSON.stringify(KW_MISS.missing) === JSON.stringify(['必要条件', '充要条件']),
  JSON.stringify(KW_MISS));
A.ok('keywords：违禁词命中 → passed=false 且 excluded 列出该词',
  KW_EXCL.passed === false && JSON.stringify(KW_EXCL.excluded) === JSON.stringify(['发散']),
  JSON.stringify(KW_EXCL));
A.ok('keywords：多个违禁词全部列出（双向完整性）',
  KW_EXCL2.passed === false && JSON.stringify(KW_EXCL2.excluded) === JSON.stringify(['发散', '振荡']),
  JSON.stringify(KW_EXCL2));
A.ok('keywords：库名别名归一双向等价（Mathlib≡标准数学库 / ComplexToolkit≡本课程的证明库）',
  KW_ALIAS_LIB.passed === true && KW_ALIAS_RAW.passed === true && KW_ALIAS_EXCL.passed === false,
  `脱敏题面 passed=${KW_ALIAS_LIB.passed}，原始字面 passed=${KW_ALIAS_RAW.passed}，违禁库名命中 passed=${KW_ALIAS_EXCL.passed} excluded=${JSON.stringify(KW_ALIAS_EXCL.excluded)}`);
A.ok('keywords：mustInclude 关键词与作答各自全半角归一（（），）后可互配',
  KW_NORM.passed === true, JSON.stringify(KW_NORM));

/* 2) template */
A.ok('template：片段按序全部出现 → passed=true', T_OK.passed === true, JSON.stringify(T_OK));
A.ok('template：顺序写反 → passed=false 且 failedSegment.index 指向第一个无法按序匹配的片段',
  T_REVERSE.passed === false && T_REVERSE.failedSegment && T_REVERSE.failedSegment.index === 1,
  `全反序文本：${JSON.stringify(T_REVERSE)}（index 应为 1=乙段，而非最后一个片段）`);
A.ok('template：首片段整体缺失 → failedSegment.index=0',
  T_NOFIRST.passed === false && T_NOFIRST.failedSegment && T_NOFIRST.failedSegment.index === 0,
  JSON.stringify(T_NOFIRST));
A.ok('template：中间片段缺失 → failedSegment.index=该片段下标',
  T_NOMID.passed === false && T_NOMID.failedSegment && T_NOMID.failedSegment.index === 1,
  JSON.stringify(T_NOMID));
A.ok('template：片段与作答各自归一后匹配（片段内全角括号 ↔ 文本半角）',
  T_NORM.passed === true, JSON.stringify(T_NORM));

/* 3) candidates */
A.ok('candidates：规范句式 → passed=true', C_HIT.passed === true, JSON.stringify(C_HIT));
A.ok('candidates：非规范 → passed=false 且 matchHint 非空并含候选数',
  C_MISS.passed === false && typeof C_MISS.matchHint === 'string' && C_MISS.matchHint.length > 0 && C_MISS.matchHint.includes(`${CAND.length}`),
  JSON.stringify(C_MISS));
A.ok('candidates：首尾空白容忍（归一后与规范句式等价）',
  C_NORM.passed === true, JSON.stringify(C_NORM));
A.ok('checkL2：不受支持的口径类型 → passed=false 且 matchHint 说明（钉住）',
  C_TYPE.passed === false && typeof C_TYPE.matchHint === 'string' && C_TYPE.matchHint.length > 0,
  JSON.stringify(C_TYPE));

/* 4) normalizeL2 全半角表 */
A.ok(`normalizeL2 全半角表逐项：标点组1（，。；：？！）`,
  ['，', '。', '；', '：', '？', '！'].every(ch => normalizeL2(ch) === F2H[ch]),
  grpBad(['，', '。', '；', '：', '？', '！']).join('、'));
A.ok(`normalizeL2 全半角表逐项：括号/顿号（（）、）`,
  ['（', '）', '、'].every(ch => normalizeL2(ch) === F2H[ch]),
  grpBad(['（', '）', '、']).join('、'));
A.ok(`normalizeL2 全半角表逐项：书名号/方括号（《》【】）`,
  ['《', '》', '【', '】'].every(ch => normalizeL2(ch) === F2H[ch]),
  grpBad(['《', '》', '【', '】']).join('、'));
A.ok(`normalizeL2 全半角表逐项：引号（“”‘’）`,
  ['“', '”', '‘', '’'].every(ch => normalizeL2(ch) === F2H[ch]),
  grpBad(['“', '”', '‘', '’']).join('、'));
A.ok(`normalizeL2：全角空格（　）内部映射为半角空格、独立出现被 trim`,
  normalizeL2('a　b') === 'a b' && normalizeL2('　') === '',
  `内部实得 ${JSON.stringify(normalizeL2('a　b'))}，独立实得 ${JSON.stringify(normalizeL2('　'))}`);
A.ok(`normalizeL2：null/undefined → ''，连续空白折叠为单空格`,
  N_nullish.every(s => s === '') && N_ws === 'a b c',
  `nullish=${JSON.stringify(N_nullish)}，空白折叠实得 ${JSON.stringify(N_ws)}`);
A.ok(`normalizeL2：不做大小写折叠（'AbC' 保持原样）——钉住与 logic-engine.normalize 的口径差异`,
  N_case === 'AbC', `实得 ${JSON.stringify(N_case)}（差异面：大小写不在共同覆盖内，不算漂移）`);

/* 5) 两套归一一致性 */
A.ok(`两套归一对共同字符（，（））映射一致`,
  sharedCharBad.length === 0,
  sharedCharBad.map(x => `${x.ch}：normalizeL2=${JSON.stringify(x.l2)} vs normalize=${JSON.stringify(x.le)}`).join('、'));
A.ok(`两套归一行为级一致（探针串：normalizeL2(s).toLowerCase() === normalize(s)）`,
  consistencyBad.length === 0,
  consistencyBad.map(x => `${JSON.stringify(x.s)}：normalizeL2=${JSON.stringify(x.l2)} vs normalize=${JSON.stringify(x.le)}`).join('；'));

/* 6) checkFills */
A.ok('checkFills：unknown-slot 错误体完整（含全部未知键与全部已声明键）',
  F_UNKNOWN_BODY_OK, `实得 ${JSON.stringify(F_UNKNOWN)}`);
A.ok('checkFills：未填挖空位 → ok=true 但 passed=false，failedHoles 含该位，reason=mismatch',
  F_UNFILLED.ok === true && F_UNFILLED.passed === false && F_UNFILLED.reason === 'mismatch'
  && JSON.stringify(F_UNFILLED.failedHoles) === JSON.stringify([{ key: 'h2', type: 'candidates' }]),
  JSON.stringify(F_UNFILLED));
A.ok('checkFills：exact 全对 → passed=true；大小写不同 → 判错',
  F_EXACT_HIT.passed === true && F_EXACT_MISS.passed === false,
  `命中 ${JSON.stringify(F_EXACT_HIT.passed)}，大小写错 ${JSON.stringify(F_EXACT_MISS.failedHoles)}`);
A.ok('checkFills：candidates 候选外值判错（不得放行）',
  F_CAND_MISS.passed === false && JSON.stringify(F_CAND_MISS.failedHoles) === JSON.stringify([{ key: 'h2', type: 'candidates' }]),
  JSON.stringify(F_CAND_MISS));
A.ok('checkFills：candidates 比对为字面全等——大小写敏感（Simp）与内部空格敏感（"si mp"）均判错——钉住',
  F_CAND_CASE.passed === false && F_CAND_INNER_WS.passed === false,
  `Simp=${F_CAND_CASE.passed}，"si mp"=${F_CAND_INNER_WS.passed}`);
A.ok('checkFills：exact/candidates 两侧均 trim（首尾空白容忍）',
  F_CAND_TRIM.passed === true, JSON.stringify(F_CAND_TRIM));

/* 7) assembleSkeleton */
A.ok('assembleSkeleton：未填占位替换为空串，不残留 ⟦HOLE:…⟧ 文本',
  S_EMPTY === '前  中  后' && !S_EMPTY.includes('⟦HOLE') && !S_EMPTY.includes('⟧'),
  `实得 ${JSON.stringify(S_EMPTY)}`);
A.ok('assembleSkeleton：已填占位替换为作答值',
  S_FILLED === '前 X 中  后', `实得 ${JSON.stringify(S_FILLED)}`);
A.ok('assembleSkeleton：多余 fills 键不影响替换结果（未知键仅由 checkFills 拦截）——钉住',
  S_EXTRA === S_FILLED, `实得 ${JSON.stringify(S_EXTRA)}`);

console.log(`[l2-criteria-boundary] 全半角表 ${Object.keys(F2H).length} 项逐项核验；两套归一探针 ${CONSISTENCY_PROBES.length} 串`);
console.log(`[l2-criteria-boundary] 证据：${path.join(EVIDENCE_DIR, 'l2-criteria-boundary.json')}`);
A.finish();
