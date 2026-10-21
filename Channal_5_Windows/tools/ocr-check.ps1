param([Parameter(Mandatory=$true)][string]$Image, [string]$Mode = 'simple', [string]$Model = 'PP-OCRv5')
$ErrorActionPreference = 'Continue'
$exe = Join-Path $PSScriptRoot '..\..\.codeartsdoer\ocr-env\Scripts\paddleocr_mcp.exe'
$outLog = Join-Path $PSScriptRoot 'ocr-mcp.out.log'
$errLog = Join-Path $PSScriptRoot 'ocr-mcp.err.log'
Remove-Item $outLog, $errLog -ErrorAction SilentlyContinue
# paddlepaddle 3.3.1 + oneDNN/PIR 在 PP-OCRv6 部分算子上抛 NotImplementedError
# 依次尝试：禁用 oneDNN → 禁用 PIR 执行器（回退旧 IR）
$env:FLAGS_use_mkldnn = '0'
$env:FLAGS_use_onednn = '0'
$env:FLAGS_enable_pir_api = '0'
$env:FLAGS_pir_apply_onednn_pass = '0'
$p = Start-Process $exe -ArgumentList '--http','--port','8017','--verbose','--model',$Model -PassThru -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog
$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep 3
  if (-not $p) { break }
  if ($p.HasExited) { Write-Output "进程退出 exit=$($p.ExitCode)"; break }
  try {
    Invoke-WebRequest -Uri 'http://127.0.0.1:8017/mcp' -Method POST -ContentType 'application/json' -Headers @{Accept='application/json, text/event-stream'} -Body '{"jsonrpc":"2.0","id":0,"method":"ping"}' -UseBasicParsing -TimeoutSec 3 | Out-Null
    $ready = $true; break
  } catch { if ($_.Exception.Response) { $ready = $true; break } }
}
if ($ready) {
  Start-Sleep 12
  Write-Output "服务就绪（$($i*3)s + 12s 缓冲），执行 OCR: $Image"
  $env:OCR_DEBUG = '1'
  node (Join-Path $PSScriptRoot 'ocr-call.mjs') $Image $Mode 2>&1
} else { Write-Output "服务未就绪" }
if ($p -and -not $p.HasExited) { Stop-Process $p -Force -ErrorAction SilentlyContinue }
Write-Output '---- 服务端 stderr（尾 25 行，OCR 错误详情） ----'
Get-Content $errLog -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch 'B/s\]$|^\s*$' } | Select-Object -Last 25