# Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
# Authenticode-signs one file for the Tauri build (bundle.windows.signCommand runs this for
# WebCAD.exe and for every installer). The provider is chosen by WEBCAD_SIGN_PROVIDER:
#   trusted  - Microsoft Azure Trusted Signing   (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET,
#                                                 TRUSTED_SIGNING_ENDPOINT, TRUSTED_SIGNING_ACCOUNT, TRUSTED_SIGNING_PROFILE)
#   esigner  - SSL.com eSigner cloud certificate  (ESIGNER_USERNAME, ESIGNER_PASSWORD, ESIGNER_TOTP_SECRET, ESIGNER_CREDENTIAL_ID)
#   pfx      - a .pfx file in the job (WINDOWS_PFX_PATH, WINDOWS_PFX_PASSWORD)
# No secret is ever printed. The script fails the build if the file is not validly signed afterwards.
param([Parameter(Mandatory = $true)][string]$File)
$ErrorActionPreference = 'Stop'
$timestamp = if ($env:WEBCAD_TIMESTAMP_URL) { $env:WEBCAD_TIMESTAMP_URL } else { 'http://timestamp.digicert.com' }
$provider = $env:WEBCAD_SIGN_PROVIDER
Write-Host "Signing $(Split-Path $File -Leaf) with provider '$provider'"

function Find-SignTool {
  $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
  $tool = Get-ChildItem -Path $kits -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match '\\x64\\' } | Sort-Object FullName -Descending | Select-Object -First 1
  if (-not $tool) { throw 'signtool.exe was not found (Windows SDK).' }
  return $tool.FullName
}

switch ($provider) {
  'trusted' {
    & trusted-signing-cli -e $env:TRUSTED_SIGNING_ENDPOINT -a $env:TRUSTED_SIGNING_ACCOUNT -c $env:TRUSTED_SIGNING_PROFILE -d 'WebCAD' $File
    if ($LASTEXITCODE -ne 0) { throw "Trusted Signing failed ($LASTEXITCODE)" }
  }
  'esigner' {
    $tool = $env:ESIGNER_TOOL_DIR
    if (-not $tool -or -not (Test-Path (Join-Path $tool 'CodeSignTool.bat'))) { throw 'CodeSignTool is not installed (ESIGNER_TOOL_DIR).' }
    $out = Join-Path $env:RUNNER_TEMP ('signed-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $out | Out-Null
    Push-Location $tool
    try {
      & .\CodeSignTool.bat sign "-credential_id=$($env:ESIGNER_CREDENTIAL_ID)" "-username=$($env:ESIGNER_USERNAME)" "-password=$($env:ESIGNER_PASSWORD)" "-totp_secret=$($env:ESIGNER_TOTP_SECRET)" "-input_file_path=$File" "-output_dir_path=$out" | Out-Host
      if ($LASTEXITCODE -ne 0) { throw "eSigner signing failed ($LASTEXITCODE)" }
    } finally { Pop-Location }
    Copy-Item -Force (Join-Path $out (Split-Path $File -Leaf)) $File
  }
  'pfx' {
    $signtool = Find-SignTool
    & $signtool sign /fd sha256 /td sha256 /tr $timestamp /f $env:WINDOWS_PFX_PATH /p $env:WINDOWS_PFX_PASSWORD /d 'WebCAD' $File
    if ($LASTEXITCODE -ne 0) { throw "signtool failed ($LASTEXITCODE)" }
  }
  default { throw "Unknown WEBCAD_SIGN_PROVIDER '$provider' (use trusted, esigner or pfx)." }
}

$sig = Get-AuthenticodeSignature -FilePath $File
if ($sig.Status -ne 'Valid') { throw "Signature check failed for ${File}: $($sig.Status) $($sig.StatusMessage)" }
Write-Host "Signed: $(Split-Path $File -Leaf) by $($sig.SignerCertificate.Subject)"
