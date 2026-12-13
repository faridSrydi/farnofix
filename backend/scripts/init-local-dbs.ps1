<#
.SYNOPSIS
  Membuat 6 database PostgreSQL terisolasi (database-per-service) pada PostgreSQL lokal.

.EXAMPLE
  .\init-local-dbs.ps1 -PgUser postgres -PgPassword postgres
#>
param(
  [string]$PgHost = "127.0.0.1",
  [int]$PgPort = 5432,
  [string]$PgUser = "postgres",
  [string]$PgPassword = "postgres"
)

$ErrorActionPreference = "Stop"

$psql = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psql) {
  $candidate = Get-ChildItem "C:\Program Files\PostgreSQL" -Recurse -Filter psql.exe -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($candidate) { $psql = $candidate.FullName } else { throw "psql.exe tidak ditemukan. Tambahkan folder bin PostgreSQL ke PATH." }
} else {
  $psql = $psql.Source
}

$env:PGPASSWORD = $PgPassword
$databases = @(
  "farnovix_user_db",
  "farnovix_event_db",
  "farnovix_booking_db",
  "farnovix_payment_db",
  "farnovix_ticket_db",
  "farnovix_notification_db"
)

foreach ($db in $databases) {
  $exists = & $psql -h $PgHost -p $PgPort -U $PgUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'"
  if ($LASTEXITCODE -ne 0) { throw "Gagal terhubung ke PostgreSQL (cek user/password/port)." }
  if ($exists -match "1") {
    Write-Host "[skip]   $db sudah ada"
  } else {
    & $psql -h $PgHost -p $PgPort -U $PgUser -d postgres -c "CREATE DATABASE $db" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Gagal membuat $db" }
    Write-Host "[create] $db"
  }
}

Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
Write-Host "Selesai: 6 database terisolasi siap."
