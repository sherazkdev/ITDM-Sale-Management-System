# Client IT only. Virtual service identities avoid stored service-account passwords.
param([string]$PackageRoot='C:\ITDMS',[Parameter(Mandatory=$true)][string]$NssmExe,[Parameter(Mandatory=$true)][string]$PostgresService,[switch]$Register,[ValidatePattern('^ITDMS(?:-[A-Za-z0-9]+)*$')][string]$ServicePrefix='ITDMS')
$ErrorActionPreference='Stop'
$apiService=$ServicePrefix+'-API'
$webService=$ServicePrefix+'-Web'
if(-not $Register){Write-Output 'PREVIEW: register ITDMS-API and ITDMS-Web with separate NT SERVICE identities; configure automatic start, PostgreSQL/API dependencies, restart recovery and rotating logs. No services changed. Client IT approval and -Register required.';exit 0}
$identity=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Service registration requires an authorized elevated IT operator'}
if(-not (Test-Path -LiteralPath $NssmExe)){throw 'Approved NSSM binary missing'}
if(Get-Service -Name $apiService,$webService -ErrorAction SilentlyContinue){throw 'ITDMS service already exists; no replacement performed'}
$pg=Get-CimInstance Win32_Service | Where-Object Name -EQ $PostgresService
if(-not $pg -or $pg.StartMode -ne 'Auto'){throw 'Approve/configure the actual PostgreSQL service for automatic startup first'}
$node=Join-Path $PackageRoot 'runtime\node.exe'
$app=Join-Path $PackageRoot 'app'
$config=Join-Path $PackageRoot 'config'
$logs=Join-Path $PackageRoot 'logs'
$settings=Get-Content -LiteralPath (Join-Path $config 'installation.json') -Raw | ConvertFrom-Json
foreach($file in @($node,(Join-Path $config 'api.env'),(Join-Path $config 'web.env.local'))){if(-not(Test-Path -LiteralPath $file)){throw 'Required installed configuration/runtime missing'}}
function Nssm([string[]]$Arguments){& $NssmExe @Arguments;if($LASTEXITCODE){throw 'NSSM operation failed; inspect registered services before retrying'}}
foreach($spec in @(@{Name=$apiService;Env='api.env';Entry='apps\api\dist\index.js';Cwd='apps\api';Dependency=$PostgresService},@{Name=$webService;Env='web.env.local';Entry='node_modules\next\dist\bin\next';Cwd='apps\web';Dependency=$apiService})){
  $name=$spec.Name
  $serviceArgs='--env-file="'+(Join-Path $config $spec.Env)+'" "'+(Join-Path $app $spec.Entry)+'"'
  if($name -eq $webService){$serviceArgs+=' start --hostname 127.0.0.1 --port '+$settings.webPort}
  Nssm -Arguments @('install',$name,$node,$serviceArgs)
  Nssm -Arguments @('set',$name,'ObjectName',"NT SERVICE\$name")
  Nssm -Arguments @('set',$name,'AppDirectory',(Join-Path $app $spec.Cwd))
  Nssm -Arguments @('set',$name,'AppEnvironmentExtra','NODE_ENV=production','NEXT_TELEMETRY_DISABLED=1')
  Nssm -Arguments @('set',$name,'Start','SERVICE_AUTO_START')
  Nssm -Arguments @('set',$name,'DependOnService',$spec.Dependency)
  Nssm -Arguments @('set',$name,'AppExit','Default','Restart')
  Nssm -Arguments @('set',$name,'AppRestartDelay','5000')
  Nssm -Arguments @('set',$name,'AppStdout',(Join-Path $logs "$name.stdout.log"))
  Nssm -Arguments @('set',$name,'AppStderr',(Join-Path $logs "$name.stderr.log"))
  Nssm -Arguments @('set',$name,'AppRotateFiles','1');Nssm -Arguments @('set',$name,'AppRotateOnline','1');Nssm -Arguments @('set',$name,'AppRotateBytes','10485760')
  foreach($dir in @($app,(Join-Path $PackageRoot 'runtime'))){
    & icacls.exe $dir /grant "NT SERVICE\${name}:(OI)(CI)RX" | Out-Null
    if($LASTEXITCODE){throw 'Service read ACL failed'}
  }
  & icacls.exe $config /grant "NT SERVICE\${name}:RX" | Out-Null
  if($LASTEXITCODE){throw 'Service config traversal ACL failed'}
  & icacls.exe (Join-Path $config $spec.Env) /grant "NT SERVICE\${name}:R" | Out-Null
  if($LASTEXITCODE){throw 'Service env file ACL failed'}
  & icacls.exe $logs /grant "NT SERVICE\${name}:(OI)(CI)M" | Out-Null
  if($LASTEXITCODE){throw 'Service log ACL failed'}
}
& icacls.exe (Join-Path $PackageRoot 'data') /grant "NT SERVICE\${apiService}:(OI)(CI)M" | Out-Null
if($LASTEXITCODE){throw 'API storage ACL failed'}
Write-Output 'Services registered, not started. Review ACLs/identities and run Start-Service ITDMS-API then ITDMS-Web; verify health, restart, database reconnect and authorized reboot.'
