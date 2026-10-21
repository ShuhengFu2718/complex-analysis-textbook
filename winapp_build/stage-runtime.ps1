<#
.SYNOPSIS
    装配便携运行时（Lean 工具链 + MinGit）到 Dist_Windows\runtime。

.DESCRIPTION
    整体复制（非选择性）：robocopy 原生支持长路径（RK-6），不使用 Copy-Item -Recurse。
    robocopy 退出码 < 8 视为成功。装配后以"仅包内运行时"的 PATH 执行便携性自检
    （lake --version / git --version），为 R14/R15/R48 提供装配期证据。
    不执行 lake update、不改 lean-toolchain（红线①）。

.PARAMETER LeanSource
    便携 Lean 源目录（含 bin\）。

.PARAMETER GitSource
    MinGit 源目录（含 cmd\）。

.PARAMETER OutputDir
    交付输出目录（Dist_Windows 根）。

.PARAMETER SkipIfPresent
    若 runtime\lean\bin\lake.exe 与 runtime\git\cmd\git.exe 均已存在则跳过复制。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$LeanSource,
    [Parameter(Mandatory = $true)][string]$GitSource,
    [Parameter(Mandatory = $true)][string]$OutputDir,
    [switch]$SkipIfPresent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)
$ev = Join-Path $OutputDir 'docs\debug-evidence'
$leanDst = Join-Path $OutputDir 'runtime\lean'
$gitDst = Join-Path $OutputDir 'runtime\git'

if ($SkipIfPresent -and (Test-Path -LiteralPath (Join-Path $leanDst 'bin\lake.exe')) -and (Test-Path -LiteralPath (Join-Path $gitDst 'cmd\git.exe'))) {
    Write-Output '[stage-runtime] 便携运行时已存在，跳过（-SkipIfPresent）'
    return
}

if (-not (Test-Path -LiteralPath (Join-Path $LeanSource 'bin'))) { throw "Lean 源无效：$LeanSource\bin 不存在" }
if (-not (Test-Path -LiteralPath (Join-Path $GitSource 'cmd'))) { throw "git 源无效：$GitSource\cmd 不存在" }

New-Item -ItemType Directory -Path $ev -Force | Out-Null

function Copy-Tree {
    param([string]$Src, [string]$Dst, [string]$LogName)
    New-Item -ItemType Directory -Path $Dst -Force | Out-Null
    $log = Join-Path $ev $LogName
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & robocopy $Src $Dst /E /R:2 /W:2 /NP /NFL /NDL /LOG:$log | Out-Null
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($rc -ge 8) { throw "robocopy 失败（退出码 $rc）：$Src → $Dst（日志 $log）" }
    Write-Output ("[stage-runtime] robocopy {0} → {1}（退出码 {2}）" -f $Src, $Dst, $rc)
}

Write-Output '[stage-runtime] 复制便携 Lean ...'
Copy-Tree -Src $LeanSource -Dst $leanDst -LogName 'runtime-lean-robocopy.log'
Write-Output '[stage-runtime] 复制 MinGit ...'
Copy-Tree -Src $GitSource -Dst $gitDst -LogName 'runtime-git-robocopy.log'

$lakeExe = Join-Path $leanDst 'bin\lake.exe'
$leanExe = Join-Path $leanDst 'bin\lean.exe'
$gitExe = Join-Path $gitDst 'cmd\git.exe'
foreach ($p in @($lakeExe, $leanExe, $gitExe)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "运行时核验失败：缺失 $p" }
}

# 便携性自检：PATH 仅含包内运行时 + System32（不改环境持久化）
$leanBin = Join-Path $leanDst 'bin'
$gitCmd = Join-Path $gitDst 'cmd'
$oldPath = $env:PATH
$selfTest = [ordered]@{}
try {
    $env:PATH = "$leanBin;$gitCmd;$env:SystemRoot\System32"
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $lakeOut = (& $lakeExe --version 2>&1 | Out-String).Trim()
    $lakeRc = $LASTEXITCODE
    $gitOut = (& $gitExe --version 2>&1 | Out-String).Trim()
    $gitRc = $LASTEXITCODE
    $ErrorActionPreference = $prev
    $selfTest['lakeVersion'] = $lakeOut
    $selfTest['lakeExit'] = $lakeRc
    $selfTest['gitVersion'] = $gitOut
    $selfTest['gitExit'] = $gitRc
} finally {
    $env:PATH = $oldPath
}

$leanM = Get-ChildItem -LiteralPath $leanDst -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
$gitM = Get-ChildItem -LiteralPath $gitDst -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum

$evidence = [ordered]@{
    component     = 'runtime'
    leanSource    = $LeanSource
    gitSource     = $GitSource
    leanFileCount = $leanM.Count
    leanBytes     = $leanM.Sum
    gitFileCount  = $gitM.Count
    gitBytes      = $gitM.Sum
    selfTest      = $selfTest
    generatedAt   = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}
$evidencePath = Join-Path $ev 'stage-runtime.json'
[System.IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))

if ($selfTest['lakeExit'] -ne 0 -or $selfTest['gitExit'] -ne 0) {
    throw ("便携性自检失败：lakeExit={0} gitExit={1}" -f $selfTest['lakeExit'], $selfTest['gitExit'])
}
Write-Output ("[stage-runtime] 完成：lean {0} 文件 / {1:N1} MB，git {2} 文件 / {3:N1} MB" -f $leanM.Count, ($leanM.Sum / 1MB), $gitM.Count, ($gitM.Sum / 1MB))
return