# winapp_build —— Windows 桌面应用封装装配层（开发侧）

> 上游规格：`.codeartsdoer/specs/winapp_pkg/`（spec.md v1.1 / design.md v1.0 / tasks.md v1.0）
> 性质：**开发侧装配资产，不随 `Dist_Windows/` 交付分发**（design §2.2.3-5、tasks N-6）。

## 一、用途

把载荷源装配为一个可直接双击运行的 Windows Electron 桌面应用 `Dist_Windows/`
（便携目录形态，内嵌 Node 运行时 + 便携 Lean 工具链 + 便携 git）。

支持两种**载荷剖面**（由 `build-dist-windows.ps1 -PayloadProfile` 选择）：

| 剖面 | 载荷源 | 内容层形态 | 说明 |
| --- | --- | --- | --- |
| `beta2`（默认） | `Output_Beta2/` | `content/content-store.json` | 只读上游交付包；含载荷清单 strict 校验 |
| `v16` | `Channal_5_Windows/{web,server}` + `Channal_3_Content/` | `Channal_3_Content/01_教材正文` 等直接目录 | v1.6.0 教材内容；后端按内容根直接读取 |

**本目录只写装配脚本，不执行装配**；装配执行见 tasks 组 5。

## 一之二、v1.6.0 载荷剖面（v16）

```text
Dist_Windows/payload/
├── webapp/web/dist/           前端构建产物（后端按 server/../web/dist 托管）
├── webapp/server/             后端（含 node_modules；edition.json 置为「本地版」）
├── Channal_3_Content/         教材正文 + 形式化实现（含 .lake 判卷缓存）+ 题库 + 可视化
├── user-data/                 学习数据落位（安装后写入）
└── logs/                      运行日志落位
```

装配要点：

1. **排除开发产物**：`00_生产规范/`、`_attempt_tmp/`、`_proof_verification/`、`_quiz_tmp/`、
   治理文档（`COLLAB-LOG.md`、`FORM-DEBT-LEDGER.md`）、校验脚本（`*.ps1`）、构建日志（`*.log`）。
2. **edition.json 强制改写**为 `local / local-file / dataManagement=true`（桌面单机形态）。
3. **不执行载荷清单重算**：v16 载荷不含 `tools/sync-manifest.mjs`，完整性由装配回执承接。
4. **主进程适配**（`main-src`）：
   - `lib/paths.js` 新增 `contentRoot`（`payload/Channal_3_Content`）；
   - `lib/env-builder.js` 注入 `C5_DATA_DIR`（学习数据）与 `C5_CONTENT_DIR`（内容根），
     PATH 白名单为「便携 Lean + 便携 git + System32」；
   - `main.js` 前置自检新增内容根检查（错误码 `E_PAYLOAD_CONTENT`）。

装配命令：

```powershell
powershell -ExecutionPolicy Bypass -File winapp_build\build-dist-windows.ps1 -PayloadProfile v16
powershell -ExecutionPolicy Bypass -File winapp_build\build-installer.ps1
powershell -ExecutionPolicy Bypass -File winapp_build\stage-installer.ps1
```

> **已知环境约束**：若在 Electron 宿主环境（如 IDE 集成终端）中启动，需先清除继承的
> `ELECTRON_RUN_AS_NODE=1`，否则 `CourseApp.exe` 会以 Node 模式运行并立即退出。
> 用户双击快捷方式启动不受影响。


## 二、目录结构

```text
winapp_build/
├── README.md                    # 本文件
├── build-dist-windows.ps1       # 主编排脚本（T-1.2）
├── stage-electron.ps1           # Electron 运行时装配（T-1.3）
├── stage-runtime.ps1            # 便携 Lean + MinGit 装配（T-1.4）
├── stage-payload.ps1            # 载荷镜像 Output_Beta2 → payload/（T-1.5，beta2 剖面）
├── stage-payload-v16.ps1        # 载荷装配 Channal_5_Windows + Channal_3_Content → payload/（v16 剖面）
├── build-frontend.ps1           # 前端 vite build 产出 dist/（T-1.6）
├── stage-main.ps1               # 主进程层装配 main-src → resources/app（T-1.7）
├── sync-manifest.ps1            # 载荷清单重算 + strict 校验（T-1.8）
├── build-receipt.ps1            # 装配回执生成（T-1.9）
├── main-src/                    # 主进程源码开发位（组 2 产出）
│   ├── package.json
│   ├── main.js
│   ├── preload.js
│   ├── lib/                     # 7 个模块
│   └── assets/                  # icon.ico / error.html
└── debug/                       # 调试脚本集（组 6 产出，不随包分发）
```

## 三、统一变量约定

后续所有命令与脚本以此为准（脚本内以 `param()` 显式接收，不硬编码）：

```powershell
$repo    = 'D:\path\to\Physical Mathematics with Lean'   # 换成本机仓库根
$b2      = Join-Path $repo 'Output_Beta2'        # 只读上游（禁改；172878 文件 / 8193676622 字节）
$dist    = Join-Path $repo 'Dist_Windows'        # 交付产物根（便携目录）
$wab     = Join-Path $repo 'winapp_build'        # 开发侧装配脚本（不随包分发）
$mainSrc = Join-Path $wab  'main-src'            # 主进程源码开发位
$dbg     = Join-Path $wab  'debug'               # 调试脚本集（不随包分发）
$ev      = Join-Path $dist 'docs\debug-evidence' # 调试与验收证据落位（随包）
$leanSrc = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\Lean.Lean_Microsoft.Winget.Source_8wekyb3d8bbwe\lean-4.34.1-windows'
$gitSrc  = Join-Path $env:USERPROFILE 'MinGit'
$mirror  = 'https://npmmirror.com/mirrors/electron/'
$nodeExe = 'C:\Program Files\nodejs\node.exe'
```

## 四、执行顺序

```text
stage-electron  →  stage-runtime  →  stage-payload（内含 build-frontend）
                →  stage-main  →  sync-manifest -Enforce  →  build-receipt
```

一键执行：`powershell -ExecutionPolicy Bypass -File winapp_build\build-dist-windows.ps1`

## 五、硬性约束

1. **不修改 `Output_Beta2/`**（只读上游资产；装配全程只读引用）。
2. 所有写入目标必须在 `Dist_Windows/` 内（脚本内含断言）。
3. 装配脚本遵循 `shellguide.md`（精神迁移）：`[CmdletBinding()]`、`param()` 具名参数、
   `Set-StrictMode -Version Latest`、注释头（`.SYNOPSIS/.DESCRIPTION/.PARAMETER`）、UTF-8 无 BOM。
4. PowerShell 5.1 兼容：**不使用** `&&` / `??` 运算符；`robocopy` 退出码 `< 8` 视为成功。
5. 不执行 `lake update`、不改 `lean-toolchain`、不改 Lean 证明体（红线①）。
6. 不向判卷链路引入 AI（红线②）。

## 六、环境前提

| 项 | 值 |
| --- | --- |
| 平台 | Windows 10/11 x64，PowerShell 5.1 |
| 系统 Node | `C:\Program Files\nodejs\node.exe` v24.21.0（Electron 内置 Node 同版本） |
| 便携 Lean 源 | WinGet `lean-4.34.1-windows`（3.02 GB / 17747 文件） |
| 便携 git 源 | `%USERPROFILE%\MinGit`（90 MB / 365 文件） |
| Electron | `electron@44.7.2`，二进制需镜像 `https://npmmirror.com/mirrors/electron/` |
## 七、脚本编码口径（重要，与 tasks T-1 表述的偏离说明）

tasks T-1 规范归属栏写"UTF-8 无 BOM"，但**实测本机 PowerShell 5.1 对无 BOM 的 UTF-8 脚本按 ANSI（GBK）解码**，
含中文的脚本会因乱码而语法解析失败（`Parser::ParseFile` 报"字符串缺少终止符"）。

因此本层脚本**保留 UTF-8 BOM**，理由：
1. 功能正确性优先——无 BOM 时脚本无法被 PS 5.1 正确解析执行；
2. 沿用本项目既有惯例——`Output_Beta2/tools/verify-e2e.ps1` 等脚本已登记"保留 BOM（PS5.1 中文兼容）"；
3. 脚本**写出的数据文件**（`*.json` / `*.log`）仍严格要求 UTF-8 无 BOM（经 `[System.IO.File]::WriteAllText` + `UTF8Encoding($false)`）。

该口径偏离已在组 6 缺陷台账登记（WIN-DBG 项）。

## 八、规范符合自检结论（T-1.10）

| 脚本 | 语言 | 规范来源 | 符合状态 | 核查方式 |
| --- | --- | --- | --- | --- |
| build-dist-windows.ps1 | PowerShell | shellguide（精神迁移） | 通过 | Parser 0 错误 + `[CmdletBinding()]` + `.SYNOPSIS` + 无 `&&`/`??` |
| stage-electron.ps1 | PowerShell | shellguide | 通过 | 同上 |
| stage-runtime.ps1 | PowerShell | shellguide | 通过 | 同上 |
| stage-payload.ps1 | PowerShell | shellguide | 通过 | 同上 |
| build-frontend.ps1 | PowerShell | shellguide | 通过 | 同上 |
| stage-main.ps1 | PowerShell | shellguide | 通过 | 同上 |
| sync-manifest.ps1 | PowerShell | shellguide | 通过 | 同上 |
| build-receipt.ps1 | PowerShell | shellguide | 通过 | 同上 |
