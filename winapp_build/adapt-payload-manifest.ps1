<#
.SYNOPSIS
    载荷清单适配：调整 payload 副本内 sync-manifest.mjs 的排除口径（D5），并登记变更。

.DESCRIPTION
    D5 首选方案：在载荷副本内把 webapp/web/dist 从 EXCLUDED_DIR_RELATIVE 移出，
    使前端构建产物纳入 payload/docs/manifest.json 的 strict 校验。
    可选 -VerifyDeterminism：连续两次构建 dist 并对比哈希，判定产物是否可复现；
    不可复现时回退为"保留排除 + 登记理由"（T-3.3）。
    变更登记写入 payload/docs/rewrite-ledger.md（T-3.4）。
    本脚本只改 payload 副本，不改 Output_Beta2（只读上游）。

.PARAMETER PayloadRoot
    载荷根（<OutputDir>\payload）。

.PARAMETER EvDir
    证据目录（<OutputDir>\docs\debug-evidence）。

.PARAMETER VerifyDeterminism
    执行 dist 构建确定性实测（两次构建哈希对比）。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$PayloadRoot,
    [string]$EvDir = '',
    [switch]$VerifyDeterminism
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PayloadRoot = [System.IO.Path]::GetFullPath($PayloadRoot)
$syncScript = Join-Path $PayloadRoot 'tools\sync-manifest.mjs'
$ledger = Join-Path $PayloadRoot 'docs\rewrite-ledger.md'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path -LiteralPath $syncScript)) { throw "未找到 $syncScript" }

$originalText = [System.IO.File]::ReadAllText($syncScript)
$oldDirSet = "new Set(['webapp/web/dist', 'webapp/server/data', 'tools/ledger'])"
$newDirSet = "new Set(['webapp/server/data', 'tools/ledger'])"

$deterministic = $true
$distHashA = ''
$distHashB = ''

if ($VerifyDeterminism) {
    $webRoot = Join-Path $PayloadRoot 'webapp\web'
    $distDir = Join-Path $webRoot 'dist'
    if (-not (Test-Path -LiteralPath $distDir)) { throw '确定性实测需要已存在的 dist/（先执行 build-frontend）' }

    function Get-DistHash {
        param([string]$Dir)
        $files = Get-ChildItem -LiteralPath $Dir -Recurse -File | Sort-Object FullName
        $sb = New-Object System.Text.StringBuilder
        foreach ($f in $files) {
            $rel = $f.FullName.Substring($Dir.Length).Replace('\', '/')
            $h = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash
            [void]$sb.AppendLine("$rel $h")
        }
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($sb.ToString())
        $sha = [System.Security.Cryptography.SHA256]::Create()
        return ([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '')
    }

    Write-Output '[adapt-manifest] 确定性实测：记录第一次构建哈希 ...'
    $distHashA = Get-DistHash -Dir $distDir

    Write-Output '[adapt-manifest] 确定性实测：重新构建第二次 ...'
    Remove-Item -LiteralPath $distDir -Recurse -Force
    & (Join-Path $PSScriptRoot 'build-frontend.ps1') -WebRoot $webRoot -EvDir $EvDir -SkipIfPresent:$false
    $distHashB = Get-DistHash -Dir $distDir
    $deterministic = ($distHashA -eq $distHashB)
    Write-Output ("[adapt-manifest] 确定性：{0}（A={1} B={2}）" -f $deterministic, $distHashA.Substring(0, 12), $distHashB.Substring(0, 12))
}

if ($deterministic) {
    if ($originalText.Contains($oldDirSet)) {
        $updated = $originalText.Replace($oldDirSet, $newDirSet)
        $updated = $updated.Replace(
            " *     webapp/server/data/（判卷运行时数据）、tools/ledger/（运行期审查台账，",
            " *     webapp/server/data/（判卷运行时数据）、tools/ledger/（运行期审查台账，`r`n *     注意：webapp/web/dist 已由封装层（winapp_pkg D5）移出排除，纳入清单校验；")
        [System.IO.File]::WriteAllText($syncScript, $updated, $utf8NoBom)
        Write-Output '[adapt-manifest] 已移除 webapp/web/dist 排除（D5 首选：纳入校验）'
    } else {
        Write-Output '[adapt-manifest] 排除口径已是目标态（幂等跳过）'
    }
    $mode = 'include-dist'
} else {
    Write-Output '[adapt-manifest] dist 不可复现，回退为"保留排除 + 登记理由"（T-3.3）'
    $mode = 'exclude-dist-fallback'
}

# T-3.4 变更登记（append 到 rewrite-ledger.md，幂等）
$newHash = (Get-FileHash -LiteralPath $syncScript -Algorithm SHA256).Hash
$marker = 'winapp_pkg-D5'
if (-not (Test-Path -LiteralPath $ledger)) { throw "未找到 $ledger" }
$ledgerText = [System.IO.File]::ReadAllText($ledger)
if (-not $ledgerText.Contains($marker)) {
    $section = @"

---

# 封装层适配登记段（winapp_pkg-D5，2026-10-16）

> 上游：`.codeartsdoer/specs/winapp_pkg/design.md` §2.3 D5；`tasks.md` T-3.1/T-3.4。
> 说明：以下变更为**封装层在载荷副本内**的最小适配，不改变业务逻辑；`Output_Beta2/` 本体保持只读。

| 文件 | 代码类别 | 适用状态 | 规范来源 | 变更说明 | 新 sha256 | 验证方式 | 验证结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `tools/sync-manifest.mjs` | 现有 | 适用 | `jsguide.html` | **排除口径调整（D5）**：`EXCLUDED_DIR_RELATIVE` 移除 `webapp/web/dist`（模式=$mode），使前端构建产物纳入载荷清单 strict 校验 | `$newHash` | 载荷清单重算 + `verify-integrity` 不匹配 0 | 见 `manifest-recompute.json` |
"@
    [System.IO.File]::AppendAllText($ledger, $section, $utf8NoBom)
    Write-Output '[adapt-manifest] 变更已登记到 payload/docs/rewrite-ledger.md'
} else {
    Write-Output '[adapt-manifest] rewrite-ledger 已含登记段（幂等跳过）'
}

if (-not [string]::IsNullOrWhiteSpace($EvDir)) {
    New-Item -ItemType Directory -Path $EvDir -Force | Out-Null
    $evidence = [ordered]@{
        component        = 'adapt-manifest'
        mode             = $mode
        deterministic    = $deterministic
        distHashA        = $distHashA
        distHashB        = $distHashB
        syncManifestHash = $newHash
        generatedAt      = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    $evidencePath = Join-Path $EvDir 'adapt-manifest.json'
    [System.IO.File]::WriteAllText($evidencePath, ($evidence | ConvertTo-Json -Depth 6), $utf8NoBom)
    Write-Output "[adapt-manifest] 证据：$evidencePath"
}

return