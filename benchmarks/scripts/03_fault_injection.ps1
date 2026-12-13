<#
.SYNOPSIS
  ISO/IEC 25010:2023 — Reliability (Fault Tolerance & Recoverability / MTTR)
  Stops a target downstream service (notification-service or ticket-service),
  runs real Checkout + Mock Midtrans Webhook transactions while it is DOWN,
  restarts it, measures MTTR, and verifies Zero Message Loss via RabbitMQ.

.EXAMPLE
  .\benchmarks\scripts\03_fault_injection.ps1 -TargetService notification-service -Transactions 10 -Mode docker
  .\benchmarks\scripts\03_fault_injection.ps1 -TargetService notification-service -Transactions 5 -Mode native
#>
param(
  [string]$BaseUrl = "http://127.0.0.1:8080",
  [ValidateSet("notification-service", "ticket-service")]
  [string]$TargetService = "notification-service",
  [int]$Transactions = 10,
  [ValidateSet("docker", "native")]
  [string]$Mode = "docker",
  [string]$TicketCategoryId = "00000000-0000-4000-f000-000000000101"
)

$ErrorActionPreference = "Stop"
$BaseUrl = $BaseUrl.TrimEnd('/')
$outDir = "c:\Users\LENOVO\Downloads\farnovix-web-v2\benchmarks\results"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Get-NotificationCount {
  try {
    $r = Invoke-RestMethod -Uri "$BaseUrl/api/v1/notifications/stats" -Method Get -TimeoutSec 4
    return [int]$r.data.total
  } catch {
    return -1
  }
}

Write-Host "=== ISO/IEC 25010:2023 Fault Injection Experiment ===" -ForegroundColor Cyan
Write-Host "Target: $TargetService | Mode: $Mode | Transactions while DOWN: $Transactions"

$beforeNotif = Get-NotificationCount
Write-Host "[1/5] Baseline notification_logs count: $beforeNotif"

# 1. Inject Fault (stop target service)
Write-Host "[2/5] Stopping $TargetService ..." -ForegroundColor Yellow
if ($Mode -eq "docker") {
  & docker stop "farnovix-$TargetService" | Out-Null
} else {
  Get-Process -Name $TargetService -ErrorAction SilentlyContinue | Stop-Process -Force
}
Start-Sleep -Seconds 2

# Verify API Gateway isolates the failure cleanly
$healthDown = Invoke-RestMethod -Uri "$BaseUrl/api/v1/health/services" -Method Get -TimeoutSec 5
$svcState = $healthDown.data.services.$TargetService
Write-Host "      Gateway health report -> $TargetService = $svcState | booking-service = $($healthDown.data.services.'booking-service') | payment-service = $($healthDown.data.services.'payment-service')"

# 2. Send real checkout + payment transactions WHILE target service is DOWN
Write-Host "[3/5] Sending $Transactions booking + payment transactions while $TargetService is DOWN ..."
$succeeded = 0
$orderCodes = @()

for ($i = 1; $i -le $Transactions; $i++) {
  $idem = "fi-$([guid]::NewGuid().ToString())"
  $bookBody = @{
    ticketCategoryId = $TicketCategoryId
    qty = 1
    buyerName = "Fault Test User $i"
    buyerEmail = "fault$i@farnovix.test"
    buyerPhone = "081200001111"
    participantNames = @("Fault Test User $i")
  } | ConvertTo-Json -Depth 4

  try {
    $bRes = Invoke-RestMethod -Uri "$BaseUrl/api/v1/bookings" -Method Post -ContentType "application/json" -Headers @{ "Idempotency-Key" = $idem } -Body $bookBody -TimeoutSec 6
    $b = $bRes.data

    $chargeBody = @{
      bookingId = $b.id
      orderCode = $b.orderCode
      organizerId = $b.organizerId
      eventId = $b.eventId
      ticketCategoryId = $b.ticketCategoryId
      ticketName = $b.ticketName
      qty = $b.qty
      buyerName = $b.buyerName
      buyerEmail = $b.buyerEmail
      participants = $b.participants
      paymentMethod = "qris"
      grossAmount = $b.total
      serviceFee = $b.fee
      expiresAt = $b.expiresAt
      paymentSignature = $b.paymentSignature
    } | ConvertTo-Json -Depth 5

    $null = Invoke-RestMethod -Uri "$BaseUrl/api/v1/payments/charge" -Method Post -ContentType "application/json" -Headers @{ "Idempotency-Key" = "$idem-pay" } -Body $chargeBody -TimeoutSec 6
    $null = Invoke-RestMethod -Uri "$BaseUrl/api/v1/payments/$($b.orderCode)/simulate-pay" -Method Post -TimeoutSec 6

    $succeeded++
    $orderCodes += $b.orderCode
  } catch {
    Write-Warning "Transaction #$i failed: $_"
  }
}

$successRatePct = [math]::Round(($succeeded / [math]::Max(1, $Transactions)) * 100, 2)
Write-Host "      Checkout + Payment success while $TargetService DOWN: $succeeded / $Transactions ($successRatePct%)" -ForegroundColor Green

# 3. Recover service & measure MTTR
Write-Host "[4/5] Restarting $TargetService and measuring MTTR ..." -ForegroundColor Yellow
$sw = [System.Diagnostics.Stopwatch]::StartNew()
if ($Mode -eq "docker") {
  & docker start "farnovix-$TargetService" | Out-Null
} else {
  $binPath = "c:\Users\LENOVO\Downloads\farnovix-web-v2\backend\target\debug\$TargetService.exe"
  if (-not (Test-Path $binPath)) {
    $binPath = "c:\Users\LENOVO\Downloads\farnovix-web-v2\backend\target\release\$TargetService.exe"
  }
  Start-Process -FilePath $binPath -WorkingDirectory "c:\Users\LENOVO\Downloads\farnovix-web-v2\backend" -WindowStyle Hidden
}

$recovered = $false
for ($attempt = 0; $attempt -lt 60; $attempt++) {
  Start-Sleep -Milliseconds 500
  try {
    $h = Invoke-RestMethod -Uri "$BaseUrl/api/v1/health/services" -Method Get -TimeoutSec 3
    if ($h.data.services.$TargetService -eq "ok") {
      $recovered = $true
      break
    }
  } catch { }
}
$sw.Stop()
$mttrSec = [math]::Round($sw.Elapsed.TotalSeconds, 2)
Write-Host "      Recovered: $recovered | MTTR: $mttrSec s"

# 4. Wait for RabbitMQ queue drain & verify Zero Message Loss
Write-Host "[5/5] Waiting for RabbitMQ queue drain and verifying Zero Message Loss ..."
Start-Sleep -Seconds 5

$processedCount = 0
if ($TargetService -eq "notification-service") {
  $afterNotif = Get-NotificationCount
  if ($beforeNotif -ge 0 -and $afterNotif -ge 0) {
    $processedCount = $afterNotif - $beforeNotif
  }
} else {
  foreach ($code in $orderCodes) {
    try {
      $t = Invoke-RestMethod -Uri "$BaseUrl/api/v1/tickets/order/$code" -Method Get -TimeoutSec 4
      if ($t.data.Count -gt 0) { $processedCount++ }
    } catch { }
  }
}

$messageLoss = [math]::Max(0, $succeeded - $processedCount)
$csvPath = Join-Path $outDir "03_fault_injection.csv"
$row = [PSCustomObject]@{
  Timestamp = (Get-Date).ToString("o")
  TargetService = $TargetService
  Mode = $Mode
  AttemptedTx = $Transactions
  SucceededTxWhileDown = $succeeded
  SuccessRatePct = $successRatePct
  Recovered = $recovered
  MTTR_Seconds = $mttrSec
  AsyncMessagesDelivered = $processedCount
  MessageLoss = $messageLoss
}
$row | Export-Csv -Path $csvPath -NoTypeInformation -Append
$row | Format-List
Write-Host "Saved report to $csvPath" -ForegroundColor Cyan
