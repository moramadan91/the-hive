# Installs the package with a certificate made for this test, starts it as Windows does, and talks to its runner.
param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Only for a test computer: it trusts a new certificate' }
# A copy, so that the file for the Store stays without a signature.
$signed = Join-Path $env:RUNNER_TEMP 'store-test.msix'
Copy-Item $Package $signed -Force
$cert = New-SelfSignedCertificate -Type Custom -Subject 'CN=The Hive Test' -KeyUsage DigitalSignature `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
$file = Join-Path $env:RUNNER_TEMP 'store-test.cer'
Export-Certificate -Cert $cert -FilePath $file | Out-Null
Import-Certificate $file -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null
$signtool = Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/*/x64/signtool.exe" | Sort-Object FullName | Select-Object -Last 1
& $signtool.FullName sign /fd SHA256 /sha1 $cert.Thumbprint $signed
if ($LASTEXITCODE) { throw "signtool exited $LASTEXITCODE" }
Add-AppxPackage $signed
$installed = Get-AppxPackage 'TheHive.Test'
if (-not $installed) { throw 'The package is not installed' }
node (Join-Path $PSScriptRoot 'smoke.mjs') "$($installed.PackageFamilyName)!TheHive" $installed.InstallLocation
if ($LASTEXITCODE) { throw "smoke test exited $LASTEXITCODE" }
Remove-AppxPackage $installed.PackageFullName
