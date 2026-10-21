# checksums.ps1 —— 发布包校验值清单的生成与复核（单一实现）
#
# 文件契约（checksums.sha256，UTF-8 无 BOM、LF 换行）：
#   # package: <zip 文件名>
#   # package-sha256: <64 hex>
#   # generated: <ISO8601 UTC>
#   # algorithm: sha256
#   <64 hex>  <相对路径>        ← 两个空格分隔；路径以 / 分隔、相对包根、按 Ordinal 排序
#
# 约束：
#   1. 首部 # 行不计入条目；不登记目录、不登记清单自身。
#   2. 条目集合必须与目标内文件集合一一对应；空清单拒绝。
#   3. 路径禁止绝对路径、禁止含 ..、禁止含 server/data、禁止含 .lake。
#   4. 生成与复核共用同一遍历与规范化实现，保证结论可复现（generated 行不参与比较）。
#   5. 全程离线：仅使用本地文件系统与内置 SHA-256，不引用任何网络模块。
#
# 用法：
#   powershell -File checksums.ps1 -Action Generate -Target <zip|dir> [-Manifest <path>]
#   powershell -File checksums.ps1 -Action Verify   -Target <zip|dir> -Manifest <path>

param(
    [Parameter(Mandatory = $true)][ValidateSet('Generate', 'Verify')][string]$Action,
    [Parameter(Mandatory = $true)][string]$Target,
    [string]$Manifest = '',
    [string]$Algorithm = 'sha256'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$script:MaxReported = 200

# ---------------- 通用工具 ----------------

function Get-Sha256Hex {
    param([Parameter(Mandatory = $true)][string]$Path)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        $bytes = $sha.ComputeHash($stream)
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Get-StreamSha256Hex {
    param([Parameter(Mandatory = $true)]$Stream)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = $sha.ComputeHash($Stream)
    } finally {
        $sha.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

# 路径规范化：统一 / 分隔、去掉前导 ./、保留大小写
function Convert-ToManifestPath {
    param([Parameter(Mandatory = $true)][string]$RelativePath)
    $p = $RelativePath.Replace('\', '/')
    while ($p.StartsWith('./')) { $p = $p.Substring(2) }
    return $p.TrimStart('/')
}

# 路径合法性：绝对路径 / .. 越界 / 受保护区 / 缓存区一律拒绝
function Assert-ManifestPath {
    param([Parameter(Mandatory = $true)][string]$RelativePath)

    if ([System.IO.Path]::IsPathRooted($RelativePath)) {
        throw ('E_PATH_ESCAPE: 清单路径为绝对路径：' + $RelativePath)
    }
    $segments = $RelativePath.Split('/')
    if ($segments -contains '..') {
        throw ('E_PATH_ESCAPE: 清单路径含上级引用：' + $RelativePath)
    }
    if ($RelativePath -eq 'server/data' -or $RelativePath.StartsWith('server/data/')) {
        throw ('E_PATH_ESCAPE: 清单路径位于受保护数据区：' + $RelativePath)
    }
    if ($RelativePath -eq '.lake' -or $RelativePath.StartsWith('.lake/') -or
        $RelativePath -like '*/.lake' -or $RelativePath -like '*/.lake/*' -or
        $RelativePath -like '*/.lake.lock') {
        throw ('E_PATH_ESCAPE: 清单路径位于构建缓存区：' + $RelativePath)
    }
}

# ---------------- 目标枚举 ----------------

function Get-ZipEntries {
    param([Parameter(Mandatory = $true)][string]$ZipPath)

    $entries = New-Object System.Collections.ArrayList
    $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
        foreach ($entry in $zip.Entries) {
            if ([string]::IsNullOrEmpty($entry.Name)) { continue }   # 目录条目
            $rel = Convert-ToManifestPath -RelativePath $entry.FullName
            Assert-ManifestPath -RelativePath $rel
            $stream = $entry.Open()
            try { $hash = Get-StreamSha256Hex -Stream $stream } finally { $stream.Dispose() }
            $null = $entries.Add([pscustomobject]@{
                RelativePath = $rel
                SizeBytes    = $entry.Length
                Sha256       = $hash
            })
        }
    } finally {
        $zip.Dispose()
    }
    return $entries
}

function Get-DirEntries {
    param([Parameter(Mandatory = $true)][string]$RootDir)

    $entries = New-Object System.Collections.ArrayList
    $rootFull = [System.IO.Path]::GetFullPath($RootDir).TrimEnd('\', '/')

    $stack = New-Object System.Collections.Stack
    $stack.Push($rootFull)
    while ($stack.Count -gt 0) {
        $dir = [string]$stack.Pop()
        foreach ($sub in [System.IO.Directory]::GetDirectories($dir)) {
            $name = [System.IO.Path]::GetFileName($sub)
            $parentName = [System.IO.Path]::GetFileName($dir)
            # 显式剪枝：不进入缓存区、受保护数据区与运行期状态区
            $isProtectedData = ($name -eq 'data') -and ($parentName -eq 'server')
            if ($name -eq '.lake' -or $name -eq '.update-state' -or $name -eq '.cache' -or $isProtectedData) { continue }
            $stack.Push($sub)
        }
        foreach ($file in [System.IO.Directory]::GetFiles($dir)) {
            $rel = Convert-ToManifestPath -RelativePath $file.Substring($rootFull.Length)
            Assert-ManifestPath -RelativePath $rel
            $entries.Add([pscustomobject]@{
                RelativePath = $rel
                SizeBytes    = (New-Object System.IO.FileInfo $file).Length
                Sha256       = (Get-Sha256Hex -Path $file)
            }) | Out-Null
        }
    }
    return $entries
}

function Get-TargetEntries {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (Test-Path -LiteralPath $Path -PathType Container) {
        return Get-DirEntries -RootDir $Path
    }
    if (Test-Path -LiteralPath $Path -PathType Leaf) {
        if ([System.IO.Path]::GetExtension($Path).ToLowerInvariant() -ne '.zip') {
            throw ('E_TARGET_MISSING: 目标既不是目录也不是 zip 文件：' + $Path)
        }
        return Get-ZipEntries -ZipPath $Path
    }
    throw ('E_TARGET_MISSING: 目标不存在：' + $Path)
}

# ---------------- 清单读写 ----------------

function Write-ManifestFile {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$PackageName,
        [Parameter(Mandatory = $true)][string]$PackageSha256,
        [Parameter(Mandatory = $true)]$Entries
    )


    $comparer = [System.StringComparer]::Ordinal
    $list = New-Object System.Collections.ArrayList
    foreach ($e in $Entries) { $null = $list.Add($e) }
    $array = $list.ToArray()
    [Array]::Sort($array, [System.Comparison[object]]{
            param($a, $b)
            return $comparer.Compare([string]$a.RelativePath, [string]$b.RelativePath)
        })

    $sb = New-Object System.Text.StringBuilder
    $null = $sb.Append('# package: ' + $PackageName + "`n")
    $null = $sb.Append('# package-sha256: ' + $PackageSha256 + "`n")
    $null = $sb.Append('# generated: ' + [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ') + "`n")
    $null = $sb.Append('# algorithm: ' + 'sha256' + "`n")
    foreach ($e in $array) {
        $null = $sb.Append($e.Sha256 + '  ' + $e.RelativePath + "`n")
    }

    [System.IO.File]::WriteAllText($Path, $sb.ToString(), (New-Object System.Text.UTF8Encoding $false))
}

function Read-ManifestFile {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path)) { throw ('E_MANIFEST_MISSING: 清单不存在：' + $Path) }

    $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
    $lines = $text -split "`r?`n"

    $header = @{}
    $entries = New-Object System.Collections.ArrayList
    foreach ($line in $lines) {
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        if ($line.StartsWith('#')) {
            $body = $line.Substring(1).Trim()
            $idx = $body.IndexOf(':')
            if ($idx -gt 0) {
                $header[$body.Substring(0, $idx).Trim()] = $body.Substring($idx + 1).Trim()
            }
            continue
        }
        $m = [regex]::Match($line, '^([0-9a-fA-F]{64})  (.+)$')
        if (-not $m.Success) { throw ('E_MANIFEST_INVALID: 条目格式非法：' + $line) }
        $rel = Convert-ToManifestPath -RelativePath $m.Groups[2].Value
        Assert-ManifestPath -RelativePath $rel
        $null = $entries.Add([pscustomobject]@{
            RelativePath = $rel
            Sha256       = $m.Groups[1].Value.ToLowerInvariant()
        })
    }

    if ($entries.Count -eq 0) { throw ('E_MANIFEST_EMPTY: 清单不含任何条目：' + $Path) }
    return [pscustomobject]@{
        Header  = $header
        Entries = $entries
    }
}

# ---------------- 动作 ----------------

if ($Algorithm -ne 'sha256') {
    throw ('E_ALGORITHM_UNSUPPORTED: 暂不支持该校验算法：' + $Algorithm)
}
if (-not (Test-Path -LiteralPath $Target)) {
    throw ('E_TARGET_MISSING: 目标不存在：' + $Target)
}
$targetFull = [System.IO.Path]::GetFullPath($Target)
$isZip = Test-Path -LiteralPath $targetFull -PathType Leaf

$t0 = [DateTime]::UtcNow

if ($Action -eq 'Generate') {
    if ([string]::IsNullOrWhiteSpace($Manifest)) {
        $dir = if ($isZip) { [System.IO.Path]::GetDirectoryName($targetFull) } else { $targetFull }
        $Manifest = Join-Path $dir 'checksums.sha256'
    }
    $Manifest = [System.IO.Path]::GetFullPath($Manifest)

    $entries = Get-TargetEntries -Path $targetFull
    if ($entries.Count -eq 0) { throw ('E_MANIFEST_EMPTY: 目标内没有任何文件：' + $targetFull) }

    # 自检：无重复路径
    $seen = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::Ordinal)
    foreach ($e in $entries) {
        if (-not $seen.Add($e.RelativePath)) {
            throw ('E_MANIFEST_DUPLICATE: 目标内存在重复路径：' + $e.RelativePath)
        }
    }

    if ($isZip) {
        $packageName = [System.IO.Path]::GetFileName($targetFull)
        $packageSha = Get-Sha256Hex -Path $targetFull
    } else {
        $packageName = [System.IO.Path]::GetFileName($targetFull.TrimEnd('\', '/'))
        $packageSha = ''
    }

    Write-ManifestFile -Path $Manifest -PackageName $packageName -PackageSha256 $packageSha -Entries $entries

    $elapsed = ([DateTime]::UtcNow - $t0).TotalMilliseconds
    $totalBytes = 0
    foreach ($e in $entries) { $totalBytes += $e.SizeBytes }
    Write-Host ('清单已生成：' + $Manifest)
    Write-Host ('  条目数 ' + $entries.Count + '，总字节 ' + $totalBytes + '，耗时 ' + [Math]::Round($elapsed) + ' ms')
    if (-not $isZip) { Write-Host '  注意：目录模式不登记整包摘要（package-sha256 留空）' }
    exit 0
}

# Verify
if ([string]::IsNullOrWhiteSpace($Manifest)) {
    throw 'E_MANIFEST_MISSING: 复核模式必须提供 -Manifest'
}
$Manifest = [System.IO.Path]::GetFullPath($Manifest)
$manifestData = Read-ManifestFile -Path $Manifest

$problems = New-Object System.Collections.ArrayList

# ① 整包摘要（仅 zip）
if ($isZip) {
    $expectedPackage = [string]$manifestData.Header['package-sha256']
    if (-not [string]::IsNullOrWhiteSpace($expectedPackage)) {
        $actualPackage = Get-Sha256Hex -Path $targetFull
        if ($actualPackage -ne $expectedPackage.ToLowerInvariant()) {
            $null = $problems.Add('整包摘要不符：期望 ' + $expectedPackage + '，实际 ' + $actualPackage)
        }
    }
}

# ② 逐文件
$actualEntries = Get-TargetEntries -Path $targetFull
$actualMap = @{}
foreach ($e in $actualEntries) { $actualMap[$e.RelativePath] = $e }

$manifestMap = @{}
foreach ($e in $manifestData.Entries) { $manifestMap[$e.RelativePath] = $e }

foreach ($rel in $manifestMap.Keys) {
    if (-not $actualMap.ContainsKey($rel)) {
        $null = $problems.Add('缺失文件：' + $rel)
        continue
    }
    if ($actualMap[$rel].Sha256 -ne $manifestMap[$rel].Sha256) {
        $null = $problems.Add('摘要不符：' + $rel)
    }
}
foreach ($rel in $actualMap.Keys) {
    if (-not $manifestMap.ContainsKey($rel)) {
        $null = $problems.Add('多余文件：' + $rel)
    }
}

$elapsed = ([DateTime]::UtcNow - $t0).TotalMilliseconds

if ($problems.Count -gt 0) {
    Write-Host ('校验失败：' + $problems.Count + ' 项差异（耗时 ' + [Math]::Round($elapsed) + ' ms）')
    $shown = 0
    foreach ($p in $problems) {
        if ($shown -ge $script:MaxReported) {
            Write-Host ('  …其余 ' + ($problems.Count - $script:MaxReported) + ' 项省略')
            break
        }
        Write-Host ('  - ' + $p)
        $shown++
    }
    exit 1
}

Write-Host ('整包 + ' + $manifestData.Entries.Count + ' 个文件校验通过（耗时 ' + [Math]::Round($elapsed) + ' ms）')
exit 0