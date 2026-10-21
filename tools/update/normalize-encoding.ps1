# normalize-encoding.ps1 —— 统一脚本与元数据文件编码
#
# 约定（Windows PowerShell 5.1 环境）：
#   - .ps1 文件：UTF-8 with BOM（单 BOM）。含中文时无 BOM 会被按 ANSI 解析而乱码/语法错误。
#   - .json / .jsonl / .md / .txt 等：UTF-8 无 BOM（供 node / JSON.parse 直接读取）。
#
# 本脚本会先剥离可能存在的重复 BOM，再按扩展名写回正确编码。
#
# 用法：powershell -File tools\update\normalize-encoding.ps1 [-Path <file-or-dir> ...]

param(
    [string[]]$Path = @()
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent

$targets = @()
if ($Path.Count -eq 0) {
    $targets += (Join-Path $repoRoot 'Channal_5_Windows\pack-local.ps1')
    $targets += (Join-Path $repoRoot 'Channal_5_Windows\verify-e2e.ps1')
    $targets += (Join-Path $repoRoot 'Channel5-Local\start.ps1')
    $targets += (Get-ChildItem -LiteralPath (Join-Path $repoRoot 'tools\update') -Filter '*.ps1' -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
} else {
    foreach ($p in $Path) {
        $resolved = if ([System.IO.Path]::IsPathRooted($p)) { $p } else { Join-Path $repoRoot $p }
        if (Test-Path -LiteralPath $resolved -PathType Container) {
            $targets += (Get-ChildItem -LiteralPath $resolved -Recurse -File | ForEach-Object { $_.FullName })
        } elseif (Test-Path -LiteralPath $resolved) {
            $targets += $resolved
        } else {
            Write-Host ('跳过（不存在）：' + $resolved)
        }
    }
}

$scriptExt = @('.ps1')
$bom = [byte[]](0xEF, 0xBB, 0xBF)

foreach ($file in ($targets | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $file)) { continue }
    $bytes = [System.IO.File]::ReadAllBytes($file)
    if ($bytes.Length -eq 0) { continue }

    # 剥离所有前导 BOM（可能出现重复 BOM）
    $offset = 0
    while ($bytes.Length -ge $offset + 3 -and $bytes[$offset] -eq 0xEF -and $bytes[$offset + 1] -eq 0xBB -and $bytes[$offset + 2] -eq 0xBF) {
        $offset += 3
    }
    $body = New-Object byte[] ($bytes.Length - $offset)
    [Array]::Copy($bytes, $offset, $body, 0, $body.Length)

    $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
    $wantBom = $scriptExt -contains $ext

    if ($wantBom) {
        $outBytes = New-Object byte[] ($body.Length + 3)
        [Array]::Copy($bom, 0, $outBytes, 0, 3)
        [Array]::Copy($body, 0, $outBytes, 3, $body.Length)
    } else {
        $outBytes = $body
    }

    $before = if ($offset -gt 0) { 'BOM x' + ($offset / 3) } else { '无 BOM' }
    $after = if ($wantBom) { '单 BOM' } else { '无 BOM' }
    if ($bytes.Length -ne $outBytes.Length -or ($wantBom -ne ($offset -ge 3))) {
        [System.IO.File]::WriteAllBytes($file, $outBytes)
        Write-Host ('已规范化 ' + (Split-Path $file -Leaf) + '：' + $before + ' -> ' + $after)
    } else {
        Write-Host ('保持不变 ' + (Split-Path $file -Leaf) + '：' + $after)
    }
}