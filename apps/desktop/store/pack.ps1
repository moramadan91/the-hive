# Makes The-Hive.msix from the files of the last `tauri build`. The Store signs it, so it has no signature here.
# The three identity values come from Partner Center. The defaults are for tests only.
param(
  [Parameter(Mandatory)][string]$Out,
  [string]$Name = 'TheHive.Test',
  [string]$Publisher = 'CN=The Hive Test',
  [string]$PublisherName = 'The Hive Test'
)
$ErrorActionPreference = 'Stop'
$tauri = Join-Path $PSScriptRoot '../src-tauri'
$release = Join-Path $tauri 'target/release'
$version = (Get-Content (Join-Path $tauri 'tauri.conf.json') -Raw | ConvertFrom-Json).version
$files = Join-Path $Out 'files'
if (Test-Path $files) { Remove-Item $files -Recurse -Force }
New-Item $files -ItemType Directory -Force | Out-Null
Copy-Item (Join-Path $release 'the-hive-desktop.exe') $files
Copy-Item (Join-Path $tauri 'resources') (Join-Path $files 'resources') -Recurse
Copy-Item (Join-Path $PSScriptRoot 'Assets') (Join-Path $files 'Assets') -Recurse
$manifest = Get-Content (Join-Path $PSScriptRoot 'AppxManifest.xml') -Raw
$values = @{ NAME = $Name; PUBLISHER = $Publisher; PUBLISHER_NAME = $PublisherName; VERSION = "$version.0" }
foreach ($key in $values.Keys) {
  $manifest = $manifest.Replace("{{$key}}", [Security.SecurityElement]::Escape($values[$key]))
}
Set-Content (Join-Path $files 'AppxManifest.xml') $manifest -Encoding utf8
$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/*/x64/makeappx.exe" | Sort-Object FullName | Select-Object -Last 1
if (-not $makeappx) { throw 'makeappx.exe not found: install the Windows SDK' }
& $makeappx.FullName pack /d $files /p (Join-Path $Out 'The-Hive.msix') /o | Select-Object -Last 5
if ($LASTEXITCODE) { throw "makeappx exited $LASTEXITCODE" }
