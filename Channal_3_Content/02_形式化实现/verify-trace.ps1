# verify-trace.ps1 - Channel 3 / Channel 4 five-dimension bridge check (v2, 2026-10-07)
#
# Dimensions:
#   (1) Naming   : every step id referenced by qmd / lean / teaching-design / chapter-plan must be registered in proof-ir
#   (2) Coverage : every formal step-level id (not role:substep) must appear in the teaching-design body
#                  AND in the chapter anchor carrier (旧格式：qmd；单元制：章节任务清单 chapter-tasks）
#   (3) Structure: report qmd section count vs teaching-design card count (manual cross-check)
#   (4) Entries  : report proof-ir theorem-entry count vs teaching-design card count (manual cross-check)
#   (5) Terms/readiness: legacy exit_check key 'criterion' residue + A/B/C layer-name mixing
#
# 两种正文章节格式：
#   旧格式（Ch00–Ch06）：章级 qmd 承担教材锚点，覆盖维度查 qmd。
#   单元制（Ch07 起）  ：教材正文为 _units/<ch>/<unitId>.qmd，绑定关系登记在单元索引的 entryRefs 中；
#                        覆盖维度改由「教学设计 + 章节任务清单」承担，qmd 维度不适用。
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File verify-trace.ps1 [-Root <project root>]
param([string]$Root = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
$ErrorActionPreference = 'Stop'
$ids = @('00', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', 'appB')
$script:fail = 0
$totalOrphanQ = 0; $totalOrphanT = 0; $totalUndef = 0
foreach ($n in $ids) {
  # 章节键：数字章为 chNN；附录章（appB）直接用其键名
  $key = if ($n -match '^\d+$') { 'ch' + $n } else { $n }
  $base = if ($n -match '^\d+$') { 'Ch' + $n } else { $n }
  $pat = [regex]::Escape($key) + '-[a-z]+(?:-[a-z]+)*-\d+[a-z]?'
  $c3 = Get-ChildItem -LiteralPath (Join-Path $Root 'Channal_3_Content') -Directory
  $d01 = ($c3 | Where-Object { $_.Name -like '01_*' } | Select-Object -First 1).FullName
  $d02 = ($c3 | Where-Object { $_.Name -like '02_*' } | Select-Object -First 1).FullName
  $d03 = ($c3 | Where-Object { $_.Name -like '03_*' } | Select-Object -First 1).FullName
  $d41 = (Get-ChildItem -LiteralPath (Join-Path $Root 'Channal_4_Teaching') -Directory | Where-Object { $_.Name -like '01_*' } | Select-Object -First 1).FullName
  $qmd  = (Get-ChildItem -LiteralPath $d01 -Filter ($base + "_*.qmd") | Select-Object -First 1).FullName
  $yaml = Join-Path (Join-Path $d03 'proof-ir') ($base + ".yaml")
  $lean = Join-Path (Join-Path $d02 'Chapters') ($base + ".lean")
  $td   = (Get-ChildItem -LiteralPath $d41 -Filter ($base + "_*.md") | Select-Object -First 1).FullName
  $plan = Join-Path (Join-Path $d03 'chapter-tasks') ($key + ".yaml")
  # 单元制章节：教材锚点由「单元 entryRefs」承担，覆盖维度改由「教学设计 + 章节任务清单」承担
  $isUnitFormat = (-not $qmd) -and (Test-Path $plan)

  $yraw = Get-Content $yaml -Raw -Encoding UTF8
  $sub = @([regex]::Matches($yraw, '- id:\s*(' + [regex]::Escape($key) + '-\S+)\s*\r?\n\s*role:\s*substep', 'IgnoreCase') | ForEach-Object { $_.Groups[1].Value }) | Sort-Object -Unique
  $y = @([regex]::Matches($yraw, $pat, 'IgnoreCase') | ForEach-Object { $_.Value }) | Sort-Object -Unique
  $formal = @($y | Where-Object { $sub -notcontains $_ })
  $l = @()
  if (Test-Path $lean) { $l = @(Select-String -Path $lean -Pattern $pat -AllMatches | ForEach-Object { $_.Matches.Value }) | Sort-Object -Unique }
  $tdraw = Get-Content $td -Raw -Encoding UTF8
  $head = ($tdraw -split '(?m)^## 6')[0]
  $t = @([regex]::Matches($head, $pat, 'IgnoreCase') | ForEach-Object { $_.Value }) | Sort-Object -Unique

  if ($isUnitFormat) {
    # 单元制分支：qmd 维度不适用（教材正文为单元制，绑定关系登记在单元索引的 entryRefs 中）
    $praw = Get-Content $plan -Raw -Encoding UTF8
    $p = @([regex]::Matches($praw, $pat, 'IgnoreCase') | ForEach-Object { $_.Value }) | Sort-Object -Unique
    Write-Output ("Ch$n  [单元制] yaml_steps=" + $y.Count + " substep=" + $sub.Count + " formal=" + $formal.Count + " | lean=" + $l.Count + " td=" + $t.Count + " plan=" + $p.Count)
    $undef = @(($l + $t + $p) | Where-Object { $y -notcontains $_ } | Sort-Object -Unique)
    if ($undef.Count -gt 0) { $script:fail++; $totalUndef += $undef.Count; Write-Output ("  [1-naming] unregistered refs: " + ($undef -join ', ')) }
    $ot = @($formal | Where-Object { $t -notcontains $_ })
    $op = @($formal | Where-Object { $p -notcontains $_ })
    if ($ot.Count -gt 0) { $script:fail++; $totalOrphanT += $ot.Count; Write-Output ("  [2-coverage] td missing anchor: " + ($ot -join ', ')) }
    if ($op.Count -gt 0) { $script:fail++; $totalOrphanQ += $op.Count; Write-Output ("  [2-coverage] plan missing anchor: " + ($op -join ', ')) }
    $yThm = @([regex]::Matches($yraw, '(?m)^\s{2}- id:\s*(' + [regex]::Escape($key) + '-\S+)', 'IgnoreCase')).Count
    Write-Output ("      [3/4] td_cards=" + @([regex]::Matches($tdraw, '(?m)^###\s*2\.\d+')).Count + " | proofir_entries=" + $yThm)
    $crit = @(Select-String -Path $yaml -Pattern '^\s*criterion:').Count
    if ($crit -gt 0) { $script:fail++; Write-Output ("  [5-terms] legacy exit_check key 'criterion': $crit") }
    $abc = @([regex]::Matches($head, 'entry_layer:\s*[ABC]\b')).Count
    if ($abc -gt 0) { Write-Output ("  [5-terms] suspected A/B/C layer name: $abc") }
    continue
  }

  $q = @(Select-String -Path $qmd  -Pattern $pat -AllMatches | ForEach-Object { $_.Matches.Value }) | Sort-Object -Unique
  Write-Output ("Ch$n  yaml_steps=" + $y.Count + " substep=" + $sub.Count + " formal=" + $formal.Count + " | qmd=" + $q.Count + " lean=" + $l.Count + " td=" + $t.Count)

  $undef = @(($q + $l + $t) | Where-Object { $y -notcontains $_ } | Sort-Object -Unique)
  if ($undef.Count -gt 0) { $script:fail++; $totalUndef += $undef.Count; Write-Output ("  [1-naming] unregistered refs: " + ($undef -join ', ')) }

  $oq = @($formal | Where-Object { $q -notcontains $_ })
  $ot = @($formal | Where-Object { $t -notcontains $_ })
  if ($oq.Count -gt 0) { $script:fail++; $totalOrphanQ += $oq.Count; Write-Output ("  [2-coverage] qmd missing anchor: " + ($oq -join ', ')) }
  if ($ot.Count -gt 0) { $script:fail++; $totalOrphanT += $ot.Count; Write-Output ("  [2-coverage] td missing anchor: " + ($ot -join ', ')) }

  $qSec = @([regex]::Matches((Get-Content $qmd -Raw -Encoding UTF8), '(?m)^###\s')).Count
  $tdCard = @([regex]::Matches($tdraw, '(?m)^###\s*2\.\d+')).Count
  $yThm = @([regex]::Matches($yraw, '(?m)^\s{2}- id:\s*(ch\d\d-\S+)', 'IgnoreCase')).Count
  Write-Output ("      [3/4] qmd_sections=" + $qSec + " | td_cards=" + $tdCard + " | proofir_entries=" + $yThm)

  $crit = @(Select-String -Path $yaml -Pattern '^\s*criterion:').Count
  if ($crit -gt 0) { $script:fail++; Write-Output ("  [5-terms] legacy exit_check key 'criterion': $crit") }
  $abc = @([regex]::Matches($head, 'entry_layer:\s*[ABC]\b')).Count
  if ($abc -gt 0) { Write-Output ("  [5-terms] suspected A/B/C layer name: $abc") }
}
Write-Output ('---- Summary: undefined_refs=' + $totalUndef + ' qmd_orphans=' + $totalOrphanQ + ' td_orphans=' + $totalOrphanT + ' ----')
if ($script:fail -eq 0) {
  Write-Output 'ALL PASS - five-dimension bridge consistent (dims 1-2 pass; 3-4 counts for manual review; 5 no legacy keys).'
} else {
  Write-Output ("FAIL - $($script:fail) diff group(s); fix or register exemptions.")
  exit 1
}
