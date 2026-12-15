# Windows installer check (CI). A computer that still has the old WebCAD installed gets Cadora:
#  - the old WebCAD install is removed, the settings/licence folder is kept;
#  - double-clicking a .dxf opens it in Cadora (file type points at Cadora.exe);
#  - "Always open with WebCAD" choices (Applications\WebCAD.exe) open Cadora too;
#  - uninstalling Cadora removes what it added.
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
function Unquote($s) { $s.Trim('"') }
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

# 1. The old WebCAD, as customers installed it before the rename.
Start-Process -FilePath $OldSetup -ArgumentList '/S' -Wait
$old = Uninst 'WebCAD'
Check ($null -ne $old) 'old WebCAD is installed'
$oldDir = Split-Path (Unquote $old.UninstallString)
Check (Test-Path (Join-Path $oldDir 'WebCAD.exe')) "WebCAD.exe is in $oldDir"
# Settings and licence live in the shared app folder; they must survive.
New-Item -ItemType Directory -Force -Path (Split-Path $settings) | Out-Null
$marker = Join-Path (Split-Path $settings) 'kept-by-installer.txt'
Set-Content -LiteralPath $marker -Value 'licence and settings live here'

# 2. Install Cadora over it.
Start-Process -FilePath $Setup -ArgumentList '/S' -Wait
$new = Uninst 'Cadora'
Check ($null -ne $new) 'Cadora is installed'
$dir = Unquote $new.InstallLocation
$exe = Join-Path $dir 'Cadora.exe'
Check (Test-Path $exe) "Cadora.exe is in $dir"
Check ($null -eq (Uninst 'WebCAD')) 'the old WebCAD uninstall entry is gone'
Check (-not (Test-Path (Join-Path $oldDir 'WebCAD.exe'))) 'the old WebCAD.exe is removed'
Check (Test-Path $marker) 'the settings/licence folder is kept'
foreach ($cls in 'DXF drawing', 'DWG drawing', 'Applications\Cadora.exe', 'Applications\WebCAD.exe') {
  $c = OpenCmd $cls
  Check ($c -like "*\Cadora.exe*") "$cls opens with Cadora.exe ($c)"
}
foreach ($ext in '.dxf', '.dwg') {
  $t = (Get-ItemProperty -LiteralPath "Registry::HKEY_CLASSES_ROOT\$ext" -ErrorAction SilentlyContinue).'(default)'
  Check ($t -like '* drawing') "$ext is a Cadora drawing type ($t)"
}

# 3. Double-click a drawing (ShellExecute "open", as Explorer does).
$a = NewDxf 'cadora-double-click.dxf'
Start-Process -FilePath $a
Check (Opened $a) 'double-clicking a .dxf opens it in Cadora'

# 4. A drawing set to "Always open with WebCAD", while Cadora is already running.
$b = NewDxf 'cadora-open-with-webcad.dxf'
$c = OpenCmd 'Applications\WebCAD.exe'
if ($c -match '^"([^"]+)"') { Start-Process -FilePath $Matches[1] -ArgumentList "`"$b`"" }
Check (Opened $b) '"open with WebCAD" opens the drawing in the running Cadora'
Get-Process -Name 'Cadora' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

# 5. Uninstall Cadora.
Start-Process -FilePath (Join-Path $dir 'uninstall.exe') -ArgumentList '/S', "_?=$dir" -Wait
Check ($null -eq (Uninst 'Cadora')) 'Cadora uninstall entry is gone'
Check (-not (Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\Applications\Cadora.exe')) 'Applications\Cadora.exe is removed'
Check (-not (Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\Applications\WebCAD.exe')) 'Applications\WebCAD.exe redirect is removed'

if ($script:fail) { throw "$($script:fail) installer check(s) failed" }
Write-Host 'Windows installer checks passed'
