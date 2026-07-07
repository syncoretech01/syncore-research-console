<#
  Registers a Windows Scheduled Task that runs the Syncore research Watchlist
  every day at a set time. The task runs scripts\run-watchlist.ps1, which
  requires the Syncore app to be running at that time (it's a local tool — keep
  `npm run dev` running, or start the app before the scheduled time).

  Run this ONCE to set up the schedule:
    powershell -ExecutionPolicy Bypass -File scripts\register-nightly-task.ps1
    powershell -ExecutionPolicy Bypass -File scripts\register-nightly-task.ps1 -Time 06:30

  Remove it later with:
    Unregister-ScheduledTask -TaskName SyncoreWatchlistNightly -Confirm:$false
#>
param(
  [string]$Time = "07:00",
  [string]$TaskName = "SyncoreWatchlistNightly"
)

$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "run-watchlist.ps1"

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "Nightly Syncore research watchlist digest" -Force | Out-Null

Write-Host "Registered scheduled task '$TaskName' to run daily at $Time."
Write-Host "It runs scripts\run-watchlist.ps1 and requires the Syncore app to be running at that time."
Write-Host "Remove it with: Unregister-ScheduledTask -TaskName $TaskName -Confirm:`$false"
