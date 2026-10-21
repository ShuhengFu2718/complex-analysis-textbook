# verify-form-debt.ps1 - Formalization form-debt gap audit (Channel 3 complex-analysis Lean book)
#
# Six detection faces (Organizer frozen contract section 7):
#   [1-PAIR]    FORM-DEBT <-> sorry pairing inside a declaration block
#   [2-GHOST]   FORM-DEBT marker present but no live sorry in the block
#   [3-LEDGER]  bidirectional reconciliation: source gap set A vs ledger open-debt set B
#   [4-CLOSURE] per-section closure line: six-state sum / row re-aggregation / self-inventory
#   [5-LEAK]    quiz-bank reference.code must not contain sorry/admit/axiom/FORM-DEBT/native_decide/HOLE
#   [6-BLOCK]   unterminated block comment (depth>0) = FAIL; commented-out sorry = INFO
#
# Exit codes: 0 = pass, 1 = violation, 2 = environment fault (ledger/source missing).
# PowerShell native, zero dependency. ASCII-only: six-state Chinese strings are pulled
# dynamically from the ledger closure lines; the "pending" trial-time marker is detected
# by the ABSENCE of a real duration (e.g. 12min / 1h05min) in the time cell.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File verify-form-debt.ps1 [-Root <dir>] [-Quiet]
param(
  [string]$Root = $PSScriptRoot,
  [switch]$Quiet
)
$ErrorActionPreference = 'Stop'
$script:fail = 0
$script:failGroups = 0
$LF = [char]10

function Say([string]$s) { Write-Output $s }
function Fail([string]$face, [string]$msg) {
  Say ("[$face] FAIL: " + $msg)
  $script:fail++
}
function Info([string]$face, [string]$msg) {
  if (-not $Quiet) { Say ("[$face] info: " + $msg) }
}

# ---------------------------------------------------------------- path setup
if (-not (Test-Path -LiteralPath $Root)) {
  Say "[ENV] Root not found: $Root"
  Say "Summary: faces=0 | fails=0 | ENV"
  exit 2
}
$ledgerPath = Join-Path $Root 'FORM-DEBT-LEDGER.md'
if (-not (Test-Path -LiteralPath $ledgerPath)) {
  Say "[ENV] FORM-DEBT-LEDGER.md not found under: $Root"
  Say "Summary: faces=0 | fails=0 | ENV"
  exit 2
}
$srcDirs = @('Statements','Chapters','ComplexToolkit')
foreach ($sd in $srcDirs) {
  if (-not (Test-Path -LiteralPath (Join-Path $Root $sd))) {
    Say "[ENV] source dir missing: $Root\$sd"
    Say "Summary: faces=0 | fails=0 | ENV"
    exit 2
  }
}
# quiz-bank: <Root>/../03_*/quiz-bank
$quizDir = $null
$c3 = Split-Path -Parent $Root
$meta = Get-ChildItem -LiteralPath $c3 -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '03_*' } | Select-Object -First 1
if ($meta) { $cand = Join-Path $meta.FullName 'quiz-bank'; if (Test-Path -LiteralPath $cand) { $quizDir = $cand } }

# ---------------------------------------------------------------- masking (nesting-aware block / line comments)
# Returns: @{ Masked=<text>; FinalDepth=<int>; BlockSorry=<int> }
function Get-LeanMasked([string]$raw) {
  $chars = $raw.ToCharArray()
  $n = $chars.Length
  $kind = New-Object char[] $n      # ' ' active, 'l' line-comment, 'b' block-comment
  for ($i=0; $i -lt $n; $i++) { $kind[$i] = ' ' }
  $depth = 0; $i = 0; $blockSorry = 0
  while ($i -lt $n) {
    if ($depth -gt 0) {
      if ($i+1 -lt $n -and $chars[$i] -eq '-' -and $chars[$i+1] -eq '/') { $kind[$i]='b'; $kind[$i+1]='b'; $depth--; $i+=2; continue }
      if ($i+1 -lt $n -and $chars[$i] -eq '/' -and $chars[$i+1] -eq '-') { $kind[$i]='b'; $kind[$i+1]='b'; $depth++; $i+=2; continue }
      $kind[$i]='b'; $i++; continue
    } else {
      if ($i+1 -lt $n -and $chars[$i] -eq '/' -and $chars[$i+1] -eq '-') { $kind[$i]='b'; $kind[$i+1]='b'; $depth++; $i+=2; continue }
      if ($i+1 -lt $n -and $chars[$i] -eq '-' -and $chars[$i+1] -eq '-') { while ($i -lt $n -and $chars[$i] -ne $LF) { $kind[$i]='l'; $i++ }; continue }
      $i++
    }
  }
  $sb = New-Object System.Text.StringBuilder
  for ($i=0; $i -lt $n; $i++) {
    if ($kind[$i] -ne ' ' -and $chars[$i] -ne $LF) { [void]$sb.Append(' ') } else { [void]$sb.Append($chars[$i]) }
  }
  # sorry occurrences that live inside a block comment (kind=='b' at match start)
  foreach ($m in [regex]::Matches($raw, '\bsorry\b')) {
    if ($kind[$m.Index] -eq 'b') { $blockSorry++ }
  }
  return @{ Masked = $sb.ToString(); FinalDepth = $depth; BlockSorry = $blockSorry }
}

$declRe = '^(?:(?:@\[[^\]]*\]\s*)*)(?:noncomputable\s+|protected\s+|private\s+)*(theorem|lemma|example|def|axiom|instance|structure|abbrev|opaque)\b\s*(?:([^\s:({\[]+))?'
# FORM-DEBT attribution: allow leading indentation (marker may sit inside the proof above sorry).
# (design 2.2.2A keeps the column-0 form as the canonical written form; attribution accepts both.)
$fdRe   = '^\s*--\s*FORM-DEBT\[[^\]|]+\|\d{4}-\d{2}-\d{2}\|[ABC]\]\s*:\s*(?<body>.*)$'
$fdIndent = '^\s+--'
# transitive-upstream convention: body must contain  transitive-upstream=<relpath>#<declname>  (or .lean:<line>)
$fdTrans = 'transitive-upstream=([^\s;）]+)'

# ---------------------------------------------------------------- self-inventory source
$gapById = @()          # all gap blocks (sorry>0 or fd or axiom): objects id,sorry,fd,kw,rel,start
$allBlocks = @()        # every declaration block (for ghost check)
$fileGapCount = @{}     # relfile -> #gap blocks
$blockSorryInfo = @()   # face6 info lines
$unclosedFiles = @()

foreach ($sd in $srcDirs) {
  Get-ChildItem -LiteralPath (Join-Path $Root $sd) -Filter *.lean | Sort-Object Name | ForEach-Object {
    $rel = ($sd + '/' + $_.Name)
    $raw = [IO.File]::ReadAllText($_.FullName, [Text.UTF8Encoding]::new($false))
    $m = Get-LeanMasked $raw
    $maskedLines = $m.Masked -split $LF
    $rawLines = $raw -split $LF
    if ($m.FinalDepth -gt 0) { $unclosedFiles += $rel }
    if ($m.BlockSorry -gt 0) { $blockSorryInfo += ($rel + ' (block-comment sorry x' + $m.BlockSorry + ')') }
    $cur = $null
    $pendingFd = $false
    $pendingTrans = $null
    $gapCount = 0
    for ($li=0; $li -lt $maskedLines.Length; $li++) {
      $line = $maskedLines[$li]
      $dm = [regex]::Match($line, $declRe)
      if ($dm.Success) {
        if ($null -ne $cur) {
          $allBlocks += $cur
          if ($cur.Sorry -gt 0 -or $cur.Fd -or $cur.Kw -eq 'axiom') {
            $gapCount++
            $gapById += [pscustomobject]@{ Id=$cur.Id; Sorry=$cur.Sorry; Fd=$cur.Fd; TransUp=$cur.TransUp; Kw=$cur.Kw; Rel=$cur.Rel; Start=$cur.Start }
          }
        }
        $kw = $dm.Groups[1].Value
        $nm = $dm.Groups[2].Value
        if ($nm -eq '') { $nm = '(' + $kw + '@' + ($li+1) + ')' }
        # a column-0 FORM-DEBT seen just before this decl latches onto THIS new block
        $cur = [pscustomobject]@{ Id=($rel + '#' + $nm); Sorry=([regex]::Matches($line,'\bsorry\b')).Count; Fd=$pendingFd; TransUp=$pendingTrans; Kw=$kw; Rel=$rel; Start=($li+1) }
        $pendingFd = $false; $pendingTrans = $null
      } else {
        if ($null -ne $cur) { $cur.Sorry += ([regex]::Matches($line,'\bsorry\b')).Count }
      }
      # FORM-DEBT attribution on the RAW (unmasked) line:
      #  - indented marker  -> inside the current proof block
      #  - column-0 marker   -> latch to the next decl block (not the previous one)
      $rl = $rawLines[$li]
      $fm = [regex]::Match($rl, $fdRe)
      if ($fm.Success) {
        $up = $null
        $tm = [regex]::Match($fm.Groups['body'].Value, $fdTrans)
        if ($tm.Success) { $up = $tm.Groups[1].Value.Trim() }
        if ($rl -match $fdIndent) {
          if ($null -ne $cur) { $cur.Fd = $true; if ($null -ne $up) { $cur.TransUp = $up } }
          else { $pendingFd = $true; $pendingTrans = $up }
        } else {
          $pendingFd = $true; $pendingTrans = $up
        }
      }
    }
    if ($null -ne $cur) {
      $allBlocks += $cur
      if ($cur.Sorry -gt 0 -or $cur.Fd -or $cur.Kw -eq 'axiom') {
        $gapCount++
        $gapById += [pscustomobject]@{ Id=$cur.Id; Sorry=$cur.Sorry; Fd=$cur.Fd; TransUp=$cur.TransUp; Kw=$cur.Kw; Rel=$cur.Rel; Start=$cur.Start }
      }
    }
    if ($pendingFd) {
      # column-0 FORM-DEBT with no following decl: orphan marker (ghost)
      $allBlocks += [pscustomobject]@{ Id=($rel + '#(orphan-FORM-DEBT@' + ($maskedLines.Length+1) + ')'); Sorry=0; Fd=$true; TransUp=$pendingTrans; Kw='?'; Rel=$rel; Start=$maskedLines.Length }
    }
    $fileGapCount[$rel] = $gapCount
  }
}

# Ch06 statement-only inventory: backtick stepIds inside the "6.2"..closing doc block of Chapters/Ch06.lean
$stmtOnlyCount = 0
$ch06Path = Join-Path $Root 'Chapters\Ch06.lean'
if (Test-Path -LiteralPath $ch06Path) {
  $c6raw = [IO.File]::ReadAllText($ch06Path, [Text.UTF8Encoding]::new($false))
  $p1 = $c6raw.IndexOf('6.2')
  if ($p1 -ge 0) {
    $p2 = $c6raw.IndexOf('-/', $p1)
    if ($p2 -lt 0) { $p2 = $c6raw.Length }
    $slice = $c6raw.Substring($p1, $p2 - $p1)
    $toks = @([regex]::Matches($slice, 'ch\d\d-[a-z0-9-]+') | ForEach-Object { $_.Value } | Sort-Object -Unique)
    $stmtOnlyCount = $toks.Count
  }
}

# ---------------------------------------------------------------- parse ledger
$ledgerText = [IO.File]::ReadAllText($ledgerPath, [Text.UTF8Encoding]::new($false))
$ll = $ledgerText -split "`r?`n"
$closureRe = '\*\*闭合校验（(?<key>[^，]+?)，命题总数\s*(?<N>\d+)）\*\*：(?<body>.*)'
$sections = @()
$pendingRows = New-Object System.Collections.ArrayList
foreach ($line in $ll) {
  $cm = [regex]::Match($line, $closureRe)
  if ($cm.Success) {
    $key = $cm.Groups['key'].Value.Trim()
    $N   = [int]$cm.Groups['N'].Value
    $body = $cm.Groups['body'].Value
    $head = ($body -split '；')[0]
    $parts = $head -split '/'
    $cnts = [ordered]@{}
    $stateOrder = @()
    foreach ($p in $parts) {
      $pm = [regex]::Match($p.Trim(), '^(?<st>.+?)\s+(?<cnt>\d+)\s*$')
      if ($pm.Success) { $st = $pm.Groups['st'].Value.Trim(); $stateOrder += $st; $cnts[$st] = [int]$pm.Groups['cnt'].Value }
    }
    $sections += [pscustomobject]@{ Key=$key; N=$N; Cnts=$cnts; States=$stateOrder; Rows=$pendingRows.ToArray() }
    $pendingRows = New-Object System.Collections.ArrayList
    continue
  }
  if ($line -match '^\s*\|') {
    $cells = $line -split '\|' | ForEach-Object { $_.Trim() }
    if ($cells.Count -ge 7) {
      $id = $cells[1].Trim()
      if (($id -match '#') -or ($id -match '^ch\d\d-[a-z0-9-]+$')) {
        $status = $cells[2].Trim()
        $time   = $cells[5].Trim()
        $loc    = $cells[3].Trim()
        [void]$pendingRows.Add([pscustomobject]@{ Id=$id; Status=$status; Time=$time; Loc=$loc })
      }
    }
  }
}

if ($sections.Count -eq 0) {
  Say "[ENV] no closure lines parsed from ledger"
  Say "Summary: faces=0 | fails=0 | ENV"
  exit 2
}
$allStates = $sections[0].States
# open-debt states = positions 1 (partial) and 2 (externalized) in the fixed six-state order
$openStates = @()
if ($allStates.Count -ge 3) { $openStates = @($allStates[1], $allStates[2]) }

function Get-RowState([string]$statusCell) {
  foreach ($st in $allStates) { if ($statusCell.Contains($st)) { return $st } }
  return $null
}
# ledger row lookup by id (only path#name rows)
$rowById = @{}
foreach ($sec in $sections) { foreach ($r in $sec.Rows) { if ($r.Id -match '#') { $rowById[$r.Id] = $r } } }

# index every block by canonical id; local live-debt count per file (sorry>0 or axiom; excludes transitive-Fd-only blocks)
$blockById = @{}
foreach ($b in $allBlocks) { $blockById[$b.Id] = $b }
$localGapCount = @{}
foreach ($b in $allBlocks) {
  if ($b.Sorry -gt 0 -or $b.Kw -eq 'axiom') {
    if (-not $localGapCount.ContainsKey($b.Rel)) { $localGapCount[$b.Rel] = 0 }
    $localGapCount[$b.Rel]++
  }
}
# resolve a transitive-upstream reference ("path.lean#name" or "path.lean:line") to the upstream block
function Resolve-Upstream([string]$ref) {
  if ($ref -match '#') { if ($blockById.ContainsKey($ref)) { return $blockById[$ref] }; return $null }
  $lm = [regex]::Match($ref, '^(?<rel>.+\.lean):(?<ln>\d+)$')
  if ($lm.Success) {
    $rel = $lm.Groups['rel'].Value; $ln = [int]$lm.Groups['ln'].Value
    $best = $null
    foreach ($b in $allBlocks) { if ($b.Rel -eq $rel -and $b.Start -le $ln) { if ($null -eq $best -or $b.Start -gt $best.Start) { $best = $b } } }
    return $best
  }
  return $null
}

# ================================================================ FACE 1 : PAIR
foreach ($g in $gapById) {
  if ($g.Sorry -le 0) { continue }
  if (-not $rowById.ContainsKey($g.Id)) {
    Fail '1-PAIR' ("bare sorry, no ledger row: " + $g.Id)
  } else {
    $r = $rowById[$g.Id]
    $isPending = ($r.Time -notmatch '\d+\s*(h|min|ms|s)\b')
    if ($g.Fd) {
      Info '1-PAIR' ("paired: " + $g.Id)
    } elseif ($isPending) {
      Info '1-PAIR' ("pending(not-attempted): " + $g.Id)
    } else {
      Fail '1-PAIR' ("attempted but no FORM-DEBT marker: " + $g.Id)
    }
  }
}

# ================================================================ FACE 2 : GHOST
foreach ($b in $allBlocks) {
  if (-not ($b.Fd -and $b.Sorry -le 0)) { continue }
  if ($b.TransUp) {
    $up = Resolve-Upstream $b.TransUp
    if ($null -ne $up -and $up.Sorry -gt 0) {
      Info '2-GHOST' ("transitive debt " + $b.Id + " -> " + $up.Id + " (upstream sorry)")
    } else {
      Fail '2-GHOST' ("transitive-upstream dangling/cleared: " + $b.Id + " -> " + $b.TransUp)
    }
  } else {
    Fail '2-GHOST' ("FORM-DEBT without live sorry: " + $b.Id)
  }
}

# ================================================================ FACE 3 : LEDGER bidirectional (transitive-aware)
# A = source local live-debt blocks (sorry/axiom). Transitive-downstream blocks are NOT
#     their own unit: they reconcile against the upstream sorry block (which is in A).
$A = New-Object System.Collections.Generic.HashSet[string]
foreach ($g in $gapById) {
  if ($g.Id -notmatch '#') { continue }
  if ($g.TransUp) { continue }
  [void]$A.Add($g.Id)
}
$B = New-Object System.Collections.Generic.HashSet[string]
foreach ($sec in $sections) {
  foreach ($r in $sec.Rows) {
    if ($r.Id -notmatch '#') { continue }
    $st = Get-RowState $r.Status
    if ($openStates -notcontains $st) { continue }
    $unit = $r.Id
    if ($blockById.ContainsKey($r.Id) -and $blockById[$r.Id].TransUp) {
      $up = Resolve-Upstream $blockById[$r.Id].TransUp
      if ($null -ne $up) { $unit = $up.Id }
    }
    [void]$B.Add($unit)
  }
}
$aMinusB = @($A | Where-Object { -not $B.Contains($_) })
$bMinusA = @($B | Where-Object { -not $A.Contains($_) })
if ($aMinusB.Count -gt 0) { Fail '3-LEDGER' ("source gap not in ledger open-debt (" + $aMinusB.Count + "): " + (($aMinusB | Select-Object -First 8) -join ', ')) }
if ($bMinusA.Count -gt 0) { Fail '3-LEDGER' ("ledger open-debt not in source (" + $bMinusA.Count + "): " + (($bMinusA | Select-Object -First 8) -join ', ')) }
Info '3-LEDGER' ("A(source local gaps,#)=" + $A.Count + " B(ledger open units,#)=" + $B.Count)

# ================================================================ FACE 4 : CLOSURE
foreach ($sec in $sections) {
  $key = $sec.Key
  # skip quizbank / non-engineering sections (they carry no source-file mapping)
  if ($key -notmatch '^(Statements|Chapters|ComplexToolkit|Ch06-statement-only)') { continue }
  # 4a: six-state sum == N
  $sum = 0; foreach ($v in $sec.Cnts.Values) { $sum += [int]$v }
  if ($sum -ne $sec.N) { Fail '4-CLOSURE' ("$key six-state sum=$sum != N=" + $sec.N) }
  # 4b: re-aggregate rows by state == closure counts
  $agg = [ordered]@{}; foreach ($st in $sec.States) { $agg[$st] = 0 }
  foreach ($r in $sec.Rows) { $st = Get-RowState $r.Status; if ($null -ne $st -and $agg.Contains($st)) { $agg[$st]++ } }
  foreach ($st in $sec.States) {
    if ($agg[$st] -ne $sec.Cnts[$st]) { Fail '4-CLOSURE' ("$key row-reaggregate '$st' =$($agg[$st]) != closure $($sec.Cnts[$st])") }
  }
  # 4c: source self-inventory == expected LIVE markers, NOT N.
  #     A row still carries a live sorry/axiom in source iff status = partial(1)/externalized(2),
  #     or failed(3) whose location points at a live file:line. Proven/n-a/deferred contribute 0.
  if ($key -eq 'Ch06-statement-only') {
    $self = $stmtOnlyCount
    if ($self -ne $sec.N) { Fail '4-CLOSURE' ("$key self-inventory=$self != N=" + $sec.N) }
    Info '4-CLOSURE' ("$key N=" + $sec.N + " rows=" + $sec.Rows.Count + " self=" + $self + " (doc-block)")
  } else {
    $f = $key + '.lean'
    if ($localGapCount.ContainsKey($f)) { $self = [int]$localGapCount[$f] } else { $self = 0 }
    $live = 0
    foreach ($r in $sec.Rows) {
      $st = Get-RowState $r.Status
      $unit = $null
      if ($st -eq $sec.States[1] -or $st -eq $sec.States[2]) { $unit = $r.Id }
      elseif ($st -eq $sec.States[3] -and $r.Loc -match '\.lean:\d+\s*$') { $unit = $r.Id }
      else { continue }
      # transitive row reconciles against its upstream block (another section); count it there, not here
      if ($blockById.ContainsKey($r.Id) -and $blockById[$r.Id].TransUp) {
        $up = Resolve-Upstream $blockById[$r.Id].TransUp
        if ($null -ne $up) { $unit = $up.Id }
      }
      $uRel = ($unit -split '#')[0]
      if ($uRel -eq $f) { $live++ }
    }
    if ($self -ne $live) { Fail '4-CLOSURE' ("$key self-inventory(live)=" + $self + " != expectedLive=" + $live) }
    Info '4-CLOSURE' ("$key N=" + $sec.N + " rows=" + $sec.Rows.Count + " self=" + $self + " expectedLive=" + $live)
  }
}

# ================================================================ FACE 5 : LEAK (reference.code block scalars)
if (-not $quizDir) {
  Fail '5-LEAK' 'quiz-bank directory not discovered'
} else {
  $leakPat = '\bsorry\b|\badmit\b|\baxiom\b|FORM-DEBT\[|native_decide|HOLE'
  foreach ($yf in (Get-ChildItem -LiteralPath $quizDir -Filter *.yaml)) {
    $yraw = [IO.File]::ReadAllText($yf.FullName, [Text.UTF8Encoding]::new($false))
    $ylines = $yraw -split "`r?`n"
    for ($i=0; $i -lt $ylines.Length; $i++) {
      $cm = [regex]::Match($ylines[$i], '^(?<ind>\s*)code:\s*\|')
      if ($cm.Success) {
        $indLen = $cm.Groups['ind'].Value.Length
        $j = $i+1; $blob = New-Object System.Text.StringBuilder
        while ($j -lt $ylines.Length) {
          $ln = $ylines[$j]
          if ($ln.Trim() -eq '') { [void]$blob.AppendLine($ln); $j++; continue }
          $lead = ([regex]::Match($ln, '^\s*')).Value.Length
          if ($lead -le $indLen) { break }
          [void]$blob.AppendLine($ln); $j++
        }
        if ([regex]::IsMatch($blob.ToString(), $leakPat)) {
          Fail '5-LEAK' ($yf.Name + ': forbidden token inside reference.code (near yaml line ' + ($i+1) + ')')
        }
      }
    }
  }
}

# ================================================================ FACE 6 : BLOCK
foreach ($f in $unclosedFiles) { Fail '6-BLOCK' ("unterminated block comment: " + $f) }
foreach ($bi in $blockSorryInfo) { Info '6-BLOCK' ("commented-out sorry: " + $bi) }
if (-not $Quiet) { Say '[6-BLOCK] info: block-comment depth verified for all source files' }

# ================================================================ SUMMARY
if ($script:fail -eq 0) {
  Say ("Summary: faces=6 | fails=0 | PASS")
  exit 0
} else {
  Say ("Summary: faces=6 | fails=" + $script:fail + " | FAIL")
  exit 1
}
