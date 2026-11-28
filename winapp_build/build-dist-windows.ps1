<#
.SYNOPSIS
    主编排脚本：把载荷源装配为 Dist_Windows 便携式 Windows Electron 桌面应用。

.DESCRIPTION
    按 design §2.4.4 伪代码顺序编排装配流水线：
      stage-electron → stage-runtime → stage-payload → stage-main
      → （beta2：sync-manifest -Enforce）→ build-receipt → 分层体积统计。
    所有写入目标限定在 OutputDir 内。
    载荷剖面（-PayloadProfile）：
      beta2 —— 上游为只读交付包 Output_Beta2（内容层为 content-store 形态）；
      v16   —— 上游为 Channal_5_Windows 前后端 + Channal_3_Content 内容（v1.6.0）。
    退出码：0=成功；1=装配步骤失败；2=前置断言失败；3=脚本内部错误。

.PARAMETER RepoRoot
    工作目录根（载荷源与 Dist_Windows 所在）。默认当前工作目录。

.PARAMETER OutputDir
    交付输出目录。默认 <RepoRoot>\Dist_Windows。

.PARAMETER ElectronMirror
    Electron 二进制镜像。默认 https://npmmirror.com/mirrors/electron/（默认 github 源不可达）。

.PARAMETER LeanSource
    便携 Lean 源目录。默认本机 WinGet 安装的 lean-4.34.1-windows。

.PARAMETER GitSource
    便携 git（MinGit）源目录。默认 %USERPROFILE%\MinGit。

.PARAMETER PayloadProfile
    载荷剖面：beta2（默认，Output_Beta2）或 v16（Channal_5_Windows + Channal_3_Content）。

.PARAMETER SkipElectron
    跳过 Electron 运行时装配（增量重跑用）。

.PARAMETER SkipRuntime
    跳过便携运行时（Lean + MinGit）装配（增量重跑用）。

.PARAMETER SkipPayload
    跳过载荷镜像（增量重跑用）。

.PARAMETER SkipFrontendBuild
    跳过前端 vite build（复用已有 dist，仅 beta2 剖面使用）。

.PARAMETER SkipManifest
    跳过载荷清单重算与校验（仅 beta2 剖面使用）。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File winapp_build\build-dist-windows.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File winapp_build\build-dist-windows.ps1 -PayloadProfile v16
#>
[CmdletBinding()]
param(
    [string]$RepoRoot = (Get-Location).Path,
    [string]$OutputDir = '',
    [string]$ElectronMirror = 'https://npmmirror.com/mirrors/electron/',
    # 两个默认值都按环境变量推导（不写死个人目录）：WinGet 包目录在 %LOCALAPPDATA% 下，MinGit 约定放在用户主目录
    [string]$LeanSource = (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\Lean.Lean_Microsoft.Winget.Source_8wekyb3d8bbwe\lean-4.34.1-windows'),
    [string]$GitSource = (Join-Path $env:USERPROFILE 'MinGit'),
    [ValidateSet('beta2', 'v16')][string]$PayloadProfile = 'beta2',
    [switch]$SkipElectron,
    [switch]$SkipRuntime,
    [switch]$SkipPayload,
    [switch]$SkipFrontendBuild,
    [switch]$SkipManifest,
    [switch]$VerifyDeterminism
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $OutputDir = Join-Path $RepoRoot 'Dist_Windows'
}
$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)
$scriptRoot = $PSScriptRoot
$ev = Join-Path $OutputDir 'docs\debug-evidence'

function Write-Step {
    param([string]$Message)
    Write-Output ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $Message)
}

function Assert-UnderOutputDir {
    param([string]$Path)
    $full = [System.IO.Path]::GetFullPath($Path)
    if (-not $full.StartsWith($OutputDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "写入目标越界（必须在 OutputDir 内）：$full"
    }
}

$exitCode = 0
$transcript = $null
try {
    # ---- 前置断言（第 1 步）----
    $b2 = Join-Path $RepoRoot 'Output_Beta2'
    $v16Web = Join-Path $RepoRoot 'Channal_5_Windows\web'
    $v16Server = Join-Path $RepoRoot 'Channal_5_Windows\server'
    $v16Content = Join-Path $RepoRoot 'Channal_3_Content'
    if ($PayloadProfile -eq 'beta2') {
        if (-not (Test-Path -LiteralPath $b2)) {
            Write-Error "前置断言失败：未找到上游资产 $b2"
            exit 2
        }
    } else {
        foreach ($p in @($v16Web, $v16Server, $v16Content)) {
            if (-not (Test-Path -LiteralPath $p)) {
                Write-Error "前置断言失败：未找到 v1.6.0 载荷源 $p"
                exit 2
            }
        }
        if (-not (Test-Path -LiteralPath (Join-Path $v16Web 'dist\index.html'))) {
            Write-Error "前置断言失败：前端构建产物缺失 $v16Web\dist\index.html"
            exit 2
        }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $LeanSource 'bin'))) {
        Write-Error "前置断言失败：未找到便携 Lean 源 $LeanSource\bin"
        exit 2
    }
    if (-not (Test-Path -LiteralPath (Join-Path $GitSource 'cmd'))) {
        Write-Error "前置断言失败：未找到便携 git 源 $GitSource\cmd"
        exit 2
    }

    # ---- 输出目录与日志 ----
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    New-Item -ItemType Directory -Path $ev -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $logPath = Join-Path $ev ("build-$stamp.log")
    Start-Transcript -Path $logPath -Force | Out-Null
    $transcript = $logPath

    Write-Step "装配开始：RepoRoot=$RepoRoot OutputDir=$OutputDir Profile=$PayloadProfile"
    Write-Step "日志：$logPath"

    # ---- 第 2 步：Electron 运行时 ----
    if (-not $SkipElectron) {
        Write-Step '步骤 2/8：stage-electron'
        & (Join-Path $scriptRoot 'stage-electron.ps1') -Mirror $ElectronMirror -OutputDir $OutputDir
    } else { Write-Step '步骤 2/8：stage-electron（已跳过）' }

    # ---- 第 3 步：便携运行时 ----
    if (-not $SkipRuntime) {
        Write-Step '步骤 3/8：stage-runtime'
        & (Join-Path $scriptRoot 'stage-runtime.ps1') -LeanSource $LeanSource -GitSource $GitSource -OutputDir $OutputDir
    } else { Write-Step '步骤 3/8：stage-runtime（已跳过）' }

    # ---- 第 4 步：载荷镜像 ----
    if (-not $SkipPayload) {
        if ($PayloadProfile -eq 'beta2') {
            Write-Step '步骤 4/8：stage-payload（剖面 beta2，含前端构建）'
            $payloadArgs = @{
                Src         = $b2
                PayloadRoot = (Join-Path $OutputDir 'payload')
                EvDir       = $ev
            }
            if ($SkipFrontendBuild) { $payloadArgs['SkipFrontendBuild'] = $true }
            & (Join-Path $scriptRoot 'stage-payload.ps1') @payloadArgs
        } else {
            Write-Step '步骤 4/8：stage-payload（剖面 v16）'
            $versionFile = Join-Path $RepoRoot 'VERSION'
            $versionText = if (Test-Path -LiteralPath $versionFile) { ([System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)).Trim() } else { '' }
            & (Join-Path $scriptRoot 'stage-payload-v16.ps1') -WebSrc $v16Web -ServerSrc $v16Server -ContentSrc $v16Content -PayloadRoot (Join-Path $OutputDir 'payload') -EvDir $ev -Version $versionText
        }
    } else { Write-Step '步骤 4/8：stage-payload（已跳过）' }

    # ---- 第 4.5 步：清单适配（D5，T-3.1/T-3.4；仅 beta2 剖面）----
    if (-not $SkipPayload -and -not $SkipManifest -and $PayloadProfile -eq 'beta2') {
        Write-Step '步骤 4.5/8：adapt-payload-manifest'
        $adaptArgs = @{ PayloadRoot = (Join-Path $OutputDir 'payload'); EvDir = $ev }
        if ($VerifyDeterminism) { $adaptArgs['VerifyDeterminism'] = $true }
        & (Join-Path $scriptRoot 'adapt-payload-manifest.ps1') @adaptArgs
    } else { Write-Step '步骤 4.5/8：adapt-payload-manifest（已跳过 / 不适用于 v16 剖面）' }

    # ---- 第 5 步：主进程层 ----
    Write-Step '步骤 5/8：stage-main'
    & (Join-Path $scriptRoot 'stage-main.ps1') -MainSrc (Join-Path $scriptRoot 'main-src') -ResourcesApp (Join-Path $OutputDir 'resources\app')

    # ---- 第 5.5 步：文档层（T-4）----
    Write-Step '步骤 5.5/8：stage-docs'
    $docsArgs = @{ OutputDir = $OutputDir; DocsSrc = (Join-Path $scriptRoot 'docs-src') }

    & (Join-Path $scriptRoot 'stage-docs.ps1') @docsArgs

    # ---- 第 6 步：清单重算与校验（仅 beta2 剖面）----
    if ($PayloadProfile -eq 'beta2' -and -not $SkipManifest) {
        Write-Step '步骤 6/8：sync-manifest -Enforce'
        & (Join-Path $scriptRoot 'sync-manifest.ps1') -PayloadRoot (Join-Path $OutputDir 'payload') -Enforce -EvDir $ev
    } else { Write-Step '步骤 6/8：sync-manifest（已跳过 / 不适用于 v16 剖面）' }

    # ---- 第 7 步：回执 ----
    Write-Step '步骤 7/8：build-receipt'
    $receiptArgs = @{ OutputDir = $OutputDir; ElectronMirror = $ElectronMirror }
    $receiptArgs['PayloadSource'] = if ($PayloadProfile -eq 'v16') { 'Channal_5_Windows + Channal_3_Content (v1.6.0)' } else { 'Output_Beta2' }
    & (Join-Path $scriptRoot 'build-receipt.ps1') @receiptArgs

    # ---- 第 8 步：分层体积统计 ----
    Write-Step '步骤 8/8：分层体积统计'
    foreach ($layer in @('runtime\lean', 'runtime\git', 'payload')) {
        $p = Join-Path $OutputDir $layer
        if (Test-Path -LiteralPath $p) {
            $m = Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
            Write-Step ("  {0,-16} {1,8} 文件 / {2,10:N1} MB" -f $layer, $m.Count, ($m.Sum / 1MB))
        }
    }
    $rootM = Get-ChildItem -LiteralPath $OutputDir -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
    Write-Step ("  {0,-16} {1,8} 文件 / {2,10:N1} MB" -f 'electron(根)', $rootM.Count, ($rootM.Sum / 1MB))

    Write-Step '装配完成（退出码 0）'
} catch {
    Write-Error ("装配失败：{0}" -f $_.Exception.Message)
    $exitCode = 1
} finally {
    if ($transcript) { Stop-Transcript | Out-Null }
}

exit $exitCode