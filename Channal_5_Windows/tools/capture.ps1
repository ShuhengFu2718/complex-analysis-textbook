param(
  [string]$Url = 'http://localhost:5175',
  [string]$Tag = 'shot',
  [string]$OutDir = ''
)
$ErrorActionPreference = 'Continue'
if (-not $OutDir) { $OutDir = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) '.codeartsdoer\shots' }   # <仓库根>\.codeartsdoer\shots
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$ud = Join-Path $env:TEMP ('edge-cdp-' + (Get-Date -Format 'HHmmss'))

# 启动 server（若未运行）
$p = $null
$running = $false
try { $running = Test-NetConnection -ComputerName localhost -Port 5175 -InformationLevel Quiet -WarningAction SilentlyContinue } catch {}
if (-not $running) {
  $p = Start-Process node -ArgumentList 'index.js' -WorkingDirectory (Join-Path $PSScriptRoot '..\server') -PassThru -WindowStyle Hidden
  for ($i = 0; $i -lt 20; $i++) { Start-Sleep 1; try { Invoke-WebRequest 'http://localhost:5175/api/health' -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch {} }
  Write-Output 'server 已启动'
}

# 启动 Edge（CDP）
$e = Start-Process $edge -ArgumentList '--headless=new','--disable-gpu','--remote-debugging-port=9223',"--user-data-dir=$ud",'--no-first-run','--disable-extensions','about:blank' -PassThru -WindowStyle Hidden
$cdpReady = $false
for ($i = 0; $i -lt 20; $i++) { Start-Sleep 1; try { Invoke-WebRequest 'http://127.0.0.1:9223/json/version' -UseBasicParsing -TimeoutSec 2 | Out-Null; $cdpReady = $true; break } catch {} }
Write-Output "CDP 就绪: $cdpReady"

if ($cdpReady) {
  foreach ($v in @(@{ n = 'desktop'; w = 1600; h = 1000 }, @{ n = 'wide'; w = 1920; h = 1080 }, @{ n = 'compact'; w = 480; h = 900 })) {
    $out = Join-Path $OutDir ("{0}-{1}.png" -f $Tag, $v.n)
    node (Join-Path $PSScriptRoot 'cdp-shot.mjs') $Url $out $v.w $v.h 2>&1
  }
}
if ($e -and -not $e.HasExited) { Stop-Process $e -Force -ErrorAction SilentlyContinue }
if ($p) { Stop-Process $p -Force -ErrorAction SilentlyContinue; Write-Output 'server 已停止' }
Remove-Item $ud -Recurse -Force -ErrorAction SilentlyContinue