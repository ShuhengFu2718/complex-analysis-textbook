/* quiz-skips.mjs —— 跳过清单 SSOT（与 verify-quiz-full.mjs 的 SKIPS 保持一致）
 * stepId → 跳过原因分类（statement-only / L3缓开 / 折叠子步 / L2章不启用 / 实测未过）。
 * 原因须具体；"元数据不足" 视为未知被闭合校验拒绝。
 */
export const SKIPS = {
  'ch01-field-nonzero-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch01-triangle-ineq-02': '折叠子步（等号条件步未单独形式化，无独立 Lean）',
  'ch02-diff-iff-real-cr-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-fderiv-real-01': '折叠子步（并入 cr-coords，ContinuousLinearMap.comp_fderiv 本 pin 无）',
  'ch02-fderiv-imag-01': '折叠子步（虚部投影子步，证明体 sorry）',
  'ch02-cr-coords-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-not-diff-conj-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-not-diff-normSq-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch02-amplitwist-conformal-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-higher-deriv-03': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-fta-05': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-max-mod-06': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-max-mod-region-08': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-uniform-conv-10': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-parametric-int-11': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch04-schwarz-reflect-12': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-cauchy-hadamard-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-radius-ratio-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-taylor-coeff-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-identity-thm-seq-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-identity-thm-02': '折叠子步（role: substep，并入 identity-thm-01）',
  'ch05-order-zero-02': '折叠子步（role: substep，并入 isolated-zeros-02）',
  'ch05-removable-sing-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch05-order-mul-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-residue-def-01': 'L3缓开（定义步 rfl 已桥接，proof-ir 明示不设关卡）',
  'ch06-simple-pole-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-argument-principle-02': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-real-rational-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）',
  'ch06-trig-rational-01': 'L3缓开（当前未登记经过复验的完整数学练习；不据此判断定理证明状态）'
};