<#
.SYNOPSIS
    诊断脚本：用指定 Electron 二进制加载应用目录，捕获 main.js 启动错误。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$ElectronExe,
    [Parameter(Mandatory = $true)][string]$AppDir,
    [int]$WaitSec = 10
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$t = Join-Path $env:TEMP 'diag-appdir'
New-Item -ItemType Directory -Path $t -Force | Out-Null
$out = Join-Path $t 'out.log'
$err = Join-Path $t 'err.log'
Remove-Item $out, $err -ErrorAction SilentlyContinue

$p = Start-Process -FilePath $ElectronExe -ArgumentList @($AppDir, '--enable-logging') -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
Start-Sleep -Seconds $WaitSec
Write-Output "exited=$($p.HasExited) code=$($p.ExitCode)"
Write-Output '---- stderr ----'
Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 30
Write-Output '---- stdout ----'
Get-Content $out -ErrorAction SilentlyContinue | Select-Object -Last 20
if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
return