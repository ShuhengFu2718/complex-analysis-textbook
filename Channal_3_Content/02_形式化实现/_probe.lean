import Mathlib
import Mathlib.Analysis.SpecialFunctions.Stirling
import Mathlib.Analysis.SpecialFunctions.Elliptic.Weierstrass
import Mathlib.NumberTheory.ModularForms.JacobiTheta.OneVariable

open Filter Real Topology Asymptotics
open scoped Topology

#check @Stirling.stirlingSeq
#check @Stirling.tendsto_stirlingSeq_sqrt_pi
#check @Stirling.factorial_isEquivalent_stirling
#check @Stirling.sqrt_pi_le_stirlingSeq
#check @Stirling.stirlingSeq_has_pos_limit_a
#check @Stirling.stirlingSeq_pow_four_div_stirlingSeq_pow_two_eq

#check @PeriodPair.weierstrassP
#check @PeriodPair.derivWeierstrassP
#check @PeriodPair.weierstrassP_add_coe
#check @PeriodPair.weierstrassP_neg
#check @PeriodPair.derivWeierstrassP_add_coe
#check @PeriodPair.derivWeierstrassP_sq
#check @PeriodPair.order_weierstrassP
#check @PeriodPair.differentiableOn_weierstrassP
#check @PeriodPair.analyticOnNhd_weierstrassP
#check @PeriodPair.meromorphic_weierstrassP
#check @PeriodPair.deriv_weierstrassP
#check @PeriodPair.g₂
#check @PeriodPair.g₃

#check @jacobiTheta
#check @jacobiTheta_two_add
#check @jacobiTheta_eq_tsum_nat
#check @jacobiTheta_T_sq_smul
#check @jacobiTheta_S_smul
#check @differentiableAt_jacobiTheta
#check @continuousAt_jacobiTheta
#check @hasSum_nat_jacobiTheta
