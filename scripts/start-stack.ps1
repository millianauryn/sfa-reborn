# Start the SFA dev stack (backend + web) in Kiri containers.
# Idempotent: safe to run from a logon task or by hand.
$ErrorActionPreference = 'Stop'
& kiri compose -f C:\sfa-reborn\compose.dev.yml up -d
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
