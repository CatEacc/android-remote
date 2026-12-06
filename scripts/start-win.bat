@echo off
setlocal
chcp 65001 >nul
title AR Remote (android-remote)
cd /d "%~dp0"
"%~dp0bin\node.exe" "%~dp0scripts\win-launcher.mjs"
pause
