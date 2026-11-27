<#
.SYNOPSIS
    装配安装包交付目录 Dist_Installer（安装器 + app-data + 安装说明）。

.DESCRIPTION
    对应 tasks T-8.3 / design D15。以 robocopy 把 Dist_Windows 镜像为 app-data/，
    复制 CourseApp-Setup.exe 到根，生成 README-安装说明.md 与 build-receipt-installer.json。

.PARAMETER SourceDist
    便携目录（数据来源），默认 <RepoRoot>\Dist_Windows。

.PARAMETER InstallerExe
    已编译安装器，默认 <RepoRoot>\winapp_build\installer\out\CourseApp-Setup.exe。

.PARAMETER OutputDir
    交付目录，默认 <RepoRoot>\Dist_Installer。

.PARAMETER SkipDataCopy
    跳过 app-data 镜像（已存在时增量复用）。
#>
[CmdletBinding()]
param(
    [string]$SourceDist = '',
    [string]$InstallerExe = '',
    [string]$OutputDir = '',
    [switch]$SkipDataCopy
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repo = (Get-Location).Path
if ([string]::IsNullOrWhiteSpace($SourceDist)) { $SourceDist = Join-Path $repo 'Dist_Windows' }
if ([string]::IsNullOrWhiteSpace($InstallerExe)) { $InstallerExe = Join-Path $repo 'winapp_build\installer\out\CourseApp-Setup.exe' }
if ([string]::IsNullOrWhiteSpace($OutputDir)) { $OutputDir = Join-Path $repo 'Dist_Installer' }
$SourceDist = [System.IO.Path]::GetFullPath($SourceDist)
$InstallerExe = [System.IO.Path]::GetFullPath($InstallerExe)
$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path -LiteralPath $SourceDist)) { throw "便携目录不存在：$SourceDist" }
if (-not (Test-Path -LiteralPath $InstallerExe)) { throw "安装器不存在：$InstallerExe（先运行 build-installer.ps1）" }

New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
$appData = Join-Path $OutputDir 'app-data'

if (-not $SkipDataCopy) {
    Write-Output "[stage-installer] robocopy $SourceDist → $appData ..."
    New-Item -ItemType Directory -Path $appData -Force | Out-Null
    $log = Join-Path $env:TEMP 'installer-appdata-robocopy.log'
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & robocopy $SourceDist $appData /E /R:2 /W:2 /NP /NFL /NDL /LOG:$log | Out-Null
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($rc -ge 8) { throw "robocopy 镜像 app-data 失败（退出码 $rc，日志 $log）" }
    Write-Output "[stage-installer] robocopy 完成（退出码 $rc）"
}

Copy-Item -LiteralPath $InstallerExe -Destination (Join-Path $OutputDir 'CourseApp-Setup.exe') -Force
Write-Output '[stage-installer] 安装器已复制'

$readme = @'
# 复分析形式化互动教材 —— 安装说明

## 一、安装步骤

1. 保持本目录下 `CourseApp-Setup.exe` 与 `app-data/` **在同一目录**（安装器需读取 `app-data`）。
2. 双击 **`CourseApp-Setup.exe`**。
3. 在向导中选择安装目录（默认 `%LOCALAPPDATA%\CourseApp`，**建议保持默认**，见 §三）。
4. 点击"开始安装"，等待复制完成（数 GB，需数分钟）。
5. 完成后可勾选"立即运行"，或从桌面/开始菜单快捷方式启动。

## 二、系统要求

| 项 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 x64 / Windows 11 x64 |
| 磁盘空间 | 约 5 GB（安装目录）+ 安装源保留空间 |
| 权限 | **无需管理员权限**（安装到用户目录） |
| 网络 | 不需要（完全离线可用） |

## 三、为什么建议使用默认安装位置

应用判卷时需在安装目录写入临时文件。默认位置 `%LOCALAPPDATA%\CourseApp` 为**用户可写目录**，
无需修改应用代码即可保证判卷可用。

若改到只读位置（如 `C:\Program Files\`），判卷将失败并提示"应用所在目录不可写"。

## 四、卸载

方式一：控制面板 →"应用和功能"→ 找到"复分析形式化互动教材"→ 卸载。
方式二：运行安装目录下的 `uninstall.exe --uninstall`。

> 学习数据不会删除：卸载时 `payload\user-data` 会自动保留至
> `%APPDATA%\PhysicalMathCourse\uninstall-kept-<时间戳>`，可在卸载完成后自行迁移或删除。

## 五、常见问题

| 现象 | 处置 |
| --- | --- |
| 双击安装器无反应 | 查看安装器同目录的 `CourseApp-Setup.log` |
| Windows SmartScreen 警告 | 点击"更多信息"→"仍要运行"（本安装器未做代码签名） |
| 安装报"访问被拒绝" | 企业终端防护可能限制；请从**下载目录**（而非受限目录）运行安装器，或联系 IT 加白 |
| 启动后判卷报错 | v1.6.1 起安装包不含 Lean 判卷环境；请按随包《环境配置指南》（`docs/环境配置.md`）安装 elan/lake 并执行 `lake build` |
| 卸载后目录残留 | 企业终端防护可能锁定部分文件；重启后手工删除即可 |

## 六、目录结构（安装后）

```text
%LOCALAPPDATA%\CourseApp\
├── CourseApp.exe          # 主程序
├── uninstall.exe          # 卸载程序
├── resources/app/         # 应用主进程
├── runtime/lean/          # 内置 Lean 工具链
├── runtime/git/           # 内置 git
├── payload/               # 教材与后端载荷
└── docs/                  # 说明、许可、调试台账
```
'@
[System.IO.File]::WriteAllText((Join-Path $OutputDir 'README-安装说明.md'), $readme, $utf8NoBom)

# 回执
function Measure-Layer {
    param([string]$Layer, [string]$Path, [string]$Source)
    if (-not (Test-Path -LiteralPath $Path)) { return [ordered]@{ layer = $Layer; path = $Path; fileCount = 0; bytes = 0; source = $Source } }
    $m = Get-ChildItem -LiteralPath $Path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
    return [ordered]@{ layer = $Layer; path = $Path; fileCount = $m.Count; bytes = $m.Sum; source = $Source }
}

$dataLayer = Measure-Layer -Layer 'app-data' -Path $appData -Source 'Dist_Windows'
$allM = Get-ChildItem -LiteralPath $OutputDir -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
$setupPath = Join-Path $OutputDir 'CourseApp-Setup.exe'

$receipt = [ordered]@{
    package        = 'Dist_Installer'
    generatedAt    = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    layers         = @($dataLayer)
    totalFileCount = $allM.Count
    totalBytes     = $allM.Sum
    installer      = [ordered]@{
        name   = 'CourseApp-Setup.exe'
        bytes  = (Get-Item -LiteralPath $setupPath).Length
        sha256 = (Get-FileHash -LiteralPath $setupPath -Algorithm SHA256).Hash
    }
    defaultTarget  = '%LOCALAPPDATA%\CourseApp'
    notes          = @(
        '安装形态：运行 CourseApp-Setup.exe（需与 app-data 同目录）。',
        '安装目标默认 %LOCALAPPDATA%\CourseApp（用户可写，判卷可用）。',
        '安装器为自制 C# 程序（系统 csc.exe 编译），无第三方依赖。'
    )
}
[System.IO.File]::WriteAllText((Join-Path $OutputDir 'build-receipt-installer.json'), ($receipt | ConvertTo-Json -Depth 6), $utf8NoBom)

Write-Output ("[stage-installer] 完成：{0} 文件 / {1:N1} MB（{2}）" -f $allM.Count, ($allM.Sum / 1MB), $OutputDir)
return