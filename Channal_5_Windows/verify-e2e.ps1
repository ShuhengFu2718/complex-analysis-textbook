$ErrorActionPreference = 'Continue'
$wd = Join-Path $PSScriptRoot 'server'

# ---- 隔离（v1.6.1 / REL-3）----
# 端到端冒烟不得触碰打包源目录：
#   1) 学习数据落 %TEMP% 下的隔离目录（C5_DATA_DIR），不再写入 server\data；
#   2) 服务端 stdout/stderr 重定向到同一临时目录，不再改写 server\out.log / err.log；
#   3) 结束时杀掉服务端进程并清理临时目录。
# 端口保持 5175（与 $base 一致）：显式固定 PORT，避免继承泳道/上层环境的 PORT 导致端口错配。
$isoRoot = Join-Path $env:TEMP ('c5-e2e-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$isoData = Join-Path $isoRoot 'data'
New-Item -ItemType Directory -Force -Path $isoData | Out-Null
$out = Join-Path $isoRoot 'server-out.log'; $err = Join-Path $isoRoot 'server-err.log'

$envSaved = @{}
foreach ($pair in @(@('C5_DATA_DIR', $isoData), @('PORT', '5175'))) {
    $envSaved[$pair[0]] = [Environment]::GetEnvironmentVariable($pair[0], 'Process')
    [Environment]::SetEnvironmentVariable($pair[0], $pair[1], 'Process')
}

$base = 'http://localhost:5175'
$p = $null

try {
$p = Start-Process node -ArgumentList 'index.js' -WorkingDirectory $wd -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
# 等服务端就绪（最多 60 s）再发第一个请求。固定等待 3 s 在机器负载高时不够：服务端尚未监听时，
# 第一个请求就以连接错误中止整个脚本，发布前检查的端到端回归随之失据。
$readyDeadline = (Get-Date).AddSeconds(60)
$srvReady = $false
while ((Get-Date) -lt $readyDeadline -and -not $p.HasExited) {
    try {
        $health0 = Invoke-WebRequest -Uri "$base/api/health" -UseBasicParsing -TimeoutSec 3
        # 必须是本服务端（/api/health 返回 {"ok":true,...}），而不是恰好占用 5175 的无关监听者
        if ($health0.StatusCode -eq 200 -and $health0.Content -match '"ok"\s*:\s*true') { $srvReady = $true; break }
    } catch { }
    Start-Sleep -Milliseconds 400
}
if (-not $srvReady) { Write-Output "服务端未在 60 s 内就绪（$base），端到端回归无法进行" }

Write-Output '== 1. health + cookie 身份 =='
Write-Output "health: $((Invoke-WebRequest -Uri "$base/api/health" -UseBasicParsing).Content)"
$r2 = Invoke-WebRequest -Uri "$base/api/me" -UseBasicParsing
$ck1 = ([regex]::Match(($r2.Headers['Set-Cookie'] -join '; '), 'learner=([a-f0-9-]{36})')).Groups[1].Value
Write-Output "首次访问种 cookie: $($null -ne $r2.Headers['Set-Cookie']) | me: $($r2.Content)"
$r3 = Invoke-WebRequest -Uri "$base/api/me" -UseBasicParsing
$ck2 = ([regex]::Match(($r3.Headers['Set-Cookie'] -join '; '), 'learner=([a-f0-9-]{36})')).Groups[1].Value
Write-Output "无 cookie 两次请求 id 互不相同: $($ck1 -ne $ck2)"

Write-Output "== 2. cookie 数据隔离：A 写进度，B 不可见（PS 5.1 无法发自定义 Cookie 头，本段输出仅供参考；权威断言 = verify-cookie.mjs / verify-api.mjs） =="
$h1 = @{ 'Cookie' = "learner=$ck1" }
Invoke-WebRequest -Uri "$base/api/progress" -Method POST -ContentType 'application/json' -Headers $h1 -Body '{"stepId":"ch03-goursat-rect-04","done":true}' -UseBasicParsing | Out-Null
$pa = (Invoke-WebRequest -Uri "$base/api/progress" -Headers $h1 -UseBasicParsing).Content
$pb = (Invoke-WebRequest -Uri "$base/api/progress" -UseBasicParsing).Content
Write-Output "A 进度含 ch03-goursat-rect-04: $($pa.Contains('ch03-goursat-rect-04'))"
Write-Output "B（新会话）进度为空: $($pb.Trim() -eq '{}')"
$hA = $h1
Write-Output "带同一 cookie 复访身份一致: $(((Invoke-WebRequest -Uri "$base/api/me" -Headers $hA -UseBasicParsing).Content) -like "*$ck1*")"

Write-Output "`n== 3. 教材正文 API（v1.5：单元聚合视图） =="
$t = ((Invoke-WebRequest -Uri "$base/api/textbook/ch03" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "file: $($t.file) | markdown 长度: $($t.markdown.Length) | 内容充实: $($t.markdown.Length -gt 5000) | 含'Cauchy'主题: $($t.markdown.Contains('Cauchy'))"

Write-Output "`n== 4. L3 本地 Lean 判卷（真实 lake 编译） =="
# v1.6.1：服务端对协议级错误（未知 stepId 等）返回结构化 4xx —— 用 try/catch 兼容
# 「200 + ok=false」与「4xx 结构化错误」两种形态；硬指标只看 $j*.ok 是否为真。
$j = $null
try { $j = ((Invoke-WebRequest -Uri "$base/api/judge" -Method POST -ContentType 'application/json' -Body '{"stepId":"ch03-cauchy-rect-01","code":"example : (1 : \u2102) + 1 = 2 := by norm_num"}' -UseBasicParsing -TimeoutSec 150).Content) | ConvertFrom-Json } catch { }
Write-Output "正确代码 ok=$($j.ok) | 耗时 $($j.ms)ms"
$j2 = $null
try { $j2 = ((Invoke-WebRequest -Uri "$base/api/judge" -Method POST -ContentType 'application/json' -Body '{"stepId":"x","code":"example : (1 : \u2102) + 1 = 3 := by norm_num"}' -UseBasicParsing -TimeoutSec 150).Content) | ConvertFrom-Json } catch { }
Write-Output "错误代码 ok=$($j2.ok)（应为 False；未知 stepId 现返回结构化 4xx 亦合规）"

Write-Output "`n== 5. 题库骨架下发（防泄露分层） =="
$q = ((Invoke-WebRequest -Uri "$base/api/quiz/ch03-ml-est-01" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "mode=$($q.mode) holes=$($q.holes.Count) taskText=$($null -ne $q.taskText) blanks=$($q.blanks.Count) | 无答案泄露: $(-not (($q | ConvertTo-Json) -match '\"answer\"|\"candidates\"|\"match\"'))"
# 全量覆盖后 ch03-primitive-02 已登记；改用 statement-only、永久跳过的 ch06-rouche-01 作为"未登记"样例。
$qf = ((Invoke-WebRequest -Uri "$base/api/quiz/ch06-rouche-01" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "未登记步骤回退 free: $($qf.mode -eq 'free')"
$s404 = try { (Invoke-WebRequest -Uri "$base/api/quiz/no-such" -UseBasicParsing).StatusCode } catch { $_.Exception.Response.StatusCode.value__ }
Write-Output "未知 stepId -> HTTP $s404（应为 404）"

Write-Output "`n== 6. 关卡级判卷（fills 骨架挖空） =="
$jA = $null
try { $jA = ((Invoke-WebRequest -Uri "$base/api/judge" -Method POST -ContentType 'application/json' -Body '{"stepId":"ch03-goursat-rect-04","fills":{"1":"exact h"}}' -UseBasicParsing -TimeoutSec 150).Content) | ConvertFrom-Json } catch { }
Write-Output "全对填充 ok=$($jA.ok) level.passed=$($jA.level.passed)"
$jB = $null
try { $jB = ((Invoke-WebRequest -Uri "$base/api/judge" -Method POST -ContentType 'application/json' -Body '{"stepId":"ch03-goursat-rect-04","fills":{"1":"exact id h"}}' -UseBasicParsing -TimeoutSec 150).Content) | ConvertFrom-Json } catch { }
Write-Output "填错(编译过、不在候选集) ok=$($jB.ok) reason=$($jB.level.reason) failedHoles.1=$($jB.level.failedHoles[0].key)"
$s400 = try { (Invoke-WebRequest -Uri "$base/api/judge" -Method POST -ContentType 'application/json' -Body '{"stepId":"ch03-cauchy-rect-01","fills":{"99":"x"}}' -UseBasicParsing).StatusCode } catch { $_.Exception.Response.StatusCode.value__ }
Write-Output "fills 键不符 -> HTTP $s400（应为 400）"

Write-Output "`n== 7. 实时审查（纯编译器信号，无 level 字段） =="
$rv = $null
try { $rv = ((Invoke-WebRequest -Uri "$base/api/review" -Method POST -ContentType 'application/json' -Body '{"code":"example : (1 : \u2102) + 1 = 2 := by norm_num"}' -UseBasicParsing -TimeoutSec 150).Content) | ConvertFrom-Json } catch { }
Write-Output "ok=$($rv.ok) diagnostics=$($rv.diagnostics.Count) 无level字段=$($null -eq $rv.level)"
$rv2 = $null
try { $rv2 = ((Invoke-WebRequest -Uri "$base/api/review" -Method POST -ContentType 'application/json' -Body '{"code":"example : (1 : \u2102) + 1 = 2 := by sorry"}' -UseBasicParsing -TimeoutSec 150).Content) | ConvertFrom-Json } catch { }
Write-Output "sorry 检测 hasSorry=$($rv2.goal.hasSorry)"

Write-Output "`n== 8. 学习模式 / 填空作答 / L2 判定（v1.3；身份类断言因 PS 5.1 Cookie 限制仅部分有效，权威断言 = verify-api.mjs / verify-local.mjs） =="
$m = ((Invoke-WebRequest -Uri "$base/api/learnmode" -Method POST -ContentType 'application/json' -Headers $h1 -Body '{"learnMode":"L3"}' -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "learnmode POST: $($m.learnMode)"
$ab = [System.Text.Encoding]::UTF8.GetBytes('{"stepId":"ch03-cauchy-rect-01","layer":"L2","slotKey":"relation","text":"等价于 Goursat 矩形版"}')
$an = ((Invoke-WebRequest -Uri "$base/api/answers" -Method POST -ContentType 'application/json; charset=utf-8' -Headers $h1 -Body $ab -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "answers POST 201: $($an.key)"
$ag = ((Invoke-WebRequest -Uri "$base/api/answers" -Headers $h1 -UseBasicParsing).Content)
Write-Output "answers 回读含该键: $($ag.Contains('ch03-cauchy-rect-01::L2::relation'))"
$lb = [System.Text.Encoding]::UTF8.GetBytes('{"stepId":"ch03-goursat-rect-04","text":"矩形四等分后用 ML 估计控制边界积分，迭代至零"}')
$lc = ((Invoke-WebRequest -Uri "$base/api/l2check" -Method POST -ContentType 'application/json; charset=utf-8' -Headers $h1 -Body $lb -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "l2check 通过: supported=$($lc.supported) passed=$($lc.passed)"

Write-Output "`n== 9. 发行版（web 版基线，v1.4） =="
$e = ((Invoke-WebRequest -Uri "$base/api/edition" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "edition=$($e.edition) dataManagement=$($e.dataManagement) label=$($e.about.editionLabel)"
$sPurge = try { (Invoke-WebRequest -Uri "$base/api/purge" -Method POST -ContentType 'application/json' -Body '{"categories":["progress"]}' -UseBasicParsing).StatusCode } catch { $_.Exception.Response.StatusCode.value__ }
Write-Output "web 版 purge -> HTTP $sPurge（应为 404，双保险）"

Write-Output "`n== 10. v1.5 冒烟（学习起点 / 教材单元 / 逻辑入门 / 可视化） =="
$le = ((Invoke-WebRequest -Uri "$base/api/view/learnentry" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "学习起点（未选定应为 null）: $($le.learningEntry)"
$un = ((Invoke-WebRequest -Uri "$base/api/view/units/ch03" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "ch03 教材单元数: $($un.units.Count)（应 >= 5）"
$uk = $un.units[0].unitKey
$ud = ((Invoke-WebRequest -Uri "$base/api/view/units/ch03/$uk" -UseBasicParsing).Content) | ConvertFrom-Json
$parts = ($ud.sections | ForEach-Object { $_.part }) -join ','
Write-Output "单元五部分: $parts"
$lu = ((Invoke-WebRequest -Uri "$base/api/view/logic/units" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "逻辑入门单元数: $($lu.units.Count)（应 >= 5）"
$vz = ((Invoke-WebRequest -Uri "$base/api/view/visualizations" -UseBasicParsing).Content) | ConvertFrom-Json
Write-Output "可视化上线条目: $($vz.total)（应 >= 10）"

Write-Output "`n== 11. 章节任务清单（v1.6）与双视图验收 =="
$planRaw = (Invoke-WebRequest -Uri "$base/api/view/chapters/ch01/plan" -UseBasicParsing).Content
$plan = $planRaw | ConvertFrom-Json
Write-Output "学习任务: $($plan.counts.study) | 证明任务数: $($plan.proofTasks.Count) | 教材单元数: $($plan.studyTask.unitCount)"
Write-Output "任务清单无内部标识: $(-not ($planRaw -match 'stepId|unitId|entryId|proof-ir|quiz-bank'))"
$planCh07 = (Invoke-WebRequest -Uri "$base/api/view/chapters/ch07/plan" -UseBasicParsing).Content | ConvertFrom-Json
Write-Output "未接入编排的章节标注为缺清单: $($planCh07.availability -eq 'missing')"
$v16 = & node (Join-Path $PSScriptRoot 'verify-v16.mjs') $base 2>&1
# 只统计断言失败行（汇总行形如「结果：PASS 86 / FAIL 0」不计入）
$v16fail = @($v16 | Select-String '^\s+FAIL\s').Count
Write-Output "v1.6 验收脚本失败项: $v16fail"
if ($v16fail -gt 0) { $v16 | Select-String '^\s+FAIL\s' | ForEach-Object { Write-Output "  $_" } }

Write-Output "`n== server 日志（尾 4 行，来自隔离临时目录） =="
Get-Content $out -ErrorAction SilentlyContinue | Select-Object -Last 4
Write-Output "`n== 学习者分桶文件（隔离临时目录） =="
Get-ChildItem (Join-Path $isoData 'learners') -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name)  $([Math]::Round($_.Length/1KB,1)) KB" }
Write-Output "`n== 硬指标汇总（作为退出码，供发布前检查消费） =="
$hardFail = 0
if (-not $j.ok) { Write-Output '  FAIL 正确代码应编译通过'; $hardFail++ }
if ($j2.ok) { Write-Output '  FAIL 错误代码不应编译通过'; $hardFail++ }
if (-not $jA.ok -or -not $jA.level.passed) { Write-Output '  FAIL 关卡全对填充应通过'; $hardFail++ }
if ($jB.level.reason -ne 'mismatch') { Write-Output '  FAIL 填错应定位为不匹配'; $hardFail++ }
if ($s400 -ne 400) { Write-Output '  FAIL fills 键不符应返回 400'; $hardFail++ }
if ($s404 -ne 404) { Write-Output '  FAIL 未知步骤应返回 404'; $hardFail++ }
if ($sPurge -ne 404) { Write-Output '  FAIL web 版数据清除应返回 404'; $hardFail++ }
if (-not $rv.ok) { Write-Output '  FAIL 实时审查应通过'; $hardFail++ }
if (-not $rv2.goal.hasSorry) { Write-Output '  FAIL sorry 应被检出'; $hardFail++ }
if (-not $lc.passed) { Write-Output '  FAIL 表述自检应通过'; $hardFail++ }
if ($un.units.Count -lt 5) { Write-Output '  FAIL 教材单元数不足'; $hardFail++ }
if ($lu.units.Count -lt 5) { Write-Output '  FAIL 逻辑入门单元数不足'; $hardFail++ }
if ($vz.total -lt 10) { Write-Output '  FAIL 可视化条目不足'; $hardFail++ }
if ($plan.counts.study -ne 1) { Write-Output '  FAIL 每章学习任务数不为 1'; $hardFail++ }
if ($plan.proofTasks.Count -lt 8) { Write-Output '  FAIL 每章证明任务数不足'; $hardFail++ }
if ($planRaw -match 'stepId|unitId|entryId') { Write-Output '  FAIL 章节任务清单泄漏内部标识'; $hardFail++ }
if ($v16fail -gt 0) { Write-Output '  FAIL v1.6 验收脚本存在失败项'; $hardFail++ }
Write-Output "硬指标失败项：$hardFail"
if ($hardFail -gt 0) { exit 1 }
exit 0
} catch {
    # 未捕获的异常（如服务端未就绪或端口被占时的连接错误）曾使脚本提前结束而退出码仍为 0，
    # 发布前检查据此把端到端回归登记为通过。这里统一按失败收尾，并在汇总行写明原因。
    Write-Output "硬指标失败项：1（端到端脚本异常中止，后续步骤未执行：$($_.Exception.Message)）"
    exit 1
} finally {
    # ---- 现场清理（REL-3）：杀服务端 + 清临时目录 + 还原环境变量 ----
    if ($null -ne $p -and -not $p.HasExited) {
        try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    foreach ($k in $envSaved.Keys) {
        [Environment]::SetEnvironmentVariable($k, $envSaved[$k], 'Process')
    }
    Remove-Item -LiteralPath $isoRoot -Recurse -Force -ErrorAction SilentlyContinue
}
