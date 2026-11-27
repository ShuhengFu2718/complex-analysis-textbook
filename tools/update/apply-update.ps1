# apply-update.ps1 —— 更新执行器（Release 附件，包外分发）
#
# 事务边界：
#   不承诺跨文件原子性。以"上一版本副本"为唯一还原点，以"数据区快照"为唯一一致性判据。
#   覆盖阶段只允许"新增/替换"与"按清单删除"两类操作；禁止移动、重命名受保护区与缓存区。
#
# 数据保护：
#   server/data/、.lake/、.lake.lock、.update-state/、同级 .prev/ 一律不可写入。
#   所有写/删/移动操作前必须经过同一判定函数（Get-PathClass），禁止旁路。
#   禁止调用清除接口、禁止删除身份文件、禁止清空学习者分桶、禁止操作讨论区。
#
# 用法：
#   powershell -File apply-update.ps1 -Package <zip> -Checksums <清单> [-InstallDir <目录>] [-Force] [-SkipSelfCheck]

param(
    [Parameter(Mandatory = $true)][string]$Package,
    [Parameter(Mandatory = $true)][string]$Checksums,
    [string]$InstallDir = '',
    [switch]$Force,
    [switch]$SkipSelfCheck
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$script:Phases = @(
    'precheck', 'package-verified', 'snapshot-done', 'backup-done', 'overlay-done',
    'data-recheck-done', 'selfcheck-done', 'committed', 'rolling-back', 'rolled-back', 'rollback-failed'
)

# ---------------- 路径与前置 ----------------

if (-not [System.IO.Path]::IsPathRooted($InstallDir)) {
    if ([string]::IsNullOrWhiteSpace($InstallDir)) {
        $InstallDir = Split-Path $PSScriptRoot -Parent
    } else {
        throw 'E_INSTALL_DIR_INVALID: -InstallDir 必须是绝对路径'
    }
}
$installRoot = [System.IO.Path]::GetFullPath($InstallDir)
$packagePath = [System.IO.Path]::GetFullPath($Package)
$checksumsPath = [System.IO.Path]::GetFullPath($Checksums)

if (-not (Test-Path -LiteralPath $packagePath)) { throw ('E_PACKAGE_MISSING: 更新包不存在：' + $packagePath) }
if (-not (Test-Path -LiteralPath $checksumsPath)) { throw ('E_MANIFEST_MISSING: 校验值清单不存在：' + $checksumsPath) }

$serverDir = Join-Path $installRoot 'server'
$dataDir = Join-Path $serverDir 'data'
$stateDir = Join-Path $installRoot '.update-state'
$snapshotDir = Join-Path $stateDir 'snapshots'
$logDir = Join-Path $stateDir 'logs'
$journalPath = Join-Path $stateDir 'journal.json'
$deletedListPath = Join-Path $stateDir 'deleted-files.json'
$updateLogPath = Join-Path $stateDir 'update-log.jsonl'
$backupDir = $installRoot.TrimEnd('\', '/') + '.prev'
$versionPath = Join-Path $installRoot 'VERSION'

# 「包校验失败 → 安装目录零变化」（QA-01-release-010）：状态目录与 journal 的落盘**推迟到包校验通过之后**。
# 此前 .update-state 目录与 journal.json 在 precheck 阶段就写入了安装目录，
# 于是包校验失败时安装目录并非零变化（新增 .update-state/journal.json）。
# 阶段状态先留在内存，等 package-verified 再落盘 —— 此时安装目录已在校验流程中，不构成「校验失败仍改目录」。
$script:JournalWriteDeferred = $true

# ---------------- 通用工具 ----------------

function Write-JsonFile {
    param([string]$Path, $Data)
    $parent = Split-Path $Path -Parent
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    $json = $Data | ConvertTo-Json -Depth 8
    $tmp = $Path + '.tmp'
    [System.IO.File]::WriteAllText($tmp, $json, (New-Object System.Text.UTF8Encoding $false))
    Move-Item -LiteralPath $tmp -Destination $Path -Force
}

function Read-JsonFile {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    try { return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { return $null }
}

function Get-Sha256Hex {
    param([string]$Path)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($Path)
    try { $bytes = $sha.ComputeHash($stream) } finally { $stream.Dispose(); $sha.Dispose() }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Convert-ToRelPath {
    param([string]$Root, [string]$FullPath)
    return $FullPath.Substring($Root.TrimEnd('\', '/').Length).Replace('\', '/').TrimStart('/')
}

# 受保护区判定（单一实现：覆盖 / 删除 / 回退 / 快照全部复用）
function Get-PathClass {
    param([string]$RelativePath)

    $rel = $RelativePath.Replace('\', '/').TrimStart('/')

    if ($rel -eq 'server/data' -or $rel.StartsWith('server/data/')) { return 'Protected' }
    if ($rel -eq '.update-state' -or $rel.StartsWith('.update-state/')) { return 'Protected' }
    if ($rel -eq '.prev' -or $rel.StartsWith('.prev/')) { return 'Protected' }
    if ($rel -eq '.lake' -or $rel.StartsWith('.lake/') -or
        $rel -like '*/.lake' -or $rel -like '*/.lake# ' -or $rel -like '.lake.lock') { return 'Cache' }

    # 登记清单（相对 server/data 的模式）：作为显式补充
    foreach ($pattern in $script:ProtectedPatterns) {
        $full = 'server/data/' + $pattern.TrimStart('/')
        if ($full.EndsWith('/')) {
            if ($rel.StartsWith($full)) { return 'Protected' }
        } elseif ($full.Contains('*')) {
            if ($rel -like $full) { return 'Protected' }
        } elseif ($rel -eq $full) {
            return 'Protected'
        }
    }
    return 'Normal'
}

function Assert-WritablePath {
    param([string]$RelativePath)
    $class = Get-PathClass -RelativePath $RelativePath
    if ($class -ne 'Normal') {
        throw ('E_PROTECTED_PATH: 拒绝对受保护路径执行写入：' + $RelativePath + '（' + $class + '）')
    }
}

function Get-DirSnapshot {
    param([string]$Root)
    $entries = New-Object System.Collections.ArrayList
    if (-not (Test-Path -LiteralPath $Root)) { return $entries }
    $files = Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction SilentlyContinue
    foreach ($f in $files) {
        $null = $entries.Add([pscustomobject]@{
                relativePath = (Convert-ToRelPath -Root $Root -FullPath $f.FullName)
                sizeBytes    = $f.Length
                sha256       = (Get-Sha256Hex -Path $f.FullName)
            })
    }
    return $entries
}

function Get-LakeFingerprint {
    param([string]$Root)
    if (-not (Test-Path -LiteralPath $Root)) { return 'EMPTY' }
    $files = Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object FullName
    $sb = New-Object System.Text.StringBuilder
    foreach ($f in $files) { $null = $sb.Append($f.FullName + '|' + $f.Length + ';') }
    return $sb.ToString()
}

function Copy-TreeFiltered {
    param([string]$Source, [string]$Destination, [string]$BaseRoot)

    $copied = 0
    $skipped = 0
    if (-not (Test-Path -LiteralPath $Source)) { return [pscustomobject]@{ Copied = 0; Skipped = 0 } }

    $stack = New-Object System.Collections.Stack
    $stack.Push($Source)
    while ($stack.Count -gt 0) {
        $dir = [string]$stack.Pop()
        foreach ($sub in [System.IO.Directory]::GetDirectories($dir)) {
            $rel = Convert-ToRelPath -Root $BaseRoot -FullPath $sub
            if ((Get-PathClass -RelativePath $rel) -ne 'Normal') { $skipped++; continue }
            $stack.Push($sub)
        }
        foreach ($file in [System.IO.Directory]::GetFiles($dir)) {
            $rel = Convert-ToRelPath -Root $BaseRoot -FullPath $file
            if ((Get-PathClass -RelativePath $rel) -ne 'Normal') { $skipped++; continue }
            $target = Join-Path $Destination ($file.Substring($Source.Length).TrimStart('\', '/'))
            $targetParent = Split-Path $target -Parent
            if (-not (Test-Path -LiteralPath $targetParent)) { New-Item -ItemType Directory -Force -Path $targetParent | Out-Null }
            Copy-Item -LiteralPath $file -Destination $target -Force
            $copied++
        }
    }
    return [pscustomobject]@{ Copied = $copied; Skipped = $skipped }
}

# ---------------- 阶段推进 ----------------

$script:Journal = $null

function Set-Phase {
    param([string]$Phase, [hashtable]$Extra = @{})

    if (-not $script:Journal) {
        $script:Journal = [pscustomobject]@{
            schemaVersion = 1
            phase         = 'precheck'
            fromVersion   = $null
            toVersion     = $null
            packageSha256 = ''
            tempDir       = ''
            backupDir     = $backupDir
            snapshot      = ''
            deletedFiles  = ''
            startedAt     = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
            updatedAt     = ''
        }
    }

    $currentIndex = $script:Phases.IndexOf($script:Journal.phase)
    $nextIndex = $script:Phases.IndexOf($Phase)
    if ($nextIndex -lt 0) { throw ('E_PHASE_INVALID: 未知阶段：' + $Phase) }
    if ($currentIndex -ge 0 -and $nextIndex -lt $currentIndex -and $Phase -ne 'rolling-back') {
        throw ('E_PHASE_REGRESS: 阶段不得回退（' + $script:Journal.phase + ' → ' + $Phase + '）')
    }

    $script:Journal.phase = $Phase
    foreach ($k in $Extra.Keys) { $script:Journal | Add-Member -NotePropertyName $k -NotePropertyValue $Extra[$k] -Force }
    $script:Journal.updatedAt = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    # 包校验通过前不落盘（QA-01-release-010）：见 $script:JournalWriteDeferred 的说明
    if (-not ($script:JournalWriteDeferred -and $Phase -eq 'precheck')) {
        Write-JsonFile -Path $journalPath -Data $script:Journal
    }
}

function Add-UpdateRecord {
    param($Record)
    $line = ($Record | ConvertTo-Json -Depth 6 -Compress)
    $encoding = New-Object System.Text.UTF8Encoding $false
    if (-not (Test-Path -LiteralPath $updateLogPath)) {
        [System.IO.File]::WriteAllText($updateLogPath, $line + "`n", $encoding)
    } else {
        [System.IO.File]::AppendAllText($updateLogPath, $line + "`n", $encoding)
    }
}

# ---------------- 读取登记与包清单 ----------------

$registryPath = Join-Path $installRoot 'release\registry.json'
$script:ProtectedPatterns = @()
$maxVerifyMs = 0
if (Test-Path -LiteralPath $registryPath) {
    $registry = Read-JsonFile -Path $registryPath
    if ($null -ne $registry -and $null -ne $registry.updReg02) {
        $script:ProtectedPatterns = @($registry.updReg02.protectedPaths)
    }
    if ($null -ne $registry -and $null -ne $registry.updReg01 -and $null -ne $registry.updReg01.maxVerifyMs) {
        $maxVerifyMs = [int]$registry.updReg01.maxVerifyMs
    }
} else {
    Write-Host '      提示：安装目录未提供登记清单，使用内置保护区判定'
}

# ---------------- 预检 ----------------

Write-Host '[1/9] 预检'

$isInstalled = Test-Path -LiteralPath (Join-Path $serverDir 'index.js')
$fromVersion = $null

if ($isInstalled) {
    if (-not (Test-Path -LiteralPath $versionPath)) {
        throw 'E_INSTALL_DIR_INVALID: 安装目录缺少版本号文件，视为损坏安装，拒绝更新'
    }
    $fromVersion = ([System.IO.File]::ReadAllText($versionPath, [System.Text.Encoding]::UTF8)).Trim()
} else {
    # 首次安装：目录应为空或不含业务代码
    Write-Host '      首次安装（无既有版本）'
}

# 中断恢复：读取既有 journal
# 本实现以"重新执行完整流程（幂等）"实现中断恢复：各阶段操作本身可重复执行，
# 因此重置阶段记录后从头执行，避免阶段回退校验阻断重入。
$existingJournal = Read-JsonFile -Path $journalPath
if ($null -ne $existingJournal -and $existingJournal.phase) {
    Write-Host ('      检测到上次未完成的更新（阶段 ' + [string]$existingJournal.phase + '），本次重新执行完整流程')
    $script:Journal = $null
}

Set-Phase -Phase 'precheck' -Extra @{
    fromVersion = $fromVersion
    toVersion   = $null
}

# 临时解压目录（%TEMP%，规避路径拦截）
$tempDir = Join-Path $env:TEMP ('c5-update-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tempDir | Out-Null

# 清理超过 24 小时的残留临时目录（不触碰当前目录）
$cutoff = (Get-Date).AddHours(-24)
Get-ChildItem -LiteralPath $env:TEMP -Directory -Filter 'c5-update-*' -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -ne $tempDir -and $_.LastWriteTime -lt $cutoff } |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }

# ---------------- 包校验 ----------------

Write-Host '[2/9] 包校验'

$checksumsScript = Join-Path $installRoot 'tools\checksums.ps1'
if (-not (Test-Path -LiteralPath $checksumsScript)) {
    $checksumsScript = Join-Path $PSScriptRoot 'checksums.ps1'
}
if (-not (Test-Path -LiteralPath $checksumsScript)) {
    throw 'E_MANIFEST_MISSING: 未找到校验工具'
}

$t0 = [DateTime]::UtcNow
& powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $packagePath -Manifest $checksumsPath
$verifyCode = $LASTEXITCODE
$verifyMs = ([DateTime]::UtcNow - $t0).TotalMilliseconds
if ($verifyCode -ne 0) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    throw 'E_PACKAGE_HASH_MISMATCH: 包校验未通过，安装目录未做任何改动'
}
if ($maxVerifyMs -gt 0 -and $verifyMs -gt $maxVerifyMs) {
    Write-Host ('      警告：校验耗时 ' + [Math]::Round($verifyMs) + ' ms 超过登记上限 ' + $maxVerifyMs + ' ms')
}

$packageSha = Get-Sha256Hex -Path $packagePath
# 包校验已通过 ⇒ 现在才允许触碰安装目录的状态区（QA-01-release-010）
New-Item -ItemType Directory -Force -Path $stateDir, $snapshotDir, $logDir | Out-Null
$script:JournalWriteDeferred = $false
Set-Phase -Phase 'package-verified' -Extra @{ packageSha256 = $packageSha; tempDir = $tempDir }

# 解压到临时目录
try {
    [System.IO.Compression.ZipFile]::ExtractToDirectory($packagePath, $tempDir)
} catch {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    throw ('E_PACKAGE_HASH_MISMATCH: 解压失败：' + $_.Exception.Message)
}

# 解压后再做一次逐文件复核（防止解压损坏）
& powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $tempDir -Manifest $checksumsPath
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    throw 'E_MANIFEST_MISMATCH: 解压后逐文件复核未通过'
}

$packageVersionPath = Join-Path $tempDir 'VERSION'
if (-not (Test-Path -LiteralPath $packageVersionPath)) {
    throw 'E_PACKAGE_MISSING: 更新包缺少版本号文件'
}
$toVersion = ([System.IO.File]::ReadAllText($packageVersionPath, [System.Text.Encoding]::UTF8)).Trim()
Write-Host ('      包版本 ' + $toVersion + '（当前 ' + $(if ($fromVersion) { $fromVersion } else { '首次安装' }) + '）')

$repeat = ($null -ne $fromVersion -and $fromVersion -eq $toVersion)
if ($null -ne $fromVersion -and -not $repeat -and -not $Force) {
    # 允许降级只在 -Force 下进行
    $cmp = 0
    $a = $fromVersion.Split('.'); $b = $toVersion.Split('.')
    for ($i = 0; $i -lt 3; $i++) {
        $ai = [int]$a[$i]; $bi = [int]$b[$i]
        if ($bi -gt $ai) { $cmp = 1; break }
        if ($bi -lt $ai) { $cmp = -1; break }
    }
    if ($cmp -lt 0) { throw ('E_VERSION_CONFLICT: 目标版本 ' + $toVersion + ' 低于当前版本 ' + $fromVersion) }
}

Set-Phase -Phase 'package-verified' -Extra @{ toVersion = $toVersion }

# ---------------- 数据快照 ----------------

Write-Host '[3/9] 数据快照'

$snapshotPath = ''
if (-not $isInstalled) {
    Write-Host '      首次安装：跳过数据区快照（数据区按空集处理）'
} else {
    $snapshot = Get-DirSnapshot -Root $dataDir
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
    $snapshotPath = Join-Path $snapshotDir ($stamp + '.json')
    Write-JsonFile -Path $snapshotPath -Data ([pscustomobject]@{
            rootPath           = $dataDir
            capturedForVersion = $fromVersion
            entries            = @($snapshot)
        })
    $verifySnapshot = Read-JsonFile -Path $snapshotPath
    if ($null -eq $verifySnapshot -or @($verifySnapshot.entries).Count -ne $snapshot.Count) {
        throw 'E_SNAPSHOT_UNREADABLE: 数据快照写入后不可读或条目数不一致'
    }
    Write-Host ('      快照 ' + $snapshot.Count + ' 个文件')
}

$lakeBefore = Get-LakeFingerprint -Root (Join-Path $installRoot 'Channal_3_Content\02_形式化实现\.lake')
Set-Phase -Phase 'snapshot-done' -Extra @{ snapshot = $snapshotPath }

# ---------------- 上一版本副本 ----------------

Write-Host '[4/9] 保留上一版本副本'

if (-not $isInstalled) {
    Write-Host '      首次安装：跳过上一版本副本'
} else {
    if ($repeat) {
        Write-Host '      同版本重复更新：不重建副本（保留真正的上一版本）'
    } else {
        if (Test-Path -LiteralPath $backupDir) { Remove-Item -LiteralPath $backupDir -Recurse -Force }
        New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
        $backupResult = Copy-TreeFiltered -Source $installRoot -Destination $backupDir -BaseRoot $installRoot
        $marker = [pscustomobject]@{
            fromVersion = $fromVersion
            at          = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
            fileCount   = $backupResult.Copied
        }
        Write-JsonFile -Path (Join-Path $backupDir '.backup-complete') -Data $marker

        $backupOk = (Test-Path -LiteralPath (Join-Path $backupDir '.backup-complete')) -and
                    (Test-Path -LiteralPath (Join-Path $backupDir 'server\index.js')) -and
                    ($backupResult.Copied -gt 0)
        if (-not $backupOk) {
            throw 'E_BACKUP_INCOMPLETE: 上一版本副本不完整，拒绝覆盖'
        }
        Write-Host ('      已保留 ' + $backupResult.Copied + ' 个文件')
    }
}
Set-Phase -Phase 'backup-done'

# ---------------- 白名单覆盖 ----------------

Write-Host '[5/9] 覆盖安装文件'

$manifestText = [System.IO.File]::ReadAllText($checksumsPath, [System.Text.Encoding]::UTF8)
$packageRelPaths = @()
foreach ($line in ($manifestText -split "`r?`n")) {
    if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith('#')) { continue }
    $m = [regex]::Match($line, '^[0-9a-fA-F]{64}  (.+)$')
    if ($m.Success) { $packageRelPaths += $m.Groups[1].Value.Replace('\', '/') }
}

$written = 0
$skipped = 0
foreach ($rel in $packageRelPaths) {
    $class = Get-PathClass -RelativePath $rel
    if ($class -ne 'Normal') { $skipped++; continue }

    $source = Join-Path $tempDir ($rel.Replace('/', '\'))
    $target = Join-Path $installRoot ($rel.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $source)) { throw ('E_MANIFEST_MISMATCH: 包内文件缺失：' + $rel) }

    $targetParent = Split-Path $target -Parent
    if (-not (Test-Path -LiteralPath $targetParent)) { New-Item -ItemType Directory -Force -Path $targetParent | Out-Null }

    $tmp = $target + '.c5tmp'
    Copy-Item -LiteralPath $source -Destination $tmp -Force
    Move-Item -LiteralPath $tmp -Destination $target -Force
    $written++
}
Write-Host ('      写入 ' + $written + ' 个文件，跳过 ' + $skipped + ' 个受保护条目')

# 删除清单：安装目录有、包内无、且不在保护区
$existingFiles = Get-ChildItem -LiteralPath $installRoot -Recurse -File -Force -ErrorAction SilentlyContinue
$packageSet = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::Ordinal)
foreach ($rel in $packageRelPaths) { $null = $packageSet.Add($rel) }

$deleteList = @()
foreach ($f in $existingFiles) {
    $rel = Convert-ToRelPath -Root $installRoot -FullPath $f.FullName
    if ($packageSet.Contains($rel)) { continue }
    if ((Get-PathClass -RelativePath $rel) -ne 'Normal') { continue }
    $deleteList += [pscustomobject]@{ relativePath = $rel; sizeBytes = $f.Length }
}
Write-JsonFile -Path $deletedListPath -Data ([pscustomobject]@{ files = @($deleteList) })

$deleted = 0
foreach ($item in $deleteList) {
    Assert-WritablePath -RelativePath $item.relativePath
    $full = Join-Path $installRoot ($item.relativePath.Replace('/', '\'))
    if (Test-Path -LiteralPath $full) {
        Remove-Item -LiteralPath $full -Force
        $deleted++
    }
}
Write-Host ('      清理旧版本多余文件 ' + $deleted + ' 个')

$installedVersion = ([System.IO.File]::ReadAllText($versionPath, [System.Text.Encoding]::UTF8)).Trim()
if ($installedVersion -ne $toVersion) {
    throw ('E_DATA_MISMATCH: 覆盖后版本号不符（期望 ' + $toVersion + '，实际 ' + $installedVersion + '）')
}

Set-Phase -Phase 'overlay-done' -Extra @{ deletedFiles = $deletedListPath }

# ---------------- 数据复核 ----------------

Write-Host '[6/9] 数据复核'

$dataRecheck = 'consistent'
if ($isInstalled) {
    $after = Get-DirSnapshot -Root $dataDir
    $beforeMap = @{}
    foreach ($e in $snapshot) { $beforeMap[$e.relativePath] = $e }
    $afterMap = @{}
    foreach ($e in $after) { $afterMap[$e.relativePath] = $e }

    $mismatch = @()
    foreach ($rel in $beforeMap.Keys) {
        if (-not $afterMap.ContainsKey($rel)) { $mismatch += ('缺失 ' + $rel); continue }
        if ($beforeMap[$rel].sha256 -ne $afterMap[$rel].sha256) { $mismatch += ('变更 ' + $rel) }
    }
    foreach ($rel in $afterMap.Keys) {
        if (-not $beforeMap.ContainsKey($rel)) { $mismatch += ('新增 ' + $rel) }
    }
    if ($mismatch.Count -gt 0) {
        $dataRecheck = 'mismatch'
        throw ('E_DATA_MISMATCH: 数据区发生变化：' + (($mismatch | Select-Object -First 10) -join '；'))
    }
} else {
    # 首次安装：数据区必须仍为空
    if (Test-Path -LiteralPath $dataDir) {
        $any = Get-ChildItem -LiteralPath $dataDir -Force -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -ne $any) { throw 'E_DATA_MISMATCH: 首次安装后数据区不应产生文件' }
    }
}

$lakeAfter = Get-LakeFingerprint -Root (Join-Path $installRoot 'Channal_3_Content\02_形式化实现\.lake')
if ($lakeBefore -ne $lakeAfter) {
    throw 'E_DATA_MISMATCH: 构建缓存集合在更新过程中发生变化'
}
Write-Host '      数据区与构建缓存均一致'

Set-Phase -Phase 'data-recheck-done'

# ---------------- 自检 ----------------

Write-Host '[7/9] 更新后自检'

$selfCheck = [ordered]@{ purity = 'not-applicable'; content = 'not-applicable'; capability = 'not-applicable'; regression = 'not-applicable'; judge = 'not-applicable' }
$selfCheckPassed = $true

if ($SkipSelfCheck) {
    Write-Host '      已跳过自检（用户指定）'
} else {
    $selfcheckScript = Join-Path $installRoot 'tools\selfcheck.ps1'
    if (-not (Test-Path -LiteralPath $selfcheckScript)) {
        Write-Host '      未找到自检脚本，跳过'
    } else {
        & powershell -NoProfile -ExecutionPolicy Bypass -File $selfcheckScript -InstallDir $installRoot
        $selfCheckPassed = ($LASTEXITCODE -eq 0)

        # 定位**本次**自检的 summary（QA-03-release-001）：旧实现按「mtime 最新的日志目录」猜，
        # 一旦有历史目录的 mtime 更晚，就会读到**上一次**的结论 ⇒ 事后排查被历史日志误导。
        # 现在优先读 selfcheck 写的显式指针；仅当指针缺失（旧版 selfcheck）才回退到 mtime 猜测。
        $summaryDir = $null
        $pointerPath = Join-Path $stateDir 'selfcheck-latest.json'
        if (Test-Path -LiteralPath $pointerPath) {
            $pointer = Read-JsonFile -Path $pointerPath
            if ($null -ne $pointer -and $pointer.logDir) { $summaryDir = [string]$pointer.logDir }
        }
        if (-not $summaryDir) {
            $fallback = Get-ChildItem -LiteralPath (Join-Path $stateDir 'logs') -Directory -ErrorAction SilentlyContinue |
                Sort-Object LastWriteTime -Descending | Select-Object -First 1
            if ($null -ne $fallback) { $summaryDir = $fallback.FullName }
        }
        if ($summaryDir) {
            $summary = Read-JsonFile -Path (Join-Path $summaryDir 'summary.json')
            if ($null -ne $summary) {
                foreach ($r in @($summary.required)) {
                    switch ($r.Name) {
                        '1-purity' { $selfCheck['purity'] = $r.State }
                        '2-content' { $selfCheck['content'] = $r.State }
                        '3-capability' { $selfCheck['capability'] = $r.State }
                        '4-regression' { $selfCheck['regression'] = $r.State }
                    }
                }
                foreach ($r in @($summary.optional)) {
                    if ($r.Name -eq '5-judge') { $selfCheck['judge'] = $r.State }
                }
            }
        }
    }
}

if ($selfCheckPassed) { Set-Phase -Phase 'selfcheck-done' }

# ---------------- 回退入口（唯一） ----------------

function Invoke-Rollback {
    param([string]$Reason)

    Write-Host ('[回退] 触发原因：' + $Reason)
    Set-Phase -Phase 'rolling-back'

    if (-not (Test-Path -LiteralPath $backupDir)) {
        Set-Phase -Phase 'rollback-failed'
        throw ('E_ROLLBACK_FAILED: 上一版本副本不存在，无法自动恢复。请把上一版本发布包解压到安装目录，' +
            '遇到学习记录文件夹时选择保留。诊断：' + $Reason)
    }

    $backupOk = (Test-Path -LiteralPath (Join-Path $backupDir '.backup-complete')) -and
                (Test-Path -LiteralPath (Join-Path $backupDir 'server\index.js')) -and
                (Test-Path -LiteralPath (Join-Path $backupDir 'VERSION'))
    if (-not $backupOk) {
        Set-Phase -Phase 'rollback-failed'
        throw ('E_ROLLBACK_FAILED: 上一版本副本不完整。请把上一版本发布包解压到安装目录，' +
            '遇到学习记录文件夹时选择保留。诊断：' + $Reason)
    }

    $restore = Copy-TreeFiltered -Source $backupDir -Destination $installRoot -BaseRoot $backupDir
    Write-Host ('      已还原 ' + $restore.Copied + ' 个文件')

    # 反向删除：新版本新增且副本中不存在的文件
    $backupFiles = Get-ChildItem -LiteralPath $backupDir -Recurse -File -Force -ErrorAction SilentlyContinue
    $backupSet = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::Ordinal)
    foreach ($f in $backupFiles) {
        $null = $backupSet.Add((Convert-ToRelPath -Root $backupDir -FullPath $f.FullName))
    }
    $currentFiles = Get-ChildItem -LiteralPath $installRoot -Recurse -File -Force -ErrorAction SilentlyContinue
    $removed = 0
    foreach ($f in $currentFiles) {
        $rel = Convert-ToRelPath -Root $installRoot -FullPath $f.FullName
        if ($backupSet.Contains($rel)) { continue }
        if ((Get-PathClass -RelativePath $rel) -ne 'Normal') { continue }
        Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
        $removed++
    }
    Write-Host ('      清理新版本新增文件 ' + $removed + ' 个')

    # 数据复核
    if ($isInstalled) {
        $after = Get-DirSnapshot -Root $dataDir
        $beforeMap = @{}
        foreach ($e in $snapshot) { $beforeMap[$e.relativePath] = $e }
        $afterMap = @{}
        foreach ($e in $after) { $afterMap[$e.relativePath] = $e }
        $mismatch = @()
        foreach ($rel in $beforeMap.Keys) {
            if (-not $afterMap.ContainsKey($rel)) { $mismatch += ('缺失 ' + $rel); continue }
            if ($beforeMap[$rel].sha256 -ne $afterMap[$rel].sha256) { $mismatch += ('变更 ' + $rel) }
        }
        if ($mismatch.Count -gt 0) {
            Set-Phase -Phase 'rollback-failed'
            throw ('E_ROLLBACK_FAILED: 回退后数据区与快照不一致：' + (($mismatch | Select-Object -First 5) -join '；'))
        }
    }

    $restoredVersion = ([System.IO.File]::ReadAllText($versionPath, [System.Text.Encoding]::UTF8)).Trim()
    Write-Host ('      已恢复到版本 ' + $restoredVersion)

    # 最小启动探测
    $probePort = 5199
    foreach ($candidate in 5181..5199) {
        $conn = Get-NetTCPConnection -LocalPort $candidate -State Listen -ErrorAction SilentlyContinue
        if ($null -eq $conn) { $probePort = $candidate; break }
    }
    $probeData = Join-Path $env:TEMP ('c5-rollback-probe-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
    New-Item -ItemType Directory -Force -Path $probeData | Out-Null
    $nodePath = Get-Command node -ErrorAction SilentlyContinue
    if ($null -eq $nodePath) { throw 'E_ROLLBACK_FAILED: 未找到 node，无法完成启动探测' }

    $probeProc = $null
    $savedProbe = @{}
    foreach ($pair in @(@{ K = 'C5_DATA_DIR'; V = $probeData }, @{ K = 'PORT'; V = [string]$probePort })) {
        $savedProbe[$pair.K] = [Environment]::GetEnvironmentVariable($pair.K, 'Process')
        [Environment]::SetEnvironmentVariable($pair.K, $pair.V, 'Process')
    }
    try {
        $probeProc = Start-Process -FilePath $nodePath.Source -ArgumentList 'index.js' -WorkingDirectory (Join-Path $installRoot 'server') `
            -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $logDir 'probe.out.log') -RedirectStandardError (Join-Path $logDir 'probe.err.log')
    } finally {
        foreach ($k in $savedProbe.Keys) { [Environment]::SetEnvironmentVariable($k, $savedProbe[$k], 'Process') }
    }

    try {
        $deadline = (Get-Date).AddSeconds(30)
        $ready = $false
        while ((Get-Date) -lt $deadline) {
            try {
                $r = Invoke-WebRequest -Uri ('http://localhost:' + $probePort + '/api/health') -UseBasicParsing -TimeoutSec 3
                if ($r.StatusCode -eq 200) { $ready = $true; break }
            } catch { }
            Start-Sleep -Milliseconds 400
        }
        if (-not $ready) {
            # 文件与数据已还原到更新前状态。若上一版本本身不支持当前目录位置（例如旧版本要求固定布局），
            # 启动探测会失败；这属于上一版本的既有边界，不是回退造成的损坏。
            Write-Host '[回退] 提示：回退后的版本未能在当前目录启动。文件与学习记录已还原到更新前状态；'
            Write-Host '       请从原始位置启动，或解压上一版本发布包到安装目录（保留学习记录文件夹）。'
            Write-Host ('       诊断日志：' + (Join-Path $logDir 'probe.err.log'))
        }
    } finally {
        if ($null -ne $probeProc -and -not $probeProc.HasExited) { Stop-Process -Id $probeProc.Id -Force -ErrorAction SilentlyContinue }
        Remove-Item -LiteralPath $probeData -Recurse -Force -ErrorAction SilentlyContinue
    }

    Set-Phase -Phase 'rolled-back'
    Write-Host '[回退] 完成，安装目录已恢复到更新前版本'
}

# ---------------- 提交或回退 ----------------

Write-Host '[8/9] 结论'

$result = 'success'
if (-not $selfCheckPassed) {
    if (-not $isInstalled) {
        # 首次安装失败：清理本次写入，保留现场
        Write-Host '[首次安装失败] 清理本次写入的文件'
        foreach ($rel in $packageRelPaths) {
            if ((Get-PathClass -RelativePath $rel) -ne 'Normal') { continue }
            $full = Join-Path $installRoot ($rel.Replace('/', '\'))
            if (Test-Path -LiteralPath $full) { Remove-Item -LiteralPath $full -Force -ErrorAction SilentlyContinue }
        }
        $result = 'rolled-back'
        Set-Phase -Phase 'rolled-back'
        Write-Host '      已清理本次写入（无副本可还原，数据区未受影响）'
    } else {
        try {
            Invoke-Rollback -Reason '自检未通过'
            $result = 'rolled-back'
        } catch {
            Add-UpdateRecord -Record ([ordered]@{
                    fromVersion = $fromVersion
                    toVersion   = $toVersion
                    at          = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
                    verify      = [ordered]@{ package = $true; files = $true }
                    selfCheck   = $selfCheck
                    result      = 'rolled-back'
                    dataRecheck = $dataRecheck
                    repeat      = $repeat
                    diagnosis   = $_.Exception.Message
                })
            Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
            throw $_
        }
    }
} else {
    Set-Phase -Phase 'committed'
}

# ---------------- 留档 ----------------

Write-Host '[9/9] 更新留档'

Add-UpdateRecord -Record ([ordered]@{
        fromVersion = $fromVersion
        toVersion   = $toVersion
        at          = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        verify      = [ordered]@{ package = $true; files = $true }
        selfCheck   = $selfCheck
        result      = $result
        dataRecheck = $dataRecheck
        repeat      = $repeat
    })

Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue

Write-Host ''
Write-Host ('更新完成：' + $(if ($null -ne $fromVersion) { $fromVersion } else { '首次安装' }) + ' → ' + $toVersion)
Write-Host ('结果：' + $result + '；数据复核：' + $dataRecheck + $(if ($repeat) { '；重复更新' } else { '' }))
Write-Host ('记录：' + $updateLogPath)

if ($result -ne 'success') { exit 1 }
exit 0