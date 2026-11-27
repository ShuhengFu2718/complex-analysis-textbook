# _test-boundary.ps1 —— 边界扫描回归：注入违规后 pack-local.ps1 的 [6/6] 边界扫描必须报 E_BOUNDARY_VIOLATION
#
# 用法：powershell -File tools\update\_test-boundary.ps1
#
# 历史缺陷（QA-01-release-003）：
#   本脚本原先以 $ErrorActionPreference='Stop' + `& powershell … *>&1 | Out-File` 跑被测子进程。
#   PowerShell 5.1 会把子进程 stderr 转成 ErrorRecord，Stop 策略在第一条 ErrorRecord 处即终止整个脚本，
#   下面的断言从未被执行（stdout 为空、断言数 0）—— 必跑回归项恒红，且是「假红」。
#   修法：跑子进程时临时把错误偏好放宽为 Continue（与 test-notes.ps1 的 Invoke-Node 助手同款做法），
#         子进程 stderr 由 *>&1 并入日志，再取 $LASTEXITCODE 判断。
#
# 断言口径（修复后首次真正被评估）：
#   ① 被测子进程以非零码退出（违规必须阻断打包）
#   ② 输出报出 E_BOUNDARY_VIOLATION
#   ③ 违规明细含 server/data 路径
#   ④ 违规明细含 .lake 构建缓存路径

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$src = Join-Path $repoRoot 'Channal_5_Windows\pack-local.ps1'
$lines = [System.IO.File]::ReadAllLines($src)

$pass = 0
$fail = 0
function Check {
    param([string]$Name, [bool]$Cond, [string]$Extra = '')
    if ($Cond) { $script:pass++; Write-Host ('  PASS ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
    else { $script:fail++; Write-Host ('  FAIL ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
}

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
# 文件名带随机后缀：与仓库中既有的同名残留文件（Channal_5_Windows/_tmp-inject-test.ps1，已被 git 跟踪）
# 彻底隔离 —— 既不覆盖它也不删除它；本脚本自己产生的临时文件在 finally 中清理，不再泄漏到源码树。
$tmpScript = Join-Path $repoRoot ('Channal_5_Windows\_tmp-inject-test-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
[System.IO.File]::WriteAllLines($tmpScript, $outLines, (New-Object System.Text.UTF8Encoding $true))

$emptyData = Join-Path $env:TEMP 'c5-empty-data'
$target = Join-Path $env:TEMP 'c5-pack-inject-out'
Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction SilentlyContinue

$log = Join-Path $env:TEMP 'c5-inject.log'
$childCode = 0
try {
    # 跑被测子进程：临时放宽错误偏好 —— 子进程把违规写 stderr，PS 5.1 会转成 ErrorRecord，
    # 若不临时放宽，Stop 策略会在此中断，断言永远得不到执行（QA-01-release-003 的根因）。
    $prevEA = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & powershell -NoProfile -ExecutionPolicy Bypass -File $tmpScript -ReleaseMode -SourceDataDir $emptyData -OutDir $target *>&1 | Out-File -FilePath $log -Encoding utf8
        $childCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEA
    }
} finally {
    Remove-Item -LiteralPath $tmpScript -Force -ErrorAction SilentlyContinue
}

$content = [System.IO.File]::ReadAllText($log, [System.Text.Encoding]::UTF8)
$violIdx = $content.IndexOf('E_BOUNDARY_VIOLATION')
$violText = $(if ($violIdx -ge 0) { $content.Substring($violIdx) } else { '' })

Check '被测打包脚本以非零码退出（违规必须阻断打包）' ($childCode -ne 0) ('退出码 ' + $childCode)
Check '注入违规后扫描报 E_BOUNDARY_VIOLATION' ($violIdx -ge 0)
Check '违规明细含 server/data 路径' ($violText -match 'server/data')
Check '违规明细含 .lake 构建缓存路径' ($violText -match '/\.lake')

if ($violIdx -ge 0) {
    Write-Host $content.Substring($violIdx, [Math]::Min(260, $content.Length - $violIdx))
} else {
    Write-Host '（未检出边界违规时的输出尾部）'
    Write-Host $content.Substring([Math]::Max(0, $content.Length - 600))
}

Write-Host ''
Write-Host ('[boundary-test] 结果：PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0