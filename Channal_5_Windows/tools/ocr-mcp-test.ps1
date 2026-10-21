$ErrorActionPreference = 'Continue'
$exe = Join-Path $PSScriptRoot '..\..\.codeartsdoer\ocr-env\Scripts\paddleocr_mcp.exe'
$outLog = Join-Path $PSScriptRoot 'ocr-mcp.out.log'
$errLog = Join-Path $PSScriptRoot 'ocr-mcp.err.log'
Remove-Item $outLog, $errLog -ErrorAction SilentlyContinue
Write-Output "exe: $exe | 存在: $(Test-Path $exe)"
Write-Output "启动 PaddleOCR MCP（http://127.0.0.1:8017，首次含模型下载）…"
$p = Start-Process $exe -ArgumentList '--http','--port','8017','--verbose' -PassThru -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog
$ready = $false
for ($i = 0; $i -lt 300; $i++) {
  Start-Sleep 3
  if (-not $p) { Write-Output '进程对象为空'; break }
  if ($p.HasExited) { Write-Output "进程提前退出（exit=$($p.ExitCode)）"; break }
  try {
    Invoke-WebRequest -Uri 'http://127.0.0.1:8017/mcp' -Method POST -ContentType 'application/json' -Headers @{Accept='application/json, text/event-stream'} -Body '{"jsonrpc":"2.0","id":0,"method":"ping"}' -UseBasicParsing -TimeoutSec 3 | Out-Null
    $ready = $true; break
  } catch { if ($_.Exception.Response) { $ready = $true; break } }
}
Write-Output "服务就绪: $ready（等待 $($i*3)s）"
if ($ready) { node (Join-Path $PSScriptRoot 'ocr-mcp-client.mjs') 2>&1 }
if ($p -and -not $p.HasExited) { Stop-Process $p -Force -ErrorAction SilentlyContinue }
Write-Output '---- stderr（尾 15 行，过滤进度条） ----'
Get-Content $errLog -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch '^\s*$|B/s\]' } | Select-Object -Last 15