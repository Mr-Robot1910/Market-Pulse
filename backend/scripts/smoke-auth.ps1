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

function Get-ErrorBody {
  param($ErrorRecord)
  try {
    if ($ErrorRecord.ErrorDetails -and -not [string]::IsNullOrWhiteSpace($ErrorRecord.ErrorDetails.Message)) {
      return ($ErrorRecord.ErrorDetails.Message | ConvertFrom-Json)
    }
    $resp = $ErrorRecord.Exception.Response
    if ($null -eq $resp) { return $null }
    $stream = $resp.GetResponseStream()
    if ($null -eq $stream) { return $null }
    $reader = New-Object System.IO.StreamReader($stream)
    $raw = $reader.ReadToEnd()
    $reader.Close()
    if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
    return ($raw | ConvertFrom-Json)
  } catch {
    return $null
  }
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

function Wait-DatabaseConnected {
  for ($i = 0; $i -lt 20; $i++) {
    try {
      $h = Invoke-RestMethod -Uri "$baseUrl/api/health" -Method Get -TimeoutSec 5
      if ($h.data.database -eq 'connected') { return }
    } catch {}
    Start-Sleep -Milliseconds 500
  }
}

function Assert-Pass {
  param([string]$Label, [bool]$Condition, [string]$Detail = '')
  if ($Condition) {
    Write-Host "[PASS] $Label$(if ($Detail) { " -> $Detail" } else { '' })"
  } else {
    Write-Host "[FAIL] $Label$(if ($Detail) { " -> $Detail" } else { '' })"
    $script:failures++
  }
}

Write-Host "Running MarketPulse Auth & RBAC smoke test against $baseUrl"

$stamp = Get-Date -Format 'yyyyMMddHHmmssfff'
$repEmail = "smoke-rep-$stamp@marketpulse.local"
$adminEmail = "smoke-admin-$stamp@marketpulse.local"
$initialPass = "SmokePass1!$stamp"
$updatedPass = "SmokePass2!$stamp"
$createdCompanyIds = @()

try {
  # 1. Public Health Check
  try {
    $healthResp = Invoke-RestMethod -Uri "$baseUrl/api/health" -Method Get -TimeoutSec 10
    Assert-Pass 'GET /api/health (public)' ($healthResp.success -eq $true -and $healthResp.data.database -eq 'connected') "database=$($healthResp.data.database)"
  } catch {
    Assert-Pass 'GET /api/health (public)' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 2. Register user (201, no passwordHash, default SalesRep)
  $repToken = $null
  $repId = $null
  try {
    $regBody = @{ name = 'Smoke Rep'; email = $repEmail; phone = '+91 9800000001'; password = $initialPass } | ConvertTo-Json
    $regResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body $regBody -TimeoutSec 10
    $repToken = $regResp.data.token
    $repId = $regResp.data.user._id
    $hasHash = $regResp.data.user.PSObject.Properties.Name -contains 'passwordHash'
    Assert-Pass 'POST /api/auth/register (201)' ($regResp.success -eq $true -and -not $hasHash -and $regResp.data.user.role -eq 'SalesRep' -and -not [string]::IsNullOrWhiteSpace($repToken)) "role=$($regResp.data.user.role)"
  } catch {
    Assert-Pass 'POST /api/auth/register (201)' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 3. Duplicate email register -> 409
  try {
    $dupBody = @{ name = 'Smoke Rep Dup'; email = $repEmail; password = $initialPass } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body $dupBody -TimeoutSec 10
    Assert-Pass 'POST /api/auth/register duplicate email (409)' $false 'expected 409, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'POST /api/auth/register duplicate email (409)' ($code -eq 409) "status=$code"
  }

  # 4. Login wrong email & wrong password -> same generic 401 message
  $wrongEmailMsg = $null
  try {
    $badEmailBody = @{ email = "missing-$stamp@marketpulse.local"; password = $initialPass } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body $badEmailBody -TimeoutSec 10
    Assert-Pass 'POST /api/auth/login wrong email (401)' $false 'expected 401, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    $errBody = Get-ErrorBody $_
    $wrongEmailMsg = if ($errBody) { $errBody.message } else { '' }
    Assert-Pass 'POST /api/auth/login wrong email (401)' ($code -eq 401) "status=$code, message='$wrongEmailMsg'"
  }

  $wrongPassMsg = $null
  try {
    $badPassBody = @{ email = $repEmail; password = 'WrongPassword123!' } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body $badPassBody -TimeoutSec 10
    Assert-Pass 'POST /api/auth/login wrong password (401)' $false 'expected 401, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    $errBody = Get-ErrorBody $_
    $wrongPassMsg = if ($errBody) { $errBody.message } else { '' }
    Assert-Pass 'POST /api/auth/login wrong password + generic message' ($code -eq 401 -and -not [string]::IsNullOrWhiteSpace($wrongEmailMsg) -and $wrongEmailMsg -eq $wrongPassMsg) "status=$code, message='$wrongPassMsg'"
  }

  # 5. Valid login -> 200
  try {
    $loginBody = @{ email = $repEmail; password = $initialPass } | ConvertTo-Json
    $loginResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body $loginBody -TimeoutSec 10
    $repToken = $loginResp.data.token
    Assert-Pass 'POST /api/auth/login valid (200)' ($loginResp.success -eq $true -and -not [string]::IsNullOrWhiteSpace($repToken)) 'token issued'
  } catch {
    Assert-Pass 'POST /api/auth/login valid (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  $repHeaders = @{ Authorization = "Bearer $repToken" }

  # 6. GET /api/auth/me unauthenticated -> 401; authenticated -> 200
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/me" -Method Get -TimeoutSec 10
    Assert-Pass 'GET /api/auth/me without token (401)' $false 'expected 401, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'GET /api/auth/me without token (401)' ($code -eq 401) "status=$code"
  }

  try {
    $meResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/me" -Method Get -Headers $repHeaders -TimeoutSec 10
    Assert-Pass 'GET /api/auth/me with token (200)' ($meResp.success -eq $true -and $meResp.data.email -eq $repEmail) "role=$($meResp.data.role)"
  } catch {
    Assert-Pass 'GET /api/auth/me with token (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 7. PUT /api/auth/me (role escalation attempt ignored)
  try {
    $meUpdateBody = @{ name = 'Smoke Rep Renamed'; phone = '+91 9800000099'; role = 'Admin' } | ConvertTo-Json
    $meUpdateResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/me" -Method Put -Headers $repHeaders -ContentType 'application/json' -Body $meUpdateBody -TimeoutSec 10
    Assert-Pass 'PUT /api/auth/me blocks role escalation' ($meUpdateResp.data.name -eq 'Smoke Rep Renamed' -and $meUpdateResp.data.role -eq 'SalesRep') "name=$($meUpdateResp.data.name), role=$($meUpdateResp.data.role)"
  } catch {
    Assert-Pass 'PUT /api/auth/me blocks role escalation' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 8. PUT /api/auth/password (wrong currentPassword -> 400; valid -> 200; login with new password)
  try {
    $badPwdChange = @{ currentPassword = 'IncorrectCurrentPassword'; newPassword = $updatedPass } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/auth/password" -Method Put -Headers $repHeaders -ContentType 'application/json' -Body $badPwdChange -TimeoutSec 10
    Assert-Pass 'PUT /api/auth/password wrong currentPassword (400)' $false 'expected 400, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'PUT /api/auth/password wrong currentPassword (400)' ($code -eq 400) "status=$code"
  }

  try {
    $goodPwdChange = @{ currentPassword = $initialPass; newPassword = $updatedPass } | ConvertTo-Json
    $pwdResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/password" -Method Put -Headers $repHeaders -ContentType 'application/json' -Body $goodPwdChange -TimeoutSec 10
    Assert-Pass 'PUT /api/auth/password valid (200)' ($pwdResp.success -eq $true) 'password changed'
  } catch {
    Assert-Pass 'PUT /api/auth/password valid (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  try {
    $reloginBody = @{ email = $repEmail; password = $updatedPass } | ConvertTo-Json
    $reloginResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType 'application/json' -Body $reloginBody -TimeoutSec 10
    $repToken = $reloginResp.data.token
    $repHeaders = @{ Authorization = "Bearer $repToken" }
    Assert-Pass 'POST /api/auth/login with new password (200)' ($reloginResp.success -eq $true) 'new password accepted'
  } catch {
    Assert-Pass 'POST /api/auth/login with new password (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 9. POST /api/auth/logout -> 200
  try {
    $logoutResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/logout" -Method Post -Headers $repHeaders -TimeoutSec 10
    Assert-Pass 'POST /api/auth/logout (200)' ($logoutResp.success -eq $true) 'client-side logout ok'
  } catch {
    Assert-Pass 'POST /api/auth/logout (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 10. Non-Admin blocked from /api/users (403)
  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/users" -Method Get -Headers $repHeaders -TimeoutSec 10
    Assert-Pass 'GET /api/users as SalesRep (403)' $false 'expected 403, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'GET /api/users as SalesRep (403)' ($code -eq 403) "status=$code"
  }

  # 11. Bootstrap temporary Admin user for Admin + Company RBAC verification
  $adminBody = @{ name = 'Smoke Admin'; email = $adminEmail; password = $initialPass } | ConvertTo-Json
  $adminRegResp = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -ContentType 'application/json' -Body $adminBody -TimeoutSec 10
  $adminToken = $adminRegResp.data.token
  $adminHeaders = @{ Authorization = "Bearer $adminToken" }

  $helperRes = Invoke-SmokeHelper @('set-role', $adminEmail, 'Admin')
  if ($helperRes.ExitCode -ne 0) {
    throw "Failed to promote temporary smoke Admin user: $($helperRes.Output)"
  }
  Wait-DatabaseConnected
  Start-Sleep -Seconds 1

  # 12. Admin GET /api/users -> 200
  try {
    $usersResp = Invoke-RestMethod -Uri "$baseUrl/api/users?limit=10" -Method Get -Headers $adminHeaders -TimeoutSec 10
    Assert-Pass 'GET /api/users as Admin (200)' ($usersResp.success -eq $true -and $usersResp.data.total -ge 2) "total=$($usersResp.data.total)"
  } catch {
    Assert-Pass 'GET /api/users as Admin (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  # 13. PATCH /api/users/:id/role invalid enum -> 400
  try {
    $badRoleBody = @{ role = 'SuperAdmin' } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/users/$repId/role" -Method Patch -Headers $adminHeaders -ContentType 'application/json' -Body $badRoleBody -TimeoutSec 10
    Assert-Pass 'PATCH /api/users/:id/role invalid enum (400)' $false 'expected 400, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'PATCH /api/users/:id/role invalid enum (400)' ($code -eq 400) "status=$code"
  }

  # 14. Company RBAC across MarketingManager, SalesRep, SalesManager, Admin
  # Admin creates 1 unassigned company + 1 company assigned to $repId
  $unassignedBody = @{ name = "Unassigned Jewels $stamp"; domain = "unassigned-$stamp.in" } | ConvertTo-Json
  $unassignedResp = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body $unassignedBody -TimeoutSec 10
  $unassignedCompanyId = $unassignedResp.data._id
  $createdCompanyIds += $unassignedCompanyId

  $assignedBody = @{ name = "Assigned Jewels $stamp"; domain = "assigned-$stamp.in"; assignedTo = $repId } | ConvertTo-Json
  $assignedResp = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $adminHeaders -ContentType 'application/json' -Body $assignedBody -TimeoutSec 10
  $assignedCompanyId = $assignedResp.data._id
  $createdCompanyIds += $assignedCompanyId

  # SalesRep: read assigned only, blocked from unassigned & writes
  try {
    $repListResp = Invoke-RestMethod -Uri "$baseUrl/api/companies?limit=20" -Method Get -Headers $repHeaders -TimeoutSec 10
    $ids = @($repListResp.data.companies | ForEach-Object { $_._id })
    Assert-Pass 'GET /api/companies as SalesRep (assigned only)' ($ids -contains $assignedCompanyId -and -not ($ids -contains $unassignedCompanyId)) "returned=$($ids.Count)"
  } catch {
    Assert-Pass 'GET /api/companies as SalesRep (assigned only)' $false "status=$(Get-HttpStatusCode $_)"
  }

  try {
    $null = Invoke-RestMethod -Uri "$baseUrl/api/companies/$unassignedCompanyId" -Method Get -Headers $repHeaders -TimeoutSec 10
    Assert-Pass 'GET /api/companies/:id unassigned as SalesRep (403)' $false 'expected 403, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'GET /api/companies/:id unassigned as SalesRep (403)' ($code -eq 403) "status=$code"
  }

  try {
    $repWriteBody = @{ name = 'Blocked Rep Co'; domain = "rep-blocked-$stamp.in" } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $repHeaders -ContentType 'application/json' -Body $repWriteBody -TimeoutSec 10
    Assert-Pass 'POST /api/companies as SalesRep (403)' $false 'expected 403, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'POST /api/companies as SalesRep (403)' ($code -eq 403) "status=$code"
  }

  # Promote to MarketingManager: read all, write 403
  $mktRoleResp = Invoke-RestMethod -Uri "$baseUrl/api/users/$repId/role" -Method Patch -Headers $adminHeaders -ContentType 'application/json' -Body (@{ role = 'MarketingManager' } | ConvertTo-Json) -TimeoutSec 10
  Assert-Pass 'PATCH /api/users/:id/role -> MarketingManager (200)' ($mktRoleResp.data.role -eq 'MarketingManager') "role=$($mktRoleResp.data.role)"

  try {
    $mktListResp = Invoke-RestMethod -Uri "$baseUrl/api/companies?limit=20" -Method Get -Headers $repHeaders -TimeoutSec 10
    Assert-Pass 'GET /api/companies as MarketingManager (200)' ($mktListResp.success -eq $true -and $mktListResp.data.total -ge 2) "total=$($mktListResp.data.total)"
  } catch {
    Assert-Pass 'GET /api/companies as MarketingManager (200)' $false "status=$(Get-HttpStatusCode $_)"
  }

  try {
    $mktWriteBody = @{ name = 'Blocked Mkt Co'; domain = "mkt-blocked-$stamp.in" } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $repHeaders -ContentType 'application/json' -Body $mktWriteBody -TimeoutSec 10
    Assert-Pass 'POST /api/companies as MarketingManager (403)' $false 'expected 403, got 2xx'
  } catch {
    $code = Get-HttpStatusCode $_
    Assert-Pass 'POST /api/companies as MarketingManager (403)' ($code -eq 403) "status=$code"
  }

  # Promote to SalesManager: read + write allowed
  $mgrRoleResp = Invoke-RestMethod -Uri "$baseUrl/api/users/$repId/role" -Method Patch -Headers $adminHeaders -ContentType 'application/json' -Body (@{ role = 'SalesManager' } | ConvertTo-Json) -TimeoutSec 10
  Assert-Pass 'PATCH /api/users/:id/role -> SalesManager (200)' ($mgrRoleResp.data.role -eq 'SalesManager') "role=$($mgrRoleResp.data.role)"

  try {
    $mgrWriteBody = @{ name = "Manager Jewels $stamp"; domain = "mgr-created-$stamp.in" } | ConvertTo-Json
    $mgrCreateResp = Invoke-RestMethod -Uri "$baseUrl/api/companies" -Method Post -Headers $repHeaders -ContentType 'application/json' -Body $mgrWriteBody -TimeoutSec 10
    $createdCompanyIds += $mgrCreateResp.data._id
    Assert-Pass 'POST /api/companies as SalesManager (201)' ($mgrCreateResp.success -eq $true) "created _id=$($mgrCreateResp.data._id)"
  } catch {
    Assert-Pass 'POST /api/companies as SalesManager (201)' $false "status=$(Get-HttpStatusCode $_)"
  }
} finally {
  $cleanupArgs = @('cleanup', "user:$repEmail", "user:$adminEmail")
  foreach ($cid in $createdCompanyIds) {
    if ($cid) {
      $cleanupArgs += "company:$cid"
    }
  }
  $null = Invoke-SmokeHelper $cleanupArgs
}

if ($failures -gt 0) {
  Write-Host "Auth smoke test completed with $failures failure(s)."
  exit 1
}

Write-Host 'Auth smoke test completed: all checks passed.'
exit 0
