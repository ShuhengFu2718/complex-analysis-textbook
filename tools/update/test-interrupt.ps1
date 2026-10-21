# test-interrupt.ps1 —— 中断恢复演练
#
# 场景：更新过程中强制终止进程，随后重跑同一包，验证：
#   ① 重跑能够完成更新（到达确定状态）
#   ② 学习记录逐文件一致
#   ③ 不残留半更新临时文件
#
# 用法：powershell -File tools\update\test-interrupt.ps1 [-Package <zip>] [-Checksums <清单>] [-DelaySeconds 8]

param(
    [string]$Package = '',
    [string]$Checksums = '',
    [int]$DelaySeconds = 8
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if ([string]::IsNullOrWhiteSpace($Package)) { $Package = Join-Path $repoRoot 'build\Channel5-Local-v1.6.0.zip' }
if ([string]::IsNullOrWhiteSpace($Checksums)) { $Checksums = Join-Path $repoRoot 'build\checksums.sha256' }

$Package = [System.IO.Path]::GetFullPath($Package)
$Checksums = [System.IO.Path]::GetFullPath($Checksums)

$pass = 0
$fail = 0
function Check {
    param([string]$Name, [bool]$Cond, [string]$Extra = '')
    if ($Cond) { $script:pass++; Write-Host ('  PASS ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
    else { $script:fail++; Write-Host ('  FAIL ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
}

function Get-DataFingerprint {
    param([string]$Root)
    $map = @{}
    if (-not (Test-Path -LiteralPath $Root)) { return $map }
    foreach ($f in (Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction SilentlyContinue)) {
        $rel = $f.FullName.Substring($Root.TrimEnd('\', '/').Length).Replace('\', '/').TrimStart('/')
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $stream = [System.IO.File]::OpenRead($f.FullName)
        try { $hash = $sha.ComputeHash($stream) } finally { $stream.Dispose(); $sha.Dispose() }
        $map[$rel] = ([System.BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant()
    }
    return $map
}

$work = Join-Path $env:LOCALAPPDATA 'c5-interrupt'
$install = Join-Path $work 'Channel5-Local'
$source = Join-Path $repoRoot 'build\stage'
if (-not (Test-Path -LiteralPath (Join-Path $source 'server\index.js'))) { $source = Join-Path $repoRoot 'Channel5-Local' }

try {
    Write-Host '① 准备旧版本安装目录'
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    Copy-Item -LiteralPath $source -Destination $install -Recurse -Force
    [System.IO.File]::WriteAllText((Join-Path $install 'VERSION'), "1.5.0`n", (New-Object System.Text.UTF8Encoding $false))
    $realData = Join-Path $repoRoot 'Channel5-Local\server\data'
    $targetData = Join-Path $install 'server\data'
    if (-not (Test-Path -LiteralPath $targetData) -and (Test-Path -LiteralPath $realData)) {
        Copy-Item -LiteralPath $realData -Destination $targetData -Recurse -Force
    }
    $before = Get-DataFingerprint -Root $targetData
    Check '旧版本含学习记录' ($before.Count -gt 0) ($before.Count.ToString() + ' 个文件')

    Write-Host ('② 启动更新并在 ' + $DelaySeconds + ' 秒后强制终止')
    $applyScript = Join-Path $PSScriptRoot 'apply-update.ps1'
    $interruptOut = Join-Path $work 'interrupt.out.log'
    $interruptErr = Join-Path $work 'interrupt.err.log'
    # 路径可能含空格，显式加引号后再交给子进程
    $argList = @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $applyScript + '"'),
        '-Package', ('"' + $Package + '"'), '-Checksums', ('"' + $Checksums + '"'),
        '-InstallDir', ('"' + $install + '"'), '-SkipSelfCheck'
    )
    $proc = Start-Process -FilePath 'powershell' -ArgumentList $argList `
        -PassThru -WindowStyle Hidden -RedirectStandardOutput $interruptOut -RedirectStandardError $interruptErr
    Start-Sleep -Seconds $DelaySeconds
    $terminated = $false
    if (-not $proc.HasExited) {
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        $terminated = $true
    } else {
        Write-Host ('      提示：子进程在 ' + $DelaySeconds + ' 秒内已结束（日志见 ' + $interruptOut + '）')
    }
    Check '已在更新过程中强制终止' $terminated
    Start-Sleep -Seconds 1

    Write-Host '③ 重跑同一包'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $applyScript `
        -Package $Package -Checksums $Checksums -InstallDir $install -SkipSelfCheck
    $code = $LASTEXITCODE
    Check '重跑后完成更新' ($code -eq 0) ('退出码 ' + $code)

    $version = ([System.IO.File]::ReadAllText((Join-Path $install 'VERSION'), [System.Text.Encoding]::UTF8)).Trim()
    Check '版本为目标版本' ($version -eq '1.6.0') $version

    Write-Host '④ 数据与残留检查'
    $after = Get-DataFingerprint -Root $targetData
    $diff = @()
    foreach ($k in $before.Keys) {
        if (-not $after.ContainsKey($k)) { $diff += ('缺失 ' + $k) }
        elseif ($before[$k] -ne $after[$k]) { $diff += ('变更 ' + $k) }
    }
    foreach ($k in $after.Keys) { if (-not $before.ContainsKey($k)) { $diff += ('新增 ' + $k) } }
    Check '学习记录逐文件一致' ($diff.Count -eq 0) (($diff | Select-Object -First 5) -join '；')

    $tmpFiles = Get-ChildItem -LiteralPath $install -Recurse -File -Filter '*.c5tmp' -ErrorAction SilentlyContinue
    Check '无半更新临时文件' (($tmpFiles | Measure-Object).Count -eq 0) (($tmpFiles | Select-Object -First 3).Name -join ',')

    $journalPath = Join-Path $install '.update-state\journal.json'
    Check '阶段记录存在' (Test-Path -LiteralPath $journalPath)
    if (Test-Path -LiteralPath $journalPath) {
        $journal = Get-Content -LiteralPath $journalPath -Raw -Encoding UTF8 | ConvertFrom-Json
        Check '阶段为已提交' ($journal.phase -eq 'committed') $journal.phase
    }

    $logPath = Join-Path $install '.update-state\update-log.jsonl'
    Check '更新记录已追加' (Test-Path -LiteralPath $logPath)
} finally {
    # 保留现场供排查
}

Write-Host ''
Write-Host ('[interrupt] 结果：PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0