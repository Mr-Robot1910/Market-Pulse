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

Write-Host "Running MarketPulse Contacts smoke test against $baseUrl"

# 1. Verify /api/contacts requires JWT (401 without token)
try {
  $null = Invoke-RestMethod -Uri "$baseUrl/api/contacts" -Method Get -TimeoutSec 10
  Write-Host '[FAIL] GET /api/contacts (unauthenticated) -> expected 401, got 2xx'
  $failures++
} catch {
  $code = Get-HttpStatusCode $_
  if ($code -eq 401) {
    Write-Host "[PASS] GET /api/contacts (unauthenticated) -> status=$code"
  } else {
    Write-Host "[FAIL] GET /api/contacts (unauthenticated) -> expected 401, got status=$code"
    $failures++
  }
}

$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
$tempEmail = "smoke-contacts-$stamp@marketpulse.local"
$tempPass = "SmokePass!$stamp"
$regBody = @{ name = 'Smoke SalesManager'; email = $tempEmail; password = $tempPass } | ConvertTo-Json
$regResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body $regBody -TimeoutSec 10
$token = $regResp.data.token

$helperRes = Invoke-SmokeHelper @('set-role', $tempEmail, 'SalesManager')
if ($helperRes.ExitCode -ne 0) {
  throw "Failed to promote temporary smoke SalesManager user: $($helperRes.Output)"
}
Start-Sleep -Seconds 1

$authHeaders = @{ Authorization = "Bearer $token" }
$companyId = $null
$contactId1 = $null
$contactId2 = $null

try {
  # 2. Verify GET /api/users/assignees works for SalesManager
  try {
    $assigneesResp = Invoke-RestMethod -Uri "$baseUrl/api/users/assignees" -Method Get -Headers $authHeaders -TimeoutSec 10
    if ($assigneesResp.success -eq $true -and $assigneesResp.data.Count -ge 1) {
      Write-Host "[PASS] GET /api/users/assignees -> count=$($assigneesResp.data.Count)"
    } else {
      Write-Host '[FAIL] GET /api/users/assignees -> expected at least 1 active user'
      $failures++
    }
  } catch {
    $code = Get-HttpStatusCode $_
    Write-Host "[FAIL] GET /api/users/assignees -> status=$code : $($_.Exception.Message)"
    $failures++
  }

  # 3. Create temp company
  $companyBody = @{
    name        = "Ratna Bullion Smoke $stamp"
    domain      = "ratna-smoke-$stamp.in"
    industry    = 'Bullion & Wholesale'
    companySize = '51-200'
    status      = 'Prospect'
  } | ConvertTo-Json
  $companyResp = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $authHeaders -ContentType 'application/json' -Body $companyBody -TimeoutSec 10
  $companyId = $companyResp.data._id
  Write-Host "[PASS] Created smoke company _id=$companyId"

  # 4. POST /api/contacts (primary contact 1)
  $contact1Body = @{
    companyId  = $companyId
    firstName  = 'Rajesh'
    lastName   = 'Zaveri'
    email      = "rajesh-$stamp@ratna-smoke.in"
    phone      = '+91 9820012345'
    jobTitle   = 'Managing Director'
    department = 'Executive'
    isPrimary  = $true
  } | ConvertTo-Json
  $c1Resp = Invoke-RestMethod -Uri "$baseUrl/api/contacts" -Method Post -Headers $authHeaders -ContentType 'application/json' -Body $contact1Body -TimeoutSec 10
  $contactId1 = $c1Resp.data._id
  if ($c1Resp.success -eq $true -and $c1Resp.data.isPrimary -eq $true) {
    Write-Host "[PASS] POST /api/contacts (primary #1) -> _id=$contactId1"
  } else {
    Write-Host '[FAIL] POST /api/contacts (primary #1) -> unexpected response'
    $failures++
  }

  # 5. POST /api/contacts (primary contact 2 -> should demote #1)
  $contact2Body = @{
    companyId  = $companyId
    firstName  = 'Meera'
    lastName   = 'Shah'
    email      = "meera-$stamp@ratna-smoke.in"
    jobTitle   = 'Finance Head'
    department = 'Finance'
    isPrimary  = $true
  } | ConvertTo-Json
  $c2Resp = Invoke-RestMethod -Uri "$baseUrl/api/contacts" -Method Post -Headers $authHeaders -ContentType 'application/json' -Body $contact2Body -TimeoutSec 10
  $contactId2 = $c2Resp.data._id

  $c1Check = Invoke-RestMethod -Uri "$baseUrl/api/contacts/$contactId1" -Method Get -Headers $authHeaders -TimeoutSec 10
  if ($c1Check.data.isPrimary -eq $false -and $c2Resp.data.isPrimary -eq $true) {
    Write-Host '[PASS] Creating second primary contact demoted first primary contact'
  } else {
    Write-Host '[FAIL] Primary contact exclusivity failed'
    $failures++
  }

  # 6. GET /api/contacts?companyId=...&search=Meera
  $listResp = Invoke-RestMethod -Uri "$baseUrl/api/contacts?companyId=$companyId&search=Meera&page=1&limit=10" -Method Get -Headers $authHeaders -TimeoutSec 10
  if ($listResp.success -eq $true -and $listResp.data.total -eq 1 -and $listResp.data.contacts[0].firstName -eq 'Meera') {
    Write-Host "[PASS] GET /api/contacts search+companyId filter -> total=$($listResp.data.total)"
  } else {
    Write-Host '[FAIL] GET /api/contacts search+companyId filter -> unexpected count'
    $failures++
  }

  # 7. PATCH /api/contacts/:id
  $patchBody = @{ jobTitle = 'Chief Financial Officer' } | ConvertTo-Json
  $patchResp = Invoke-RestMethod -Uri "$baseUrl/api/contacts/$contactId2" -Method Patch -Headers $authHeaders -ContentType 'application/json' -Body $patchBody -TimeoutSec 10
  if ($patchResp.data.jobTitle -eq 'Chief Financial Officer') {
    Write-Host '[PASS] PATCH /api/contacts/:id -> jobTitle updated'
  } else {
    Write-Host '[FAIL] PATCH /api/contacts/:id -> update mismatch'
    $failures++
  }

  # 8. DELETE /api/contacts/:id and confirm 404
  $delResp = Invoke-RestMethod -Uri "$baseUrl/api/contacts/$contactId2" -Method Delete -Headers $authHeaders -TimeoutSec 10
  if ($delResp.success -eq $true) {
    Write-Host "[PASS] DELETE /api/contacts/$contactId2 -> deleted"
  } else {
    Write-Host '[FAIL] DELETE /api/contacts/:id -> failed'
    $failures++
  }

  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/contacts/$contactId2" -Method Get -Headers $authHeaders -TimeoutSec 10
    Write-Host '[FAIL] GET deleted contact -> expected 404, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 404) {
      Write-Host "[PASS] GET deleted contact -> status=$code"
    } else {
      Write-Host "[FAIL] GET deleted contact -> expected 404, got status=$code"
      $failures++
    }
  }
} finally {
  $cleanupArgs = @('cleanup', "user:$tempEmail")
  if ($companyId) { $cleanupArgs += "company:$companyId" }
  if ($contactId1) { $cleanupArgs += "contact:$contactId1" }
  if ($contactId2) { $cleanupArgs += "contact:$contactId2" }
  $null = Invoke-SmokeHelper $cleanupArgs
}

if ($failures -gt 0) {
  Write-Host "Contacts smoke test completed with $failures failure(s)."
  exit 1
}

Write-Host 'Contacts smoke test completed: all checks passed.'
exit 0
