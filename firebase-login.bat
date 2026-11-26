@echo off
rem Signs in to Firebase again (use this if deploy.bat says "credentials are no longer valid").
cd /d "%~dp0"
call scripts\prepare.cmd || goto :error
echo.
echo A browser window will open. Sign in with the Google account that owns the Firebase project and click Allow.
call npx -y firebase-tools@latest login --reauth || goto :error
echo.
echo Signed in. Now double-click deploy.bat to publish.
pause
exit /b 0

:error
echo.
echo Something went wrong. Copy the messages above and send them to Claude.
pause
exit /b 1
