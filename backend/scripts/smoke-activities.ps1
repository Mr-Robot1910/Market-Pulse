$ErrorActionPreference = 'Stop'

$rawBase = if ($env:MARKETPULSE_API_URL) {
  $env:MARKETPULSE_API_URL
} elseif ($env:BASE_URL) {
  $env:BASE_URL
} else {
  'http://localhost:5000'
}

$baseUrl = $rawBase.TrimEnd('/') -replace '/api$', ''
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Split-Path -Parent $scriptDir
$failures = 0

function Get-HttpStatusCode {
  param($ErrorRecord)
  $resp = $ErrorRecord.Exception.Response
  if ($null -eq $resp) { return $null }
  if ($null -ne $resp.StatusCode -and $resp.StatusCode -is [System.Net.HttpStatusCode]) {
    return [int]$resp.StatusCode
  }
  if ($null -ne $resp.StatusCode.value__) {
    return [int]$resp.StatusCode.value__
  }
  return [int]$resp.StatusCode
}

function Invoke-SmokeHelper {
  param([string[]]$HelperArgs)
  Push-Location $backendDir
  $prevPref = $ErrorActionPreference
  try {
    $ErrorActionPreference = 'Continue'
    $out = & node scripts/smoke-helper.js @HelperArgs 2>&1
    $exitCode = $LASTEXITCODE
    return @{ ExitCode = $exitCode; Output = ($out -join "`n") }
  } finally {
    $ErrorActionPreference = $prevPref
    Pop-Location
  }
}

function Wait-HealthReady {
  param(
    [string]$HealthUri,
    [int]$MaxAttempts = 35,
    [int]$DelaySeconds = 1
  )
  $retriesUsed = 0
  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    try {
      $resp = Invoke-RestMethod -Uri $HealthUri -Method Get -TimeoutSec 5
      if ($resp.success -eq $true -and $resp.data.database -eq 'connected') {
        return @{ Ready = $true; RetriesUsed = $retriesUsed; Database = $resp.data.database }
      }
    } catch {
      $code = Get-HttpStatusCode $_
      if ($null -ne $code) { throw }
    }
    if ($attempt -lt $MaxAttempts) {
      $retriesUsed++
      Start-Sleep -Seconds $DelaySeconds
    }
  }
  return @{ Ready = $false; RetriesUsed = $retriesUsed; Database = 'disconnected' }
}

Write-Host "Running MarketPulse Activities & Intent Scoring smoke test against $baseUrl"

$healthState = Wait-HealthReady -HealthUri "$baseUrl/api/health"
if ($healthState.Ready) {
  Write-Host "[PASS] GET /api/health -> database=$($healthState.Database)"
} else {
  Write-Host "[FAIL] GET /api/health -> database=$($healthState.Database)"
  exit 1
}

# Verify demo-site static serving
try {
  $demoResp = Invoke-WebRequest -Uri "$baseUrl/demo-site/" -Method Get -TimeoutSec 10 -UseBasicParsing
  if ($demoResp.StatusCode -eq 200 -and $demoResp.Content -match 'SuvarnaERP') {
    Write-Host "[PASS] GET /demo-site/ -> 200 OK (SuvarnaERP served)"
  } else {
    Write-Host "[FAIL] GET /demo-site/ -> unexpected response"
    $failures++
  }
} catch {
  Write-Host "[FAIL] GET /demo-site/ -> $($_.Exception.Message)"
  $failures++
}

# Verify GET /api/activities requires JWT
try {
  $null = Invoke-RestMethod -Uri "$baseUrl/api/activities" -Method Get -TimeoutSec 10
  Write-Host '[FAIL] GET /api/activities (unauthenticated) -> expected 401, got 2xx'
  $failures++
} catch {
  $code = Get-HttpStatusCode $_
  if ($code -eq 401) {
    Write-Host '[PASS] GET /api/activities (unauthenticated) -> 401 Unauthorized'
  } else {
    Write-Host "[FAIL] GET /api/activities (unauthenticated) -> expected 401, got $code"
    $failures++
  }
}

$runId = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$managerEmail = "smoke.act.mgr.$runId@marketpulse.test"
$repEmail = "smoke.act.rep.$runId@marketpulse.test"
$password = 'SmokeTest@123'
$domain = "smokeact$runId.in"
$companyId = $null

try {
  $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body (@{
    name = 'Activity Smoke Manager'; email = $managerEmail; password = $password
  } | ConvertTo-Json) -TimeoutSec 10
  $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body (@{
    name = 'Activity Smoke Rep'; email = $repEmail; password = $password
  } | ConvertTo-Json) -TimeoutSec 10

  $roleRes = Invoke-SmokeHelper -HelperArgs @('set-roles', "${managerEmail}:SalesManager")
  if ($roleRes.ExitCode -ne 0) { throw "Role setup failed: $($roleRes.Output)" }

  $mgrLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{
    email = $managerEmail; password = $password
  } | ConvertTo-Json) -TimeoutSec 10
  $repLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body (@{
    email = $repEmail; password = $password
  } | ConvertTo-Json) -TimeoutSec 10

  $mgrHeaders = @{ Authorization = "Bearer $($mgrLogin.data.token)" }
  $repHeaders = @{ Authorization = "Bearer $($repLogin.data.token)" }

  # Create company owned by Manager (unassigned to Rep)
  $companyRes = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $mgrHeaders -ContentType 'application/json' -Body (@{
    name = "Smoke Activity Jewels $runId"
    domain = $domain
    companySize = '51-200'
    status = 'Prospect'
    assignedTo = $mgrLogin.data.user._id
  } | ConvertTo-Json) -TimeoutSec 10
  $companyId = $companyRes.data._id
  Write-Host "[PASS] Created test company $companyId ($domain)"

  # Public tracking: HOMEPAGE_VISIT (+5) + PRODUCT_VISIT (+10) + PRICING_VISIT (+20) = 35 (Low)
  $evt1 = "evt_smoke_1_$runId"
  $null = Invoke-RestMethod -Uri "$baseUrl/api/activities" -Method Post -ContentType 'application/json' -Body (@{
    eventId = $evt1; domain = $domain; eventType = 'HOMEPAGE_VISIT'; pageUrl = '/'
  } | ConvertTo-Json) -TimeoutSec 10
  $null = Invoke-RestMethod -Uri "$baseUrl/api/activities" -Method Post -ContentType 'application/json' -Body (@{
    eventId = "evt_smoke_2_$runId"; domain = $domain; eventType = 'PRODUCT_VISIT'; pageUrl = '/features'
  } | ConvertTo-Json) -TimeoutSec 10
  $track3 = Invoke-RestMethod -Uri "$baseUrl/api/activities" -Method Post -ContentType 'application/json' -Body (@{
    eventId = "evt_smoke_3_$runId"; domain = $domain; eventType = 'PRICING_VISIT'; pageUrl = '/pricing'
  } | ConvertTo-Json) -TimeoutSec 10

  if ($track3.data.companyIntent.intentScore -eq 35 -and $track3.data.companyIntent.intentLevel -eq 'Low') {
    Write-Host "[PASS] POST /api/activities (5+10+20) -> score=35, level=Low"
  } else {
    Write-Host "[FAIL] Expected score=35 Low, got score=$($track3.data.companyIntent.intentScore)"
    $failures++
  }

  # Idempotency replay -> 200 OK with message "duplicate ignored" and unchanged score
  $dupResp = Invoke-WebRequest -Uri "$baseUrl/api/activities" -Method Post -ContentType 'application/json' -Body (@{
    eventId = $evt1
    domain = $domain
    eventType = 'HOMEPAGE_VISIT'
    pageUrl = '/'
  } | ConvertTo-Json) -TimeoutSec 10 -UseBasicParsing
  $dupJson = $dupResp.Content | ConvertFrom-Json
  if ($dupResp.StatusCode -eq 200 -and $dupJson.message -eq 'duplicate ignored' -and $dupJson.data.duplicate -eq $true) {
    Write-Host '[PASS] Duplicate eventId replay -> 200 "duplicate ignored" (not reprocessed)'
  } else {
    Write-Host "[FAIL] Expected 200 duplicate ignored, got status=$($dupResp.StatusCode) message=$($dupJson.message)"
    $failures++
  }

  # Complete brief example: + BROCHURE_DOWNLOAD (15) + CONTACT_SUBMIT (30) = 80 (High)
  $null = Invoke-RestMethod -Uri "$baseUrl/api/activities" -Method Post -ContentType 'application/json' -Body (@{
    eventId = "evt_smoke_4_$runId"; domain = $domain; eventType = 'BROCHURE_DOWNLOAD'; pageUrl = '/brochure'
  } | ConvertTo-Json) -TimeoutSec 10
  $track5 = Invoke-RestMethod -Uri "$baseUrl/api/activities" -Method Post -ContentType 'application/json' -Body (@{
    eventId = "evt_smoke_5_$runId"; domain = $domain; eventType = 'CONTACT_SUBMIT'; pageUrl = '/demo'
  } | ConvertTo-Json) -TimeoutSec 10

  if ($track5.data.companyIntent.intentScore -eq 80 -and $track5.data.companyIntent.intentLevel -eq 'High') {
    Write-Host "[PASS] Brief example (5+10+20+15+30) -> score=80, level=High, spikeTriggered=$($track5.data.companyIntent.spikeTriggered)"
  } else {
    Write-Host "[FAIL] Expected score=80 High, got score=$($track5.data.companyIntent.intentScore)"
    $failures++
  }

  # Verify intent_spike Notification persisted
  $notifCheck = Invoke-SmokeHelper -HelperArgs @('check-intent-notifications', $companyId)
  if ($notifCheck.ExitCode -eq 0 -and $notifCheck.Output -match 'count=[1-9]') {
    Write-Host "[PASS] Persisted intent_spike Notification ($($notifCheck.Output.Trim()))"
  } else {
    Write-Host "[FAIL] Expected intent_spike Notification ($($notifCheck.Output))"
    $failures++
  }

  # SalesRep scoping -> 403 on unassigned company timeline
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/activities/company/$companyId" -Method Get -Headers $repHeaders -TimeoutSec 10
    Write-Host '[FAIL] SalesRep unassigned timeline -> expected 403, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 403) {
      Write-Host '[PASS] SalesRep unassigned timeline -> 403 Forbidden'
    } else {
      Write-Host "[FAIL] SalesRep unassigned timeline -> expected 403, got $code"
      $failures++
    }
  }

  # Manager timeline -> exactly 5 activities (duplicate not stored)
  $timeline = Invoke-RestMethod -Uri "$baseUrl/api/activities/company/$companyId" -Method Get -Headers $mgrHeaders -TimeoutSec 10
  if ($timeline.data.total -eq 5) {
    Write-Host '[PASS] GET /api/activities/company/:id -> 5 deduplicated activities returned'
  } else {
    Write-Host "[FAIL] Expected 5 activities, got $($timeline.data.total)"
    $failures++
  }
} finally {
  $cleanupArgs = @('cleanup', "user:$managerEmail", "user:$repEmail")
  if ($companyId) { $cleanupArgs += "company:$companyId" }
  $cleanupRes = Invoke-SmokeHelper -HelperArgs $cleanupArgs
  if ($cleanupRes.ExitCode -eq 0) {
    Write-Host "[INFO] $($cleanupRes.Output.Trim())"
  } else {
    Write-Host "[WARN] Cleanup warning: $($cleanupRes.Output)"
  }
}

if ($failures -gt 0) {
  Write-Host "Smoke test completed with $failures failure(s)." -ForegroundColor Red
  exit 1
}

Write-Host 'All Activities & Intent Scoring smoke checks passed!' -ForegroundColor Green
exit 0
