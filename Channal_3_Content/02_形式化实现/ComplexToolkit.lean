/-
Copyright (c) 2026. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
-/
import Mathlib
import ComplexToolkit.ParametricGeneric
import ComplexToolkit.Poisson
import ComplexToolkit.Jordan
import ComplexToolkit.EssentialDensity
import ComplexToolkit.LocallyUniformDerivatives
import ComplexToolkit.CoordinateConsequences
import ComplexToolkit.HarmonicConformal
import ComplexToolkit.CircleMonomial
import ComplexToolkit.ContourML
import ComplexToolkit.InfinitySum
import ComplexToolkit.PoleOrder
import ComplexToolkit.LaurentCoefficients
import ComplexToolkit.PowerSeriesIntegral
import ComplexToolkit.PowerSeries
import ComplexToolkit.PathIndependence
import ComplexToolkit.PathConsequences
import ComplexToolkit.SchwarzReflection
import ComplexToolkit.Laurent
import ComplexToolkit.BetaIntegrals
import ComplexToolkit.FourierIntegrals
import ComplexToolkit.InfinityResidue
import ComplexToolkit.ZeroOrder
import ComplexToolkit.ParametricIntegral
import ComplexToolkit.Primitives
import ComplexToolkit.Basic
import ComplexToolkit.Morera
import ComplexToolkit.RectangleResidue
import ComplexToolkit.SimplePole
import ComplexToolkit.ArgumentPrinciple
import ComplexToolkit.LogBranch
import ComplexToolkit.RealIntegrals
import ComplexToolkit.Removable
import ComplexToolkit.CauchyHigher
import ComplexToolkit.Mobius
import ComplexToolkit.EntireFunctions

/-!
# ComplexToolkit

复分析教材专用内部包。收纳 **Mathlib 尚未覆盖或不稳定** 的内容，
以私有包形式随教材分发（pin 版本）。

## 模块规划（对应大纲 5.3）

- `ComplexToolkit.Basic`        —— 基础引理与记号桥接
- `ComplexToolkit.Morera`       —— Morera 定理（三角形→矩形化归）
- `ComplexToolkit.RectangleResidue` —— 矩形围道留数定理
- `ComplexToolkit.SimplePole`   —— 简单/高阶极点留数计算
- `ComplexToolkit.ArgumentPrinciple` —— 辐角原理、Rouché 定理
- `ComplexToolkit.LogBranch`    —— 复对数分支（配合第 3/9 章）

缺口决策见 `Statements/GAPS.md`（S1 产出）。
-/
