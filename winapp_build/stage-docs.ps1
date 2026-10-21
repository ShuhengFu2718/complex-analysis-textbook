<#
.SYNOPSIS
    装配交付侧文档层：许可收集（T-4.1）+ 用户说明（T-4.2）+ 规范映射（T-4.3）+ 安装扩展点（T-4.4）。

.DESCRIPTION
    把 docs-src 下的文档模板复制到 <OutputDir>\docs\，并从装配产物中收集内嵌组件的许可文件
    （Electron / Lean / Mathlib / MinGit，N-7）。许可文件缺失时生成含来源与许可类型的声明。

.PARAMETER OutputDir
    交付输出目录（Dist_Windows 根）。

.PARAMETER DocsSrc
    文档模板源目录（winapp_build\docs-src）。

.PARAMETER MathlibLicensePath
    Mathlib 许可文件路径。缺省按 beta2 剖面（payload\formal\.lake\packages\mathlib\LICENSE）；
    v16 剖面（Channal_3_Content\02_形式化实现\.lake\packages\mathlib\LICENSE）由主编排显式传入。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$OutputDir,
    [Parameter(Mandatory = $true)][string]$DocsSrc,
    [string]$MathlibLicensePath = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)
$DocsSrc = [System.IO.Path]::GetFullPath($DocsSrc)
if ([string]::IsNullOrWhiteSpace($MathlibLicensePath)) {
    $candidates = @(
        (Join-Path $OutputDir 'payload\Channal_3_Content\02_形式化实现\.lake\packages\mathlib\LICENSE'),
        (Join-Path $OutputDir 'payload\formal\.lake\packages\mathlib\LICENSE')
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { $MathlibLicensePath = $candidate; break }
    }
    if ([string]::IsNullOrWhiteSpace($MathlibLicensePath)) { $MathlibLicensePath = $candidates[-1] }
}
$docsDir = Join-Path $OutputDir 'docs'
$licDir = Join-Path $docsDir 'licenses'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
New-Item -ItemType Directory -Path $licDir -Force | Out-Null

# ---- 文档模板 ----
foreach ($name in @('README-使用说明.md', 'compliance-mapping.md', 'installer-extension.md')) {
    $src = Join-Path $DocsSrc $name
    if (-not (Test-Path -LiteralPath $src)) { throw "文档模板缺失：$src" }
    Copy-Item -LiteralPath $src -Destination (Join-Path $docsDir $name) -Force
    Write-Output "[stage-docs] 复制 $name"
}

# ---- 许可收集 ----
function Copy-License {
    param([string]$Source, [string]$TargetName, [string]$Component)
    if (Test-Path -LiteralPath $Source) {
        Copy-Item -LiteralPath $Source -Destination (Join-Path $licDir $TargetName) -Force
        Write-Output "[stage-docs] 许可已收集：$Component"
        return $true
    }
    Write-Output "[stage-docs] 许可源缺失：$Component（$Source）"
    return $false
}

$collected = [ordered]@{}
$collected['Lean'] = Copy-License -Source (Join-Path $OutputDir 'runtime\lean\LICENSE') -TargetName 'Lean-LICENSE.txt' -Component 'Lean'
$collected['MinGit'] = Copy-License -Source (Join-Path $OutputDir 'runtime\git\LICENSE.txt') -TargetName 'MinGit-LICENSE.txt' -Component 'MinGit'
$collected['Mathlib'] = Copy-License -Source $MathlibLicensePath -TargetName 'Mathlib-LICENSE.txt' -Component 'Mathlib'

$electronLic = Join-Path $env:TEMP 'electron-stage\node_modules\electron\LICENSE'
$collected['Electron'] = Copy-License -Source $electronLic -TargetName 'Electron-LICENSE.txt' -Component 'Electron'

# Electron 兜底声明（源不可用时）
if (-not $collected['Electron']) {
    $electronNotice = @"
Electron —— 许可声明（MIT License）

本交付包内嵌 Electron 运行时（版本 44.7.2），二进制来源：
https://npmmirror.com/mirrors/electron/

Electron 以 MIT License 发布：
Copyright (c) Electron contributors
Copyright (c) 2013-2020 GitHub Inc.

完整许可文本见 https://github.com/electron/electron/blob/main/LICENSE
"@
    [System.IO.File]::WriteAllText((Join-Path $licDir 'Electron-NOTICE.txt'), $electronNotice, $utf8NoBom)
    Write-Output '[stage-docs] Electron 许可以声明形式登记（源不可用）'
}

# 汇总清单
$summary = [ordered]@{
    component   = 'licenses'
    generatedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    collected   = $collected
    files       = (Get-ChildItem -LiteralPath $licDir -File | ForEach-Object { $_.Name })
}
[System.IO.File]::WriteAllText((Join-Path $licDir 'licenses-index.json'), ($summary | ConvertTo-Json -Depth 6), $utf8NoBom)

Write-Output ("[stage-docs] 完成：许可目录 {0} 个文件" -f @($summary.files).Count)
return