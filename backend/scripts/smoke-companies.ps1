$ErrorActionPreference = 'Stop'

$rawBase = if ($env:MARKETPULSE_API_URL) {
  $env:MARKETPULSE_API_URL
} elseif ($env:BASE_URL) {
  $env:BASE_URL
} else {
  'http://localhost:5000'
}

$baseUrl = $rawBase.TrimEnd('/') -replace '/api$', ''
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

Write-Host "Running MarketPulse Companies smoke test against $baseUrl"

# 1. GET /api/health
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

# Unique domain per run so duplicate check is deterministic across repeated runs
$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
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

# 2. POST /api/companies (expect 201 + _id)
$createdId = $null
try {
  $createResp = Invoke-RestMethod `
    -Uri "$baseUrl/api/companies" `
    -Method Post `
    -ContentType 'application/json' `
    -Body $jsonBody `
    -TimeoutSec 10

  $createdId = $createResp.data._id
  if ($createResp.success -eq $true -and -not [string]::IsNullOrWhiteSpace($createdId)) {
    Write-Host "[PASS] POST /api/companies -> created _id=$createdId"
  } else {
    Write-Host "[FAIL] POST /api/companies -> missing _id in response"
    $failures++
  }
} catch {
  $code = Get-HttpStatusCode $_
  Write-Host "[FAIL] POST /api/companies -> unexpected status=$code : $($_.Exception.Message)"
  $failures++
}

# 3. POST /api/companies with same domain (expect 409)
try {
  $null = Invoke-RestMethod `
    -Uri "$baseUrl/api/companies" `
    -Method Post `
    -ContentType 'application/json' `
    -Body $jsonBody `
    -TimeoutSec 10

  Write-Host "[FAIL] POST /api/companies (duplicate domain) -> expected 409, got 2xx"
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

# 4. GET /api/companies?search=zaveri&page=1&limit=10
try {
  $listResp = Invoke-RestMethod `
    -Uri "$baseUrl/api/companies?search=zaveri&page=1&limit=10" `
    -Method Get `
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
    Write-Host "[FAIL] GET /api/companies -> missing pagination fields (total/page/limit/totalPages)"
    $failures++
  }
} catch {
  $code = Get-HttpStatusCode $_
  Write-Host "[FAIL] GET /api/companies -> request failed (status=$code): $($_.Exception.Message)"
  $failures++
}

if ($failures -gt 0) {
  Write-Host "Smoke test completed with $failures failure(s)."
  exit 1
}

Write-Host "Smoke test completed: all checks passed."
exit 0
