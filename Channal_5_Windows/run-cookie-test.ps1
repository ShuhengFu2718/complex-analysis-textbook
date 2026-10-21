$ErrorActionPreference = 'Continue'
$wd = Join-Path $PSScriptRoot 'server'
$p = Start-Process node -ArgumentList 'index.js' -WorkingDirectory $wd -PassThru -WindowStyle Hidden
Start-Sleep 3
try { node (Join-Path $wd 'verify-cookie.mjs') 2>&1 }
finally { Stop-Process $p -Force -ErrorAction SilentlyContinue }
Write-Output '---- 学习者分桶文件 ----'
Get-ChildItem (Join-Path $wd 'data\learners') -ErrorAction SilentlyContinue | ForEach-Object { $_.Name }