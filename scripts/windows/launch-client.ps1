param([string]$PackageRoot='C:\ITDMS',[switch]$CheckOnly)
$ErrorActionPreference='Stop'
try {
  $settings=Get-Content -LiteralPath (Join-Path $PackageRoot 'app\client-ports.json') -Raw | ConvertFrom-Json
  $api=Invoke-RestMethod "http://127.0.0.1:$($settings.apiPort)/api/v1/health/ready" -TimeoutSec 8
  if(-not $api.success){throw 'API database health check failed'}
  $url="http://127.0.0.1:$($settings.webPort)"
  $web=Invoke-WebRequest "$url/login" -UseBasicParsing -TimeoutSec 8
  if($web.StatusCode -ne 200){throw 'Web service not ready'}
  if(-not $CheckOnly){Start-Process $url}
  Write-Output 'ITDMS is ready'
} catch {
  if(-not $CheckOnly){Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('ITDMS is unavailable. Ask your IT operator to check PostgreSQL, ITDMS-API and ITDMS-Web services and the installation logs. No duplicate processes were started.','ITDMS') | Out-Null}
  Write-Error 'ITDMS readiness failed; check installation and service logs.'
  exit 1
}
