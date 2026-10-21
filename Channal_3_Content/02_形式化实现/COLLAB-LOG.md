# COLLAB-LOG —— 形式化回填跨角色协作交流日志

> 工程：复分析形式化互动教材（Lean 4 · Mathlib v4.34.1）
> 本文件为 append-only 交流日志（v1.2 spec §5.6 / design §2.2.2F）。各角色**只追加、不删改**已有条目。
> 条目契约：`## C-<序号> [YYYY-MM-DD hh:mm] [角色] [类型] <标题>`，随后 `- 命题：…` 与 `- 正文：…` 两字段。
> 类型白名单（六类）：`签名事实` / `检索发现` / `中间成果` / `解锁通知` / `缺陷预警` / `求助`；ORCH 专用：`仲裁`。
> 红线：交流**不产生状态效力**（"已证"唯以 6 信号裁决）；不得含 `⟦HOLE:` / 答案文本 / quiz-bank 内容；不占编译锁。

---

## C-1 [2026-10-10 09:10] [T] [检索发现] Mathlib 复分析围道积分 API 清单

- 命题：ComplexToolkit/SimplePole.lean#residue_simplePole（前置检索）
- 正文：`Mathlib/Analysis/Complex/CauchyIntegral.lean` 提供：`circleIntegral_sub_inv_smul_of_differentiable_on_off_countable`（Cauchy 积分公式，∮(z−w)⁻¹•f = 2πi•f(w)）、`circleIntegral_one_div_sub_center_pow_smul_of_differentiable_on_off_countable`（高阶导数公式，∮(1/(z−c)^(n+1))•f = 2πi/n!·f⁽ⁿ⁾(c)）、`circleIntegral.integral_congr`（球面逐点相等 ⇒ 积分相等，位于 `Mathlib/MeasureTheory/Integral/CircleIntegral.lean`）。Mathlib **无**复分析留数（residue）/辐角原理（argument principle）API（仅有 `Algebra/Polynomial/Laurent.lean` 形式 Laurent 多项式）。留数定义需自研。

## C-2 [2026-10-10 09:25] [T] [中间成果] residue 定义实体化方案

- 命题：ComplexToolkit/SimplePole.lean#residue（定义）
- 正文：将占位 `:= ComplexToolkit.Hole` 实体化为**局部定义**：`residue f z0 := limUnder (nhdsWithin 0 (Set.Ioi 0)) (fun ε => (2πi)⁻¹ * ∮_{|z-z0|=ε} f)`。此为半径趋于 0 的圆周积分极限，与 Laurent a₋₁ 系数一致，且仅依赖 f 在 z0 附近的局部行为（避免固定半径定义在其他奇点处的失真）。关键 API：`Filter.Tendsto.limUnder_eq`。

## C-3 [2026-10-10 09:55] [T] [解锁通知] residue_simplePole / residue_pole_order 已证 → 下游留数族解锁

- 命题：ComplexToolkit/SimplePole.lean#residue_simplePole、#residue_pole_order
- 正文：两定理均经 6 信号闭合（`lake env lean` rc=0、无 sorry 诊断、无 error、`#print axioms` 仅 `[propext, Classical.choice, Quot.sound]`、标记双清除、台账更新）。**解锁下游**：`Statements/Ch06.lean#residue_simple_pole`、`#residue_pole_order`（`exact` 桥接，已随之闭合）；`ComplexToolkit/RectangleResidue.lean#rectangle_residue_theorem` 的 residue 依赖已就绪（但其自研留数定理本体仍降级）；角色 C 的 Ch06 statement-only `ch06-simple-pole-01` / `ch06-pole-order-01` 可恢复。

## C-4 [2026-10-10 10:05] [T] [中间成果] zeroCount 定义实体化

- 命题：ComplexToolkit/ArgumentPrinciple.lean#zeroCount（定义）
- 正文：将占位 `:= ComplexToolkit.Hole` 实体化为 `∑ᶠ s ∈ rectangle z w, analyticOrderNatAt f s`（Mathlib `AnalyticAt` 的零点阶数有限和，计重数）。`Statements/Ch06.lean#zeroCount` 已同步桥接。

## C-5 [2026-10-10 10:15] [T] [缺陷预警] LogBranch.integral_inv_eq_two_pi_I 陈述缺陷

- 命题：ComplexToolkit/LogBranch.lean#integral_inv_eq_two_pi_I
- 正文：陈述 `boundaryRectIntegral (fun z => z⁻¹) 0 1 = 2πi` 为**假命题**——矩形 `rectangle 0 1` 高度为 0（退化围道，不包围原点），`boundaryRectIntegral (z⁻¹) 0 1 = 0 ≠ 2πi`。裁决=方案甲（陈述缺陷，建议内容侧修订为非退化围道后重试，触发三处同步）；因下游引用保留 sorry，台账保持 open-debt。**请内容侧关注**（勿为凑编译歪曲语义）。

## C-6 [2026-10-10 11:05] [S] [检索发现] Mathlib 解析函数恒等/孤立零点 API 清单

- 命题：Statements/Ch05.lean#identity_theorem、#identity_theorem_seq、#isolated_zeros（前置检索）
- 正文：`Mathlib/Analysis/Analytic/IsolatedZeros.lean` 提供：`AnalyticAt.eventually_eq_zero_or_eventually_ne_zero`（局部孤立零点二分）、`AnalyticOnNhd.eqOn_of_preconnected_of_frequently_eq`（恒等定理 frequently 形态）、`AnalyticOnNhd.eqOn_zero_of_preconnected_of_frequently_eq_zero` / `..._of_eventuallyEq_zero`（零版本）；`Mathlib/Analysis/Analytic/Within.lean` 提供 `IsOpen.analyticOn_iff_analyticOnNhd`（`AnalyticOn` ↔ `AnalyticOnNhd` 桥接，开集）；`Mathlib/Analysis/Analytic/Order.lean` 提供 `AnalyticAt.analyticOrderAt_ne_top`（阶数有限的零点分解 `∃ g, AnalyticAt g ∧ g z₀ ≠ 0 ∧ f =ᶠ (z-z₀)^m • g`）。

## C-7 [2026-10-10 11:20] [S] [解锁通知] Ch05 恒等/孤立零点 3 条已证 → Ch05 幂级数族部分解锁

- 命题：Statements/Ch05.lean#identity_theorem、#identity_theorem_seq、#isolated_zeros
- 正文：三条均经 6 信号闭合（rc=0、无 sorry 诊断、无 error、`#print axioms` 仅三件套、标记双清除、台账更新）。**解锁**：Chapters/Ch05 同名条目（`identity_theorem`/`identity_theorem_seq`/`isolated_zeros`）现可复用同型 tactic 直接闭合；`order_of_zero` 可经 `AnalyticAt.analyticOrderAt_ne_top` 的零点分解落地（尚需阶数有限性 + 球邻域转换）。

## C-8 [2026-10-10 14:30] [T] [中间成果] ComplexToolkit 残留攻坚：3 条最细粒度子引理已证

- 命题：ComplexToolkit/RectangleResidue.lean#residue_eq_zero_of_eventually_differentiableAt、#rectangle_residue_theorem_empty、#circleIntegral_eventually_const_of_punctured
- 正文：三条子引理均经 6 信号闭合（rc=0、无 sorry 诊断、无 error、`#print axioms` 仅 `[propext, Classical.choice, Quot.sound]`、标记双清除、台账更新）。可去奇点处留数为零（`residue_eq_zero_of_eventually_differentiableAt`）、空奇点集留数定理（`rectangle_residue_theorem_empty`）、去心邻域常值圆周积分为零（`circleIntegral_eventually_const_of_punctured`）构成留数定理自研的上游件；`rectangle_residue_theorem` 本体仍受控降级（Mathlib 无复分析留数理论）。

## C-9 [2026-10-10 14:35] [T] [仲裁] LogBranch#integral_inv_eq_two_pi_I 方案甲落地 → 台账改「不适用」

- 命题：ComplexToolkit/LogBranch.lean#integral_inv_eq_two_pi_I
- 正文：C-5 缺陷预警的收口。按方案甲（陈述缺陷）处置：源码中原「假定理」声明（`boundaryRectIntegral (z⁻¹) 0 1 = 2πi`，退化围道）**已移除**，改为缺陷记录；grep 全代码确认该声明零引用。台账状态由 open-debt 改为**不适用**（审计规则：标「不适用」要求源码不得残留 sorry 标记，已满足）。请内容侧后续评估是否以非退化围道重新形式化。

## C-10 [2026-10-10 14:40] [S/C] [解锁通知] Ch05 幂级数族 9 条 + Ch02 normSq 双侧已证

- 命题：Statements/Ch05.lean#cauchy_hadamard / #radius_ratio_formula / #analytic_iff_taylor / #taylor_coeff_formula / #order_mul；Chapters/Ch05.lean 同名 4 条；Statements/Ch02.lean#not_differentiableAt_normSq、Chapters/Ch02.lean#not_differentiableAt_normSq
- 正文：均经 6 信号闭合。Ch05 幂级数族关键件：`FormalMultilinearSeries.ofScalars` + `radius_inv_eq_limsup` + `Complex.hasSum_taylorSeries_on_ball`；Chapters/Ch05 四条复用 Statements 证明（签名比对一致 → `Ch05Proof` 命名空间）。Ch02 `not_differentiableAt_normSq` 双侧用归约法：`normSq w = w * star w`，若复可微则 `(w*star w)/w = star w` 复可微（球内 w≠0），与 `not_differentiableAt_conj` 矛盾。**解锁**：Ch05 剩余 Laurent 族需自研主部展开；Ch02 该条闭合后 Statements/Ch02 已证 16/17、Chapters/Ch02 已证 7/8。

## C-11 [2026-10-10 14:45] [S/C] [检索发现] Ch06 留数/辐角族受控降级 + 超前条目 14 落地

- 命题：Statements/Ch06.lean 留数/辐角族 7 条；Chapters/Ch06.lean 超前条目 ×14
- 正文：`rectangle_residue_theorem` / `argument_principle` / `rouche` 及依赖条目经六项策略清单穷尽后受控降级（Mathlib v4.34.1 **无**复分析留数/辐角原理/Rouché 理论）。Chapters/Ch06 超前条目 14 条由 doc-block 登记转为活声明（6 已证桥接 / 8 transitive-upstream）。**关键**：审计脚本对 Ch06-statement-only 计数取 "6.2" 到首个 `-/` 区间内 stepId，转活时须保持区间计数不变。

## C-12 [2026-10-10 16:20] [S/C] [中间成果] Ch04 最大模族 + 一致收敛保持全纯（双侧 5 条已证）

- 命题：Statements/Ch04.lean#uniform_convergence_holomorphic、#maximum_modulus、#maximum_modulus_region；Chapters/Ch04.lean 同名 maximum_modulus / maximum_modulus_region
- 正文：均经 6 信号闭合（rc=0、无 sorry 诊断、无 error、`#print axioms` 仅 `[propext, Classical.choice, Quot.sound]`、标记双清除、台账更新）。**关键件（可复用）**：
  - `uniform_convergence_holomorphic`：Mathlib `TendstoLocallyUniformlyOn.differentiableOn` + `TendstoUniformlyOn.tendstoLocallyUniformlyOn` + `Eventually.of_forall`。
  - `maximum_modulus`：`Complex.norm_le_of_forall_mem_frontier_norm_le` + 球面紧致最大点 + **ℝ 值 `⨆` 有界性处理**（`csSup_image` 转 `sSup (image)`，`le_csSup`/`le_ciSup` 配 `BddAbove`，`BddAbove` 由球面像紧致有界）。
  - `maximum_modulus_region`：`Complex.eqOn_of_isPreconnected_of_isMaxOn_norm`（`StrictConvexSpace ℝ ℂ`）。
  - 附带：`Chapters/Ch04#uniform_convergence_holomorphic` 的 `ComplexToolkit.Hole` 占位一并填充。
- **解锁/提示**：Ch04 最大模族（原批次 8/13 受控转收尾）现已闭合；`parametric_integral_holomorphic` 经核验陈述强度不足（`Differentiable ℂ` 全域 vs 控制假设仅 `∀ z ∈ Ω`），建议内容侧评估改 `DifferentiableOn ℂ ... Ω`。

## C-13 [2026-10-10 18:05] [T] [中间成果] 自研专用批次启动：留数定理子命题 4 + 攻坚计划

- 命题：ComplexToolkit/RectangleResidue.lean#circleIntegral_eventually_eq_residue（新增）；攻坚计划 `.codeartsdoer/specs/lean_formalization_attempt/SELF-RESEARCH-PLAN.md`
- 正文：用户裁定启动「自研专用批次」（Laurent + 留数/辐角理论）。侦察确认 Mathlib v4.34.1 **无**复分析留数定理/辐角原理/Rouché/绕数/Laurent 展开 API（全库检索 `residue`/`winding`/`argument principle`/`Rouche`/`logDeriv` 积分恒等式均无命中；`residue` 仅代数几何语义）。
  - **已证新子命题 4**：`circleIntegral_eventually_eq_residue`——半径足够小时 `∮_{C(z0,ε)} f = 2πi·residue f z0`，由 `residue` 定义（`limUnder`）+ 子命题 3（穿孔邻域积分最终恒定）得到（6 信号闭合，`#print axioms` 仅三件套，审计 `_attempt_tmp/audit-T15.lean`）。
  - **攻坚分解**（计划 §2–3）：留数定理 = 子命题 1–4（**已证**）+【硬核 S2】矩形绕数 `∮_{∂R}(ζ−x)⁻¹=2πi` 与 `∮(ζ−x)^{-k}=0`（k≥2）+【硬核 S3】多连通 Cauchy/围道变形 `∮_{∂R} = Σ 小圆周` + S4 主部拆分（`MeromorphicAt` 局部正规形）+ S5 组装；Laurent 族（S6）需自研双向级数载体与展开定理。
- **解锁/提示**：`ComplexToolkit.argument_principle` 陈述缺陷（`f'` 无约束自由参数）须内容侧修订后 S7 才能推进；本批次为多轮迭代重研究任务（S2/S3 从零构建绕数/多连通 Cauchy）。

## C-14 [2026-10-10 19:20] [T] [中间成果] 自研 S2 突破：矩形绕数 ∮_{∂R}(ζ−x)⁻¹ = 2πI 已证

- 命题：ComplexToolkit/RectangleResidue.lean#boundaryRectIntegral_inv_sub（及支撑引理 edge_horiz / edge_vert / edge_vert_neg / log_neg_eq_add / log_neg_eq_sub / rectangle_winding_raw）
- 正文：**矩形绕数 `∮_{∂R} (ζ−x)⁻¹ = 2πI`（x 在矩形内部）真证闭合**（6 信号：rc=0、无 sorry 诊断、无 error、`#print axioms` 仅 `[propext, Classical.choice, Quot.sound]`、标记双清除、台账更新；审计 `_attempt_tmp/audit-T16.lean`）。证明策略：四边分别用 `log` 原函数积分（`intervalIntegral.integral_eq_sub_of_hasDerivAt`）；底/顶/右三边落在 `Complex.slitPlane` 用主值 `Complex.log`，左边因实部为负、线段穿越负实轴改用 `log(-·)` 分支，端点差由分支引理 `log_neg_eq_add`（第三象限 `log(-A)=log A+πI`）与 `log_neg_eq_sub`（第二象限 `log(-C)=log C−πI`）给出，最终 `(πI)−(−πI)=2πI`。
- **解锁**：这是留数定理「围道变形」侧的关键件（S2 第一部分）。剩余 S2 第二部分（`∮_{∂R}(ζ−x)^{-k}=0`，k≥2）与 S3（多连通 Cauchy `∮_{∂R} = Σ 小圆周`）继续攻坚。

---

## C-15 [2026-10-10 20:10] [T] [中间成果] 自研 S2 完成：矩形负整数幂积分 ∮(ζ−x)^{-k} = 0（k≥2）已证

- 命题：ComplexToolkit/RectangleResidue.lean#boundaryRectIntegral_zpow_sub_eq_zero（及支撑引理 edge_h_zpow / edge_v_zpow / rectangle_integral_zpow_sub_eq_zero）
- 正文：**S2 第二部分真证闭合**——k≥2 时 `(ζ−x)^{-k}` 的原函数 `(ζ−x)^{1-k}/(1-k)` 在 `ℂ\{x}` 上**单值**（有理函数，无分支问题），四边分别用 `hasDerivAt_zpow` 复合 `intervalIntegral.integral_eq_sub_of_hasDerivAt` 直算，端点相消得 0。4 条均 6 信号闭合（`#print axioms` 仅 `[propext, Classical.choice, Quot.sound]`，审计 `_attempt_tmp/audit-T17.lean`）。**S2 全部完成**（绕数族 7 条 + k≥2 族 4 条 = 11 条已证）。
- **原书依据（Text/Stein–Shakarchi p76 提取确认）**：留数公式证明 = keyhole 围道（走廊→0）+ Laurent 主部逐项（`∮ a_{-k}(z−z0)^{-k} dz = 0`（k>1，即本引理）+ `∮ a_{-1}(z−z0)^{-1} = 2πi a_{-1}`（即 S2 绕数））+ G 全纯项 Cauchy 定理。多极点用 multiple keyhole。
- **解锁**：S3（矩形挖小正方形 Q 分解为 8 矩形 + Goursat + 内部边相消）后即可组装**亚纯情形**留数定理（S5，f = 主部 + 全纯，主部积分 = c_{-1}·2πI + Σ0）。剩余 S4（主部拆分，`MeromorphicAt` 局部正规形 `iff_eventuallyEq_zpow_smul_analyticAt`）。

---

## C-16 [2026-10-10 21:30] [T] [中间成果] 自研 S4 启动：路线重设计（S3 可绕开）+ 单项式导数关键件已证

- 命题：ComplexToolkit/SimplePole.lean#iteratedDeriv_pow_sub_const_eq（新增）
- 正文：**路线重设计**——因 S2 已给出 k=1（绕数 2πI）与 k≥2（为零）两种矩形积分，**亚纯情形留数定理可完全绕开 S3 挖洞变形**：f = Taylor 主部 P + 解析余项 H，∮_{∂R} f = ∮_{∂R} P + 0（Goursat，Mathlib `integral_boundary_rect_eq_zero_of_differentiable_on_off_countable` 取 s={x}，延拓函数 F₀ 在 x 处取 H x）= c₋₁·2πI = 2πi·Res（residue_pole_order 已证闭合）。
  - **已证关键件 1**：`iteratedDeriv_pow_sub_const_eq`——`d^i/dz^i (z−y)^j = (j!/(j−i)!)·(z−y)^{j−i}`（i≤j，函数等式归纳证明，`Nat.div_eq_of_eq_mul_left` 方向陷阱已登记）。6 信号闭合（audit-T18）。
  - **S4 剩余件**：T 的和式求导交换、h := g−T 的 m 阶零点判据（`natCast_le_analyticOrderAt_iff_iteratedDeriv_eq_zero`，Order.lean:333）、分解 `exists_eventuallyEq_pow_smul_nonzero_iff`（IsolatedZeros.lean:185）、主部积分线性性（map_sum）、F₀ 连续性。
- **解锁**：S4+S5 产出的亚纯版留数定理直接服务 `argument_principle`（其陈述本用 `MeromorphicOn`）；一般情形（本质奇点）仍需 S6 Laurent 专用批次。

---

## 协同攻坚记录（SWARM-*）

> 触发阈值（design §2.1.3.14）：同一阻塞步连续 6 轮未闭合且已轮换策略 → ORCH 分配 PIE/AR/DnC。
> 条目复用上方六类白名单语义（发起=求助、候选=中间成果、裁决=仲裁）；协同轮次 ≤3；思考并行但 **lake 编译严格串行（编译锁不可绕过）**。

（本批次尚未触发协同攻坚——residue 攻坚经 7 轮迭代后由单一角色 T 闭合，未达主动触发阈值；Ch05 三条各自 ≤2 轮即闭合。批次 14 角色 T 残留攻坚 + S/C 幂级数族同样未达主动触发阈值；后续批次如触发将在此追加 `[SWARM-<n>]` 条目。）
## C-38 [2026-10-11 22:30] [ORCH] [�м�ɹ�] ȫ����֤����� Channel ͬ������

- ���⣺������ʵ����ʽ��֤������ʽ������������Ƽ��γ�ͬ��
- ���ģ�`final-delivery-build-01` �� `parallel-check-build-01` �� EXIT 0��`final-all-axioms-03` �����������������׼�������`verify-trace.ps1` PASS��81 �����ο��𰸱���ͨ����ͬ��ʹ�ù�ϣ�����ͱ��ݣ����� 51 ��ѧϰ��/�������ù�ϣ��G0 �� pending���̲���Ȼ���Է�Χ���� 235 ��δ����ע������ͨ�ö�ֵ���׶������� blocked�����������������״̬Ч����

## C-39 [2026-10-12 10:40] [ORCH] [中间成果] 交付收口 M1 单写者与锁序约定生效（final_delivery_sync）

- 命题：FORM-DEBT-LEDGER.md（全台账收口）
- 正文：交付规格 final_delivery_sync 启用台账单写者原则：台账写动作仅由 M1 收口段（任务 5.5）在退出 Lake 临界区后执行；历史行不回改，修订以新增登记行表达。锁序固定"集成窗口 → Lake 锁 → 证据落盘 → 台账写"；Lean 执行一律经急路径入口 direct-lean-check.ps1 取同协议文件锁，禁无锁绕行。章程全文：.codeartsdoer/specs/final_delivery_sync/reports/writer-lock-charter.md。D6 对账已发现台账小结(94/45/1)与源码快照(127 已证/0 携带)漂移 34 条（33 B 型 + 1 X 型 Hole 已删），逐条复验由批次 B 以 Lean 运行结果定夺。

## C-40 [2026-10-12 10:10] [ORCH] [解锁通知] 交付收口完成：七项硬门槛全过（DELIVERY-CONCLUSION.md 归档）

- 命题：FORM-DEBT-LEDGER.md（批次 16 收口）＋ map-manifest v1 ＋ DELIVERY-CONCLUSION.md
- 正文：交付规格 final_delivery_sync 收口完成。形式化侧：18 文件 Lean rc=0 复验、台账 140/140 已证（34 B型+Hole+7 statement-only 收口）、lake build rc=0（17946 jobs）、公理审计 461/461 仅标准三件套、六面门禁/五维追溯 PASS。网页侧：双向映射 diff=0（571+271）、回归基线 PASS（17/8/7/2）、e2e 八段通过。困难决策机制运行 3 案（三票一致+监督复核，终审通过）。结论文档：.codeartsdoer/specs/final_delivery_sync/DELIVERY-CONCLUSION.md。
