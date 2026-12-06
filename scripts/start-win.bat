@echo off
setlocal
title AR Remote (android-remote)
cd /d "%~dp0"

set "PORT=8787"
if not "%AR_PORT%"=="" set "PORT=%AR_PORT%"

echo ==================================================
echo   AR Remote (android-remote) Portable
echo   Web Console: http://127.0.0.1:%PORT%
echo   Keep this window open while using AR Remote.
echo ==================================================
echo.

start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start "" "http://127.0.0.1:%PORT%""
"%~dp0bin\node.exe" "%~dp0server\index.mjs" --host 0.0.0.0 --port %PORT%
pause
