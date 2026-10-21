<#
.SYNOPSIS
    生成装配回执 Dist_Windows\docs\build-receipt.json（分层体积 + sha256 摘要）。

.DESCRIPTION
    逐层统计 fileCount 与 bytes：electron（根）/ runtime-lean / runtime-git / payload。
    字段按 design §2.5.1；输出 UTF-8 无 BOM。
    封装层文件（docs/**、resources/app/**、runtime/**）不纳入载荷清单，其完整性由本回执承接。

.PARAMETER OutputDir
    交付输出目录（Dist_Windows 根）。

.PARAMETER ElectronMirror
    Electron 镜像来源（写入回执）。

.PARAMETER PayloadSource
    载荷来源标注（默认 Output_Beta2；v16 剖面为 Channal_5_Windows + Channal_3_Content）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$OutputDir,
    [string]$ElectronMirror = 'https://npmmirror.com/mirrors/electron/',
    [string]$PayloadSource = 'Output_Beta2'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)

function Measure-Layer {
    param([string]$Layer, [string]$Path, [string]$Source)
    if (-not (Test-Path -LiteralPath $Path)) {
        return [ordered]@{ layer = $Layer; path = ''; fileCount = 0; bytes = 0; source = $Source }
    }
    $m = Get-ChildItem -LiteralPath $Path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
    return [ordered]@{ layer = $Layer; path = $Path; fileCount = $m.Count; bytes = $m.Sum; source = $Source }
}

# electron 根层：仅统计 OutputDir 根下的文件（不含子目录）
$rootFiles = Get-ChildItem -LiteralPath $OutputDir -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
$electronLayer = [ordered]@{
    layer = 'electron'; path = '.'; fileCount = $rootFiles.Count; bytes = $rootFiles.Sum; source = $ElectronMirror
}

$leanLayer = Measure-Layer -Layer 'runtime-lean' -Path (Join-Path $OutputDir 'runtime\lean') -Source 'portable-lean-4.34.1'
$gitLayer = Measure-Layer -Layer 'runtime-git' -Path (Join-Path $OutputDir 'runtime\git') -Source 'MinGit'
$payloadLayer = Measure-Layer -Layer 'payload' -Path (Join-Path $OutputDir 'payload') -Source $PayloadSource

$allM = Get-ChildItem -LiteralPath $OutputDir -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum

$digests = @{}
$mainExe = Join-Path $OutputDir 'CourseApp.exe'
if (-not (Test-Path -LiteralPath $mainExe)) { $mainExe = Join-Path $OutputDir 'electron.exe' }
if (Test-Path -LiteralPath $mainExe) {
    $digests[(Split-Path -Leaf $mainExe)] = (Get-FileHash -LiteralPath $mainExe -Algorithm SHA256).Hash
}
$manifestPath = Join-Path $OutputDir 'payload\docs\manifest.json'
if (Test-Path -LiteralPath $manifestPath) {
    $digests['payload/docs/manifest.json'] = (Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash
}

$receipt = [ordered]@{
    package        = 'Dist_Windows'
    generatedAt    = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    payloadSource  = $PayloadSource
    layers         = @($electronLayer, $leanLayer, $gitLayer, $payloadLayer)
    totalFileCount = $allM.Count
    totalBytes     = $allM.Sum
    electronMirror = $ElectronMirror
    sha256Digests  = $digests
    notes          = @(
        '便携目录形态（绿色版）：拷贝目录即可运行，无需安装。',
        'setup.exe 安装程序为后续扩展点，见 docs/README-使用说明.md。',
        '封装层文件（docs/**、resources/app/**、runtime/**）不纳入载荷清单，完整性由本回执承接。'
    )
}

$docsDir = Join-Path $OutputDir 'docs'
New-Item -ItemType Directory -Path $docsDir -Force | Out-Null
$outPath = Join-Path $docsDir 'build-receipt.json'
[System.IO.File]::WriteAllText($outPath, ($receipt | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))

Write-Output ("[build-receipt] 完成：{0} 文件 / {1:N1} MB（{2}）" -f $allM.Count, ($allM.Sum / 1MB), $outPath)
return