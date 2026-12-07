# Preview only: client IT reviews and executes commands on the authorized client PC.
# No service is installed, started, stopped or modified by this script.
param(
  [switch] $WhatIfOnly = $true,
  [string] $PackageRoot = 'C:\ITDMS',
  [string] $NssmExe = 'C:\Tools\nssm\nssm.exe',
  [string] $NodeExe = "$env:ProgramFiles\nodejs\node.exe",
  [string] $PostgresService = 'postgresql-x64-18',
  [int] $WebPort = 3011
)
$ErrorActionPreference = 'Stop'
if ($WebPort -lt 1 -or $WebPort -gt 65535) { throw 'Invalid WebPort' }
# Values become printed PowerShell literals, never evaluated here.
function Quote([string] $value) { return "'" + $value.Replace("'", "''") + "'" }
$app = Join-Path $PackageRoot 'app'
$logs = Join-Path $PackageRoot 'logs'
$node = Quote $NodeExe
$nssm = Quote $NssmExe
$apiEnv = Join-Path $PackageRoot 'config\api.env'
$webEnv = Join-Path $PackageRoot 'config\web.env.local'
$apiEntry = Join-Path $app 'apps\api\dist\index.js'
$webEntry = Join-Path $app 'node_modules\next\dist\bin\next'
Write-Host 'PREVIEW ONLY. Node must support --env-file. Both config files must exist with approved production values.'
Write-Host 'Before start: configure dedicated least-privilege service identities in Services; grant config read, app read/execute and data/log write ACLs. Do not leave default LocalSystem identities.'
Write-Host "& $nssm install ITDMS-API $node $(Quote ('--env-file=' + $apiEnv)) $(Quote $apiEntry)"
Write-Host "& $nssm install ITDMS-Web $node $(Quote ('--env-file=' + $webEnv)) $(Quote $webEntry) start --hostname 127.0.0.1 --port $WebPort"
foreach ($name in @('ITDMS-API','ITDMS-Web')) {
  $dir = if ($name -eq 'ITDMS-API') { Join-Path $app 'apps\api' } else { Join-Path $app 'apps\web' }
  Write-Host "& $nssm set $name AppDirectory $(Quote $dir)"
  Write-Host "& $nssm set $name AppEnvironmentExtra 'NODE_ENV=production' 'NEXT_TELEMETRY_DISABLED=1'"
  Write-Host "& $nssm set $name Start SERVICE_AUTO_START"
  Write-Host "& $nssm set $name AppExit Default Restart"
  Write-Host "& $nssm set $name AppRestartDelay 5000"
  Write-Host "& $nssm set $name AppStdout $(Quote (Join-Path $logs ($name + '.log')))"
  Write-Host "& $nssm set $name AppStderr $(Quote (Join-Path $logs ($name + '.err.log')))"
  Write-Host "& $nssm set $name AppRotateFiles 1"
  Write-Host "& $nssm set $name AppRotateOnline 1"
  Write-Host "& $nssm set $name AppRotateBytes 10485760"
}
Write-Host "& $nssm set ITDMS-API DependOnService $(Quote $PostgresService)"
Write-Host "& $nssm set ITDMS-Web DependOnService ITDMS-API"
Write-Host 'No services registered. Confirm the actual PostgreSQL service name and automatic startup, then perform approved client-PC install/reboot/recovery UAT. Service dependency ordering alone does not prove HTTP readiness.'
