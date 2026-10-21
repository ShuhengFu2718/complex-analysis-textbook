<#
.SYNOPSIS
    载荷清单重算与 strict 校验（在 payload 内执行）。

.DESCRIPTION
    以系统 node 执行 payload\tools\sync-manifest.mjs --root <PayloadRoot> 重算清单；
    -Enforce 时追加 verify-integrity.mjs 并要求不匹配数 0。
    时序约束：须在 T-3.1（排除口径调整）与 T-3.4（变更登记）之后执行（避免自指循环，D5）。

.PARAMETER PayloadRoot
    载荷根（<OutputDir>\payload）。

.PARAMETER Enforce
    重算后立即执行 verify-integrity 校验（退出码必须为 0）。

.PARAMETER EvDir
    证据目录（<OutputDir>\docs\debug-evidence）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$PayloadRoot,
    [string]$EvDir = '',
    [switch]$Enforce
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PayloadRoot = [System.IO.Path]::GetFullPath($PayloadRoot)
$node = (Get-Command node.exe -ErrorAction SilentlyContinue)
if (-not $node) { throw '未找到 node.exe' }

$syncScript = Join-Path $PayloadRoot 'tools\sync-manifest.mjs'
$verifyScript = Join-Path $PayloadRoot 'tools\verify-integrity.mjs'
if (-not (Test-Path -LiteralPath $syncScript)) { throw "清单工具缺失：$syncScript" }

function Invoke-Node {
    param([string]$Script, [string[]]$Arguments)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $node.Source $Script @Arguments 2>&1 | ForEach-Object { Write-Host $_ }
        return $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
}

Write-Output '[sync-manifest] 重算载荷清单 ...'
$rc = Invoke-Node -Script $syncScript -Arguments @('--root', $PayloadRoot)
if ($rc -ne 0) { throw "sync-manifest.mjs 失败（退出码 $rc）" }

$manifestPath = Join-Path $PayloadRoot 'docs\manifest.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$byLayer = @{}
foreach ($item in $manifest.items) {
    $layer = ($item.path -split '/')[0]
    if ($byLayer.ContainsKey($layer)) { $byLayer[$layer] = $byLayer[$layer] + 1 } else { $byLayer[$layer] = 1 }
}

Write-Output ("[sync-manifest] itemCount={0} excludedCount={1} items.Count={2}" -f $manifest.itemCount, $manifest.excludedCount, @($manifest.items).Count)
foreach ($k in ($byLayer.Keys | Sort-Object)) {
    Write-Output ("  {0,-12} {1}" -f $k, $byLayer[$k])
}

$verifyRc = -1
if ($Enforce) {
    if (-not (Test-Path -LiteralPath $verifyScript)) { throw "校验工具缺失：$verifyScript" }
    Write-Output '[sync-manifest] strict 校验（verify-integrity）...'
    $verifyRc = Invoke-Node -Script $verifyScript -Arguments @('--root', $PayloadRoot)
    if ($verifyRc -ne 0) { throw "verify-integrity.mjs 未通过（退出码 $verifyRc）" }
}

if (-not [string]::IsNullOrWhiteSpace($EvDir)) {
    New-Item -ItemType Directory -Path $EvDir -Force | Out-Null
    $evidence = [ordered]@{
        component      = 'manifest'
        payloadRoot    = $PayloadRoot
        itemCount      = $manifest.itemCount
        excludedCount  = $manifest.excludedCount
        itemsCount     = @($manifest.items).Count
        byLayer        = $byLayer
        verifyExit     = $verifyRc
        generatedAt    = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    $evidencePath = Join-Path $EvDir 'manifest-recompute.json'
    [System.IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
    Write-Output "[sync-manifest] 证据：$evidencePath"
}

Write-Output '[sync-manifest] 完成'
return