@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC / Hybrid Auto-Server (v12.3)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_server.ps1"
echo.
echo [INFO] The server window has ended. Press any key to close this window.
pause
