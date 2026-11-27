<#
.SYNOPSIS
    载荷装配（v1.6.0 剖面）：把 Channal_5_Windows 前后端与 Channal_3_Content 内容镜像为 payload。

.DESCRIPTION
    v1.6.0 载荷布局（与 beta2 剖面不同：1.6.0 后端按内容目录直接读取教材，不使用 content-store）：

      payload/
      ├── webapp/web/dist/           前端构建产物（后端按 server/../web/dist 托管）
      ├── webapp/server/             后端（含 node_modules；edition.json 置为「本地版」）
      ├── Channal_3_Content/         教材正文 + 形式化实现（**不含 .lake**，v1.6.1 D2 裁剪）+ 题库 + 可视化
      ├── user-data/                 学习数据落位（空目录）
      └── logs/                      运行日志落位（空目录）

    排除开发期产物：临时目录（_attempt_tmp 等）、治理文档（COLLAB-LOG 等）、
    校验脚本（*.ps1）、构建日志（*.log）、打包流水线配置。
    全程只读源目录；目标 payload 先整目录清空（robocopy /MIR 空源），避免旧剖面残留。

.PARAMETER WebSrc
    前端源目录（Channal_5_Windows\web，需已存在 dist\index.html）。

.PARAMETER ServerSrc
    后端源目录（Channal_5_Windows\server）。

.PARAMETER ContentSrc
    内容源目录（Channal_3_Content）。

.PARAMETER PayloadRoot
    载荷目标根（<OutputDir>\payload）。

.PARAMETER EvDir
    证据目录（<OutputDir>\docs\debug-evidence）。

.PARAMETER Version
    写入 edition.json 的版本号；缺省时读取仓库根 VERSION。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$WebSrc,
    [Parameter(Mandatory = $true)][string]$ServerSrc,
    [Parameter(Mandatory = $true)][string]$ContentSrc,
    [Parameter(Mandatory = $true)][string]$PayloadRoot,
    [string]$EvDir = '',
    [string]$Version = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$WebSrc = [System.IO.Path]::GetFullPath($WebSrc)
$ServerSrc = [System.IO.Path]::GetFullPath($ServerSrc)
$ContentSrc = [System.IO.Path]::GetFullPath($ContentSrc)
$PayloadRoot = [System.IO.Path]::GetFullPath($PayloadRoot)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

foreach ($src in @($WebSrc, $ServerSrc, $ContentSrc)) {
    if (-not (Test-Path -LiteralPath $src)) { throw "载荷源缺失：$src" }
}
if (-not (Test-Path -LiteralPath (Join-Path $WebSrc 'dist\index.html'))) {
    throw "前端构建产物缺失：$WebSrc\dist\index.html（请先在前端目录执行 npm run build）"
}

if ([string]::IsNullOrWhiteSpace($Version)) {
    $versionFile = Join-Path (Split-Path $PSScriptRoot -Parent) 'VERSION'
    if (Test-Path -LiteralPath $versionFile) {
        $Version = ([System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)).Trim()
    }
}
if ([string]::IsNullOrWhiteSpace($Version)) { throw '版本号缺失：-Version 未提供且仓库根 VERSION 不可读' }

if ([string]::IsNullOrWhiteSpace($EvDir)) { $EvDir = Join-Path $env:TEMP 'payload-v16-evidence' }
New-Item -ItemType Directory -Path $EvDir -Force | Out-Null

function Invoke-Robocopy {
    param(
        [Parameter(Mandatory = $true)][string]$Source,
        [Parameter(Mandatory = $true)][string]$Destination,
        [Parameter(Mandatory = $true)][string]$LogName,
        [string[]]$ExcludeDirs = @(),
        [string[]]$ExcludeFiles = @(),
        [switch]$Mirror
    )
    $logPath = Join-Path $EvDir $LogName
    $argv = @()
    $argv += $Source
    $argv += $Destination
    if ($Mirror) { $argv += '/MIR' } else { $argv += '/E' }
    $argv += @('/R:2', '/W:2', '/NP', '/NFL', '/NDL', ('/LOG:' + $logPath))
    if ($ExcludeDirs.Count -gt 0) { $argv += '/XD'; $argv += $ExcludeDirs }
    if ($ExcludeFiles.Count -gt 0) { $argv += '/XF'; $argv += $ExcludeFiles }
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & robocopy @argv | Out-Null
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($rc -ge 8) {
        throw ("robocopy 失败（退出码 {0}）：{1} → {2}（日志 {3}）" -f $rc, $Source, $Destination, $logPath)
    }
    Write-Output ("[stage-payload-v16] robocopy {0} → {1}（退出码 {2}）" -f (Split-Path -Leaf $Source), (Split-Path -Leaf $Destination), $rc)
}

# ---- 0. 清空目标（旧剖面残留防护）----
New-Item -ItemType Directory -Path $PayloadRoot -Force | Out-Null
$emptySrc = Join-Path $env:TEMP ('c5-empty-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $emptySrc -Force | Out-Null
try {
    Invoke-Robocopy -Source $emptySrc -Destination $PayloadRoot -LogName 'payload-purge.log' -Mirror
} finally {
    Remove-Item -LiteralPath $emptySrc -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 1. 前端（dist 产物 + index.html）----
Invoke-Robocopy -Source $WebSrc -Destination (Join-Path $PayloadRoot 'webapp\web') -LogName 'payload-web.log' `
    -ExcludeDirs @((Join-Path $WebSrc 'node_modules'), (Join-Path $WebSrc 'src'))

# ---- 2. 后端（保留 node_modules；排除学习数据与开发日志）----
Invoke-Robocopy -Source $ServerSrc -Destination (Join-Path $PayloadRoot 'webapp\server') -LogName 'payload-server.log' `
    -ExcludeDirs @((Join-Path $ServerSrc 'data')) `
    -ExcludeFiles @('*.log', '*.out', '_*.mjs', '_*.out')

# ---- 3. 内容（教材 + 形式化实现 + 题库 + 可视化）----
# v1.6.1（D2 载荷激进裁剪）：02_形式化实现\.lake（Lean 构建缓存，实测 8.6 GB / 17 万+ 文件）
# **整目录不随发** —— 用户本机自配 Lean 环境（见 docs/环境配置.md）；Chapters/*.lean 源文件
# 保留（特色功能 = 形式化内容展示）。
$impl = Join-Path $ContentSrc '02_形式化实现'
Invoke-Robocopy -Source $ContentSrc -Destination (Join-Path $PayloadRoot 'Channal_3_Content') -LogName 'payload-content.log' `
    -ExcludeDirs @(
        (Join-Path $ContentSrc '00_生产规范'),
        (Join-Path $impl '_attempt_tmp'),
        (Join-Path $impl '_proof_verification'),
        (Join-Path $impl '_quiz_tmp'),
        (Join-Path $impl '.lake')
    ) `
    -ExcludeFiles @(
        'ch02-baseline.log', '*.log', '*.ps1', '*.out',
        'COLLAB-LOG.md', 'FORM-DEBT-LEDGER.md', '验证报告.md',
        'codearts-pipeline.yaml', '.lake.lock'
    )

# ---- 4. 环境配置指南随包（v1.6.1 / D2：Lean 环境用户自配置，FE-7 降级横幅链接目标）----
$envGuideSrc = Join-Path (Split-Path $PSScriptRoot -Parent) 'docs\环境配置.md'
if (Test-Path -LiteralPath $envGuideSrc) {
    New-Item -ItemType Directory -Force -Path (Join-Path $PayloadRoot 'docs') | Out-Null
    Copy-Item -LiteralPath $envGuideSrc -Destination (Join-Path $PayloadRoot 'docs\环境配置.md') -Force
    Write-Output '[stage-payload-v16] 已随包 docs/环境配置.md'
} else {
    Write-Warning ('[stage-payload-v16] 未找到环境配置指南（' + $envGuideSrc + '），跳过随包')
}

# ---- 5. 发行版标识置为「本地版」（桌面单机形态）----
$edition = [ordered]@{
    edition         = 'local'
    identity        = 'local-file'
    dataManagement  = $true
    about           = [ordered]@{
        version       = $Version
        editionLabel  = '本地版'
        dataLocations = @('本机学习记录')
        purgeNote     = '本版为本地版：可通过工具栏「设置 → 数据管理」按类清除学习数据（清除后不可恢复，身份标识保留）。'
    }
}
$editionPath = Join-Path $PayloadRoot 'webapp\server\edition.json'
[System.IO.File]::WriteAllText($editionPath, ($edition | ConvertTo-Json -Depth 6), $utf8NoBom)
Write-Output '[stage-payload-v16] edition.json 已置为本地版'

# ---- 6. 数据与日志落位（空目录，robocopy 不保留空目录）----
New-Item -ItemType Directory -Path (Join-Path $PayloadRoot 'user-data') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $PayloadRoot 'logs') -Force | Out-Null

# ---- 7. 核验 ----
$checks = @(
    'webapp\web\dist\index.html',
    'webapp\server\index.js',
    'webapp\server\node_modules',
    'webapp\server\edition.json',
    'Channal_3_Content\01_教材正文',
    'Channal_3_Content\02_形式化实现\lakefile.lean',
    'Channal_3_Content\02_形式化实现\lean-toolchain',
    'Channal_3_Content\02_形式化实现\Chapters',
    'Channal_3_Content\03_步骤元数据\proof-ir',
    'Channal_3_Content\03_步骤元数据\quiz-bank',
    'Channal_3_Content\03_步骤元数据\chapter-tasks',
    'Channal_3_Content\03_步骤元数据\logic-bank',
    'Channal_3_Content\06_可视化',
    'user-data',
    'logs'
)
foreach ($c in $checks) {
    if (-not (Test-Path -LiteralPath (Join-Path $PayloadRoot $c))) { throw "载荷核验失败：缺失 $c" }
}

# v1.6.1 载荷口径核验：.lake 整目录不随发；Chapters/*.lean 源保留（特色功能面）
if (Test-Path -LiteralPath (Join-Path $PayloadRoot 'Channal_3_Content\02_形式化实现\.lake')) {
    throw '载荷核验失败：02_形式化实现\.lake 不应随发（D2 裁剪口径）'
}
$chaptersLean = Get-ChildItem -LiteralPath (Join-Path $PayloadRoot 'Channal_3_Content\02_形式化实现\Chapters') -Filter '*.lean' -File -ErrorAction SilentlyContinue
if (-not $chaptersLean -or $chaptersLean.Count -le 0) {
    throw '载荷核验失败：Chapters/*.lean 源文件未保留（特色功能面受损）'
}

$m = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
Write-Output ("[stage-payload-v16] 完成：payload {0} 文件 / {1:N1} MB（version={2}）" -f $m.Count, ($m.Sum / 1MB), $Version)

$evidence = [ordered]@{
    component    = 'payload'
    profile      = 'v16'
    version      = $Version
    webSrc       = $WebSrc
    serverSrc    = $ServerSrc
    contentSrc   = $ContentSrc
    payloadRoot  = $PayloadRoot
    fileCount    = $m.Count
    bytes        = $m.Sum
    generatedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}
[System.IO.File]::WriteAllText((Join-Path $EvDir 'stage-payload.json'), ($evidence | ConvertTo-Json -Depth 6), $utf8NoBom)
return