<#
.SYNOPSIS
  ISO/IEC 25010:2023 — Recoverability (TTL Lock Auto-Release) &
  Performance Efficiency (Resource Utilization: CPU % & RAM MB per service).

.EXAMPLE
  .\benchmarks\scripts\04_ttl_and_resources.ps1 -Mode docker -DurationSeconds 30
  .\benchmarks\scripts\04_ttl_and_resources.ps1 -Mode native -DurationSeconds 20
#>
param(
  [ValidateSet("docker", "native")]
  [string]$Mode = "docker",
  [int]$DurationSeconds = 20,
  [int]$IntervalSeconds = 2,
  [int]$TtlMs = 3000
)

$ErrorActionPreference = "Stop"
$outDir = "c:\Users\LENOVO\Downloads\farnovix-web-v2\benchmarks\results"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

# ==============================================================================
# Part A: Redis TTL Lock Expiration Verification (Anti-Deadlock)
# ==============================================================================
Write-Host "=== Part A: Redis TTL Lock Auto-Release Verification ($TtlMs ms) ===" -ForegroundColor Cyan
$redisCli = Get-Command redis-cli -ErrorAction SilentlyContinue
if (-not $redisCli) {
  $candidate = Get-ChildItem "C:\Program Files\Redis" -Recurse -Filter redis-cli.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($candidate) { $redisCli = $candidate.FullName }
} else {
  $redisCli = $redisCli.Source
}

if ($redisCli -or $Mode -eq "docker") {
  $key = "lock:quota:ttl-exp-$([guid]::NewGuid().ToString().Substring(0,8))"
  $runRedis = {
    param([string[]]$cmdArgs)
    if ($Mode -eq "docker" -and -not $redisCli) {
      return (& docker exec farnovix-redis redis-cli @cmdArgs)
    }
    return (& $redisCli @cmdArgs)
  }

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $r1 = & $runRedis @("SET", $key, "crashed-worker-token", "NX", "PX", "$TtlMs")
  $r2 = & $runRedis @("SET", $key, "competing-worker-token", "NX", "PX", "$TtlMs")
  Write-Host "  1. Simulated crashed worker lock acquire : $r1"
  Write-Host "  2. Competing worker while locked (expect empty/nil): '$r2'"

  $reacquired = $false
  while ($sw.ElapsedMilliseconds -lt ($TtlMs + 4000)) {
    Start-Sleep -Milliseconds 100
    $r3 = & $runRedis @("SET", $key, "recovered-worker-token", "NX", "PX", "2000")
    if ($r3 -match "OK") {
      $reacquired = $true
      break
    }
  }
  $sw.Stop()
  $null = & $runRedis @("DEL", $key)
  Write-Host "  3. Auto-released by TTL & re-acquired    : $reacquired in $($sw.ElapsedMilliseconds) ms (target TTL: $TtlMs ms)" -ForegroundColor Green
} else {
  Write-Warning "redis-cli not found; skipping Part A live Redis CLI check (already verified by cargo test -p farnovix-common)."
}

# ==============================================================================
# Part B: Per-Service Resource Utilization Monitor (CPU & RAM -> CSV)
# ==============================================================================
Write-Host "`n=== Part B: Resource Utilization Monitor ($Mode, ${DurationSeconds}s) ===" -ForegroundColor Cyan
$samples = @()
$iterations = [math]::Max(1, [int]($DurationSeconds / $IntervalSeconds))

for ($i = 1; $i -le $iterations; $i++) {
  $ts = (Get-Date).ToString("o")
  if ($Mode -eq "docker") {
    $lines = & docker stats --no-stream --format "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}" | Where-Object { $_ -like "farnovix-*" }
    foreach ($line in $lines) {
      $parts = $line -split '\|'
      if ($parts.Count -ge 3) {
        $cpu = ($parts[1] -replace '%', '').Trim()
        $memRaw = ($parts[2] -split '/')[0].Trim()
        $memMb = 0.0
        if ($memRaw -match '^([\d\.]+)GiB$') { $memMb = [double]$Matches[1] * 1024 }
        elseif ($memRaw -match '^([\d\.]+)MiB$') { $memMb = [double]$Matches[1] }
        elseif ($memRaw -match '^([\d\.]+)KiB$') { $memMb = [double]$Matches[1] / 1024 }
        $samples += [PSCustomObject]@{
          Timestamp = $ts
          Service = $parts[0]
          CpuPercent = [math]::Round([double]$cpu, 2)
          MemoryMB = [math]::Round($memMb, 2)
        }
      }
    }
  } else {
    $names = @("api-gateway", "user-service", "event-service", "booking-service", "payment-service", "ticket-service", "notification-service")
    foreach ($n in $names) {
      $proc = Get-Process -Name $n -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($proc) {
        $samples += [PSCustomObject]@{
          Timestamp = $ts
          Service = $n
          CpuPercent = [math]::Round($proc.CPU, 2)
          MemoryMB = [math]::Round($proc.WorkingSet64 / 1MB, 2)
        }
      }
    }
  }
  if ($i -lt $iterations) { Start-Sleep -Seconds $IntervalSeconds }
}

$rawCsv = Join-Path $outDir "04_resource_samples.csv"
$summaryCsv = Join-Path $outDir "04_resource_summary.csv"

if ($samples.Count -gt 0) {
  $samples | Export-Csv -Path $rawCsv -NoTypeInformation
  $summary = $samples | Group-Object Service | ForEach-Object {
    $memStats = $_.Group | Measure-Object MemoryMB -Average -Maximum
    $cpuStats = $_.Group | Measure-Object CpuPercent -Average -Maximum
    [PSCustomObject]@{
      Service = $_.Name
      Samples = $_.Count
      AvgMemoryMB = [math]::Round($memStats.Average, 2)
      PeakMemoryMB = [math]::Round($memStats.Maximum, 2)
      AvgCpu = [math]::Round($cpuStats.Average, 2)
      PeakCpu = [math]::Round($cpuStats.Maximum, 2)
    }
  } | Sort-Object Service
  $summary | Export-Csv -Path $summaryCsv -NoTypeInformation
  $summary | Format-Table -AutoSize
  Write-Host "Saved CSV reports to:`n  - $rawCsv`n  - $summaryCsv" -ForegroundColor Cyan
} else {
  Write-Warning "Tidak ada kontainer/proses FARNOVIX aktif yang terdeteksi saat sampling."
}
