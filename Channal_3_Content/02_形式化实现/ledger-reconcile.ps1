# ledger-reconcile.ps1 - D6 dual-caliber reconciler (READ-ONLY)
# Caliber 1: ledger batch summary (last "累计已证 X / 部分完成 Y / 不适用 Z = T" line)
# Caliber 2: source snapshot (live sorry/axiom per ledger entry id, same masking rules as verify-form-debt.ps1)
# Output: per-entry differences JSON with 4 fields (id / ledgerState / snapshotState / reverifyOutcome placeholder)
# This script NEVER writes to the ledger. Exit 0 = reconciled (report produced), 2 = environment error.
param(
  [string]$Root = $PSScriptRoot,
  [string]$OutPath = "",
  [switch]$Quiet
)
$ErrorActionPreference = 'Stop'
function Say([string]$s) { if (-not $Quiet) { Write-Output $s } }

if (-not (Test-Path -LiteralPath $Root)) { Say "[ENV] Root not found: $Root"; exit 2 }
$ledgerPath = Join-Path $Root 'FORM-DEBT-LEDGER.md'
if (-not (Test-Path -LiteralPath $ledgerPath)) { Say "[ENV] FORM-DEBT-LEDGER.md not found under: $Root"; exit 2 }
$srcDirs = @('Statements','Chapters','ComplexToolkit')
foreach ($sd in $srcDirs) {
  if (-not (Test-Path -LiteralPath (Join-Path $Root $sd))) { Say "[ENV] source dir missing: $Root\$sd"; exit 2 }
}

# ---------------------------------------------------------------- ledger read (hash before)
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$ledgerBytes = [System.IO.File]::ReadAllBytes($ledgerPath)
$hashBefore = [System.BitConverter]::ToString($sha256.ComputeHash($ledgerBytes)).Replace('-','').ToLower()
$ledgerText = [System.Text.Encoding]::UTF8.GetString($ledgerBytes)

# ---------------------------------------------------------------- caliber 1: batch summary (last occurrence)
$summaryRe = '累计已证\s*(\d+)\s*\/\s*部分完成\s*(\d+)\s*\/\s*不适用\s*(\d+)\s*=\s*(\d+)'
$lastSum = $null
foreach ($m in [regex]::Matches($ledgerText, $summaryRe)) { $lastSum = $m }
if ($null -eq $lastSum) { Say "[ENV] batch summary pattern not found in ledger"; exit 2 }
$sumProved  = [int]$lastSum.Groups[1].Value
$sumPartial = [int]$lastSum.Groups[2].Value
$sumNa      = [int]$lastSum.Groups[3].Value
$sumTotal   = [int]$lastSum.Groups[4].Value

# ---------------------------------------------------------------- ledger detail rows
$validStates = @('已证','部分完成','外部化','未果','不适用','顺延')
$rowRe = '^\s*\|\s*([^|`]*?\.lean#([^|`]*?))\s*\|\s*([^|]*?)\s*\|'
$ledgerRows = @()
$li = 0
foreach ($line in ($ledgerText -split "`r?`n")) {
  $li++
  $m = [regex]::Match($line, $rowRe)
  if ($m.Success) {
    $id = $m.Groups[1].Value.Trim()
    $st = $m.Groups[3].Value.Trim()
    if ($validStates -contains $st) {
      $ledgerRows += [pscustomobject]@{ Id=$id; Key=($m.Groups[2].Value.Trim()); State=$st; Line=$li }
    }
  }
}

# ---------------------------------------------------------------- source snapshot (same masking as verify-form-debt.ps1)
function Get-LeanMasked([string]$raw) {
  $chars = $raw.ToCharArray(); $n = $chars.Length
  $kind = New-Object char[] $n
  for ($i=0; $i -lt $n; $i++) { $kind[$i] = ' ' }
  $depth = 0; $i = 0
  while ($i -lt $n) {
    if ($depth -gt 0) {
      if ($i+1 -lt $n -and $chars[$i] -eq '-' -and $chars[$i+1] -eq '/') { $kind[$i]='b'; $kind[$i+1]='b'; $depth--; $i+=2; continue }
      if ($i+1 -lt $n -and $chars[$i] -eq '/' -and $chars[$i+1] -eq '-') { $kind[$i]='b'; $kind[$i+1]='b'; $depth++; $i+=2; continue }
      $kind[$i]='b'; $i++; continue
    } else {
      if ($i+1 -lt $n -and $chars[$i] -eq '/' -and $chars[$i+1] -eq '-') { $kind[$i]='b'; $kind[$i+1]='b'; $depth++; $i+=2; continue }
      if ($i+1 -lt $n -and $chars[$i] -eq '-' -and $chars[$i+1] -eq '-') { while ($i -lt $n -and $chars[$i] -ne [char]10) { $kind[$i]='l'; $i++ }; continue }
      $i++
    }
  }
  $sb = New-Object System.Text.StringBuilder
  for ($i=0; $i -lt $n; $i++) {
    if ($kind[$i] -ne ' ' -and $chars[$i] -ne [char]10) { [void]$sb.Append(' ') } else { [void]$sb.Append($chars[$i]) }
  }
  return ,@($sb.ToString() -split "`n")
}

$declRe = '^(?:(?:@\[[^\]]*\]\s*)*)(?:noncomputable\s+|protected\s+|private\s+)*(theorem|lemma|example|def|axiom|instance|structure|abbrev|opaque)\b\s*(?:([^\s:({\[]+))?'
$fdRe   = '^\s*--\s*FORM-DEBT\['
$snapBlocks = @()
foreach ($sd in $srcDirs) {
  $files = Get-ChildItem -LiteralPath (Join-Path $Root $sd) -Filter '*.lean' -File -ErrorAction SilentlyContinue
  foreach ($file in $files) {
    $rel = ($sd + '/' + $file.Name)
    $lines = Get-LeanMasked ([System.IO.File]::ReadAllText($file.FullName))
    $cur = $null
    for ($idx = 0; $idx -lt $lines.Count; $idx++) {
      $dm = [regex]::Match($lines[$idx], $declRe)
      if ($dm.Success) {
        if ($null -ne $cur) {
          $cur.SorryEnd = $idx
          $snapBlocks += $cur
        }
        $cur = [pscustomobject]@{
          Id = ($rel + '#' + $dm.Groups[2].Value); Rel=$rel; Kw=$dm.Groups[1].Value
          Sorry=0; Fd=$false; SorryStart=($idx+1); SorryEnd=$idx
        }
        continue
      }
      if ($null -ne $cur) {
        $cur.Sorry += ([regex]::Matches($lines[$idx], '\bsorry\b')).Count
        if ($lines[$idx] -match $fdRe) { $cur.Fd = $true }
      }
    }
    if ($null -ne $cur) {
      $cur.SorryEnd = $lines.Count
      $snapBlocks += $cur
    }
  }
}
$byId = @{}
foreach ($b in $snapBlocks) { $byId[$b.Id] = $b }

function Resolve-Block([string]$ledgerId, [string]$key) {
  if ($byId.ContainsKey($ledgerId)) { return $byId[$ledgerId] }
  $rel0 = if ($ledgerId.Contains('#')) { $ledgerId.Substring(0, $ledgerId.IndexOf('#')) } else { '' }
  $cands = @($rel0, ($rel0 -replace '^Toolkit/', 'ComplexToolkit/'))
  foreach ($b in $snapBlocks) {
    if ($b.Id -eq ($b.Rel + '#' + $key)) { return $b }
    $suffix = $b.Id.Substring($b.Id.IndexOf('#') + 1)
    if (($key -eq $suffix -or $key.EndsWith('.' + $suffix)) -and ($cands -contains $b.Rel)) { return $b }
  }
  return $null
}

# ---------------------------------------------------------------- per-entry reconcile
$carryingStates = @('部分完成','外部化','未果','顺延')
$entries = @()
$differences = @()
foreach ($r in $ledgerRows) {
  $blk = Resolve-Block $r.Id $r.Key
  $snapState = if ($null -eq $blk) { 'notfound' }
               elseif ($blk.Kw -eq 'axiom' -or $blk.Sorry -gt 0) { '部分完成' }
               else { '已证' }
  $diffType = ''
  if ($r.State -eq '已证' -and $snapState -eq '部分完成') { $diffType = 'A-ledger-proved-but-sorry' }
  elseif (($carryingStates -contains $r.State) -and $snapState -eq '已证') { $diffType = 'B-ledger-carrying-but-clean' }
  elseif ($null -eq $blk -and $r.State -ne '不适用') { $diffType = 'X-notfound' }
  $e = [pscustomobject]@{ id=$r.Id; ledgerState=$r.State; snapshotState=$snapState; reverifyOutcome=$null; diffType=$diffType; ledgerLine=$r.Line }
  $entries += $e
  if ($diffType -ne '') { $differences += $e }
}

# snapshot totals over ledger entries (na excluded, consistent with 98/41/1 caliber)
$cmpEntries = $entries | Where-Object { $_.ledgerState -ne '不适用' }
$snapProved  = ($cmpEntries | Where-Object { $_.snapshotState -eq '已证' }).Count
$snapPartial = ($cmpEntries | Where-Object { $_.snapshotState -eq '部分完成' }).Count
$ledgerRowCount = $ledgerRows.Count

# orphan source blocks (decl blocks with no ledger row) - informational
$rowIds = @{}
foreach ($r in $ledgerRows) { $rowIds[$r.Id] = $true; $rowIds[$r.Key] = $true }
$orphans = @()
foreach ($b in $snapBlocks) {
  $short = $b.Id.Substring($b.Id.IndexOf('#') + 1)
  if (-not $rowIds.ContainsKey($b.Id) -and -not $rowIds.ContainsKey($short)) { $orphans += $b.Id }
}

# ---------------------------------------------------------------- ledger hash after (must be unchanged)
$ledgerBytes2 = [System.IO.File]::ReadAllBytes($ledgerPath)
$hashAfter = [System.BitConverter]::ToString($sha256.ComputeHash($ledgerBytes2)).Replace('-','').ToLower()
$hashUnchanged = ($hashBefore -eq $hashAfter)

# ---------------------------------------------------------------- report
$out = [ordered]@{
  generatedAt   = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
  ledger = [ordered]@{
    path = $ledgerPath; sha256 = $hashBefore; hashUnchangedAfterRun = $hashUnchanged
    batchSummary = [ordered]@{ proved=$sumProved; partial=$sumPartial; na=$sumNa; total=$sumTotal }
    detailRowCount = $ledgerRowCount
  }
  snapshot = [ordered]@{
    sourceDirs = $srcDirs; blocksTotal = $snapBlocks.Count
    overLedgerEntries = [ordered]@{ proved=$snapProved; partial=$snapPartial; compared=($cmpEntries.Count) }
  }
  entriesTotal = $entries.Count
  entries = $entries
  differenceCount = $differences.Count
  differences = $differences
  orphanSourceBlocks = $orphans
}
$json = ($out | ConvertTo-Json -Depth 6)
if ($OutPath -eq '') {
  $reportsDir = Join-Path (Split-Path -Parent (Split-Path -Parent $Root)) '.codeartsdoer\specs\final_delivery_sync\reports'
  if (-not (Test-Path -LiteralPath $reportsDir)) { New-Item -ItemType Directory -Path $reportsDir -Force | Out-Null }
  $OutPath = Join-Path $reportsDir 'ledger-reconcile.json'
}
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($OutPath, $json, $utf8NoBom)

Say ("Reconcile complete. ledgerSummary={0}/{1}/{2} snapshotOverEntries={3}/{4} differences={5} orphans={6} hashUnchanged={7}" -f $sumProved,$sumPartial,$sumNa,$snapProved,$snapPartial,$differences.Count,$orphans.Count,$hashUnchanged)
Say ("Report written: {0}" -f $OutPath)
if (-not $hashUnchanged) { Say "[FAIL] ledger changed during reconcile run"; exit 2 }
exit 0