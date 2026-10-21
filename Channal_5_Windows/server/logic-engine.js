/* logic-engine.js —— 逻辑练习纯规则判定引擎（tasks §7.2，六题型）
 *
 * 六题型纯规则判定，复用 verify-engine 的归一化与匹配范式（同一确定性风格），但实现独立。
 * 判定返回：对 / 错 + 正确答案 + 错误定位说明（考查知识点 + 常见错误原因）。
 * 无口径条目（gradable=false）按自评题处理并显式排除出正确率计算。
 * 不占用编译会话锁、无 AI 参与。
 */

/** 通用归一化：去首尾空白、压缩内部空白、统一全半角与大小写。 */
export function normalize(s) {
  return String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[，,]/g, ',')
    .replace(/[（(]/g, '(')
    .replace(/[）)]/g, ')')
    .toLowerCase();
}

/** 数组类口径的作答归一：字符串按半角逗号或分号切分（保留项内全角逗号），数组原样返回，其余置空（不崩） */
const toList = v => (Array.isArray(v) ? v : (typeof v === 'string' ? v.split(/[,;；]/).map(s => s.trim()).filter(Boolean) : []));

const asSet = arr => new Set(toList(arr).map(normalize));

function setEqual(a, b) {
  const sa = asSet(a); const sb = asSet(b);
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

function seqEqual(a, b) {
  const aa = toList(a).map(normalize);
  const bb = toList(b).map(normalize);
  return aa.length === bb.length && aa.every((x, i) => x === bb[i]);
}

function gridEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((row, i) => {
    const rb = b[i];
    if (!Array.isArray(row) || !Array.isArray(rb) || row.length !== rb.length) return false;
    return row.every((v, j) => toBool(v) === toBool(rb[j]));
  });
}

/* 布尔口径：仅显式真值记为真（空串/null/未填不算真，避免 Boolean('') 误判） */
function toBool(v) {
  return v === true || v === '真' || (typeof v === 'string' && /^(true|1|t)$/i.test(v.trim()));
}

/**
 * 判定一道题。
 * @param {object} ex 题库条目（含 answer / match，服务端专有）
 * @param {any} submitted 学习者作答
 * @returns {{ gradable:boolean, correct?:boolean, answer?:any, knowledgePoint?:string, commonError?:string }}
 */
export function judgeExercise(ex, submitted) {
  const base = { knowledgePoint: ex.knowledgePoint || null, commonError: ex.commonError || null };
  if (ex.gradable === false || ex.answer === undefined || !ex.match) {
    return { gradable: false, ...base };
  }
  let correct = false;
  switch (ex.match) {
    case 'set-equal':
      correct = setEqual(submitted, ex.answer);
      break;
    case 'seq-equal':
      correct = seqEqual(submitted, ex.answer);
      break;
    case 'grid-equal':
      correct = gridEqual(submitted, ex.answer);
      break;
    case 'normalized-equal':
      correct = normalize(submitted) === normalize(ex.answer);
      break;
    case 'in-closed-set':
      correct = asSet(ex.answer).has(normalize(submitted));
      break;
    default:
      return { gradable: false, ...base };
  }
  return { gradable: true, correct, answer: ex.answer, ...base };
}