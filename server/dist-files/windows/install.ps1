# Installs (or updates) the Billingua server on Windows as a service that starts with the computer.
# Run it by double-clicking install.bat, or from an administrator PowerShell:
#   .\install.ps1                # port 8080, reachable from your network
#   .\install.ps1 -Port 9000     # another port
#   .\install.ps1 -LocalOnly     # only this computer can open it
param(
    [ValidateRange(1, 65535)][int]$Port = 8080,
    [switch]$LocalOnly,
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host 'Billingua needs administrator rights to install. Please confirm the Windows prompt.'
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Port', $Port)
    if ($LocalOnly) { $argList += '-LocalOnly' }
    if ($NoBrowser) { $argList += '-NoBrowser' }
    Start-Process powershell.exe -Verb RunAs -ArgumentList $argList
    exit
}

$here = Split-Path -Parent $PSCommandPath
$exe = Join-Path $here 'billingua-server.exe'
if (-not (Test-Path $exe)) { throw 'billingua-server.exe was not found next to this script.' }

$name = 'Billingua'
$dest = Join-Path $env:ProgramFiles 'Billingua'
$bindHost = if ($LocalOnly) { '127.0.0.1' } else { '0.0.0.0' }

# Stop an older copy before replacing it.
$existing = Get-Service -Name $name -ErrorAction SilentlyContinue
if ($existing) {
    if ($existing.Status -ne 'Stopped') { Stop-Service -Name $name -Force; $existing.WaitForStatus('Stopped', '00:00:20') }
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -Force $exe (Join-Path $dest 'billingua-server.exe')
foreach ($f in 'uninstall.ps1', 'uninstall.bat', 'README.txt', 'LICENSE.txt') {
    $src = Join-Path $here $f
    if (Test-Path $src) { Copy-Item -Force $src (Join-Path $dest $f) }
}

$binPath = "`"$dest\billingua-server.exe`" -port $Port -host $bindHost"
if ($existing) {
    & sc.exe config $name binPath= $binPath start= auto | Out-Null
} else {
    New-Service -Name $name -BinaryPathName $binPath -DisplayName 'Billingua' -StartupType Automatic `
        -Description 'Billingua e-invoice studio. Serves the app to browsers on this computer and your network.' | Out-Null
}
# Run with the low-privilege Local Service account rather than SYSTEM, and let it write its log.
$dataDir = Join-Path $env:ProgramData 'Billingua'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
& icacls.exe $dataDir /grant '*S-1-5-19:(OI)(CI)M' /T /Q | Out-Null
& sc.exe config $name obj= 'NT AUTHORITY\LocalService' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not set the Billingua service account.' }
# Restart the service by itself if it ever stops unexpectedly.
& sc.exe failure $name reset= 86400 actions= restart/5000/restart/5000/restart/30000 | Out-Null

# Firewall: let devices on private (home/office) networks in, unless local-only.
Get-NetFirewallRule -DisplayName 'Billingua' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if (-not $LocalOnly) {
    New-NetFirewallRule -DisplayName 'Billingua' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
        -Profile Private, Domain -Program "$dest\billingua-server.exe" | Out-Null
}

Start-Service -Name $name

# Wait until it answers.
$url = "http://localhost:$Port/"
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
    try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "$($url)healthz" | Out-Null; $ok = $true } catch { Start-Sleep -Milliseconds 500 }
}
if (-not $ok) { throw "Billingua was installed but did not answer on port $Port. See $dataDir\billingua.log" }

# Shortcuts on the Start menu and the desktop.
$link = "[InternetShortcut]`r`nURL=$url`r`nIconFile=$dest\billingua-server.exe`r`nIconIndex=0`r`n"
Set-Content -Encoding ASCII -Path (Join-Path ([Environment]::GetFolderPath('CommonStartMenu')) 'Programs\Billingua.url') -Value $link
Set-Content -Encoding ASCII -Path (Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Billingua.url') -Value $link

# Show it in Settings > Apps so it can be removed like any other program.
$reg = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Billingua'
New-Item -Force -Path $reg | Out-Null
$version = (& "$dest\billingua-server.exe" -version) -replace '^billingua-server\s*', ''
Set-ItemProperty -Path $reg -Name DisplayName -Value 'Billingua'
Set-ItemProperty -Path $reg -Name DisplayVersion -Value $version
Set-ItemProperty -Path $reg -Name Publisher -Value 'Billingua'
Set-ItemProperty -Path $reg -Name InstallLocation -Value $dest
Set-ItemProperty -Path $reg -Name DisplayIcon -Value "$dest\billingua-server.exe"
Set-ItemProperty -Path $reg -Name UninstallString -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$dest\uninstall.ps1`""
Set-ItemProperty -Path $reg -Name NoModify -Value 1 -Type DWord
Set-ItemProperty -Path $reg -Name NoRepair -Value 1 -Type DWord

Write-Host ''
Write-Host 'Billingua is installed and running. It starts by itself whenever this computer starts.' -ForegroundColor Green
Write-Host ''
Write-Host 'Open it in a browser:'
Write-Host "  $url   (on this computer; there is also a Billingua shortcut on the desktop)"
if (-not $LocalOnly) {
    Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
        ForEach-Object { Write-Host "  http://$($_.IPAddress):$Port/   (from other devices on your network)" }
}
Write-Host ''
Write-Host 'To remove it: Settings > Apps > Billingua > Uninstall.'
if (-not $NoBrowser) { Start-Process $url }
Write-Host ''
Read-Host 'Press Enter to close this window'
