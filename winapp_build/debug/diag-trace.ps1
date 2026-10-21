<#
.SYNOPSIS
    诊断脚本：启动应用并持续观测（进程/端口/日志/早期日志），用于定位启动链路。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$DistDir,
    [int]$WaitSec = 30
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$DistDir = [System.IO.Path]::GetFullPath($DistDir)
$ev = Join-Path $DistDir 'docs\debug-evidence'
New-Item -ItemType Directory -Path $ev -Force | Out-Null
$early = Join-Path $env:TEMP 'courseapp-early.log'
Remove-Item $early -ErrorAction SilentlyContinue

$exe = Join-Path $DistDir 'CourseApp.exe'
$out = Join-Path $ev 'trace-stdout.log'
$err = Join-Path $ev 'trace-stderr.log'
Remove-Item $out, $err -ErrorAction SilentlyContinue

Write-Output "[trace] exe=$exe"
$p = Start-Process -FilePath $exe -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WorkingDirectory $DistDir
Write-Output "[trace] PID=$($p.Id)"

for ($i = 1; $i -le $WaitSec; $i++) {
    Start-Sleep -Seconds 1
    $alive = -not $p.HasExited
    $conn = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -eq $p.Id } | Select-Object -First 1
    if (-not $alive -or $conn) { break }
}
Write-Output "[trace] 第 ${i}s：alive=$(-not $p.HasExited) port=$(if ($conn) { $conn.LocalPort } else { 0 })"

# 进程树
Write-Output '---- 进程树 ----'
Get-CimInstance Win32_Process -Filter "Name='CourseApp.exe'" -ErrorAction SilentlyContinue |
    Select-Object ProcessId, ParentProcessId, @{n='Cmd';e={ $_.CommandLine }} | Format-List

Write-Output '---- early log ----'
Get-Content $early -ErrorAction SilentlyContinue
Write-Output '---- stderr ----'
Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 25
Write-Output '---- stdout ----'
Get-Content $out -ErrorAction SilentlyContinue | Select-Object -Last 15

$logDir = Join-Path $DistDir 'payload\logs'
if (Test-Path $logDir) {
    Write-Output '---- 主进程日志 ----'
    $ml = Get-ChildItem (Join-Path $logDir 'main-*.log') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($ml) { Get-Content $ml.FullName -Tail 25 }
}

if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
Get-Process -Name CourseApp -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
return