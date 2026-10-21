# 封装层规范符合映射（winapp_pkg）

> 上游：`.codeartsdoer/specs/winapp_pkg/design.md` §2.8；`tasks.md` T-4.3。
> 范围：本表仅覆盖**封装层新增**的代码与脚本（Electron 主进程 JS + 装配 PowerShell），
> 载荷内既有代码的规范符合状态继承 `payload/docs/compliance-mapping.md`。

## 一、新增代码

| 文件 | 语言 | 规范来源 | 强制条款 | 核查方式 | 符合状态 |
| --- | --- | --- | --- | --- | --- |
| `resources/app/main.js` | JavaScript | Google JavaScript Style Guide | 文件级 JSDoc、`'use strict'`、2 空格缩进、JSDoc 函数注释、单引号、分号 | `node --check` + 人工核查 | 通过 |
| `resources/app/preload.js` | JavaScript | jsguide | 同上（最小占位，无能力暴露） | `node --check` | 通过 |
| `resources/app/lib/paths.js` | JavaScript | jsguide | 同上 | `node --check` + 单测冒烟 | 通过 |
| `resources/app/lib/logger.js` | JavaScript | jsguide | 同上 | `node --check` | 通过 |
| `resources/app/lib/port-probe.js` | JavaScript | jsguide | 同上 | `node --check` | 通过 |
| `resources/app/lib/env-builder.js` | JavaScript | jsguide | 同上 | `node --check` | 通过 |
| `resources/app/lib/backend-host.js` | JavaScript | jsguide | 同上 | `node --check` | 通过 |
| `resources/app/lib/error-page.js` | JavaScript | jsguide | 同上 | `node --check` | 通过 |
| `resources/app/lib/window.js` | JavaScript | jsguide | 同上 | `node --check` | 通过 |
| `resources/app/assets/error.html` | HTML/CSS | htmlcssguide | charset 声明、CSP、无内联外部依赖 | 人工核查 | 通过 |
| `winapp_build/*.ps1`（9 个） | PowerShell | shellguide（精神迁移） | `[CmdletBinding()]`、`param()` 具名参数、`Set-StrictMode`、注释头、无 `&&`/`??` | Parser 0 错误 + 检索 | 通过 |

## 二、编码口径说明

1. **PowerShell 脚本保留 UTF-8 BOM**：PowerShell 5.1 对无 BOM 的 UTF-8 脚本按 ANSI 解码，
   含中文会语法解析失败。该口径与 `payload/tools/verify-e2e.ps1` 既有惯例一致（详见
   `docs/debug-ledger.md` 对应条目）。
2. **脚本写出的数据文件**（`*.json`/`*.log`）严格要求 UTF-8 无 BOM。
3. **主进程无第三方依赖**：仅使用 Electron / Node 内置模块，不引入 npm 包。

## 三、载荷既有代码

载荷内 `payload/**` 的规范符合状态**完全继承** `Output_Beta2/docs/compliance-mapping.md`
与 `compliance.md`，本次封装未做重写（仅 `tools/sync-manifest.mjs` 一处排除口径适配，
登记于 `payload/docs/rewrite-ledger.md` 封装层适配登记段）。