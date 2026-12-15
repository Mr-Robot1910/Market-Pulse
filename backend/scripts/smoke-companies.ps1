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

Write-Host "Running MarketPulse Companies smoke test against $baseUrl"

# 1. GET /api/health (public)
try {
  $healthResp = Invoke-RestMethod -Uri "$baseUrl/api/health" -Method Get -TimeoutSec 10
  if ($healthResp.success -eq $true -and $healthResp.data.database -eq 'connected') {
    Write-Host "[PASS] GET /api/health -> database=$($healthResp.data.database)"
  } else {
    $dbState = if ($healthResp.data) { $healthResp.data.database } else { 'unknown' }
    Write-Host "[FAIL] GET /api/health -> expected database='connected', got '$dbState'"
    $failures++
  }
} catch {
  $code = Get-HttpStatusCode $_
  Write-Host "[FAIL] GET /api/health -> request failed (status=$code): $($_.Exception.Message)"
  $failures++
}

# 2. Verify /api/companies requires JWT (401 without token)
try {
  $null = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Get -TimeoutSec 10
  Write-Host '[FAIL] GET /api/companies (unauthenticated) -> expected 401, got 2xx'
  $failures++
} catch {
  $code = Get-HttpStatusCode $_
  if ($code -eq 401) {
    Write-Host "[PASS] GET /api/companies (unauthenticated) -> status=$code"
  } else {
    Write-Host "[FAIL] GET /api/companies (unauthenticated) -> expected 401, got status=$code"
    $failures++
  }
}

$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
$tempEmail = $null
$token = $env:MARKETPULSE_TOKEN

if ([string]::IsNullOrWhiteSpace($token)) {
  $tempEmail = "smoke-companies-$stamp@marketpulse.local"
  $tempPass = "SmokePass!$stamp"
  $regBody = @{ name = 'Smoke SalesManager'; email = $tempEmail; password = $tempPass } | ConvertTo-Json
  $regResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body $regBody -TimeoutSec 10
  $token = $regResp.data.token

  $helperRes = Invoke-SmokeHelper @('set-role', $tempEmail, 'SalesManager')
  if ($helperRes.ExitCode -ne 0) {
    throw "Failed to promote temporary smoke SalesManager user: $($helperRes.Output)"
  }
  Start-Sleep -Seconds 1
}

$authHeaders = @{ Authorization = "Bearer $token" }

$companyPayload = @{
  name          = "Zaveri Jewels Smoke $stamp"
  domain        = "zaveri-smoke-$stamp.in"
  industry      = 'Retail Jewellery'
  companySize   = '51-200'
  status        = 'Prospect'
  city          = 'Mumbai'
  state         = 'Maharashtra'
  website       = "https://zaveri-smoke-$stamp.in"
  annualRevenue = 25000000
}
$jsonBody = $companyPayload | ConvertTo-Json -Depth 4

$createdId = $null
try {
  # 3. POST /api/companies (expect 201 + _id)
  try {
    $createResp = Invoke-RestMethod `
      -Uri "$baseUrl/api/companies" `
      -Method Post `
      -Headers $authHeaders `
      -ContentType 'application/json' `
      -Body $jsonBody `
      -TimeoutSec 10

    $createdId = $createResp.data._id
    if ($createResp.success -eq $true -and -not [string]::IsNullOrWhiteSpace($createdId)) {
      Write-Host "[PASS] POST /api/companies -> created _id=$createdId"
    } else {
      Write-Host '[FAIL] POST /api/companies -> missing _id in response'
      $failures++
    }
  } catch {
    $code = Get-HttpStatusCode $_
    Write-Host "[FAIL] POST /api/companies -> unexpected status=$code : $($_.Exception.Message)"
    $failures++
  }

  # 4. POST /api/companies with same domain (expect 409)
  try {
    $null = Invoke-RestMethod `
      -Uri "$baseUrl/api/companies" `
      -Method Post `
      -Headers $authHeaders `
      -ContentType 'application/json' `
      -Body $jsonBody `
      -TimeoutSec 10

    Write-Host '[FAIL] POST /api/companies (duplicate domain) -> expected 409, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 409) {
      Write-Host "[PASS] POST /api/companies (duplicate domain) -> status=$code"
    } else {
      Write-Host "[FAIL] POST /api/companies (duplicate domain) -> expected 409, got status=$code : $($_.Exception.Message)"
      $failures++
    }
  }

  # 5. GET /api/companies?search=zaveri&page=1&limit=10
  try {
    $listResp = Invoke-RestMethod `
      -Uri "$baseUrl/api/companies?search=zaveri&page=1&limit=10" `
      -Method Get `
      -Headers $authHeaders `
      -TimeoutSec 10

    $data = $listResp.data
    $propNames = $data.PSObject.Properties.Name
    $hasPagination = ($propNames -contains 'total') -and
                     ($propNames -contains 'page') -and
                     ($propNames -contains 'limit') -and
                     ($propNames -contains 'totalPages')

    if ($listResp.success -eq $true -and $hasPagination) {
      Write-Host "[PASS] GET /api/companies?search=zaveri&page=1&limit=10 -> total=$($data.total), page=$($data.page), limit=$($data.limit), totalPages=$($data.totalPages)"
    } else {
      Write-Host '[FAIL] GET /api/companies -> missing pagination fields (total/page/limit/totalPages)'
      $failures++
    }
  } catch {
    $code = Get-HttpStatusCode $_
    Write-Host "[FAIL] GET /api/companies -> request failed (status=$code): $($_.Exception.Message)"
    $failures++
  }
} finally {
  if ($tempEmail) {
    $cleanupArgs = @('cleanup', "user:$tempEmail")
    if ($createdId) {
      $cleanupArgs += "company:$createdId"
    }
    $null = Invoke-SmokeHelper $cleanupArgs
  }
}

if ($failures -gt 0) {
  Write-Host "Smoke test completed with $failures failure(s)."
  exit 1
}

Write-Host 'Smoke test completed: all checks passed.'
exit 0
