# publish.ps1 —— 发布前检查、版本记录与发布
#
# 检查项（任一失败即阻断，且不写入版本记录）：
#   ① 版本号三段式且严格递增
#   ② 更新说明四段齐备并通过净化
#   ③ 净化门禁（源码 + 构建产物）
#   ④ 内容核验
#   ⑤ 能力断言（接口 / 本地版 / 身份 / 发行版）
#   ⑥ 回归（能力断言全集 + 端到端）
#   ⑦ 包边界（数据区 0、缓存 0、六类内容齐备）
#   ⑧ 校验值清单可二次复核
#   ⑨ 四项附件齐备
#   ⑩ 许可证文件存在
#   ⑪ 随行可用（包内自带运行时 + 启动脚本；依据 build\reports\pack-<版本>.json 与 zip 条目）
#
# 用法：
#   powershell -File tools\update\publish.ps1 [-Version <X.Y.Z>] [-Publish] [-Repo <owner/name>]

param(
    [string]$Version = '',
    [switch]$Publish,
    [string]$Repo = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$appRoot = Join-Path $repoRoot 'Channal_5_Windows'
$buildRoot = Join-Path $repoRoot 'build'
$reportDir = Join-Path $buildRoot 'reports'
$uploadDir = Join-Path $buildRoot 'release-upload'
$versionsPath = Join-Path $repoRoot 'release\versions.json'

. (Join-Path $PSScriptRoot 'version-lib.ps1')

if ([string]::IsNullOrWhiteSpace($Version)) {
    $Version = ([System.IO.File]::ReadAllText((Join-Path $repoRoot 'VERSION'), [System.Text.Encoding]::UTF8)).Trim()
}
if (-not (Test-VersionFormat -Version $Version)) { throw ('E_VERSION_FORMAT: 版本号不是三段式：' + $Version) }

$zipName = 'Channel5-Local-v' + $Version + '.zip'
$zipPath = Join-Path $buildRoot $zipName
$manifestPath = Join-Path $buildRoot 'checksums.sha256'
$notesPath = Join-Path $repoRoot ('release\notes\v' + $Version + '.md')

$results = New-Object System.Collections.ArrayList
$failed = @()

function Add-Result {
    param([string]$Name, [bool]$Ok, [string]$Detail = '')
    $null = $results.Add([pscustomobject]@{
            name   = $Name
            ok     = $Ok
            detail = $Detail
            at     = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        })
    if ($Ok) { Write-Host ('  PASS ' + $Name + $(if ($Detail) { ' — ' + $Detail } else { '' })) }
    else { Write-Host ('  FAIL ' + $Name + $(if ($Detail) { ' — ' + $Detail } else { '' })); $script:failed += $Name }
}

function Invoke-NodeScript {
    param([string]$ScriptPath, [hashtable]$EnvVars = @{}, [string[]]$Arguments = @())
    $saved = @{}
    foreach ($k in $EnvVars.Keys) {
        $saved[$k] = [Environment]::GetEnvironmentVariable($k, 'Process')
        [Environment]::SetEnvironmentVariable($k, [string]$EnvVars[$k], 'Process')
    }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & node $ScriptPath @Arguments 2>&1
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
        foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k], 'Process') }
    }
    return [pscustomobject]@{ Code = $code; Output = ($out -join "`n") }
}

Write-Host ('[publish] 版本 ' + $Version)
Write-Host ''

# ---------------- ① 版本 ----------------

Write-Host '① 版本号'
try {
    $null = Assert-VersionGreaterThan -Version $Version -VersionsPath $versionsPath
    Add-Result '版本号三段式且严格递增' $true $Version
} catch {
    Add-Result '版本号三段式且严格递增' $false $_.Exception.Message
}

# ---------------- ② 说明 ----------------

Write-Host '② 更新说明'
if (-not (Test-Path -LiteralPath $notesPath)) {
    Add-Result '更新说明四段齐备且通过净化' $false ('说明不存在：' + $notesPath)
} else {
    $notesText = [System.IO.File]::ReadAllText($notesPath, [System.Text.Encoding]::UTF8)
    $missing = @()
    foreach ($s in @('本次新增', '本次修复', '判卷准备状态', '更新步骤')) {
        if ($notesText -notmatch ('(?m)^#{2,3}\s+.*' + [regex]::Escape($s))) { $missing += $s }
    }
    $noteCheck = Invoke-NodeScript -ScriptPath (Join-Path $PSScriptRoot 'verify-notes.mjs') -Arguments @($notesPath)
    if ($missing.Count -gt 0) { Add-Result '更新说明四段齐备且通过净化' $false ('缺段：' + ($missing -join '、')) }
    elseif ($noteCheck.Code -ne 0) { Add-Result '更新说明四段齐备且通过净化' $false '净化未通过' }
    else { Add-Result '更新说明四段齐备且通过净化' $true }
}

# ---------------- ③④ 净化与内容 ----------------

Write-Host '③ 净化门禁'
$purity = Invoke-NodeScript -ScriptPath (Join-Path $appRoot 'tools\verify-purity.mjs')
Add-Result '净化门禁（源码 + 构建产物）' ($purity.Code -eq 0) ($purity.Output -split "`n" | Select-Object -Last 1)

Write-Host '④ 内容核验'
$content = Invoke-NodeScript -ScriptPath (Join-Path $appRoot 'tools\verify-content.mjs')
Add-Result '内容核验' ($content.Code -eq 0) ($content.Output -split "`n" | Select-Object -Last 1)

# ---------------- ⑤⑥ 能力与回归（需启动服务端） ----------------

Write-Host '⑤⑥ 能力断言与回归'

# 端口范围化（REL-2 / ★R-05 / QA-04-release-005）：不再把 5175 单点写死为「断言端口可用」判据。
# 口径与桌面外壳（winapp_build/main-src/lib/port-probe.js）对齐：5175..5194 线性探测，
# 无关进程占用首选端口**不构成**「端口不可用」—— 自动回退下一空闲端口；
# 只有整段被占才判失败，且逐端口上报占用者 OwningProcess 归属（不自动结束进程）。
$appPortRange = 5175..5194
$port = 0
$busyOwners = @()
foreach ($candidate in $appPortRange) {
    $conn = Get-NetTCPConnection -LocalPort $candidate -State Listen -ErrorAction SilentlyContinue
    if ($null -eq $conn) { $port = $candidate; break }
    foreach ($op in (@($conn | ForEach-Object { $_.OwningProcess }) | Sort-Object -Unique)) {
        $pname = try { (Get-Process -Id $op -ErrorAction Stop).ProcessName } catch { 'pid ' + $op }
        $busyOwners += ('端口 ' + $candidate + ' ← ' + $pname + '（pid ' + $op + '）')
    }
}
if ($port -eq 0) {
    Add-Result '断言端口可用' $false ('应用端口段 5175..5194 全部被占用，请关闭占用程序后重试（不会自动结束进程）。占用者：' + (($busyOwners | Select-Object -Unique) -join '；'))
} else {
    Add-Result '断言端口可用' $true ('选中端口 ' + $port + $(if ($port -ne 5175) { '（5175 被无关进程占用，已按 5175..5194 口径自动回退）' } else { '' }))
    $srvOut = Join-Path $buildRoot 'publish-server.out.log'
    $srvErr = Join-Path $buildRoot 'publish-server.err.log'
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if ($null -eq $nodeCmd) {
        Add-Result '断言服务端启动' $false '未找到 node'
    } else {
        # 启动一个服务端实例并等待健康检查就绪；返回 Process 对象或 $null
        $startServer = {
            param([string]$Dir, [string]$OutLog, [string]$ErrLog)
            # 把选中的断言端口交给服务端（index.js 读 PORT，缺省 5175）：5175 被占而回退到 5176.. 时，
            # 若不注入 PORT，服务端仍绑 5175 并以 EADDRINUSE 退出，而健康检查轮询的是回退端口，必然超时。
            # 与 C5_DATA_DIR 同样的做法：启动前注入、启动后立即还原，不泄漏到后续子进程（verify-e2e 自行固定端口）。
            $savedPort = [Environment]::GetEnvironmentVariable('PORT', 'Process')
            [Environment]::SetEnvironmentVariable('PORT', [string]$port, 'Process')
            try {
                $proc = Start-Process -FilePath $nodeCmd.Source -ArgumentList 'index.js' -WorkingDirectory $Dir `
                    -NoNewWindow -PassThru -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog
            } finally {
                if ($null -eq $savedPort) { [Environment]::SetEnvironmentVariable('PORT', $null, 'Process') }
                else { [Environment]::SetEnvironmentVariable('PORT', $savedPort, 'Process') }
            }
            # 就绪窗口 90 s：安静机器上冷启动约 6 s，但机器负载高时（Lean 工作池冷启、杀毒扫描）实测可达 37 s，
            # 原先的 40 s 余量太紧，会把「慢」误判成「起不来」。超时后仍如实返回 $null → 断言失败。
            $deadline = (Get-Date).AddSeconds(90)
            while ((Get-Date) -lt $deadline) {
                try {
                    $r = Invoke-WebRequest -Uri ('http://localhost:' + $port + '/api/health') -UseBasicParsing -TimeoutSec 3
                    if ($r.StatusCode -eq 200) { return $proc }
                } catch { }
                Start-Sleep -Milliseconds 400
            }
            if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
            return $null
        }

        # 第一轮：网页版服务（接口 / 身份 / 全集断言）
        # 注入临时数据根，避免断言写入污染真实学习数据或构建目录
        $webServer = Join-Path $appRoot 'server'
        $probeDataWeb = Join-Path $buildRoot 'publish-data-web'
        if (Test-Path -LiteralPath $probeDataWeb) { Remove-Item -LiteralPath $probeDataWeb -Recurse -Force }
        New-Item -ItemType Directory -Force -Path $probeDataWeb | Out-Null
        $savedDataDir = [Environment]::GetEnvironmentVariable('C5_DATA_DIR', 'Process')
        [Environment]::SetEnvironmentVariable('C5_DATA_DIR', $probeDataWeb, 'Process')
        try {
            $srv = & $startServer $webServer $srvOut $srvErr
        } finally {
            if ($null -eq $savedDataDir) { [Environment]::SetEnvironmentVariable('C5_DATA_DIR', $null, 'Process') }
            else { [Environment]::SetEnvironmentVariable('C5_DATA_DIR', $savedDataDir, 'Process') }
        }
        try {
            Add-Result '断言服务端启动（网页版）' ($null -ne $srv)
            if ($null -ne $srv) {
                foreach ($pair in @(
                        @{ Name = '能力断言（接口）'; Script = 'verify-api.mjs' },
                        @{ Name = '身份与数据隔离'; Script = 'verify-cookie.mjs' },
                        @{ Name = '发行版事实（网页版）'; Script = 'verify-edition.mjs' })) {
                    $r = Invoke-NodeScript -ScriptPath (Join-Path $webServer $pair.Script) -EnvVars @{ C5_BASE_URL = ('http://localhost:' + $port) }
                    $tail = ($r.Output -split "`n" | Select-Object -Last 1)
                    Add-Result $pair.Name ($r.Code -eq 0) $tail
                }
                $v15 = Invoke-NodeScript -ScriptPath (Join-Path $appRoot 'verify-v15.mjs') -EnvVars @{ }
                $tail = ($v15.Output -split "`n" | Select-Object -Last 1)
                Add-Result '能力断言（全集）' ($v15.Code -eq 0) $tail
            }
        } finally {
            if ($null -ne $srv -and -not $srv.HasExited) { Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue }
            Start-Sleep -Milliseconds 700
        }

        # 第二轮：本地版服务（本地版语义 / 发行版事实）
        $localServer = Join-Path $buildRoot 'stage\server'
        if (Test-Path -LiteralPath (Join-Path $localServer 'index.js')) {
            $probeDataLocal = Join-Path $buildRoot 'publish-data-local'
            if (Test-Path -LiteralPath $probeDataLocal) { Remove-Item -LiteralPath $probeDataLocal -Recurse -Force }
            New-Item -ItemType Directory -Force -Path $probeDataLocal | Out-Null
            $savedDataDir2 = [Environment]::GetEnvironmentVariable('C5_DATA_DIR', 'Process')
            [Environment]::SetEnvironmentVariable('C5_DATA_DIR', $probeDataLocal, 'Process')
            try {
                $srv2 = & $startServer $localServer (Join-Path $buildRoot 'publish-local.out.log') (Join-Path $buildRoot 'publish-local.err.log')
            } finally {
                if ($null -eq $savedDataDir2) { [Environment]::SetEnvironmentVariable('C5_DATA_DIR', $null, 'Process') }
                else { [Environment]::SetEnvironmentVariable('C5_DATA_DIR', $savedDataDir2, 'Process') }
            }
            try {
                Add-Result '断言服务端启动（本地版）' ($null -ne $srv2)
                if ($null -ne $srv2) {
                    foreach ($pair in @(
                            @{ Name = '能力断言（本地版）'; Script = 'verify-local.mjs' })) {
                        $r = Invoke-NodeScript -ScriptPath (Join-Path $localServer $pair.Script) -EnvVars @{ C5_BASE_URL = ('http://localhost:' + $port) }
                        $tail = ($r.Output -split "`n" | Select-Object -Last 1)
                        Add-Result $pair.Name ($r.Code -eq 0) $tail
                    }
                }
            } finally {
                if ($null -ne $srv2 -and -not $srv2.HasExited) { Stop-Process -Id $srv2.Id -Force -ErrorAction SilentlyContinue }
                Start-Sleep -Milliseconds 700
            }
        } else {
            Add-Result '断言服务端启动（本地版）' $false '缺少发行目录，请先运行打包脚本'
        }

        # 上一轮服务刚被 Stop-Process，端口可能仍被占用；verify-e2e 用同一端口自行起服务，
        # 抢不到端口会把整段断言打成「脚本异常中止（Cannot index into a null array）」（round-09 实测）。
        # 端到端脚本自带启动与停止
        for ($ws = 0; $ws -lt 24; $ws++) {
            $stillUp = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
            if (-not $stillUp) { break }
            Start-Sleep -Milliseconds 500
        }
        # 在 $ErrorActionPreference = 'Stop' 下，子进程写到 stderr 的内容经 2>&1 会被包装成终止性错误，
        # 使 publish 在写出检查报告之前就中断（例如服务端未就绪时 verify-e2e 的连接错误）。
        # 此处与 Invoke-NodeScript 一致：调用期间降为 Continue，仅以退出码判定该项。
        $savedEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $e2eOutput = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $appRoot 'verify-e2e.ps1') 2>&1
            $e2eCode = $LASTEXITCODE
        } finally { $ErrorActionPreference = $savedEap }
        $e2eTail = ($e2eOutput | Where-Object { $_ -match '硬指标失败项' } | Select-Object -Last 1)
        Add-Result '端到端回归' ($e2eCode -eq 0) ([string]$e2eTail)
    }
}

# ---------------- ⑦ 包边界 ----------------

Write-Host '⑦ 包边界'
$boundaryReport = Join-Path $reportDir ('boundary-' + $Version + '.json')
if (-not (Test-Path -LiteralPath $boundaryReport)) {
    Add-Result '包边界（数据区 0、缓存 0、内容齐备）' $false '缺少边界扫描报告，请先运行打包脚本'
} else {
    $b = Get-Content -LiteralPath $boundaryReport -Raw -Encoding UTF8 | ConvertFrom-Json
    $ok = ($b.serverDataPaths -eq 0) -and ($b.lakePaths -eq 0) -and (@($b.missingCategories).Count -eq 0)
    Add-Result '包边界（数据区 0、缓存 0、内容齐备）' $ok ('文件 ' + $b.fileCount + ' 个')
}

# ---------------- ⑧ 清单可复核 ----------------

Write-Host '⑧ 清单可复核'
if (-not (Test-Path -LiteralPath $zipPath) -or -not (Test-Path -LiteralPath $manifestPath)) {
    Add-Result '校验值清单可二次复核' $false '缺少发布包或清单'
} else {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'checksums.ps1') -Action Verify -Target $zipPath -Manifest $manifestPath | Out-Null
    Add-Result '校验值清单可二次复核' ($LASTEXITCODE -eq 0)
}

# ---------------- ⑨ 附件齐备 ----------------

Write-Host '⑨ 附件齐备'
$attachments = @(
    $zipPath,
    $manifestPath,
    $notesPath,
    (Join-Path $PSScriptRoot 'apply-update.ps1')
)
$missingAttachments = @($attachments | Where-Object { -not (Test-Path -LiteralPath $_) })
Add-Result '四项附件齐备' ($missingAttachments.Count -eq 0) ($missingAttachments -join '、')

# ---------------- ⑩ 许可证 ----------------

Write-Host '⑩ 许可证'
Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
$licensePath = Join-Path $repoRoot 'LICENSE'
$licenseOk = (Test-Path -LiteralPath $licensePath) -and ((Get-Item -LiteralPath $licensePath).Length -gt 0)
# 开源分发要求「随副本提供许可证」：仓库里有还不够，发行包里也得有一份。
$zipLicenseOk = $false
if (Test-Path -LiteralPath $zipPath) {
    try {
        $zipLic = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
        try { $zipLicenseOk = @($zipLic.Entries | Where-Object { $_.FullName.Replace('\','/') -eq 'LICENSE' }).Count -gt 0 }
        finally { $zipLic.Dispose() }
    } catch { $zipLicenseOk = $false }
}
$licenseDetail = @(
    $(if ($licenseOk) { '仓库 LICENSE 存在' } else { '仓库缺少 LICENSE' }),
    $(if (-not (Test-Path -LiteralPath $zipPath)) { '尚未打包' } elseif ($zipLicenseOk) { '发行包内含 LICENSE' } else { '发行包缺少 LICENSE' })
) -join '；'
Add-Result '许可证（仓库 + 发行包）' ($licenseOk -and $zipLicenseOk) $licenseDetail

# ---------------- ⑪ 随行可用 ----------------

Write-Host '⑪ 随行可用'
Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
$packReport = Join-Path $reportDir ('pack-' + $Version + '.json')
$portableOk = $true
$portableParts = @()
if (-not (Test-Path -LiteralPath $packReport)) {
    $portableOk = $false
    $portableParts += '缺少打包事实报告，请先运行打包脚本'
} else {
    $pk = Get-Content -LiteralPath $packReport -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($null -eq $pk.runtime -or -not $pk.runtime.included) {
        $portableOk = $false
        $portableParts += '包内未随附运行时（-WithoutRuntime 打出的包不能开箱即用）'
    } else {
        $runtimeMajor = 0
        try { $runtimeMajor = [int]([regex]::Match([string]$pk.runtime.version, '\d+').Value) } catch { }
        if ($runtimeMajor -lt 18) {
            $portableOk = $false
            $portableParts += ('运行时版本过低：' + $pk.runtime.version)
        } else {
            $portableParts += ('node ' + $pk.runtime.version)
        }
    }
}
if ($portableOk) {
    if (-not (Test-Path -LiteralPath $zipPath)) {
        $portableOk = $false
        $portableParts += '缺少发布包'
    } else {
        try {
            $zipRead = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
            try {
                # zip 条目名在 Windows 侧压缩时是反斜杠（runtime\node.exe），统一成 / 再比对
                $entryNames = @($zipRead.Entries | ForEach-Object { $_.FullName.Replace('\','/') })
                if (-not ($entryNames -contains 'runtime/node.exe')) { $portableOk = $false; $portableParts += '包内缺少 runtime/node.exe' }
                if (-not ($entryNames -contains 'start.ps1')) { $portableOk = $false; $portableParts += '包内缺少 start.ps1' }
                if (-not ($entryNames -contains 'runtime/LICENSE-node.txt')) { $portableOk = $false; $portableParts += '包内缺少 runtime/LICENSE-node.txt' }
            } finally { $zipRead.Dispose() }
        } catch {
            $portableOk = $false
            $portableParts += ('读取发布包失败：' + $_.Exception.Message)
        }
    }
}
Add-Result '随行可用（自带运行时 + 启动脚本）' $portableOk ($portableParts -join '；')

# ---------------- 报告 ----------------

New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
$report = [pscustomobject]@{
    version   = $Version
    at        = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    passed    = ($failed.Count -eq 0)
    failed    = @($failed)
    checks    = @($results)
}
$report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $reportDir ('publish-check-' + $Version + '.json')) -Encoding UTF8

Write-Host ''
if ($failed.Count -gt 0) {
    Write-Host ('[publish] 检查未通过：' + ($failed -join '、'))
    Write-Host ('[publish] 报告：' + (Join-Path $reportDir ('publish-check-' + $Version + '.json')))
    Write-Host '[publish] 未写入版本记录'
    exit 1
}

Write-Host '[publish] 全部检查通过'

# ---------------- 追加版本记录 ----------------

$doc = Get-Content -LiteralPath $versionsPath -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($v in @($doc.versions)) {
    if ($null -ne $v -and [string]$v.version -eq $Version) {
        throw ('E_VERSION_CONFLICT: 版本记录中已存在 ' + $Version)
    }
}

$summary = (($notesText -split "`r?`n") | Where-Object { $_.Trim() -and -not $_.StartsWith('#') } | Select-Object -First 1)
if ([string]::IsNullOrWhiteSpace($summary)) { $summary = '版本 ' + $Version }

$record = [ordered]@{
    version   = $Version
    date      = (Get-Date -Format 'yyyy-MM-dd')
    tag       = 'v' + $Version
    summary   = $summary.Trim()
    notes     = 'release/notes/v' + $Version + '.md'
    manifest  = 'checksums.sha256'
    package   = $zipName
    selfCheck = [ordered]@{ purity = $true; content = $true; capability = $true; regression = $true }
    status    = '已发布'
}

$backupVersions = $versionsPath + '.bak'
Copy-Item -LiteralPath $versionsPath -Destination $backupVersions -Force
try {
    $doc.versions = @($doc.versions) + @($record)
    $json = $doc | ConvertTo-Json -Depth 8
    [System.IO.File]::WriteAllText($versionsPath, $json, (New-Object System.Text.UTF8Encoding $false))
    Write-Host ('[publish] 已追加版本记录：' + $Version)
} catch {
    Copy-Item -LiteralPath $backupVersions -Destination $versionsPath -Force
    throw
}

# ---------------- 发布 ----------------

if (-not $Publish) {
    Write-Host '[publish] 未指定 -Publish：仅完成检查与记录'
    exit 0
}

if (Test-Path -LiteralPath $uploadDir) { Remove-Item -LiteralPath $uploadDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $uploadDir | Out-Null
Copy-Item -LiteralPath $zipPath -Destination (Join-Path $uploadDir $zipName) -Force
Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $uploadDir 'checksums.sha256') -Force
Copy-Item -LiteralPath $notesPath -Destination (Join-Path $uploadDir ('v' + $Version + '-notes.md')) -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'apply-update.ps1') -Destination (Join-Path $uploadDir 'apply-update.ps1') -Force

$gh = Get-Command gh -ErrorAction SilentlyContinue
if ($null -eq $gh -or [string]::IsNullOrWhiteSpace($Repo)) {
    $uploadGuide = @"
# 手工上传步骤（版本 $Version）

1. 在代码托管平台创建标签：v$Version
2. 新建 Release，标题与说明首段一致，正文使用 v$Version-notes.md 的内容
3. 上传本目录内四项附件：
   - $zipName
   - checksums.sha256
   - v$Version-notes.md
   - apply-update.ps1
4. 上传完成后运行：node tools\update\verify-release.mjs --local build\release-upload
"@
    [System.IO.File]::WriteAllText((Join-Path $uploadDir 'UPLOAD.md'), $uploadGuide, (New-Object System.Text.UTF8Encoding $false))
    Write-Host '[publish] 未检测到可用的发布客户端或未指定仓库：已生成待上传目录'
    Write-Host ('[publish] 待上传目录：' + $uploadDir)
    exit 0
}

$tag = 'v' + $Version
$releaseNotes = Join-Path $uploadDir ('v' + $Version + '-notes.md')
$createArgs = @('release', 'create', $tag, '--repo', $Repo, '--title', ('版本 ' + $Version), '--notes-file', $releaseNotes,
    (Join-Path $uploadDir $zipName), (Join-Path $uploadDir 'checksums.sha256'), $releaseNotes, (Join-Path $uploadDir 'apply-update.ps1'))
& gh @createArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host '[publish] 发布客户端执行失败：请按待上传目录内的手工步骤完成'
    exit 1
}

Write-Host ('[publish] 已创建 Release ' + $tag)
exit 0
