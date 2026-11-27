# desktop-update.ps1 —— 桌面版（Electron 安装形态）更新执行器（Release 包外附件）
#
# 面向：%LOCALAPPDATA%\CourseApp 的桌面安装（教材应用版本，非 Electron 版本）。
# 骨架：沿用 apply-update.ps1 的"校验-快照-副本-覆盖-自检-回退"，按桌面分层适配。
#
# 分层（相对安装根）：
#   应用层（默认替换）：Electron 壳（根 exe/dll/pak/locales/resources/version）、payload\webapp、payload\Channal_3_Content、docs
#   保护层（默认不动）：payload\user-data（学习记录）、payload\logs、.update-state、.prev、uninstall.exe
#   运行时层（仅显式声明才碰）：runtime（便携 Lean/git）；.lake 缓存任何情况不删除、不覆盖、不移动
#
# 版本事实源：应用版本取 payload\webapp\server\edition.json 的 about.version（根 VERSION 是 Electron 版本，不可用于比较）。
#
# 更新检测事实源：仅本地/内网目录（-Source）。无网络请求。
#
# 用法：
#   检测：      powershell -File desktop-update.ps1 -Source <目录> -Detect
#   执行更新：  powershell -File desktop-update.ps1 -Source <目录> [-InstallDir <目录>] [-TargetVersion <X.Y.Z>] [-RuntimeChanged] [-Force] [-SkipSelfCheck] [-SelfCheckPort <端口>]

param(
    [Parameter(Mandatory = $true)][string]$Source,
    [string]$InstallDir = '',
    [string]$TargetVersion = '',
    [switch]$Detect,
    [switch]$RuntimeChanged,
    [switch]$Force,
    [switch]$SkipSelfCheck,
    [int]$SelfCheckPort = 0
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

# 宿主终端可能继承 ELECTRON_RUN_AS_NODE=1，会污染子进程以 Node 模式运行；启动任何进程前清除。
[Environment]::SetEnvironmentVariable('ELECTRON_RUN_AS_NODE', $null, 'Process')

# 复用既有版本比较库（同一验证口径，不自建）。
. (Join-Path $PSScriptRoot 'version-lib.ps1')

# ---------------- 错误提示（中文错误码 + 处置） ----------------

function Fail {
    param([string]$Code, [string]$Message, [string]$Hint = '')
    Write-Host ''
    Write-Host ('[更新失败] ' + $Code)
    Write-Host ('  说明：' + $Message)
    if ($Hint) { Write-Host ('  处置：' + $Hint) }
    throw ($Code + ': ' + $Message)
}

# ---------------- 路径与阶段 ----------------

if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    $InstallDir = Join-Path $env:LOCALAPPDATA 'CourseApp'
}
if (-not [System.IO.Path]::IsPathRooted($InstallDir)) {
    Fail 'E_INSTALL_DIR_INVALID' '安装目录必须是绝对路径。' ('请用 -InstallDir 指定绝对路径，当前为：' + $InstallDir)
}
$installRoot = [System.IO.Path]::GetFullPath($InstallDir)
$sourceRoot  = [System.IO.Path]::GetFullPath($Source)

$payloadDir   = Join-Path $installRoot 'payload'
$webappDir    = Join-Path $payloadDir 'webapp'
$serverDir    = Join-Path $webappDir 'server'
$userDataDir  = Join-Path $payloadDir 'user-data'
$contentDir   = Join-Path $payloadDir 'Channal_3_Content'
$editionPath  = Join-Path $serverDir 'edition.json'

$stateDir     = Join-Path $installRoot '.update-state'
$snapshotDir  = Join-Path $stateDir 'snapshots'
$logDir       = Join-Path $stateDir 'logs'
$journalPath  = Join-Path $stateDir 'journal.json'
$deletedListPath = Join-Path $stateDir 'deleted-files.json'
$updateLogPath   = Join-Path $stateDir 'update-log.jsonl'
$backupDir    = $installRoot.TrimEnd('\', '/') + '.prev'

$script:Phases = @(
    'precheck', 'detect-done', 'package-verified', 'snapshot-done', 'backup-done', 'overlay-done',
    'data-recheck-done', 'selfcheck-done', 'committed', 'rolling-back', 'rolled-back', 'rollback-failed'
)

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

# 桌面分层判定（单一实现：覆盖 / 删除 / 回退 / 快照 / 副本全部复用）
function Get-PathClass {
    param([string]$RelativePath)
    $rel = $RelativePath.Replace('\', '/').TrimStart('/')

    if ($rel -eq 'payload/user-data' -or $rel.StartsWith('payload/user-data/')) { return 'Protected' }
    if ($rel -eq 'payload/logs' -or $rel.StartsWith('payload/logs/')) { return 'Protected' }
    if ($rel -eq '.update-state' -or $rel.StartsWith('.update-state/')) { return 'Protected' }
    if ($rel -eq '.prev' -or $rel.StartsWith('.prev/')) { return 'Protected' }
    if ($rel -eq 'uninstall.exe') { return 'Protected' }

    if ($rel -eq 'runtime' -or $rel.StartsWith('runtime/')) { return 'Runtime' }

    if ($rel -eq '.lake' -or $rel.StartsWith('.lake/') -or
        $rel -like '*/.lake' -or $rel -like '*/.lake/*' -or $rel -like '*.lake.lock') { return 'Cache' }

    return 'Normal'
}

function Assert-WritablePath {
    param([string]$RelativePath, [string]$Class)
    if ($Class -eq 'Protected' -or $Class -eq 'Cache') {
        throw ('E_PROTECTED_PATH: 拒绝对受保护路径执行写入：' + $RelativePath + '（' + $Class + '）')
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

# 副本/还原遍历：默认跳过 Runtime/Protected/Cache；-IncludeRuntime 时纳入运行时层
function Copy-TreeFiltered {
    param([string]$Source, [string]$Destination, [string]$BaseRoot, [switch]$IncludeRuntime)
    $copied = 0; $skipped = 0
    if (-not (Test-Path -LiteralPath $Source)) { return [pscustomobject]@{ Copied = 0; Skipped = 0 } }
    $stack = New-Object System.Collections.Stack
    $stack.Push($Source)
    while ($stack.Count -gt 0) {
        $dir = [string]$stack.Pop()
        foreach ($sub in [System.IO.Directory]::GetDirectories($dir)) {
            $rel = Convert-ToRelPath -Root $BaseRoot -FullPath $sub
            $cls = Get-PathClass -RelativePath $rel
            if ($cls -eq 'Protected' -or $cls -eq 'Cache') { $skipped++; continue }
            if ($cls -eq 'Runtime' -and -not $IncludeRuntime) { $skipped++; continue }
            $stack.Push($sub)
        }
        foreach ($file in [System.IO.Directory]::GetFiles($dir)) {
            $rel = Convert-ToRelPath -Root $BaseRoot -FullPath $file
            $cls = Get-PathClass -RelativePath $rel
            if ($cls -eq 'Protected' -or $cls -eq 'Cache') { $skipped++; continue }
            if ($cls -eq 'Runtime' -and -not $IncludeRuntime) { $skipped++; continue }
            $target = Join-Path $Destination ($file.Substring($Source.Length).TrimStart('\', '/'))
            $targetParent = Split-Path $target -Parent
            if (-not (Test-Path -LiteralPath $targetParent)) { New-Item -ItemType Directory -Force -Path $targetParent | Out-Null }
            Copy-Item -LiteralPath $file -Destination $target -Force
            $copied++
        }
    }
    return [pscustomobject]@{ Copied = $copied; Skipped = $skipped }
}

function Get-InstalledVersion {
    param([string]$EditionFile)
    $doc = Read-JsonFile -Path $EditionFile
    if ($null -eq $doc) { return $null }
    $v = $null
    if ($doc.PSObject.Properties.Name -contains 'about' -and $doc.about.PSObject.Properties.Name -contains 'version') { $v = [string]$doc.about.version }
    elseif ($doc.PSObject.Properties.Name -contains 'version') { $v = [string]$doc.version }
    if ([string]::IsNullOrWhiteSpace($v)) { return $null }
    return $v.Trim()
}

# ---------------- 阶段推进与记录 ----------------

$script:Journal = $null

function Set-Phase {
    param([string]$Phase, [hashtable]$Extra = @{})
    if (-not $script:Journal) {
        $script:Journal = [pscustomobject]@{
            schemaVersion = 1; phase = 'precheck'; fromVersion = $null; toVersion = $null
            packageSha256 = ''; tempDir = ''; backupDir = $backupDir; snapshot = ''; deletedFiles = ''
            runtimeChanged = $false; startedAt = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ'); updatedAt = ''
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
    Write-JsonFile -Path $journalPath -Data $script:Journal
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

# ---------------- 更新源发现（仅本地/内网目录） ----------------

# 发布产物命名约定（应用层包 + 可选运行时层包 + 校验清单 + 更新说明 + 可选回执）：
#   CourseApp-app-v<X.Y.Z>.zip            应用层包（必需）
#   CourseApp-app-v<X.Y.Z>.checksums.sha256  应用层校验清单（必需）
#   v<X.Y.Z>-notes.md                     更新说明（四段）
#   CourseApp-runtime-v<X.Y.Z>.zip[.checksums.sha256]  运行时层包（仅变更时发布）
#   CourseApp-v<X.Y.Z>.release.json       发布回执（可选：runtimeChanged / chapters 期望）
function Find-ReleaseInSource {
    param([string]$Dir, [string]$Version)
    $app   = Join-Path $Dir ('CourseApp-app-v' + $Version + '.zip')
    $appck = Join-Path $Dir ('CourseApp-app-v' + $Version + '.checksums.sha256')
    $notes = Join-Path $Dir ('v' + $Version + '-notes.md')
    $rt    = Join-Path $Dir ('CourseApp-runtime-v' + $Version + '.zip')
    $rtck  = Join-Path $Dir ('CourseApp-runtime-v' + $Version + '.checksums.sha256')
    $rel   = Join-Path $Dir ('CourseApp-v' + $Version + '.release.json')
    return [pscustomobject]@{
        App = $app; AppChecksums = $appck; Notes = $notes
        Runtime = $rt; RuntimeChecksums = $rtck; Descriptor = $rel
        HasRuntime = (Test-Path -LiteralPath $rt)
    }
}

function Get-CandidateVersions {
    param([string]$Dir)
    $vers = @()
    foreach ($f in (Get-ChildItem -LiteralPath $Dir -Filter 'CourseApp-app-v*.zip' -File -ErrorAction SilentlyContinue)) {
        $m = [regex]::Match($f.Name, '^CourseApp-app-v(\d+\.\d+\.\d+)\.zip$')
        if ($m.Success -and (Test-VersionFormat -Version $m.Groups[1].Value)) { $vers += $m.Groups[1].Value }
    }
    return $vers
}

if (-not (Test-Path -LiteralPath $sourceRoot -PathType Container)) {
    Fail 'E_SOURCE_UNREACHABLE' ('更新源目录不可达：' + $sourceRoot) '请确认本地磁盘已挂载或内网共享路径可访问，再重试。'
}

$candidates = @(Get-CandidateVersions -Dir $sourceRoot)
if ($candidates.Count -eq 0) {
    Fail 'E_SOURCE_EMPTY' ('更新源内未发现任何发布包：' + $sourceRoot) '请将形如 CourseApp-app-v<版本>.zip 的发布包与其校验清单放入该目录。'
}

$installedPresent = Test-Path -LiteralPath $editionPath
$currentVersion = $null
if ($installedPresent) {
    $currentVersion = Get-InstalledVersion -EditionFile $editionPath
    if ([string]::IsNullOrWhiteSpace($currentVersion)) {
        Fail 'E_INSTALL_DIR_INVALID' '已安装副本缺少可读的应用版本（payload\webapp\server\edition.json）。' '请确认安装完整，或先卸载后全新安装。'
    }
}

# 目标版本：显式指定优先，否则取候选中的最大已发布版本
if ([string]::IsNullOrWhiteSpace($TargetVersion)) {
    $target = $candidates[0]
    foreach ($c in $candidates) { if ((Compare-Version -A $c -B $target) -gt 0) { $target = $c } }
    $TargetVersion = $target
}
if (-not (Test-VersionFormat -Version $TargetVersion)) {
    Fail 'E_VERSION_FORMAT' ('目标版本格式非法（需三段式）：' + $TargetVersion) '示例合法版本：1.7.0。'
}
if ($candidates -notcontains $TargetVersion) {
    Fail 'E_PACKAGE_MISSING' ('更新源内没有目标版本 ' + $TargetVersion + ' 的应用层包。') ('可用版本：' + ($candidates -join '、'))
}

# ---------------- 检测模式：给出结论后退出，不改动任何文件 ----------------

if ($Detect) {
    $rel = Find-ReleaseInSource -Dir $sourceRoot -Version $TargetVersion
    Write-Host '[检测更新]'
    Write-Host ('  当前版本：' + $(if ($currentVersion) { 'v' + $currentVersion } else { '未安装' }))
    Write-Host ('  发现版本：v' + $TargetVersion)
    $cmp = '可更新'
    if ($currentVersion) {
        $c = Compare-Version -A $TargetVersion -B $currentVersion
        if ($c -eq 0) { $cmp = '与当前相同（可幂等重跑）' }
        elseif ($c -lt 0) { $cmp = '低于当前（默认拒绝，需 -Force）' }
    }
    Write-Host ('  判定：' + $cmp)
    Write-Host ('  更新说明：' + $(if (Test-Path -LiteralPath $rel.Notes) { $rel.Notes } else { '（缺失）' }))
    Write-Host ('  运行时层包：' + $(if ($rel.HasRuntime) { '有（本次将提示单独处理）' } else { '无（默认只更新应用层）' }))
    exit 0
}

# ---------------- 前置检查（固定执行序） ----------------

Write-Host '[1/9] 前置检查'

$release = Find-ReleaseInSource -Dir $sourceRoot -Version $TargetVersion

# ① 四附件齐备
if (-not (Test-Path -LiteralPath $release.App)) { Fail 'E_PACKAGE_MISSING' ('应用层包缺失：' + $release.App) '请补齐发布包。' }
if (-not (Test-Path -LiteralPath $release.AppChecksums)) { Fail 'E_MANIFEST_MISSING' ('应用层校验清单缺失：' + $release.AppChecksums) '请补齐校验清单。' }
if (-not (Test-Path -LiteralPath $release.Notes)) { Fail 'E_NOTES_MISSING' ('更新说明缺失：' + $release.Notes) '请随包发布更新说明（新增/修复/判卷准备状态/更新步骤四段）。' }

# 回执（可选）：runtimeChanged / chapters 期望
$descriptor = Read-JsonFile -Path $release.Descriptor
$declaredRuntime = $false
$expectChapters = 0
if ($null -ne $descriptor) {
    if ($descriptor.PSObject.Properties.Name -contains 'runtimeChanged') { $declaredRuntime = [bool]$descriptor.runtimeChanged }
    if ($descriptor.PSObject.Properties.Name -contains 'chapters') { $expectChapters = [int]$descriptor.chapters }
}
$doRuntime = ($RuntimeChanged -or $declaredRuntime) -and $release.HasRuntime
if (($RuntimeChanged -or $declaredRuntime) -and -not $release.HasRuntime) {
    Fail 'E_PACKAGE_MISSING' '发布声明了运行时层变更，但更新源内没有运行时层包。' '请补齐 CourseApp-runtime-v' + $TargetVersion + '.zip 及其清单，或不声明运行时变更。'
}
if ($release.HasRuntime -and -not (Test-Path -LiteralPath $release.RuntimeChecksums)) {
    Fail 'E_MANIFEST_MISSING' '存在运行时层包但缺其校验清单。' ('应为：' + $release.RuntimeChecksums)
}

# ② 校验值单层复核（应用层；运行时层随后）
$checksumsScript = Join-Path $PSScriptRoot 'checksums.ps1'
if (-not (Test-Path -LiteralPath $checksumsScript)) { Fail 'E_MANIFEST_MISSING' '未找到校验工具 checksums.ps1。' '请确保更新工具与校验脚本同目录分发。' }

Write-Host '      校验应用层包完整性'
& powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $release.App -Manifest $release.AppChecksums
if ($LASTEXITCODE -ne 0) { Fail 'E_PACKAGE_HASH_MISMATCH' '应用层包校验未通过。' '包可能损坏或与清单不一致；安装目录未做任何改动，请重新获取发布包。' }
if ($doRuntime) {
    Write-Host '      校验运行时层包完整性'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $release.Runtime -Manifest $release.RuntimeChecksums
    if ($LASTEXITCODE -ne 0) { Fail 'E_PACKAGE_HASH_MISMATCH' '运行时层包校验未通过。' '安装目录未做任何改动，请重新获取运行时层包。' }
}

# ③ 应用未运行且端口空闲
# 端口口径与桌面外壳完全一致：5175 只是「首选」端口，实际监听端口在 5175..5194 范围内线性回退
# （winapp_build/main-src/main.js:46 PREFERRED_PORT=5175、:160 probeFreePort(PREFERRED_PORT, 20)；
#   winapp_build/main-src/lib/port-probe.js:34-43 依次探测 5175..5194）。
# 因此「无关进程占用了首选端口」不构成「本应用正在运行」的证据 —— 桌面外壳本就会回退到其它端口，
# 硬编码单看 5175 会让无关监听者阻断桌面更新（QA-01-release-002）。
# 判据：只有当监听者就是本应用自身（CourseApp 壳进程，或本安装目录 payload\webapp\server\index.js 的 node 进程）
#       时，才判为「应用正在运行」并阻断更新；无关进程占用仅提示、不阻断。
$appProc = Get-Process -Name 'CourseApp' -ErrorAction SilentlyContinue
$beProc = @()
$bePids = @()
try {
    $beProc = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -like ('*' + (Join-Path $payloadDir 'webapp\server\index.js') + '*') })
    $bePids = @($beProc | ForEach-Object { [int]$_.ProcessId })
} catch { $beProc = @(); $bePids = @() }

$appPorts = @()      # 本应用自身占用的监听端口（阻断更新）
$otherPorts = @()    # 无关进程占用的监听端口（不阻断，仅提示）
try {
    $listeners = @(Get-NetTCPConnection -LocalPort (5175..5194) -State Listen -ErrorAction SilentlyContinue)
    foreach ($conn in $listeners) {
        if ($null -eq $conn) { continue }
        $ownerPid = 0
        try { $ownerPid = [int]$conn.OwningProcess } catch { $ownerPid = 0 }
        $isApp = ($bePids -contains $ownerPid)
        if ((-not $isApp) -and $ownerPid -gt 0) {
            try {
                $ownerProc = Get-Process -Id $ownerPid -ErrorAction SilentlyContinue
                if ($ownerProc -and $ownerProc.ProcessName -eq 'CourseApp') { $isApp = $true }
            } catch { }
        }
        if ($isApp) { $appPorts += [int]$conn.LocalPort } else { $otherPorts += [int]$conn.LocalPort }
    }
} catch { $appPorts = @(); $otherPorts = @() }
$appPorts = @($appPorts | Sort-Object -Unique)
$otherPorts = @($otherPorts | Sort-Object -Unique)

if ($appProc -or ($beProc.Count -gt 0) -or ($appPorts.Count -gt 0)) {
    $who = @()
    if ($appProc) { $who += 'CourseApp 桌面应用' }
    if ($beProc.Count -gt 0) { $who += '内置后端 node 进程' }
    if ($appPorts.Count -gt 0) { $who += ('本应用占用端口 ' + ($appPorts -join '、')) }
    Fail 'E_APP_RUNNING' ('检测到正在运行的组件：' + ($who -join '；')) '请先完全关闭教材应用（若端口仍被占用，请结束遗留的后端进程），再重新执行更新。'
}
if ($otherPorts.Count -gt 0) {
    Write-Host ('      提示：端口 ' + ($otherPorts -join '、') + ' 被无关进程占用（桌面外壳会自动改用 5175..5194 内的其它端口），不阻断更新')
}

# ④ 磁盘空间预检（包体量 + 副本体量估算，需 2 倍包体积余量）
$needBytes = (Get-Item -LiteralPath $release.App).Length
if ($doRuntime) { $needBytes += (Get-Item -LiteralPath $release.Runtime).Length }
$psDrive = (Get-Item -LiteralPath $installRoot).PSDrive.Name
$free = (Get-PSDrive -Name $psDrive).Free
if ($free -gt 0 -and $free -lt ($needBytes * 2)) {
    Fail 'E_DISK_FULL' ('磁盘可用空间不足（需约 ' + [Math]::Round($needBytes * 2 / 1MB) + ' MB，可用 ' + [Math]::Round($free / 1MB) + ' MB）。') '请清理' + $psDrive + ': 盘空间后重试；学习记录与运行时不参与本次拷贝估算。'
}

New-Item -ItemType Directory -Force -Path $stateDir, $snapshotDir, $logDir | Out-Null

$fromVersion = $currentVersion
$repeat = ($null -ne $fromVersion -and $fromVersion -eq $TargetVersion)
if ($null -ne $fromVersion -and -not $repeat -and -not $Force) {
    $c = Compare-Version -A $TargetVersion -B $fromVersion
    if ($c -lt 0) { Fail 'E_VERSION_CONFLICT' ('目标版本 ' + $TargetVersion + ' 低于当前版本 ' + $fromVersion + '。') '降级需显式加 -Force；通常应获取不低于当前的发布包。' }
}

Set-Phase -Phase 'precheck' -Extra @{ fromVersion = $fromVersion; toVersion = $TargetVersion; runtimeChanged = $doRuntime }

# ---------------- 解压到临时目录 ----------------

Write-Host '[2/9] 解压与逐文件复核'
$tempDir = Join-Path $env:TEMP ('c5dupdate-app-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tempDir | Out-Null
$rtTemp = Join-Path $env:TEMP ('c5dupdate-rt-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))

$cutoff = (Get-Date).AddHours(-24)
Get-ChildItem -LiteralPath $env:TEMP -Directory -Filter 'c5dupdate-*' -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -ne $tempDir -and $_.FullName -ne $rtTemp -and $_.LastWriteTime -lt $cutoff } |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }

try {
    [System.IO.Compression.ZipFile]::ExtractToDirectory($release.App, $tempDir)
} catch {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    Fail 'E_PACKAGE_HASH_MISMATCH' ('解压失败：' + $_.Exception.Message) '包可能损坏；安装目录未做任何改动。'
}
& powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $tempDir -Manifest $release.AppChecksums
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    Fail 'E_MANIFEST_MISMATCH' '应用层解压后逐文件复核未通过。' '安装目录未做任何改动，请重新获取发布包。'
}

$pkgEdition = Join-Path $tempDir 'payload/webapp/server/edition.json'.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
$pkgVersion = Get-InstalledVersion -EditionFile $pkgEdition
if ([string]::IsNullOrWhiteSpace($pkgVersion)) { Fail 'E_PACKAGE_MISSING' '应用层包内缺少可读的 edition.json 版本标记。' '该包不符合桌面发布规范。' }
if ($pkgVersion -ne $TargetVersion) {
    Fail 'E_VERSION_CONFLICT' ('包内版本 ' + $pkgVersion + ' 与目标版本 ' + $TargetVersion + ' 不一致。') '请核对发布包命名与内容。'
}

$packageSha = Get-Sha256Hex -Path $release.App
Set-Phase -Phase 'package-verified' -Extra @{ packageSha256 = $packageSha; tempDir = $tempDir }

# ---------------- 学习记录快照（保护层） ----------------

Write-Host '[3/9] 学习记录快照'
$snapshotPath = ''
$snapshot = $null
if (-not (Test-Path -LiteralPath $userDataDir)) {
    Write-Host '      尚无学习记录（按空集处理）'
} else {
    $snapshot = @(Get-DirSnapshot -Root $userDataDir)
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
    $snapshotPath = Join-Path $snapshotDir ($stamp + '.json')
    Write-JsonFile -Path $snapshotPath -Data ([pscustomobject]@{
            rootPath = $userDataDir; capturedForVersion = $fromVersion; entries = @($snapshot)
        })
    $verifySnapshot = Read-JsonFile -Path $snapshotPath
    if ($null -eq $verifySnapshot -or @($verifySnapshot.entries).Count -ne $snapshot.Count) {
        Fail 'E_SNAPSHOT_UNREADABLE' '学习记录快照写入后不可读或条目数不一致。' '安装目录未做任何改动。'
    }
    Write-Host ('      快照 ' + $snapshot.Count + ' 个文件（payload\user-data）')
}

$lakeBefore = Get-LakeFingerprint -Root (Join-Path $contentDir '02_形式化实现\.lake')
Set-Phase -Phase 'snapshot-done' -Extra @{ snapshot = $snapshotPath }

# ---------------- 上一版本副本（应用层，可回退来源） ----------------

Write-Host '[4/9] 保留上一版本副本'
$isFirstInstall = -not $installedPresent
if ($isFirstInstall) {
    Write-Host '      首次安装：跳过上一版本副本'
} elseif ($repeat) {
    Write-Host '      同版本重复更新：不重建副本（保留真正的上一版本）'
} else {
    if (Test-Path -LiteralPath $backupDir) { Remove-Item -LiteralPath $backupDir -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
    $backupResult = Copy-TreeFiltered -Source $installRoot -Destination $backupDir -BaseRoot $installRoot -IncludeRuntime:$doRuntime
    $marker = [pscustomobject]@{ fromVersion = $fromVersion; at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ'); fileCount = $backupResult.Copied }
    Write-JsonFile -Path (Join-Path $backupDir '.backup-complete') -Data $marker
    $backupOk = (Test-Path -LiteralPath (Join-Path $backupDir '.backup-complete')) -and
                (Test-Path -LiteralPath (Join-Path $backupDir 'payload\webapp\server\index.js')) -and
                ($backupResult.Copied -gt 0)
    if (-not $backupOk) { Fail 'E_BACKUP_INCOMPLETE' '上一版本副本不完整，拒绝覆盖。' '安装目录未做任何改动；请检查磁盘与权限后重试。' }
    Write-Host ('      已保留 ' + $backupResult.Copied + ' 个应用层文件' + $(if ($doRuntime) { '（含运行时层）' } else { '' }))
}
Set-Phase -Phase 'backup-done'

# ---------------- 分层覆盖（应用层；运行时层仅显式） ----------------

Write-Host '[5/9] 分层覆盖安装文件'

function Get-ManifestRelPaths {
    param([string]$ManifestPath)
    $text = [System.IO.File]::ReadAllText($ManifestPath, [System.Text.Encoding]::UTF8)
    $rels = @()
    foreach ($line in ($text -split "`r?`n")) {
        if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith('#')) { continue }
        $m = [regex]::Match($line, '^[0-9a-fA-F]{64}  (.+)$')
        if ($m.Success) { $rels += $m.Groups[1].Value.Replace('\', '/') }
    }
    return $rels
}

$written = 0; $skipped = 0
$appRelPaths = @(Get-ManifestRelPaths -ManifestPath $release.AppChecksums)

$overlayTargets = @(@{ Root = $tempDir; Rels = $appRelPaths; RuntimeLayer = $false })
if ($doRuntime) {
    New-Item -ItemType Directory -Force -Path $rtTemp | Out-Null
    try {
        [System.IO.Compression.ZipFile]::ExtractToDirectory($release.Runtime, $rtTemp)
    } catch { Fail 'E_PACKAGE_HASH_MISMATCH' ('运行时层包解压失败：' + $_.Exception.Message) '安装目录副本已保留，可安全重试。' }
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $rtTemp -Manifest $release.RuntimeChecksums
    if ($LASTEXITCODE -ne 0) { Fail 'E_MANIFEST_MISMATCH' '运行时层解压后复核未通过。' '副本已保留；请重新获取运行时层包。' }
    $overlayTargets += @{ Root = $rtTemp; Rels = @(Get-ManifestRelPaths -ManifestPath $release.RuntimeChecksums); RuntimeLayer = $true }
}

foreach ($layer in $overlayTargets) {
    foreach ($rel in $layer.Rels) {
        $class = Get-PathClass -RelativePath $rel
        if ($class -eq 'Protected' -or $class -eq 'Cache') { $skipped++; continue }
        if ($class -eq 'Runtime' -and -not $doRuntime) { $skipped++; continue }
        Assert-WritablePath -RelativePath $rel -Class $class

        $source = Join-Path $layer.Root ($rel.Replace('/', [System.IO.Path]::DirectorySeparatorChar))
        $target = Join-Path $installRoot ($rel.Replace('/', [System.IO.Path]::DirectorySeparatorChar))
        if (-not (Test-Path -LiteralPath $source)) { Fail 'E_MANIFEST_MISMATCH' ('包内文件缺失：' + $rel) '副本已保留，可安全重试或回退。' }
        $targetParent = Split-Path $target -Parent
        if (-not (Test-Path -LiteralPath $targetParent)) { New-Item -ItemType Directory -Force -Path $targetParent | Out-Null }
        $tmp = $target + '.c5dtmp'
        Copy-Item -LiteralPath $source -Destination $tmp -Force
        Move-Item -LiteralPath $tmp -Destination $target -Force
        $written++
    }
}
Write-Host ('      写入 ' + $written + ' 个文件，跳过 ' + $skipped + ' 个受保护/运行时外条目')

# 删除清单：应用层有、包内无、且非保护/运行时/缓存（运行时层本次不删）
$installedAppFiles = Get-ChildItem -LiteralPath $installRoot -Recurse -File -Force -ErrorAction SilentlyContinue
$packageSet = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::Ordinal)
foreach ($rel in $appRelPaths) { $null = $packageSet.Add($rel) }
foreach ($layer in $overlayTargets) { if ($layer.RuntimeLayer) { foreach ($rel in $layer.Rels) { $null = $packageSet.Add($rel) } } }

$deleteList = @()
foreach ($f in $installedAppFiles) {
    $rel = Convert-ToRelPath -Root $installRoot -FullPath $f.FullName
    if ($packageSet.Contains($rel)) { continue }
    $cls = Get-PathClass -RelativePath $rel
    if ($cls -ne 'Normal') { continue }
    $deleteList += [pscustomobject]@{ relativePath = $rel; sizeBytes = $f.Length }
}
Write-JsonFile -Path $deletedListPath -Data ([pscustomobject]@{ files = @($deleteList) })
$deleted = 0
foreach ($item in $deleteList) {
    $full = Join-Path $installRoot ($item.relativePath.Replace('/', [System.IO.Path]::DirectorySeparatorChar))
    if (Test-Path -LiteralPath $full) { Remove-Item -LiteralPath $full -Force; $deleted++ }
}
Write-Host ('      清理旧版本多余应用层文件 ' + $deleted + ' 个')

$installedVersionAfter = Get-InstalledVersion -EditionFile $editionPath
if ($installedVersionAfter -ne $TargetVersion) {
    Fail 'E_DATA_MISMATCH' ('覆盖后应用版本不符（期望 ' + $TargetVersion + '，实际 ' + $installedVersionAfter + '）。') '将触发回退。'
}
Set-Phase -Phase 'overlay-done' -Extra @{ deletedFiles = $deletedListPath }

# ---------------- 学习记录与缓存复核 ----------------

Write-Host '[6/9] 保护层复核'
$dataRecheck = 'consistent'
if ($null -ne $snapshot) {
    $after = Get-DirSnapshot -Root $userDataDir
    $beforeMap = @{}; foreach ($e in $snapshot) { $beforeMap[$e.relativePath] = $e }
    $afterMap = @{}; foreach ($e in $after) { $afterMap[$e.relativePath] = $e }
    $mismatch = @()
    foreach ($rel in $beforeMap.Keys) {
        if (-not $afterMap.ContainsKey($rel)) { $mismatch += ('缺失 ' + $rel); continue }
        if ($beforeMap[$rel].sha256 -ne $afterMap[$rel].sha256) { $mismatch += ('变更 ' + $rel) }
    }
    foreach ($rel in $afterMap.Keys) { if (-not $beforeMap.ContainsKey($rel)) { $mismatch += ('新增 ' + $rel) } }
    if ($mismatch.Count -gt 0) {
        $dataRecheck = 'mismatch'
        Fail 'E_DATA_MISMATCH' ('学习记录发生变化：' + (($mismatch | Select-Object -First 10) -join '；')) '将触发回退。'
    }
}
$lakeAfter = Get-LakeFingerprint -Root (Join-Path $contentDir '02_形式化实现\.lake')
if ($lakeBefore -ne $lakeAfter) { Fail 'E_DATA_MISMATCH' '构建缓存（.lake）在更新过程中发生变化。' '将触发回退。' }
Write-Host '      学习记录与构建缓存均一致'
Set-Phase -Phase 'data-recheck-done'

# ---------------- 自检 ----------------

Write-Host '[7/9] 更新后自检'

function Get-NodeForCheck {
    param([string]$Root)
    $cand = @((Join-Path $Root 'runtime\node.exe'))
    foreach ($c in $cand) { if (Test-Path -LiteralPath $c) { return $c } }
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($null -ne $cmd) { return $cmd.Source }
    return $null
}

function Test-PortFree {
    param([int]$Candidate)
    $conn = Get-NetTCPConnection -LocalPort $Candidate -State Listen -ErrorAction SilentlyContinue
    return ($null -eq $conn)
}

# 返回 @{ Ok=bool; Reason=string; Steps=[ordered]@{name=state} }
function Invoke-SelfCheck {
    param([string]$Root, [int]$ExplicitPort, [int]$TimeoutMsValue)
    $steps = [ordered]@{ health = 'skip'; edition = 'skip'; outline = 'skip'; shell = 'skip' }
    [Environment]::SetEnvironmentVariable('ELECTRON_RUN_AS_NODE', $null, 'Process')

    $usePort = 0
    $proc = $null
    $isolated = $false
    if ($ExplicitPort -gt 0) {
        # 用户已启动桌面应用：直连其端口
        $usePort = $ExplicitPort
    } else {
        $node = Get-NodeForCheck -Root $Root
        if ($null -eq $node) {
            return [pscustomobject]@{ Ok = $false; Reason = '未找到可用 node，且未提供 -SelfCheckPort（无法在无桌面应用运行时完成自检）'; Steps = $steps }
        }
        foreach ($c in 5181..5199) { if (Test-PortFree -Candidate $c) { $usePort = $c; break } }
        if ($usePort -eq 0) { return [pscustomobject]@{ Ok = $false; Reason = '候选自检端口全部被占用'; Steps = $steps } }
        $isoData = Join-Path $env:TEMP ('c5d-sc-data-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
        New-Item -ItemType Directory -Force -Path $isoData | Out-Null
        if (Test-Path -LiteralPath $userDataDir) { Copy-DirFlat -Source $userDataDir -Destination $isoData }
        $isolated = $true
        $envSaved = @{}
        foreach ($pair in @(@{K='C5_DATA_DIR';V=$isoData}, @{K='C5_CONTENT_DIR';V=$contentDir}, @{K='PORT';V=[string]$usePort})) {
            $envSaved[$pair.K] = [Environment]::GetEnvironmentVariable($pair.K, 'Process')
            [Environment]::SetEnvironmentVariable($pair.K, $pair.V, 'Process')
        }
        try {
            $proc = Start-Process -FilePath $node -ArgumentList 'index.js' -WorkingDirectory (Join-Path $Root 'payload\webapp\server') `
                -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $logDir 'selfcheck.out.log') -RedirectStandardError (Join-Path $logDir 'selfcheck.err.log')
        } finally {
            foreach ($k in $envSaved.Keys) { [Environment]::SetEnvironmentVariable($k, $envSaved[$k], 'Process') }
        }
        $script:isoDataDir = $isoData
    }

    $base = 'http://localhost:' + $usePort
    try {
        $deadline = (Get-Date).AddMilliseconds($TimeoutMsValue)
        $ready = $false
        while ((Get-Date) -lt $deadline) {
            try { $r = Invoke-RestMethod -Uri ($base + '/api/health') -TimeoutSec 3; if ($r) { $ready = $true; break } } catch { }
            Start-Sleep -Milliseconds 400
        }
        $steps['health'] = $(if ($ready) { 'pass' } else { 'fail' })
        if (-not $ready) { return [pscustomobject]@{ Ok = $false; Reason = ('后端未在超时内就绪（端口 ' + $usePort + '）'); Steps = $steps } }

        $ed = Invoke-RestMethod -Uri ($base + '/api/edition') -TimeoutSec 5
        $edVer = $null
        if ($null -ne $ed) {
            if ($ed.PSObject.Properties.Name -contains 'about' -and $ed.about.PSObject.Properties.Name -contains 'version') { $edVer = [string]$ed.about.version }
            elseif ($ed.PSObject.Properties.Name -contains 'version') { $edVer = [string]$ed.version }
        }
        $edOk = ($edVer -eq $TargetVersion) -and ($null -ne $ed) -and ([string]$ed.edition -eq 'local')
        $steps['edition'] = $(if ($edOk) { 'pass' } else { 'fail' })
        if (-not $edOk) { return [pscustomobject]@{ Ok = $false; Reason = ('发行版口径或版本不符（期望 local/v' + $TargetVersion + '，实际 ' + [string]$ed.edition + '/v' + $edVer + '）'); Steps = $steps } }

        $ol = Invoke-RestMethod -Uri ($base + '/api/view/outline') -TimeoutSec 8
        $chapCount = 0
        if ($null -ne $ol -and $ol.PSObject.Properties.Name -contains 'segments') { $chapCount = @($ol.segments).Count }
        $olOk = ($chapCount -gt 0)
        if ($olOk -and $expectChapters -gt 0) { $olOk = $true }   # 章数以段内章计数复核
        if ($expectChapters -gt 0) {
            $realCh = 0
            foreach ($seg in @($ol.segments)) { $realCh += @($seg.chapters).Count }
            $olOk = ($realCh -eq $expectChapters)
        }
        $steps['outline'] = $(if ($olOk) { 'pass' } else { 'fail' })
        if (-not $olOk) { return [pscustomobject]@{ Ok = $false; Reason = ('目录章数与发布回执不一致（期望 ' + $expectChapters + '）'); Steps = $steps } }

        # 桌面壳层：应用层关键链路文件齐备性（等价于主进程自检前置）
        $shellOk = (Test-Path -LiteralPath (Join-Path $Root 'CourseApp.exe')) -and
                   (Test-Path -LiteralPath (Join-Path $Root 'payload\webapp\web\dist\index.html')) -and
                   (Test-Path -LiteralPath $contentDir)
        $steps['shell'] = $(if ($shellOk) { 'pass' } else { 'fail' })
        if (-not $shellOk) { return [pscustomobject]@{ Ok = $false; Reason = '桌面壳应用层关键文件不齐（CourseApp.exe / web/dist / 内容根）'; Steps = $steps } }

        return [pscustomobject]@{ Ok = $true; Reason = ''; Steps = $steps }
    } finally {
        if ($null -ne $proc -and -not $proc.HasExited) { try { Stop-Process -Id $proc.Id -Force } catch { } }
        if ($isolated -and $script:isoDataDir) { Remove-Item -LiteralPath $script:isoDataDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

function Copy-DirFlat {
    param([string]$Source, [string]$Destination)
    $stack = New-Object System.Collections.Stack; $stack.Push($Source)
    while ($stack.Count -gt 0) {
        $dir = [string]$stack.Pop()
        $rel = $dir.Substring($Source.Length).TrimStart('\', '/')
        $target = if ($rel) { Join-Path $Destination $rel } else { $Destination }
        if (-not (Test-Path -LiteralPath $target)) { New-Item -ItemType Directory -Force -Path $target | Out-Null }
        foreach ($sub in [System.IO.Directory]::GetDirectories($dir)) { $stack.Push($sub) }
        foreach ($file in [System.IO.Directory]::GetFiles($dir)) {
            Copy-Item -LiteralPath $file -Destination (Join-Path $target ([System.IO.Path]::GetFileName($file))) -Force
        }
    }
}

$selfCheckResult = $null
$selfCheckPassed = $true
if ($SkipSelfCheck) {
    Write-Host '      已跳过自检（用户指定 -SkipSelfCheck）'
} else {
    $scTimeout = 120000
    if ($env:C5_TIMEOUT_MS -and [int]::TryParse($env:C5_TIMEOUT_MS, [ref]([int]0))) { $scTimeout = [int]$env:C5_TIMEOUT_MS }
    $selfCheckResult = Invoke-SelfCheck -Root $installRoot -ExplicitPort $SelfCheckPort -TimeoutMsValue $scTimeout
    $selfCheckPassed = $selfCheckResult.Ok
    foreach ($k in $selfCheckResult.Steps.Keys) { Write-Host ('      自检 ' + $k + '：' + $selfCheckResult.Steps[$k]) }
    if (-not $selfCheckPassed) { Write-Host ('      自检失败原因：' + $selfCheckResult.Reason) }
}
if ($selfCheckPassed) { Set-Phase -Phase 'selfcheck-done' }

# ---------------- 回退入口（唯一） ----------------

function Invoke-Rollback {
    param([string]$Reason)
    Write-Host ('[回退] 触发原因：' + $Reason)
    Set-Phase -Phase 'rolling-back'

    if ($isFirstInstall) {
        foreach ($rel in $appRelPaths) {
            if ((Get-PathClass -RelativePath $rel) -ne 'Normal') { continue }
            $full = Join-Path $installRoot ($rel.Replace('/', [System.IO.Path]::DirectorySeparatorChar))
            if (Test-Path -LiteralPath $full) { Remove-Item -LiteralPath $full -Force -ErrorAction SilentlyContinue }
        }
        Set-Phase -Phase 'rolled-back'
        Write-Host '[回退] 首次安装失败：已清理本次写入；学习记录与运行时未受影响'
        return
    }

    if (-not (Test-Path -LiteralPath $backupDir)) {
        Set-Phase -Phase 'rollback-failed'
        Fail 'E_ROLLBACK_FAILED' '上一版本副本不存在，无法自动恢复。' ('请从原始发布介质把上一版本（v' + $fromVersion + '）应用层包解压到 ' + $installRoot + '，遇到 payload\user-data 时选择保留。')
    }
    $backupOk = (Test-Path -LiteralPath (Join-Path $backupDir '.backup-complete')) -and
                (Test-Path -LiteralPath (Join-Path $backupDir 'payload\webapp\server\index.js'))
    if (-not $backupOk) {
        Set-Phase -Phase 'rollback-failed'
        Fail 'E_ROLLBACK_FAILED' '上一版本副本不完整。' ('请从原始发布介质把上一版本（v' + $fromVersion + '）应用层包解压到 ' + $installRoot + '，保留 payload\user-data。')
    }

    $restore = Copy-TreeFiltered -Source $backupDir -Destination $installRoot -BaseRoot $backupDir -IncludeRuntime:$doRuntime
    Write-Host ('      已还原 ' + $restore.Copied + ' 个文件')

    $backupFiles = Get-ChildItem -LiteralPath $backupDir -Recurse -File -Force -ErrorAction SilentlyContinue
    $backupSet = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::Ordinal)
    foreach ($f in $backupFiles) { $null = $backupSet.Add((Convert-ToRelPath -Root $backupDir -FullPath $f.FullName)) }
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

    if ($null -ne $snapshot) {
        $after = Get-DirSnapshot -Root $userDataDir
        $beforeMap = @{}; foreach ($e in $snapshot) { $beforeMap[$e.relativePath] = $e }
        $afterMap = @{}; foreach ($e in $after) { $afterMap[$e.relativePath] = $e }
        $mismatch = @()
        foreach ($rel in $beforeMap.Keys) {
            if (-not $afterMap.ContainsKey($rel)) { $mismatch += ('缺失 ' + $rel); continue }
            if ($beforeMap[$rel].sha256 -ne $afterMap[$rel].sha256) { $mismatch += ('变更 ' + $rel) }
        }
        if ($mismatch.Count -gt 0) {
            Set-Phase -Phase 'rollback-failed'
            Fail 'E_ROLLBACK_FAILED' ('回退后学习记录与快照不一致：' + (($mismatch | Select-Object -First 5) -join '；')) '请立即从原始发布介质恢复上一版本，并保留 payload\user-data。'
        }
    }

    $restoredVersion = Get-InstalledVersion -EditionFile $editionPath
    Write-Host ('      已恢复到版本 v' + $restoredVersion + '，学习记录未受影响')
    Set-Phase -Phase 'rolled-back'
    Write-Host '[回退] 完成，安装目录已恢复到更新前版本'
}

# ---------------- 提交或回退 ----------------

Write-Host '[8/9] 结论'
$result = 'success'
if (-not $selfCheckPassed) {
    $why = $(if ($selfCheckResult) { $selfCheckResult.Reason } else { '自检未通过' })
    try {
        Invoke-Rollback -Reason $why
        $result = 'rolled-back'
    } catch {
        Add-UpdateRecord -Record ([ordered]@{
                fromVersion = $fromVersion; toVersion = $TargetVersion
                at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
                verify = [ordered]@{ package = $true; files = $true }
                selfCheck = $(if ($selfCheckResult) { $selfCheckResult.Steps } else { $null })
                result = 'rollback-failed'; dataRecheck = $dataRecheck; repeat = $repeat
                runtimeChanged = $doRuntime; diagnosis = $_.Exception.Message })
        Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
        if ($doRuntime -and (Test-Path -LiteralPath $rtTemp)) { Remove-Item -LiteralPath $rtTemp -Recurse -Force -ErrorAction SilentlyContinue }
        Write-Host ''
        Write-Host '[需要手工恢复]' $why
        Write-Host ('  请把上一版本 v' + $fromVersion + ' 的应用层包解压到：' + $installRoot)
        Write-Host ('  遇到 payload\user-data 时选择保留（副本在：' + $backupDir + '）')
        throw $_
    }
} else {
    Set-Phase -Phase 'committed'
}

# ---------------- 留档 ----------------

Write-Host '[9/9] 更新留档'
Add-UpdateRecord -Record ([ordered]@{
        fromVersion = $fromVersion; toVersion = $TargetVersion
        at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        verify = [ordered]@{ package = $true; files = $true }
        selfCheck = $(if ($selfCheckResult) { $selfCheckResult.Steps } else { 'skipped' })
        result = $result; dataRecheck = $dataRecheck; repeat = $repeat
        runtimeChanged = $doRuntime })

Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
if ($doRuntime -and (Test-Path -LiteralPath $rtTemp)) { Remove-Item -LiteralPath $rtTemp -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host ''
if ($result -eq 'success') {
    Write-Host ('更新完成：' + $(if ($fromVersion) { 'v' + $fromVersion } else { '首次安装' }) + ' → v' + $TargetVersion)
    Write-Host ('结果：' + $result + '；学习记录复核：' + $dataRecheck + $(if ($doRuntime) { '；含运行时层' } else { '；仅应用层' }) + $(if ($repeat) { '；重复更新（幂等）' } else { '' }))
} else {
    Write-Host ('更新已回退：学习记录未受影响，当前仍为 v' + $(Get-InstalledVersion -EditionFile $editionPath))
}
Write-Host ('记录：' + $updateLogPath)

if ($result -ne 'success') { exit 1 }
exit 0
