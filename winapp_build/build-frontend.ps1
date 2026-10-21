<#
.SYNOPSIS
    在指定 Web 根执行前端依赖安装与 vite build，产出 dist/。

.DESCRIPTION
    依赖安装：npm install（离线兜底 --prefer-offline）。构建：npx vite build
    （vite.config.js 已声明 build.outDir='dist'）。
    构建期把 TEMP/TMP 指向 WebRoot 内的 .tmp-build，规避 Windows 下 esbuild 在 %TEMP%
    删除临时二进制被拒（Access is denied，见 docs/debug-ledger.md WIN-DBG-01）。
    额外：检索 dist 产物内是否硬编码 5175（决定 D3 端口策略是否回退固定端口）。

.PARAMETER WebRoot
    前端工程根（含 package.json / vite.config.js）。

.PARAMETER SkipIfPresent
    若 <WebRoot>\dist\index.html 已存在则跳过。

.PARAMETER EvDir
    证据目录。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$WebRoot,
    [string]$EvDir = '',
    [switch]$SkipIfPresent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$WebRoot = [System.IO.Path]::GetFullPath($WebRoot)
$dist = Join-Path $WebRoot 'dist'
if ($SkipIfPresent -and (Test-Path -LiteralPath (Join-Path $dist 'index.html'))) {
    Write-Output '[build-frontend] dist 已存在，跳过（-SkipIfPresent）'
    return
}
if (-not (Test-Path -LiteralPath (Join-Path $WebRoot 'package.json'))) {
    throw "前端工程无效：$WebRoot\package.json 不存在"
}

function Invoke-Native {
    param([string]$Exe, [string[]]$Arguments, [string]$WorkDir)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location $WorkDir
    try {
        & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host $_ }
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
        $ErrorActionPreference = $prev
    }
    return $code
}

$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue)
if (-not $npm) { throw '未找到 npm.cmd' }
$npx = (Get-Command npx.cmd -ErrorAction SilentlyContinue)
if (-not $npx) { throw '未找到 npx.cmd' }

# 规避 Windows esbuild 临时目录删除失败（WIN-DBG-01）
$tmpBuild = Join-Path $WebRoot '.tmp-build'
New-Item -ItemType Directory -Path $tmpBuild -Force | Out-Null
$oldTemp = $env:TEMP
$oldTmp = $env:TMP
$env:TEMP = $tmpBuild
$env:TMP = $tmpBuild

try {
    Write-Output '[build-frontend] npm install ...'
    $rc = Invoke-Native -Exe $npm.Source -Arguments @('install', '--no-audit', '--no-fund') -WorkDir $WebRoot
    if ($rc -ne 0) {
        Write-Output '[build-frontend] npm install 失败，尝试离线缓存回退 ...'
        $rc = Invoke-Native -Exe $npm.Source -Arguments @('install', '--no-audit', '--no-fund', '--prefer-offline') -WorkDir $WebRoot
        if ($rc -ne 0) { throw "npm install 失败（退出码 $rc）" }
    }

    Write-Output '[build-frontend] npx vite build ...'
    $rc = Invoke-Native -Exe $npx.Source -Arguments @('vite', 'build') -WorkDir $WebRoot
    if ($rc -ne 0) { throw "vite build 失败（退出码 $rc）" }
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
    if (Test-Path -LiteralPath $tmpBuild) {
        Remove-Item -LiteralPath $tmpBuild -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$indexHtml = Join-Path $dist 'index.html'
if (-not (Test-Path -LiteralPath $indexHtml)) { throw "构建产物缺失：$indexHtml" }

# 硬编码端口检索（D3/RK-9 证据）
$portHits = @()
$prev = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$portHits = Select-String -Path (Join-Path $dist '*') -Pattern '5175' -SimpleMatch -ErrorAction SilentlyContinue
$ErrorActionPreference = $prev

$distM = Get-ChildItem -LiteralPath $dist -Recurse -File -Force | Measure-Object -Property Length -Sum
if (-not [string]::IsNullOrWhiteSpace($EvDir)) {
    New-Item -ItemType Directory -Path $EvDir -Force | Out-Null
    $evidence = [ordered]@{
        component    = 'frontend'
        webRoot      = $WebRoot
        distFileCount = $distM.Count
        distBytes    = $distM.Sum
        portHardcode5175Hits = @($portHits).Count
        generatedAt  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    $evidencePath = Join-Path $EvDir 'frontend-build.json'
    [System.IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
    Write-Output ("[build-frontend] 证据：$evidencePath（5175 硬编码命中 {0}）" -f @($portHits).Count)
}

Write-Output ("[build-frontend] 完成：dist {0} 文件 / {1:N1} MB" -f $distM.Count, ($distM.Sum / 1MB))
return