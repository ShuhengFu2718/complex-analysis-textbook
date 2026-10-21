$ErrorActionPreference = 'Continue'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$wd = Join-Path $PSScriptRoot '..\server'
$ud = Join-Path $env:TEMP ('edge-shot-' + (Get-Date -Format 'HHmmss'))
$p = Start-Process node -ArgumentList 'index.js' -WorkingDirectory $wd -PassThru -WindowStyle Hidden
for ($i = 0; $i -lt 20; $i++) { Start-Sleep 1; try { Invoke-WebRequest -Uri 'http://localhost:5175/api/health' -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch {} }
Write-Output '== dump-dom 诊断（查 root 内是否有渲染内容） =='
$dom = & $edge '--headless=old' '--disable-gpu' "--user-data-dir=$ud" '--dump-dom' '--virtual-time-budget=15000' 'http://localhost:5175' 2>&1 | Out-String
Write-Output ("DOM 长度: {0}" -f $dom.Length)
$m = [regex]::Match($dom, '<div id="root">(.{0,300})')
Write-Output ("root 内容前 300 字符: " + $m.Groups[1].Value)
Write-Output ("含'复分析': {0} | 含'任务点': {1} | 含'AppBar'类: {2}" -f $dom.Contains('复分析'), $dom.Contains('任务点'), $dom.Contains('MuiAppBar'))
Write-Output '== 带 user-data-dir 截图 =='
$out = Join-Path $PSScriptRoot 'diag.png'
Remove-Item $out -ErrorAction SilentlyContinue
& $edge '--headless=old' '--disable-gpu' '--hide-scrollbars' "--user-data-dir=$ud" '--window-size=1600,1000' "--screenshot=$out" '--virtual-time-budget=15000' 'http://localhost:5175' 2>&1 | Out-Null
Start-Sleep 1
if (Test-Path $out) { Write-Output ("截图 OK: {0} KB" -f [Math]::Round((Get-Item $out).Length/1KB,1)) } else { Write-Output '截图失败' }
Stop-Process $p -Force -ErrorAction SilentlyContinue
Remove-Item $ud -Recurse -Force -ErrorAction SilentlyContinue