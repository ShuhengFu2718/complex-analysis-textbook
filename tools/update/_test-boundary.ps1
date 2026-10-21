$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$src = Join-Path $repoRoot 'Channal_5_Windows\pack-local.ps1'
$lines = [System.IO.File]::ReadAllLines($src)

# 在 [6/6] 边界扫描之前注入违规文件，用于验证扫描判定
$marker = '[6/6]'
$inject = @(
    '# --- 测试注入：制造边界违规 ---',
    'New-Item -ItemType Directory -Force -Path (Join-Path $out ''server\data'') | Out-Null',
    '[System.IO.File]::WriteAllText((Join-Path $out ''server\data\probe.json''), ''{}'')',
    'New-Item -ItemType Directory -Force -Path (Join-Path $out ''Channal_3_Content\02_形式化实现\.lake\build'') | Out-Null',
    '[System.IO.File]::WriteAllText((Join-Path $out ''Channal_3_Content\02_形式化实现\.lake\build\probe.txt''), ''x'')',
    '# --- 测试注入结束 ---'
)

$outLines = @()
foreach ($l in $lines) {
    if ($l.Contains($marker)) { $outLines += $inject }
    $outLines += $l
}

# 临时脚本必须放在 Channal_5_Windows 下，才能复用相对仓库根的路径解析
$tmpScript = Join-Path $repoRoot 'Channal_5_Windows\_tmp-inject-test.ps1'
[System.IO.File]::WriteAllLines($tmpScript, $outLines, (New-Object System.Text.UTF8Encoding $true))

$emptyData = Join-Path $env:TEMP 'c5-empty-data'
$target = Join-Path $env:TEMP 'c5-pack-inject-out'
Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction SilentlyContinue

$log = Join-Path $env:TEMP 'c5-inject.log'
& powershell -NoProfile -ExecutionPolicy Bypass -File $tmpScript -ReleaseMode -SourceDataDir $emptyData -OutDir $target *>&1 | Out-File -FilePath $log -Encoding utf8
Remove-Item -LiteralPath $tmpScript -Force -ErrorAction SilentlyContinue

$content = [System.IO.File]::ReadAllText($log, [System.Text.Encoding]::UTF8)
if ($content -match 'E_BOUNDARY_VIOLATION') {
    Write-Host 'PASS: 注入违规后扫描报 E_BOUNDARY_VIOLATION'
    $idx = $content.IndexOf('E_BOUNDARY_VIOLATION')
    Write-Host $content.Substring($idx, [Math]::Min(260, $content.Length - $idx))
} else {
    Write-Host 'FAIL: 未检出边界违规'
    Write-Host $content.Substring([Math]::Max(0, $content.Length - 600))
}