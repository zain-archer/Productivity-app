$ErrorActionPreference = 'Stop'
$destination = Join-Path $env:RUNNER_TEMP 'Focus365-Installed'
$version = (Get-Content package.json | ConvertFrom-Json).version
$installer = (Resolve-Path "release/FOCUS-365-Setup-$version.exe").Path
$process = Start-Process -FilePath $installer -ArgumentList @('/S', "/D=$destination") -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Installer failed: $($process.ExitCode)" }
$exe = Join-Path $destination 'FOCUS 365.exe'
if (-not (Test-Path $exe)) { throw 'Installed executable not found' }
$desktopShortcut = Get-ChildItem -Path ([Environment]::GetFolderPath('Desktop')) -Filter '*FOCUS*365*.lnk'
$startShortcut = Get-ChildItem -Path ([Environment]::GetFolderPath('Programs')) -Filter '*FOCUS*365*.lnk' -Recurse
if (-not $desktopShortcut) { throw 'Desktop shortcut was not created' }
if (-not $startShortcut) { throw 'Start menu shortcut was not created' }
$env:FOCUS365_EXECUTABLE = $exe
npx playwright test --config playwright.electron.config.ts --reporter=list,html,github
if ($LASTEXITCODE -ne 0) { throw 'Installed application test failed' }
$uninstaller = Join-Path $destination 'Uninstall FOCUS 365.exe'
if (-not (Test-Path $uninstaller)) { throw 'Uninstaller not found' }
$process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
if ($process.ExitCode -ne 0) { throw "Uninstaller failed: $($process.ExitCode)" }
# NSIS's temporary uninstaller process may finish cleanup after its launcher returns.
$deadline = (Get-Date).AddSeconds(30)
while ((Test-Path $exe) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 500 }
if (Test-Path $exe) { throw 'Uninstallation did not remove the executable' }
Write-Host 'Installer, desktop shortcut, Start menu shortcut, installed offline launch, and uninstaller verified.'
