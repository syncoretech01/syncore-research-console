<#
  Runs the Syncore research Watchlist once via the local app, producing a digest.

  The digest is written server-side to C:\research\.syncore\digests\ and is also
  visible on the app's Watchlist page. This script just triggers the run and logs
  the streamed progress.

  Requires the Syncore app to be running (e.g. `npm run dev` on port 3000).

  Usage:
    powershell -ExecutionPolicy Bypass -File scripts\run-watchlist.ps1
    powershell -ExecutionPolicy Bypass -File scripts\run-watchlist.ps1 -BaseUrl http://localhost:3000
#>
param(
  [string]$BaseUrl = "http://localhost:3000"
)

$ErrorActionPreference = "Stop"
$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$log = Join-Path $logDir "watchlist-$stamp.log"

# Verify the app is reachable before starting.
try {
  Invoke-WebRequest -UseBasicParsing "$BaseUrl/api/watchlist" -TimeoutSec 10 | Out-Null
} catch {
  $msg = "[$(Get-Date)] Syncore app not reachable at $BaseUrl. Start it (npm run dev) before running the watchlist."
  $msg | Tee-Object -FilePath $log
  exit 1
}

"[$(Get-Date)] Running watchlist via $BaseUrl ..." | Tee-Object -FilePath $log
# Stream the SSE run to the log (the digest is written server-side regardless).
& curl.exe -sN -X POST "$BaseUrl/api/watchlist/run" | Tee-Object -FilePath $log -Append
"[$(Get-Date)] Done. Digest saved under C:\research\.syncore\digests\ (also on the Watchlist page)." | Tee-Object -FilePath $log -Append
