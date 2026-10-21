# version-lib.ps1 —— 版本号校验共享函数（单一实现）
#
# 约定：
#   1. 本文件只提供纯函数，不执行任何副作用；由 pack-release.ps1 / publish.ps1 以点源方式引用。
#   2. 函数内日志一律 Write-Host；函数只 return 单个对象或布尔值，禁止 Write-Output 输出日志。
#   3. 本文件不复制进发布包。
#   4. 版本号只允许在仓库根 VERSION 中人工修改（单一事实源）。

Set-StrictMode -Version 2.0

# 版本号格式：三段式数字，禁止 v 前缀、禁止两段式、禁止预发布后缀。
$script:VersionPattern = '^\d+\.\d+\.\d+$'

<#
.SYNOPSIS
    判断版本号是否为合法三段式。
.DESCRIPTION
    合法示例 1.6.0；非法示例 v1.6.0、1.6、1.6.0.1、1.6.0-beta。
#>
function Test-VersionFormat {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]
        [AllowEmptyString()]
        [string]$Version
    )

    if ([string]::IsNullOrWhiteSpace($Version)) { return $false }
    return [bool]([regex]::IsMatch($Version.Trim(), $script:VersionPattern))
}

<#
.SYNOPSIS
    比较两个三段式版本号。
.OUTPUTS
    -1 表示 A 小于 B；0 表示相等；1 表示 A 大于 B。
#>
function Compare-Version {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$A,
        [Parameter(Mandatory = $true)][string]$B
    )

    if (-not (Test-VersionFormat -Version $A)) { throw "E_VERSION_FORMAT: 版本号格式非法：$A" }
    if (-not (Test-VersionFormat -Version $B)) { throw "E_VERSION_FORMAT: 版本号格式非法：$B" }

    $pa = $A.Trim().Split('.') | ForEach-Object { [int]$_ }
    $pb = $B.Trim().Split('.') | ForEach-Object { [int]$_ }

    for ($i = 0; $i -lt 3; $i++) {
        if ($pa[$i] -lt $pb[$i]) { return -1 }
        if ($pa[$i] -gt $pb[$i]) { return 1 }
    }
    return 0
}

<#
.SYNOPSIS
    读取版本记录，返回已发布版本中的最大值；记录为空时返回 $null。
#>
function Get-LatestReleasedVersion {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$VersionsPath
    )

    if (-not (Test-Path -LiteralPath $VersionsPath)) { return $null }

    $raw = [System.IO.File]::ReadAllText($VersionsPath, [System.Text.Encoding]::UTF8)
    if ([string]::IsNullOrWhiteSpace($raw)) { return $null }

    $doc = $raw | ConvertFrom-Json
    if ($null -eq $doc.versions) { return $null }

    $latest = $null
    foreach ($item in @($doc.versions)) {
        if ($null -eq $item) { continue }
        if ($item.status -ne '已发布') { continue }
        if (-not (Test-VersionFormat -Version ([string]$item.version))) { continue }
        if ($null -eq $latest) { $latest = [string]$item.version; continue }
        if ((Compare-Version -A ([string]$item.version) -B $latest) -gt 0) { $latest = [string]$item.version }
    }
    return $latest
}

<#
.SYNOPSIS
    断言新版本严格大于已发布的最大版本。
.DESCRIPTION
    记录为空时（首次发布）视为通过。
#>
function Assert-VersionGreaterThan {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$Version,
        [Parameter(Mandatory = $true)][string]$VersionsPath
    )

    if (-not (Test-VersionFormat -Version $Version)) { throw "E_VERSION_FORMAT: 版本号格式非法：$Version" }

    $latest = Get-LatestReleasedVersion -VersionsPath $VersionsPath
    if ($null -eq $latest) {
        return [pscustomobject]@{ Ok = $true; Latest = $null; Version = $Version }
    }
    if ((Compare-Version -A $Version -B $latest) -le 0) {
        throw "E_VERSION_CONFLICT: 新版本 $Version 不高于最后发布版本 $latest"
    }
    return [pscustomobject]@{ Ok = $true; Latest = $latest; Version = $Version }
}

<#
.SYNOPSIS
    断言版本标签与版本号一致（tag 必须等于 v + version）。
#>
function Assert-TagConsistent {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$Version,
        [Parameter(Mandatory = $true)][string]$Tag
    )

    if (-not (Test-VersionFormat -Version $Version)) { throw "E_VERSION_FORMAT: 版本号格式非法：$Version" }
    $expected = 'v' + $Version.Trim()
    if ($Tag -ne $expected) {
        throw "E_TAG_MISMATCH: 标签 $Tag 与版本号 $Version 不一致（应为 $expected）"
    }
    return $true
}