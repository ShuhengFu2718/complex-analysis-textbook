<#
.SYNOPSIS
    诊断脚本：带 --enable-logging 启动应用，捕获 Electron 详细错误。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$DistDir,
    [int]$WaitSec = 15
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
$DistDir = [System.IO.Path]::GetFullPath($DistDir)
$ev = Join-Path $DistDir 'docs\debug-evidence'
New-Item -ItemType Directory -Path $ev -Force | Out-Null
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$exe = Join-Path $DistDir 'CourseApp.exe'
$out = Join-Path $ev 'diag-stdout.log'
$err = Join-Path $ev 'diag-stderr.log'
Remove-Item $out, $err -ErrorAction SilentlyContinue

$p = Start-Process -FilePath $exe -ArgumentList '--enable-logging' -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WorkingDirectory $DistDir
Write-Output "PID=$($p.Id)"
Start-Sleep -Seconds $WaitSec
if (-not $p.HasExited) {
    Write-Output '进程仍在运行（将停止）'
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
} else {
    Write-Output "进程已退出，退出码=$($p.ExitCode)"
}
Write-Output '---- stderr ----'
Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 40
Write-Output '---- stdout ----'
Get-Content $out -ErrorAction SilentlyContinue | Select-Object -Last 20
return