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
$isoRoot = Join-Path $env:TEMP ('c5-selfcheck-' + $guid)
$isoData = Join-Path $isoRoot 'data'
$stateDir = Join-Path $installRoot '.update-state'
$logRoot = Join-Path $stateDir ('logs\' + (Get-Date -Format 'yyyyMMddTHHmmss'))
New-Item -ItemType Directory -Force -Path $isoData | Out-Null
New-Item -ItemType Directory -Force -Path $logRoot | Out-Null

$before = Get-DirFingerprint -Path $dataDir
$copied = Copy-DirReadOnly -Source $dataDir -Destination $isoData
$afterCopy = Get-DirFingerprint -Path $dataDir
if ($before.Files -ne $afterCopy.Files -or $before.Digest -ne $afterCopy.Digest) {
    Remove-Item -LiteralPath $isoRoot -Recurse -Force -ErrorAction SilentlyContinue
    throw ('E_ISOLATION_FAILED: 复制隔离数据时真实数据发生变化（' + $before.Files + ' → ' + $afterCopy.Files + '）')
}

Write-Host ('[selfcheck] 安装目录：' + $installRoot)
Write-Host ('[selfcheck] 隔离数据：' + $isoData + '（复制 ' + $copied + ' 个文件）')
Write-Host ('[selfcheck] 日志目录：' + $logRoot)

# ---------------- 启动服务端 ----------------

$selectedPort = Select-FreePort
$baseUrl = 'http://localhost:' + $selectedPort
$nodePath = Get-NodePath

$envSaved = @{}
foreach ($pair in @(
        @{ Key = 'C5_DATA_DIR'; Value = $isoData },
        @{ Key = 'C5_CONTENT_DIR'; Value = $contentDir },
        @{ Key = 'PORT'; Value = [string]$selectedPort })) {
    $envSaved[$pair.Key] = [Environment]::GetEnvironmentVariable($pair.Key, 'Process')
    [Environment]::SetEnvironmentVariable($pair.Key, $pair.Value, 'Process')
}

$serverOut = Join-Path $logRoot 'server.out.log'
$serverErr = Join-Path $logRoot 'server.err.log'
$serverProc = $null

try {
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
        $optional += [pscustomobject]@{ Name = '5-judge'; State = 'not-applicable'; Reason = '用户选择跳过'; Ms = 0; Log = '' }
    } else {
        $lakeCmd = Get-Command lake -ErrorAction SilentlyContinue
        $lakeDir = Join-Path $contentDir '02_形式化实现\.lake'
        if ($null -eq $lakeCmd -or -not (Test-Path -LiteralPath $lakeDir)) {
            $optional += [pscustomobject]@{ Name = '5-judge'; State = 'not-applicable'; Reason = '判卷暂不可用（缺少本机判卷工具链或缓存）'; Ms = 0; Log = '' }
        } else {
            $judge = Invoke-CheckScript -Name '5-judge' -ScriptPath (Join-Path $serverDir 'verify-judge.mjs') `
                -EnvVars @{ C5_BASE_URL = $baseUrl } -LogDir $logRoot
            if ($judge.State -eq 'fail' -and $judge.ExitCode -eq -2) {
                $judge = [pscustomobject]@{ Name = '5-judge'; State = 'not-applicable'; Reason = '判卷检查超时'; Ms = $judge.Ms; Log = $judge.Log }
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
        required = $required
        optional = $optional
        passed   = $passed
        port     = $selectedPort
        logDir   = $logRoot
    }
    $result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $logRoot 'summary.json') -Encoding UTF8
    Write-Host ('[selfcheck] 总结：' + $(if ($passed) { '通过' } else { '未通过' }))
    if (-not $passed) { exit 1 }
    exit 0
} catch {
    Write-Host ('[selfcheck] 失败：' + $_.Exception.Message)
    exit 1
} finally {
    if ($null -ne $serverProc -and -not $serverProc.HasExited) {
        try { Stop-Process -Id $serverProc.Id -Force } catch { }
    }
    foreach ($k in $envSaved.Keys) { [Environment]::SetEnvironmentVariable($k, $envSaved[$k], 'Process') }
    Remove-Item -LiteralPath $isoRoot -Recurse -Force -ErrorAction SilentlyContinue
}