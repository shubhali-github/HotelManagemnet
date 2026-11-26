@echo off
rem Publishes only firestore.rules (do this once before first use, and after editing the rules).
cd /d "%~dp0"
findstr /c:"YOUR_FIREBASE_PROJECT_ID" .firebaserc >nul 2>nul
if not errorlevel 1 (
  echo Open .firebaserc and replace YOUR_FIREBASE_PROJECT_ID with your Firebase project id first.
  goto :error
)
call scripts\prepare.cmd || goto :error
call npx -y firebase-tools@latest login || goto :error
call npx -y firebase-tools@latest deploy --only firestore || goto :error
echo Rules published.
pause
exit /b 0

:error
echo.
echo Something went wrong. Copy the messages above and send them to Claude.
pause
exit /b 1
