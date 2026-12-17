# Windows / PowerShell 7. Called by bench.cjs --resident.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][int]$RootId,
  [Parameter(Mandatory)][int]$PlayerId,
  [Parameter(Mandatory)][int]$PillId
)
$ErrorActionPreference='Stop'
$root=Get-CimInstance Win32_Process -Filter "ProcessId=$RootId AND Name='electron.exe'"
if(!$root){throw 'Expected the isolated Electron runner'}
function Get-PlayerIds {
  $all=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate
  $ids=@($RootId)
  do {
    $next=@($all | Where-Object {
      $_.ProcessId -ne $PID -and $_.ParentProcessId -in $ids -and
      $_.ProcessId -notin $ids -and $_.CreationDate -ge $root.CreationDate
    } | ForEach-Object {$_.ProcessId})
    $ids+=$next
  } while($next.Count)
  $ids | Sort-Object
}
$tree=@(Get-PlayerIds)
$gpu=@(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -Property ProcessId,CommandLine |
  Where-Object {$_.ProcessId -in $tree -and $_.CommandLine -match '--type=gpu-process'})
if($PlayerId -notin $tree -or ($PillId -and $PillId -notin $tree)){throw 'Missing renderer'}
$samples=foreach($i in 1..8){
  Start-Sleep -Milliseconds 1000
  $perf=@(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property IDProcess,WorkingSetPrivate |
    Where-Object {$_.IDProcess -in $tree})
  if($perf.Count -ne $tree.Count -or (Compare-Object $tree $perf.IDProcess)){throw 'Incomplete counters'}
  $resident=@{}
  foreach($p in $perf){$resident[[int]$p.IDProcess]=[math]::Round($p.WorkingSetPrivate/1MB,2)}
  $commit=(Get-Process -Id $tree | Measure-Object -Property PrivateMemorySize64 -Sum).Sum
  [pscustomobject]@{
    Sample=$i
    Processes=$tree.Count
    PrivateCommitMiB=[math]::Round($commit/1MB,2)
    PrivateResidentMiB=[math]::Round(($perf | Measure-Object -Property WorkingSetPrivate -Sum).Sum/1MB,2)
    MainMiB=$resident[$RootId]
    GpuProcessMiB=if($gpu.Count -eq 1){$resident[[int]$gpu[0].ProcessId]}else{$null}
    PlayerMiB=$resident[$PlayerId]
    CapsuleMiB=if($PillId){$resident[$PillId]}else{0}
  }
}
if(Compare-Object $tree @(Get-PlayerIds)){throw 'Process tree changed'}
$samples | ConvertTo-Json -Compress
