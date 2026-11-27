<#
.SYNOPSIS
    在指定泳道内执行一个 Node 测试脚本，产出可归档的证据。

.DESCRIPTION
    统一出口：设置泳道环境变量 → 运行 → 落盘 stdout/stderr → 追加一条结构化结果到
    <lane>/evidence/results.jsonl。所有台账数据均来自该文件，便于机器汇总。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\qa\Invoke-LaneScript.ps1 `
        -Round 01 -Lane api -Script verify-api.mjs
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Round,
    [Parameter(Mandatory = $true)][string]$Lane,
    [Parameter(Mandatory = $true)][string]$Script,
    [string]$Name = '',
    [string]$WorkDir = '',
    [ValidateSet('node', 'ps1')][string]$Kind = 'node',
    [int]$TimeoutSeconds = 900,
    [string[]]$ExtraArgs = @()
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$laneRoot = Join-Path $repoRoot "tmp\qa-harness\$Round\$Lane"
$laneFile = Join-Path $laneRoot 'lane.json'
if (-not (Test-Path -LiteralPath $laneFile)) { throw "泳道不存在：$laneFile" }
$cfg = Get-Content -LiteralPath $laneFile -Raw -Encoding UTF8 | ConvertFrom-Json

if ([string]::IsNullOrWhiteSpace($Name)) { $Name = [System.IO.Path]::GetFileNameWithoutExtension($Script) }
if ([string]::IsNullOrWhiteSpace($WorkDir)) { $WorkDir = $cfg.laneRoot }

# 脚本路径：绝对路径直接用；相对路径先试泳道根，再试仓库根
$scriptPath = $Script
if (-not [System.IO.Path]::IsPathRooted($scriptPath)) {
    $cand1 = Join-Path $cfg.laneRoot $scriptPath
    $cand2 = Join-Path $repoRoot $scriptPath
    if (Test-Path -LiteralPath $cand1) { $scriptPath = $cand1 }
    elseif (Test-Path -LiteralPath $cand2) { $scriptPath = $cand2 }
    else { throw "找不到脚本：$Script" }
}

$env:C5_BASE_URL = $cfg.baseUrl
# 兼容既有脚本使用的 BASE 变量名（verify-quiz-full / verify-quiz-integration 读的是它）
$env:BASE = $cfg.baseUrl
$env:C5_DATA_DIR = $cfg.dataDir
$env:C5_CONTENT_DIR = $cfg.contentDir
$env:PORT = [string]$cfg.port
# 泳道脚本上下文：让脚本在「仓库内直跑」与「工位内被调用」两种位置下都能定位到仓库根/工位/证据目录
$env:C5_REPO_ROOT = $repoRoot
$env:C5_LANE_ROOT = $cfg.laneRoot
$env:C5_EVIDENCE_DIR = $cfg.evidenceDir
$env:C5_ROUND = $Round
$env:C5_LANE = $Lane

$so = Join-Path $cfg.evidenceDir "$Name.out.log"
$se = Join-Path $cfg.evidenceDir "$Name.err.log"

# ps1 走一层包装：强制 UTF-8 控制台编码，避免 PS 5.1 把重定向输出按 ANSI(GBK) 写盘
$target = $scriptPath
if ($Kind -eq 'ps1') {
    $wrapper = Join-Path $cfg.evidenceDir ".run-$Name.ps1"
    $wrapperBody = @(
        '$ErrorActionPreference = ''Continue''',
        'try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }',
        '$OutputEncoding = [System.Text.Encoding]::UTF8',
        ('& ''' + ($scriptPath -replace "'", "''") + ''' @args'),
        'exit $LASTEXITCODE'
    ) -join "`r`n"
    [System.IO.File]::WriteAllText($wrapper, $wrapperBody, (New-Object System.Text.UTF8Encoding($true)))
    $target = $wrapper
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $target + '"')) + $ExtraArgs
} else {
    $argList = @('"' + $scriptPath + '"') + $ExtraArgs
}
$exe = if ($Kind -eq 'ps1') { 'powershell' } else { 'node' }

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$p = Start-Process $exe -ArgumentList $argList -WorkingDirectory $WorkDir -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput $so -RedirectStandardError $se
# ⚠ **必须先取一次 Handle**：`Start-Process -PassThru` 返回的 Process 对象若未显式持有句柄，
#   进程退出后 `ExitCode` 会是 **$null**。
#   后果：`$p.ExitCode` 为 null ⇒ 台账里 exitCode 记成 null（JSON 里就是 `null`），
#   汇总与判红都失去依据（round-04 formal 泳道实测：verify-compile-parity 跑完却记成 exit=-1、
#   汇总行缺失 —— 看起来像「被中断」，实际是退出码取不到）。
#   与 run-regression.ps1 的 Invoke-Native 是**同一个 bug**，两处必须同步修。
$null = $p.Handle
try {
    $p | Wait-Process -Timeout $TimeoutSeconds -ErrorAction SilentlyContinue
} finally {
    $sw.Stop()
}
$timedOut = -not $p.HasExited
if ($timedOut) {
    # 超时强杀必须**连子孙进程树一起**（taskkill /T）：泳道脚本会 spawn 降级实例 / lake / lean
    # 等子进程，只杀直接子进程会留下一整窝孤儿（继续占端口、吃数 GB 内存，
    # 且事后被当成「别的泳道残留」误杀，殃及在跑实例 —— round-04 formal 事故的肇因之一）。
    try {
        $null = Start-Process -FilePath 'taskkill' -ArgumentList @('/PID', [string]$p.Id, '/T', '/F') -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
    } catch {
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue   # taskkill 不可用时退回只杀直接子进程
    }
    Start-Sleep -Milliseconds 300
}

$exitCode = if ($timedOut) { -1 } else { $p.ExitCode }
# 退出码仍取不到（句柄未缓存/进程已消失）⇒ 明确记成 -1（异常），
# 绝不写成 0（会被误判为「通过」= 假绿），也不留 null（台账失去判据）。
if (-not $timedOut -and $null -eq $exitCode) {
    try { $p.WaitForExit(); $exitCode = $p.ExitCode } catch { }
    if ($null -eq $exitCode) { $exitCode = -1 }
}
# 注意：Get-Content -Raw 对空文件返回 $null（PS 5.1），必须转成字符串，
# 否则后续 [regex]::Match($stdout, ...) 会抛 ArgumentNullException，掩盖真实退出码。
$stdout = if (Test-Path -LiteralPath $so) { [string](Get-Content -LiteralPath $so -Raw -Encoding UTF8) } else { '' }
$stderr = if (Test-Path -LiteralPath $se) { [string](Get-Content -LiteralPath $se -Raw -Encoding UTF8) } else { '' }

# ---- 断言计数：优先采用脚本自报的汇总行（权威），否则才用行首匹配 ----
# 原因：部分脚本会把被测子进程/检查器的输出原样打印出来，其中的 "FAIL xxx" 是
# "对故意构造的脏样本的检查结果"，不是本脚本的断言失败。按行首匹配会误判。
$summaryPatterns = @(
    '(?m)^\s*[\[\(]?[^\r\n]{0,24}?结果[：:]\s*PASS\s*(\d+)\s*/\s*FAIL\s*(\d+)',
    '(?m)^\s*(\d+)\s+passed,\s*(\d+)\s+failed',
    '(?m)^\s*PASS\s*(\d+)\s*/\s*FAIL\s*(\d+)\s*$',
    '(?m)^\s*通过\s*(\d+)\s*[，,]\s*失败\s*(\d+)',
    # 兜底：不锚定行首，容忍日志被写成 ANSI(GBK) 导致中文前缀乱码
    'PASS\s*(\d+)\s*/\s*FAIL\s*(\d+)'
)
$authoritative = $null
foreach ($pat in $summaryPatterns) {
    $mm = [regex]::Match($stdout, $pat)
    if ($mm.Success) {
        $authoritative = @{ passed = [int]$mm.Groups[1].Value; failed = [int]$mm.Groups[2].Value; text = $mm.Value.Trim() }
        break
    }
}

# 行首匹配（仅在无权威汇总时使用），并剔除汇总行本身
$stripped = $stdout
foreach ($pat in $summaryPatterns) { $stripped = [regex]::Replace($stripped, $pat, '') }
$passedMatches = @([regex]::Matches($stripped, '(?m)^\s*(PASS|通过)\s+\S+') | ForEach-Object { $_.Value.Trim() })
$failedMatches = @([regex]::Matches($stripped, '(?m)^\s*(FAIL|失败)\s+\S+') | ForEach-Object { $_.Value.Trim() })

if ($authoritative) {
    $passedCount = $authoritative.passed
    $failedCount = $authoritative.failed
    $failedList = $failedMatches
    $passedList = @()
} else {
    $passedCount = $passedMatches.Count
    $failedCount = $failedMatches.Count
    $failedList = $failedMatches
    $passedList = $passedMatches
}

$record = [ordered]@{
    round        = $Round
    lane         = $Lane
    name         = $Name
    script       = $Script
    exitCode     = $exitCode
    timedOut     = $timedOut
    durationMs   = [int]$sw.ElapsedMilliseconds
    stdoutFile   = $so
    stderrFile   = $se
    assertSource = if ($authoritative) { 'summary' } else { 'prefix' }
    passedCount  = $passedCount
    failedCount  = $failedCount
    failedAssertions = @($failedList)
    passedAssertions = @($passedList)
    summaryTail  = (($stdout -split "`r?`n") | Where-Object { $_ -match 'passed|failed|PASS\s+\d+|FAIL\s+\d+|结果' } | Select-Object -Last 3) -join ' | '
}
$jsonPath = Join-Path $cfg.evidenceDir 'results.jsonl'
$line = ($record | ConvertTo-Json -Depth 6 -Compress)
[System.IO.File]::AppendAllText($jsonPath, $line + "`n", (New-Object System.Text.UTF8Encoding($false)))

Write-Output ("[Invoke-LaneScript] lane={0} name={1} exit={2} timedOut={3} {4}ms" -f $Lane, $Name, $exitCode, $timedOut, $record.durationMs)
if ($record.summaryTail) { Write-Output ("    摘要：{0}" -f $record.summaryTail) }
if ($exitCode -ne 0) {
    Write-Output '    --- stdout 尾 12 行 ---'
    (($stdout -split "`r?`n") | Where-Object { $_ -ne '' } | Select-Object -Last 12) | ForEach-Object { Write-Output "    $_" }
    if ($stderr) {
        Write-Output '    --- stderr 尾 8 行 ---'
        (($stderr -split "`r?`n") | Where-Object { $_ -ne '' } | Select-Object -Last 8) | ForEach-Object { Write-Output "    $_" }
    }
}
if ($timedOut) { exit 1 }
exit $exitCode
