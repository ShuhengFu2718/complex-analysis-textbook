/* stable-key.js —— 列表项稳定键工具（QA-01-frontend-012）
 *
 * 规则：列表的 React key 不得用数组下标 —— 下标会随排序/增删错位，
 *       把输入框、选中态等 DOM 状态挂到错误的行上。
 * 做法：键由条目**内容**派生（与排序无关）；内容重复时以「同内容出现序号」消歧
 *       （重复项彼此可互换，故该序号不引入新的错位面）。
 */

/** 条目内容 → 键基串（默认：字符串直取，其余 JSON 序列化）。 */
export function keyOf(item) {
  if (item == null) return '';
  if (typeof item === 'string') return item;
  if (typeof item === 'number' || typeof item === 'boolean') return String(item);
  try { return JSON.stringify(item); } catch { return String(item); }
}

/** 为一组条目生成互异键数组；键与数组顺序无关（仅同内容重复项按出现次序消歧）。 */
export function stableKeys(items, keyOfItem = keyOf) {
  const seen = new Map();
  return (items || []).map((item, i) => {
    const base = String(keyOfItem(item, i) ?? '') || `item-${i}`;
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}#${n}`;
  });
}

/** 短哈希（用于无自然键的条目，如编译诊断行）。 */
export function hashKey(text) {
  const s = String(text ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
