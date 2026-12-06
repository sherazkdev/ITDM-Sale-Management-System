param(
  [string] $PackageRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\rehearsal\offline-pack")).Path
)
$ErrorActionPreference = 'Stop'
$logs = Join-Path $PackageRoot "logs"
foreach ($name in @("itdms-api.pid", "itdms-web.pid")) {
  $f = Join-Path $logs $name
  if (-not (Test-Path $f)) { continue }
  $receiptPath = $f + '.json'
  if (-not (Test-Path -LiteralPath $receiptPath)) { throw "Missing process identity receipt; refusing to stop a process using only a possibly stale PID" }
  $receipt = Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json
  $procId = [int](Get-Content -LiteralPath $f)
  if ($procId -ne [int]$receipt.pid) { throw "PID and receipt mismatch; no process stopped" }
  $process = Get-Process -Id $procId -ErrorAction SilentlyContinue
  if (-not $process) { Write-Host "Recorded process no longer exists; files retained for review"; continue }
  $expectedEntry = if ($name -eq 'itdms-api.pid') { Join-Path $PackageRoot 'app\apps\api\dist\index.js' } else { Join-Path $PackageRoot 'app\node_modules\next\dist\bin\next' }
  $actual = Get-CimInstance Win32_Process -Filter "ProcessId=$procId"
  if ([IO.Path]::GetFullPath($receipt.entryPath) -ne [IO.Path]::GetFullPath($expectedEntry) -or $process.StartTime.ToUniversalTime().ToString('o') -ne $receipt.startedUtc -or -not $actual.CommandLine.Contains($expectedEntry)) {
    throw "Process identity does not match this package; no process stopped"
  }
  Stop-Process -InputObject $process
  Write-Host "Stopped verified package PID $procId ($name); receipt retained"
}
