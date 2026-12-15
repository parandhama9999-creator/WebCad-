# Windows installer check (CI). A computer that still has the old WebCAD installed gets Cadora:
#  - the old WebCAD install is removed, the settings/licence folder is kept;
#  - double-clicking a .dxf opens it in Cadora, and "Open with" Cadora works;
#  - a computer where uninstalling WebCAD already deleted the drawing file types is repaired;
#  - uninstalling Cadora removes its "Open with" entry.
# A file counts as opened when Cadora adds it to its recent-files list (settings.json).
param(
  [Parameter(Mandatory = $true)] [string]$Setup,     # Cadora_x.y.z_x64-setup.exe just built
  [Parameter(Mandatory = $true)] [string]$OldSetup   # WebCAD_x.y.z_x64-setup.exe from an earlier release
)
$ErrorActionPreference = 'Stop'
$script:fail = 0
function Check($ok, $msg) { if ($ok) { Write-Host "PASS $msg" } else { Write-Host "FAIL $msg"; $script:fail++ } }
function OpenCmd($cls) { (Get-ItemProperty -LiteralPath "Registry::HKEY_CLASSES_ROOT\$cls\shell\open\command" -ErrorAction SilentlyContinue).'(default)' }
function Uninst($name) {
  foreach ($h in 'HKCU', 'HKLM') {
    $k = Get-ItemProperty -LiteralPath "$($h):\Software\Microsoft\Windows\CurrentVersion\Uninstall\$name" -ErrorAction SilentlyContinue
    if ($k) { return $k }
  }
  return $null
}
function Unquote($s) { "$s".Trim('"') }
$settings = Join-Path $env:APPDATA 'app.webcad.desktop\settings.json'
function Opened($file) {
  $name = [IO.Path]::GetFileName($file)
  for ($i = 0; $i -lt 90; $i++) {
    if ((Test-Path $settings) -and ((Get-Content $settings -Raw) -like "*$name*")) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}
function NewDxf($name) {
  $p = Join-Path $env:RUNNER_TEMP $name
  "0`nSECTION`n2`nENTITIES`n0`nLINE`n8`n0`n10`n0`n20`n0`n11`n100`n21`n50`n0`nENDSEC`n0`nEOF`n" | Set-Content -LiteralPath $p -NoNewline -Encoding ascii
  return $p
}
function CheckTypes($exe, $when) {
  foreach ($cls in 'DXF drawing', 'DWG drawing', "Applications\$([IO.Path]::GetFileName($exe))") {
    $c = OpenCmd $cls
    Check ($c -like "*$exe*") "$when $cls opens with $exe ($c)"
  }
  foreach ($ext in '.dxf', '.dwg') {
    $t = (Get-ItemProperty -LiteralPath "Registry::HKEY_CLASSES_ROOT\$ext" -ErrorAction SilentlyContinue).'(default)'
    Check ($t -like '* drawing') "$when $ext is a Cadora drawing type ($t)"
  }
}

# 1. The old WebCAD, as customers installed it before the rename.
Start-Process -FilePath $OldSetup -ArgumentList '/S' -Wait
$old = Uninst 'WebCAD'
Check ($null -ne $old) 'old WebCAD is installed'
$oldDir = Split-Path (Unquote $old.UninstallString)
$oldExe = Join-Path $oldDir $(if ($old.MainBinaryName) { $old.MainBinaryName } else { 'webcad-desktop.exe' })
Check (Test-Path $oldExe) "old WebCAD program is $oldExe"
# Settings and licence live in the shared app folder; they must survive.
New-Item -ItemType Directory -Force -Path (Split-Path $settings) | Out-Null
$marker = Join-Path (Split-Path $settings) 'kept-by-installer.txt'
Set-Content -LiteralPath $marker -Value 'licence and settings live here'

# 2. Install Cadora over it.
Start-Process -FilePath $Setup -ArgumentList '/S' -Wait
$new = Uninst 'Cadora'
Check ($null -ne $new) 'Cadora is installed'
$dir = Unquote $new.InstallLocation
$exe = Join-Path $dir $new.MainBinaryName
Check (Test-Path $exe) "Cadora program is $exe"
Check ($null -eq (Uninst 'WebCAD')) 'the old WebCAD uninstall entry is gone'
Check (-not (Test-Path $oldExe)) 'the old WebCAD program is removed'
Check (Test-Path $marker) 'the settings/licence folder is kept'
CheckTypes $exe 'after install:'

# 3. Double-click a drawing (ShellExecute "open", as Explorer does).
$a = NewDxf 'cadora-double-click.dxf'
Start-Process -FilePath $a
Check (Opened $a) 'double-clicking a .dxf opens it in Cadora'

# 4. "Open with" Cadora while Cadora is already running.
$b = NewDxf 'cadora-open-with.dxf'
$c = OpenCmd "Applications\$($new.MainBinaryName)"
if ($c -match '^"([^"]+)"') { Start-Process -FilePath $Matches[1] -ArgumentList "`"$b`"" }
Check (Opened $b) '"Open with" Cadora opens the drawing in the running Cadora'
Get-Process | Where-Object { $_.Path -eq $exe } | Stop-Process -Force
Start-Sleep -Seconds 2

# 5. The broken state of computers where WebCAD was uninstalled after Cadora was installed:
#    the drawing file types and the shared "Open with" entry are gone. Reinstalling repairs it.
foreach ($k in 'DXF drawing', 'DWG drawing', "Applications\$($new.MainBinaryName)") {
  foreach ($h in 'HKCU', 'HKLM') { Remove-Item -LiteralPath "$($h):\Software\Classes\$k" -Recurse -Force -ErrorAction SilentlyContinue }
}
Check ($null -eq (OpenCmd 'DXF drawing')) 'broken state: DXF drawing type deleted'
Start-Process -FilePath $Setup -ArgumentList '/S' -Wait
CheckTypes $exe 'after reinstall:'
$d = NewDxf 'cadora-after-repair.dxf'
Start-Process -FilePath $d
Check (Opened $d) 'after reinstall, double-clicking a .dxf opens it in Cadora'
Get-Process | Where-Object { $_.Path -eq $exe } | Stop-Process -Force
Start-Sleep -Seconds 2

# 6. Uninstall Cadora.
Start-Process -FilePath (Join-Path $dir 'uninstall.exe') -ArgumentList '/S', "_?=$dir" -Wait
Check ($null -eq (Uninst 'Cadora')) 'Cadora uninstall entry is gone'
Check (-not (Test-Path -LiteralPath "Registry::HKEY_CLASSES_ROOT\Applications\$($new.MainBinaryName)")) 'the "Open with" entry is removed'
Check (Test-Path $marker) 'uninstalling keeps the settings/licence folder'

if ($script:fail) { throw "$($script:fail) installer check(s) failed" }
Write-Host 'Windows installer checks passed'
