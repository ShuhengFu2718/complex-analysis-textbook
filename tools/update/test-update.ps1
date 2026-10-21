# test-update.ps1 —— 更新链路验收（数据零丢失 / 幂等 / 回退）
#
# 覆盖：
#   ① 从旧版本安装目录更新到新版本（版本、能力、副本）
#   ② 数据零丢失（更新前后逐文件摘要一致）
#   ③ 幂等（同版本重复更新不产生重复数据、不重建副本）
#   ④ 失败回退（构造自检不通过的包，验证自动恢复与数据不变）
#
# 用法：powershell -File tools\update\test-update.ps1 [-Package <zip>] [-Checksums <清单>] [-SourceInstall <目录>]

param(
    [string]$Package = '',
    [string]$Checksums = '',
    [string]$SourceInstall = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$appRoot = Join-Path $repoRoot 'Channal_5_Windows'

if ([string]::IsNullOrWhiteSpace($Package)) { $Package = Join-Path $repoRoot 'build\Channel5-Local-v1.6.0.zip' }
if ([string]::IsNullOrWhiteSpace($Checksums)) { $Checksums = Join-Path $repoRoot 'build\checksums.sha256' }
if ([string]::IsNullOrWhiteSpace($SourceInstall)) {
    # 优先使用当前可移植发行目录（模拟"上一版本可正常在仓库外运行"的真实场景）
    $stageCandidate = Join-Path $repoRoot 'build\stage'
    $SourceInstall = if (Test-Path -LiteralPath (Join-Path $stageCandidate 'server\index.js')) { $stageCandidate } else { Join-Path $repoRoot 'Channel5-Local' }
}

$Package = [System.IO.Path]::GetFullPath($Package)
$Checksums = [System.IO.Path]::GetFullPath($Checksums)
$SourceInstall = [System.IO.Path]::GetFullPath($SourceInstall)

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
    $files = Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction SilentlyContinue
    foreach ($f in $files) {
        $rel = $f.FullName.Substring($Root.TrimEnd('\', '/').Length).Replace('\', '/').TrimStart('/')
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $stream = [System.IO.File]::OpenRead($f.FullName)
        try { $hash = $sha.ComputeHash($stream) } finally { $stream.Dispose(); $sha.Dispose() }
        $map[$rel] = [pscustomobject]@{ Size = $f.Length; Sha = ([System.BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant() }
    }
    return $map
}

function Compare-Fingerprint {
    param($Before, $After)
    $problems = @()
    foreach ($k in $Before.Keys) {
        if (-not $After.ContainsKey($k)) { $problems += ('缺失 ' + $k); continue }
        if ($Before[$k].Sha -ne $After[$k].Sha) { $problems += ('变更 ' + $k) }
    }
    foreach ($k in $After.Keys) {
        if (-not $Before.ContainsKey($k)) { $problems += ('新增 ' + $k) }
    }
    return $problems
}

$work = Join-Path $env:LOCALAPPDATA 'c5-e2e'
$install = Join-Path $work 'Channel5-Local'

try {
    Write-Host ('[e2e] 包：' + $Package)
    Write-Host ('[e2e] 安装目录：' + $install)

    # ---------------- 准备旧版本安装目录 ----------------
    Write-Host '① 准备旧版本安装目录（含真实学习记录）'
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    Copy-Item -LiteralPath $SourceInstall -Destination $install -Recurse -Force
    # 模拟旧版本：写入版本号文件
    [System.IO.File]::WriteAllText((Join-Path $install 'VERSION'), "1.5.0`n", (New-Object System.Text.UTF8Encoding $false))
    # 若源目录不含学习记录，则复制真实学习记录，用于验证数据零丢失
    $realData = Join-Path $repoRoot 'Channel5-Local\server\data'
    $targetData = Join-Path $install 'server\data'
    if (-not (Test-Path -LiteralPath $targetData) -and (Test-Path -LiteralPath $realData)) {
        Copy-Item -LiteralPath $realData -Destination $targetData -Recurse -Force
    }

    $dataDir = Join-Path $install 'server\data'
    $beforeData = Get-DataFingerprint -Root $dataDir
    Check '旧版本含学习记录' ($beforeData.Count -gt 0) ($beforeData.Count.ToString() + ' 个文件')
    Check '旧版本版本号为 1.5.0' ((([System.IO.File]::ReadAllText((Join-Path $install 'VERSION'), [System.Text.Encoding]::UTF8)).Trim()) -eq '1.5.0')

    # ---------------- 更新 ----------------
    Write-Host '② 执行更新'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'apply-update.ps1') `
        -Package $Package -Checksums $Checksums -InstallDir $install
    $updateCode = $LASTEXITCODE
    Check '更新退出码为 0' ($updateCode -eq 0) ('退出码 ' + $updateCode)

    $newVersion = ([System.IO.File]::ReadAllText((Join-Path $install 'VERSION'), [System.Text.Encoding]::UTF8)).Trim()
    Check '版本已更新到 1.6.0' ($newVersion -eq '1.6.0') $newVersion

    # ---------------- 数据零丢失 ----------------
    Write-Host '③ 数据零丢失复核'
    $afterData = Get-DataFingerprint -Root $dataDir
    $diff = Compare-Fingerprint -Before $beforeData -After $afterData
    Check '学习记录逐文件一致' ($diff.Count -eq 0) (($diff | Select-Object -First 5) -join '；')

    $backup = $install.TrimEnd('\', '/') + '.prev'
    Check '上一版本副本存在' (Test-Path -LiteralPath $backup)
    Check '副本带完成标记' (Test-Path -LiteralPath (Join-Path $backup '.backup-complete'))
    Check '副本为旧版本' ((([System.IO.File]::ReadAllText((Join-Path $backup 'VERSION'), [System.Text.Encoding]::UTF8)).Trim()) -eq '1.5.0')
    Check '副本不含学习记录' (-not (Test-Path -LiteralPath (Join-Path $backup 'server\data')))

    $logPath = Join-Path $install '.update-state\update-log.jsonl'
    Check '更新记录已追加' (Test-Path -LiteralPath $logPath)
    if (Test-Path -LiteralPath $logPath) {
        $last = (Get-Content -LiteralPath $logPath -Encoding UTF8 | Select-Object -Last 1) | ConvertFrom-Json
        Check '记录结果为成功' ($last.result -eq 'success') $last.result
        Check '记录数据复核一致' ($last.dataRecheck -eq 'consistent') $last.dataRecheck
        Check '记录来源版本为 1.5.0' ($last.fromVersion -eq '1.5.0') $last.fromVersion
        Check '记录非重复更新' ($last.repeat -eq $false)
    }

    # ---------------- 幂等 ----------------
    Write-Host '④ 幂等：重复更新同一包'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'apply-update.ps1') `
        -Package $Package -Checksums $Checksums -InstallDir $install
    Check '重复更新退出码为 0' ($LASTEXITCODE -eq 0)

    $afterRepeat = Get-DataFingerprint -Root $dataDir
    $repeatDiff = Compare-Fingerprint -Before $beforeData -After $afterRepeat
    Check '重复更新后学习记录仍一致' ($repeatDiff.Count -eq 0) (($repeatDiff | Select-Object -First 5) -join '；')

    $lastRepeat = (Get-Content -LiteralPath $logPath -Encoding UTF8 | Select-Object -Last 1) | ConvertFrom-Json
    Check '重复更新记录标记 repeat=true' ($lastRepeat.repeat -eq $true)
    $prevCount = (Get-ChildItem -LiteralPath $work -Directory -Filter '*.prev' | Measure-Object).Count
    Check '上一版本副本仍只有一份' ($prevCount -eq 1) ($prevCount.ToString())

    # ---------------- 失败回退 ----------------
    Write-Host '⑤ 失败回退：构造内容不达标但清单自洽的包'
    $brokenDir = Join-Path $env:TEMP ('c5-broken-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
    New-Item -ItemType Directory -Force -Path $brokenDir | Out-Null
    try {
        [System.IO.Compression.ZipFile]::ExtractToDirectory($Package, $brokenDir)
        # 删除一个教材单元正文，使内容核验失败
        $unitsDir = Join-Path $brokenDir 'Channal_3_Content\01_教材正文\_units\ch03'
        $victim = Get-ChildItem -LiteralPath $unitsDir -Filter '*.qmd' | Select-Object -First 1
        if ($null -ne $victim) { Remove-Item -LiteralPath $victim.FullName -Force }
        # 提升版本号，确保走"非重复更新"路径并重建上一版本副本
        [System.IO.File]::WriteAllText((Join-Path $brokenDir 'VERSION'), "1.7.0`n", (New-Object System.Text.UTF8Encoding $false))

        $brokenZip = Join-Path $work 'broken.zip'
        [System.IO.Compression.ZipFile]::CreateFromDirectory($brokenDir, $brokenZip)
        $brokenManifest = Join-Path $work 'broken.sha256'
        & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'checksums.ps1') `
            -Action Generate -Target $brokenZip -Manifest $brokenManifest | Out-Null

        $beforeRollback = Get-DataFingerprint -Root $dataDir
        & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'apply-update.ps1') `
            -Package $brokenZip -Checksums $brokenManifest -InstallDir $install
        $rollbackCode = $LASTEXITCODE

        Check '自检失败时更新返回非零' ($rollbackCode -ne 0) ('退出码 ' + $rollbackCode)
        $rolledVersion = ([System.IO.File]::ReadAllText((Join-Path $install 'VERSION'), [System.Text.Encoding]::UTF8)).Trim()
        Check '已回退到更新前版本' ($rolledVersion -eq '1.6.0') $rolledVersion

        $afterRollback = Get-DataFingerprint -Root $dataDir
        $rollbackDiff = Compare-Fingerprint -Before $beforeRollback -After $afterRollback
        Check '回退后学习记录一致' ($rollbackDiff.Count -eq 0) (($rollbackDiff | Select-Object -First 5) -join '；')

        $lastRollback = (Get-Content -LiteralPath $logPath -Encoding UTF8 | Select-Object -Last 1) | ConvertFrom-Json
        Check '回退记录为 rolled-back' ($lastRollback.result -eq 'rolled-back') $lastRollback.result
    } finally {
        Remove-Item -LiteralPath $brokenDir -Recurse -Force -ErrorAction SilentlyContinue
    }
} finally {
    # 保留现场供排查；如需清理请手工删除 %LOCALAPPDATA%\c5-e2e
}

Write-Host ''
Write-Host ('[e2e] 结果：PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0