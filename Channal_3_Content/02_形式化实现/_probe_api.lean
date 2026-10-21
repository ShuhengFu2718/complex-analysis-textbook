import Lean
import Mathlib

open Lean Elab Command

-- 关键：runFrontend / importModules 是否接受已加载好的环境
#check @Lean.Elab.Frontend.runFrontend
#check @Lean.Environment.importModules
#check @Lean.Elab.Frontend.State
#check @Lean.Parser.parseModule
#check @Lean.Elab.Command.liftTermElabM
#check @Lean.Elab.Frontend.processCommands
#check @Lean.Environment.addDeclCore
#check @Lean.Elab.runFrontend
#check @Lean.Elab.Frontend.addAndCompileModule
#check @Lean.Elab.Frontend.runFrontend
