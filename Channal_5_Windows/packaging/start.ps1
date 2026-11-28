# Channel 5 本地版启动脚本（UTF-8 with BOM；判卷环境缺失不阻塞启动）
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot

# 版本显示（读取包根版本号文件；无 v 前缀）
$versionFile = Join-Path $root 'VERSION'
$versionText = ''
if (Test-Path -LiteralPath $versionFile) {
  $versionText = ([System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)).Trim()
}

$node = Join-Path $root 'runtime\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
$port = 5175

$occupied = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($occupied) {
  Write-Host "端口 $port 已在监听（服务可能已运行），直接打开浏览器…"
  Start-Process "http://localhost:$port"
  exit 0
}

if ($versionText) {
  Write-Host "[启动] 复分析互动教材 · 当前版本 $versionText …"
} else {
  Write-Host '[启动] 复分析互动教材 …'
}

$server = Join-Path $root 'server'
$p = Start-Process -FilePath $node -ArgumentList 'index.js' -WorkingDirectory $server -WindowStyle Hidden -PassThru

$ok = $false
for ($i = 0; $i -lt 90; $i++) {
  Start-Sleep -Milliseconds 500
  try { $h = Invoke-RestMethod "http://localhost:$port/api/health" -TimeoutSec 2; if ($h.ok) { $ok = $true; break } } catch { }
}
if ($ok) {
  Write-Host "[就绪] 正在打开浏览器 http://localhost:$port"
  Start-Process "http://localhost:$port"
  Write-Host '（本窗口可最小化；结束服务请关闭 node 进程或直接关闭本窗口）'
  if (-not (Get-Command lake -ErrorAction SilentlyContinue)) {
    Write-Host '[提示] 阅读、练习与数据管理可正常使用；判卷需要额外准备，详见安装目录内的说明文件。'
  }
} else {
  Write-Host '[失败] 服务未能在 45 秒内就绪。请查看安装目录内的说明文件"常见问题"一节。'
  Stop-Process $p -Force -ErrorAction SilentlyContinue
}