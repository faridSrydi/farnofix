<#
.SYNOPSIS
  Starts or stops all 7 FARNOVIX Rust services natively on Windows using backend/.env.

.EXAMPLE
  .\backend\scripts\start-local.ps1          # Build (if needed) & start all 7 services
  .\backend\scripts\start-local.ps1 -Stop    # Stop all running FARNOVIX Rust processes
#>
param(
  [switch]$Stop,
  [switch]$Release
)

$ErrorActionPreference = "Stop"
$backendDir = "c:\Users\LENOVO\Downloads\farnovix-web-v2\backend"
$services = @(
  "user-service",
  "event-service",
  "booking-service",
  "payment-service",
  "ticket-service",
  "notification-service",
  "api-gateway"
)

if ($Stop) {
  foreach ($svc in $services) {
    $procs = Get-Process -Name $svc -ErrorAction SilentlyContinue
    if ($procs) {
      $procs | Stop-Process -Force
      Write-Host "[stopped] $svc" -ForegroundColor Yellow
    }
  }
  exit 0
}

if (-not (Test-Path "$backendDir\.env")) {
  throw "File backend\.env tidak ditemukan. Salin backend\.env.example menjadi backend\.env dan sesuaikan password PostgreSQL."
}

$profileDir = if ($Release) { "release" } else { "debug" }
$buildArgs = if ($Release) { @("build", "--workspace", "--release") } else { @("build", "--workspace") }

Set-Location $backendDir
Write-Host "Building Rust workspace ($profileDir)..." -ForegroundColor Cyan
& cargo @buildArgs
if ($LASTEXITCODE -ne 0) { throw "Cargo build gagal." }

$logDir = "$backendDir\logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

foreach ($svc in $services) {
  $exe = "$backendDir\target\$profileDir\$svc.exe"
  $proc = Start-Process -FilePath $exe -WorkingDirectory $backendDir `
    -RedirectStandardOutput "$logDir\$svc.out.log" `
    -RedirectStandardError "$logDir\$svc.err.log" `
    -WindowStyle Hidden -PassThru
  Write-Host "[started] $svc (PID $($proc.Id))" -ForegroundColor Green
}

Start-Sleep -Seconds 3
Write-Host "`nHealth check: http://127.0.0.1:8080/api/v1/health/services" -ForegroundColor Cyan
try {
  $health = Invoke-RestMethod -Uri "http://127.0.0.1:8080/api/v1/health/services" -TimeoutSec 5
  $health.data.services | Format-List
} catch {
  Write-Warning "Gateway masih warming up; cek log di backend\logs\*.log"
}
