/* 判定引擎（全部确定性比对，零 AI 参与）：关卡挖空匹配（v1.2）+ L2 受控自然语言纯规则判定（v1.3） */

import { stripLibNames } from './view-projector.js';

/** 库名别名归一：与视图下发层（view-projector.js 的 stripLibNames）保持同一套替换。 */
const libAlias = s => stripLibNames(s);

const HOLE_RE = /⟦HOLE:([^⟧]+)⟧/g;
const trim = v => String(v ?? '').trim();

/* 关卡判定：fills 键集合 == 挖空位声明；逐位按 exact / candidates 口径比对 */
export function checkFills(quiz, fills) {
  const keys = quiz.holes.map(h => h.key);
  const unknown = Object.keys(fills || {}).filter(k => !keys.includes(k));
  if (unknown.length) return { ok: false, error: `unknown-slot: ${unknown.join(',')}（挖空位声明：${keys.join(',')}）` };
  const failedHoles = [];
  for (const h of quiz.holes) {
    const v = trim(fills[h.key]);
    const hit = h.match === 'candidates'
      ? h.candidates.some(c => trim(c) === v)
      : trim(h.answer) === v;
    if (!hit) failedHoles.push({ key: h.key, type: h.match });
  }
  return { ok: true, passed: failedHoles.length === 0, reason: failedHoles.length ? 'mismatch' : null, failedHoles };
}

/* 骨架组装：占位符替换（未填挖空位按空串替换） */
export function assembleSkeleton(skeleton, fills) {
  return String(skeleton).replace(HOLE_RE, (_m, k) => String(fills?.[k] ?? ''));
}

/* L2 归一化：trim → 全角标点→半角 → 连续空白折叠为单空格 */
const FULL2HALF = { '，': ',', '。': '.', '；': ';', '：': ':', '？': '?', '！': '!', '（': '(', '）': ')', '、': ',', '《': '<', '》': '>', '【': '[', '】': ']', '“': '"', '”': '"', '‘': "'", '’': "'", '　': ' ' };
export function normalizeL2(t) {
  return String(t ?? '')
    .trim()
    .replace(/[，。；：？！（）、《》【】“”‘’　]/g, ch => FULL2HALF[ch] ?? ch)
    .replace(/\s+/g, ' ');
}

/* L2 三型纯规则判定：keywords（必含/违禁）/ template（片段按序）/ candidates（归一化全等）
   返回 { passed, missing?, excluded?, failedSegment?, matchHint? }——仅结构化定位，不生成自然语言反馈 */
export function checkL2(spec, text) {
  const t = normalizeL2(text);
  if (spec.type === 'keywords') {
    /* 库名别名归一（QA-02-api-005 的残留面）：视图下发层会把库名中性化（Mathlib → 标准数学库），
       而 L2 判定口径的必含关键词是**原始字面量** ⇒ 学习者照题面作答会因关键词对不上而被判错。
       故**只在本分支**把两侧都过同一套中性化，使「照脱敏题面作答」与「照原始口径作答」等价。
       （template / candidates 分支是字面全等，不得引入别名归一，否则会改变既有判定。） */
    const ta = libAlias(t);
    const missing = spec.mustInclude.filter(k => !ta.includes(libAlias(normalizeL2(k))));
    const excluded = (spec.mustExclude || []).filter(k => ta.includes(libAlias(normalizeL2(k))));
    return { passed: missing.length === 0 && excluded.length === 0, missing, excluded };
  }
  if (spec.type === 'template') {
    let pos = 0;
    for (let i = 0; i < spec.segments.length; i++) {
      const seg = normalizeL2(spec.segments[i]);
      const idx = t.indexOf(seg, pos);
      if (idx < 0) return { passed: false, failedSegment: { index: i, content: spec.segments[i] } };
      pos = idx + seg.length;
    }
    return { passed: true };
  }
  if (spec.type === 'candidates') {
    const hit = spec.candidates.some(c => normalizeL2(c) === t);
    return hit ? { passed: true } : { passed: false, matchHint: `表述与 ${spec.candidates.length} 个规范候选均不一致，请对照规范句式修改` };
  }
  return { passed: false, matchHint: '口径类型不受支持' };
}