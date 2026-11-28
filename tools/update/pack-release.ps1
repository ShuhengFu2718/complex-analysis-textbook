# pack-release.ps1 —— 发布包生成器
#
# 流水线（任一阶段失败即中止并清理半成品，不写版本记录）：
#   ① 版本校验（三段式 + 严格递增）
#   ② 更新说明检查（四段齐备 + 净化）
#   ③ 前端产物检查
#   ④ 生成发行目录（调用 pack-local.ps1 -ReleaseMode）
#   ⑤ 注入包内只读资产
#   ⑥ 边界与内容类别扫描
#   ⑦ 压缩为 zip
#   ⑧ 生成校验值清单
#   ⑨ 二次独立复核
#   ⑩ 汇总待上传附件目录
#
# 用法：
#   powershell -File tools\update\pack-release.ps1 [-Version <X.Y.Z>] [-NotesPath <path>] [-OutDir <dir>] [-SkipBuild] [-SourceDataDir <dir>]

param(
    [string]$Version = '',
    [string]$NotesPath = '',
    [string]$OutDir = '',
    [switch]$SkipBuild,
    [string]$SourceDataDir = '',
    [string]$RuntimeNodePath = '',
    [switch]$WithoutRuntime
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$appRoot = Join-Path $repoRoot 'Channal_5_Windows'
$buildRoot = if ([string]::IsNullOrWhiteSpace($OutDir)) { Join-Path $repoRoot 'build' } else { [System.IO.Path]::GetFullPath($OutDir) }
$stageDir = Join-Path $buildRoot 'stage'
$reportDir = Join-Path $buildRoot 'reports'
$uploadDir = Join-Path $buildRoot 'release-upload'

. (Join-Path $PSScriptRoot 'version-lib.ps1')

$versionsPath = Join-Path $repoRoot 'release\versions.json'
$versionFile = Join-Path $repoRoot 'VERSION'
$checksumsScript = Join-Path $PSScriptRoot 'checksums.ps1'
$verifyNotes = Join-Path $PSScriptRoot 'verify-notes.mjs'

# ---------------- ① 版本校验 ----------------

Write-Host '[1/10] 版本校验'

if (-not (Test-Path -LiteralPath $versionFile)) { throw 'E_VERSION_FORMAT: 仓库根缺少版本号文件（VERSION）' }
$fileVersion = ([System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)).Trim()

if ([string]::IsNullOrWhiteSpace($Version)) {
    $Version = $fileVersion
} elseif ($Version -ne $fileVersion) {
    throw ('E_VERSION_CONFLICT: 命令行版本 ' + $Version + ' 与版本号文件 ' + $fileVersion + ' 不一致')
}

if (-not (Test-VersionFormat -Version $Version)) {
    throw ('E_VERSION_FORMAT: 版本号不是三段式：' + $Version)
}
$null = Assert-VersionGreaterThan -Version $Version -VersionsPath $versionsPath
Write-Host ('      版本 ' + $Version + ' 通过')

# ---------------- ② 更新说明 ----------------

Write-Host '[2/10] 更新说明检查'

if ([string]::IsNullOrWhiteSpace($NotesPath)) {
    $NotesPath = Join-Path $repoRoot ('release\notes\v' + $Version + '.md')
} else {
    $NotesPath = [System.IO.Path]::GetFullPath($NotesPath)
}
if (-not (Test-Path -LiteralPath $NotesPath)) {
    throw ('E_NOTES_MISSING: 更新说明不存在：' + $NotesPath)
}

$notesText = [System.IO.File]::ReadAllText($NotesPath, [System.Text.Encoding]::UTF8)
$requiredSections = @('本次新增', '本次修复', '判卷准备状态', '更新步骤')
$missingSections = @()
foreach ($s in $requiredSections) {
    if ($notesText -notmatch ('(?m)^#{2,3}\s+.*' + [regex]::Escape($s))) { $missingSections += $s }
}
if ($missingSections.Count -gt 0) {
    throw ('E_NOTES_MISSING: 更新说明缺少段落：' + ($missingSections -join '、'))
}

$notesOut = & node $verifyNotes $NotesPath 2>&1
$notesCode = $LASTEXITCODE
if ($notesCode -ne 0) {
    foreach ($line in $notesOut) { Write-Host ('      ' + $line) }
    throw 'E_NOTES_MISSING: 更新说明未通过净化检查'
}
Write-Host '      说明四段齐备且通过净化'

# ---------------- ③ 前端产物 ----------------

Write-Host '[3/10] 前端产物检查'
$webDist = Join-Path $appRoot 'web\dist'
if (-not $SkipBuild) {
    if (-not (Test-Path -LiteralPath (Join-Path $webDist 'index.html'))) {
        $buildFrontend = Join-Path $repoRoot 'winapp_build\build-frontend.ps1'
        if (Test-Path -LiteralPath $buildFrontend) {
            Write-Host '      前端产物缺失，调用既有构建脚本'
            & powershell -NoProfile -ExecutionPolicy Bypass -File $buildFrontend
            if ($LASTEXITCODE -ne 0) { throw 'E_BUILD_MISSING: 前端构建失败' }
        }
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $webDist 'index.html'))) {
    throw 'E_BUILD_MISSING: 前端产物缺失（web\dist\index.html）'
}
Write-Host '      前端产物就绪'

# ---------------- ④ 生成发行目录 ----------------

Write-Host '[4/10] 生成发行目录'

if (Test-Path -LiteralPath $stageDir) { Remove-Item -LiteralPath $stageDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

$packLocal = Join-Path $appRoot 'pack-local.ps1'
$packArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $packLocal, '-ReleaseMode', '-OutDir', $stageDir)
if (-not [string]::IsNullOrWhiteSpace($SourceDataDir)) {
    $packArgs += @('-SourceDataDir', $SourceDataDir)
}

# 捕获子进程输出以便识别具体错误码：子进程把违规写 stderr，PS 5.1 会转成 ErrorRecord，
# 必须临时放宽错误偏好，否则 Stop 策略会在此中断（与 _test-boundary.ps1 同源问题）。
$packOutput = @()
$packCode = 0
$prevEA = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    $packOutput = @(& powershell @packArgs 2>&1)
    $packCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $prevEA
}
foreach ($line in $packOutput) { Write-Host $line }

if ($packCode -ne 0) {
    # 失败路径清理半成品发行目录（QA-01-release-008）：脚本头注声明「清理半成品」，
    # 但失败时遗留的空 build\stage 会让 tools/update/test-env.ps1 §⑤ 变成空检（检不到任何东西恒绿）。
    if (Test-Path -LiteralPath $stageDir) { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue }
    # 具体子码原样透出（QA-01-release-006）：E_SOURCE_DATA_DIRTY 是「源数据区非空」，
    # 与产物边界违规 E_BOUNDARY_VIOLATION 是两回事（见 tools/update/README.md 的处置口径），
    # 混用会把用户引向错误的处置动作。
    $packCodes = @()
    foreach ($line in $packOutput) {
        foreach ($m in [regex]::Matches([string]$line, 'E_[A-Z_]+')) { $packCodes += $m.Value }
    }
    if ($packCodes -contains 'E_SOURCE_DATA_DIRTY') {
        throw 'E_SOURCE_DATA_DIRTY: 源数据目录非空，发行目录生成已中止（详见上方输出）'
    }
    throw 'E_BOUNDARY_VIOLATION: 发行目录生成失败（详见上方输出）'
}

# ---------------- ⑤ 注入包内资产 ----------------

Write-Host '[5/10] 注入包内资产'

$assets = @(
    @{ Src = (Join-Path $repoRoot 'Channal_5_Windows\tools\verify-purity.mjs'); Dst = 'tools\verify-purity.mjs' },
    @{ Src = (Join-Path $repoRoot 'Channal_5_Windows\tools\verify-content.mjs'); Dst = 'tools\verify-content.mjs' },
    @{ Src = (Join-Path $repoRoot 'Channal_5_Windows\tools\run-legacy.mjs'); Dst = 'tools\run-legacy.mjs' },
    @{ Src = (Join-Path $repoRoot 'Channal_5_Windows\tools\run-v15.mjs'); Dst = 'tools\run-v15.mjs' },
    @{ Src = (Join-Path $repoRoot 'Channal_5_Windows\web\src\content\purity-lexicon.js'); Dst = 'tools\purity-lexicon.mjs' },
    @{ Src = (Join-Path $PSScriptRoot 'checksums.ps1'); Dst = 'tools\checksums.ps1' },
    @{ Src = (Join-Path $PSScriptRoot 'selfcheck.ps1'); Dst = 'tools\selfcheck.ps1' },
    @{ Src = (Join-Path $repoRoot 'release\registry.json'); Dst = 'release\registry.json' },
    @{ Src = (Join-Path $appRoot 'v15-registry.json'); Dst = 'v15-registry.json' },
    @{ Src = (Join-Path $repoRoot 'LICENSE'); Dst = 'LICENSE' },
    @{ Src = (Join-Path $appRoot 'verify-v15.mjs'); Dst = 'verify-v15.mjs' },
    @{ Src = $NotesPath; Dst = 'UPDATE-NOTES.md' }
)

$missingAssets = @()
foreach ($asset in $assets) {
    if (-not (Test-Path -LiteralPath $asset.Src)) { $missingAssets += $asset.Src; continue }
    $dstPath = Join-Path $stageDir $asset.Dst
    $dstParent = Split-Path $dstPath -Parent
    if (-not (Test-Path -LiteralPath $dstParent)) { New-Item -ItemType Directory -Force -Path $dstParent | Out-Null }
    Copy-Item -LiteralPath $asset.Src -Destination $dstPath -Force
}
if ($missingAssets.Count -gt 0) {
    throw ('E_ASSET_MISSING: 包内资产缺失：' + ($missingAssets -join '、'))
}

# 发行版 README 模板（优先打包模板，回退既有发行目录）
$readmeTemplate = Join-Path $appRoot 'packaging\README.md'
if (-not (Test-Path -LiteralPath $readmeTemplate)) { $readmeTemplate = Join-Path $repoRoot 'Channel5-Local\README.md' }
if (-not (Test-Path -LiteralPath $readmeTemplate)) {
    throw 'E_ASSET_MISSING: 发行版说明模板缺失（Channal_5_Windows\packaging\README.md）'
}
Copy-Item -LiteralPath $readmeTemplate -Destination (Join-Path $stageDir 'README.md') -Force

# ---------------- ⑤b 随行运行时（解压即可用） ----------------
#
# 发行包默认自带 node 运行时：解压到任意 Windows 10+ 机器即可启动，不依赖系统是否装了 node。
# 关闭方式：-WithoutRuntime（回退系统 PATH 中的 node，体积小但不再"随行可用"，publish ⑪ 会拦下）。
$runtimeDir = Join-Path $stageDir 'runtime'
if (-not (Test-Path -LiteralPath $runtimeDir)) { New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null }
$runtimeInfo = [ordered]@{ included = $false; version = ''; source = ''; sizeBytes = 0 }
if ($WithoutRuntime) {
    Write-Host '      随行运行时：已按 -WithoutRuntime 跳过（启动将依赖系统 PATH 中的 node）'
} else {
    $runtimeNodeSrc = ''
    if (-not [string]::IsNullOrWhiteSpace($RuntimeNodePath)) {
        if (-not (Test-Path -LiteralPath $RuntimeNodePath)) { throw ('E_RUNTIME_MISSING: 指定的运行时不存在：' + $RuntimeNodePath) }
        $runtimeNodeSrc = (Resolve-Path -LiteralPath $RuntimeNodePath).Path
    } else {
        foreach ($cand in @((Join-Path $env:ProgramFiles 'nodejs\node.exe'), (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe'))) {
            if ($cand -and (Test-Path -LiteralPath $cand)) { $runtimeNodeSrc = $cand; break }
        }
        if (-not $runtimeNodeSrc) {
            $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
            if ($nodeCmd -and $nodeCmd.Source -and (Test-Path -LiteralPath $nodeCmd.Source)) { $runtimeNodeSrc = $nodeCmd.Source }
        }
    }
    if (-not $runtimeNodeSrc) {
        throw 'E_RUNTIME_MISSING: 未找到 node 运行时；请用 -RuntimeNodePath 指定，或用 -WithoutRuntime 打小包'
    }
    # node --version 只写 stdout；不用 2>&1，避免在 $ErrorActionPreference = 'Stop' 下被 stderr 中断
    $runtimeVersion = [string](& $runtimeNodeSrc --version)
    if ([string]::IsNullOrWhiteSpace($runtimeVersion)) { throw ('E_RUNTIME_MISSING: 无法读取运行时版本：' + $runtimeNodeSrc) }
    $runtimeMajor = 0
    try { $runtimeMajor = [int]([regex]::Match($runtimeVersion, '\d+').Value) } catch { }
    if ($runtimeMajor -lt 18) { throw ('E_RUNTIME_VERSION: 运行时版本过低（需要 >=18）：' + $runtimeVersion) }

    Copy-Item -LiteralPath $runtimeNodeSrc -Destination (Join-Path $runtimeDir 'node.exe') -Force
    $runtimeSize = (Get-Item -LiteralPath (Join-Path $runtimeDir 'node.exe')).Length

    $runtimeNote = @(
        ('本发行包自带 node 运行时（node.exe ' + $runtimeVersion + '），解压即可离线启动，无需另行安装。'),
        '',
        ('来源：Node.js 官方发行版（https://nodejs.org，' + $runtimeVersion + '）'),
        '许可：Node.js 采用 MIT 许可，完整许可文本与第三方组件声明见同目录 LICENSE-node.txt。',
        '',
        '删除本目录下的 node.exe 后，启动脚本会回退使用系统 PATH 中的 node（需要 >=18）。'
    ) -join [Environment]::NewLine
    [System.IO.File]::WriteAllText((Join-Path $runtimeDir 'README-runtime.txt'), $runtimeNote, (New-Object System.Text.UTF8Encoding $false))

    # 随附 Node.js 官方许可文本：MIT 要求「随副本提供许可」，二进制分发必须带。
    $nodeLicenseSrc = Join-Path $repoRoot 'Channal_5_Windows\packaging\node-LICENSE.txt'
    if (-not (Test-Path -LiteralPath $nodeLicenseSrc)) { throw 'E_RUNTIME_LICENSE: 缺少 packaging\node-LICENSE.txt（运行时许可文本），拒绝打包' }
    Copy-Item -LiteralPath $nodeLicenseSrc -Destination (Join-Path $runtimeDir 'LICENSE-node.txt') -Force

    $runtimeInfo.included = $true
    $runtimeInfo.version = $runtimeVersion
    $runtimeInfo.source = $runtimeNodeSrc
    $runtimeInfo.sizeBytes = $runtimeSize
    Write-Host ('      随行运行时：node ' + $runtimeVersion + '（' + [Math]::Round($runtimeSize / 1MB, 1) + ' MB）')
}

# 包内不得含更新器
foreach ($forbidden in @('tools\apply-update.ps1', 'tools\pack-release.ps1', 'tools\publish.ps1', 'tools\verify-notes.mjs', 'tools\verify-release.mjs', 'tools\version-lib.ps1')) {
    if (Test-Path -LiteralPath (Join-Path $stageDir $forbidden)) {
        throw ('E_ASSET_MISSING: 包内不得包含更新或发布工具：' + $forbidden)
    }
}
Write-Host ('      已注入 ' + $assets.Count + ' 项资产与发行版说明')

# ---------------- ⑥ 边界与内容类别扫描 ----------------

Write-Host '[6/10] 边界与内容类别扫描'

$allFiles = Get-ChildItem -LiteralPath $stageDir -Recurse -Force -File -ErrorAction SilentlyContinue
$allDirs = Get-ChildItem -LiteralPath $stageDir -Recurse -Force -Directory -ErrorAction SilentlyContinue

$dataPaths = @()
$lakePaths = @()
$statePaths = @()
foreach ($p in @($allFiles) + @($allDirs)) {
    if ($null -eq $p) { continue }
    $rel = $p.FullName.Substring($stageDir.Length).Replace('\', '/').TrimStart('/')
    if ($rel -eq 'server/data' -or $rel.StartsWith('server/data/')) { $dataPaths += $rel }
    if ($rel -eq '.lake' -or $rel.StartsWith('.lake/') -or $rel -like '*/.lake' -or $rel -like '*/.lake# ' -or $rel -like '.lake.lock') { $lakePaths += $rel }
    if ($rel -eq '.update-state' -or $rel.StartsWith('.update-state/') -or $rel -like '*/.prev/*') { $statePaths += $rel }
}

$categoryChecks = @(
    @{ Name = '教材单元'; Path = (Join-Path $stageDir 'Channal_3_Content\01_教材正文\_units') },
    @{ Name = '可视化'; Path = (Join-Path $stageDir 'Channal_3_Content\06_可视化\index.yaml') },
    @{ Name = '形式化题库'; Path = (Join-Path $stageDir 'Channal_3_Content\03_步骤元数据\quiz-bank') },
    @{ Name = '逻辑题库'; Path = (Join-Path $stageDir 'Channal_3_Content\03_步骤元数据\logic-bank') },
    @{ Name = '业务代码'; Path = (Join-Path $stageDir 'server\index.js') },
    @{ Name = '前端产物'; Path = (Join-Path $stageDir 'web\dist\index.html') }
)
$missingCategories = @()
foreach ($c in $categoryChecks) {
    if (-not (Test-Path -LiteralPath $c.Path)) { $missingCategories += $c.Name; continue }
    if ((Get-Item -LiteralPath $c.Path).PSIsContainer) {
        $any = Get-ChildItem -LiteralPath $c.Path -Force -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -eq $any) { $missingCategories += $c.Name }
    }
}

$depMissing = @()
foreach ($dep in @('express', 'js-yaml')) {
    if (-not (Test-Path -LiteralPath (Join-Path $stageDir ('server\node_modules\' + $dep)))) { $depMissing += $dep }
}

$boundary = [pscustomobject]@{
    version            = $Version
    at                 = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    fileCount          = $allFiles.Count
    serverDataPaths    = $dataPaths.Count
    lakePaths          = $lakePaths.Count
    runtimeStatePaths  = $statePaths.Count
    missingCategories  = $missingCategories
    missingDependencies = $depMissing
    violations         = @($dataPaths + $lakePaths + $statePaths | Select-Object -First 200)
}
New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
$boundary | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $reportDir ('boundary-' + $Version + '.json')) -Encoding UTF8

if ($missingCategories.Count -gt 0) {
    throw ('E_CONTENT_CATEGORY_MISSING: 内容类别缺失：' + ($missingCategories -join '、'))
}
if ($depMissing.Count -gt 0) {
    throw ('E_ASSET_MISSING: 离线依赖缺失：' + ($depMissing -join '、'))
}
if ($dataPaths.Count -gt 0 -or $lakePaths.Count -gt 0 -or $statePaths.Count -gt 0) {
    $detail = @()
    foreach ($v in ($dataPaths + $lakePaths + $statePaths | Select-Object -First 200)) { $detail += ('  - ' + $v) }
    throw ('E_BOUNDARY_VIOLATION: 包边界违规' + [Environment]::NewLine + ($detail -join [Environment]::NewLine))
}
Write-Host ('      通过：文件 ' + $allFiles.Count + ' 个；数据区 0、缓存 0、运行期状态 0；六类内容齐备')

# ---------------- ⑦ 压缩 ----------------

Write-Host '[7/10] 压缩为发布包'

$zipName = 'Channel5-Local-v' + $Version + '.zip'
$zipPath = Join-Path $buildRoot $zipName
if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

try {
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $stageDir,
        $zipPath,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $false
    )
} catch {
    Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $stageDir) { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue }
    throw ('E_BUILD_MISSING: 压缩失败：' + $_.Exception.Message)
}

# 归一化条目时间戳（QA-01-release-009）：.NET 的 CreateFromDirectory 会把源文件 mtime 写进 zip，
# 而打包过程会重写少数文件（VERSION / server\edition.json / start.ps1 / runtime\放置说明.txt），
# 于是同一份源码连续两次打包的 zip 字节不同（实测 1077 条目中 4 条时间戳不同）⇒ 字节级不可复现。
# 归一化到固定时刻后，同一份源码两次打包产出**逐字节一致**，清单也随之可复现。
$zipFixedTime = (Get-Date '2000-01-01 00:00:00')
# 在副本上归一化：即使中途被占用或中断，正式 zip 也不会写到一半。
# 实测刚生成的 zip 会被其他进程短暂持有（"being used by another process"），故带重试。
$normalized = $false
$tmpZip = $zipPath + '.norm.tmp'
try {
    Copy-Item -LiteralPath $zipPath -Destination $tmpZip -Force
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            $zipArchive = [System.IO.Compression.ZipFile]::Open($tmpZip, [System.IO.Compression.ZipArchiveMode]::Update)
            try {
                foreach ($entry in $zipArchive.Entries) { $entry.LastWriteTime = $zipFixedTime }
            } finally { $zipArchive.Dispose() }
            $normalized = $true
            break
        } catch {
            if ($attempt -ge 3) { throw }
            Start-Sleep -Seconds 2
        }
    }
    Move-Item -LiteralPath $tmpZip -Destination $zipPath -Force
} catch {
    Write-Warning ('[pack-release] 条目时间戳归一化失败（功能不受影响，但字节级可复现性会退化）：' + $_.Exception.Message)
} finally {
    Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue
}
$zipSize = (Get-Item -LiteralPath $zipPath).Length
Write-Host ('      ' + $zipName + '（' + [Math]::Round($zipSize / 1MB, 2) + ' MB）')

# 打包事实报告：运行时是否随包、zip 体积、时间戳是否归一化（publish ⑪ 的依据）
$packReport = [pscustomobject]@{
    version             = $Version
    at                  = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    runtime             = $runtimeInfo
    zipName             = $zipName
    zipSizeBytes        = $zipSize
    timestampNormalized = $normalized
}
New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
$packReport | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $reportDir ('pack-' + $Version + '.json')) -Encoding UTF8

# ---------------- ⑧ 生成清单 ----------------

Write-Host '[8/10] 生成校验值清单'
$manifestPath = Join-Path $buildRoot 'checksums.sha256'
if (Test-Path -LiteralPath $manifestPath) { Remove-Item -LiteralPath $manifestPath -Force }

& powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Generate -Target $zipPath -Manifest $manifestPath
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $zipPath, $manifestPath -Force -ErrorAction SilentlyContinue
    throw 'E_MANIFEST_MISMATCH: 清单生成失败'
}

# ---------------- ⑨ 二次独立复核 ----------------

Write-Host '[9/10] 二次独立复核'
& powershell -NoProfile -ExecutionPolicy Bypass -File $checksumsScript -Action Verify -Target $zipPath -Manifest $manifestPath
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $zipPath, $manifestPath -Force -ErrorAction SilentlyContinue
    throw 'E_MANIFEST_MISMATCH: 二次复核未通过'
}

# ---------------- ⑩ 汇总待上传附件 ----------------

Write-Host '[10/10] 汇总待上传附件'
if (Test-Path -LiteralPath $uploadDir) { Remove-Item -LiteralPath $uploadDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $uploadDir | Out-Null

Copy-Item -LiteralPath $zipPath -Destination (Join-Path $uploadDir $zipName) -Force
Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $uploadDir 'checksums.sha256') -Force
Copy-Item -LiteralPath $NotesPath -Destination (Join-Path $uploadDir ('v' + $Version + '-notes.md')) -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'apply-update.ps1') -Destination (Join-Path $uploadDir 'apply-update.ps1') -Force -ErrorAction SilentlyContinue

Write-Host ''
Write-Host '发布包生成完成'
Write-Host ('  版本：' + $Version)
Write-Host ('  包：' + $zipPath)
Write-Host ('  清单：' + $manifestPath)
Write-Host ('  待上传目录：' + $uploadDir)
Write-Host ('  文件数：' + $allFiles.Count)