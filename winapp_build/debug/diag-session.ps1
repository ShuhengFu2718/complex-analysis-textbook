<#
.SYNOPSIS
    诊断脚本：检查会话类型并测试 Electron 参数组合。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Exe
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

Write-Output "UserInteractive   : $([System.Environment]::UserInteractive)"
Write-Output "SESSIONNAME       : $($env:SESSIONNAME)"
Write-Output "USERNAME          : $($env:USERNAME)"
Write-Output "OS                : $([System.Environment]::OSVersion.VersionString)"
Write-Output ''

$t = Join-Path $env:TEMP 'emintest'
$out = Join-Path $t 'out.log'
$err = Join-Path $t 'err.log'

$combos = @(
    @(),
    @('--no-sandbox'),
    @('--no-sandbox', '--disable-gpu'),
    @('--disable-gpu', '--disable-software-rasterizer')
)

foreach ($args in $combos) {
    Remove-Item $out, $err -ErrorAction SilentlyContinue
    $label = if ($args.Count -eq 0) { '(无参数)' } else { $args -join ' ' }
    $p = Start-Process -FilePath $Exe -ArgumentList (@($t) + $args) -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
    Start-Sleep -Seconds 6
    $stdout = (Get-Content $out -ErrorAction SilentlyContinue) -join ' | '
    $stderr = (Get-Content $err -ErrorAction SilentlyContinue) -join ' | '
    Write-Output ("[{0}] exited={1} code={2} out=[{3}] err=[{4}]" -f $label, $p.HasExited, $p.ExitCode, $stdout, $stderr)
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
}
return