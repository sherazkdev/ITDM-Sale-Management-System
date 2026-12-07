# Assemble offline-capable ITDMS package after production build (Wave 6).
# Does NOT modify itdms_dev, register services, or start production automatically.
param(
  [string] $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [string] $PackageRoot = (Join-Path $RepoRoot "rehearsal\offline-pack"),
  [switch] $SkipBuild,
  [string] $IssuanceTemplatePath = "",
  [string] $ReturnTemplatePath = ""
)

$ErrorActionPreference = "Stop"
Set-Location $RepoRoot
if (Test-Path -LiteralPath $PackageRoot) { throw "Package target already exists; choose a new empty destination to preserve existing data." }
foreach ($templatePath in @($IssuanceTemplatePath, $ReturnTemplatePath)) {
  if (-not $templatePath -or -not (Test-Path -LiteralPath $templatePath -PathType Leaf)) { throw "Explicit verified IssuanceTemplatePath and ReturnTemplatePath are required; templates remain outside Git" }
}
$resolvedRepo = [IO.Path]::GetFullPath($RepoRoot).TrimEnd('\')
$resolvedPackage = [IO.Path]::GetFullPath($PackageRoot).TrimEnd('\')
if ($resolvedPackage.StartsWith($resolvedRepo + '\', [StringComparison]::OrdinalIgnoreCase) -and -not $resolvedPackage.StartsWith($resolvedRepo + '\rehearsal\', [StringComparison]::OrdinalIgnoreCase)) {
  throw "Nested package output must be under excluded rehearsal directory to prevent recursive copying"
}

if (-not $SkipBuild) {
  & (Join-Path $PSScriptRoot "build-production.ps1") -RepoRoot $RepoRoot
}

$appDest = Join-Path $PackageRoot "app"
$dataDest = Join-Path $PackageRoot "data"
$configDest = Join-Path $PackageRoot "config"
$logsDest = Join-Path $PackageRoot "logs"
$installDest = Join-Path $PackageRoot "install"
foreach ($d in @($appDest, $dataDest, $configDest, $logsDest, $installDest, (Join-Path $dataDest "storage\private"), (Join-Path $dataDest "backups"))) {
  New-Item -ItemType Directory -Force -Path $d | Out-Null
}
# New package only: secrets, records and logs must not inherit broad drive-level access.
# A different service account must be explicitly granted access by the installation operator.
$ownerSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
foreach ($privateDir in @($configDest, $dataDest, $logsDest)) {
  $privateAcl = New-Object Security.AccessControl.DirectorySecurity
  $privateAcl.SetOwner($ownerSid)
  $privateAcl.SetAccessRuleProtection($true, $false)
  foreach ($sid in @($ownerSid, [Security.Principal.SecurityIdentifier]::new('S-1-5-18'), [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
    $privateAcl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $privateDir -AclObject $privateAcl
}

$robocopyArgs = @(
  $RepoRoot,
  $appDest,
  "/E",
  "/XD", "rehearsal", ".git", "node_modules\.cache", "apps\api\storage", "apps\api\storage-test", "apps\api\storage-staging",
  "backups", "backups-rotation-test", ".reference", "apps\web\.next-acceptance", "apps\web\.next-acceptance-next", "apps\api\dist-acceptance", "apps\web\test-results", "apps\web\test-results-resumed", "apps\web\playwright-report", "apps\web\e2e\.auth",
  "apps\web\.next-acceptance-3", "apps\web\.next-acceptance-4", "apps\web\.next-acceptance-5", "apps\api\dist-acceptance-3", "apps\api\dist-acceptance-4", "apps\api\dist-acceptance-5", "apps\api\dist-live-corrections", "dist-acceptance",
  "data", "storage", "storage-test", "storage-staging", "deploy\free-tier", "requirements", ".codex", ".idea",
  "/XF", ".env*", "*.uri", "*.log"
)
# Scope exclusions to exact repository paths; bare 'storage'/'data' would also
# remove application source modules and dependency resources with those names.
$inDirectoryExclusions = $false
$robocopyArgs = $robocopyArgs | ForEach-Object {
  if ($_ -eq '/XD') { $inDirectoryExclusions = $true; $_ }
  elseif ($_ -eq '/XF') { $inDirectoryExclusions = $false; $_ }
  elseif ($inDirectoryExclusions -and -not [IO.Path]::IsPathRooted($_)) { Join-Path $RepoRoot $_ }
  else { $_ }
}
& robocopy @robocopyArgs /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit $LASTEXITCODE" }

Copy-Item (Join-Path $RepoRoot "deploy\windows\*.example") $configDest -Force
New-Item -ItemType Directory -Force -Path (Join-Path $installDest "scripts") | Out-Null
Copy-Item (Join-Path $RepoRoot "scripts\windows\*") (Join-Path $installDest "scripts") -Force
$templateDest = Join-Path $dataDest "client-templates"
New-Item -ItemType Directory -Path $templateDest | Out-Null
Copy-Item -LiteralPath $IssuanceTemplatePath -Destination (Join-Path $templateDest "Issuance.xlsx")
Copy-Item -LiteralPath $ReturnTemplatePath -Destination (Join-Path $templateDest "Return.xlsx")

node (Join-Path $RepoRoot "scripts\windows\write-package-manifest.mjs") $appDest
if ($LASTEXITCODE -ne 0) { throw "Package manifest failed; package is not verified" }

Write-Host "Package assembled at: $PackageRoot"
Write-Host "Configure: $configDest\env.rehearsal.example -> api.env (rehearsal) or production templates"
