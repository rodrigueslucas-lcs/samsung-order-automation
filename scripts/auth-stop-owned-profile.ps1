param([Parameter(Mandatory=$true)][string]$ProfileDirectory,[Parameter(Mandatory=$true)][int]$ExpectedPid,[Parameter(Mandatory=$true)][string]$ExpectedCreation)
$ErrorActionPreference='Stop'
try {
    $folder=[IO.Path]::GetFullPath($ProfileDirectory).TrimEnd('\')
    $allowed=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../playwright/profiles')).TrimEnd('\')+'\'
    $native=$folder.StartsWith($allowed,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path $folder -Leaf) -match '^s[12]-(mx|pe|co|cl)-(qa|second)$'
    $temporary=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
    $verifier=$folder.StartsWith($temporary,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path $folder -Leaf) -match '^playwright_chromiumdev_profile-[a-zA-Z0-9]+$'
    if (-not ($native -or $verifier)) { throw 'Unapproved profile' }
    $root=Get-CimInstance Win32_Process -Filter "ProcessId=$ExpectedPid"
    if (-not $root) { [pscustomobject]@{closed=$true} | ConvertTo-Json -Compress; exit }
    if ($root.Name -notin @('chrome.exe','msedge.exe') -or $root.CommandLine -match '--type=' -or $root.CreationDate.ToUniversalTime().ToString('o') -ne $ExpectedCreation) { throw 'Owner changed' }
    if ($root.CommandLine -notmatch '(?:"--user-data-dir=([^"]+)"|--user-data-dir(?:=|\s+)(?:"([^"]+)"|([^\s"]+)))') { throw 'Profile unknown' }
    $value=if($Matches[1]){$Matches[1]}elseif($Matches[2]){$Matches[2]}else{$Matches[3]}
    if ([IO.Path]::GetFullPath($value).TrimEnd('\') -ne $folder) { throw 'Profile changed' }
    # Only the revalidated root and Chrome descendants from this snapshot.
    $all=@(Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'")
    $tree=@($root);$parents=@($ExpectedPid)
    $seen=New-Object 'System.Collections.Generic.HashSet[int]';[void]$seen.Add($ExpectedPid)
    $birth=@{};$birth[$ExpectedPid]=$root.CreationDate
    while($parents.Count){
      $next=@($all | Where-Object {$_.ParentProcessId -in $parents -and -not $seen.Contains([int]$_.ProcessId) -and $_.CreationDate -ge $birth[[int]$_.ParentProcessId]})
      foreach($item in $next){[void]$seen.Add([int]$item.ProcessId);$birth[[int]$item.ProcessId]=$item.CreationDate}
      $tree+=$next;$parents=@($next | Select-Object -ExpandProperty ProcessId)
    }
    foreach($item in $tree){
      $fresh=Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
      if($fresh -and $fresh.StartTime.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fff') -eq $item.CreationDate.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fff')){Stop-Process -InputObject $fresh -ErrorAction Stop}
    }
    $remaining=@($tree | Where-Object {$p=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; $p -and $p.StartTime.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fff') -eq $_.CreationDate.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fff')})
    [pscustomobject]@{closed=($remaining.Count -eq 0)} | ConvertTo-Json -Compress
} catch { [pscustomobject]@{closed=$false} | ConvertTo-Json -Compress; exit 1 }
