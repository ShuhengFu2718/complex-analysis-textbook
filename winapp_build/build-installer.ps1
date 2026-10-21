<#
.SYNOPSIS
    编译自制安装器 CourseApp-Setup.exe（用系统自带 csc.exe，无第三方依赖）。

.DESCRIPTION
    对应 tasks T-8.2 / design D15。以 %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
    编译 installer\CourseAppInstaller.cs 为 WinForms 可执行文件。
    源码须为 UTF-8 BOM（csc 按系统 ANSI 读取无 BOM 源码会致中文乱码）。

.PARAMETER SourceFile
    C# 源码路径（默认 installer\CourseAppInstaller.cs）。

.PARAMETER OutputDir
    产物目录（默认 installer\out）。
#>
[CmdletBinding()]
param(
    [string]$SourceFile = '',
    [string]$OutputDir = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($SourceFile)) { $SourceFile = Join-Path $here 'installer\CourseAppInstaller.cs' }
if ([string]::IsNullOrWhiteSpace($OutputDir)) { $OutputDir = Join-Path $here 'installer\out' }
$SourceFile = [System.IO.Path]::GetFullPath($SourceFile)
$OutputDir = [System.IO.Path]::GetFullPath($OutputDir)

if (-not (Test-Path -LiteralPath $SourceFile)) { throw "源码不存在：$SourceFile" }
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null

# 确保源码为 UTF-8 BOM（csc 正确读中文的前提）
$bytes = [System.IO.File]::ReadAllBytes($SourceFile)
$hasBom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
if (-not $hasBom) {
    $text = [System.IO.File]::ReadAllText($SourceFile, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($SourceFile, $text, [System.Text.UTF8Encoding]::new($true))
    Write-Output '[build-installer] 源码已补 UTF-8 BOM'
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) {
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path -LiteralPath $csc)) { throw '未找到 csc.exe（.NET Framework 编译器）' }

$outExe = Join-Path $OutputDir 'CourseApp-Setup.exe'
$refs = 'System.Windows.Forms.dll,System.Drawing.dll'
Write-Output "[build-installer] csc: $csc"
Write-Output "[build-installer] 编译 $SourceFile → $outExe"

$prev = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $csc /nologo /target:winexe /out:$outExe /reference:$refs $SourceFile 2>&1 | ForEach-Object { Write-Host $_ }
$rc = $LASTEXITCODE
$ErrorActionPreference = $prev

if ($rc -ne 0) { throw "csc 编译失败（退出码 $rc）" }
if (-not (Test-Path -LiteralPath $outExe)) { throw "编译产物缺失：$outExe" }

$size = (Get-Item -LiteralPath $outExe).Length
Write-Output ("[build-installer] 完成：{0}（{1:N1} KB）" -f $outExe, ($size / 1KB))
return