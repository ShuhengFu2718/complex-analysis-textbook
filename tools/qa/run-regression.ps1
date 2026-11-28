<#
.SYNOPSIS
    统一回归入口：按泳道跑"必跑回归集 + 该泳道新增测试"，逐项留证并汇总。

.DESCRIPTION
    把 spec.md §2.1 的必跑回归清单 + 各泳道在 tools/qa/lanes/<lane>/ 下新增的测试脚本，
    收敛到一个可重复执行的入口，避免"回归靠人工记清单"。

    每条泳道可独立起停服务；纯静态脚本（不需要服务）自动跳过服务生命周期。
    所有执行结果统一落到 <lane>/evidence/results.jsonl，由 build-report.mjs 汇总。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 01 -Lanes api
    powershell -ExecutionPolicy Bypass -File tools\qa\run-regression.ps1 -Round 01 -Only verify-api,verify-v16
#>
[CmdletBinding()]
param(
    [string]$Round = '01',
    [string[]]$Lanes = @('api', 'frontend', 'content', 'formal', 'e2e'),
    [string[]]$Only = @(),
    [switch]$NoLaneTests,
    [int]$TimeoutSeconds = 1800,
    [int]$LeanWorkers = 1
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

# 重脚本的回归预算单列（round-05/06 台账建议，round-08 因 3600 s 超时再次假红）：
#   qa-formal-latency-matrix = 10 档真实 Lean 重计算（0.1 s ~ 300 s），LSP 与 CLI 各跑一遍，
#   实测 1614 s（round-06）/ 1952 s（round-05）；默认 1800 s 会稳定超时。
#   取 max($TimeoutSeconds, 下限)：调用方给了更大的预算时不被这里压小。
$ScriptTimeoutFloor = @{
    'qa-formal-latency-matrix' = 2700
}

# ⚠ 归一化 -Lanes：PowerShell 的 `-File` 调用**不拆分**逗号列表，
#   `powershell -File run-regression.ps1 -Lanes api,content` 会把整个字符串当成一条泳道
#   ⇒ `$Plan.ContainsKey($lane)` 恒假 ⇒ 一条都不跑却报「成功」= 假绿。
#   按逗号显式拆分（与 New-QaLanes.ps1 同一口径，保证两处行为一致）。
$Lanes = @(
    foreach ($l in $Lanes) {
        foreach ($part in ([string]$l -split ',')) {
            $t = $part.Trim()
            if ($t) { $t }
        }
    }
)
# -Only 同理（虽然它按名字匹配，逗号串会被当作一个名字而匹配不到任何东西）
$Only = @(
    foreach ($o in $Only) {
        foreach ($part in ([string]$o -split ',')) {
            $t = $part.Trim()
            if ($t) { $t }
        }
    }
)

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$qaRoot = $PSScriptRoot

# 泳道 → 回归脚本清单（相对泳道工位根）。'static' 标记表示不需要起服务。
#
# 依赖说明（2026-10-22 实测校正）：
#   · verify-local.mjs 要求服务端 edition.json = local（身份/数据管理语义与 web 版不同），
#     跑在泳道的默认 web 版服务上必然失败 → 由 api 泳道自建 local 版实例单独执行，不进自动计划。
#   · verify-quiz-full.mjs 会对 /api/judge 发起真实判卷（需 Lean）→ 归 formal 泳道执行，
#     放在有 Lean 工作池的泳道才不至于走慢路径超时。
#   · verify-cookie / verify-edition / verify-quiz-full 原本硬编码 5175，
#     已改为 C5_BASE_URL 覆盖（缺陷 QA-01-release-001 的修复项），故可在并行泳道中运行。
$Plan = @{
    'api'      = @(
        @{ script = 'server/verify-api.mjs';       kind = 'node';  needServer = $true },
        @{ script = 'server/verify-cookie.mjs';    kind = 'node';  needServer = $true },
        @{ script = 'server/verify-edition.mjs';   kind = 'node';  needServer = $true },
        @{ script = 'tests/qa-api-*.mjs';          kind = 'node';  needServer = $true;  glob = $true }
    )
    'frontend' = @(
        @{ script = 'tools/verify-purity.mjs';     kind = 'node';  needServer = $false },
        @{ script = 'tools/verify-content.mjs';    kind = 'node';  needServer = $false },
        @{ script = 'tools/verify-ui-switch.mjs';  kind = 'node';  needServer = $false },
        @{ script = 'tests/qa-frontend-*.mjs';     kind = 'node';  needServer = $true;  glob = $true }
    )
    'content'  = @(
        @{ script = 'tools/verify-content.mjs';    kind = 'node';  needServer = $false },
        @{ script = 'tools/verify-purity.mjs';     kind = 'node';  needServer = $false },
        @{ script = 'server/audit-quiz-static.mjs'; kind = 'node'; needServer = $false },
        # ⚠ content 泳道**不是纯静态泳道**：下面这 7 个脚本会 `fetch(BASE + '/api/...')`
        #   取线上服务的数据。原计划把 `tests/qa-content-*.mjs` 整组标成 needServer=$false，
        #   而回归入口只按「整组里有没有 needServer=$true」决定是否起服务
        #   ⇒ 入口**不会**起服务 ⇒ 这 7 个脚本全部因 `fetch failed` 假红（round-04 实测）。
        #   修法：把「依赖服务的脚本」单独列出来并标 needServer=$true，
        #   静态脚本仍走通配且标 $false（入口只要看到组内有一条 $true 就会起服务）。
        @{ script = 'tests/qa-content-answer-libname.mjs';          kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-content-api-leak.mjs';                kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-content-logic-parity.mjs';            kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-content-prompt-answer-divergence.mjs'; kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-content-schema-compat.mjs';           kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-content-schema-fallback.mjs';         kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-content-viz-registry.mjs';            kind = 'node'; needServer = $true },
        # 静态脚本（不访问服务）：仍用通配收集，但排除上面 7 个服务依赖脚本
        @{ script = 'tests/qa-content-*.mjs';      kind = 'node';  needServer = $false; glob = $true;
           exclude = @(
               'qa-content-answer-libname.mjs', 'qa-content-api-leak.mjs',
               'qa-content-logic-parity.mjs', 'qa-content-prompt-answer-divergence.mjs',
               'qa-content-schema-compat.mjs', 'qa-content-schema-fallback.mjs',
               'qa-content-viz-registry.mjs'
           ) }
    )
    'formal'   = @(
        @{ script = 'server/verify-judge.mjs';               kind = 'node'; needServer = $true },
        @{ script = 'server/verify-quiz-full.mjs';           kind = 'node'; needServer = $true },
        @{ script = 'server/verify-compile-parity.mjs';     kind = 'node'; needServer = $false },
        @{ script = 'server/verify-compile-concurrency.mjs'; kind = 'node'; needServer = $false },
        @{ script = 'tests/qa-formal-*.mjs';                kind = 'node'; needServer = $true; glob = $true }
    )
    'e2e'      = @(
        @{ script = 'verify-v15.mjs';          kind = 'node'; needServer = $true },
        @{ script = 'verify-v16.mjs';          kind = 'node'; needServer = $true },
        @{ script = 'tests/qa-e2e-*.mjs';      kind = 'node'; needServer = $true; glob = $true }
    )
    'release'  = @(
        @{ script = 'tools/update/test-checksums.ps1';     kind = 'ps1'; needServer = $false },
        @{ script = 'tools/update/test-env.ps1';           kind = 'ps1'; needServer = $false },
        @{ script = 'tools/update/test-notes.ps1';         kind = 'ps1'; needServer = $false },
        @{ script = 'tools/update/_test-boundary.ps1';     kind = 'ps1'; needServer = $false },
        @{ script = 'tools/update/verify-portable.mjs';    kind = 'node'; needServer = $false },
        @{ script = 'tools/update/verify-fresh-start.mjs'; kind = 'node'; needServer = $false },
        @{ script = 'tests/qa-release-*.mjs';              kind = 'node'; needServer = $false; glob = $true }
    )
}

function Invoke-Native {
    param([string]$Exe, [string[]]$Arguments, [string]$WorkDir)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location $WorkDir
    try {
        # ⚠ 必须用**临时文件**承接子进程输出，而**不能**用实时管道（`& $Exe @Arguments 2>&1 | ...`）：
        #   管道会被「继承了同一输出句柄的长驻后台进程」一直占住 —— 例如 Start-LaneServer.ps1
        #   起的常驻 node 服务仍持有父进程的 stdout 句柄 ⇒ 父进程永远等不到管道关闭 ⇒
        #   **回归入口会卡在「起服务」这一步，一个脚本都不跑**（表现为只输出起服务日志、再无下文）。
        #   这与「门禁存在但不起作用」是同一类问题，故本次一并修正并加实跑验证。
        $tmpOut = [System.IO.Path]::GetTempFileName()
        $tmpErr = [System.IO.Path]::GetTempFileName()
        try {
            # 含空格的参数必须显式加引号（Start-Process 不会自动加）
            $argList = @($Arguments | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } })
            # ⚠ **不能用 -Wait**：`Start-Process -Wait` 会连同**后代进程**一起等
            #   （Start-LaneServer.ps1 起的常驻 node 服务是它的后代）⇒ 父进程永远等不到结束 ⇒
            #   回归入口卡在「起服务」这一步、一个脚本都不跑。
            #   这里只轮询**直接子进程**的退出状态；长驻的后台服务不受影响。
            $proc = Start-Process -FilePath $Exe -ArgumentList $argList -WorkingDirectory $WorkDir `
                -NoNewWindow -PassThru -RedirectStandardOutput $tmpOut -RedirectStandardError $tmpErr
            # ⚠ **必须先取一次 Handle**：Start-Process -PassThru 返回的 Process 对象在句柄未被
            #   显式持有时，进程退出后 `ExitCode` 会是 **$null**（不是 0！）。
            #   后果：`-ne 0` 判定为真 ⇒ **真正通过的脚本被标成 FAIL**（假红），
            #   汇总行还会打印成 `(exit=)`（空）。
            #   这是台账数据的生死线：退出码取不到 ⇒ 通过/失败统计完全不可信。
            $null = $proc.Handle
            while (-not $proc.HasExited) { Start-Sleep -Milliseconds 200 }
            $proc.WaitForExit()   # 刷新 ExitCode 缓存（只轮询 HasExited 不会刷新，ExitCode 会是 $null）
            $code = $proc.ExitCode
            if ($null -eq $code) {
                # 兜底：句柄仍未拿到退出码时，用 Wait-Process 的方式再取一次
                try { $p2 = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue; if ($p2) { $p2.WaitForExit() } } catch { }
                try { $code = $proc.ExitCode } catch { }
                if ($null -eq $code) { $code = -1 }   # 取不到就明确标成异常退出，绝不当作 0（通过）
            }
            # 子进程按 UTF-8 写盘（PS 5.1 默认读 ANSI）⇒ 必须显式指定编码，否则中文输出乱码
            foreach ($line in @(Get-Content -LiteralPath $tmpOut -Encoding UTF8 -ErrorAction SilentlyContinue)) { Write-Host $line }
            foreach ($line in @(Get-Content -LiteralPath $tmpErr -Encoding UTF8 -ErrorAction SilentlyContinue)) { Write-Host $line }
        } finally {
            Remove-Item -LiteralPath $tmpOut, $tmpErr -Force -ErrorAction SilentlyContinue
        }
    } finally {
        Pop-Location
        $ErrorActionPreference = $prev
    }
    return $code
}

# 泳道服务存活探测：/api/health 只要**有 HTTP 应答**（含 5xx）就算进程活着，
# 连接被拒/重置才是「服务不在了」。不用「pid 进程存在」判据 ——
# 服务可能被换启（pid 变了但端口上仍是泳道实例），脚本真正依赖的事实是「端口上有应答」。
function Test-LaneServer {
    param([string]$BaseUrl)
    try {
        $null = Invoke-WebRequest -Uri "$BaseUrl/api/health" -TimeoutSec 8 -UseBasicParsing -ErrorAction Stop
        return $true
    } catch {
        return ($null -ne $_.Exception.Response)
    }
}

function Resolve-Items {
    # $Plan[$lane] 是**数组**（每个元素一个 @{script=...; kind=...; needServer=...}），
    # 旧签名写的是 [hashtable]$Items ⇒ 参数绑定直接失败、函数返回空 ⇒ 回归「跑 0 个脚本却报成功」（假绿）。
    param([string]$Lane, [object[]]$Items)
    $laneRoot = Join-Path $repoRoot "tmp\qa-harness\$Round\$Lane"
    $out = @()
    foreach ($it in $Items) {
        # Set-StrictMode 下访问不存在的键会抛错 ⇒ 用 ContainsKey 判断（只有通配项才有 glob 键）
        if ($it.ContainsKey('glob') -and $it.glob) {
            # 'tests/qa-api-*.mjs' 拆成「目录 tests」+「文件名前缀 qa-api-」
            # （旧实现把整串 glob 当路径前缀直接拼，Test-Path 恒假 → 泳道新增测试从不被自动执行）
            $stem = $it.script -replace '\*\.mjs$', ''      # 'tests/qa-api-'
            $relDir = Split-Path $stem -Parent              # 'tests'
            $prefix = Split-Path $stem -Leaf                # 'qa-api-'
            if ([string]::IsNullOrWhiteSpace($relDir)) { $relDir = '.' }
            $dir = Join-Path $laneRoot $relDir
            # 通配项可声明 exclude：把「已单独列出的脚本」从通配收集里剔除，
            # 否则同��脚本会被跑两遍（一次 needServer=$true、一次 $false）。
            $excl = @()
            if ($it.ContainsKey('exclude')) { $excl = @($it.exclude) }
            if (Test-Path -LiteralPath $dir) {
                $slash = $relDir.Replace('\', '/')
                Get-ChildItem -LiteralPath $dir -Filter "$prefix*.mjs" -File | Sort-Object Name | ForEach-Object {
                    # 排除共享库与下划线开头的辅助模块（它们不是可执行用例）
                    if ($_.Name.StartsWith('_') -or $_.Name -match '-lib\.mjs$') { return }
                    if ($excl -contains $_.Name) { return }
                    $out += [ordered]@{ script = $slash + '/' + $_.Name; kind = $it.kind; needServer = $it.needServer; abs = $_.FullName }
                }
            }
        } else {
            $abs = Join-Path $laneRoot $it.script
            $out += [ordered]@{ script = $it.script; kind = $it.kind; needServer = $it.needServer; abs = $abs }
        }
    }
    # 去重：同一脚本可能既被显式列出、又被通配收集到 ⇒ 只保留第一条
    $seen = @{}
    $dedup = @()
    foreach ($o in $out) {
        if ($seen.ContainsKey($o.script)) { continue }
        $seen[$o.script] = $true
        $dedup += $o
    }
    return $dedup
}
$summary = @()
$failedTotal = 0

# ---- 前置自检：回归入口依赖的脚本必须齐全 ----
# 缺任何一个都**直接失败并退出**，不得降级成「服务未就绪 / 一条没跑」。
# 教训（QA-04-harness-001 / -004）：`Start-LaneServer.ps1` 与 `Stop-LaneServer.ps1` 曾长期缺失，
# 而缺失的表现是「服务启动失败 → needServer 脚本全判 NO_SERVER → 回归却报完成」= **假绿**，
# 连续三轮都没被发现。工具链自身损坏必须以**响亮失败**呈现。
$requiredScripts = @('Start-LaneServer.ps1', 'Stop-LaneServer.ps1', 'Invoke-LaneScript.ps1')
$missingScripts = @($requiredScripts | Where-Object { -not (Test-Path -LiteralPath (Join-Path $qaRoot $_)) })
if ($missingScripts.Count -gt 0) {
    Write-Output '[regression] ✗ 回归入口依赖缺失（工具链损坏，判定为失败，不得降级跳过）：'
    foreach ($m in $missingScripts) { Write-Output ("  - tools/qa/{0}" -f $m) }
    exit 2
}

foreach ($lane in $Lanes) {
    if (-not $Plan.ContainsKey($lane)) {
        Write-Output "[regression] 跳过未知泳道：$lane"
        continue
    }
    $laneRoot = Join-Path $repoRoot "tmp\qa-harness\$Round\$lane"
    $laneFile = Join-Path $laneRoot 'lane.json'
    if (-not (Test-Path -LiteralPath $laneFile)) {
        Write-Output "[regression] 泳道工位不存在，跳过：$lane（先跑 New-QaLanes.ps1）"
        continue
    }
    $cfg = Get-Content -LiteralPath $laneFile -Raw -Encoding UTF8 | ConvertFrom-Json

    $items = Resolve-Items -Lane $lane -Items $Plan[$lane]
    if ($NoLaneTests) {
        $items = @($items | Where-Object { $_.script -notlike 'tests/*' })
    }
    if ($Only.Count -gt 0) {
        $items = @($items | Where-Object {
            $n = [System.IO.Path]::GetFileNameWithoutExtension($_.script)
            ($Only -contains $n) -or ($Only -contains $_.script)
        })
    }
    if ($items.Count -eq 0) {
        # 「无匹配脚本」是**失败**而非跳过（QA-02-*-：旧的参数绑定缺陷让这里恒成立，
        # 回归跑了 0 个脚本却报「失败项 0/0」= 假绿）。只有显式 -Only 过滤掉全部时才允许跳过。
        Write-Output "[regression] lane=$lane 无匹配脚本"
        if ($Only.Count -gt 0) { continue }
        $summary += [ordered]@{ lane = $lane; script = '(无匹配脚本)'; exitCode = -4; summary = 'NO_MATCH' }
        $failedTotal++
        continue
    }

    $needServer = @($items | Where-Object { $_.needServer }).Count -gt 0
    $serverUp = $false
    $laneWorkers = 0        # needServer 时在下方按泳道分档覆盖；先给默认值避免 StrictMode 报未定义
    $laneRestarts = 0       # 服务中途死亡的自动重启次数（每泳道上限 1 次：反复死亡=疑似产品崩溃，不得被无限拉起掩盖）
    $serverLost = $false    # true = 服务中途死亡且重启失败 ⇒ 剩余脚本记 SERVER_LOST（环境失败）而非 NO_SERVER
    if ($needServer) {
        Write-Output "[regression] lane=$lane 启动服务（端口 $($cfg.port)）"
        # Lean worker 数：**按泳道给默认值**，而不是全局一刀切。
        #
        #   为什么要分档（round-04 实测数据）：
        #   · `C5_LEAN_WORKERS=0` ⇒ mode='legacy' ⇒ **每次判卷都新起一个 `lake env lean` 进程**
        #     （每次冷启加载整套 Mathlib ≈ 22–27 s，常驻 2.9–3.2 GB）。
        #   · `C5_LEAN_WORKERS=1` ⇒ mode='lsp' ⇒ **常驻 `lean --server` 工作池**，
        #     首次约 22 s，之后每次判卷 **0.27 s**（实测 round-04：27321 ms → 3 ms 的同值判定）。
        #   ⇒ 同样约 3 GB 内存，**判卷密集的泳道走工作池比走串行快约 100 倍**。
        #     api 泳道的 `qa-api-answerability-level` 要对 151 道题逐题真实判卷：
        #     串行 ≈ 65 分钟，工作池 ≈ 1 分钟。
        #
        #   分档：
        #   · formal —— 判卷最密集（500+ 候选）⇒ 1 worker
        #   · api / e2e —— 需要真实判卷 ⇒ 1 worker
        #   · content / frontend / release —— 断言不依赖真实编译 ⇒ 0（省内存与冷启时间）
        #   ⚠ 内存红线：每个 worker 约 3 GB，且 LSP 会话会随编译次数缓慢涨（实测 formal 的
        #     worker 从 3.2 GB 涨到 5.9 GB）。本机 31.5 GB ⇒ **同时开工作池的泳道不超过 3 条**。
        #   -LeanWorkers 显式传值时以传入值为准（覆盖默认）。
        $laneWorkers = $LeanWorkers
        if (-not $PSBoundParameters.ContainsKey('LeanWorkers')) {
            $laneWorkers = if ($lane -in @('formal', 'api', 'e2e')) { 1 } else { 0 }
        }
        Write-Output "[regression] lane=$lane Lean 工作进程数=$laneWorkers"
        $rc = Invoke-Native -Exe 'powershell' -Arguments @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $qaRoot 'Start-LaneServer.ps1'), '-Round', $Round, '-Lane', $lane, '-LeanWorkers', [string]$laneWorkers) -WorkDir $repoRoot
        $serverUp = ($rc -eq 0)
        if (-not $serverUp) { Write-Output "[regression] lane=$lane 服务启动失败，相关脚本将判为环境失败" }
    }

    foreach ($it in $items) {
        if (-not (Test-Path -LiteralPath $it.abs)) {
            Write-Output ("[regression] lane={0} 缺失脚本：{1}" -f $lane, $it.script)
            $summary += [ordered]@{ lane = $lane; script = $it.script; exitCode = -2; summary = 'MISSING' }
            $failedTotal++
            continue
        }
        # ---- 服务存活探测（round-04 formal 泳道实测教训）----
        # 泳道服务可能在脚本执行期间被外部终止（进程清理误杀 / 手工 Stop-LaneServer / 工位被重建）。
        # 旧实现无任何检测：服务死亡后，剩余 needServer 脚本逐个以 ECONNREFUSED 崩溃并全部记成
        # FAIL（产品缺陷）—— 实为环境失败（假红），round-04 formal 一轮因此多报 8 条。
        # 此处每个 needServer 脚本执行前探测一次；失联则：
        #   ① 打印服务日志尾部（区分「崩溃有栈」与「被强杀无输出」）；
        #   ② Stop 清场（端口兜底 + 孤儿 lean）后自动重启一次；
        #      再失败 ⇒ 剩余 needServer 脚本按环境失败（SERVER_LOST）记账，不再逐个撞死连接。
        if ($it.needServer -and $serverUp) {
            $serverAlive = Test-LaneServer -BaseUrl $cfg.baseUrl
            if (-not $serverAlive) {
                Start-Sleep -Milliseconds 1000   # 单次探测失败先复核一次，避免瞬时抖动误杀健康服务
                $serverAlive = Test-LaneServer -BaseUrl $cfg.baseUrl
            }
            if (-not $serverAlive) {
                Write-Output ("[regression] lane={0} 泳道服务在脚本间失联（即将执行：{1}）" -f $lane, $it.script)
                foreach ($lf in @('server.err.log', 'server.out.log')) {
                    $lp = Join-Path $cfg.logDir $lf
                    if (Test-Path -LiteralPath $lp) {
                        Write-Output ("    --- {0} 尾 10 行 ---" -f $lf)
                        (Get-Content -LiteralPath $lp -Encoding UTF8 -Tail 10 -ErrorAction SilentlyContinue) | ForEach-Object { Write-Output "    $_" }
                    }
                }
                if ($laneRestarts -lt 1) {
                    $laneRestarts++
                    Write-Output ("[regression] lane={0} 尝试自动重启泳道服务（Stop 清场 → Start）" -f $lane)
                    $null = Invoke-Native -Exe 'powershell' -Arguments @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $qaRoot 'Stop-LaneServer.ps1'), '-Round', $Round, '-Lane', $lane) -WorkDir $repoRoot
                    $rc2 = Invoke-Native -Exe 'powershell' -Arguments @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $qaRoot 'Start-LaneServer.ps1'), '-Round', $Round, '-Lane', $lane, '-LeanWorkers', [string]$laneWorkers) -WorkDir $repoRoot
                    $serverUp = ($rc2 -eq 0) -and (Test-LaneServer -BaseUrl $cfg.baseUrl)
                    if ($serverUp) {
                        Write-Output ("[regression] lane={0} 泳道服务已自动重启，继续执行后续脚本" -f $lane)
                    } else {
                        $serverLost = $true
                        Write-Output ("[regression] lane={0} 自动重启失败，剩余 needServer 脚本按环境失败（SERVER_LOST）记账" -f $lane)
                    }
                } else {
                    $serverUp = $false
                    $serverLost = $true
                    Write-Output ("[regression] lane={0} 服务再次失联（本泳道重启额度已用完），剩余脚本按环境失败（SERVER_LOST）记账" -f $lane)
                }
            }
        }
        if ($it.needServer -and -not $serverUp) {
            $stateTag = if ($serverLost) { 'SERVER_LOST' } else { 'NO_SERVER' }
            Write-Output ("[regression] lane={0} 服务未就绪（{1}），跳过：{2}" -f $lane, $stateTag, $it.script)
            $summary += [ordered]@{ lane = $lane; script = $it.script; exitCode = -3; summary = $stateTag }
            $failedTotal++
            continue
        }
        $name = [System.IO.Path]::GetFileNameWithoutExtension($it.script)
        $scriptTimeout = $TimeoutSeconds
        if ($ScriptTimeoutFloor.ContainsKey($name) -and $ScriptTimeoutFloor[$name] -gt $scriptTimeout) {
            $scriptTimeout = $ScriptTimeoutFloor[$name]
            Write-Output ("[regression] lane={0} 重脚本预算单列：{1} → {2} s" -f $lane, $name, $scriptTimeout)
        }
        Write-Output ("[regression] lane={0} ▶ {1}" -f $lane, $it.script)
        $rc = Invoke-Native -Exe 'powershell' -Arguments @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $qaRoot 'Invoke-LaneScript.ps1'), '-Round', $Round, '-Lane', $lane, '-Script', $it.script, '-Name', $name, '-Kind', $it.kind, '-TimeoutSeconds', [string]$scriptTimeout) -WorkDir $repoRoot
        $summary += [ordered]@{ lane = $lane; script = $it.script; exitCode = $rc; summary = '' }
        if ($rc -ne 0) { $failedTotal++ }
    }

    if ($serverUp) {
        $null = Invoke-Native -Exe 'powershell' -Arguments @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $qaRoot 'Stop-LaneServer.ps1'), '-Round', $Round, '-Lane', $lane) -WorkDir $repoRoot
    }
}

Write-Output ''
Write-Output '================ 回归汇总 ================'
$summary | ForEach-Object {
    $flag = if ($_.exitCode -eq 0) { 'PASS' } else { 'FAIL' }
    # 环境失败（SERVER_LOST / NO_SERVER / MISSING）必须与产品失败在汇总表里**一眼可分**：
    # round-04 formal 的 8 条 ECONNREFUSED 假红正是混在 FAIL 里无法归因。
    $tag = if ($_.summary) { "  [$($_.summary)]" } else { '' }
    Write-Output ("  {0}  {1,-10} {2}  (exit={3}){4}" -f $flag, $_.lane, $_.script, $_.exitCode, $tag)
}
Write-Output ("失败项：$failedTotal / $($summary.Count)")
if ($failedTotal -gt 0) { exit 1 }
exit 0
