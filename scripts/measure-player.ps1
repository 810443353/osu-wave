# Windows. Start playback first. This samples process counters only.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('wave','stable','lazer')] [string]$Client,
  [ValidateRange(1,2147483647)][int]$RootId,
  [switch]$Harness,
  [ValidateRange(10,600)][int]$Seconds=60,
  [ValidateRange(0,120)][int]$Warmup=10,
  [ValidateRange(1,10)][int]$Repeat=1
)
$ErrorActionPreference='Stop'
$cpuCount=[Environment]::ProcessorCount
$exe=if($Client -eq 'wave'){'osu-wave.exe'}else{'osu!.exe'}
if($Harness){
  if(!$RootId -or $Client -ne 'wave'){throw 'Harness requires an explicit osu!wave test process'}
  $exe='electron.exe'
}
$entries=@(Get-CimInstance Win32_Process -Filter "Name='$exe'")
$roots=@($entries | Where-Object {
  $_.ParentProcessId -notin $entries.ProcessId -and (!$RootId -or $_.ProcessId -eq $RootId) -and (
    $Client -eq 'wave' -or ($Client -eq 'lazer') -eq ($_.ExecutablePath -match '\\osulazer\\')
  )
})
if($roots.Count -ne 1){throw "Expected one running $Client instance, found $($roots.Count). Use -RootId if needed."}
$root=$roots[0]
if(!$root.ExecutablePath){throw 'Cannot determine client executable'}
$info=(Get-Item -LiteralPath $root.ExecutablePath).VersionInfo
$version=if($Client -eq 'lazer'){$info.ProductVersion.Split('+')[0]}else{$info.FileVersion}
$base=Join-Path $PSScriptRoot '../dist/measurements'
New-Item -ItemType Directory -Force -Path $base | Out-Null
Start-Sleep -Seconds $Warmup
# Include child processes with other executable names. Reject samples if a
# renderer restarts instead of subtracting its accumulated CPU time.
function Get-PlayerTree {
  $all=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate
  $ids=@($root.ProcessId)
  do {
    # When the benchmark launches this sampler, exclude the sampler's own tree.
    $next=@($all | Where-Object {$_.ProcessId -ne $PID -and $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids -and $_.CreationDate -ge $root.CreationDate} | ForEach-Object {$_.ProcessId})
    $ids+=$next
  } while($next.Count)
  return ($ids | Sort-Object)
}
$ids=@(Get-PlayerTree)
$timer=[Diagnostics.Stopwatch]::StartNew()
function Get-PlayerCounters {
  $rows=@(Get-Process -Id $ids)
  $ms=0.0
  [long]$ram=0
  [long]$private=0
  foreach($p in $rows){
    $ms+=$p.TotalProcessorTime.TotalMilliseconds
    $ram+=$p.WorkingSet64
    $private+=$p.PrivateMemorySize64
  }
  [pscustomobject]@{Time=$timer.Elapsed.TotalMilliseconds;CpuMs=$ms;WorkingMiB=$ram/1MB;PrivateMiB=$private/1MB}
}
function Get-MedianValue($values){
  $ordered=@($values | Sort-Object)
  $mid=[int][Math]::Floor($ordered.Count/2)
  [Math]::Round(($ordered[$mid]+$ordered[$ordered.Count-1-$mid])/2,1)
}
$stamp=Get-Date -Format yyyyMMdd-HHmmss
foreach($round in 1..$Repeat){
  $samples=@()
  $first=$previous=Get-PlayerCounters
  foreach($i in 1..$Seconds){
    Start-Sleep -Milliseconds 1000
    $current=Get-PlayerCounters
    $samples+=[pscustomobject]@{
      Second=$i
      ElapsedMs=[Math]::Round($current.Time-$first.Time,1)
      CpuMs=[Math]::Round($current.CpuMs-$previous.CpuMs,3)
      WorkingMiB=[Math]::Round($current.WorkingMiB,2)
      PrivateMiB=[Math]::Round($current.PrivateMiB,2)
    }
    $previous=$current
  }
  if(Compare-Object $ids @(Get-PlayerTree)){throw 'Process tree changed during measurement. Retry after warm-up.'}
  if((Get-Process -Id $root.ProcessId).StartTime -gt $root.CreationDate.AddSeconds(1)){throw 'Client restarted'}
  $out=Join-Path $base "$Client-$stamp-$round"
  $summary=[pscustomobject]@{
    Client=$Client;Version=$version;Round=$round;Processes=$ids.Count;LogicalCPU=$cpuCount
    DurationSec=[Math]::Round(($current.Time-$first.Time)/1000,2)
    MeanCPU=[Math]::Round(100*($current.CpuMs-$first.CpuMs)/($current.Time-$first.Time)/$cpuCount,3)
    MedianWorkingMiB=Get-MedianValue $samples.WorkingMiB
    MedianPrivateMiB=Get-MedianValue $samples.PrivateMiB
  }
  $samples | Export-Csv -Encoding utf8 -LiteralPath "$out.csv"
  $summary | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath "$out.json"
  $summary | Format-List
}
