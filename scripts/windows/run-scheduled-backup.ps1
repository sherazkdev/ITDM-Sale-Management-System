# Wrapper for weekly ITDMS backup — operator must schedule via Task Scheduler separately.
# Does not delete data outside BACKUP_DIR rotation rules in backup-itdms.mjs.
param(
  [string] $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [string] $EnvFile = "",
  [switch] $IncludeStorage
)

$ErrorActionPreference = "Stop"
Set-Location $RepoRoot
if ($EnvFile -and -not (Test-Path -LiteralPath $EnvFile -PathType Leaf)) { throw "Requested EnvFile does not exist; refusing fallback to inherited configuration" }

if ($EnvFile -and (Test-Path $EnvFile)) {
  $backupKeys = @('DATABASE_URL', 'BACKUP_DIR', 'STORAGE_ROOT', 'ITDMS_BACKUP_RETAIN_LOCAL', 'ITDMS_BACKUP_INCLUDE_STORAGE', 'ITDMS_BACKUP_ALLOW_PRUNE', 'ITDMS_BACKUP_MIN_FREE_BYTES')
  # Explicit configuration must never fall back to another inherited database or pruning policy.
  foreach ($key in $backupKeys) { [Environment]::SetEnvironmentVariable($key, $null, 'Process') }
  Get-Content $EnvFile | ForEach-Object {
    $t = $_.Trim()
    if (-not $t -or $t.StartsWith("#")) { return }
    $i = $t.IndexOf("=")
    if ($i -lt 1) { return }
    $k = $t.Substring(0, $i).Trim()
    $v = $t.Substring($i + 1).Trim().Trim('"').Trim("'")
    if ($k -in $backupKeys) {
      Set-Item -Path "env:$k" -Value $v
    }
  }
}

if (-not $env:DATABASE_URL) {
  Write-Error "DATABASE_URL not set. Pass -EnvFile with DATABASE_URL or set environment before running."
}
if (-not $env:BACKUP_DIR) {
  $env:BACKUP_DIR = Join-Path $RepoRoot "backups"
  Write-Host "BACKUP_DIR default: $($env:BACKUP_DIR)"
}
if ($IncludeStorage -or $env:ITDMS_BACKUP_INCLUDE_STORAGE -eq '1') {
  if (-not $env:STORAGE_ROOT -or -not (Test-Path -LiteralPath $env:STORAGE_ROOT -PathType Container)) { throw "IncludeStorage requires an existing explicit STORAGE_ROOT" }
  $env:ITDMS_BACKUP_INCLUDE_STORAGE = "1"
}

$logDir = Join-Path $env:BACKUP_DIR "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$runLog = Join-Path $logDir ("backup-" + [Guid]::NewGuid().ToString('N') + ".log")
node (Join-Path $RepoRoot "scripts\backup-itdms.mjs") 2>&1 | Tee-Object -FilePath $runLog
$backupExit = $LASTEXITCODE
Write-Host "Backup log: $runLog"
exit $backupExit
