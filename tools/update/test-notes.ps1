$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$work = Join-Path $env:TEMP ('c5-notes-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $work | Out-Null

$pass = 0
$fail = 0
function Check {
    param([string]$Name, [bool]$Cond, [string]$Extra = '')
    if ($Cond) { $script:pass++; Write-Host ('  PASS ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
    else { $script:fail++; Write-Host ('  FAIL ' + $Name + $(if ($Extra) { ' — ' + $Extra } else { '' })) }
}

# 运行 node 脚本并返回退出码（输出同时回显）
# 注意：被检查文档含违规时脚本会写 stderr，此处必须临时放宽错误偏好，否则会被当作异常中断
function Invoke-Node {
    param([string]$Script, [string[]]$Arguments)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & node $Script @Arguments 2>&1
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    foreach ($line in $output) { Write-Host ('    ' + $line) }
    return $code
}

$verify = Join-Path $PSScriptRoot 'verify-notes.mjs'

try {
    $cleanText = @'
# 版本 1.6.0 更新说明

## 本次新增

- 新增第 7 章共 7 节内容。

## 本次修复

- 修复部分图示在窄屏下被裁切。

## 判卷准备状态

- 判卷需要额外准备：阅读、作答与数据管理可正常使用。

## 更新步骤摘要

1. 备份当前安装目录。
2. 下载发布包、校验文件与本说明。
3. 运行更新程序完成校验。
4. 覆盖安装，保留学习记录文件夹（安装目录内名为 data 的文件夹）。
5. 完成自检；未通过会恢复到更新前的版本。
'@

    # ① 干净说明
    Write-Host '① 干净说明'
    $clean = Join-Path $work 'clean.md'
    [System.IO.File]::WriteAllText($clean, $cleanText, (New-Object System.Text.UTF8Encoding $false))
    Check '干净说明通过' ((Invoke-Node $verify @($clean)) -eq 0)

    # ② 含内部术语
    Write-Host '② 含内部术语'
    $dirty = Join-Path $work 'dirty.md'
    [System.IO.File]::WriteAllText($dirty, ($cleanText + "`n本版本附带 checksums 与 .lake 缓存说明。`n"), (New-Object System.Text.UTF8Encoding $false))
    Check '含内部术语被拦截' ((Invoke-Node $verify @($dirty)) -eq 1)

    # ③ D-10 豁免
    Write-Host '③ 豁免表述'
    Check '豁免表述不误报' ((Invoke-Node $verify @($clean)) -eq 0)

    # ④ 受保护路径
    Write-Host '④ 受保护路径'
    $pathViolation = Join-Path $work 'path.md'
    [System.IO.File]::WriteAllText($pathViolation, ($cleanText + "`n数据保存在 server/data 目录。`n"), (New-Object System.Text.UTF8Encoding $false))
    Check '内部路径表述被拦截' ((Invoke-Node $verify @($pathViolation)) -eq 1)

    # ⑤ README 缺更新章节
    Write-Host '⑤ README 缺更新章节'
    $readme = Join-Path $work 'README.md'
    [System.IO.File]::WriteAllText($readme, "# 项目说明`n`n## 启动`n`n直接启动即可。`n", (New-Object System.Text.UTF8Encoding $false))
    Check 'README 缺更新章节被拦截' ((Invoke-Node $verify @($readme)) -eq 1)

    # ⑥ README 含更新章节
    Write-Host '⑥ README 含更新章节'
    $readme2 = Join-Path $work 'README-ok.md'
    $readme2Text = "# 项目说明`n`n## 启动`n`n直接启动即可。`n`n## 更新`n`n1. 备份。`n2. 下载。`n3. 校验。`n4. 覆盖。`n5. 自检。`n"
    [System.IO.File]::WriteAllText($readme2, $readme2Text, (New-Object System.Text.UTF8Encoding $false))
    Check 'README 含更新章节且干净时通过' ((Invoke-Node $verify @($readme2)) -eq 0)

    # ⑦ 文件不存在
    Write-Host '⑦ 文件不存在'
    Check '文件不存在返回 2' ((Invoke-Node $verify @((Join-Path $work 'no-such.md'))) -eq 2)

    # ⑧ 既有说明模板
    Write-Host '⑧ 说明模板'
    $template = Join-Path $repoRoot 'release\notes\_TEMPLATE.md'
    if (Test-Path -LiteralPath $template) {
        Check '说明模板通过净化' ((Invoke-Node $verify @($template)) -eq 0)
    }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ('[notes-test] 结果：PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0