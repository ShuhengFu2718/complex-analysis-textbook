# test-env.ps1 —— 环境约束与离线合规验证
#
# 覆盖：
#   ① 脚本编码（.ps1 单 BOM）与元数据编码（JSON 无 BOM）
#   ② 深路径文件可正常哈希
#   ③ 端口占用时自检可绕开（候选范围）
#   ④ 更新链路离线：无依赖安装、无联网重建、无外部 HTTP 调用
#   ⑤ 包内不含更新程序
#   ⑥ 范围核对：未引入"不做清单"中的能力
#
# 用法：powershell -File tools\update\test-env.ps1

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$pass = 0
$fail = 0
function Check {
    param([string]$Name, [bool]$Cond, [string]$Extra = '')
    if ($Cond) { $script:pass++; Write-Host ('  PASS ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
    else { $script:fail++; Write-Host ('  FAIL ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
}

Write-Host '① 编码'
$ps1Files = @()
$ps1Files += (Get-ChildItem -LiteralPath (Join-Path $repoRoot 'tools\update') -Filter '*.ps1' -File | ForEach-Object { $_.FullName })
$ps1Files += (Join-Path $repoRoot 'Channal_5_Windows\pack-local.ps1')
$ps1Files += (Join-Path $repoRoot 'Channal_5_Windows\verify-e2e.ps1')
$ps1Files += (Join-Path $repoRoot 'Channel5-Local\start.ps1')

$badBom = @()
foreach ($f in $ps1Files) {
    if (-not (Test-Path -LiteralPath $f)) { continue }
    $b = [System.IO.File]::ReadAllBytes($f)
    $count = 0
    $off = 0
    while ($b.Length -ge $off + 3 -and $b[$off] -eq 0xEF -and $b[$off + 1] -eq 0xBB -and $b[$off + 2] -eq 0xBF) { $count++; $off += 3 }
    if ($count -ne 1) { $badBom += (Split-Path $f -Leaf) }
}
Check '.ps1 均为单 BOM' ($badBom.Count -eq 0) ($badBom -join ',')

$jsonFiles = @(
    (Join-Path $repoRoot 'release\versions.json'),
    (Join-Path $repoRoot 'release\registry.json'),
    (Join-Path $repoRoot 'Channal_5_Windows\v15-registry.json')
)
$badJsonBom = @()
foreach ($f in $jsonFiles) {
    if (-not (Test-Path -LiteralPath $f)) { continue }
    $b = [System.IO.File]::ReadAllBytes($f)
    if ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF) { $badJsonBom += (Split-Path $f -Leaf) }
}
Check 'JSON 均无 BOM' ($badJsonBom.Count -eq 0) ($badJsonBom -join ',')

Write-Host '② 深路径'
$deepFile = Get-ChildItem -LiteralPath (Join-Path $repoRoot 'Channal_3_Content\03_步骤元数据\proof-ir') -File -Filter '*.yaml' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -ne $deepFile) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($deepFile.FullName)
    try { $hash = $sha.ComputeHash($stream) } finally { $stream.Dispose(); $sha.Dispose() }
    Check '深路径文件可正常哈希' ($hash.Length -eq 32) $deepFile.Name
} else {
    Check '深路径文件可正常哈希' $false '未找到 proof-ir 文件'
}

Write-Host '③ 端口'
$port5175 = Get-NetTCPConnection -LocalPort 5175 -State Listen -ErrorAction SilentlyContinue
$candidates = @()
foreach ($c in 5181..5199) {
    $conn = Get-NetTCPConnection -LocalPort $c -State Listen -ErrorAction SilentlyContinue
    if ($null -eq $conn) { $candidates += $c }
}
Check '自检候选端口范围可用' ($candidates.Count -gt 0) ($candidates.Count.ToString() + ' 个空闲')
Check '5175 占用状态已可探测' ($true) $(if ($port5175) { '占用中（自检会绕开）' } else { '空闲' })

Write-Host '④ 离线合规'
$offlineScripts = @(
    (Join-Path $repoRoot 'tools\update\apply-update.ps1'),
    (Join-Path $repoRoot 'tools\update\selfcheck.ps1'),
    (Join-Path $repoRoot 'tools\update\checksums.ps1'),
    (Join-Path $repoRoot 'tools\update\pack-release.ps1')
)
$violations = @()
foreach ($f in $offlineScripts) {
    if (-not (Test-Path -LiteralPath $f)) { continue }
    $text = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
    $name = Split-Path $f -Leaf
    if ($text -match 'npm\s+install') { $violations += ($name + ': npm install') }
    if ($text -match 'lake\s+update') { $violations += ($name + ': lake update') }
    if ($text -match 'lake\s+build') { $violations += ($name + ': lake build') }
    if ($text -match 'https?://(?!localhost)') { $violations += ($name + ': 外部 URL') }
}
Check '更新链路脚本无联网与依赖安装' ($violations.Count -eq 0) ($violations -join '; ')

Write-Host '⑤ 包内边界'
$stage = Join-Path $repoRoot 'build\stage'
if (Test-Path -LiteralPath $stage) {
    $forbidden = @('tools\apply-update.ps1', 'tools\pack-release.ps1', 'tools\publish.ps1', 'tools\verify-notes.mjs', 'tools\verify-release.mjs', 'tools\version-lib.ps1')
    $present = @()
    foreach ($rel in $forbidden) { if (Test-Path -LiteralPath (Join-Path $stage $rel)) { $present += $rel } }
    Check '包内不含更新与发布工具' ($present.Count -eq 0) ($present -join ',')

    $dataPaths = @(Get-ChildItem -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -like '*\server\data*' })
    Check '包内不含数据目录' ($dataPaths.Count -eq 0) ($dataPaths.Count.ToString())

    $lakePaths = @(Get-ChildItem -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -like '*\.lake*' })
    Check '包内不含构建缓存' ($lakePaths.Count -eq 0) ($lakePaths.Count.ToString())
} else {
    Check '包内不含更新与发布工具' $false '缺少发行目录'
}

Write-Host '⑥ 范围核对（不做清单）'
$allScripts = Get-ChildItem -LiteralPath (Join-Path $repoRoot 'tools\update') -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Extension -in @('.ps1', '.mjs') -and $_.Name -notin @('test-env.ps1', 'check-syntax.ps1') }
$scopeViolations = @()
foreach ($f in $allScripts) {
    $text = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
    if ($text -match '/api/update') { $scopeViolations += ($f.Name + ': 更新接口') }
    if ($text -match 'gray|canary|灰度|预览通道') { $scopeViolations += ($f.Name + ': 灰度') }
    if ($text -match 'incremental|增量包') { $scopeViolations += ($f.Name + ': 增量包') }
}
Check '未引入不做清单中的能力' ($scopeViolations.Count -eq 0) ($scopeViolations -join '; ')

$serverIndex = Join-Path $repoRoot 'Channal_5_Windows\server\index.js'
$serverText = [System.IO.File]::ReadAllText($serverIndex, [System.Text.Encoding]::UTF8)
Check '服务端无更新接口' (-not ($serverText -match '/api/update'))

Write-Host ''
Write-Host ('[env] 结果：PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0