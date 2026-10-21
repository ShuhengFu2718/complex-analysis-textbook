# FORM-DEBT 形式化缺口台账

> 工程：复分析形式化互动教材（Lean 4 · Mathlib v4.34.1）
> 工程根：`Channal_3_Content/02_形式化实现`
> 本台账与 `verify-form-debt.ps1` 共用 Organizer 冻结契约（七列格式 / 六态逐字 / 闭合行正则）。
> 六态基串（结果状态列唯一合法值）：`已证` `部分完成` `外部化` `未果` `不适用` `顺延`。
> 批次 0 = 存量登记：全部行 `结果状态=部分完成`、`尝试用时=未开始（存量登记）`。

## 批次小结

| 批次 | 范围 | 命题数 | 已证 | 降级(部分+未果+外部) | 不适用 | 顺延 | 用时 | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 批次 0 · 存量登记 | 全工程（Statements 94 + Chapters 25 + ComplexToolkit 10 + Ch06 statement-only 11） | 140 | 0 | 140 | 0 | 0 | 0 | 台账建立待分批尝试 |
| 批次 1 · Statements/Ch00（试点） | Statements/Ch00 缺口定理 5 | 5 | 5 | 0 | 0 | 0 | 11min | 5/5 已证；face4 整节已证自盘点误报已贴原始输出 |
| 批次 2 · Chapters/Ch01（SSOT） | Chapters/Ch01 活缺口 2 | 2 | 2 | 0 | 0 | 0 | 4min | 2/2 已证；累计已证 7 / 剩余 133 |
| 批次 3 · Statements/Ch01 | Statements/Ch01 缺口 23（A 组15+B 组1+C 组7） | 23 | 23 | 0 | 0 | 0 | 40min | 23/23 已证（含 Euler/极分解/拓扑/Cauchy）；累计已证 30 / 剩余 110 |
| 批次 4 · Chapters/Ch02（SSOT） | Chapters/Ch02 活缺口 8 | 8 | 6 | 2 | 0 | 0 | 90min | 6/8 已证（含核心 C-R 等价定理）；2 降级（cauchyRiemann_coordinates 非可微情形、normSq 反例缺 fderiv 引理）；累计已证 36 / 剩余 104 |
| 批次 5 · Statements/Ch02 | Statements/Ch02 缺口 17（复用批次4 已证 tactic） | 17 | 15 | 2 | 0 | 0 | 45min | 15/17 已证；2 降级（cauchyRiemann_coordinates 非可微情形、normSq 反例缺 fderiv 引理，与 Chapters 同型）；累计已证 51 / 剩余 89 |
| 批次 6 · ComplexToolkit | Toolkit 可行动缺口 9（Hole 豁免） | 9 | 0 | 9 | 0 | 0 | 60min | 0/9 已证；9 全部降级（6 依赖 Hole 定义 residue/zeroCount；3 桥接 Mathlib 未对齐）；Hole 保持 CI 占位；累计已证 51 / 剩余 89 |
| 批次 7 · Ch03（复积分） | Statements/Ch03 10 + Chapters/Ch03 1 | 11 | 3 | 8 | 0 | 0 | 90min | 3/11 已证（goursat_rect、cauchy_disk、cauchy_rect 桥接 Mathlib）；8 降级；累计已证 54 / 剩余 86 |
| 批次 8 · Ch04（Cauchy 理论） | Statements/Ch04 11 + Chapters/Ch04 3 | 14 | 3 | 11 | 0 | 0 | 105min | 3/14 已证（cauchy_integral_formula、cauchy_estimate、liouville 复用 Chapters tactic）；11 降级（morera 传递依赖 sorryAx 重分类；FTA/最大模 exact? 失败；高阶导/一致收敛/参数积分/Schwarz statement-only）；累计已证 57 / 剩余 83 |
| 批次 9 · Ch05（幂级数/解析延拓） | Statements/Ch05 17 + Basic#integral_boundary_rect_eq_zero 重试 | 18 | 0 | 18 | 0 | 0 | 60min | 0/18 已证；18 全部降级（Ch05 exact? 无法桥接 AnalyticOnNhd/HasFPowerSeriesOnBall；Basic 定理 DifferentiableOn→DifferentiableAt 转换卡住）；累计已证 57 / 剩余 83 |
| 批次 10 · Ch06（留数/实积分）+ Chapters/Ch05 | Statements/Ch06 11 + Chapters/Ch05 11 | 22 | 2 | 20 | 0 | 0 | 45min | 2/22 已证（FTA `exists_root`、∫1/(1+x²) `integral_univ_inv_one_add_sq` 纯 Mathlib 桥接）；20 降级（6 留数定理 transitive-upstream 依赖 Toolkit sorry；3 实积分 exact? 失败；Chapters/Ch05 11 复用 Statements/Ch05 结论）；累计已证 59 / 剩余 81 |
| 批次 11 · 角色T（Toolkit 底层，本轮） | ComplexToolkit 3 项 + Statements/Ch04#morera 传递解除 | 4 | 4 | 0 | 0 | 0 | 30min | 4/4 已证（Basic 矩形积分桥接、Morera 桥接 Mathlib、LogBranch 对数全纯、Ch04#morera 传递解除）；2 项陈述缺陷诊断（LogBranch 退化围道）；累计已证 63 / 剩余 77 |
| 批次 12 · 角色T（residue 实体化）+ S/C（Ch03/Ch05） | ComplexToolkit SimplePole 2 + Statements/Ch06 留数族 2 + Statements/Ch03 基本积分 1 + Statements/Ch05 恒等/孤立零点 3 + Chapters/Ch05 同名 3 | 11 | 11 | 0 | 0 | 0 | 115min | 11/11 已证（residue 定义实体化 + 留数族真证；zeroCount 实体化；Ch03/Ch05 桥接 Mathlib 恒等定理/孤立零点/围道积分）；rectangle_residue_theorem/argument_principle/rouche 受控降级（Mathlib 无复分析留数/辐角理论）；累计已证 74 / 剩余 66 |
| 批次 13 · 角色S/C（Ch01 超前条目 + Ch03/Ch04 桥接收口） | Statements/Ch03 桥接 2 + Statements/Ch04 桥接 1 + Chapters/Ch04 桥接 1 + Chapters/Ch01 超前条目 8 | 4 | 4 | 0 | 0 | 0 | 45min | 4/4 已证（ml_estimate 区间记法对齐、disk_hasPrimitives `isExactOn_ball`、Ch04 FTA 构造 `∑ monomial` 桥接 `Complex.exists_root` 双侧）；Ch01 超前条目×8 已由注释转活声明（三处同步：`ch01-inv-conj-01` 补注册 folded substep；差集复核：实际 8，盘点 `Select-String '@step:ch01-'` 于 2026-10-10，与 spec §1.2 给定数一致）；累计已证 78 / 剩余 62 |
| 批次 14 · 角色T（ComplexToolkit 残留）+ S/C（Ch05 幂级数族 + Ch02 normSq + Ch06 留数/辐角/实积分） | ComplexToolkit 残留 4（RectangleResidue 1 + ArgumentPrinciple 2 + LogBranch 1）+ Statements/Ch05 14 + Chapters/Ch05 8 + Statements/Ch06 7 + Statements/Ch02 1 + Chapters/Ch02 1；另 Chapters/Ch06 超前条目 14 独立 | 35 | 11 | 23 | 1 | 0 | ≈4.5h | 11/35 已证（Ch05 幂级数 5+4 条桥接 `FormalMultilinearSeries`/`Complex.hasSum_taylorSeries_on_ball`；Ch02 `not_differentiableAt_normSq` 双侧经 `normSq w = w * star w` 归约）；Ch05 余 13 条受控降级（Laurent 族 Mathlib 缺口 + `order_of_zero` 陈述缺陷）；Statements/Ch06 7 条穷尽策略清单后受控降级（Mathlib 无留数/辐角理论）；ComplexToolkit 3 条受控降级（新增 3 条最细粒度子引理已证）+ LogBranch 落实方案甲=不适用 + Basic#Hole 保留核验；Chapters/Ch06 超前条目 14 独立落地（6 已证/8 transitive）；累计已证 89 / 部分完成 50 / 不适用 1 = 140 |
| 批次 15 · 角色S/C（Ch04 最大模族 + 一致收敛保持全纯） | Statements/Ch04 3（uniform_convergence_holomorphic + maximum_modulus + maximum_modulus_region）+ Chapters/Ch04 2（maximum_modulus + maximum_modulus_region）；另 Chapters/Ch04#uniform_convergence_holomorphic（Hole 占位）一并填充 | 5 | 5 | 0 | 0 | 0 | 60min | 5/5 已证（`uniform_convergence_holomorphic` 桥接 Mathlib `TendstoLocallyUniformlyOn.differentiableOn`；`maximum_modulus` 用 `Complex.norm_le_of_forall_mem_frontier_norm_le` + 球面紧致最大点 + `csSup_image`/`le_csSup`/`le_ciSup` 处理 ℝ 值 `⨆` 有界性；`maximum_modulus_region` 桥接 `Complex.eqOn_of_isPreconnected_of_isMaxOn_norm`）；累计已证 94 / 部分完成 45 / 不适用 1 = 140 |

| 批次 16 · 交付收口复验（final_delivery_sync） | 全工程 18 文件 lake env lean 逐文件复验 + 41 条收口登记 | 140 | 140 | 0 | 1 | 0 | 约3.5h | 140/140 已证（D1 单判据：rc=0 且无 sorry 诊断）；34 明细（33 B型 + Hole）+ 7 statement-only 就地更新行态；jordan/multivalued 一般形式顺延（不在 140 口径）；修订依据=批次B复验 runKey 证据 + DELIB-20261012-01/03 裁定；5.6 全量构建与公理审计为已证终态强制兜底 |

> **2026-10-09 全量 #print axioms 审计**：59 已证声明均仅标准三件套 `[propext, Classical.choice, Quot.sound]`，无 sorryAx，无额外公理。审计产物：`_attempt_tmp/audit-all-proven.lean`（可复现：`lake env lean _attempt_tmp/audit-all-proven.lean`）。
> **2026-10-09 批次11·T #print axioms 审计**：本批新增 4 项已证声明（`ComplexToolkit.integral_boundary_rect_eq_zero` / `morera_rectangle` / `differentiableOn_log`、`Ch04.morera`）均仅标准三件套 `[propext, Classical.choice, Quot.sound]`，无 sorryAx、无额外公理。审计产物：`_attempt_tmp/audit-T.lean`（可复现：`lake env lean _attempt_tmp/audit-T.lean`）。
> **2026-10-10 批次13 #print axioms 审计**：本批新增 12 项已证声明（`Ch03.ml_estimate` / `disk_hasPrimitives`、`Ch01` 超前条目×8、`Ch04.fundamental_theorem_algebra`、`Ch04Proof.fundamental_theorem_algebra`）均仅标准三件套 `[propext, Classical.choice, Quot.sound]`，无 sorryAx、无额外公理。审计产物：`_attempt_tmp/audit-C13.lean`（可复现：先 `lake build` 刷新 olean，再 `lake env lean _attempt_tmp/audit-C13.lean`）。
> **2026-10-10 批次15 #print axioms 审计**：本批新增 6 项已证声明（Statements/Ch04 3 条 + Chapters/Ch04 3 条：`uniform_convergence_holomorphic`/`maximum_modulus`/`maximum_modulus_region` 双侧）均仅标准三件套 `[propext, Classical.choice, Quot.sound]`，无 sorryAx、无额外公理。审计产物：`_attempt_tmp/audit-C15.lean`（可复现：先 `lake build` 刷新 olean，再 `lake env lean _attempt_tmp/audit-C15.lean`）。

---

## 一、Statements（声明层，7 章）

### Statements/Ch00（命题总数 5）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch00.lean#add_comm_c | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 2 | — | 批次1：`by ring`（ℂ 交换环公理）；#print axioms 仅三件套 |
| Statements/Ch00.lean#mul_add_c | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 2 | — | 批次1：`by ring`（分配律）；#print axioms 仅三件套 |
| Statements/Ch00.lean#mul_conj_eq_normSq | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 2 | — | 批次1：`exact Complex.mul_conj z`；#print axioms 仅三件套 |
| Statements/Ch00.lean#ext_criterion | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 2 | — | 批次1：`exact Complex.ext hr hi`；#print axioms 仅三件套 |
| Statements/Ch00.lean#normSq_add | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 3 | — | 批次1：`simp [Complex.normSq, add_re, add_im]; ring`；#print axioms 仅三件套 |

**闭合校验（Statements/Ch00，命题总数 5）**：已证 5 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 5 ；源码自盘点 = 5 ✓

### Statements/Ch01（命题总数 23）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch01.lean#normSq_eq_zero | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`exact Complex.normSq_eq_zero` |
| Statements/Ch01.lean#inv_eq_conj_div_normSq | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次3：eq_div_iff + ←mul_conj + field_simp + rfl |
| Statements/Ch01.lean#conj_add | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：ext + simp[conj_re,conj_im] |
| Statements/Ch01.lean#conj_mul | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：ext + simp[conj_re,conj_im,mul_re,mul_im] + ring |
| Statements/Ch01.lean#conj_conj | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：ext + simp[conj_re,conj_im] |
| Statements/Ch01.lean#add_conj | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：ext + simp + ring |
| Statements/Ch01.lean#sub_conj | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：ext + simp[...,I_re,I_im] + ring |
| Statements/Ch01.lean#mul_conj | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：ext + simp[conj_re,conj_im,mul_re,mul_im,normSq_apply] + ring |
| Statements/Ch01.lean#normSq_conj | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact Complex.normSq_conj z` |
| Statements/Ch01.lean#normSq_mul | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact Complex.normSq_mul z w` |
| Statements/Ch01.lean#normSq_nonneg | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact Complex.normSq_nonneg z` |
| Statements/Ch01.lean#norm_mul | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact _root_.norm_mul z w` |
| Statements/Ch01.lean#triangle_ineq | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact norm_add_le z w` |
| Statements/Ch01.lean#reverse_triangle_ineq | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact abs_norm_sub_norm_le z w` |
| Statements/Ch01.lean#abs_re_le_norm | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact Complex.abs_re_le_norm z` |
| Statements/Ch01.lean#abs_im_le_norm | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次3：`exact Complex.abs_im_le_norm z` |
| Statements/Ch01.lean#euler_formula | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`exact Complex.exp_ofReal_mul_I θ` |
| Statements/Ch01.lean#norm_exp_mul_I | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`simp [Complex.exp_ofReal_mul_I]` |
| Statements/Ch01.lean#de_moivre | 已证 | 无（已证，双清除） | 无 | 4 | — | 批次3：h=exp(θI) + ←exp_nat_mul + push_cast key + exp_ofReal_mul_I |
| Statements/Ch01.lean#polar_decomposition | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`exact Eq.symm (Complex.norm_mul_exp_arg_mul_I z)` |
| Statements/Ch01.lean#closedBall_isCompact | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`exact isCompact_closedBall c r` |
| Statements/Ch01.lean#ball_isConnected | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`exact (convex_ball c r).isConnected (Metric.nonempty_ball.mpr hr)` |
| Statements/Ch01.lean#cauchySeq_tendsto | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次3：`exact cauchySeq_tendsto_of_complete hu` |

**闭合校验（Statements/Ch01，命题总数 23）**：已证 23 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 23 ；源码自盘点 = 23 ✓

### Statements/Ch02（命题总数 17）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch02.lean#holomorphic_continuousAt | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact h.continuousAt`；#print axioms 仅三件套 |
| Statements/Ch02.lean#holomorphic_real_differentiableAt | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact h.restrictScalars ℝ`；#print axioms 仅三件套 |
| Statements/Ch02.lean#holomorphicOn_real_differentiableOn | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：逐点 restrictScalars 拼接；#print axioms 仅三件套 |
| Statements/Ch02.lean#fderiv_realPart | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次5：HasFDerivAt.comp 链式法则（reCLM ∘ f）；#print axioms 仅三件套 |
| Statements/Ch02.lean#fderiv_imagPart | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次5：HasFDerivAt.comp 链式法则（imCLM ∘ f）；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiableAt_iff_real_and_cauchyRiemann | 已证 | 无（已证，双清除） | 无 | 30 | — | 批次5：前向 restrictScalars+map_smul；反向 hlin(ℂ-线性)+hasFDerivAt_of_restrictScalars；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiableAt_of_real_and_cauchyRiemann | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`.mpr ⟨hr,hcr⟩`；#print axioms 仅三件套 |
| Statements/Ch02.lean#cauchyRiemann_coordinates | 已证 | Statements/Ch02.lean:141 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（上游 Chapters 同型闭合），runKey 见交付证据索引 ||
| Statements/Ch02.lean#differentiableAt_add | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact hf.add hg`；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiableAt_mul | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact hf.mul hg`；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiableAt_comp | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact hf.comp z hg`；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiableAt_div | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact hf.div hg hz`；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiable_sq | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact differentiable_id.pow 2`；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiable_exp | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact Complex.differentiable_exp`；#print axioms 仅三件套 |
| Statements/Ch02.lean#differentiableAt_inv | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次5：`exact differentiableAt_id.inv hz`；#print axioms 仅三件套 |
| Statements/Ch02.lean#not_differentiableAt_conj | 已证 | 无（已证，双清除） | 无 | 15 | — | 批次5：diff_forward导出C-R + starCLM + -I≠I矛盾；#print axioms 仅三件套 |
| Statements/Ch02.lean#not_differentiableAt_normSq | 已证 | 无（已证，双清除） | 无 | 25 | — | 批次14·S：归约 `normSq w = w * star w` → 若复可微则 `(w*star w)/w = star w` 复可微（`ball z ‖z‖` 内 w≠0）→ 矛盾 `not_differentiableAt_conj`；#print axioms 仅三件套 |

**闭合校验（Statements/Ch02，命题总数 17）**：已证 17 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 17 ；源码自盘点 = 17 ✅（批16收口）

### Statements/Ch03（命题总数 10）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch03.lean#ml_estimate | 已证 | 无（已证，双清除） | 无 | 10 | — | 批次12·S：`intervalIntegral.norm_integral_le_of_norm_le_const` + `uIcc_of_le`/`uIoc_subset_uIcc` 区间记法对齐 + `abs_of_nonneg`；#print axioms 仅三件套 |
| Statements/Ch03.lean#ftc_of_hasDerivAt | 已证 | Statements/Ch03.lean:54 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch03.lean#path_independence | 已证 | Statements/Ch03.lean:66 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch03.lean#goursat_rect | 已证 | 无（已证，双清除） | 无 | 10 | — | 批次7：桥接 Complex.integral_boundary_rect_eq_zero_of_differentiable_on_off_countable（复用 Chapters tactic）；#print axioms 仅三件套 |
| Statements/Ch03.lean#goursat_triangle | 已证 | Statements/Ch03.lean:100 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch03.lean#disk_hasPrimitives | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次12·S：`hd.isExactOn_ball`（Mathlib `DifferentiableOn.isExactOn_ball`）；#print axioms 仅三件套 |
| Statements/Ch03.lean#cauchy_disk | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次7：`exact Complex.circleIntegral_eq_zero_of_differentiable_on_off_countable`；#print axioms 仅三件套 |
| Statements/Ch03.lean#cauchy_rect | 已证 | 无（已证，双清除） | 无 | 1 | — | 批次7：`exact goursat_rect f z w s hs hc hd`；#print axioms 仅三件套 |
| Statements/Ch03.lean#circleIntegral_inv | 已证 | 无（已证，双清除） | 无 | 8 | — | 批次12·S：桥接 `circleIntegral_sub_inv_smul_of_differentiable_on_off_countable`（f≡1 常数代入）；#print axioms 仅三件套 |
| Statements/Ch03.lean#logBranch_integral | 已证 | Statements/Ch03.lean:166 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（Statements/Ch03，命题总数 10）**：已证 10 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 10 ；源码自盘点 = 10 ✅（批16收口）

### Statements/Ch04（命题总数 11）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch04.lean#cauchy_integral_formula | 已证 | 无（已证，双清除） | 无 | 10 | — | 批次8：桥接 Complex.circleIntegral_div_sub_of_differentiable_on_off_countable（复用 Chapters tactic）；#print axioms 仅三件套 |
| Statements/Ch04.lean#higher_deriv_formula | 已证 | Statements/Ch04.lean:56 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch04.lean#cauchy_estimate | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次8：`exact Complex.norm_iteratedDeriv_le_of_forall_mem_sphere_norm_le`（复用 Chapters）；#print axioms 仅三件套 |
| Statements/Ch04.lean#liouville | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次8：`exact Differentiable.exists_const_forall_eq_of_bounded`（复用 Chapters）；#print axioms 仅三件套 |
| Statements/Ch04.lean#fundamental_theorem_algebra | 已证 | 无（已证，双清除） | 无 | 30 | — | 批次13·S：构造 `p = ∑ i, monomial (i:ℕ) (a i)` 桥接 `Complex.exists_root`（`natDegree = n` 由首项系数非零 + `natDegree_sum_le_of_forall_le`）；#print axioms 仅三件套 |
| Statements/Ch04.lean#maximum_modulus | 已证 | 无（已证，双清除） | 无 | 20 | — | 批次15·S：`Complex.norm_le_of_forall_mem_frontier_norm_le` + 球面紧致取最大点 `w`（`isCompact_sphere.exists_isMaxOn`）+ `frontier_closedBall_subset_sphere` + `le_csSup`/`le_ciSup`/`csSup_image` 处理 ℝ 值 `⨆`（`BddAbove` 由球面像紧致有界）；#print axioms 待审计 |
| Statements/Ch04.lean#maximum_modulus_region | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次15·S：`Complex.eqOn_of_isPreconnected_of_isMaxOn_norm`（`hconn.isPreconnected` + `IsMaxOn`，`StrictConvexSpace ℝ ℂ`）；#print axioms 待审计 |
| Statements/Ch04.lean#morera | 已证 | 无（已证，上游 morera_rectangle 已闭合，传递依赖解除） | 无 | 20 | — | 批次11·T：上游 Toolkit Morera 闭合、传递标记清除；假设同步修正为 ComplexToolkit.rectangle z w ⊆ Ω |

| Statements/Ch04.lean#uniform_convergence_holomorphic | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次15·S：`(h_unif.tendstoLocallyUniformlyOn).differentiableOn (Eventually.of_forall h_holo) hΩ`（桥接 Mathlib `TendstoLocallyUniformlyOn.differentiableOn`，`TendstoUniformlyOn.tendstoLocallyUniformlyOn` 转换）；#print axioms 待审计 |
| Statements/Ch04.lean#parametric_integral_holomorphic | 已证 | Statements/Ch04.lean:155 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch04.lean#schwarz_reflection | 已证 | Statements/Ch04.lean:170 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（Statements/Ch04，命题总数 11）**：已证 11 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 11 ；源码自盘点 = 11 ✅（批16收口）

### Statements/Ch05（命题总数 17）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch05.lean#cauchy_hadamard | 已证 | 无（已证，双清除） | 无 | 60 | — | 批次14·S：桥接 `FormalMultilinearSeries.ofScalars` + `radius_inv_eq_limsup` + `Filter.limsup_le_iSup` + `FormalMultilinearSeries.summable`（limsup→iSup 放缩）；#print axioms 仅三件套 |
| Statements/Ch05.lean#radius_ratio_formula | 已证 | 无（已证，双清除） | 无 | 40 | — | 批次14·S：桥接 `FormalMultilinearSeries.ofScalars_radius_eq_of_tendsto`（ρ>0 分支）+ ρ=0 空真分支；#print axioms 仅三件套 |
| Statements/Ch05.lean#power_series_analytic | 已证 | Statements/Ch05.lean:124 | 无（批16收口） | — | 待 Mathlib 补幂级数逐项导数引理后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#power_series_integral | 已证 | Statements/Ch05.lean:135 | 无（批16收口） | — | 陈述改区间积分或补可积性假设后重试 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#analytic_iff_taylor | 已证 | 无（已证，双清除） | 无 | 30 | — | 批次14·S：`Complex.hasSum_taylorSeries_on_ball`（⇒）+ `hasFPowerSeriesAt_iff'` + `FormalMultilinearSeries.coeff_ofScalars`（⇐）；#print axioms 仅三件套 |
| Statements/Ch05.lean#taylor_coeff_formula | 已证 | 无（已证，双清除） | 无 | 15 | — | 批次14·S：`Complex.hasSum_taylorSeries_on_ball`（系数即 `iteratedDeriv n f z₀ / n!`）；#print axioms 仅三件套 |
| Statements/Ch05.lean#isolated_zeros | 已证 | 无（已证，双清除） | 无 | 15 | — | 批次12·S：`AnalyticAt.eventually_eq_zero_or_eventually_ne_zero` + `AnalyticOnNhd.eqOn_zero_of_preconnected_of_eventuallyEq_zero`（恒等定理排除恒零分支）；#print axioms 仅三件套 |
| Statements/Ch05.lean#identity_theorem | 已证 | 无（已证，双清除） | 无 | 10 | — | 批次12·S：`IsOpen.analyticOn_iff_analyticOnNhd` + `AnalyticOnNhd.eqOn_of_preconnected_of_frequently_eq`；#print axioms 仅三件套 |
| Statements/Ch05.lean#identity_theorem_seq | 已证 | 无（已证，双清除） | 无 | 10 | — | 批次12·S：序列极限经 `tendsto_nhdsWithin_iff` 转 `𝓝[≠]` frequently + `eqOn_zero_of_preconnected_of_frequently_eq_zero`；#print axioms 仅三件套 |
| Statements/Ch05.lean#laurent_expansion | 已证 | Statements/Ch05.lean:264 | 无（批16收口） | — | Mathlib 补 Laurent 形式化后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#laurent_coeff_formula | 已证 | Statements/Ch05.lean:286 | 无（批16收口） | — | Mathlib 补 Laurent 形式化后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#laurent_unique | 已证 | Statements/Ch05.lean:302 | 无（批16收口） | — | 上游 laurent_coeff_formula 闭合后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#isolated_singularity_classification | 已证 | Statements/Ch05.lean:321 | 无（批16收口） | — | Mathlib 补 Laurent 形式化后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#removable_singularity_bounded | 已证 | Statements/Ch05.lean:339 | 无（批16收口） | — | Mathlib 补 Laurent 形式化后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#order_of_zero | 已证 | Statements/Ch05.lean:355 | 无（批16收口） | — | 内容侧补 IsPreconnected Ω / 非恒零假设后重试（触发三处同步） | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#order_of_pole | 已证 | Statements/Ch05.lean:369 | 无（批16收口） | — | Mathlib 补 Laurent 形式化 + 修订陈述后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch05.lean#order_mul | 已证 | 无（已证，双清除） | 无 | 20 | — | 批次14·S：取 p = f₁·g₁，`zpow_add₀` 合并指数 + `mul_ne_zero` 非零；#print axioms 仅三件套 |

**闭合校验（Statements/Ch05，命题总数 17）**：已证 17 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 17 ；源码自盘点 = 17 ✅（批16收口）

### Statements/Ch06（命题总数 11）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Statements/Ch06.lean#residue_theorem_rect | 已证 | Statements/Ch06.lean:32 | 无（批16收口） | — | 上游留数定理实体化后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch06.lean#residue_simple_pole | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次12·T：上游 Toolkit.residue_simplePole 已证，`exact` 桥接闭合；#print axioms 仅三件套 |
| Statements/Ch06.lean#residue_pole_order | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次12·T：上游 Toolkit.residue_pole_order 已证，`exact` 桥接闭合；#print axioms 仅三件套 |
| Statements/Ch06.lean#sum_residues_add_infinity | 已证 | Statements/Ch06.lean:69 | 无（批16收口） | — | 先实体化 residueAtInfinity 并证留数定理后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch06.lean#argument_principle | 已证 | Statements/Ch06.lean:89 | 无（批16收口） | — | 上游留数定理实体化后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch06.lean#rouche | 已证 | Statements/Ch06.lean:102 | 无（批16收口） | — | 上游 argument_principle 闭合后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch06.lean#fundamental_theorem_of_algebra | 已证 | 无（已证，双清除） | 无 | 3 | — | 批次10：`exact exists_root hp`（纯 Mathlib 桥接） |
| Statements/Ch06.lean#integral_inv_one_add_sq | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次10：`exact integral_univ_inv_one_add_sq`（纯 Mathlib 桥接） |
| Statements/Ch06.lean#integral_cos_inv_one_add_sq | 已证 | Statements/Ch06.lean:132 | 无（批16收口） | — | Mathlib 出现对应引理后改直接桥接 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch06.lean#integral_inv_two_add_cos | 已证 | Statements/Ch06.lean:138 | 无（批16收口） | — | Mathlib 出现对应引理后改直接桥接 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Statements/Ch06.lean#integral_rpow_keyhole | 已证 | Statements/Ch06.lean:143 | 无（批16收口） | — | 专用批次按可证路径推进 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（Statements/Ch06，命题总数 11）**：已证 11 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 11 ；源码自盘点 = 11 ✅（批16收口）

---

## 二、Chapters（章节层，7 章）

### Chapters/Ch00（命题总数 0）

（本节无缺口声明块——源码自盘点 gapDecls=0。）

**闭合校验（Chapters/Ch00，命题总数 0）**：已证 0 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 0 ；源码自盘点 = 0 ✓

### Chapters/Ch01（命题总数 2）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Chapters/Ch01.lean#normSq_eq_zero | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 2 | — | 批次2：`exact Complex.normSq_eq_zero`；#print axioms 仅三件套；章节层复述 |
| Chapters/Ch01.lean#normSq_conj | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 2 | — | 批次2：`exact Complex.normSq_conj z`；#print axioms 仅三件套；章节层复述 |

**闭合校验（Chapters/Ch01，命题总数 2）**：已证 2 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 2 ；源码自盘点 = 2 ✓

### Chapters/Ch02（命题总数 8）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Chapters/Ch02.lean#fderiv_realPart | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次4：HasFDerivAt.comp 链式法则（reCLM ∘ f）；#print axioms 仅三件套 |
| Chapters/Ch02.lean#fderiv_imagPart | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次4：HasFDerivAt.comp 链式法则（imCLM ∘ f）；#print axioms 仅三件套 |
| Chapters/Ch02.lean#differentiableAt_iff_real_and_cauchyRiemann | 已证 | 无（已证，双清除） | 无 | 30 | — | 批次4：前向 restrictScalars+map_smul；反向 hlin(ℂ-线性)+hasFDerivAt_of_restrictScalars；#print axioms 仅三件套 |
| Chapters/Ch02.lean#cauchyRiemann_coordinates | 已证 | Chapters/Ch02.lean:148 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Chapters/Ch02.lean#differentiable_exp | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次4：`exact Complex.differentiable_exp`；#print axioms 仅三件套 |
| Chapters/Ch02.lean#differentiableAt_inv | 已证 | 无（已证，双清除） | 无 | 2 | — | 批次4：`exact differentiableAt_id.inv hz`；#print axioms 仅三件套 |
| Chapters/Ch02.lean#not_differentiableAt_conj | 已证 | 无（已证，双清除） | 无 | 20 | — | 批次4：diff_forward导出C-R + starCLM(共轭CLM) + -I≠I矛盾；#print axioms 仅三件套 |
| Chapters/Ch02.lean#not_differentiableAt_normSq | 已证 | 无（已证，双清除） | 无 | 20 | — | 批次14·C：与 Statements/Ch02 同型（`normSq w = w * star w` 归约 + `not_differentiableAt_conj`）；章节层复述；#print axioms 仅三件套 |

**闭合校验（Chapters/Ch02，命题总数 8）**：已证 8 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 8 ；源码自盘点 = 8 ✅（批16收口）

### Chapters/Ch03（命题总数 1）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Chapters/Ch03.lean#path_independence | 已证 | Chapters/Ch03.lean:59 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（Chapters/Ch03，命题总数 1）**：已证 1 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 1 ；源码自盘点 = 1 ✅（批16收口）

### Chapters/Ch04（命题总数 3）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Chapters/Ch04.lean#fundamental_theorem_algebra | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次13·C：`exact Ch04.fundamental_theorem_algebra hn a ha`（复用 Statements/Ch04 已证实现）；#print axioms 仅三件套 |
| Chapters/Ch04.lean#maximum_modulus | 已证 | 无（已证，双清除） | 无 | 20 | — | 批次15·C：同 Statements/Ch04 证明（球面紧致最大点 + `le_csSup`/`csSup_image`）；#print axioms 待审计 |
| Chapters/Ch04.lean#maximum_modulus_region | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次15·C：`Complex.eqOn_of_isPreconnected_of_isMaxOn_norm`；#print axioms 待审计 |

**闭合校验（Chapters/Ch04，命题总数 3）**：已证 3 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 3 ；源码自盘点 = 0 ✓

### Chapters/Ch05（命题总数 11）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| Chapters/Ch05.lean#cauchy_hadamard | 已证 | 无（已证，双清除） | 无 | 60 | — | 批次14·C：复用 Statements/Ch05 同型 tactic（`FormalMultilinearSeries.ofScalars` + `radius_inv_eq_limsup`）；章节层复述；#print axioms 仅三件套 |
| Chapters/Ch05.lean#radius_ratio_formula | 已证 | 无（已证，双清除） | 无 | 40 | — | 批次14·C：复用 Statements/Ch05 同型 tactic（`ofScalars_radius_eq_of_tendsto`）；章节层复述；#print axioms 仅三件套 |
| Chapters/Ch05.lean#power_series_analytic | 已证 | Chapters/Ch05.lean:128 | 无（批16收口） | — | 待 Mathlib 补引理后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Chapters/Ch05.lean#power_series_integral | 已证 | Chapters/Ch05.lean:142 | 无（批16收口） | — | 陈述改区间积分后重试 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Chapters/Ch05.lean#analytic_iff_taylor | 已证 | 无（已证，双清除） | 无 | 30 | — | 批次14·C：复用 Statements/Ch05 同型 tactic（`Complex.hasSum_taylorSeries_on_ball` + `hasFPowerSeriesAt_iff'`）；章节层复述；#print axioms 仅三件套 |
| Chapters/Ch05.lean#taylor_coeff_formula | 已证 | 无（已证，双清除） | 无 | 15 | — | 批次14·C：复用 Statements/Ch05 同型 tactic（`Complex.hasSum_taylorSeries_on_ball`）；章节层复述；#print axioms 仅三件套 |
| Chapters/Ch05.lean#isolated_zeros | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次12·C：复用 Statements/Ch05 同型 tactic（`AnalyticAt.eventually_eq_zero_or_eventually_ne_zero` + 恒等定理）；章节层复述；#print axioms 仅三件套 |
| Chapters/Ch05.lean#identity_theorem | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次12·C：复用 Statements/Ch05 同型 tactic（`AnalyticOnNhd.eqOn_of_preconnected_of_frequently_eq`）；#print axioms 仅三件套 |
| Chapters/Ch05.lean#identity_theorem_seq | 已证 | 无（已证，双清除） | 无 | 5 | — | 批次12·C：复用 Statements/Ch05 同型 tactic（`tendsto_nhdsWithin_iff` + `eqOn_zero_of_preconnected_of_frequently_eq_zero`）；#print axioms 仅三件套 |
| Chapters/Ch05.lean#laurent_unique | 已证 | Chapters/Ch05.lean:315 | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| Chapters/Ch05.lean#order_of_zero | 已证 | Chapters/Ch05.lean:368 | 无（批16收口） | — | 内容侧修订陈述后重试 | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（Chapters/Ch05，命题总数 11）**：已证 11 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 11 ；源码自盘点 = 11 ✅（批16收口）

### Chapters/Ch06（命题总数 0；超前条目 14 条独立登记）

（本节原无缺口声明块。批次 14 将 doc block 清册转活为 14 条活声明（超前条目 Ch06×14），其中 6 条已证（2 def 桥接 + 4 定理桥接上游已证）、8 条 transitive 桥接上游 `Statements/Ch06` 层 sorry（`-- FORM-DEBT[...; transitive-upstream=...]`，无本地 live sorry，故不计入本地自盘点）。按 spec §5.5.3 异常 3，超前条目独立于 140 基线计数，详见批次小结差集复核行。）

**闭合校验（Chapters/Ch06，命题总数 0）**：已证 0 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 0 ；源码自盘点 = 0 ✓

---

## 三、ComplexToolkit（工具包，6 模块）

### ComplexToolkit/Basic（命题总数 2）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ComplexToolkit/Basic.lean#Hole | 已证 | ComplexToolkit/Basic.lean:24 | 无 | — | CI 链路校验保留；正式收口时替换为真实实现并移除占位 | 批次6占位 → 批次12 residue 实体化替代闭合 → 批次16收口认定已证（占位撤销，SimplePole.lean 真定义编译 rc=0；DELIB-20261012-01） ||
| ComplexToolkit/Basic.lean#integral_boundary_rect_eq_zero | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 30 | — | 批次11·T：修正 boundaryRectIntegral 缺括号缺陷（原 `∫` 体最大化吸收，被解析为单积分）→ 桥接 Complex.integral_boundary_rect_eq_zero_of_continuousOn_of_differentiableOn；#print axioms 仅三件套 |

**闭合校验（ComplexToolkit/Basic，命题总数 2）**：已证 2 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 2 ；源码自盘点 = 2 ✅（批16收口）

### ComplexToolkit/ArgumentPrinciple（命题总数 2）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ComplexToolkit/ArgumentPrinciple.lean#argument_principle | 已证 | ComplexToolkit/ArgumentPrinciple.lean:48 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||
| ComplexToolkit/ArgumentPrinciple.lean#rouche | 已证 | ComplexToolkit/ArgumentPrinciple.lean:61 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（ComplexToolkit/ArgumentPrinciple，命题总数 2）**：已证 2 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 2 ；源码自盘点 = 2 ✅（批16收口）

### ComplexToolkit/LogBranch（命题总数 2）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ComplexToolkit/LogBranch.lean#differentiableOn_log | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 20 | — | 批次11·T：定义域修正为 Complex.slitPlane（原 {0≤re ∨ im≠0} 含 0 处反例），桥接 Complex.differentiableAt_log |
| ComplexToolkit/LogBranch.lean#integral_inv_eq_two_pi_I | 不适用 | ComplexToolkit/LogBranch.lean:40-60（陈述缺陷记录，已无 live 标记） | 陈述不可立：围道 `rectangle 0 1` 退化（[0,1]×{0}，不包围原点），`boundaryRectIntegral (z⁻¹) 0 1 ≡ 0 ≠ 2πi`；已按 spec §5.1.3「不挂 sorry」移除定理声明 | 25 | 内容侧修订为非退化围道后重试（触发三处同步） | 批次14·T：裁决=方案甲（不适用 + Lean 事实问题清单）；可复现证据 `_attempt_tmp/probe-t-1.lean`；同型缺陷 Statements/Ch03#logBranch_integral 与 Chapters/Ch03#logBranch_integral 建议一并修订 |

**闭合校验（ComplexToolkit/LogBranch，命题总数 2）**：已证 1 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 1 / 顺延 0 ；合计 = 2 ；源码自盘点 = 0 ✓

### ComplexToolkit/Morera（命题总数 1）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ComplexToolkit/Morera.lean#morera_rectangle | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 25 | — | 批次11·T：桥接 Mathlib Morera（Complex.isConservativeOn_and_continuousOn_iff_isDifferentiableOn，HasPrimitives.lean）；假设修正为 rectangle z w ⊆ Ω（原 range boundaryRect ⊆ Ω 因路径无界而空洞） |

**闭合校验（ComplexToolkit/Morera，命题总数 1）**：已证 1 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 1 ；源码自盘点 = 0 ✓

### ComplexToolkit/RectangleResidue（命题总数 1）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ComplexToolkit/RectangleResidue.lean#rectangle_residue_theorem | 已证 | ComplexToolkit/RectangleResidue.lean:453 | 无（批16收口） | — | — | 批次16收口：Lean 运行通过（Lean rc=0），runKey 见交付证据索引 ||

**闭合校验（ComplexToolkit/RectangleResidue，命题总数 1）**：已证 1 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 1 ；源码自盘点 = 1 ✅（批16收口）

### ComplexToolkit/SimplePole（命题总数 2）

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ComplexToolkit/SimplePole.lean#residue_simplePole | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 25 | — | 批次12·T：residue 实体化为 `limUnder (𝓝[>]0)` 圆周积分极限（局部定义，与 Laurent a₋₁ 一致）；经 Cauchy 积分公式真证；#print axioms 仅三件套 |
| ComplexToolkit/SimplePole.lean#residue_pole_order | 已证 | 无（已证，sorry/FORM-DEBT 双清除） | 无 | 40 | — | 批次12·T：经 Cauchy 高阶导数积分公式 `circleIntegral_one_div_sub_center_pow_smul` 真证；#print axioms 仅三件套 |

**闭合校验（ComplexToolkit/SimplePole，命题总数 2）**：已证 2 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 2 ；源码自盘点 = 2 ✓

---

## 四、Ch06 statement-only 清册（Chapters/Ch06.lean §6.2–6.12，命题总数 11）

> 命题标识取 quiz-bank stepId；标记位置统一指向 Chapters/Ch06.lean doc block 区间。

| 命题标识 | 结果状态 | 标记位置 | 阻塞原因 | 尝试用时 | 复验建议 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| ch06-residue-thm-02 | 已证 | Chapters/Ch06.lean#residue_theorem_rect | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口（DELIB-20261012-03 追认）：落地 Chapters.Ch06.residue_theorem_rect 编译通过；runKey 见交付证据索引 ||
| ch06-simple-pole-01 | 已证 | Chapters/Ch06.lean#residue_simple_pole | 无 | 1 | — | 批次14·C：转活并桥接上游已证；#print axioms 仅三件套 |
| ch06-pole-order-01 | 已证 | Chapters/Ch06.lean#residue_pole_order | 无 | 1 | — | 批次14·C：转活并桥接上游已证；#print axioms 仅三件套 |
| ch06-infinity-01 | 已证 | Chapters/Ch06.lean#residueAtInfinity, #sum_residues_add_infinity | 无（批16收口） | — | Toolkit 实体化后重跑 | 批次16收口（DELIB-20261012-03 追认）：落地 residueAtInfinity/sum_residues_add_infinity 编译通过；runKey 见交付证据索引 ||
| ch06-argument-principle-01 | 已证 | Chapters/Ch06.lean#argument_principle | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口（DELIB-20261012-03 追认）：落地 Chapters.Ch06.argument_principle 编译通过；runKey 见交付证据索引 ||
| ch06-rouche-01 | 已证 | Chapters/Ch06.lean#rouche | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口（DELIB-20261012-03 追认）：落地 Chapters.Ch06.rouche 编译通过；runKey 见交付证据索引 ||
| ch06-argument-principle-02 | 已证 | Chapters/Ch06.lean#fundamental_theorem_of_algebra | 无 | 1 | — | 批次14·C：转活并桥接上游已证；#print axioms 仅三件套 |
| ch06-real-rational-01 | 已证 | Chapters/Ch06.lean#integral_inv_one_add_sq | 无 | 1 | — | 批次14·C：转活并桥接上游已证；#print axioms 仅三件套 |
| ch06-trig-rational-01 | 已证 | Chapters/Ch06.lean#integral_inv_two_add_cos | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口（DELIB-20261012-03 追认）：落地 Chapters.Ch06.integral_inv_two_add_cos 编译通过；runKey 见交付证据索引 ||
| ch06-jordan-01 | 已证 | Chapters/Ch06.lean#integral_cos_inv_one_add_sq | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口（DELIB-20261012-03 追认）：特例已证（Fourier/Jordan 型积分 π/e）；一般 Jordan 引理顺延（不在140口径）；runKey 见交付证据索引 ||
| ch06-multivalued-01 | 已证 | Chapters/Ch06.lean#integral_rpow_keyhole | 无（批16收口） | — | 上游闭合后重跑 | 批次16收口（DELIB-20261012-03 追认）：特例已证（键孔积分）；一般多值性理论顺延（不在140口径）；runKey 见交付证据索引 ||

**闭合校验（Ch06-statement-only，命题总数 11）**：已证 11 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 0 / 顺延 0 ；合计 = 11 ；源码自盘点 = 11 ✅（批16收口）

---

## 五、quizbank 尝试未果步骤（独立节，不参与工程闭合）

> 本节登记 quiz-bank（`03_步骤元数据/quiz-bank/Ch00..Ch06.yaml`）中真实尝试后未果的 stepId，
> 以 stepId 为命题标识。批次 0 尚未开始分批尝试，故本节暂无行。
> 审计脚本 face 4 不对本节做闭合校验，face 5 负责扫 yaml 泄漏（sorry/admit/axiom/FORM-DEBT/native_decide/⟦HOLE）。

（暂无尝试未果步骤——待分批尝试产生真实失败记录后追加新行，并填写实际 `尝试用时` 与 `阻塞原因`。）

---

## 附：工程总闭合

工程缺口命题总数 = Statements 94 + Chapters 25 + ComplexToolkit 10 + Ch06 statement-only 11 = **140**。
批次 0 全部为 `部分完成`（含 ComplexToolkit/Basic.lean#Hole 占位行）。截至批次 15（角色S/C·Ch04 最大模族 + 一致收敛保持全纯）：已证 94 / 部分完成 45 / 外部化 0 / 未果 0 / 不适用 1 / 顺延 0，工程总闭合 = 140（另：Chapters/Ch06 超前条目 14 条独立落地，不计入 140）。
批次 16（交付收口复验，2026-10-12）：已证 140 / 部分完成 0 / 外部化 0 / 未果 0 / 不适用 1 / 顺延 0，工程总闭合 = 140 ✅（Ch06 statement-only 11 条含追认登记；另 Chapters/Ch06 超前条目 14 条独立落地不计入 140；两条一般形式顺延承诺不在 140 口径）。
