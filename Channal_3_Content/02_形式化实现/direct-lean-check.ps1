# direct-lean-check.ps1 - urgent-path Lean verification entry (delivery sync)
# Modes: check (single target file) / audit (pre-built audit .lean under _attempt_tmp)
# Lock: inline same-protocol as lake-lock.ps1 (same .lake.lock, FileShare.None, backoff 2/4/8/16/32s, metadata line) - production lock script untouched.
# Degradation: L1 foreground &-call with full backoff lock -> L2 minimized (cmd /c, FileShare.None probe only, NO backoff/no steal) -> L3 notRun.
# Exit codes: 0 lean ran (verdict line emitted) | 1 lock failure | 2 usage/environment | 3 notRun (structured).
# Evidence quintet per runKey: command.txt / exitcode.txt / stdout.log / stderr.log / meta.json (SHA-256, ts, actor, lock record).
param(
  [ValidateSet('check','audit')][string]$Mode = 'check',
  [string]$Target = '',
  [string]$Root = $PSScriptRoot,
  [string]$EvidenceRoot = '',
  [switch]$Quiet
)
$ErrorActionPreference = 'Stop'
function Say([string]$s) { if (-not $Quiet) { Write-Output $s } }

if ($Target -eq '') {
  Say "usage: direct-lean-check.ps1 -Mode check -Target Statements/Ch05.lean [-Root <LeanRoot>] [-EvidenceRoot <dir>]"
  Say "       direct-lean-check.ps1 -Mode audit -Target _attempt_tmp/audit-delivery-all.lean"
  exit 2
}
$toolchainPath = Join-Path $Root 'lean-toolchain'
if (-not (Test-Path -LiteralPath $toolchainPath)) { Say "[ENV] lean-toolchain missing under $Root"; exit 2 }
$absTarget = Join-Path $Root $Target
if (-not (Test-Path -LiteralPath $absTarget)) { Say "[ENV] target not found: $absTarget"; exit 2 }

# ---------------------------------------------------------------- evidence setup
if ($EvidenceRoot -eq '') {
  $EvidenceRoot = Join-Path (Split-Path -Parent (Split-Path -Parent $Root)) '.codeartsdoer\specs\final_delivery_sync\evidence'
}
if (-not [System.IO.Path]::IsPathRooted($EvidenceRoot)) { $EvidenceRoot = Join-Path (Get-Location).Path $EvidenceRoot }
$runKey = ('{0}-{1}-{2}' -f $Mode, ([System.IO.Path]::GetFileNameWithoutExtension($Target) -replace '[^A-Za-z0-9_-]', '_'), (Get-Date -Format 'yyyyMMdd-HHmmss'))
$evDir = Join-Path $EvidenceRoot $runKey
New-Item -ItemType Directory -Path $evDir -Force | Out-Null
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$targetSha = [System.BitConverter]::ToString($sha256.ComputeHash([System.IO.File]::ReadAllBytes($absTarget))).Replace('-','').ToLower()
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$cmdLine = ('lake env lean {0}' -f $Target)
[System.IO.File]::WriteAllText((Join-Path $evDir 'command.txt'), ("cwd={0}`n{1}`n" -f $Root, $cmdLine), $utf8NoBom)

$stdoutLog = Join-Path $evDir 'stdout.log'
$stderrLog = Join-Path $evDir 'stderr.log'
$lockPath = Join-Path $PSScriptRoot '.lake.lock'
$backoff = @(2, 4, 8, 16, 32)
$lockRecord = ''
$level = 'L1-foreground'
$rc = $null

function Write-Meta {
  param([string]$Verdict, [object]$Code, [string]$Level, [string]$LockRec, [string]$ErrNote)
  $meta = [ordered]@{
    runKey = $runKey; mode = $Mode; target = $Target
    targetSha256 = $targetSha; toolchain = (Get-Content $toolchainPath -Raw).Trim()
    generatedAt = (Get-Date -Format o); actor = ("pid={0} user={1}" -f $PID, $env:USERNAME)
    level = $Level; lock = $LockRec; verdict = $Verdict; exitcode = $Code; errNote = $ErrNote
  }
  [System.IO.File]::WriteAllText((Join-Path $evDir 'meta.json'), ($meta | ConvertTo-Json -Depth 4), $utf8NoBom)
}

# ---------------------------------------------------------------- L1: inline full-protocol lock + foreground lake env lean
$lakeOk = $true
try { $null = Get-Command lake -ErrorAction Stop } catch { $lakeOk = $false }
$fs = $null
if ($lakeOk) {
  foreach ($b in $backoff) {
    try {
      $fs = [System.IO.File]::Open($lockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
      $fs.SetLength(0)
      $sw = New-Object System.IO.StreamWriter($fs)
      $sw.WriteLine(('role=DLCK pid={0} since={1}' -f $PID, (Get-Date -Format o)))
      $sw.Flush()
      $lockRecord = ('acquired=L1 waits={0}s' -f ((($backoff | Select-Object -First ($backoff.IndexOf($b) + 1)) | Measure-Object -Sum).Sum))
      break
    } catch {
      if ($null -ne $fs) { try { $fs.Close() } catch { }; $fs = $null }
      Say ("[lock] busy, backoff {0}s" -f $b)
      Start-Sleep -Seconds $b
      $fs = $null
    }
  }
  if ($null -eq $fs) {
    Say "[lock] unable to acquire after backoff (lock failure)"
    [System.IO.File]::WriteAllText((Join-Path $evDir 'exitcode.txt'), '1', $utf8NoBom)
    Write-Meta -Verdict 'lock-failure' -Code 1 -Level 'L1-foreground' -LockRec 'backoff-exhausted' -ErrNote 'lock not acquired after backoff'
    exit 1
  }
}

try {
  if ($lakeOk) {
    # L1: foreground &-call, streams to evidence files (no Start-Process anywhere)
    Push-Location $Root
    try {
      $oldEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
      & lake env lean $Target 1> $stdoutLog 2> $stderrLog
      $rc = $LASTEXITCODE
      $ErrorActionPreference = $oldEap
    } finally { Pop-Location }
  } else {
    throw 'LAKE_NOT_FOUND'
  }
} catch {
  # ---------------------------------------------------------------- L2: minimized - lock probe only (no steal), lake via cmd /c
  $level = 'L2-minimized'
  $probe = $null
  try { $probe = [System.IO.File]::Open($lockPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None) } catch { $probe = $null }
  if ($null -eq $probe) {
    $lockRecord = 'probe-busy-abort'
    Say "[L2] lock busy at probe - abort without stealing"
    [System.IO.File]::WriteAllText((Join-Path $evDir 'exitcode.txt'), '3', $utf8NoBom)
    Write-Meta -Verdict 'notRun' -Code 3 -Level 'L2-minimized' -LockRec $lockRecord -ErrNote ('L1=' + $_.Exception.Message)
    exit 3
  }
  $probe.Close()
  $lockRecord = 'probe-free-cmd'
  Push-Location $Root
  try {
    $oldEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    & cmd /c "lake env lean $Target > `"$stdoutLog`" 2> `"$stderrLog`""
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $oldEap
  } catch {
    $lockRecord += ' exec-failed'
    [System.IO.File]::WriteAllText((Join-Path $evDir 'exitcode.txt'), '3', $utf8NoBom)
    Write-Meta -Verdict 'notRun' -Code 3 -Level 'L3-notRun' -LockRec $lockRecord -ErrNote ('L2=' + $_.Exception.Message)
    Say "[L3] structured notRun recorded"
    Pop-Location
    exit 3
  } finally { Pop-Location }
} finally {
  if ($null -ne $fs) { $fs.Close() }
}

# ---------------------------------------------------------------- verdict (D1 single criterion)
$errText = ''
if (Test-Path -LiteralPath $stderrLog) { $errText = [System.IO.File]::ReadAllText($stderrLog) }
$sorryDiag = ($errText -match "uses 'sorry'") -or ($errText -match 'uses "sorry"')
$verdict = if ($rc -eq 0 -and -not $sorryDiag) { 'PROVED_CANDIDATE' } else { 'FAILED' }
[System.IO.File]::WriteAllText((Join-Path $evDir 'exitcode.txt'), [string]$rc, $utf8NoBom)
Write-Meta -Verdict $verdict -Code $rc -Level $level -LockRec $lockRecord -ErrNote $(if ($sorryDiag) { 'sorry diagnostic present' } else { '' })
Say ('VERDICT: {0} {1} {2} rc={3} level={4}' -f $runKey, $Target, $verdict, $rc, $level)
exit 0