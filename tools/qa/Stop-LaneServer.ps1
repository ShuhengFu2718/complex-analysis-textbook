<#
.SYNOPSIS
    停止某条泳道的服务实例（按泳道 pid 文件 + 端口兜底双杀）。

.DESCRIPTION
    与 Start-LaneServer.ps1 配对使用。两条杀法缺一不可：

    1. **按 pid 文件杀**：正常路径。服务是 Start-Process 起的 node 进程，
       pid 写在 <lane>/logs/server.pid。
    2. **按端口兜底杀**：异常路径。服务崩溃/被杀后 pid 文件可能残留或缺失，
       但端口还在监听 —— 只按 pid 杀会留下占端口的孤儿实例，
       下一轮同一端口的泳道起不来（而且症状是「测试连到了上一轮的旧服务」，
       极具迷惑性）。故这里额外按端口找监听进程并终止。

    退出码：0 = 已停止（或本来就没在跑）；非 0 = 停不掉。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\qa\Stop-LaneServer.ps1 -Round 04 -Lane api
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Round,
    [Parameter(Mandatory = $true)][string]$Lane
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$laneRoot = Join-Path $repoRoot "tmp\qa-harness\$Round\$Lane"
$laneFile = Join-Path $laneRoot 'lane.json'
if (-not (Test-Path -LiteralPath $laneFile)) {
    Write-Output "[Stop-LaneServer] 泳道工位不存在，跳过：$Lane"
    exit 0
}
$cfg = Get-Content -LiteralPath $laneFile -Raw -Encoding UTF8 | ConvertFrom-Json
$port = [int]$cfg.port
$pidFile = Join-Path $cfg.logDir 'server.pid'

$stopped = @()

# ---- 0. 收集该泳道的**子孙进程**（含 Lean 工作池）----
# ⚠ 服务进程 spawn 出来的 `lean --server`（常驻 Lean 工作池）**不随父进程退出**：
#   每个 `lean --server` 常驻约 3 GB 内存（加载整套 Mathlib 环境），
#   只杀 node 服务 ⇒ Lean 池变成孤儿进程继续占着 3 GB。
#   实测：formal 泳道连续跑两轮后残留 2 个 `lean --server` + 2 个 `lean --worker`
#   ≈ **9.1 GB** 白占，整机空闲内存被压到 4.8 GB（QA-04-harness-007）。
#   故必须**先按父子链收集子孙，再连根拔起**。
function Get-DescendantProcessIds {
    param([int]$RootPid)
    $all = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
    $map = @{}
    foreach ($p in $all) { if (-not $map.ContainsKey([int]$p.ParentProcessId)) { $map[[int]$p.ParentProcessId] = @() }; $map[[int]$p.ParentProcessId] += [int]$p.ProcessId }
    $out = @()
    $queue = @($RootPid)
    while ($queue.Count -gt 0) {
        $cur = $queue[0]
        $queue = @($queue | Select-Object -Skip 1)
        if ($map.ContainsKey($cur)) {
            foreach ($c in $map[$cur]) { $out += $c; $queue += $c }
        }
    }
    return $out
}

$descendants = @()
if (Test-Path -LiteralPath $pidFile) {
    $raw = (Get-Content -LiteralPath $pidFile -Raw -Encoding UTF8).Trim()
    $serverPid = 0
    if ([int]::TryParse($raw, [ref]$serverPid) -and $serverPid -gt 0) {
        $descendants = @(Get-DescendantProcessIds -RootPid $serverPid)
    }
}

# ---- 1. 按 pid 文件杀（含子孙）----
if (Test-Path -LiteralPath $pidFile) {
    $raw = (Get-Content -LiteralPath $pidFile -Raw -Encoding UTF8).Trim()
    $serverPid = 0
    if ([int]::TryParse($raw, [ref]$serverPid) -and $serverPid -gt 0) {
        $p = Get-Process -Id $serverPid -ErrorAction SilentlyContinue
        if ($p) {
            try { Stop-Process -Id $serverPid -Force -ErrorAction Stop; $stopped += "pid:$serverPid" }
            catch {
                # 「查到 → 杀」之间进程自行退出（如随子进程连锁退出）＝ 目的已达，不算失败
                if ($_.Exception.Message -notmatch 'Cannot find a process') {
                    Write-Output ("[Stop-LaneServer] pid {0} 终止失败：{1}" -f $serverPid, $_.Exception.Message)
                }
            }
        }
    }
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}

# ---- 1b. 杀子孙（Lean 工作池等）----
foreach ($d in $descendants) {
    $pd = Get-Process -Id $d -ErrorAction SilentlyContinue
    if ($pd) {
        try { Stop-Process -Id $d -Force -ErrorAction Stop; $stopped += "desc:$d" }
        catch {
            if ($_.Exception.Message -notmatch 'Cannot find a process') {
                Write-Output ("[Stop-LaneServer] 子进程 {0} 终止失败：{1}" -f $d, $_.Exception.Message)
            }
        }
    }
}

# ---- 1c. 兜底：按**泳道数据目录**找残留的 Lean 进程 ----
#   pid 文件可能缺失/过期（服务崩溃），但 Lean 池的 cmdline 里带泳道 data 目录路径 ⇒ 可精确定位。
$laneData = [string]$cfg.dataDir
if ($laneData) {
    $stray = @(Get-CimInstance Win32_Process -Filter "Name='lean.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -like "*$laneData*" })
    foreach ($s in $stray) {
        if ($stopped -notcontains "stray:$($s.ProcessId)") {
            try { Stop-Process -Id $s.ProcessId -Force -ErrorAction Stop; $stopped += "stray:$($s.ProcessId)" }
            catch { }
        }
    }
}

# ---- 2. 按端口兜底 ----
$conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
foreach ($c in @($conns)) {
    $ownerPid = $c.OwningProcess
    if ($ownerPid -and $ownerPid -gt 0 -and ($stopped -notcontains "pid:$ownerPid")) {
        $p = Get-Process -Id $ownerPid -ErrorAction SilentlyContinue
        if ($p) {
            try { Stop-Process -Id $ownerPid -Force -ErrorAction Stop; $stopped += "port:$port/pid:$ownerPid" }
            catch {
                if ($_.Exception.Message -notmatch 'Cannot find a process') {
                    Write-Output ("[Stop-LaneServer] 端口 {0} 的进程 {1} 终止失败：{2}" -f $port, $ownerPid, $_.Exception.Message)
                }
            }
        }
    }
}

# ---- 3. 等端口真正释放（否则下一条泳道抢同一端口会失败） ----
$deadline = (Get-Date).AddSeconds(20)
while ((Get-Date) -lt $deadline) {
    $still = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if (-not $still) { break }
    Start-Sleep -Milliseconds 300
}
$still = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($still) {
    Write-Output ("[Stop-LaneServer] 端口 {0} 仍被占用，停不掉" -f $port)
    exit 1
}

if ($stopped.Count -gt 0) {
    Write-Output ("[Stop-LaneServer] lane={0} 已停止：{1}" -f $Lane, ($stopped -join ', '))
} else {
    Write-Output ("[Stop-LaneServer] lane={0} 本来就没有在跑（端口 {1} 空闲）" -f $Lane, $port)
}
exit 0
