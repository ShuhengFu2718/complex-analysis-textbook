# test-desktop-update.ps1 -- desktop updater failure-injection acceptance (synthetic install tree + node stub backend)
#
# Scenarios:
#   T1 detect-only            : report conclusion, change nothing
#   T2 happy update 1.6->1.7  : overlay app layer; user-data/.lake/runtime preserved; evil payload skipped
#   T3 corrupt package        : E_PACKAGE_HASH_MISMATCH, install untouched, no backup
#   T4 selfcheck fail->rollback: chapters mismatch, auto-restore 1.6, user-data intact
#   T5 idempotent re-run 1.7  : repeat=true, success, still 1.7
#   T6 runtimeChanged         : runtime package applied only when declared
#
# Usage: powershell -File tools\update\test-desktop-update.ps1 [-KeepArtifacts]
param([switch]$KeepArtifacts)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$tool       = Join-Path $PSScriptRoot 'desktop-update.ps1'
$checksums  = Join-Path $PSScriptRoot 'checksums.ps1'
$repoRoot   = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$work       = Join-Path $repoRoot 'tmp\desktop-update-test'
$install    = Join-Path $work 'CourseApp'

$pass = 0; $fail = 0
function Check {
    param([string]$Name, [bool]$Cond, [string]$Extra = '')
    if ($Cond) { $script:pass++; Write-Host ('  PASS ' + $Name + $(if ($Extra) { ' - ' + $Extra } else { '' })) }
    else { $script:fail++; Write-Host ('  FAIL ' + $Name + $(if ($Extra) { ' - ' + $Extra } else { '' })) }
}

function Get-Sha256 { param([string]$Path) $s=[System.Security.Cryptography.SHA256]::Create(); $st=[System.IO.File]::OpenRead($Path); try{$b=$s.ComputeHash($st)}finally{$st.Dispose();$s.Dispose()}; return ([System.BitConverter]::ToString($b) -replace '-','').ToLowerInvariant() }
function Snap-Dir { param([string]$Root) $m=@{}; if(-not(Test-Path -LiteralPath $Root)){return $m}; foreach($f in Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction SilentlyContinue){ $m[$f.FullName]=$null; $m[$f.FullName]=(Get-Sha256 -Path $f.FullName) }; return $m }
function Read-Json { param([string]$Path) return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json) }
function Write-Utf8NoBom { param([string]$Path,[string]$Text) $d=Split-Path $Path -Parent; if(-not(Test-Path -LiteralPath $d)){New-Item -ItemType Directory -Force -Path $d|Out-Null}; [System.IO.File]::WriteAllText($Path,$Text,(New-Object System.Text.UTF8Encoding $false)) }

$STUB = @'
const http=require('http'),fs=require('fs'),path=require('path');
const dir=__dirname;
const ed=JSON.parse(fs.readFileSync(path.join(dir,'edition.json'),'utf8'));
let ch=7; try{ch=JSON.parse(fs.readFileSync(path.join(dir,'chapters.json'),'utf8')).chapters}catch(e){}
const port=parseInt(process.env.PORT||'5175',10);
const seg=[{chapters:Array.from({length:ch},(_,i)=>({chapterKey:'c'+i}))}];
http.createServer((req,res)=>{
  const send=(o)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
  if(req.url.indexOf('/api/health')===0)return send({ok:true});
  if(req.url.indexOf('/api/edition')===0)return send(ed);
  if(req.url.indexOf('/api/view/outline')===0)return send({segments:seg});
  res.writeHead(404);res.end('nope');
}).listen(port,()=>console.log('stub listening '+port));
'@

function New-InstallTree {
    param([string]$Root,[string]$Ver,[int]$Chapters)
    if (Test-Path -LiteralPath $Root) { Remove-Item -LiteralPath $Root -Recurse -Force }
    $srv = Join-Path $Root 'payload\webapp\server'
    New-Item -ItemType Directory -Force -Path $srv | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $Root 'payload\webapp\web\dist') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $Root 'payload\Channal_3_Content\02_形式化实现\.lake') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $Root 'payload\user-data') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $Root 'payload\logs') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $Root 'runtime\lean') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $Root 'docs') | Out-Null
    Write-Utf8NoBom (Join-Path $Root 'CourseApp.exe') ("OLD-SHELL-" + $Ver)
    Write-Utf8NoBom (Join-Path $Root 'version') '44.7.2'
    Write-Utf8NoBom (Join-Path $Root 'payload\webapp\server\index.js') $STUB
    Write-Utf8NoBom (Join-Path $srv 'edition.json') (@{ edition='local'; identity='local-file'; dataManagement=$true; about=@{ version=$Ver } } | ConvertTo-Json -Depth 5)
    Write-Utf8NoBom (Join-Path $srv 'chapters.json') (@{ chapters=$Chapters } | ConvertTo-Json)
    Write-Utf8NoBom (Join-Path $Root 'payload\webapp\web\dist\index.html') ('<html>OLD-' + $Ver + '</html>')
    Write-Utf8NoBom (Join-Path $Root 'payload\Channal_3_Content\02_形式化实现\.lake\build.o') 'LAKE-CACHE-DO-NOT-TOUCH'
    Write-Utf8NoBom (Join-Path $Root 'payload\user-data\learner-1.json') ('{"progress":{"t-aaaa":true},"note":"keep-me-' + $Ver + '"}')
    Write-Utf8NoBom (Join-Path $Root 'payload\logs\run.log') 'OLDLOG'
    Write-Utf8NoBom (Join-Path $Root 'runtime\lean\marker.txt') 'OLD-LEAN-RUNTIME'
    Write-Utf8NoBom (Join-Path $Root 'docs\readme.md') ('OLD-DOC-' + $Ver)
}

function New-SourcePackage {
    param([string]$SrcRoot,[string]$Ver,[int]$Chapters,[int]$ExpectChapters,[switch]$WithEvil,[switch]$RuntimeChanged)
    if (Test-Path -LiteralPath $SrcRoot) { Remove-Item -LiteralPath $SrcRoot -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $SrcRoot | Out-Null
    $stage = Join-Path $SrcRoot 'stage'
    $srv = Join-Path $stage 'payload\webapp\server'
    New-Item -ItemType Directory -Force -Path $srv | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $stage 'payload\webapp\web\dist') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $stage 'payload\Channal_3_Content\01_教材正文') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $stage 'docs') | Out-Null
    # NOTE: .lake must NOT be packed (checksums.ps1 forbids cache paths); cache-preservation is asserted via the install tree fingerprint.
    Write-Utf8NoBom (Join-Path $stage 'CourseApp.exe') ('NEW-SHELL-' + $Ver)
    Write-Utf8NoBom (Join-Path $stage 'version') '44.7.3'
    Write-Utf8NoBom (Join-Path $srv 'index.js') $STUB
    Write-Utf8NoBom (Join-Path $srv 'edition.json') (@{ edition='local'; identity='local-file'; dataManagement=$true; about=@{ version=$Ver } } | ConvertTo-Json -Depth 5)
    Write-Utf8NoBom (Join-Path $srv 'chapters.json') (@{ chapters=$Chapters } | ConvertTo-Json)
    Write-Utf8NoBom (Join-Path $stage 'payload\webapp\web\dist\index.html') ('<html>NEW-' + $Ver + '</html>')
    Write-Utf8NoBom (Join-Path $stage 'payload\Channal_3_Content\01_教材正文\ch00.md') ('CONTENT-' + $Ver)
    Write-Utf8NoBom (Join-Path $stage 'docs\readme.md') ('NEW-DOC-' + $Ver)
    if ($WithEvil) {
        New-Item -ItemType Directory -Force -Path (Join-Path $stage 'payload\user-data') | Out-Null
        Write-Utf8NoBom (Join-Path $stage 'payload\user-data\evil.txt') 'SHOULD-NOT-BE-WRITTEN'
    }
    $zip = Join-Path $SrcRoot ('CourseApp-app-v' + $Ver + '.zip')
    [System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
    $man = Join-Path $SrcRoot ('CourseApp-app-v' + $Ver + '.checksums.sha256')
    # suppress child stdout: checksums.ps1 Write-Host would otherwise pollute this function's return value ($SrcRoot)
    & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Generate -Target $zip -Manifest $man | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'fixture manifest generation failed' }
    Write-Utf8NoBom (Join-Path $SrcRoot ('v' + $Ver + '-notes.md')) ("## 本次新增`n- x`n## 本次修复`n- y`n## 判卷准备状态`n- ok`n## 更新步骤`n- run`n")
    Write-Utf8NoBom (Join-Path $SrcRoot ('CourseApp-v' + $Ver + '.release.json')) (@{ version=$Ver; runtimeChanged=[bool]$RuntimeChanged; chapters=$ExpectChapters } | ConvertTo-Json)

    if ($RuntimeChanged) {
        $rst = Join-Path $SrcRoot 'rtstage'
        New-Item -ItemType Directory -Force -Path (Join-Path $rst 'runtime\git') | Out-Null
        Write-Utf8NoBom (Join-Path $rst 'runtime\git\marker.txt') ('NEW-GIT-RUNTIME-' + $Ver)
        $rzip = Join-Path $SrcRoot ('CourseApp-runtime-v' + $Ver + '.zip')
        [System.IO.Compression.ZipFile]::CreateFromDirectory($rst, $rzip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
        $rman = Join-Path $SrcRoot ('CourseApp-runtime-v' + $Ver + '.checksums.sha256')
        & powershell -NoProfile -ExecutionPolicy Bypass -File $checksums -Action Generate -Target $rzip -Manifest $rman | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'runtime manifest generation failed' }
        Remove-Item -LiteralPath $rst -Recurse -Force
    }
    Remove-Item -LiteralPath $stage -Recurse -Force
    # comma-wrap keeps a single string as-is and prevents any stray pipeline items from being merged
    return [string]$SrcRoot
}

function Invoke-Tool {
    param([string]$Src,[string]$Inst,[string[]]$Extra)
    $outFile = Join-Path $work ('tool.out.' + [Guid]::NewGuid().ToString('N').Substring(0,6) + '.log')
    $args = @('-NoProfile','-ExecutionPolicy','Bypass','-File',$tool,'-Source',$Src,'-InstallDir',$Inst) + $Extra
    # child may write to stderr on expected-failure scenarios; do not let native stderr abort the harness
    $prevEA = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $merged = (& powershell @args 2>&1 | Out-String)
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prevEA
    Write-Utf8NoBom $outFile $merged
    return [pscustomobject]@{ Code = $code; Out = $merged; OutFile = $outFile }
}

if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Force -Path $work | Out-Null

try {
    # ---------- T1 detect ----------
    Write-Host 'T1 detect-only'
    New-InstallTree -Root $install -Ver '1.6.0' -Chapters 7
    $src1 = New-SourcePackage -SrcRoot (Join-Path $work 'source-happy') -Ver '1.7.0' -Chapters 8 -ExpectChapters 8 -WithEvil
    $r = Invoke-Tool -Src $src1 -Inst $install -Extra @('-Detect')
    Check 'T1 exit 0' ($r.Code -eq 0) ('code=' + $r.Code)
    Check 'T1 reports current 1.6.0' ($r.Out -match '1\.6\.0')
    Check 'T1 reports found 1.7.0' ($r.Out -match '1\.7\.0')
    Check 'T1 did not touch edition.json' (((Read-Json (Join-Path $install 'payload\webapp\server\edition.json')).about.version) -eq '1.6.0')

    # ---------- T3 corrupt package (against fresh 1.6) ----------
    Write-Host 'T3 corrupt package'
    $srcBad = Join-Path $work 'source-bad'
    if (Test-Path -LiteralPath $srcBad) { Remove-Item -LiteralPath $srcBad -Recurse -Force }
    Copy-Item -LiteralPath $src1 -Destination $srcBad -Recurse
    $badZip = Join-Path $srcBad 'CourseApp-app-v1.7.0.zip'
    $fs = [System.IO.File]::OpenWrite($badZip); $fs.Seek(0,[System.IO.SeekOrigin]::End) | Out-Null; $fs.WriteByte(0xFF); $fs.Close()
    $r = Invoke-Tool -Src $srcBad -Inst $install -Extra @('-SkipSelfCheck')
    Check 'T3 non-zero exit' ($r.Code -ne 0) ('code=' + $r.Code)
    Check 'T3 E_PACKAGE_HASH_MISMATCH' ($r.Out -match 'E_PACKAGE_HASH_MISMATCH')
    Check 'T3 install still 1.6.0' (((Read-Json (Join-Path $install 'payload\webapp\server\edition.json')).about.version) -eq '1.6.0')
    Check 'T3 no backup created' (-not (Test-Path -LiteralPath ($install + '.prev')))

    # ---------- T2 happy update ----------
    Write-Host 'T2 happy 1.6 -> 1.7'
    $udBefore = Snap-Dir (Join-Path $install 'payload\user-data')
    $lakeBefore = (Get-Sha256 -Path (Join-Path $install 'payload\Channal_3_Content\02_形式化实现\.lake\build.o'))
    $rtBefore = (Get-Sha256 -Path (Join-Path $install 'runtime\lean\marker.txt'))
    $r = Invoke-Tool -Src $src1 -Inst $install -Extra @()
    Check 'T2 exit 0' ($r.Code -eq 0) ('code=' + $r.Code)
    $lastRec = (Get-Content -LiteralPath (Join-Path $install '.update-state\update-log.jsonl') -Encoding UTF8 | Select-Object -Last 1 | ConvertFrom-Json)
    Check 'T2 update-log result success' ($lastRec.result -eq 'success')
    Check 'T2 edition now 1.7.0' (((Read-Json (Join-Path $install 'payload\webapp\server\edition.json')).about.version) -eq '1.7.0')
    Check 'T2 app shell updated' ((Get-Content -LiteralPath (Join-Path $install 'CourseApp.exe') -Raw) -eq 'NEW-SHELL-1.7.0')
    Check 'T2 web dist updated' ((Get-Content -LiteralPath (Join-Path $install 'payload\webapp\web\dist\index.html') -Raw) -match 'NEW-1.7.0')
    Check 'T2 content updated' (Test-Path -LiteralPath (Join-Path $install 'payload\Channal_3_Content\01_教材正文\ch00.md'))
    # protected: user-data unchanged byte-for-byte, evil skipped
    $udAfter = Snap-Dir (Join-Path $install 'payload\user-data')
    $udDiff = @(); foreach($k in $udBefore.Keys){ if(-not $udAfter.ContainsKey($k) -or $udBefore[$k] -ne $udAfter[$k]){ $udDiff += $k } }
    Check 'T2 user-data byte-identical' ($udDiff.Count -eq 0) ($udDiff -join ';')
    Check 'T2 evil.txt NOT written' (-not (Test-Path -LiteralPath (Join-Path $install 'payload\user-data\evil.txt')))
    Check 'T2 .lake NOT overwritten' ((Get-Sha256 -Path (Join-Path $install 'payload\Channal_3_Content\02_形式化实现\.lake\build.o')) -eq $lakeBefore)
    Check 'T2 runtime NOT overwritten' ((Get-Sha256 -Path (Join-Path $install 'runtime\lean\marker.txt')) -eq $rtBefore)
    Check 'T2 journal committed' ((Test-Path -LiteralPath (Join-Path $install '.update-state\journal.json')) -and ((Read-Json (Join-Path $install '.update-state\journal.json')).phase -eq 'committed'))
    Check 'T2 update-log written' (Test-Path -LiteralPath (Join-Path $install '.update-state\update-log.jsonl'))

    # ---------- T5 idempotent re-run 1.7 ----------
    Write-Host 'T5 idempotent 1.7 -> 1.7'
    $udBefore = Snap-Dir (Join-Path $install 'payload\user-data')
    $r = Invoke-Tool -Src $src1 -Inst $install -Extra @()
    Check 'T5 exit 0' ($r.Code -eq 0) ('code=' + $r.Code)
    Check 'T5 still 1.7.0' (((Read-Json (Join-Path $install 'payload\webapp\server\edition.json')).about.version) -eq '1.7.0')
    $udAfter = Snap-Dir (Join-Path $install 'payload\user-data')
    $udDiff=@(); foreach($k in $udBefore.Keys){ if(-not $udAfter.ContainsKey($k) -or $udBefore[$k] -ne $udAfter[$k]){ $udDiff += $k } }
    Check 'T5 user-data unchanged' ($udDiff.Count -eq 0)

    # ---------- T4 selfcheck fail -> rollback ----------
    Write-Host 'T4 selfcheck fail -> rollback'
    New-InstallTree -Root $install -Ver '1.6.0' -Chapters 7
    $udBefore = Snap-Dir (Join-Path $install 'payload\user-data')
    # package has real chapters=8 but descriptor claims 99 -> outline assertion fails -> rollback
    $srcRb = New-SourcePackage -SrcRoot (Join-Path $work 'source-rollback') -Ver '1.7.0' -Chapters 8 -ExpectChapters 99
    $r = Invoke-Tool -Src $srcRb -Inst $install -Extra @()
    Check 'T4 non-zero exit' ($r.Code -ne 0) ('code=' + $r.Code)
    Check 'T4 journal rolled-back' (((Read-Json (Join-Path $install '.update-state\journal.json')).phase) -eq 'rolled-back')
    Check 'T4 edition restored 1.6.0' (((Read-Json (Join-Path $install 'payload\webapp\server\edition.json')).about.version) -eq '1.6.0')
    Check 'T4 app shell restored' ((Get-Content -LiteralPath (Join-Path $install 'CourseApp.exe') -Raw) -match 'OLD-SHELL-1.6.0')
    $udAfter = Snap-Dir (Join-Path $install 'payload\user-data')
    $udDiff=@(); foreach($k in $udBefore.Keys){ if(-not $udAfter.ContainsKey($k) -or $udBefore[$k] -ne $udAfter[$k]){ $udDiff += $k } }
    Check 'T4 user-data intact after rollback' ($udDiff.Count -eq 0)

    # ---------- T6 runtimeChanged ----------
    Write-Host 'T6 runtimeChanged'
    New-InstallTree -Root $install -Ver '1.6.0' -Chapters 7
    $srcRt = New-SourcePackage -SrcRoot (Join-Path $work 'source-runtime') -Ver '1.7.0' -Chapters 8 -ExpectChapters 8 -RuntimeChanged
    $r = Invoke-Tool -Src $srcRt -Inst $install -Extra @()
    Check 'T6 exit 0' ($r.Code -eq 0) ('code=' + $r.Code)
    Check 'T6 runtime git applied' (Test-Path -LiteralPath (Join-Path $install 'runtime\git\marker.txt'))
    Check 'T6 runtime lean kept' ((Get-Content -LiteralPath (Join-Path $install 'runtime\lean\marker.txt') -Raw) -eq 'OLD-LEAN-RUNTIME')
} finally {
    if ($KeepArtifacts) { Write-Host ('artifacts kept at: ' + $work) }
    else { try { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue } catch {} }
}

Write-Host ''
Write-Host ('[desktop-update-test] PASS ' + $pass + ' / FAIL ' + $fail)
if ($fail -gt 0) { exit 1 }
exit 0
