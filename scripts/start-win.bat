@echo off
REM CatEacc/android-remote | https://github.com/CatEacc/android-remote
setlocal
chcp 65001 >nul
title AR Remote - CatEacc
cd /d "%~dp0"
"%~dp0bin\node.exe" "%~dp0scripts\win-launcher.mjs"
pause
