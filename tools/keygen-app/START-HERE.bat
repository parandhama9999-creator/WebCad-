@echo off
rem WebCAD Key Generator - double-click launcher (Windows, no terminal needed).
rem If the app is not built yet, this points you to the GitHub one-click build.
cd /d "%~dp0"
if exist "src-tauri\target\release\webcad-keygen.exe" (
  start "" "src-tauri\target\release\webcad-keygen.exe"
  exit /b
)
if exist "..\keygen-app-installer" (
  start "" "..\keygen-app-installer"
  exit /b
)
echo.
echo  WebCAD Key Generator is not built on this PC yet.
echo.
echo  Easiest way (no terminal needed):
echo    1. Open https://github.com/parandhama9999-creator/WebCad-
echo    2. Actions tab -^> "Build Key Generator (owner only)" -^> Run workflow
echo    3. When it finishes, download the Windows artifact and run its installer.
echo.
echo  After installing once, just double-click the "WebCAD Key Generator" icon.
echo.
pause
