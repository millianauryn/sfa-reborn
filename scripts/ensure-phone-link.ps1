<#
.SYNOPSIS
  Keeps the phone <-> backend USB link (adb reverse) alive.

.DESCRIPTION
  The release APK talks to http://localhost:3004 via `adb reverse`.
  The reverse entry disappears whenever the adb daemon restarts, the USB
  cable is unplugged, or the phone/machine reboots — which surfaces in the
  app as "fetch failed: java.net.ConnectException".

  Run once:   powershell -ExecutionPolicy Bypass -File scripts\ensure-phone-link.ps1
  Watch mode: powershell -ExecutionPolicy Bypass -File scripts\ensure-phone-link.ps1 -Watch

  The app itself also retries transient failures with backoff and drains the
  offline queue automatically; this script only re-creates the USB tunnel.
#>
param(
  [switch]$Watch,
  [int]$IntervalSeconds = 15,
  [int]$BackendPort = 3004
)

$ErrorActionPreference = 'SilentlyContinue'
$adbCmd = Get-Command adb -ErrorAction SilentlyContinue
$adb = if ($adbCmd) { $adbCmd.Source } else { $null }
if (-not $adb) {
  $candidate = 'C:\Android\Sdk\platform-tools\adb.exe'
  if (Test-Path $candidate) { $adb = $candidate }
}
if (-not $adb) { Write-Host 'adb tidak ditemukan. Install Android platform-tools dulu.'; exit 1 }

function Test-Backend {
  try {
    $r = Invoke-RestMethod -Uri "http://localhost:$BackendPort/api/health" -TimeoutSec 5
    return $r.status -eq 'ok'
  } catch { return $false }
}

function Ensure-Link {
  $backendOk = Test-Backend
  $devices = (& $adb devices) | Select-String "`tdevice$"
  $serial = $null
  foreach ($d in $devices) { $serial = ($d.Line -split "`t")[0]; break }
  if ($serial) {
    & $adb -s $serial reverse "tcp:$BackendPort" "tcp:$BackendPort" | Out-Null
  }
  $stamp = Get-Date -Format 'HH:mm:ss'
  if ($serial -and $backendOk) {
    Write-Host "[$stamp] OK  device=$serial reverse tcp:$BackendPort backend=healthy"
  } elseif ($serial) {
    Write-Host "[$stamp] WARN device=$serial terhubung, backend BELUM sehat di port $BackendPort (start stack: kiri compose -f compose.dev.yml up -d)"
  } else {
    Write-Host "[$stamp] WARN tidak ada device adb (colok USB / nyalakan USB debugging)"
    if (-not $backendOk) { Write-Host "[$stamp] WARN backend juga belum sehat di port $BackendPort" }
  }
}

Ensure-Link
if ($Watch) {
  Write-Host "Watching setiap $IntervalSeconds detik. Ctrl+C untuk berhenti."
  while ($true) {
    Start-Sleep -Seconds $IntervalSeconds
    Ensure-Link
  }
}
