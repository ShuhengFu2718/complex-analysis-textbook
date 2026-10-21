# Channel 3 形式化校验脚本
#
# 用法：
#   .\verify.ps1              # 全量校验：build + sorry 检测 + 章节级回归
#   .\verify.ps1 -Quick       # 快速校验：仅检测 sorry（不编译）
#   .\verify.ps1 -Chapter Ch04 # 指定章节校验
#
# 前置：lake update 已执行，lake-manifest.json 已生成

param(
    [switch]$Quick = $false,
    [string]$Chapter = $null,
    [switch]$CheckSorries = $false
)

$ErrorActionPreference = "Stop"
$PROJECT_DIR = "C:\Users\fushu\Documents\Physical Mathematics with Lean\Channal_3_Content\02_形式化实现"
Set-Location $PROJECT_DIR

$STOPWATCH = [System.Diagnostics.Stopwatch]::StartNew()

# ── 颜色辅助 ──
function Write-OK($msg) { Write-Host "  ✅ $msg" -ForegroundColor Green }
function Write-ERR($msg) { Write-Host "  ❌ $msg" -ForegroundColor Red }
function Write-INFO($msg) { Write-Host "  ℹ️  $msg" -ForegroundColor Cyan }

# ── 0. 环境检查 ──
Write-Host "`n═══ Channel 3 形式化校验 ═══" -ForegroundColor Yellow
Write-INFO "Lean 版本：$(lean --version 2>&1 | Select-Object -First 1)"
Write-INFO "Lake 版本：$(lake --version 2>&1 | Select-Object -First 1)"
Write-INFO "工作目录：$PROJECT_DIR"

if (-not (Test-Path "lake-manifest.json")) {
    Write-ERR "缺少 lake-manifest.json，请先运行 lake update"
    exit 1
}

# ── 1. 全量编译（除非 -Quick） ──
if (-not $Quick) {
    Write-Host "`n── 1/3 编译 ──" -ForegroundColor Cyan
    if ($Chapter) {
        Write-INFO "指定章节：$Chapter"
        $target = "$Chapter"
    } else {
        $target = "ComplexAnalysisTextbook"
    }

    $buildOutput = lake build $target 2>&1
    $exitCode = $LASTEXITCODE
    $buildErrors = ($buildOutput | Where-Object { $_ -match "error:" })
    $buildWarnings = ($buildOutput | Where-Object { $_ -match "warning:" })

    if ($exitCode -eq 0) {
        Write-OK "lake build $target 成功"
    } else {
        Write-ERR "lake build $target 失败（exit=$exitCode）"
        $buildErrors | ForEach-Object { Write-Host "    $_" -ForegroundColor Red }
        # 不退出，继续检测 sorry
    }
    if ($buildWarnings.Count -gt 0) {
        Write-INFO "警告数：$($buildWarnings.Count)"
    }
} else {
    Write-Host "`n── 跳过编译（-Quick 模式）──" -ForegroundColor Cyan
}

# ── 2. sorry 检测 ──
Write-Host "`n── 2/3 sorry 检测 ──" -ForegroundColor Cyan

$leanFiles = Get-ChildItem -Recurse -Include "*.lean" -Path "$PROJECT_DIR\Chapters", "$PROJECT_DIR\Statements", "$PROJECT_DIR\ComplexToolkit" -ErrorAction SilentlyContinue
$sorryFiles = @()
$totalSorries = 0

foreach ($f in $leanFiles) {
    $content = Get-Content $f.FullName -Raw
    # 先剥掉注释再统计：块注释 /- … -/（含 /-! … -/ 模块文档）与行注释 -- …
    # 说明：文档里出现「零 sorry」这类散文会被朴素正则误判为 sorry 残留，必须先剥离注释。
    $code = [regex]::Replace($content, '(?s)/-.*?-/', ' ')
    $code = [regex]::Replace($code, '(?m)--.*$', ' ')
    $sorryCount = ([regex]::Matches($code, '\bsorry\b')).Count

    if ($sorryCount -gt 0) {
        $sorryFiles += [PSCustomObject]@{
            File = $f.Name
            Path = $f.FullName
            Count = $sorryCount
        }
        $totalSorries += $sorryCount
    }
}

if ($totalSorries -eq 0) {
    Write-OK "无 sorry 残留（Statements/Chapters/ComplexToolkit）"
} else {
    Write-ERR "发现 $totalSorries 个 sorry："
    $sorryFiles | Format-Table -AutoSize @{N='文件';E={$_.File}}, @{N='sorry数';E={$_.Count}} | ForEach-Object { Write-Host "    $_" -ForegroundColor Yellow }
    Write-INFO "Statements 中的 sorry 为 S1 陈述级允许；Chapters 中的 sorry 需修复"
}

# ── 3. 章节级回归检查 ──
Write-Host "`n── 3/3 章节级回归 ──" -ForegroundColor Cyan

$chapters = @('Ch00','Ch01','Ch02','Ch03','Ch04','Ch05','Ch06')
$chapterResults = @()

foreach ($ch in $chapters) {
    $qmd = Get-ChildItem "$PROJECT_DIR\..\01_教材正文\$ch*" -ErrorAction SilentlyContinue
    $st = Get-ChildItem "$PROJECT_DIR\Statements\$ch.lean" -ErrorAction SilentlyContinue
    $chp = Get-ChildItem "$PROJECT_DIR\Chapters\$ch.lean" -ErrorAction SilentlyContinue
    $yaml = Get-ChildItem "$PROJECT_DIR\..\03_步骤元数据\proof-ir\$ch.yaml" -ErrorAction SilentlyContinue

    $missing = @()
    if (-not $qmd) { $missing += "正文.qmd" }
    if (-not $st) { $missing += "Statements" }
    if (-not $chp) { $missing += "Chapters" }
    if (-not $yaml) { $missing += "YAML" }

    if ($missing.Count -eq 0) {
        $chapterResults += [PSCustomObject]@{ 章 = $ch; 状态 = "✅ 完整"; 缺失 = "" }
    } else {
        $chapterResults += [PSCustomObject]@{ 章 = $ch; 状态 = "⚠️  缺"; 缺失 = ($missing -join ", ") }
    }
}

$chapterResults | Format-Table -AutoSize | ForEach-Object { Write-Host "    $_" }

$incomplete = ($chapterResults | Where-Object { $_.状态 -ne "✅ 完整" }).Count
if ($incomplete -gt 0) {
    Write-ERR "$incomplete 个章节缺失文件"
} else {
    Write-OK "7 章 × 4 文件全部齐备"
}

# ── 汇总 ──
$STOPWATCH.Stop()
Write-Host "`n═══ 校验汇总 ═══" -ForegroundColor Yellow
Write-INFO "耗时：$($STOPWATCH.Elapsed.ToString('mm\:ss'))"

$exitSummary = 0
if ($totalSorries -gt 0) { $exitSummary += 1 }
if ($incomplete -gt 0) { $exitSummary += 2 }
if (-not $Quick -and $exitCode -ne 0) { $exitSummary += 4 }

Write-INFO "退出码：$exitSummary (0=全绿, 1=有sorry, 2=缺文件, 4=编译失败)"
exit $exitSummary