# test-checksums.ps1 —— checksums.ps1 验收（任务 4.1–4.6）
#
# 覆盖：格式契约、生成/复核、篡改检出、缺失检出、确定性、空清单拒绝、路径逃逸拒绝。
#
# 用法：powershell -File tools\update\test-checksums.ps1 [-SourceDir <安装目录>]

param(
    [string]$SourceDir = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$checksums = Join-Path $PSScriptRoot 'checksums.ps1'
$work = Join-Path $env:TEMP ('c5-cksum-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))

$pass = 0
$fail = 0
function Check {
    param([string]$Name, [bool]$Cond, [string]$Extra = '')
    if ($Cond) { $script:pass++; Write-Host ('  PASS ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
    else { $script:fail++; Write-Host ('  FAIL ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
}

# 源目录：缺省使用仓库内最小可验证目录（web/dist），避免依赖打包产物
if ([string]::IsNullOrWhiteSpace($SourceDir)) {
    $SourceDir = Join-Path $repoRoot 'Channal_5_Windows\web\dist'
}
if (-not (Test-Path -LiteralPath $SourceDir)) {
    Write-Host ('源目录不存在：' + $SourceDir)
    exit 1
}

New-Item -ItemType Directory -Force -Path $work | Out-Null
$zipPath = Join-Path $work 'sample.zip'
$manifestPath = Join-Path $work 'checksums.sha256'

try {
    Write-Host ('工作目录：' + $work)

    # 准备一个 zip（目录根即包根）
    [System.IO.Compression.ZipFile]::CreateFromDirectory($SourceDir, $zipPath)
    $fileCount = (Get-ChildItem -LiteralPath $SourceDir -Recurse -File | Measure-Object).Count
    Write-Host ('样本 zip：' + (Split-Path $zipPath -Leaf) + '（源文件 ' + $fileCount + ' 个）')

    # ① Generate
    Write-Host '① 生成清单'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Generate -Target $zipPath -Manifest $manifestPath | Out-Host
    Check '清单已生成' (Test-Path -LiteralPath $manifestPath)

    $bytes = [System.IO.File]::ReadAllBytes($manifestPath)
    Check '清单无 BOM' ($bytes.Length -ge 3 -and -not ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF))
    $text = [System.IO.File]::ReadAllText($manifestPath, [System.Text.Encoding]::UTF8)
    Check '换行为 LF（无 CR）' (-not $text.Contains("`r"))
    Check '首部含 package 行' ($text -match '(?m)^# package: ')
    Check '首部含 package-sha256 行' ($text -match '(?m)^# package-sha256: [0-9a-f]{64}$')
    Check '首部含 generated 行' ($text -match '(?m)^# generated: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$')
    Check '首部含 algorithm 行' ($text -match '(?m)^# algorithm: sha256$')
    $entryLines = @($text -split "`n" | Where-Object { $_ -and -not $_.StartsWith('#') })
    Check '条目数与文件数一致' ($entryLines.Count -eq $fileCount) ($entryLines.Count.ToString() + ' vs ' + $fileCount)
    Check '条目格式为 <hash>  <path>' (($entryLines | Where-Object { $_ -notmatch '^[0-9a-f]{64}  .+$' }).Count -eq 0)
    Check '条目路径以 / 分隔' (($entryLines | Where-Object { $_ -match '\\' }).Count -eq 0)

    # ② Verify 通过
    Write-Host '② 复核（应通过）'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Verify -Target $zipPath -Manifest $manifestPath | Out-Host
    Check '复核退出码为 0' ($LASTEXITCODE -eq 0)

    # ③ 确定性：再次生成，除 generated 行外逐字节一致
    Write-Host '③ 确定性'
    $manifest2 = Join-Path $work 'checksums2.sha256'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Generate -Target $zipPath -Manifest $manifest2 | Out-Null
    $t1 = @([System.IO.File]::ReadAllLines($manifestPath) | Where-Object { -not $_.StartsWith('# generated:') })
    $t2 = @([System.IO.File]::ReadAllLines($manifest2) | Where-Object { -not $_.StartsWith('# generated:') })
    $same = ($t1.Count -eq $t2.Count)
    if ($same) { for ($i = 0; $i -lt $t1.Count; $i++) { if ($t1[$i] -ne $t2[$i]) { $same = $false; break } } }
    Check '两次生成除时间戳外一致' $same

    # ④ 篡改检出：改动 zip 内一个文件后复核必须失败
    Write-Host '④ 篡改检出'
    $tampered = Join-Path $work 'tampered.zip'
    Copy-Item -LiteralPath $zipPath -Destination $tampered -Force
    # 杀毒软件可能短暂持有新复制文件的句柄，重试打开
    $zip = $null
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        try { $zip = [System.IO.Compression.ZipFile]::Open($tampered, 'Update'); break }
        catch { Start-Sleep -Milliseconds 400 }
    }
    if ($null -eq $zip) { throw '无法打开篡改测试包（文件被占用）' }
    try {
        $entry = $zip.Entries | Where-Object { $_.Name -ne '' } | Select-Object -First 1
        $stream = $entry.Open()
        try {
            $writer = New-Object System.IO.StreamWriter($stream)
            $writer.Write('tampered')
            $writer.Flush()
        } finally { $stream.Dispose() }
    } finally { $zip.Dispose() }
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Verify -Target $tampered -Manifest $manifestPath | Out-Host
    Check '篡改后复核失败' ($LASTEXITCODE -ne 0)

    # ⑤ 缺失检出：清单多一条但目标没有
    Write-Host '⑤ 缺失检出'
    $missingManifest = Join-Path $work 'checksums-missing.sha256'
    $fake = ($text.TrimEnd("`n")) + "`n" + ('0' * 64) + '  not-exist/file.txt' + "`n"
    [System.IO.File]::WriteAllText($missingManifest, $fake, (New-Object System.Text.UTF8Encoding $false))
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Verify -Target $zipPath -Manifest $missingManifest | Out-Host
    Check '缺失文件被检出' ($LASTEXITCODE -ne 0)

    # ⑥ 路径逃逸拒绝：清单含受保护区条目
    Write-Host '⑥ 路径逃逸拒绝'
    $escapeManifest = Join-Path $work 'checksums-escape.sha256'
    $escaped = ($text.TrimEnd("`n")) + "`n" + ('0' * 64) + '  server/data/learners/x.json' + "`n"
    [System.IO.File]::WriteAllText($escapeManifest, $escaped, (New-Object System.Text.UTF8Encoding $false))
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Verify -Target $zipPath -Manifest $escapeManifest | Out-Host
    Check '受保护区条目被拒绝' ($LASTEXITCODE -ne 0)

    $lakeManifest = Join-Path $work 'checksums-lake.sha256'
    $lakeEntry = ($text.TrimEnd("`n")) + "`n" + ('0' * 64) + '  .lake/build/x.olean' + "`n"
    [System.IO.File]::WriteAllText($lakeManifest, $lakeEntry, (New-Object System.Text.UTF8Encoding $false))
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Verify -Target $zipPath -Manifest $lakeManifest | Out-Host
    Check '缓存区条目被拒绝' ($LASTEXITCODE -ne 0)

    # ⑦ 空清单拒绝
    Write-Host '⑦ 空清单拒绝'
    $emptyDir = Join-Path $work 'empty-dir'
    New-Item -ItemType Directory -Force -Path $emptyDir | Out-Null
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Generate -Target $emptyDir -Manifest (Join-Path $work 'empty.sha256') | Out-Host
    Check '空目录生成被拒绝' ($LASTEXITCODE -ne 0)

    # ⑧ 目标缺失
    Write-Host '⑧ 目标缺失'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Verify -Target (Join-Path $work 'no-such.zip') -Manifest $manifestPath | Out-Host
    Check '目标缺失被拒绝' ($LASTEXITCODE -ne 0)
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ('[checksums] 结果：PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0