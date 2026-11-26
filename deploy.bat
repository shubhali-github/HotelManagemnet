@echo off
rem Builds Hotel Manager and publishes the website + Firestore rules to Firebase.
cd /d "%~dp0"
findstr /c:"YOUR_FIREBASE_PROJECT_ID" .firebaserc >nul 2>nul
if not errorlevel 1 (
  echo Open .firebaserc and replace YOUR_FIREBASE_PROJECT_ID with your Firebase project id first.
  goto :error
)
call scripts\prepare.cmd || goto :error

echo.
echo Checking Firebase login. The first time, a browser window opens: sign in with the
echo Google account that owns the Firebase project and click Allow.
call npx -y firebase-tools@latest login || goto :error

echo.
echo Building and publishing...
call npm run build || goto :error
call npx -y firebase-tools@latest deploy --only hosting,firestore || goto :error

echo.
echo Done. The app is live at https://^<your-project-id^>.web.app
echo On a phone: open that link in Chrome, then menu ^> "Add to Home screen".
pause
exit /b 0

:error
echo.
echo Something went wrong. Copy the messages above and send them to Claude.
pause
exit /b 1
