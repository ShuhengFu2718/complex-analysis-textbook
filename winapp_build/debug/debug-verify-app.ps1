<#
.SYNOPSIS
    调试脚本：启动 Dist_Windows 应用并机械判定启动链路（进程 / 端口 / 日志 / 就绪）。

.DESCRIPTION
    对应 tasks T-6.2/T-6.3/T-6.4/T-6.7。自动探测主可执行文件（优先 electron.exe，回退 CourseApp.exe），
    启动后轮询端口与主进程日志，判定 health-ok / window-show 步骤是否出现；
    结果写入 docs/debug-evidence/<Tag>-summary.json。

.PARAMETER DistDir
    Dist_Windows 根目录。

.PARAMETER ExeName
    主可执行文件名；默认 auto（优先 electron.exe）。

.PARAMETER TimeoutSec
    等待就绪最长秒数（默认 60）。

.PARAMETER StopAfter
    采集完成后停止应用进程。

.PARAMETER Tag
    证据标签（默认 verify）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$DistDir,
    [string]$ExeName = 'auto',
    [int]$TimeoutSec = 60,
    [switch]$StopAfter,
    [string]$Tag = 'verify'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$DistDir = [System.IO.Path]::GetFullPath($DistDir)
$ev = Join-Path $DistDir 'docs\debug-evidence'
New-Item -ItemType Directory -Path $ev -Force | Out-Null
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$exe = ''
if ($ExeName -eq 'auto') {
    foreach ($cand in @('electron.exe', 'CourseApp.exe')) {
        if (Test-Path -LiteralPath (Join-Path $DistDir $cand)) { $exe = Join-Path $DistDir $cand; break }
    }
} else {
    $exe = Join-Path $DistDir $ExeName
}
if ([string]::IsNullOrEmpty($exe) -or -not (Test-Path -LiteralPath $exe)) { throw "未找到主可执行文件（DistDir=$DistDir）" }

$out = Join-Path $ev "$Tag-app-stdout.log"
$err = Join-Path $ev "$Tag-app-stderr.log"
Remove-Item $out, $err -ErrorAction SilentlyContinue

Write-Output "[verify-app] 启动 $(Split-Path -Leaf $exe) ..."
$p = Start-Process -FilePath $exe -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WorkingDirectory $DistDir

$ready = $false
$port = 0
$elapsed = 0
for ($i = 0; $i -lt $TimeoutSec; $i++) {
    Start-Sleep -Seconds 1
    $elapsed = $i + 1
    if ($p.HasExited) { break }
    $conn = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.OwningProcess -eq $p.Id } | Select-Object -First 1
    if ($conn) { $ready = $true; $port = $conn.LocalPort; break }
}

$logDir = Join-Path $DistDir 'payload\logs'
$mainLog = Get-ChildItem (Join-Path $logDir 'main-*.log') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$mainTail = if ($mainLog) { (Get-Content $mainLog.FullName -Tail 30) -join "`n" } else { '' }
$healthOk = $mainTail -match 'step=health-ok'
$windowShown = $mainTail -match 'step=window-show'

$summary = [ordered]@{
    exe        = (Split-Path -Leaf $exe)
    ready      = $ready
    port       = $port
    healthOk   = $healthOk
    windowShown = $windowShown
    exited     = $p.HasExited
    exitCode   = $(if ($p.HasExited) { $p.ExitCode } else { $null })
    elapsedSec = $elapsed
    mainLog    = $(if ($mainLog) { $mainLog.Name } else { '' })
    checkedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}
[System.IO.File]::WriteAllText((Join-Path $ev "$Tag-summary.json"), ($summary | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))

Write-Output "[verify-app] ready=$ready port=$port healthOk=$healthOk windowShown=$windowShown exited=$($p.HasExited)"
if ($mainLog) { Write-Output "---- main log ----"; Write-Output $mainTail }
if (Test-Path $err) { $e = Get-Content $err -Tail 10; if ($e) { Write-Output "---- stderr ----"; Write-Output ($e -join "`n") } }

if ($StopAfter) {
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    Get-Process -Name electron, CourseApp -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
return