<#
.SYNOPSIS
    调试脚本：启动 Dist_Windows 应用并观测启动链路（进程 / 端口 / 日志）。

.DESCRIPTION
    对应 tasks T-6.2 / design §2.7.2 debug-launch。启动 CourseApp.exe，轮询等待后端就绪，
    采集主进程日志、后端日志、端口监听状态与进程树，输出到 debug-evidence。
    不自动关闭应用（由调用方决定，或使用 -StopAfter）。

.PARAMETER DistDir
    Dist_Windows 根目录。

.PARAMETER TimeoutSec
    等待后端就绪的最长秒数（默认 60）。

.PARAMETER StopAfter
    采集完成后停止应用进程。

.PARAMETER Tag
    证据文件名标签（默认 launch）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$DistDir,
    [int]$TimeoutSec = 60,
    [switch]$StopAfter,
    [string]$Tag = 'launch'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$DistDir = [System.IO.Path]::GetFullPath($DistDir)
$exe = Join-Path $DistDir 'CourseApp.exe'
$ev = Join-Path $DistDir 'docs\debug-evidence'
New-Item -ItemType Directory -Path $ev -Force | Out-Null

$outF = Join-Path $ev "$Tag-app-stdout.log"
$errF = Join-Path $ev "$Tag-app-stderr.log"
Remove-Item $outF, $errF -ErrorAction SilentlyContinue

Write-Output "[debug-launch] 启动 $exe ..."
$p = Start-Process -FilePath $exe -RedirectStandardOutput $outF -RedirectStandardError $errF -PassThru -WorkingDirectory $DistDir
Write-Output "[debug-launch] PID=$($p.Id)"

$ready = $false
$port = 0
for ($i = 0; $i -lt $TimeoutSec; $i++) {
    Start-Sleep -Seconds 1
    if ($p.HasExited) {
        Write-Output "[debug-launch] 应用已退出（第 ${i}s），退出码=$($p.ExitCode)"
        break
    }
    $conn = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.OwningProcess -eq $p.Id -or (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName -match 'CourseApp' } |
        Select-Object -First 1
    if ($conn) { $ready = $true; $port = $conn.LocalPort; break }
}

$logDir = Join-Path $DistDir 'payload\logs'
$mainLog = Get-ChildItem (Join-Path $logDir 'main-*.log') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$backendLog = Get-ChildItem (Join-Path $logDir 'backend-*.log') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1

Write-Output "==== 结果 ===="
Write-Output "ready=$ready port=$port exited=$($p.HasExited)"
Write-Output "---- 主进程日志（$($mainLog.Name)）----"
if ($mainLog) { Get-Content $mainLog.FullName -Tail 25 }
Write-Output "---- 后端日志（$($backendLog.Name)）----"
if ($backendLog) { Get-Content $backendLog.FullName -Tail 20 }
Write-Output "---- 应用 stdout ----"
Get-Content $outF -ErrorAction SilentlyContinue | Select-Object -Last 20
Write-Output "---- 应用 stderr ----"
Get-Content $errF -ErrorAction SilentlyContinue | Select-Object -Last 20

$summary = [ordered]@{
    ready     = $ready
    port      = $port
    exited    = $p.HasExited
    exitCode  = $(if ($p.HasExited) { $p.ExitCode } else { $null })
    mainLog   = $(if ($mainLog) { $mainLog.Name } else { '' })
    backendLog = $(if ($backendLog) { $backendLog.Name } else { '' })
    checkedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}
[System.IO.File]::WriteAllText((Join-Path $ev "$Tag-summary.json"), ($summary | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))

if ($StopAfter) {
    Write-Output '[debug-launch] 停止应用 ...'
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    Get-Process -Name CourseApp -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
return