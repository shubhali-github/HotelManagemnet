@echo off
rem Makes this window use a Node.js 24 that belongs to this project only (kept in
rem %LOCALAPPDATA%\HotelManager\node24), then installs the npm packages.
rem Your other projects keep using the Node.js installed on this computer.
rem Run from the project folder: scripts\prepare.cmd   (used by dev.bat and deploy.bat)

set "CM_NODE=%LOCALAPPDATA%\HotelManager\node24"
if not exist "%CM_NODE%\node.exe" (
  echo Setting up Node.js 24 for this project only. One-time download of about 30 MB...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0get-node.ps1" -Dest "%CM_NODE%" -Major 24
  if errorlevel 1 exit /b 1
)
set "PATH=%CM_NODE%;%PATH%"
set "npm_config_prefix=%CM_NODE%"
for /f "delims=" %%v in ('node -v') do echo Using Node.js %%v for this project.
for /f "delims=" %%v in ('npm -v') do echo Using npm %%v.

echo Installing packages...
call npm install
if errorlevel 1 exit /b 1
exit /b 0
