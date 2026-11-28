# Channel 5 本地版打包脚本：生成 Channel5-Local 发行目录
#
# 边界约定（发布模式下强制）：
#   1. 源数据目录（server\data）非空时拒绝打包 —— 那是开发机的真实学习数据，不得进入发行包。
#   2. 目标目录若已是安装目录（server\data 非空）则拒绝清空，避免误删使用者数据。
#   3. 复制 server 时排除 data、日志、依赖缓存；保留 node_modules 以保证离线解压即用。
#   4. 复制 02_形式化实现 时排除 .lake 构建缓存与临时目录。
#   5. 版本号从仓库根 VERSION 读取并注入 server\edition.json（三段式，不带 v 前缀）。
#   6. 打包完成后做全包边界扫描：server\data=0、.lake=0、四类内容齐备。
#
# 更新流程 = 覆盖解压新发行包，且【不要覆盖】server\data\（学习者数据保留）。
#
# 用法：
#   powershell -File pack-local.ps1                       # 调试打包（可含缓存）
#   powershell -File pack-local.ps1 -ReleaseMode           # 发布打包（强制排除缓存）
#   powershell -File pack-local.ps1 -OutDir <dir>          # 指定输出目录
#   powershell -File pack-local.ps1 -SourceDataDir <dir>   # 指定源数据目录（仅用于非空判定）

param(
    [switch]$IncludeLake,
    [switch]$ReleaseMode,
    [string]$OutDir = '',
    [string]$SourceDataDir = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$repoRoot = Split-Path $PSScriptRoot -Parent
if ([string]::IsNullOrWhiteSpace($OutDir)) { $OutDir = Join-Path $repoRoot 'Channel5-Local' }
$out = [System.IO.Path]::GetFullPath($OutDir)

if ([string]::IsNullOrWhiteSpace($SourceDataDir)) {
    $sourceData = Join-Path $repoRoot 'Channal_5_Windows\server\data'
} else {
    $sourceData = [System.IO.Path]::GetFullPath($SourceDataDir)
}

# 发布模式与"包含缓存"互斥：发布包绝不允许带缓存
if ($ReleaseMode -and $IncludeLake) {
    throw 'E_LAKE_IN_RELEASE: 发布模式不得包含构建缓存（-ReleaseMode 与 -IncludeLake 互斥）'
}

# ---------------- 通用工具 ----------------

# 递归复制，按目录名剪枝（不进入被排除目录，避免遍历 .lake 等大目录）
function Copy-TreeRecursive {
    param(
        [Parameter(Mandatory = $true)][string]$SrcDir,
        [Parameter(Mandatory = $true)][string]$DstDir,
        [string[]]$ExcludeDirNames = @(),
        [string[]]$ExcludeFilePatterns = @(),
        [Parameter(Mandatory = $true)][ref]$Stats
    )

    $items = Get-ChildItem -LiteralPath $SrcDir -Force -ErrorAction SilentlyContinue
    foreach ($item in $items) {
        if ($item.PSIsContainer) {
            if ($ExcludeDirNames -contains $item.Name) {
                $Stats.Value.SkippedDirs = $Stats.Value.SkippedDirs + 1
                continue
            }
            $childDst = Join-Path $DstDir $item.Name
            if (-not (Test-Path -LiteralPath $childDst)) {
                New-Item -ItemType Directory -Force -Path $childDst | Out-Null
            }
            Copy-TreeRecursive -SrcDir $item.FullName -DstDir $childDst `
                -ExcludeDirNames $ExcludeDirNames -ExcludeFilePatterns $ExcludeFilePatterns -Stats $Stats
            continue
        }

        $skip = $false
        foreach ($pattern in $ExcludeFilePatterns) {
            if ($item.Name -like $pattern) { $skip = $true; break }
        }
        if ($skip) {
            $Stats.Value.SkippedFiles = $Stats.Value.SkippedFiles + 1
            continue
        }

        if (-not (Test-Path -LiteralPath $DstDir)) {
            New-Item -ItemType Directory -Force -Path $DstDir | Out-Null
        }
        Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $DstDir $item.Name) -Force
        $Stats.Value.Files = $Stats.Value.Files + 1
    }
}

# 目录是否含任何条目（文件或子目录）
function Test-DirHasEntries {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $false }
    $any = Get-ChildItem -LiteralPath $Path -Force -ErrorAction SilentlyContinue | Select-Object -First 1
    return ($null -ne $any)
}

# ---------------- 前置检查（2.1 / 2.7） ----------------

Write-Host '[0/6] 前置检查'

# 2.1 源数据目录非空 → 拒绝打包
if (Test-DirHasEntries -Path $sourceData) {
    throw ('E_SOURCE_DATA_DIRTY: 源数据目录非空（' + $sourceData + '）。这是开发机的真实学习数据，' +
        '请先移出仓库再打包；发布完成后再移回。')
}
Write-Host '      源数据目录为空或不存在，通过'

# 2.7 目标目录若已是安装目录 → 拒绝清空
$targetData = Join-Path $out 'server\data'
if (Test-DirHasEntries -Path $targetData) {
    throw ('E_TARGET_IS_INSTALL_DIR: 目标目录是安装目录而非构建目录（' + $targetData + ' 非空）。' +
        '请先备份并移走数据，或改用 -OutDir 指定新的构建目录。')
}
Write-Host '      目标目录不是安装目录，通过'

# ---------------- 版本号（2.6） ----------------

$versionFile = Join-Path $repoRoot 'VERSION'
if (-not (Test-Path -LiteralPath $versionFile)) {
    throw 'E_VERSION_FORMAT: 仓库根缺少版本号文件（VERSION）'
}
$pkgVersion = ([System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)).Trim()
if (-not [regex]::IsMatch($pkgVersion, '^\d+\.\d+\.\d+$')) {
    throw ('E_VERSION_FORMAT: 版本号不是三段式：' + $pkgVersion)
}
Write-Host ('      版本号 ' + $pkgVersion)

# ---------------- 清理并重建目标目录 ----------------

# 保留 start.ps1 / README.md：优先沿用目标目录已有内容；全新构建目录则从打包模板复制
$keep = @{}
foreach ($f in @('start.ps1', 'README.md')) {
    $p = Join-Path $out $f
    if (Test-Path -LiteralPath $p) {
        $keep[$f] = [System.IO.File]::ReadAllText($p)
        continue
    }
    $template = Join-Path $PSScriptRoot ('packaging\' + $f)
    if (Test-Path -LiteralPath $template) {
        $keep[$f] = [System.IO.File]::ReadAllText($template)
    }
}
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force }
New-Item -ItemType Directory -Force -Path $out | Out-Null
foreach ($f in $keep.Keys) {
    [System.IO.File]::WriteAllText((Join-Path $out $f), $keep[$f], (New-Object System.Text.UTF8Encoding $true))
}

# ---------------- 1. server（2.2 / 2.3 / 2.6） ----------------

Write-Host '[1/6] server（业务代码 + 依赖，不含 data）'

$serverSrc = Join-Path $repoRoot 'Channal_5_Windows\server'
$serverDst = Join-Path $out 'server'
New-Item -ItemType Directory -Force -Path $serverDst | Out-Null

$serverStats = [pscustomobject]@{ Files = 0; SkippedDirs = 0; SkippedFiles = 0 }
Copy-TreeRecursive -SrcDir $serverSrc -DstDir $serverDst `
    -ExcludeDirNames @('data', '.cache') `
    -ExcludeFilePatterns @('*.log', '*.tmp', '_e2e.out', '_vj_local.out', '_vl.out') `
    -Stats ([ref]$serverStats)
Write-Host ('      已复制 ' + $serverStats.Files + ' 个文件；跳过目录 ' + $serverStats.SkippedDirs + ' 个、文件 ' + $serverStats.SkippedFiles + ' 个')

# 2.6 覆写发行版配置（版本号来自 VERSION，三段式）
$pkgEdition = @"
{
  "edition": "local",
  "identity": "local-file",
  "dataManagement": true,
  "about": {
    "version": "$pkgVersion",
    "editionLabel": "本地版",
    "dataLocations": ["本机学习记录"],
    "purgeNote": "本版为本地版：可通过工具栏「设置 → 数据管理」按类清除学习数据（清除后不可恢复，身份标识保留）。"
  }
}
"@
[System.IO.File]::WriteAllText((Join-Path $serverDst 'edition.json'), $pkgEdition, (New-Object System.Text.UTF8Encoding $false))

# 包根写入版本号（与注入值一致）
[System.IO.File]::WriteAllText((Join-Path $out 'VERSION'), $pkgVersion + "`n", (New-Object System.Text.UTF8Encoding $false))

# 2.3 不再创建空 data 目录：首次启动由服务端自动创建
Write-Host '      未创建 data 目录（首次启动自动创建）'

# ---------------- 2. web/dist ----------------

Write-Host '[2/6] web/dist（前端构建产物）'
$webDist = Join-Path $repoRoot 'Channal_5_Windows\web\dist'
if (-not (Test-Path -LiteralPath (Join-Path $webDist 'index.html'))) {
    throw 'E_BUILD_MISSING: 前端构建产物缺失（Channal_5_Windows\web\dist\index.html），请先构建前端'
}
$webStats = [pscustomobject]@{ Files = 0; SkippedDirs = 0; SkippedFiles = 0 }
Copy-TreeRecursive -SrcDir $webDist -DstDir (Join-Path $out 'web\dist') -Stats ([ref]$webStats)
Write-Host ('      已复制 ' + $webStats.Files + ' 个文件')

# ---------------- 3. 课程内容（2.4） ----------------

Write-Host '[3/6] 课程内容（教材正文 / 形式化实现 / 元数据 / 可视化）'
$cc = Join-Path $repoRoot 'Channal_3_Content'

$contentDirs = @(
    @{ Src = '01_教材正文'; Dst = 'Channal_3_Content\01_教材正文' },
    @{ Src = '03_步骤元数据\proof-ir'; Dst = 'Channal_3_Content\03_步骤元数据\proof-ir' },
    @{ Src = '03_步骤元数据\quiz-bank'; Dst = 'Channal_3_Content\03_步骤元数据\quiz-bank' },
    @{ Src = '03_步骤元数据\chapter-tasks'; Dst = 'Channal_3_Content\03_步骤元数据\chapter-tasks' },
    @{ Src = '03_步骤元数据\logic-bank'; Dst = 'Channal_3_Content\03_步骤元数据\logic-bank' },
    @{ Src = '06_可视化'; Dst = 'Channal_3_Content\06_可视化' }
)
foreach ($d in $contentDirs) {
    $srcPath = Join-Path $cc $d.Src
    if (-not (Test-Path -LiteralPath $srcPath)) {
        throw ('E_CONTENT_CATEGORY_MISSING: 内容目录缺失：' + $d.Src)
    }
    $st = [pscustomobject]@{ Files = 0; SkippedDirs = 0; SkippedFiles = 0 }
    Copy-TreeRecursive -SrcDir $srcPath -DstDir (Join-Path $out $d.Dst) `
        -ExcludeFilePatterns @('*.log') -Stats ([ref]$st)
    Write-Host ('      ' + $d.Src + ' -> ' + $st.Files + ' 个文件')
}

# 2.4 形式化实现：排除 .lake 构建缓存与临时目录
$faiSrc = Join-Path $cc '02_形式化实现'
if (-not (Test-Path -LiteralPath $faiSrc)) {
    throw 'E_CONTENT_CATEGORY_MISSING: 内容目录缺失：02_形式化实现'
}
$faiExcludeDirs = @('_attempt_tmp', '_proof_verification', '_quiz_tmp')
if (-not $IncludeLake) { $faiExcludeDirs += '.lake' }
$faiStats = [pscustomobject]@{ Files = 0; SkippedDirs = 0; SkippedFiles = 0 }
Copy-TreeRecursive -SrcDir $faiSrc -DstDir (Join-Path $out 'Channal_3_Content\02_形式化实现') `
    -ExcludeDirNames $faiExcludeDirs -ExcludeFilePatterns @('*.bak', '*.log', '.lake.lock') -Stats ([ref]$faiStats)
Write-Host ('      02_形式化实现 -> ' + $faiStats.Files + ' 个文件（跳过目录 ' + $faiStats.SkippedDirs + ' 个）')

if ($IncludeLake) {
    Write-Host '      警告：本次打包包含构建缓存，此包不得发布' -ForegroundColor Yellow
} else {
    Write-Host '      （已排除构建缓存：判卷需本机准备判卷环境，详见 README）'
}

# ---------------- 4. 启动脚本与说明 ----------------

Write-Host '[4/6] 启动脚本与说明（沿用目录内既有文件）'

# ---------------- 5. runtime 说明 ----------------

Write-Host '[5/6] runtime 说明（便携 node.exe 位置预留）'
New-Item -ItemType Directory -Force -Path (Join-Path $out 'runtime') | Out-Null
$runtimeNote = @'
本目录用于存放 node 运行时。正式发行包内已自带 node.exe（>=18，https://nodejs.org），
解压即可离线启动，无需另行安装。
若此处无 node.exe，启动脚本将回退使用系统 PATH 中的 node。
'@
[System.IO.File]::WriteAllText((Join-Path $out 'runtime\放置说明.txt'), $runtimeNote, (New-Object System.Text.UTF8Encoding $false))

# ---------------- 6. 边界扫描（2.8） ----------------

Write-Host '[6/6] 边界扫描'

$allFiles = Get-ChildItem -LiteralPath $out -Recurse -Force -File -ErrorAction SilentlyContinue
$allDirs = Get-ChildItem -LiteralPath $out -Recurse -Force -Directory -ErrorAction SilentlyContinue

$dataPaths = @()
foreach ($p in @($allFiles) + @($allDirs)) {
    if ($null -eq $p) { continue }
    $rel = $p.FullName.Substring($out.Length).Replace('\', '/').TrimStart('/')
    if ($rel -eq 'server/data' -or $rel.StartsWith('server/data/')) { $dataPaths += $rel }
}
$lakePaths = @()
foreach ($p in @($allFiles) + @($allDirs)) {
    if ($null -eq $p) { continue }
    $rel = $p.FullName.Substring($out.Length).Replace('\', '/').TrimStart('/')
    if ($rel -eq '.lake' -or $rel.StartsWith('.lake/') -or $rel -like '*/.lake' -or $rel -like '*/.lake# ' -or $rel -like '.lake.lock') { $lakePaths += $rel }
}
$statePaths = @()
foreach ($p in @($allFiles) + @($allDirs)) {
    if ($null -eq $p) { continue }
    $rel = $p.FullName.Substring($out.Length).Replace('\', '/').TrimStart('/')
    if ($rel.StartsWith('.update-state/') -or $rel -eq '.update-state' -or $rel -like '*/.prev/*') { $statePaths += $rel }
}

$violations = @()
if ($dataPaths.Count -gt 0) { $violations += ('server/data 路径 ' + $dataPaths.Count + ' 个') }
if ($lakePaths.Count -gt 0) { $violations += ('构建缓存路径 ' + $lakePaths.Count + ' 个') }
if ($statePaths.Count -gt 0) { $violations += ('运行期状态路径 ' + $statePaths.Count + ' 个') }

# 四类内容类别存在性
$categoryChecks = @(
    @{ Name = '教材单元'; Path = (Join-Path $out 'Channal_3_Content\01_教材正文\_units') },
    @{ Name = '可视化索引'; Path = (Join-Path $out 'Channal_3_Content\06_可视化\index.yaml') },
    @{ Name = '形式化题库'; Path = (Join-Path $out 'Channal_3_Content\03_步骤元数据\quiz-bank') },
    @{ Name = '章节任务清单'; Path = (Join-Path $out 'Channal_3_Content\03_步骤元数据\chapter-tasks') },
    @{ Name = '逻辑题库'; Path = (Join-Path $out 'Channal_3_Content\03_步骤元数据\logic-bank') },
    @{ Name = '业务代码'; Path = (Join-Path $out 'server\index.js') },
    @{ Name = '前端产物'; Path = (Join-Path $out 'web\dist\index.html') }
)
$missingCategories = @()
foreach ($c in $categoryChecks) {
    if (-not (Test-Path -LiteralPath $c.Path)) { $missingCategories += $c.Name }
    elseif ((Get-Item -LiteralPath $c.Path).PSIsContainer) {
        if (-not (Test-DirHasEntries -Path $c.Path)) { $missingCategories += $c.Name }
    }
}

if ($missingCategories.Count -gt 0) {
    throw ('E_CONTENT_CATEGORY_MISSING: 内容类别缺失：' + ($missingCategories -join '、'))
}
if ($violations.Count -gt 0) {
    $detail = @()
    $detail += $violations
    foreach ($v in ($dataPaths + $lakePaths + $statePaths | Select-Object -First 200)) { $detail += ('  - ' + $v) }
    throw ('E_BOUNDARY_VIOLATION: 包边界违规' + [Environment]::NewLine + ($detail -join [Environment]::NewLine))
}

Write-Host ('      通过：server/data=0、构建缓存=0、运行期状态=0、六类内容齐备')
Write-Host ('      包内文件总数 ' + $allFiles.Count + ' 个')

Write-Host ''
Write-Host ('打包完成：' + $out)
Write-Host ('版本：' + $pkgVersion)
Write-Host '更新流程 = 覆盖解压新发行包，且【不要覆盖】server\data\（学习者数据保留）。'