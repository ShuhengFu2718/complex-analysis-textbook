<#
.SYNOPSIS
    装配 Electron 运行时到 Dist_Windows 根，并把 electron.exe 重命名为 CourseApp.exe。

.DESCRIPTION
    经镜像（默认 https://npmmirror.com/mirrors/electron/，默认 github 源不可达）获取
    electron@44.7.2 二进制 dist/（约 367 MB / 73 文件），复制到 OutputDir 根。
    重命名主 exe：electron.exe → CourseApp.exe（tasks N-2/D11）；异常时回退保留 electron.exe。
    留存 sha256 摘要与镜像来源到 docs/debug-evidence/stage-electron.json。

.PARAMETER Mirror
    Electron 二进制镜像 URL。

.PARAMETER OutputDir
    交付输出目录（Dist_Windows 根）。

.PARAMETER ElectronVersion
    Electron 版本，默认 44.7.2。

.PARAMETER SkipIfPresent
    若 OutputDir 已存在 CourseApp.exe（或 electron.exe）则跳过下载与复制。
#>
[CmdletBinding()]
param(
    [string]$Mirror = 'https://npmmirror.com/mirrors/electron/',
    [Parameter(Mandatory = $true)][string]$OutputDir,
    [string]$ElectronVersion = '44.7.2',
    [switch]$SkipIfPresent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)
$ev = Join-Path $OutputDir 'docs\debug-evidence'
$targetExe = Join-Path $OutputDir 'CourseApp.exe'
$fallbackExe = Join-Path $OutputDir 'electron.exe'

if ($SkipIfPresent -and ((Test-Path -LiteralPath $targetExe) -or (Test-Path -LiteralPath $fallbackExe))) {
    Write-Output '[stage-electron] 已存在主 exe，跳过（-SkipIfPresent）'
    return
}

function Invoke-Native {
    param([string]$Exe, [string[]]$Arguments, [string]$WorkDir)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location $WorkDir
    try {
        & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host $_ }
        return $LASTEXITCODE
    } finally {
        Pop-Location
        $ErrorActionPreference = $prev
    }
}

New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
New-Item -ItemType Directory -Path $ev -Force | Out-Null

$work = Join-Path $env:TEMP 'electron-stage'
if (-not (Test-Path -LiteralPath $work)) { New-Item -ItemType Directory -Path $work -Force | Out-Null }

$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue)
if (-not $npm) { throw '未找到 npm.cmd（需系统 Node/npm 参与装配）' }
$node = (Get-Command node.exe -ErrorAction SilentlyContinue)
if (-not $node) { throw '未找到 node.exe' }

Write-Output ("[stage-electron] npm install electron@{0} ..." -f $ElectronVersion)
Set-Content -LiteralPath (Join-Path $work 'package.json') -Value '{"name":"electron-stage","version":"1.0.0","private":true}' -Encoding UTF8
$rc = Invoke-Native -Exe $npm.Source -Arguments @('install', "electron@$ElectronVersion", '--no-audit', '--no-fund') -WorkDir $work
if ($rc -ne 0) { throw "npm install electron 失败（退出码 $rc）" }

$distSrc = Join-Path $work 'node_modules\electron\dist'
if (-not (Test-Path -LiteralPath (Join-Path $distSrc 'electron.exe'))) {
    Write-Output '[stage-electron] dist 未随 npm install 就绪，改用镜像手动下载 ...'
    $env:ELECTRON_MIRROR = $Mirror
    $installJs = Join-Path $work 'node_modules\electron\install.js'
    if (-not (Test-Path -LiteralPath $installJs)) { throw '未找到 electron/install.js' }
    $rc = Invoke-Native -Exe $node.Source -Arguments @($installJs) -WorkDir (Join-Path $work 'node_modules\electron')
    if ($rc -ne 0) {
        throw "Electron 二进制下载失败（镜像 $Mirror 不可达）。替代获取指引：设置 ELECTRON_MIRROR 或手工放置 dist/ 后重跑。"
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $distSrc 'electron.exe'))) {
    throw "Electron dist 缺失（$distSrc\electron.exe 不存在）"
}

Write-Output '[stage-electron] 复制 dist/ 到 OutputDir ...'
$prev = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$robolog = Join-Path $ev 'stage-electron-robocopy.log'
& robocopy $distSrc $OutputDir /E /R:2 /W:2 /NP /NFL /NDL /LOG:$robolog | Out-Null
$rcRobo = $LASTEXITCODE
$ErrorActionPreference = $prev
if ($rcRobo -ge 8) { throw "robocopy 复制 Electron dist 失败（退出码 $rcRobo）" }

# 重命名主 exe（N-2/D11）
$renamed = $false
$srcExe = Join-Path $OutputDir 'electron.exe'
if (Test-Path -LiteralPath $srcExe) {
    Move-Item -LiteralPath $srcExe -Destination $targetExe -Force
    $renamed = $true
    Write-Output '[stage-electron] 主 exe 重命名：electron.exe → CourseApp.exe'
}

# 核验与证据
$fileCount = (Get-ChildItem -LiteralPath $OutputDir -Recurse -File -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notmatch '\\docs\\' -and $_.FullName -notmatch '\\payload\\' -and $_.FullName -notmatch '\\runtime\\' }).Count
$mainExe = if (Test-Path -LiteralPath $targetExe) { $targetExe } else { $fallbackExe }
$exeHash = (Get-FileHash -LiteralPath $mainExe -Algorithm SHA256).Hash

$evidence = [ordered]@{
    component       = 'electron'
    version         = $ElectronVersion
    mirror          = $Mirror
    downloadedAt    = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    mainExe         = (Split-Path -Leaf $mainExe)
    renamedFromExe  = $renamed
    rootFileCount   = $fileCount
    sha256          = @{ (Split-Path -Leaf $mainExe) = $exeHash }
}
$evidencePath = Join-Path $ev 'stage-electron.json'
[System.IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))

if (-not (Test-Path -LiteralPath (Join-Path $OutputDir 'resources'))) { throw 'Electron resources/ 目录缺失' }
Write-Output ("[stage-electron] 完成：主 exe={0}，根文件数={1}，证据={2}" -f (Split-Path -Leaf $mainExe), $fileCount, $evidencePath)
return