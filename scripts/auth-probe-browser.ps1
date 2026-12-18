param([string]$ProfileDirectory, [switch]$SkipListeners, [int]$OwnerPid=0, [switch]$Inventory)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try {
    $known = $true
    $profiles = @()
    $browsers = @()
    $ownedBrowserInventory = @()
    $workspaceProfiles=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../playwright/profiles')).TrimEnd('\')+'\'
    $processes = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" -Property ProcessId,ParentProcessId,Name,CommandLine,CreationDate,HandleCount)
    $liveIds = $null
    foreach ($process in $processes) {
        if ([string]::IsNullOrEmpty($process.CommandLine)) {
            # A CIM snapshot can still include handles from a Chrome process
            # that exited during enumeration. An unreadable live PID always
            # blocks launch, including a PID reused by a different process.
            if ($process.ProcessId -gt 0 -and $null -ne $process.HandleCount) {
                if ($null -eq $liveIds) {
                    $liveIds = @([Diagnostics.Process]::GetProcesses().Id)
                }
                if ($liveIds.Count -gt 0 -and $liveIds -notcontains $process.ProcessId) { continue }
            }
            $known = $false
            continue
        }
        # Extract only profile directories. Never return command lines, URLs,
        # credentials or browser arguments to the caller or its terminal.
        if ($process.CommandLine -match '(?:"--user-data-dir=([^"]+)"|--user-data-dir(?:=|\s+)(?:"([^"]+)"|([^\s"]+)))') {
            $value = if ($Matches[1]) { $Matches[1] } elseif ($Matches[2]) { $Matches[2] } else { $Matches[3] }
            $profiles += $value
            if($Inventory -and $process.CommandLine -notmatch '--type='){
                $absolute=[IO.Path]::GetFullPath($value)
                $kind=if($absolute.StartsWith($workspaceProfiles,[StringComparison]::OrdinalIgnoreCase)){'WORKSPACE_PROFILE'}elseif((Split-Path $value -Leaf) -match '^playwright_chromiumdev_profile-[a-zA-Z0-9]+$'){'TEMP_VERIFIER'}else{$null}
                if($kind){$ownedBrowserInventory+=[pscustomobject]@{pid=$process.ProcessId;parentPid=$process.ParentProcessId;createdAt=$process.CreationDate.ToUniversalTime().ToString('o');profile=$absolute;kind=$kind}}
            }
            if ($ProfileDirectory -and $process.CommandLine -notmatch '--type=' -and
                [IO.Path]::GetFullPath($value).TrimEnd('\') -eq [IO.Path]::GetFullPath($ProfileDirectory).TrimEnd('\')) {
                $ports = @()
                if (-not $SkipListeners) {
                    $ports = @(Get-NetTCPConnection -OwningProcess $process.ProcessId -State Listen -ErrorAction SilentlyContinue |
                        Where-Object LocalAddress -eq '127.0.0.1' | Select-Object -ExpandProperty LocalPort -Unique)
                }
                $browsers += [pscustomobject]@{ pid = $process.ProcessId; createdAt = $process.CreationDate.ToUniversalTime().ToString('o'); ports = $ports }
            }
        }
    }
    $owner=$null
    if($OwnerPid -gt 0){$node=Get-CimInstance Win32_Process -Filter "ProcessId=$OwnerPid";if($node){$owner=[pscustomobject]@{pid=$node.ProcessId;createdAt=$node.CreationDate.ToUniversalTime().ToString('o')}}}
    [pscustomobject]@{ targetKnown=([bool]$ProfileDirectory -and $browsers.Count -eq 1); inventory=$ownedBrowserInventory; owner=$owner; known = $known; profiles = @($profiles | Sort-Object -Unique); browsers = $browsers } | ConvertTo-Json -Compress -Depth 4
} catch {
    [pscustomobject]@{ known = $false; profiles = @() } | ConvertTo-Json -Compress
}
