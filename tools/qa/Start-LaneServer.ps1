<#
.SYNOPSIS
    启动一条泳道的服务实例（隔离端口 + 隔离数据目录 + 隔离代码副本）。

.DESCRIPTION
    泳道工位由 New-QaLanes.ps1 创建（server/ 与 web/ 各自一份副本）。
    本脚本只做「起服务 + 等就绪」，不负责构建、不负责清理。

    关键约束（都是踩过坑的）：
    1. **不能把子进程挂在父进程的标准输出句柄上**。
       run-regression.ps1 用 `Start-Process -RedirectStandardOutput <临时文件>` 承接子进程输出，
       若常驻服务继承了同一句柄，父进程会永远等不到管道关闭 ⇒ 回归入口卡在「起服务」这一步、
       一个脚本都不跑。本脚本因此把服务输出**重定向到泳道自己的日志文件**，
       并用 `-WindowStyle Hidden` + 脱离父进程的方式启动。
    2. **就绪判据必须是业务端点 `/api/health`**，不能用「进程存在」判��。
       服务要等课程内容加载完才有意义；`/api/health` 返回 ok 才算就绪。
    3. **Lean 工作进程数必须显式下发**。每个 Lean 常驻进程约 2.3–3.3 GB（Mathlib 环境），
       6 泳道并行 × 默认 2 个 worker 会直接把整机压到 OutOfMemoryException。
       调用方通过 -LeanWorkers 覆盖；0 表示走串行编译路径。
    4. 退出码约定：0 = 已就绪；非 0 = 启动失败/超时（调用方据此把相关脚本判为环境失败，
       而不是伪装成「脚本通过」）。

.PARAMETER Round
    轮次号，对应 tmp\qa-harness\<Round>\<Lane> 工位。

.PARAMETER Lane
    泳道名（api / frontend / content / formal / e2e / release）。

.PARAMETER LeanWorkers
    常驻 Lean 工作进程数（0 = 串行路径）。

.PARAMETER ReadyTimeoutSeconds
    等待 /api/health 就绪的最长秒数。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\qa\Start-LaneServer.ps1 -Round 04 -Lane api -LeanWorkers 0
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Round,
    [Parameter(Mandatory = $true)][string]$Lane,
    [int]$LeanWorkers = 0,
    [int]$ReadyTimeoutSeconds = 180
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$laneRoot = Join-Path $repoRoot "tmp\qa-harness\$Round\$Lane"
$laneFile = Join-Path $laneRoot 'lane.json'
if (-not (Test-Path -LiteralPath $laneFile)) {
    Write-Output "[Start-LaneServer] 泳道工位不存在：$laneFile"
    exit 2
}
$cfg = Get-Content -LiteralPath $laneFile -Raw -Encoding UTF8 | ConvertFrom-Json

$serverDir = $cfg.serverDir
if (-not (Test-Path -LiteralPath (Join-Path $serverDir 'index.js'))) {
    Write-Output "[Start-LaneServer] 缺少服务入口：$serverDir\index.js"
    exit 2
}

$logDir = $cfg.logDir
if (-not (Test-Path -LiteralPath $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
$outLog = Join-Path $logDir 'server.out.log'
$errLog = Join-Path $logDir 'server.err.log'
$pidFile = Join-Path $logDir 'server.pid'

# ---- 端口占用预检：端口被占会静默起错实例（服务只报 EADDRINUSE 但 HTTP 层可能还能连上别的） ----
$port = [int]$cfg.port
$busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($busy) {
    Write-Output ("[Start-LaneServer] 端口 {0} 已被占用（pid={1}），拒绝启动以免测到别人的实例" -f $port, ($busy.OwningProcess -join ','))
    exit 3
}

# ---- 启动 ----
$env:C5_DATA_DIR = $cfg.dataDir
$env:C5_CONTENT_DIR = $cfg.contentDir
$env:PORT = [string]$port
$env:C5_LEAN_WORKERS = [string]$LeanWorkers
# 判卷输出不得泄露本机绝对路径：脱敏出口在 server/compile.js，统一走同一个开关。
$env:C5_BASE_URL = $cfg.baseUrl

Write-Output ("[Start-LaneServer] lane={0} port={1} leanWorkers={2} serverDir={3}" -f $Lane, $port, $LeanWorkers, $serverDir)

$proc = Start-Process -FilePath 'node' -ArgumentList 'index.js' -WorkingDirectory $serverDir `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $outLog -RedirectStandardError $errLog

[System.IO.File]::WriteAllText($pidFile, [string]$proc.Id, (New-Object System.Text.UTF8Encoding($false)))

# ---- 等就绪 ----
$deadline = (Get-Date).AddSeconds($ReadyTimeoutSeconds)
$ready = $false
while ((Get-Date) -lt $deadline) {
    if ($proc.HasExited) {
        Write-Output ("[Start-LaneServer] 服务进程提前退出（exit={0}）" -f $proc.ExitCode)
        break
    }
    try {
        $r = Invoke-RestMethod -Uri "$($cfg.baseUrl)/api/health" -TimeoutSec 5 -ErrorAction Stop
        if ($r.ok) { $ready = $true; break }
    } catch { # 还没起来，继续等
    }
    Start-Sleep -Milliseconds 400
}

if (-not $ready) {
    Write-Output "[Start-LaneServer] 等待 /api/health 就绪超时或失败"
    Write-Output '--- server.err.log 尾 20 行 ---'
    if (Test-Path -LiteralPath $errLog) {
        (Get-Content -LiteralPath $errLog -Encoding UTF8 -Tail 20) | ForEach-Object { Write-Output "  $_" }
    }
    Write-Output '--- server.out.log 尾 20 行 ---'
    if (Test-Path -LiteralPath $outLog) {
        (Get-Content -LiteralPath $outLog -Encoding UTF8 -Tail 20) | ForEach-Object { Write-Output "  $_" }
    }
    # 失败时不要留下半死的进程占用端口。
    # ⚠ 必须**连子孙进程树一起**杀（taskkill /T）：服务超时前可能已 spawn 出
    #   `lean --server` 工作池（每个约 2.3–3.3 GB，QA-04-harness-007 实测残留 9.1 GB），
    #   只杀 node 直接进程会把整池 lean 留成孤儿 —— 它们不随父进程退出，
    #   且之后只能靠 Stop-LaneServer 的数据目录兜底扫除才能清掉。
    try {
        if (-not $proc.HasExited) {
            $null = Start-Process -FilePath 'taskkill' -ArgumentList @('/PID', [string]$proc.Id, '/T', '/F') -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
        }
    } catch {
        try { if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } } catch { }
    }
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
    exit 4
}

Write-Output ("[Start-LaneServer] 就绪：{0}（pid={1}）" -f $cfg.baseUrl, $proc.Id)
exit 0
