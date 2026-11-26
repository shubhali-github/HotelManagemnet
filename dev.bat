@echo off
rem Runs Hotel Manager on this computer at http://localhost:5173 (Ctrl+C to stop).
rem Phones on the same Wi-Fi can open the "Network:" address that is printed below.
cd /d "%~dp0"
call scripts\prepare.cmd || goto :error
echo.
call npm run dev
pause
exit /b 0

:error
echo.
echo Something went wrong. Copy the messages above and send them to Claude.
pause
exit /b 1
