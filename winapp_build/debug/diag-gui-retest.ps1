<#
.SYNOPSIS
    诊断脚本：复测 Electron GUI 启动（多次），判定是否为环境拦截。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$DistDir,
    [int]$Rounds = 3
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$t = Join-Path $env:TEMP 'emintest'
$out = Join-Path $t 'o.log'
$err = Join-Path $t 'e.log'
$srcExe = Join-Path $env:TEMP 'electron-stage\node_modules\electron\dist\electron.exe'
$results = @()

foreach ($round in 1..$Rounds) {
    foreach ($case in @(
        @{ name = '源electron+最小app'; exe = $srcExe; args = @($t) },
        @{ name = 'Dist_Windows主程序'; exe = (Join-Path $DistDir 'CourseApp.exe'); args = @() }
    )) {
        if (-not (Test-Path -LiteralPath $case.exe)) { continue }
        Remove-Item $out, $err -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath $case.exe -ArgumentList $case.args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WorkingDirectory $DistDir
        Start-Sleep -Seconds 6
        $o = ((Get-Content $out -ErrorAction SilentlyContinue) -join '|').Trim()
        $e = ((Get-Content $err -ErrorAction SilentlyContinue) -join '|').Trim()
        $alive = -not $p.HasExited
        $results += [ordered]@{
            round = $round
            case  = $case.name
            alive = $alive
            code  = $p.ExitCode
            out   = $o
            err   = $e
        }
        if ($alive) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    }
}

foreach ($r in $results) {
    Write-Output ("[{0}] {1} alive={2} code={3} out=[{4}] err=[{5}]" -f $r.round, $r.case, $r.alive, $r.code, $r.out, $r.err)
}
$ev = Join-Path $DistDir 'docs\debug-evidence'
New-Item -ItemType Directory -Path $ev -Force | Out-Null
[System.IO.File]::WriteAllText((Join-Path $ev 'gui-retest.json'), (($results | ConvertTo-Json -Depth 5)), (New-Object System.Text.UTF8Encoding($false)))
return