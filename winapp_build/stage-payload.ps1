<#
.SYNOPSIS
    载荷镜像：Output_Beta2 → Dist_Windows\payload，并在镜像内构建前端 dist/。

.DESCRIPTION
    逐层镜像（robocopy /E，保持 webapp/server/ 三级结构以使后端 PACKAGE_ROOT 上两级推导成立）。
    保留 .lake（R17 必含）、webapp/server/node_modules（拍板 #8）、test/（spec §7-5 默认纳入）。
    镜像后调用 build-frontend.ps1 在 payload/webapp/web 内产出 dist/，
    再删除 payload/webapp/web/node_modules（N-3，体积优化；server/node_modules 保留）。
    全程只读 Src（Output_Beta2 零修改）。

.PARAMETER Src
    上游交付包根（Output_Beta2）。

.PARAMETER PayloadRoot
    载荷目标根（<OutputDir>\payload）。

.PARAMETER EvDir
    证据目录（<OutputDir>\docs\debug-evidence）。

.PARAMETER SkipFrontendBuild
    跳过前端构建（复用已有 dist）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Src,
    [Parameter(Mandatory = $true)][string]$PayloadRoot,
    [string]$EvDir = '',
    [switch]$SkipFrontendBuild
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Src = [System.IO.Path]::GetFullPath($Src)
$PayloadRoot = [System.IO.Path]::GetFullPath($PayloadRoot)
if (-not (Test-Path -LiteralPath $Src)) { throw "上游载荷不存在：$Src" }
if (-not [string]::IsNullOrWhiteSpace($EvDir)) { New-Item -ItemType Directory -Path $EvDir -Force | Out-Null }

New-Item -ItemType Directory -Path $PayloadRoot -Force | Out-Null
$log = if ([string]::IsNullOrWhiteSpace($EvDir)) { Join-Path $env:TEMP 'payload-stage.log' } else { Join-Path $EvDir 'payload-stage.log' }

Write-Output "[stage-payload] robocopy 镜像 $Src → $PayloadRoot ..."
$prev = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& robocopy $Src $PayloadRoot /E /R:2 /W:2 /NP /NFL /NDL /LOG:$log | Out-Null
$rc = $LASTEXITCODE
$ErrorActionPreference = $prev
if ($rc -ge 8) { throw "robocopy 载荷镜像失败（退出码 $rc，日志 $log）" }
Write-Output "[stage-payload] robocopy 完成（退出码 $rc）"

$webRoot = Join-Path $PayloadRoot 'webapp\web'
if (-not $SkipFrontendBuild) {
    Write-Output '[stage-payload] 构建前端 dist/ ...'
    & (Join-Path $PSScriptRoot 'build-frontend.ps1') -WebRoot $webRoot -EvDir $EvDir
}

# 删除前端 node_modules（N-3）；保留 server/node_modules
$webNm = Join-Path $webRoot 'node_modules'
if (Test-Path -LiteralPath $webNm) {
    Write-Output '[stage-payload] 删除 payload/webapp/web/node_modules（N-3）'
    Remove-Item -LiteralPath $webNm -Recurse -Force
}

# 核验
$checks = @(
    (Join-Path $PayloadRoot 'docs\manifest.json'),
    (Join-Path $PayloadRoot 'formal\.lake'),
    (Join-Path $PayloadRoot 'webapp\web\dist\index.html'),
    (Join-Path $PayloadRoot 'webapp\server\index.js'),
    (Join-Path $PayloadRoot 'webapp\server\node_modules'),
    (Join-Path $PayloadRoot 'content\content-store.json'),
    (Join-Path $PayloadRoot 'user-data')
)
foreach ($c in $checks) {
    if (-not (Test-Path -LiteralPath $c)) { throw "载荷核验失败：缺失 $c" }
}
if (Test-Path -LiteralPath $webNm) { throw '载荷核验失败：webapp/web/node_modules 未被删除（N-3）' }

$m = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
Write-Output ("[stage-payload] 完成：payload {0} 文件 / {1:N1} MB" -f $m.Count, ($m.Sum / 1MB))
if (-not [string]::IsNullOrWhiteSpace($EvDir)) {
    $evidence = [ordered]@{
        component    = 'payload'
        src          = $Src
        payloadRoot  = $PayloadRoot
        fileCount    = $m.Count
        bytes        = $m.Sum
        frontendBuilt = (-not $SkipFrontendBuild)
        generatedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    $evidencePath = Join-Path $EvDir 'stage-payload.json'
    [System.IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
}
return