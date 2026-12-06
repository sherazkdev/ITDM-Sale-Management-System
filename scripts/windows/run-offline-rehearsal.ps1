# Wave 6 isolated offline production rehearsal (dev machine — NOT client PC).
param(
  [string] $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [string] $PackageRoot = (Join-Path $RepoRoot "rehearsal\offline-pack"),
  [switch] $SkipAssemble,
  [switch] $SkipBuildPackage,
  [string] $IssuanceTemplatePath = "",
  [string] $ReturnTemplatePath = ""
)

$ErrorActionPreference = "Stop"
Set-Location $RepoRoot

foreach ($required in @('ADMIN_DATABASE_URL', 'REHEARSAL_DATABASE_URL', 'REHEARSAL_SESSION_SECRET', 'REHEARSAL_SEED_USER', 'REHEARSAL_SEED_PASSWORD')) {
  if (-not [Environment]::GetEnvironmentVariable($required)) { throw "Explicit $required is required; no default database or credentials are used" }
}
$adminUri = [Uri]$env:ADMIN_DATABASE_URL
$targetUri = [Uri]$env:REHEARSAL_DATABASE_URL
$targetName = $targetUri.AbsolutePath.TrimStart('/')
if ($targetName -notmatch '^itdms_deploy_rehearsal_[a-z0-9_]+$' -or $targetUri.Host -notin @('127.0.0.1','localhost') -or $targetUri.Port -eq 5433 -or $targetUri.Host -ne $adminUri.Host -or $targetUri.Port -ne $adminUri.Port -or $adminUri.AbsolutePath -ne '/postgres') {
  throw "Requires a new rehearsal database on the same explicit local admin endpoint; personal5433 forbidden"
}
$env:REHEARSAL_DB_NAME = $targetName
if ($env:REHEARSAL_SESSION_SECRET.Length -lt 32) { throw "Rehearsal secret must be at least32 characters" }

if (-not $SkipAssemble) {
  & (Join-Path $PSScriptRoot "assemble-offline-package.ps1") -RepoRoot $RepoRoot -PackageRoot $PackageRoot -SkipBuild:$SkipBuildPackage -IssuanceTemplatePath $IssuanceTemplatePath -ReturnTemplatePath $ReturnTemplatePath
}

$rehearsalSecret = $env:REHEARSAL_SESSION_SECRET

$configDir = Join-Path $PackageRoot "config"
$apiEnv = Join-Path $configDir "api.env"
$template = Get-Content (Join-Path $RepoRoot "deploy\windows\env.rehearsal.example") -Raw
$template = $template -replace "REHEARSAL_ROOT", ($PackageRoot -replace "\\", "/")
$template = [regex]::Replace($template, '(?m)^DATABASE_URL=.*$', [System.Text.RegularExpressions.MatchEvaluator]{ param($match) 'DATABASE_URL=' + $env:REHEARSAL_DATABASE_URL })
$template = $template -replace "REHEARSAL_REPLACE_WITH_32_PLUS_RANDOM_CHARS", $rehearsalSecret
Set-Content -Path $apiEnv -Value $template -NoNewline

$webEnv = Join-Path $configDir "web.env.local"
@"
ITDMS_API_URL=http://127.0.0.1:3010
ITDMS_SESSION_COOKIE_NAME=itdms_session
"@ | Set-Content $webEnv

node (Join-Path $RepoRoot "scripts\windows\ensure-rehearsal-database.mjs")
if ($LASTEXITCODE -ne 0) { throw "Database creation refused or failed; migrations and seed not attempted" }

Push-Location (Join-Path $PackageRoot "app\apps\api")
Get-Content $apiEnv | ForEach-Object {
  if ($_ -match "^\s*DATABASE_URL=") {
    $env:DATABASE_URL = ($_ -split "=", 2)[1].Trim().Trim('"')
  }
}
npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Migration failed; seed and startup not attempted" }
$seedUser = $env:REHEARSAL_SEED_USER
$seedPass = $env:REHEARSAL_SEED_PASSWORD
$env:SEED_ADMIN_USERNAME = $seedUser
$env:SEED_ADMIN_PASSWORD = $seedPass
npx prisma db seed 2>&1 | Out-Host
$seedExit = $LASTEXITCODE
Remove-Item Env:SEED_ADMIN_USERNAME -ErrorAction SilentlyContinue
Remove-Item Env:SEED_ADMIN_PASSWORD -ErrorAction SilentlyContinue
Pop-Location
if ($seedExit -ne 0) { throw "Seed failed; services not started" }

& (Join-Path $PSScriptRoot "start-itdms-production.ps1") -PackageRoot $PackageRoot -ApiEnvFile $apiEnv

$env:ITDMS_API_URL = "http://127.0.0.1:3010"
$smokeUser = $seedUser
$smokePass = $seedPass
$env:ITDMS_SMOKE_USER = $smokeUser
$env:ITDMS_SMOKE_PASSWORD = $smokePass
node (Join-Path $RepoRoot "scripts\windows\verify-wave5-report-exports.mjs")

Write-Host "Rehearsal stack running on http://127.0.0.1:3012 — stop with stop-itdms-production.ps1"
Write-Host "REHEARSAL_ADMIN_USER=$seedUser"
Write-Host "Use the rehearsal password supplied through your environment; it is not printed."
