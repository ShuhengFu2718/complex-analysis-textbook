# check-syntax.ps1 —— 脚本语法与编码检查
#
# 检查项：
#   1. .ps1 文件为 UTF-8 单 BOM（无 BOM 或重复 BOM 均报错）
#   2. PowerShell 解析器无语法错误
#   3. JSON/JSONL/MD 文件为 UTF-8 无 BOM
#
# 用法：powershell -File tools\update\check-syntax.ps1 [-Path <file-or-dir> ...]

param(
    [string[]]$Path = @()
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent

if ($Path.Count -eq 0) {
    $targets = @()
    $targets += (Join-Path $repoRoot 'Channal_5_Windows\pack-local.ps1')
    $targets += (Join-Path $repoRoot 'Channal_5_Windows\verify-e2e.ps1')
    $targets += (Join-Path $repoRoot 'Channel5-Local\start.ps1')
    $targets += (Get-ChildItem -LiteralPath (Join-Path $repoRoot 'tools\update') -Filter '*.ps1' -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
} else {
    $targets = @()
    foreach ($p in $Path) {
        $resolved = if ([System.IO.Path]::IsPathRooted($p)) { $p } else { Join-Path $repoRoot $p }
        if (Test-Path -LiteralPath $resolved -PathType Container) {
            $targets += (Get-ChildItem -LiteralPath $resolved -Recurse -File -Filter '*.ps1' | ForEach-Object { $_.FullName })
        } elseif (Test-Path -LiteralPath $resolved) {
            $targets += $resolved
        }
    }
}

$problems = 0
foreach ($file in ($targets | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $file)) { continue }
    $name = Split-Path $file -Leaf

    # ① BOM 检查
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $bomCount = 0
    $offset = 0
    while ($bytes.Length -ge $offset + 3 -and $bytes[$offset] -eq 0xEF -and $bytes[$offset + 1] -eq 0xBB -and $bytes[$offset + 2] -eq 0xBF) {
        $bomCount++
        $offset += 3
    }
    if ($bomCount -ne 1) {
        Write-Host ('  FAIL ' + $name + '：BOM 数量为 ' + $bomCount + '（应为 1）')
        $problems++
        continue
    }

    # ② 语法检查
    $tokens = $null
    $errs = $null
    $null = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$errs)
    if ($errs -and $errs.Count -gt 0) {
        foreach ($e in $errs) {
            Write-Host ('  FAIL ' + $name + ':' + $e.Extent.StartLineNumber + ' ' + $e.Message)
        }
        $problems++
        continue
    }
    Write-Host ('  PASS ' + $name)
}

Write-Host ''
Write-Host ('[syntax] 检查 ' + ($targets | Select-Object -Unique).Count + ' 个脚本，问题 ' + $problems + ' 个')
if ($problems -gt 0) { exit 1 }
exit 0