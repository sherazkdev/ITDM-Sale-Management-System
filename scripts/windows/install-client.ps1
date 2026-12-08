# Explicit first-install operation. No service registration, system policy change or reboot.
param([string]$PackageRoot='C:\ITDMS',[string]$Database='itdms_client',[string]$DatabaseRole='itdms_runtime',[int]$PostgresPort=5432,[int]$ApiPort=3000,[int]$WebPort=3011,[switch]$Initialize,[PSCredential]$PostgresCredential,[PSCredential]$AdministratorCredential)
$ErrorActionPreference='Stop'
$node=Join-Path $PackageRoot 'runtime\node.exe'
if(-not (Test-Path -LiteralPath $node)){throw 'Bundled Node runtime missing'}
& $node (Join-Path $PackageRoot 'app\scripts\windows\client-manifest.mjs') verify $PackageRoot
if($LASTEXITCODE){throw 'Package verification failed'}
if(-not $Initialize){Write-Output 'Integrity passed. Use -Initialize only for an approved NEW local database.';exit 0}
foreach($rel in @('config','data','data\storage\private','data\backups','logs')){New-Item -ItemType Directory -Force -Path (Join-Path $PackageRoot $rel) | Out-Null}
$owner=[Security.Principal.WindowsIdentity]::GetCurrent().User
foreach($rel in @('config','data','logs')){
  $acl=New-Object Security.AccessControl.DirectorySecurity
  $acl.SetOwner($owner);$acl.SetAccessRuleProtection($true,$false)
  foreach($sid in @($owner,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'),[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))}
  Set-Acl -LiteralPath (Join-Path $PackageRoot $rel) -AclObject $acl
}
# Runtime and executable source must not be writable by ordinary client users.
foreach($rel in @('app','runtime')){
  $acl=New-Object Security.AccessControl.DirectorySecurity
  $acl.SetOwner($owner);$acl.SetAccessRuleProtection($true,$false)
  foreach($sid in @($owner,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'),[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))}
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-5-32-545'),'ReadAndExecute','ContainerInherit,ObjectInherit','None','Allow'))
  Set-Acl -LiteralPath (Join-Path $PackageRoot $rel) -AclObject $acl
}
if(-not $PostgresCredential){$pgUser=Read-Host 'Local PostgreSQL installation owner username';$pgSecret=Read-Host 'Local PostgreSQL installation owner password' -AsSecureString;$PostgresCredential=[PSCredential]::new($pgUser,$pgSecret)}
if(-not $AdministratorCredential){$username=Read-Host 'New ITDMS administrator username';$adminSecret=Read-Host 'Unique ITDMS administrator password (at least 16 characters)' -AsSecureString;$AdministratorCredential=[PSCredential]::new($username,$adminSecret)}
$pgUser=$PostgresCredential.UserName;$pgSecret=$PostgresCredential.Password
$username=$AdministratorCredential.UserName;$adminSecret=$AdministratorCredential.Password
try{
  $pgPassword=[Net.NetworkCredential]::new('',$pgSecret).Password
  $env:ITDMS_SETUP_ADMIN_URL='postgresql://'+[Uri]::EscapeDataString($pgUser)+':'+[Uri]::EscapeDataString($pgPassword)+'@127.0.0.1:'+ $PostgresPort+'/postgres'
  $env:ITDMS_SETUP_USERNAME=$username
  $env:ITDMS_SETUP_PASSWORD=[Net.NetworkCredential]::new('',$adminSecret).Password
  $env:ITDMS_SETUP_DATABASE=$Database;$env:ITDMS_SETUP_ROLE=$DatabaseRole
  $env:ITDMS_SETUP_API_PORT="$ApiPort";$env:ITDMS_SETUP_WEB_PORT="$WebPort"
  & $node (Join-Path $PackageRoot 'app\scripts\windows\initialize-client.mjs') $PackageRoot
  if($LASTEXITCODE){throw 'First installation failed; preserve files/database for diagnosis. Do not reset or retry over it.'}
}finally{
  foreach($key in @('ITDMS_SETUP_ADMIN_URL','ITDMS_SETUP_USERNAME','ITDMS_SETUP_PASSWORD','ITDMS_SETUP_DATABASE','ITDMS_SETUP_ROLE','ITDMS_SETUP_API_PORT','ITDMS_SETUP_WEB_PORT')){Remove-Item "env:$key" -ErrorAction SilentlyContinue}
  $pgPassword=$null
}
Write-Output 'Initialized. Register reviewed services with client IT, or use the manual start script. Create the shortcut as the normal client user after health verification.'
