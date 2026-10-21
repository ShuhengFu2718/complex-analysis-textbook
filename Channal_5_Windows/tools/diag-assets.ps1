$ErrorActionPreference = 'Continue'
$root = 'C:\Users\fushu\Documents\Physical Mathematics with Lean\Channal_5_Windows'
$wd = Join-Path $root 'server'
$p = Start-Process node -ArgumentList 'index.js' -WorkingDirectory $wd -PassThru -WindowStyle Hidden
Start-Sleep 3
try {
  Write-Output '== index.html（前 600 字符） =='
  $html = (Invoke-WebRequest 'http://localhost:5175/' -UseBasicParsing).Content
  Write-Output $html.Substring(0, [Math]::Min(600, $html.Length))
  Write-Output '== dist 文件 =='
  Get-ChildItem (Join-Path $root 'web\dist') -Recurse -File | ForEach-Object { '{0}  {1}' -f $_.FullName.Replace((Join-Path $root 'web\dist') + '\', ''), $_.Length }
  Write-Output '== JS 可访问性 =='
  $js = Get-ChildItem (Join-Path $root 'web\dist\assets') -Filter '*.js' | Select-Object -First 1
  $r = Invoke-WebRequest "http://localhost:5175/assets/$($js.Name)" -UseBasicParsing
  Write-Output ("GET /assets/{0} -> {1}, {2} KB, type={3}" -f $js.Name, $r.StatusCode, [Math]::Round($r.RawContentLength / 1KB), $r.Headers['Content-Type'])
} finally { Stop-Process $p -Force -ErrorAction SilentlyContinue }