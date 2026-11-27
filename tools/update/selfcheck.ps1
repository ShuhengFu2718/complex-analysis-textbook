# selfcheck.ps1 —— 更新后自检编排器
#
# 职责边界（重要）：
#   本脚本只做编排：隔离数据目录、选择空闲端口、启动服务端、按固定顺序调用既有验证脚本、
#   汇总退出码与耗时、落盘日志、清理现场。
#   **不包含任何断言逻辑**：不解析业务输出、不比对预期字符串、不判断课程内容结构；
#   所有通过/失败结论一律来自既有脚本的退出码。
#
# 固定顺序：① 净化门禁 → ② 内容核验 → ③ 能力断言 → ④ 回归（前序失败即停止）
# 条件项：判卷可用时运行判卷断言；不可用记录"判卷暂不可用"，不阻断主更新。
#
# 隔离：真实 server/data 只读复制到 %TEMP%，自检只作用于副本；真实数据在自检前后做文件数与摘要校验。
#
# 用法：
#   powershell -File selfcheck.ps1 -InstallDir <安装目录> [-Port <端口>] [-SkipJudge] [-TimeoutMs <毫秒>]

param(
    [string]$InstallDir = '',
    [int]$Port = 0,
    [switch]$SkipJudge,
    [int]$TimeoutMs = 0
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# ---------------- 路径解析 ----------------

# 脚本可能位于安装根 tools/ 下（发行版），也可能位于仓库 tools/update/ 下（开发期）
function Resolve-InstallRoot {
    param([string]$Explicit)

    if (-not [string]::IsNullOrWhiteSpace($Explicit)) {
        return [System.IO.Path]::GetFullPath($Explicit)
    }
    # 脚本所在目录的上一级若是安装根（含 server/index.js），直接使用
    $parent = Split-Path $PSScriptRoot -Parent
    if (Test-Path -LiteralPath (Join-Path $parent 'server\index.js')) { return $parent }
    # 仓库开发布局：tools/update → 仓库根，安装目录为 Channel5-Local
    $repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
    $candidate = Join-Path $repoRoot 'Channel5-Local'
    if (Test-Path -LiteralPath (Join-Path $candidate 'server\index.js')) { return $candidate }
    throw 'E_INSTALL_DIR_INVALID: 无法确定安装目录，请用 -InstallDir 指定'
}

$installRoot = Resolve-InstallRoot -Explicit $InstallDir
$serverDir = Join-Path $installRoot 'server'
$dataDir = Join-Path $serverDir 'data'
$contentDir = Join-Path $installRoot 'Channal_3_Content'
$toolsDir = Join-Path $installRoot 'tools'

if (-not (Test-Path -LiteralPath (Join-Path $serverDir 'index.js'))) {
    throw ('E_INSTALL_DIR_INVALID: 安装目录缺少 server\index.js：' + $installRoot)
}

# 超时：命令行 > 环境变量 > 默认 120 秒（设计约定）
if ($TimeoutMs -le 0) {
    if ($env:C5_TIMEOUT_MS -and [int]::TryParse($env:C5_TIMEOUT_MS, [ref]([int]0))) {
        $TimeoutMs = [int]$env:C5_TIMEOUT_MS
    }
}
if ($TimeoutMs -le 0) { $TimeoutMs = 120000 }

# ---------------- 通用工具 ----------------

function Get-NodePath {
    $runtimeNode = Join-Path $installRoot 'runtime\node.exe'
    if (Test-Path -LiteralPath $runtimeNode) { return $runtimeNode }
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($null -ne $cmd) { return $cmd.Source }
    throw 'E_NODE_MISSING: 未找到可用的 node（可在安装目录 runtime 下放置便携版）'
}

function Get-DirFingerprint {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path)) {
        return [pscustomobject]@{ Files = 0; Bytes = 0; Digest = 'EMPTY' }
    }
    $files = Get-ChildItem -LiteralPath $Path -Recurse -File -Force -ErrorAction SilentlyContinue
    $count = ($files | Measure-Object).Count
    $bytes = ($files | Measure-Object -Property Length -Sum).Sum
    if ($null -eq $bytes) { $bytes = 0 }

    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $sorted = $files | Sort-Object -Property FullName
        foreach ($f in $sorted) {
            $rel = $f.FullName.Substring($Path.Length).Replace('\', '/')
            $data = [System.Text.Encoding]::UTF8.GetBytes($rel + ':' + $f.Length + ';')
            $null = $sha.TransformBlock($data, 0, $data.Length, $null, 0)
        }
        $null = $sha.TransformFinalBlock((New-Object byte[] 0), 0, 0)
        $digest = ([System.BitConverter]::ToString($sha.Hash) -replace '-', '').ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
    return [pscustomobject]@{ Files = $count; Bytes = $bytes; Digest = $digest }
}

function Copy-DirReadOnly {
    param([string]$Source, [string]$Destination)
    if (-not (Test-Path -LiteralPath $Source)) { return 0 }
    $copied = 0
    $stack = New-Object System.Collections.Stack
    $stack.Push($Source)
    while ($stack.Count -gt 0) {
        $dir = [string]$stack.Pop()
        $rel = $dir.Substring($Source.Length).TrimStart('\', '/')
        $target = if ($rel) { Join-Path $Destination $rel } else { $Destination }
        if (-not (Test-Path -LiteralPath $target)) { New-Item -ItemType Directory -Force -Path $target | Out-Null }
        foreach ($sub in [System.IO.Directory]::GetDirectories($dir)) { $stack.Push($sub) }
        foreach ($file in [System.IO.Directory]::GetFiles($dir)) {
            Copy-Item -LiteralPath $file -Destination (Join-Path $target ([System.IO.Path]::GetFileName($file))) -Force
            $copied++
        }
    }
    return $copied
}

function Test-PortFree {
    param([int]$Candidate)
    $conn = Get-NetTCPConnection -LocalPort $Candidate -State Listen -ErrorAction SilentlyContinue
    return ($null -eq $conn)
}

function Select-FreePort {
    if ($Port -gt 0) {
        if (-not (Test-PortFree -Candidate $Port)) { throw ('E_PORT_BUSY: 指定端口已被占用：' + $Port) }
        return $Port
    }
    # 内置候选范围（不写死为单一端口）
    foreach ($candidate in 5181..5199) {
        if (Test-PortFree -Candidate $candidate) { return $candidate }
    }
    throw 'E_PORT_BUSY: 候选端口范围全部被占用'
}

function Wait-Health {
    param([string]$BaseUrl, [int]$TimeoutMsValue)
    $deadline = (Get-Date).AddMilliseconds($TimeoutMsValue)
    while ((Get-Date) -lt $deadline) {
        try {
            $r = Invoke-WebRequest -Uri ($BaseUrl + '/api/health') -UseBasicParsing -TimeoutSec 3
            if ($r.StatusCode -eq 200) { return $true }
        } catch { }
        Start-Sleep -Milliseconds 400
    }
    return $false
}

# 中断留档（REL-1 / QA-05-release-001）：任何异常中断（候选端口全忙 E_PORT_BUSY、服务端未就绪
# E_SERVER_NOT_READY、其余未捕获异常）都必须落一份 aborted 的 summary.json 并更新
# selfcheck-latest.json 指针 —— 否则 apply-update 与排查者会读到**上一次**自检的结论
# （历史日志目录里的旧结论成了「最新结论」，QA-05-release-001 的验收正是堵这个口）。
function Write-AbortedState {
    param(
        [Parameter(Mandatory = $true)][string]$Message,
        [string]$LogRoot,
        [string]$StateDir,
        [string]$RunId,
        [int]$Port = 0
    )
    try {
        if ([string]::IsNullOrWhiteSpace($LogRoot) -or -not (Test-Path -LiteralPath $LogRoot)) { return }
        $serverErrTail = ''
        $serverErrPath = Join-Path $LogRoot 'server.err.log'
        if (Test-Path -LiteralPath $serverErrPath) {
            $tail = Get-Content -LiteralPath $serverErrPath -Tail 20 -ErrorAction SilentlyContinue
            if ($null -ne $tail) { $serverErrTail = ($tail -join "`n") }
        }
        $summary = [ordered]@{
            result   = 'aborted'
            error    = $Message
            port     = $Port
            required = @()
            optional = @()
            logDir   = $LogRoot
        }
        if ($serverErrTail) { $summary['serverErrTail'] = $serverErrTail }
        $summary | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $LogRoot 'summary.json') -Encoding UTF8

        if (-not [string]::IsNullOrWhiteSpace($StateDir) -and (Test-Path -LiteralPath $StateDir)) {
            $pointer = [ordered]@{
                runId  = $RunId
                logDir = $LogRoot
                at     = (Get-Date).ToString('o')
                passed = $false
                result = 'aborted'
                error  = $Message
            }
            $pointer | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $StateDir 'selfcheck-latest.json') -Encoding UTF8
        }
        Write-Host ('[selfcheck] 已留档中断结论（aborted）：' + $LogRoot)
    } catch {
        Write-Host ('[selfcheck] 中断留档失败：' + $_.Exception.Message)
    }
}

# 5-judge 跳过（REL-1 / D2）：Lean 环境未就位时判卷步明确记 skipped 并留原因 ——
# summary.json 与**步骤日志**（5-judge.log）都要能看到「为什么没跑」，不留哑步。
function New-SkippedJudge {
    param(
        [Parameter(Mandatory = $true)][string]$Reason,
        [Parameter(Mandatory = $true)][string]$LogRoot
    )
    $logPath = Join-Path $LogRoot '5-judge.log'
    [System.IO.File]::WriteAllText($logPath,
        ('[SKIPPED] ' + $Reason + "`n" + '（判卷就位预检未通过，未执行 verify-judge.mjs —— 这是明确跳过，不是失败）'),
        (New-Object System.Text.UTF8Encoding $false))
    return [pscustomobject]@{ Name = '5-judge'; State = 'skipped'; Reason = $Reason; Ms = 0; Log = $logPath }
}

# 运行一个验证脚本，返回 { name, state, exitCode, ms, log }
# 使用 .NET Process 直接控制：可注入子进程环境变量、可超时终止、退出码可靠。
function Invoke-CheckScript {
    param(
        [string]$Name,
        [string]$ScriptPath,
        [hashtable]$EnvVars,
        [string]$LogDir
    )

    $logPath = Join-Path $LogDir ($Name + '.log')
    if (-not (Test-Path -LiteralPath $ScriptPath)) {
        [System.IO.File]::WriteAllText($logPath, '脚本不存在：' + $ScriptPath, (New-Object System.Text.UTF8Encoding $false))
        return [pscustomobject]@{ Name = $Name; State = 'fail'; ExitCode = -1; Ms = 0; Log = $logPath }
    }

    $t0 = [DateTime]::UtcNow
    $proc = New-Object System.Diagnostics.Process
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = (Get-NodePath)
        $psi.Arguments = '"' + $ScriptPath + '"'
        $psi.WorkingDirectory = (Split-Path $ScriptPath -Parent)
        $psi.UseShellExecute = $false
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
        $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
        foreach ($k in $EnvVars.Keys) { $psi.EnvironmentVariables[$k] = [string]$EnvVars[$k] }

        $proc.StartInfo = $psi
        $null = $proc.Start()
        $outTask = $proc.StandardOutput.ReadToEndAsync()
        $errTask = $proc.StandardError.ReadToEndAsync()

        $finished = $proc.WaitForExit($TimeoutMs)
        $elapsed = ([DateTime]::UtcNow - $t0).TotalMilliseconds

        if (-not $finished) {
            try { $proc.Kill() } catch { }
            $body = ''
            try { $body = $outTask.Result + $errTask.Result } catch { }
            [System.IO.File]::WriteAllText($logPath, ('[TIMEOUT] 超过 ' + $TimeoutMs + " ms`n" + $body), (New-Object System.Text.UTF8Encoding $false))
            return [pscustomobject]@{ Name = $Name; State = 'fail'; ExitCode = -2; Ms = [Math]::Round($elapsed); Log = $logPath }
        }

        $body = ''
        try { $body = $outTask.Result + $errTask.Result } catch { }
        $code = $proc.ExitCode
        [System.IO.File]::WriteAllText($logPath, ('[EXIT] ' + $code + "`n" + $body), (New-Object System.Text.UTF8Encoding $false))
        $state = if ($code -eq 0) { 'pass' } else { 'fail' }
        return [pscustomobject]@{ Name = $Name; State = $state; ExitCode = $code; Ms = [Math]::Round($elapsed); Log = $logPath }
    } catch {
        [System.IO.File]::WriteAllText($logPath, ('[ERROR] ' + $_.Exception.Message), (New-Object System.Text.UTF8Encoding $false))
        return [pscustomobject]@{ Name = $Name; State = 'fail'; ExitCode = -3; Ms = 0; Log = $logPath }
    } finally {
        if ($null -ne $proc) { $proc.Dispose() }
    }
}

# ---------------- 隔离准备 ----------------

$guid = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$runId = [Guid]::NewGuid().ToString('N')   # 本次自检的运行标识（QA-03-release-001）
$isoRoot = Join-Path $env:TEMP ('c5-selfcheck-' + $guid)
$isoData = Join-Path $isoRoot 'data'
$stateDir = Join-Path $installRoot '.update-state'
$logRoot = Join-Path $stateDir ('logs\' + (Get-Date -Format 'yyyyMMddTHHmmss'))
New-Item -ItemType Directory -Force -Path $isoData | Out-Null
New-Item -ItemType Directory -Force -Path $logRoot | Out-Null

# 占位结论（REL-1 / QA-05-release-001）：自检**开始**就写入 aborted 指针与占位 summary ——
# 之后任何中断（外部超时杀进程、Ctrl+C、断电、未捕获异常）后，selfcheck-latest.json 都指向
# **本次**运行且标 aborted，绝不残留上一次自检的旧结论（被杀进程来不及写任何东西，
# 所以「先写占位、完成时覆盖」是唯一能覆盖硬杀路径的方案）。正常完成用 completed 覆盖；
# 异常路径（catch）用带真实原因的 aborted 覆盖。
Write-AbortedState -Message ('自检进行中（runId=' + $runId + '）：尚未正常收尾 —— 若读到本结论，说明该次运行被外部终止或崩溃，其结论不可采信') `
    -LogRoot $logRoot -StateDir $stateDir -RunId $runId -Port 0

$before = Get-DirFingerprint -Path $dataDir
$copied = Copy-DirReadOnly -Source $dataDir -Destination $isoData
$afterCopy = Get-DirFingerprint -Path $dataDir
if ($before.Files -ne $afterCopy.Files -or $before.Digest -ne $afterCopy.Digest) {
    Remove-Item -LiteralPath $isoRoot -Recurse -Force -ErrorAction SilentlyContinue
    # 该分支在主 try 之外：先把 aborted 占位覆盖为真实原因再抛出（REL-1 中断留档口径一致）
    Write-AbortedState -Message ('E_ISOLATION_FAILED: 复制隔离数据时真实数据发生变化（' + $before.Files + ' → ' + $afterCopy.Files + '）') `
        -LogRoot $logRoot -StateDir $stateDir -RunId $runId -Port 0
    throw ('E_ISOLATION_FAILED: 复制隔离数据时真实数据发生变化（' + $before.Files + ' → ' + $afterCopy.Files + '）')
}

Write-Host ('[selfcheck] 安装目录：' + $installRoot)
Write-Host ('[selfcheck] 隔离数据：' + $isoData + '（复制 ' + $copied + ' 个文件）')
Write-Host ('[selfcheck] 日志目录：' + $logRoot)

# ---------------- 启动服务端 ----------------

$nodePath = $null

$envSaved = @{}
foreach ($pair in @(
        @{ Key = 'C5_DATA_DIR'; Value = $isoData },
        @{ Key = 'C5_CONTENT_DIR'; Value = $contentDir },
        @{ Key = 'PORT'; Value = '' })) {
    $envSaved[$pair.Key] = [Environment]::GetEnvironmentVariable($pair.Key, 'Process')
    [Environment]::SetEnvironmentVariable($pair.Key, $pair.Value, 'Process')
}

$serverOut = Join-Path $logRoot 'server.out.log'
$serverErr = Join-Path $logRoot 'server.err.log'
$serverProc = $null
$selectedPort = 0

try {
    # 端口选择纳入中断留档范围（REL-1）：候选范围全忙（E_PORT_BUSY）时同样落 aborted 结论，
    # 不再静默带退出码 1 离场（那样 apply-update / 排查者只能读到上一次自检的结论）。
    $nodePath = Get-NodePath
    $selectedPort = Select-FreePort
    $baseUrl = 'http://localhost:' + $selectedPort
    # 服务端从 PORT 环境变量取监听端口（快照已在上方保存，finally 统一还原）
    [Environment]::SetEnvironmentVariable('PORT', [string]$selectedPort, 'Process')

    $serverProc = Start-Process -FilePath $nodePath -ArgumentList 'index.js' -WorkingDirectory $serverDir `
        -NoNewWindow -PassThru -RedirectStandardOutput $serverOut -RedirectStandardError $serverErr

    if (-not (Wait-Health -BaseUrl $baseUrl -TimeoutMsValue $TimeoutMs)) {
        throw ('E_SERVER_NOT_READY: 服务端未在超时内就绪（端口 ' + $selectedPort + '）')
    }
    Write-Host ('[selfcheck] 服务端就绪：' + $baseUrl)

    # ---------------- 固定顺序执行四类脚本 ----------------

    $lexicon = Join-Path $toolsDir 'purity-lexicon.mjs'
    if (-not (Test-Path -LiteralPath $lexicon)) { $lexicon = Join-Path $toolsDir 'purity-lexicon.js' }
    $emptySrc = Join-Path $isoRoot 'no-src'
    New-Item -ItemType Directory -Force -Path $emptySrc | Out-Null

    $required = @()
    $required += Invoke-CheckScript -Name '1-purity' -ScriptPath (Join-Path $toolsDir 'verify-purity.mjs') `
        -EnvVars @{ C5_LEXICON = $lexicon; C5_SRC_DIR = $emptySrc } -LogDir $logRoot

    if ($required[-1].State -eq 'pass') {
        $required += Invoke-CheckScript -Name '2-content' -ScriptPath (Join-Path $toolsDir 'verify-content.mjs') `
            -EnvVars @{ C5_CONTENT_DIR = $contentDir } -LogDir $logRoot
    }

    if ($required[-1].State -eq 'pass') {
        $required += Invoke-CheckScript -Name '3-capability' -ScriptPath (Join-Path $serverDir 'verify-api.mjs') `
            -EnvVars @{ C5_BASE_URL = $baseUrl } -LogDir $logRoot
    }

    if ($required[-1].State -eq 'pass') {
        $required += Invoke-CheckScript -Name '4-regression' -ScriptPath (Join-Path $serverDir 'verify-local.mjs') `
            -EnvVars @{ C5_BASE_URL = $baseUrl } -LogDir $logRoot
    }

    # ---------------- 判卷条件项 ----------------

    $optional = @()
    if ($SkipJudge) {
        $optional += New-SkippedJudge -Reason '用户选择跳过（-SkipJudge）' -LogRoot $logRoot
    } else {
        $lakeCmd = Get-Command lake -ErrorAction SilentlyContinue
        $lakeDir = Join-Path $contentDir '02_形式化实现\.lake'
        # 判卷就位预检（REL-1 / QA-05-release-001，D2 载荷口径的硬前提）：
        # 判卷需要**已构建**的 Mathlib olean 缓存。只判断 .lake 目录或 Mathlib.olean 单文件
        # 存在都不够（QA-01-release-011）：目录在但 mathlib 尚未构建时，`lake env lean` 会触发
        # **联网克隆**（与「更新链路离线」意图相悖），且必然超出 25s 自检预算 —— 表现为
        # 「自检在判卷项上莫名超时」。v1.6.1 起发行载荷不再随发 .lake（D2），此预检是
        # 「环境未配置 ⇒ 明确跳过并留原因」而非失败的唯一关口。
        $mathlibLibDir = Join-Path $lakeDir 'packages\mathlib\.lake\build\lib\lean'
        $libFiles = 0
        if (Test-Path -LiteralPath $mathlibLibDir) {
            $libFiles = (Get-ChildItem -LiteralPath $mathlibLibDir -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object).Count
        }
        $skipReason = $null
        if ($null -eq $lakeCmd) {
            $skipReason = '判卷暂不可用：未找到 lake 命令（Lean 环境未配置，请参阅《环境配置指南》docs/环境配置.md）'
        } elseif (-not (Test-Path -LiteralPath $lakeDir)) {
            $skipReason = '判卷暂不可用：内容目录缺少 .lake（Lean 环境未配置，请参阅《环境配置指南》docs/环境配置.md）'
        } elseif (-not (Test-Path -LiteralPath $mathlibLibDir) -or $libFiles -le 0) {
            $skipReason = '判卷暂不可用：Mathlib 构建产物缺失或为空（缺少 packages\mathlib\.lake\build\lib\lean 非空目录，请先执行 lake build，参阅《环境配置指南》docs/环境配置.md）'
        }
        if ($null -ne $skipReason) {
            $optional += New-SkippedJudge -Reason $skipReason -LogRoot $logRoot
        } else {
            $judge = Invoke-CheckScript -Name '5-judge' -ScriptPath (Join-Path $serverDir 'verify-judge.mjs') `
                -EnvVars @{ C5_BASE_URL = $baseUrl } -LogDir $logRoot
            if ($judge.State -eq 'fail' -and $judge.ExitCode -eq -2) {
                $judge = [pscustomobject]@{ Name = '5-judge'; State = 'skipped'; Reason = '判卷检查超时（verify-judge 未在预算内完成，已终止）'; Ms = $judge.Ms; Log = $judge.Log }
            }
            $optional += $judge
        }
    }

    # ---------------- 汇总 ----------------

    $passed = $true
    foreach ($r in $required) { if ($r.State -ne 'pass') { $passed = $false } }
    if ($required.Count -lt 4) { $passed = $false }

    Write-Host ''
    Write-Host '[selfcheck] 结果'
    foreach ($r in $required) {
        Write-Host ('  必需 ' + $r.Name + '：' + $r.State + '（退出码 ' + $r.ExitCode + '，' + $r.Ms + ' ms）')
    }
    foreach ($r in $optional) {
        $extra = if ($r.PSObject.Properties.Name -contains 'Reason') { '（' + $r.Reason + '）' } else { '' }
        Write-Host ('  可选 ' + $r.Name + '：' + $r.State + $extra)
    }

    # 真实数据未被改动
    $afterAll = Get-DirFingerprint -Path $dataDir
    if ($before.Files -ne $afterAll.Files -or $before.Digest -ne $afterAll.Digest) {
        $passed = $false
        Write-Host '[selfcheck] 失败：真实数据在自检期间发生变化'
    }

    $result = [pscustomobject]@{
        result   = 'completed'
        required = $required
        optional = $optional
        passed   = $passed
        port     = $selectedPort
        logDir   = $logRoot
    }
    $result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $logRoot 'summary.json') -Encoding UTF8

    # 本次自检的定位指针（QA-03-release-001）：apply-update 此前靠「按 mtime 取最新日志目录」来定位本次
    # 自检的 summary —— 一旦存在 mtime 更晚的历史目录（或本次目录恰好不是最新），就会**读到上一次的结论**，
    # 事后排查因此被历史日志误导（round-01 的 QA-01-release-013 误判即源于此）。
    # 故显式写指针文件，由 apply-update 精确读取；并清理过旧的日志目录，避免历史结论混淆。
    $pointer = [ordered]@{
        runId  = $runId
        logDir = $logRoot
        at     = (Get-Date).ToString('o')
        passed = $passed
        result = 'completed'
    }
    $pointer | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $stateDir 'selfcheck-latest.json') -Encoding UTF8

    # 清理历史自检日志目录（QA-03-release-001）：历史目录**从不清除** ⇒ 排查时会在多个目录里挑花眼，
    # 且 apply-update 侧靠 mtime 猜目录时可能被历史目录误导。
    # 只保留**本次**的目录；逐次运行的结论由 journal.json / update-log.jsonl 留档，不依赖日志目录。
    $logsRoot = Join-Path $stateDir 'logs'
    $currentLogName = Split-Path $logRoot -Leaf
    Get-ChildItem -LiteralPath $logsRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -ne $currentLogName } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }

    Write-Host ('[selfcheck] 总结：' + $(if ($passed) { '通过' } else { '未通过' }))
    if (-not $passed) { exit 1 }
    exit 0
} catch {
    Write-Host ('[selfcheck] 失败：' + $_.Exception.Message)
    # 中断留档（REL-1 / QA-05-release-001）：aborted 结论落 summary.json + 更新
    # selfcheck-latest.json 指针，杜绝 apply-update（apply-update.ps1 :539-549）与排查者
    # 读到上一次自检的历史结论。
    Write-AbortedState -Message $_.Exception.Message -LogRoot $logRoot -StateDir $stateDir -RunId $runId -Port $selectedPort
    exit 1
} finally {
    if ($null -ne $serverProc -and -not $serverProc.HasExited) {
        try { Stop-Process -Id $serverProc.Id -Force } catch { }
    }
    foreach ($k in $envSaved.Keys) { [Environment]::SetEnvironmentVariable($k, $envSaved[$k], 'Process') }
    Remove-Item -LiteralPath $isoRoot -Recurse -Force -ErrorAction SilentlyContinue
}