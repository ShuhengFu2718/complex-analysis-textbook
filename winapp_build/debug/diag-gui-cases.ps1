<#
.SYNOPSIS
    诊断脚本：多组合测试 Electron GUI 启动（含原始 electron.exe 与 crash 相关开关）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$DistDir
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$t = Join-Path $env:TEMP 'emintest'
$out = Join-Path $t 'o.log'
$err = Join-Path $t 'e.log'
$renamed = Join-Path $DistDir 'CourseApp.exe'
$source = Join-Path $env:TEMP 'electron-stage\node_modules\electron\dist\electron.exe'

$cases = @(
    @{ name = 'CourseApp + 无参数'; exe = $renamed; args = @() },
    @{ name = 'CourseApp + disable-crash-reporter'; exe = $renamed; args = @('--disable-crash-reporter') },
    @{ name = 'CourseApp + no-sandbox + disable-crash-reporter'; exe = $renamed; args = @('--no-sandbox', '--disable-crash-reporter') },
    @{ name = 'CourseApp + in-process-gpu'; exe = $renamed; args = @('--in-process-gpu', '--disable-crash-reporter') },
    @{ name = '源 electron.exe + 无参数'; exe = $source; args = @() }
)

foreach ($c in $cases) {
    if (-not (Test-Path -LiteralPath $c.exe)) {
        Write-Output ("[{0}] 跳过（exe 不存在：{1}）" -f $c.name, $c.exe)
        continue
    }
    Remove-Item $out, $err -ErrorAction SilentlyContinue
    $p = Start-Process -FilePath $c.exe -ArgumentList (@($t) + $c.args) -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
    Start-Sleep -Seconds 7
    $o = (Get-Content $out -ErrorAction SilentlyContinue) -join ' | '
    $e = (Get-Content $err -ErrorAction SilentlyContinue) -join ' | '
    Write-Output ("[{0}] exited={1} out=[{2}] err=[{3}]" -f $c.name, $p.HasExited, $o, $e)
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
}
return