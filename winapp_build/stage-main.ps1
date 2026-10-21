<#
.SYNOPSIS
    装配主进程层：winapp_build\main-src → Dist_Windows\resources\app。

.DESCRIPTION
    复制 main-src/** 到 resources/app/**（保持 lib/、assets/ 结构）；
    不含 node_modules（主进程只用 Electron/Node 内置模块，无第三方依赖）。
    不改 Electron 既有 resources/ 内容（只新增 app/ 子目录）。

.PARAMETER MainSrc
    主进程源码开发位（winapp_build\main-src）。

.PARAMETER ResourcesApp
    目标（<OutputDir>\resources\app）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$MainSrc,
    [Parameter(Mandatory = $true)][string]$ResourcesApp
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$MainSrc = [System.IO.Path]::GetFullPath($MainSrc)
$ResourcesApp = [System.IO.Path]::GetFullPath($ResourcesApp)
if (-not (Test-Path -LiteralPath $MainSrc)) { throw "主进程源码不存在：$MainSrc" }

New-Item -ItemType Directory -Path $ResourcesApp -Force | Out-Null
$log = Join-Path $env:TEMP 'stage-main-robocopy.log'
$prev = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& robocopy $MainSrc $ResourcesApp /E /XD node_modules /R:2 /W:2 /NP /NFL /NDL /LOG:$log | Out-Null
$rc = $LASTEXITCODE
$ErrorActionPreference = $prev
if ($rc -ge 8) { throw "robocopy 主进程层失败（退出码 $rc，日志 $log）" }

$required = @(
    'package.json', 'main.js', 'preload.js',
    'lib\paths.js', 'lib\logger.js', 'lib\port-probe.js', 'lib\env-builder.js',
    'lib\backend-host.js', 'lib\error-page.js', 'lib\window.js',
    'assets\icon.ico', 'assets\error.html'
)
foreach ($rel in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $ResourcesApp $rel))) {
        throw "主进程核验失败：缺失 $rel"
    }
}

$pkg = Get-Content -LiteralPath (Join-Path $ResourcesApp 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($pkg.main -ne 'main.js') { throw "package.json 的 main 字段应为 main.js，实际 $($pkg.main)" }

Write-Output '[stage-main] 完成：主进程层核验通过（7 个 lib 模块 + assets 齐备）'
return