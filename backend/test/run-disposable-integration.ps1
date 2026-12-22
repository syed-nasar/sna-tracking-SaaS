<#
.SYNOPSIS
  Runs the PostgreSQL integration suites, each on its own throwaway cluster.

.DESCRIPTION
  For every selected suite this script creates a fresh PostgreSQL 16 cluster with initdb in a new
  directory under -EvidenceRoot, listens on 127.0.0.1 only, runs the suite and stops the cluster.
  It never connects to an existing database: the ports 5432 and 5433 are refused, the database
  names match the patterns the suites themselves assert, and an existing data directory is never reused.

  Suites:
    step42  backend/test/step42-auth.integration.test.js        (the runner applies the migrations)
    step43  backend/test/platform-operations.integration.test.js (the suite applies the migrations)
    wc09    backend/test/history-summaries.integration.test.js   (the suite applies the migrations)
    gps     backend/test/gps-provisioning.integration.test.js    (the suite replays the 017 upgrade)
    mig     backend/test/step436-migration.integration.test.js   (MIG-03/05/06/07; the suite applies the migrations)
    billing backend/test/step436-billing-day.integration.test.js (D-24 Karachi billing day; the suite applies the migrations)
    alerts  backend/test/step436-alerts.integration.test.js   (D-04 overspeed precedence through the alert worker)

.EXAMPLE
  powershell -File backend/test/run-disposable-integration.ps1 -PgBin D:/Tools/PostgreSQL/16/bin -EvidenceRoot D:/evidence/pg
#>
param(
  [ValidateSet('all', 'step42', 'step43', 'wc09', 'gps', 'mig', 'billing', 'alerts')]
  [string[]]$Suite = @('all'),
  [string]$PgBin = $env:SNA_PG_BIN,
  [Parameter(Mandatory = $true)][string]$EvidenceRoot,
  [int]$BasePort = 55490
)
$ErrorActionPreference = 'Stop'
if (-not $PgBin -or -not (Test-Path "$PgBin/initdb.exe")) { throw 'Pass -PgBin (or set SNA_PG_BIN) to a PostgreSQL 16 bin folder.' }
$repo = (Resolve-Path "$PSScriptRoot/../..").Path

$suites = [ordered]@{
  step42 = @{ File = 'backend/test/step42-auth.integration.test.js'; Db = 'step42_auth_test_runner'; Flag = 'STEP42_INTEGRATION'; Migrate = $true }
  step43 = @{ File = 'backend/test/platform-operations.integration.test.js'; Db = 'step43_test_runner'; Flag = 'STEP43_TEST_DB'; Migrate = $false }
  wc09   = @{ File = 'backend/test/history-summaries.integration.test.js'; Db = 'wc09_test_runner'; Flag = 'WC09_TEST_DB'; Migrate = $false }
  gps    = @{ File = 'backend/test/gps-provisioning.integration.test.js'; Db = 'step425_test_runner'; Flag = 'STEP425_TEST_DB'; Migrate = $false }
  mig    = @{ File = 'backend/test/step436-migration.integration.test.js'; Db = 'step436_test_runner'; Flag = 'STEP436_TEST_DB'; Migrate = $false }
  billing = @{ File = 'backend/test/step436-billing-day.integration.test.js'; Db = 'step436_billing_runner'; Flag = 'STEP436_BILLING_DB'; Migrate = $false }
  alerts = @{ File = 'backend/test/step436-alerts.integration.test.js'; Db = 'step436_alerts_runner'; Flag = 'STEP436_ALERTS_DB'; Migrate = $false }
}
$selected = if ($Suite -contains 'all') { @($suites.Keys) } else { $Suite }

function Invoke-PgCtl([string[]]$arguments) {
  $process = Start-Process -FilePath "$PgBin/pg_ctl.exe" -ArgumentList $arguments -NoNewWindow -PassThru
  if (-not $process.WaitForExit(60000)) { throw 'pg_ctl timed out' }
  return $process.ExitCode
}

$summary = @()
$index = 0
foreach ($name in $selected) {
  $definition = $suites[$name]
  $port = $BasePort + $index; $index++
  if ($port -in 5432, 5433) { throw "Refusing port $port" }
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $evidence = Join-Path $EvidenceRoot "$name-$stamp"
  $data = Join-Path $evidence 'pgdata'
  if (Test-Path $data) { throw "Refusing to reuse existing data at $data" }
  New-Item -ItemType Directory -Force $evidence | Out-Null
  & "$PgBin/initdb.exe" -D $data -U postgres --auth=trust -E UTF8 *> "$evidence/initdb.log"
  if ($LASTEXITCODE) { throw "initdb failed for $name" }
  if (Invoke-PgCtl @('-D', $data, '-l', "$evidence/postgres.log", '-o', "`"-p $port -c listen_addresses=127.0.0.1`"", '-w', 'start')) { throw "pg_ctl start failed for $name" }
  $result = 'not run'
  try {
    & "$PgBin/createdb.exe" -h 127.0.0.1 -p $port -U postgres $definition.Db
    if ($LASTEXITCODE) { throw "createdb failed for $name" }
    if ($definition.Migrate) {
      Get-ChildItem "$repo/backend/database" -Filter '*.sql' | Where-Object { $_.Name -match '^\d{3}' -and $_.Name -notlike '002_*' } | Sort-Object Name | ForEach-Object {
        & "$PgBin/psql.exe" -X -q -h 127.0.0.1 -p $port -U postgres -d $definition.Db -v ON_ERROR_STOP=1 -f $_.FullName | Out-Null
        if ($LASTEXITCODE) { throw "Migration $($_.Name) failed for $name" }
      }
    }
    $env:DB_HOST = '127.0.0.1'; $env:DB_PORT = "$port"; $env:DB_NAME = $definition.Db; $env:DB_USER = 'postgres'; $env:DB_PASSWORD = ''
    Set-Item "env:$($definition.Flag)" '1'
    Push-Location $repo
    try {
      $ErrorActionPreference = 'Continue'
      node --experimental-test-isolation=none --test $definition.File *> "$evidence/tap.txt"
      $exit = $LASTEXITCODE
      $ErrorActionPreference = 'Stop'
    } finally { Pop-Location; Remove-Item "env:$($definition.Flag)" }
    $counts = Get-Content "$evidence/tap.txt" | Select-String '^# (tests|pass|fail|skipped) ' | ForEach-Object { $_.Line.TrimStart('# ') }
    $result = "exit=$exit; " + ($counts -join ', ')
  } finally {
    Invoke-PgCtl @('-D', $data, '-m', 'fast', '-w', 'stop') | Out-Null
  }
  $summary += "$name : $result  ($evidence)"
}
$summary | Set-Content -Encoding utf8 (Join-Path $EvidenceRoot "summary-$(Get-Date -Format 'yyyyMMdd-HHmmss').txt")
$summary
if ($summary -match 'exit=[1-9]|fail [1-9]|not run') { exit 1 }
