param([string]$Url = 'http://localhost:5175', [string]$Out = '', [int]$W = 1600, [int]$H = 1000)
$ErrorActionPreference = 'Continue'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (-not $Out) { $Out = Join-Path $PSScriptRoot 'shot.png' }
$outAbs = [System.IO.Path]::GetFullPath($Out)
Remove-Item $outAbs -ErrorAction SilentlyContinue
$args = @('--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
          "--window-size=$W,$H", "--screenshot=$outAbs", '--virtual-time-budget=8000', '--no-first-run', '--disable-extensions', $Url)
Write-Output "截图: $Url → $outAbs ($W x $H)"
& $edge @args 2>&1 | Select-Object -First 5
Start-Sleep 2
if (Test-Path $outAbs) {
  $f = Get-Item $outAbs
  Write-Output "OK: $($f.FullName)  $([Math]::Round($f.Length/1KB,1)) KB"
} else { Write-Output '截图失败：文件未生成' }