# Start ITDMS production API + Web from packaged layout. No Windows service registration.
param(
  [string] $PackageRoot = 'C:\ITDMS',
  [string] $ApiEnvFile = "",
  [int] $ApiPort = 3000,
  [int] $WebPort = 3011
)

$ErrorActionPreference = "Stop"
$appRoot = Join-Path $PackageRoot "app"
$settingsPath=Join-Path $PackageRoot 'config\installation.json'
if(Test-Path -LiteralPath $settingsPath){
  $settings=Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json
  if(-not $PSBoundParameters.ContainsKey('ApiPort')){$ApiPort=[int]$settings.apiPort}
  if(-not $PSBoundParameters.ContainsKey('WebPort')){$WebPort=[int]$settings.webPort}
}
$nodeExe=Join-Path $PackageRoot 'runtime\node.exe'
if(-not (Test-Path -LiteralPath $nodeExe)){ $nodeExe=(Get-Command node -ErrorAction Stop).Source }
foreach($port in @($ApiPort,$WebPort)){
  if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw "Port $port already in use; no duplicate processes started"}
}
$logs = Join-Path $PackageRoot "logs"
New-Item -ItemType Directory -Force -Path $logs | Out-Null

if (-not $ApiEnvFile) {
  $ApiEnvFile = Join-Path $PackageRoot "config\api.env"
}
if (-not (Test-Path $ApiEnvFile)) {
  Write-Error "Missing api env: $ApiEnvFile"
}

# The explicit installation configuration is authoritative; never inherit a developer database.
foreach($key in @('DATABASE_URL','SESSION_SECRET','STORAGE_ROOT','ITDMS_ISSUANCE_TEMPLATE_PATH','ITDMS_RETURN_TEMPLATE_PATH','ITDMS_ACCEPTANCE_BUILD')){Remove-Item "env:$key" -ErrorAction SilentlyContinue}
$env:HOST='127.0.0.1'
Get-Content $ApiEnvFile | ForEach-Object {
  $t = $_.Trim()
  if (-not $t -or $t.StartsWith("#")) { return }
  $i = $t.IndexOf("=")
  if ($i -lt 1) { return }
  $k = $t.Substring(0, $i).Trim()
  $v = $t.Substring($i + 1).Trim().Trim('"').Trim("'")
  $v = $v -replace "REHEARSAL_ROOT", $PackageRoot
  Set-Item -Path "env:$k" -Value $v
}

if($env:HOST -notin @('127.0.0.1','localhost')){throw 'Standalone startup requires a loopback HOST'}
if(-not $env:DATABASE_URL -or -not $env:SESSION_SECRET -or -not $env:STORAGE_ROOT){throw 'Explicit database, session secret and persistent storage configuration required'}
$env:PORT = "$ApiPort"
$env:NODE_ENV = "production"
if (-not $env:ITDMS_ISSUANCE_TEMPLATE_PATH) { $env:ITDMS_ISSUANCE_TEMPLATE_PATH = Join-Path $PackageRoot "data\client-templates\Issuance.xlsx" }
if (-not $env:ITDMS_RETURN_TEMPLATE_PATH) { $env:ITDMS_RETURN_TEMPLATE_PATH = Join-Path $PackageRoot "data\client-templates\Return.xlsx" }
foreach ($templatePath in @($env:ITDMS_ISSUANCE_TEMPLATE_PATH, $env:ITDMS_RETURN_TEMPLATE_PATH)) {
  if (-not (Test-Path -LiteralPath $templatePath -PathType Leaf)) { throw "Official workbook template missing; configure template paths before startup" }
}
# Offline client PC: no outbound telemetry from Next.js.
$env:NEXT_TELEMETRY_DISABLED = "1"
# Reminder scheduler (expiry + quarterly maintenance) runs in-process in production unless config\api.env sets ITDMS_SCHEDULED_JOBS=0.

$webEnvPath = Join-Path $PackageRoot "config\web.env.local"
$env:ITDMS_API_URL = "http://127.0.0.1:${ApiPort}"
if (Test-Path -LiteralPath $webEnvPath) {
  Get-Content -LiteralPath $webEnvPath | ForEach-Object {
    if ($_ -match "^\s*ITDMS_API_URL=") { $env:ITDMS_API_URL = ($_ -split "=", 2)[1].Trim().Trim('"') }
  }
}
$proxyUri = [Uri]$env:ITDMS_API_URL
if ($proxyUri.Host -notin @('127.0.0.1','localhost') -or $proxyUri.Port -ne $ApiPort) {
  throw "web.env.local ITDMS_API_URL must match the local ApiPort before either service starts"
}
foreach ($artifact in @('apps\api\dist\index.js','apps\web\.next\BUILD_ID','node_modules\next\dist\bin\next')) {
  if (-not (Test-Path -LiteralPath (Join-Path $appRoot $artifact))) { throw "Packaged runtime artifact missing: $artifact" }
}

$apiPidFile = Join-Path $logs "itdms-api.pid"
$webPidFile = Join-Path $logs "itdms-web.pid"
if (Test-Path $apiPidFile) {
  $old = Get-Content $apiPidFile -ErrorAction SilentlyContinue
  if ($old -and (Get-Process -Id $old -ErrorAction SilentlyContinue)) {
    Write-Error "API already running PID $old — run stop-itdms-production.ps1 first"
  }
}

if (-not $env:DATABASE_URL) { throw "DATABASE_URL is required" }
$databaseUri = [Uri]$env:DATABASE_URL
if ($databaseUri.Scheme -notin @('postgres', 'postgresql') -or -not $databaseUri.Host) {
  throw "DATABASE_URL must identify a PostgreSQL host"
}
$databasePort = if ($databaseUri.Port -gt 0) { $databaseUri.Port } else { 5432 }
& (Join-Path $PSScriptRoot "wait-postgres.ps1") -DbHost $databaseUri.Host -Port $databasePort

$apiLog = Join-Path $logs "api.stdout.log"
$apiErr = Join-Path $logs "api.stderr.log"
$apiEntry = Join-Path $appRoot "apps\api\dist\index.js"
$apiProc = Start-Process -FilePath $nodeExe -ArgumentList ('"' + $apiEntry + '"') `
  -WorkingDirectory (Join-Path $appRoot "apps\api") `
  -RedirectStandardOutput $apiLog -RedirectStandardError $apiErr -PassThru -WindowStyle Hidden
$apiProc.Id | Set-Content $apiPidFile
@{ pid=$apiProc.Id; startedUtc=$apiProc.StartTime.ToUniversalTime().ToString('o'); entryPath=$apiEntry } | ConvertTo-Json | Set-Content ($apiPidFile + '.json')

Start-Sleep -Seconds 2
$ready = $null
for ($i = 0; $i -lt 20; $i++) {
  try {
    $ready = Invoke-RestMethod "http://127.0.0.1:${ApiPort}/api/v1/health/ready" -TimeoutSec 5
    if ($ready.success) { break }
  } catch {
    Start-Sleep -Seconds 1
  }
}
if (-not $ready.success) { if(-not $apiProc.HasExited){Stop-Process -InputObject $apiProc}; throw "API health failed after wait; only the newly started API was stopped" }

# The frontend proxy does not need database credentials or the API signing secret.
foreach($key in @('DATABASE_URL','SESSION_SECRET')){Remove-Item "env:$key" -ErrorAction SilentlyContinue}
$env:PORT = "$WebPort"
$webLog = Join-Path $logs "web.stdout.log"
$webErr = Join-Path $logs "web.stderr.log"
$webCwd = Join-Path $appRoot "apps\web"
$nextCli = Join-Path $appRoot "node_modules\next\dist\bin\next"
if (-not (Test-Path $nextCli)) {
  Write-Error "Packaged Next.js binary missing at $nextCli — re-run assemble-offline-package after npm ci && build"
}
$webProc = Start-Process -FilePath $nodeExe -ArgumentList ('"' + $nextCli + '"'), "start", "--hostname", "127.0.0.1", "-p", "$WebPort" `
  -WorkingDirectory $webCwd `
  -RedirectStandardOutput $webLog -RedirectStandardError $webErr -PassThru -WindowStyle Hidden
$webProc.Id | Set-Content $webPidFile
@{ pid=$webProc.Id; startedUtc=$webProc.StartTime.ToUniversalTime().ToString('o'); entryPath=$nextCli } | ConvertTo-Json | Set-Content ($webPidFile + '.json')

Write-Host "API PID $($apiProc.Id) port $ApiPort | Web PID $($webProc.Id) port $WebPort"
Write-Host "Browser: http://127.0.0.1:${WebPort}"

$webReady=$false
for($i=0;$i -lt 30;$i++){
  try{if((Invoke-WebRequest "http://127.0.0.1:$WebPort/login" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200){$webReady=$true;break}}catch{Start-Sleep -Milliseconds 500}
}
if(-not $webReady){
  foreach($owned in @($webProc,$apiProc)){if(-not $owned.HasExited){Stop-Process -InputObject $owned}}
  throw 'Frontend readiness failed; only newly started package processes stopped'
}
