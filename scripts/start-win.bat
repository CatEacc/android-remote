@echo off
chcp 65001 >nul
title AR远控 (android-remote)
cd /d "%~dp0"

set "PORT=8787"
if not "%AR_PORT%"=="" set "PORT=%AR_PORT%"

echo ==================================================
echo   AR远控 (android-remote) 绿色免安装版
echo   控制台地址: http://127.0.0.1:%PORT%
echo   提示: 保持此窗口运行，关闭窗口即停止服务
echo ==================================================
echo.

start "" "http://127.0.0.1:%PORT%"
"%~dp0bin\node.exe" "%~dp0server\index.mjs" --host 0.0.0.0 --port %PORT%
pause
