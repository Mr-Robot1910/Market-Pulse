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

# Retry wraps ONLY the /api/health connection/readiness step and retries ONLY on
# transport/network/TLS errors (no HTTP status code) or while database != 'connected'.
# Never retries on HTTP status codes (400, 403, 500, etc.).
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
      # Do NOT retry if an HTTP error status code was returned
      if ($null -ne $code) {
        throw
      }
    }
    if ($attempt -lt $MaxAttempts) {
      $retriesUsed++
      Start-Sleep -Seconds $DelaySeconds
    }
  }
  return @{ Ready = $false; RetriesUsed = $retriesUsed; Database = 'disconnected' }
}

Write-Host "Running MarketPulse Leads smoke test against $baseUrl"

# 0. Health / DB connection check (only step with retry)
$healthState = Wait-HealthReady -HealthUri "$baseUrl/api/health"
if ($healthState.Ready) {
  Write-Host "[PASS] GET /api/health -> database=$($healthState.Database) (healthRetries=$($healthState.RetriesUsed))"
} else {
  Write-Host "[FAIL] GET /api/health -> database=$($healthState.Database) (healthRetries=$($healthState.RetriesUsed))"
  exit 1
}

# 1. Verify /api/leads requires JWT (401 without token)
try {
  $null = Invoke-RestMethod -Uri "$baseUrl/api/leads" -Method Get -TimeoutSec 10
  Write-Host '[FAIL] GET /api/leads (unauthenticated) -> expected 401, got 2xx'
  $failures++
} catch {
  $code = Get-HttpStatusCode $_
  if ($code -eq 401) {
    Write-Host "[PASS] GET /api/leads (unauthenticated) -> status=$code"
  } else {
    Write-Host "[FAIL] GET /api/leads (unauthenticated) -> expected 401, got status=$code"
    $failures++
  }
}

$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
$adminEmail = "smoke-leads-admin-$stamp@marketpulse.local"
$repEmail = "smoke-leads-rep-$stamp@marketpulse.local"
$otherRepEmail = "smoke-leads-rep2-$stamp@marketpulse.local"
$mktEmail = "smoke-leads-mkt-$stamp@marketpulse.local"
$tempPass = "SmokePass!$stamp"

$adminReg = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body (@{ name = 'Smoke Admin'; email = $adminEmail; password = $tempPass } | ConvertTo-Json) -TimeoutSec 10
$repReg = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body (@{ name = 'Smoke SalesRep'; email = $repEmail; password = $tempPass } | ConvertTo-Json) -TimeoutSec 10
$otherRepReg = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body (@{ name = 'Smoke OtherRep'; email = $otherRepEmail; password = $tempPass } | ConvertTo-Json) -TimeoutSec 10
$mktReg = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body (@{ name = 'Smoke Marketing'; email = $mktEmail; password = $tempPass } | ConvertTo-Json) -TimeoutSec 10

$roleRes = Invoke-SmokeHelper @('set-roles', "$adminEmail`:Admin", "$mktEmail`:MarketingManager")
if ($roleRes.ExitCode -ne 0) {
  throw "Failed to set smoke user roles: $($roleRes.Output)"
}
Start-Sleep -Seconds 1

$adminToken = $adminReg.data.token
$repToken = $repReg.data.token
$repId = $repReg.data.user._id
$otherRepToken = $otherRepReg.data.token
$otherRepId = $otherRepReg.data.user._id
$mktToken = $mktReg.data.token

$adminHeaders = @{ Authorization = "Bearer $adminToken" }
$repHeaders = @{ Authorization = "Bearer $repToken" }
$otherRepHeaders = @{ Authorization = "Bearer $otherRepToken" }
$mktHeaders = @{ Authorization = "Bearer $mktToken" }

$company1Id = $null
$company2Id = $null
$archivedCompanyId = $null
$contact1Id = $null
$contact2Id = $null
$leadId = $null

try {
  # 2. Setup companies & contacts
  $c1 = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
    name = "Zaveri Lead Smoke $stamp"; domain = "zaveri-lead-$stamp.in"; companySize = '51-200'; status = 'Prospect'
  } | ConvertTo-Json) -TimeoutSec 10
  $company1Id = $c1.data._id

  $c2 = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
    name = "OrnaGold Lead Smoke $stamp"; domain = "ornagold-lead-$stamp.in"; companySize = '11-50'; status = 'Prospect'
  } | ConvertTo-Json) -TimeoutSec 10
  $company2Id = $c2.data._id

  $cArch = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
    name = "Archived Lead Smoke $stamp"; domain = "archived-lead-$stamp.in"; companySize = '1-10'; status = 'Inactive'
  } | ConvertTo-Json) -TimeoutSec 10
  $archivedCompanyId = $cArch.data._id
  $null = Invoke-RestMethod -Uri "$baseUrl/api/companies/$archivedCompanyId" -Method Delete -Headers $adminHeaders -TimeoutSec 10

  $ct1 = Invoke-RestMethod -Uri "$baseUrl/api/contacts" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
    companyId = $company1Id; firstName = 'Rajesh'; lastName = 'Zaveri'; email = "rajesh-$stamp@zaveri.in"; isPrimary = $true
  } | ConvertTo-Json) -TimeoutSec 10
  $contact1Id = $ct1.data._id

  $ct2 = Invoke-RestMethod -Uri "$baseUrl/api/contacts" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
    companyId = $company2Id; firstName = 'Meera'; lastName = 'Shah'; email = "meera-$stamp@ornagold.in"; isPrimary = $true
  } | ConvertTo-Json) -TimeoutSec 10
  $contact2Id = $ct2.data._id

  # 3. Archived company rejected (400)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
      companyId = $archivedCompanyId; title = 'Invalid Archived Lead'
    } | ConvertTo-Json) -TimeoutSec 10
    Write-Host '[FAIL] POST /api/leads (archived company) -> expected 400, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 400) {
      Write-Host "[PASS] POST /api/leads (archived company) -> status=$code"
    } else {
      Write-Host "[FAIL] POST /api/leads (archived company) -> expected 400, got status=$code"
      $failures++
    }
  }

  # 4. Contact-company mismatch rejected (400)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body (@{
      companyId = $company1Id; contactId = $contact2Id; title = 'Mismatched Contact Lead'
    } | ConvertTo-Json) -TimeoutSec 10
    Write-Host '[FAIL] POST /api/leads (contact-company mismatch) -> expected 400, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 400) {
      Write-Host "[PASS] POST /api/leads (contact-company mismatch) -> status=$code"
    } else {
      Write-Host "[FAIL] POST /api/leads (contact-company mismatch) -> expected 400, got status=$code"
      $failures++
    }
  }

  # 5. SalesRep cannot assign lead to another rep (403)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads" -Method Post -Headers $repHeaders -ContentType 'application/json' -Body (@{
      companyId = $company1Id; assignedTo = $otherRepId; title = 'Unauthorized Assign'
    } | ConvertTo-Json) -TimeoutSec 10
    Write-Host '[FAIL] POST /api/leads (SalesRep assigning to another rep) -> expected 403, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 403) {
      Write-Host "[PASS] POST /api/leads (SalesRep assigning to another rep) -> status=$code"
    } else {
      Write-Host "[FAIL] POST /api/leads (SalesRep assigning to another rep) -> expected 403, got status=$code"
      $failures++
    }
  }

  # 6. Admin creates valid lead assigned to repId (201)
  $leadBody = @{
    companyId         = $company1Id
    contactId         = $contact1Id
    assignedTo        = $repId
    title             = "Zaveri ERP Rollout $stamp"
    estimatedValue    = 1850000
    expectedCloseDate = '2027-01-31T00:00:00.000Z'
    followUpDate      = '2026-12-20T10:00:00.000Z'
  } | ConvertTo-Json
  $createLead = Invoke-RestMethod -Uri "$baseUrl/api/leads" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body $leadBody -TimeoutSec 10
  $leadId = $createLead.data._id
  if ($createLead.success -eq $true -and $createLead.data.status -eq 'New' -and $leadId) {
    Write-Host "[PASS] POST /api/leads (valid assigned lead) -> _id=$leadId, status=$($createLead.data.status)"
  } else {
    Write-Host '[FAIL] POST /api/leads -> unexpected create response'
    $failures++
  }

  # 7. MarketingManager read-only check (GET 200, POST 403)
  $mktList = Invoke-RestMethod -Uri "$baseUrl/api/leads?companyId=$company1Id" -Method Get -Headers $mktHeaders -TimeoutSec 10
  if ($mktList.success -eq $true -and $mktList.data.total -ge 1) {
    Write-Host "[PASS] GET /api/leads (MarketingManager read-only) -> total=$($mktList.data.total)"
  } else {
    Write-Host '[FAIL] GET /api/leads (MarketingManager) -> expected results'
    $failures++
  }
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads" -Method Post -Headers $mktHeaders -ContentType 'application/json' -Body (@{ companyId = $company1Id; title = 'Mkt Blocked' } | ConvertTo-Json) -TimeoutSec 10
    Write-Host '[FAIL] POST /api/leads (MarketingManager) -> expected 403, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 403) {
      Write-Host "[PASS] POST /api/leads (MarketingManager read-only) -> status=$code"
    } else {
      Write-Host "[FAIL] POST /api/leads (MarketingManager read-only) -> expected 403, got status=$code"
      $failures++
    }
  }

  # 8. Other SalesRep cannot view unassigned lead (403)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId" -Method Get -Headers $otherRepHeaders -TimeoutSec 10
    Write-Host '[FAIL] GET /api/leads/:id (unassigned SalesRep) -> expected 403, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 403) {
      Write-Host "[PASS] GET /api/leads/:id (unassigned SalesRep) -> status=$code"
    } else {
      Write-Host "[FAIL] GET /api/leads/:id (unassigned SalesRep) -> expected 403, got status=$code"
      $failures++
    }
  }

  # 9. Invalid transition New -> Converted (400)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId/status" -Method Patch -Headers $repHeaders -ContentType 'application/json' -Body (@{ status = 'Converted' } | ConvertTo-Json) -TimeoutSec 10
    Write-Host '[FAIL] PATCH /api/leads/:id/status (New -> Converted) -> expected 400, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 400) {
      Write-Host "[PASS] PATCH /api/leads/:id/status (invalid New -> Converted) -> status=$code"
    } else {
      Write-Host "[FAIL] PATCH /api/leads/:id/status (invalid New -> Converted) -> expected 400, got status=$code"
      $failures++
    }
  }

  # 10. Valid transition chain: New -> Contacted -> Qualified -> Proposal -> Negotiation -> Converted
  $chain = @('Contacted', 'Qualified', 'Proposal', 'Negotiation', 'Converted')
  $chainOk = $true
  foreach ($nextStatus in $chain) {
    $tr = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId/status" -Method Patch -Headers $repHeaders -ContentType 'application/json' -Body (@{ status = $nextStatus } | ConvertTo-Json) -TimeoutSec 10
    if ($tr.data.status -ne $nextStatus) {
      $chainOk = $false
    }
  }
  if ($chainOk) {
    Write-Host '[PASS] PATCH /api/leads/:id/status valid chain New -> Contacted -> Qualified -> Proposal -> Negotiation -> Converted'
  } else {
    Write-Host '[FAIL] PATCH /api/leads/:id/status valid chain failed'
    $failures++
  }

  # 11. Terminal status Converted -> Lost rejected (400)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId/status" -Method Patch -Headers $adminHeaders -ContentType 'application/json' -Body (@{ status = 'Lost' } | ConvertTo-Json) -TimeoutSec 10
    Write-Host '[FAIL] PATCH /api/leads/:id/status (terminal Converted -> Lost) -> expected 400, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 400) {
      Write-Host "[PASS] PATCH /api/leads/:id/status (terminal Converted -> Lost) -> status=$code"
    } else {
      Write-Host "[FAIL] PATCH /api/leads/:id/status (terminal Converted -> Lost) -> expected 400, got status=$code"
      $failures++
    }
  }

  # 12. PUT /api/leads/:id & POST /api/leads/:id/notes
  $putResp = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId" -Method Put -Headers $repHeaders -ContentType 'application/json' -Body (@{ estimatedValue = 2100000 } | ConvertTo-Json) -TimeoutSec 10
  $noteResp = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId/notes" -Method Post -Headers $repHeaders -ContentType 'application/json' -Body (@{ text = 'Signed PO received from Rajesh Zaveri.' } | ConvertTo-Json) -TimeoutSec 10
  if ($putResp.data.estimatedValue -eq 2100000 -and $noteResp.data.notes.Count -eq 1) {
    Write-Host '[PASS] PUT /api/leads/:id and POST /api/leads/:id/notes -> updated value & appended note'
  } else {
    Write-Host '[FAIL] PUT /api/leads/:id or POST /api/leads/:id/notes mismatch'
    $failures++
  }

  # 13. Verify Notification documents created in MongoDB
  $notifCheck = Invoke-SmokeHelper @('check-lead-notifications', $leadId)
  $notifLine = ($notifCheck.Output -split "`n" | Where-Object { $_ -match 'hasAssigned=' } | Select-Object -Last 1).Trim()
  if ($notifCheck.ExitCode -eq 0 -and $notifLine -match 'hasAssigned=true' -and $notifLine -match 'hasStatusChange=true') {
    Write-Host "[PASS] Notification documents created on assignment & status change ($notifLine)"
  } else {
    Write-Host "[FAIL] Notification check failed: $($notifCheck.Output)"
    $failures++
  }

  # 14. DELETE /api/leads/:id is Admin-only
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId" -Method Delete -Headers $repHeaders -TimeoutSec 10
    Write-Host '[FAIL] DELETE /api/leads/:id (SalesRep) -> expected 403, got 2xx'
    $failures++
  } catch {
    $code = Get-HttpStatusCode $_
    if ($code -eq 403) {
      Write-Host "[PASS] DELETE /api/leads/:id (non-Admin) -> status=$code"
    } else {
      Write-Host "[FAIL] DELETE /api/leads/:id (non-Admin) -> expected 403, got status=$code"
      $failures++
    }
  }

  $delResp = Invoke-RestMethod -Uri "$baseUrl/api/leads/$leadId" -Method Delete -Headers $adminHeaders -TimeoutSec 10
  if ($delResp.success -eq $true) {
    Write-Host "[PASS] DELETE /api/leads/$leadId (Admin) -> deleted"
  } else {
    Write-Host '[FAIL] DELETE /api/leads/:id (Admin) -> failed'
    $failures++
  }
} finally {
  $cleanupArgs = @(
    'cleanup',
    "user:$adminEmail",
    "user:$repEmail",
    "user:$otherRepEmail",
    "user:$mktEmail"
  )
  if ($leadId) { $cleanupArgs += "lead:$leadId" }
  if ($contact1Id) { $cleanupArgs += "contact:$contact1Id" }
  if ($contact2Id) { $cleanupArgs += "contact:$contact2Id" }
  if ($company1Id) { $cleanupArgs += "company:$company1Id" }
  if ($company2Id) { $cleanupArgs += "company:$company2Id" }
  if ($archivedCompanyId) { $cleanupArgs += "company:$archivedCompanyId" }
  $cleanupRes = Invoke-SmokeHelper $cleanupArgs
  $cleanupLine = ($cleanupRes.Output -split "`n" | Where-Object { $_ -match 'Cleaned up' } | Select-Object -Last 1)
  if ($cleanupLine) {
    Write-Host "[INFO] $($cleanupLine.Trim())"
  }
}

if ($failures -gt 0) {
  Write-Host "Leads smoke test completed with $failures failure(s)."
  exit 1
}

Write-Host 'Leads smoke test completed: all checks passed.'
exit 0
