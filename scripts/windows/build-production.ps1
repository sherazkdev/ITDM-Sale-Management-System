# Build ITDMS for production on Windows. Does NOT reset the database or start services.
param(
  [string] $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [switch] $RunMigrations,
  [string] $ApiEnvFile = "",
  # Phase 11 — a verified backup is taken before any migration unless explicitly skipped.
  [switch] $SkipPreMigrationBackup,
  [string] $BackupDir = ""
)

$ErrorActionPreference = "Stop"
Set-Location $RepoRoot

Write-Host "Installing dependencies (npm ci)..."
npm ci
if ($LASTEXITCODE -ne 0) { throw "npm ci failed; build and migrations not attempted" }

Write-Host "Building API and Web..."
npm run build
if ($LASTEXITCODE -ne 0) { throw "Production build failed; migrations not attempted" }

if ($RunMigrations) {
  if (-not $ApiEnvFile) {
    Write-Error "RunMigrations requires -ApiEnvFile pointing to apps/api/.env (DATABASE_URL must target the intended database)."
  }
  if (-not (Test-Path $ApiEnvFile)) {
    Write-Error "ApiEnvFile not found: $ApiEnvFile"
  }
  Write-Host "Applying Prisma migrations (migrate deploy) — no data reset."
  Push-Location (Join-Path $RepoRoot "apps\api")
  $envContent = @(Get-Content $ApiEnvFile | Where-Object { $_ -match "^\s*DATABASE_URL=" })
  if (-not $envContent) { Pop-Location; throw "DATABASE_URL not found in $ApiEnvFile" }
  $pair = ($envContent[0] -split "=", 2)
  $env:DATABASE_URL = $pair[1].Trim().Trim('"').Trim("'")
  if (-not $SkipPreMigrationBackup) {
    Write-Host "Taking pre-migration backup (scripts/backup-itdms.mjs)..."
    if ($BackupDir) { $env:BACKUP_DIR = $BackupDir }
    elseif (-not $env:BACKUP_DIR) { $env:BACKUP_DIR = Join-Path $RepoRoot "backups" }
    node (Join-Path $RepoRoot "scripts\backup-itdms.mjs")
    if ($LASTEXITCODE -ne 0) {
      Pop-Location
      throw "Pre-migration backup failed (exit $LASTEXITCODE). Migrations NOT applied. Fix the backup or re-run with -SkipPreMigrationBackup after taking a manual backup."
    }
  } else {
    Write-Warning "Pre-migration backup skipped by operator (-SkipPreMigrationBackup)."
  }
  npx prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { Pop-Location; throw "prisma migrate deploy failed (exit $LASTEXITCODE) — restore from the pre-migration backup if the schema is inconsistent." }
  Pop-Location
}

Write-Host "Production build complete. Start API with: node apps/api/dist/index.js"
Write-Host "Start Web with: npm run start --workspace=@itdms/web (after apps/web/.env.local is configured)"
