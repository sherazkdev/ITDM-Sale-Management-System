param([string]$PackageRoot='C:\ITDMS',[string]$DesktopDirectory=[Environment]::GetFolderPath('Desktop'))
$ErrorActionPreference='Stop'
$launcher=Join-Path $PackageRoot 'app\scripts\windows\launch-client.ps1'
if(-not (Test-Path -LiteralPath $launcher -PathType Leaf)){throw 'Installed launcher missing'}
if(-not (Test-Path -LiteralPath $DesktopDirectory -PathType Container)){throw 'Desktop directory missing'}
$shortcutPath=Join-Path $DesktopDirectory 'ITDMS.lnk'
if(Test-Path -LiteralPath $shortcutPath){throw 'ITDMS shortcut already exists; review it instead of overwriting'}
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath="$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$shortcut.Arguments="-NoProfile -WindowStyle Hidden -File `"$launcher`" -PackageRoot `"$PackageRoot`""
$shortcut.WorkingDirectory=$PackageRoot
$shortcut.IconLocation="$env:SystemRoot\System32\shell32.dll,14"
$shortcut.Description='ITDMS local application (services must be running)'
$shortcut.WindowStyle=7
$shortcut.Save()
Write-Output "Created $shortcutPath"
