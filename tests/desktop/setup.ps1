# Sets the desktop cat up the way a person does, then removes him, and checks that nothing is left. For a spare machine.
$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'LifeDashboardCat'; $link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Life dashboard cat.lnk'
function Run($keys) { $keys | powershell.exe -NoProfile -ExecutionPolicy Bypass -File public/desktop-cat.ps1 | Out-Host }
Run @('')
$hello = Invoke-RestMethod 'http://127.0.0.1:47315/hello' -Method Post -Body '{}' -Headers @{ Origin = 'https://hush3649.github.io' } -UseBasicParsing
if ($hello.v -ne 1 -or $hello.out) { throw 'not awake' }
if (-not (Test-Path $link) -or -not (Test-Path "$folder/desktop-cat.ps1")) { throw 'not installed' }
Run @('', '') # again, over the top
$null = Invoke-RestMethod 'http://127.0.0.1:47315/hello' -Method Post -Body '{}' -Headers @{ Origin = 'https://hush3649.github.io' } -UseBasicParsing
Run @('R', '')
if ((Test-Path $link) -or (Test-Path $folder)) { throw "left behind: $(Get-ChildItem $folder -Force)" }
if (Get-NetTCPConnection -LocalPort 47315 -State Listen -ErrorAction SilentlyContinue) { throw 'still listening' }
'Setting up and removing passed'
