# Documents Task Scheduler weekly backup — does NOT register unless -Register switch.
param(
  [switch] $Register,
  [string] $PackageRoot = "C:\ITDMS",
  [string] $TaskName = "ITDMS-Weekly-Backup",
  [string] $RunAsUser = $env:USERNAME,
  [ValidateSet('Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday')]
  [string] $Day,
  [string] $Time,
  [string] $ExpectedTimeZoneId
)
$ErrorActionPreference = 'Stop'

$script = Join-Path $PackageRoot "install\scripts\run-scheduled-backup.ps1"
$envFile = Join-Path $PackageRoot "config\api.env"
$appRoot = Join-Path $PackageRoot "app"
$arguments = "-NoProfile -File `"$script`" -RepoRoot `"$appRoot`" -EnvFile `"$envFile`" -IncludeStorage"
$action = "powershell.exe $arguments"

Write-Host "Weekly backup action:"
Write-Host $action
Write-Host "Prerequisites: pg_dump in PATH, BACKUP_DIR in api.env, D17 client approval"

if (-not $Register) {
  Write-Host "Pass -Register to create Task Scheduler entry (not run during Wave 6 prep)."
  exit 0
}

if (-not $Day -or $Time -notmatch '^(?:[01]\d|2[0-3]):[0-5]\d$' -or -not $ExpectedTimeZoneId) {
  throw 'Registration requires approved -Day, -Time HH:mm and -ExpectedTimeZoneId; no schedule was registered.'
}
if ((Get-TimeZone).Id -ne $ExpectedTimeZoneId) { throw 'Windows timezone differs from approved schedule; no task registered.' }
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $Day -At ([DateTime]::Today.Add([TimeSpan]::Parse($Time)))
$act = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arguments -WorkingDirectory $appRoot
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName $TaskName -Action $act -Trigger $trigger -Settings $settings -User $RunAsUser -RunLevel Limited
Write-Host "Registered $TaskName"
