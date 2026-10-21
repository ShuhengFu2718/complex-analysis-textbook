import Mathlib
import ComplexToolkit.SimplePole

namespace ComplexToolkit
open Complex Filter
open scoped Topology

/-- The textbook change-of-coordinate definition at infinity. -/
noncomputable def residueAtInfinity (f : ℂ → ℂ) : ℂ :=
  - ComplexToolkit.residue (fun z : ℂ => z⁻¹ ^ 2 * f z⁻¹) 0

@[simp] theorem residueAtInfinity_def (f : ℂ → ℂ) :
    residueAtInfinity f = - ComplexToolkit.residue (fun z : ℂ => z⁻¹ ^ 2 * f z⁻¹) 0 := rfl

theorem residueAtInfinity_inv (r : ℂ) :
    residueAtInfinity (fun z => r / z) = -r := by
  rw [residueAtInfinity]
  congr 1
  apply ComplexToolkit.residue_simplePole
  filter_upwards [self_mem_nhdsWithin] with z hz
  have hz0 : z ≠ 0 := hz
  simp only [sub_zero]
  field_simp

end ComplexToolkit
