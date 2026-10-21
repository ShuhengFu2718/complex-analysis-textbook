<#
.SYNOPSIS
    诊断脚本：在安装目录下用安装后的便携运行时执行 lake build，捕获完整错误。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$InstallDir
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$InstallDir = [System.IO.Path]::GetFullPath($InstallDir)
$leanBin = Join-Path $InstallDir 'runtime\lean\bin'
$gitCmd = Join-Path $InstallDir 'runtime\git\cmd'
$formal = Join-Path $InstallDir 'payload\formal'
$lakeExe = Join-Path $leanBin 'lake.exe'

Write-Output "leanBin : $leanBin ($(Test-Path $leanBin))"
Write-Output "gitCmd  : $gitCmd ($(Test-Path $gitCmd))"
Write-Output "formal  : $formal ($(Test-Path $formal))"
Write-Output ""

$oldPath = $env:PATH
$env:PATH = "$leanBin;$gitCmd;$env:SystemRoot\System32"
Push-Location $formal
try {
    Write-Output '---- git --version ----'
    & (Join-Path $gitCmd 'git.exe') --version 2>&1 | Select-Object -First 2
    Write-Output '---- git status（mathlib 包）----'
    Push-Location (Join-Path $formal '.lake\packages\mathlib')
    & (Join-Path $gitCmd 'git.exe') status --short 2>&1 | Select-Object -First 5
    & (Join-Path $gitCmd 'git.exe') remote -v 2>&1 | Select-Object -First 4
    Pop-Location
    Write-Output '---- lake build（捕获完整输出）----'
    $out = & $lakeExe build 2>&1 | Out-String
    Write-Output $out
    Write-Output "lake build 退出码: $LASTEXITCODE"
} finally {
    Pop-Location
    $env:PATH = $oldPath
}
return