<#
.SYNOPSIS
    诊断脚本：验证 Electron GUI 模式可用性（最小应用）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [int]$WaitSec = 12
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$t = Join-Path $env:TEMP 'emintest'
New-Item -ItemType Directory -Path $t -Force | Out-Null
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $t 'package.json'), '{"name":"mintest","version":"1.0.0","main":"m.js"}', $utf8NoBom)

$mjs = @'
const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const w = new BrowserWindow({ width: 400, height: 300, show: false });
  w.loadURL('data:text/html,<h1>ok</h1>');
  console.log('MINTEST_READY');
  setTimeout(() => { app.quit(); }, 3000);
});
'@
[System.IO.File]::WriteAllText((Join-Path $t 'm.js'), $mjs, $utf8NoBom)

$out = Join-Path $t 'out.log'
$err = Join-Path $t 'err.log'
Remove-Item $out, $err -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $Exe -ArgumentList $t -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
Start-Sleep -Seconds $WaitSec
Write-Output "exited=$($p.HasExited) code=$($p.ExitCode)"
Write-Output '---- stdout ----'
Get-Content $out -ErrorAction SilentlyContinue
Write-Output '---- stderr ----'
Get-Content $err -ErrorAction SilentlyContinue | Select-Object -Last 20
if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
return