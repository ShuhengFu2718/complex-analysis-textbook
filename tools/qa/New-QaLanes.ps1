<#
.SYNOPSIS
    为一轮 QA 测试创建相互隔离的工位副本（lane workspace）。

.DESCRIPTION
    每条测试泳道（lane）拿到一份独立的 server / web 副本 + 独立数据目录 + 独立端口，
    避免并行测试互相污染（端口冲突、学习数据串写、产物覆盖）。

    隔离维度：
      · 端口        —— 每条泳道一个固定端口（5211 起）
      · 数据目录    —— C5_DATA_DIR 指向泳道内 data/，学习数据不写开发者真实数据
      · 代码副本    —— server/ 与 web/ 复制到泳道内，测试期的写操作不污染仓库
      · 内容根      —— C5_CONTENT_DIR 指向仓库共享内容根（只读使用，唯一共享项）

    共享内容根是有意为之：proof-ir / quiz-bank / qmd 是被测数据本身，
    每条泳道各复制一份只会放大不一致而不能发现不一致。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\qa\New-QaLanes.ps1 -Round 01 -Lanes api,content
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Round,
    [string[]]$Lanes = @('api', 'frontend', 'content', 'formal', 'release', 'e2e'),
    [int]$BasePort = 5211,
    [string]$RepoRoot = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

# ⚠ 归一化 -Lanes：PowerShell 的 `-File` 调用**不拆分**逗号列表，
#   `powershell -File New-QaLanes.ps1 -Lanes api,content` 会把整个字符串
#   当成**一个**泳道名 ⇒ 建出名为 "api,content" 的畸形泳道（端口/目录/清单全是垃圾），
#   且调用方以为"跑了几条泳道" ⇒ 回归覆盖面假象。
#   这里按逗号显式拆分，同时容忍单元素与空白项。
$Lanes = @(
    foreach ($l in $Lanes) {
        foreach ($part in ([string]$l -split ',')) {
            $t = $part.Trim()
            if ($t) { $t }
        }
    }
)
if ($Lanes.Count -eq 0) { throw "未指定任何泳道（-Lanes）" }
Write-Output ("[New-QaLanes] 泳道清单：{0}" -f ($Lanes -join ', '))

if ([string]::IsNullOrWhiteSpace($RepoRoot)) {
    $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}
$RepoRoot = [System.IO.Path]::GetFullPath($RepoRoot)

$srcServer = Join-Path $RepoRoot 'Channal_5_Windows\server'
$srcWeb = Join-Path $RepoRoot 'Channal_5_Windows\web'
$srcTools = Join-Path $RepoRoot 'Channal_5_Windows\tools'
$srcContent = Join-Path $RepoRoot 'Channal_3_Content'

if (-not (Test-Path -LiteralPath $srcServer)) { throw "缺少 server 源目录：$srcServer" }
if (-not (Test-Path -LiteralPath $srcContent)) { throw "缺少内容根：$srcContent" }

$roundRoot = Join-Path $RepoRoot "tmp\qa-harness\$Round"

function Copy-Tree {
    param([string]$From, [string]$To, [string[]]$Exclude = @())
    if (-not (Test-Path -LiteralPath $To)) {
        New-Item -ItemType Directory -Path $To -Force | Out-Null
    }
    Get-ChildItem -LiteralPath $From -Force | ForEach-Object {
        $name = $_.Name
        if ($Exclude -contains $name) { return }
        $dst = Join-Path $To $name
        # ⚠ **联接点必须按联接点复制，不能按目录复制**。
        #   PowerShell 5.1 的 `Copy-Item` 遇到目录联接（junction）会**跟随它复制目标内容**。
        #   仓库里 `winapp_build\installer\out\app-data` 是指向 `Dist_Windows` 的联接，
        #   而 Dist_Windows 里装着整套发行产物（含 8 GB 的 Mathlib 判卷缓存 .lake）⇒
        #   每建一轮 release 泳道就实打实复制 12 GB（实测 round-01/02/03 各一份），
        #   几轮下来 tmp/ 膨胀到 62 GB。
        #   正确做法：识别 reparse point，**原样重建为联接**（只读资产，不占空间）。
        if ($_.PSIsContainer -and (($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
            $target = $_.Target
            if ($target -is [System.Array]) { $target = $target[0] }
            if ($target) {
                try {
                    New-Item -ItemType Junction -Path $dst -Target $target -ErrorAction Stop | Out-Null
                } catch {
                    Write-Output ("[New-QaLanes] 联接 {0} 重建失败，改为跳过：{1}" -f $dst, $_.Exception.Message)
                }
                return
            }
        }
        if ($_.PSIsContainer) {
            Copy-Tree -From $_.FullName -To $dst -Exclude $Exclude
        } else {
            Copy-Item -LiteralPath $_.FullName -Destination $dst -Force
        }
    }
}

$manifest = @()
$i = 0
foreach ($lane in $Lanes) {
    $i++
    $laneRoot = Join-Path $roundRoot $lane
    if (Test-Path -LiteralPath $laneRoot) {
        # ---- 在跑实例保护（round-04 实测教训）：不得拆掉正在服役的泳道工位 ----
        # 旧实现无条件 Remove-Item 整个工位。泳道服务还在跑时重建会：
        #   · 删掉 logs/server.pid —— worker-lifecycle / worker-selfheal 等依赖 PID 的脚本
        #     全部以「读不到 PID」假红（round-04 formal 实测）；
        #   · 换掉运行中服务正在使用的代码副本，且删除会因文件被占用而半途失败，留下残缺工位。
        # 正确顺序永远是：先 Stop-LaneServer.ps1，再重建。
        $runningPidFile = Join-Path $laneRoot 'logs\server.pid'
        if (Test-Path -LiteralPath $runningPidFile) {
            $rawRunningPid = ''
            try { $rawRunningPid = ([string](Get-Content -LiteralPath $runningPidFile -Raw -Encoding UTF8)).Trim() } catch { }
            $runningPidValue = 0
            if ([int]::TryParse($rawRunningPid, [ref]$runningPidValue) -and $runningPidValue -gt 0) {
                $runningProc = Get-Process -Id $runningPidValue -ErrorAction SilentlyContinue
                if ($runningProc -and $runningProc.ProcessName -eq 'node') {
                    throw ("泳道 {0} 的服务仍在运行（pid={1}）。请先执行 Stop-LaneServer.ps1 -Round {2} -Lane {0} 再重建工位。" -f $lane, $runningPidValue, $Round)
                }
            }
        }
        # pid 文件缺失但旧端口仍被监听（服务被外部强杀/换启后的孤儿）同样拒绝：
        # 重建后 Start-LaneServer 的端口预检会 exit 3，或测到别人的实例。
        $oldLaneFile = Join-Path $laneRoot 'lane.json'
        if (Test-Path -LiteralPath $oldLaneFile) {
            $oldPort = 0
            try {
                $oldCfg = Get-Content -LiteralPath $oldLaneFile -Raw -Encoding UTF8 | ConvertFrom-Json
                $oldPort = [int]$oldCfg.port
            } catch { $oldPort = 0 }   # 旧清单损坏：跳过端口检查（重建本身就是修复）
            if ($oldPort -gt 0) {
                $oldBusy = Get-NetTCPConnection -LocalPort $oldPort -State Listen -ErrorAction SilentlyContinue
                if ($oldBusy) {
                    throw ("泳道 {0} 的旧端口 {1} 仍被占用（pid={2}）。请先执行 Stop-LaneServer.ps1 -Round {3} -Lane {0} 再重建工位。" -f $lane, $oldPort, ($oldBusy.OwningProcess -join ','), $Round)
                }
            }
        }
        Remove-Item -LiteralPath $laneRoot -Recurse -Force
    }
    New-Item -ItemType Directory -Path $laneRoot -Force | Out-Null

    # 代码副本：server（含 node_modules，供 express/js-yaml 直接运行）
    Copy-Tree -From $srcServer -To (Join-Path $laneRoot 'server') -Exclude @('data', 'node_modules\.cache')
    # web：源码 + 已构建产物（dist 随仓库入库，无需重新构建即可测 SPA 托管）
    New-Item -ItemType Directory -Path (Join-Path $laneRoot 'web') -Force | Out-Null
    foreach ($f in @('index.html', 'package.json', 'vite.config.js')) {
        $p = Join-Path $srcWeb $f
        if (Test-Path -LiteralPath $p) { Copy-Item -LiteralPath $p -Destination (Join-Path $laneRoot "web\$f") -Force }
    }
    Copy-Tree -From (Join-Path $srcWeb 'src') -To (Join-Path $laneRoot 'web\src')
    Copy-Tree -From (Join-Path $srcWeb 'dist') -To (Join-Path $laneRoot 'web\dist')
    # 泳道级回归脚本
    Copy-Tree -From $srcTools -To (Join-Path $laneRoot 'tools')
    # 泳道专属新增测试脚本（tools/qa/lanes/<lane>/）——每条泳道独占其目录，互不冲突
    $laneTests = Join-Path $RepoRoot "tools\qa\lanes\$lane"
    $laneTestsDst = Join-Path $laneRoot 'tests'
    if (Test-Path -LiteralPath $laneTests) {
        Copy-Tree -From $laneTests -To $laneTestsDst
    } else {
        New-Item -ItemType Directory -Path $laneTestsDst -Force | Out-Null
    }
    # 共享上下文助手（_ctx.mjs）放在工位根（tests/ 的上一级）：
    # 泳道脚本统一以 '../_ctx.mjs' 引入 —— 仓库内（tools/qa/lanes/<lane>/ → tools/qa/lanes/）
    # 与工位内（<lane>/tests/ → <lane>/）解析结果一致，无需在脚本内分支。
    $ctxSrc = Join-Path $RepoRoot 'tools\qa\lanes\_ctx.mjs'
    if (Test-Path -LiteralPath $ctxSrc) {
        Copy-Item -LiteralPath $ctxSrc -Destination (Join-Path $laneRoot '_ctx.mjs') -Force
    }

    # e2e 泳道的**基线脚本**（必跑回归项）：`verify-v15.mjs` / `verify-v16.mjs` 位于
    # **应用根** `Channal_5_Windows/`，而工位只复制了 `server/` 与 `web/` 两棵子树
    # ⇒ 基线脚本在工位里根本不存在 ⇒ 回归入口判为 MISSING（exit=-2）⇒
    # **这两条必跑基线从来就没在工位里执行过**（round-04 e2e 泳道实测：2 个 MISSING）。
    # 修法：把这两个脚本显式复制到工位根（与 `_ctx.mjs` 同级，符合 `run-regression.ps1` 里
    # e2e 计划写的 `verify-v15.mjs` / `verify-v16.mjs` 相对路径）。
    foreach ($f in @('verify-v15.mjs', 'verify-v16.mjs')) {
        $p = Join-Path $RepoRoot "Channal_5_Windows\$f"
        if (Test-Path -LiteralPath $p) {
            Copy-Item -LiteralPath $p -Destination (Join-Path $laneRoot $f) -Force
        }
    }

    New-Item -ItemType Directory -Path (Join-Path $laneRoot 'data') -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $laneRoot 'evidence') -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $laneRoot 'logs') -Force | Out-Null

    # 工位自洽：部分回归脚本按 `../` 上溯一级找登记文件（如 verify-quiz-full.mjs 找 v15-registry.json）
    # 缺失时脚本会在断言全绿后崩溃并以退出码 1 结束（QA-01-formal-011）；    # 发行泳道的 pack-release.ps1 更需要工位根的 VERSION（版本号单一事实源），缺失会直接
    # 抛 E_VERSION_FORMAT 让打包在校验前就中断。
    $srcApp = Join-Path $RepoRoot 'Channal_5_Windows'
    foreach ($f in @('v15-registry.json')) {
        $p = Join-Path $srcApp $f
        if (Test-Path -LiteralPath $p) { Copy-Item -LiteralPath $p -Destination (Join-Path $laneRoot $f) -Force }
    }
    $verFile = Join-Path $RepoRoot 'VERSION'
    if (Test-Path -LiteralPath $verFile) { Copy-Item -LiteralPath $verFile -Destination (Join-Path $laneRoot 'VERSION') -Force }

    # 随包《环境配置指南》（FE-7 降级指引条的链接目标）。服务端按 <工位根>/docs/环境配置.md 定位它
    # （与安装目录布局 webapp/server + docs/ 一致）；工位不带这份文件时 qa-e2e-env-guide-route.mjs
    # 测到的是「文件缺失 ⇒ 404」而不是路由本身。
    $srcEnvGuide = Join-Path $RepoRoot 'docs\环境配置.md'
    if (Test-Path -LiteralPath $srcEnvGuide) {
        New-Item -ItemType Directory -Path (Join-Path $laneRoot 'docs') -Force | Out-Null
        Copy-Item -LiteralPath $srcEnvGuide -Destination (Join-Path $laneRoot 'docs\环境配置.md') -Force
    }

    # 许可证文件。`publish.ps1` ⑩ 的判据是「<仓库根>\LICENSE 存在且非空」，
    # 工位不带它会让发布门禁永远卡在第十项（前九项都通过也没有意义）。
    $srcLicense = Join-Path $RepoRoot 'LICENSE'
    if (Test-Path -LiteralPath $srcLicense) {
        Copy-Item -LiteralPath $srcLicense -Destination (Join-Path $laneRoot 'LICENSE') -Force
    }

    # 发行泳道需要仓库布局（tools/update 与 winapp_build 依赖 ../.. 解析仓库根）
    if ($lane -eq 'release') {
        foreach ($d in @('tools\update', 'winapp_build')) {
            $src = Join-Path $RepoRoot $d
            if (Test-Path -LiteralPath $src) {
                $dst = Join-Path $laneRoot $d
                if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Recurse -Force }
                # ⚠ 排除**构建产物**：`winapp_build\installer\out` 里是已装配好的发行产物
                #   （app-data 联接指向 Dist_Windows，内含 8 GB 的 Mathlib 判卷缓存 .lake），
                #   `winapp_build\debug` 是 Electron 调试输出。两者都与「源码级断言」无关，
                #   却让每轮 release 泳道白白吃掉 12 GB ⇒ tmp/ 从 12 GB 涨到 62 GB。
                #   发行泳道的用例只断言**源码**（CourseAppInstaller.cs / stage-*.ps1 / main-src），
                #   需要产物时由用例自己在工位内构建。
                $excl = @()
                if ($d -eq 'winapp_build') { $excl = @('out', 'debug') }
                Copy-Tree -From $src -To $dst -Exclude $excl
            }
        }
        # 打包源（appRoot）与发布元数据：必须是**副本** —— 打包脚本会读它们并往工位内 build/ 写产物
        # （node_modules 必须带上：pack-release.ps1 会做「离线依赖完整性」检查，缺 express / js-yaml
        #   会直接抛 E_ASSET_MISSING，打包在产包前就中断）
        foreach ($d in @('Channal_5_Windows', 'release')) {
            $src = Join-Path $RepoRoot $d
            if (Test-Path -LiteralPath $src) {
                $dst = Join-Path $laneRoot $d
                if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Recurse -Force }
                Copy-Tree -From $src -To $dst -Exclude @('data')
            }
        }
        # 安装目标（Channel5-Local）：更新/回退测试会**覆盖**它 ⇒ 必须副本，绝不能联接仓库内的同名目录
        # （联接会让测试期的覆盖写落到真实安装目录，破坏隔离红线）
        $install = Join-Path $RepoRoot 'Channel5-Local'
        if (Test-Path -LiteralPath $install) {
            $dst = Join-Path $laneRoot 'Channel5-Local'
            if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Recurse -Force }
            Copy-Tree -From $install -To $dst
        }
        # 只读资产联接：内容根与参考书（体量大且只读，联接可避免每次复制）
        foreach ($d in @('Channal_3_Content', 'Text')) {
            $link = Join-Path $laneRoot $d
            $target = Join-Path $RepoRoot $d
            if ((Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $link)) {
                try { New-Item -ItemType Junction -Path $link -Target $target -ErrorAction Stop | Out-Null }
                catch { Write-Output ("[New-QaLanes] 泳道 {0} 联接 {1} 失败：{2}" -f $lane, $d, $_.Exception.Message) }
            }
        }
    }

    $port = $BasePort + ($i - 1)
    $env_ = [ordered]@{
        lane        = $lane
        port        = $port
        baseUrl     = "http://localhost:$port"
        dataDir     = (Join-Path $laneRoot 'data')
        contentDir  = $srcContent
        laneRoot    = $laneRoot
        serverDir   = (Join-Path $laneRoot 'server')
        webDir      = (Join-Path $laneRoot 'web')
        evidenceDir = (Join-Path $laneRoot 'evidence')
        logDir      = (Join-Path $laneRoot 'logs')
        repoRoot    = $RepoRoot
        round       = $Round
    }
    $envPath = Join-Path $laneRoot 'lane.json'
    [System.IO.File]::WriteAllText($envPath, ($env_ | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))

    $manifest += $env_
    Write-Output ("[New-QaLanes] lane={0} port={1} -> {2}" -f $lane, $port, $laneRoot)
}

$manifestPath = Join-Path $roundRoot 'lanes.json'
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
Write-Output ("[New-QaLanes] 工位清单：$manifestPath")
