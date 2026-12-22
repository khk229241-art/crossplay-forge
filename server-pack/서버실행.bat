@echo off
chcp 65001 >nul
title PaperMC / Hybrid Auto-Server (v12.2)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_server.ps1"
echo.
echo [안내] 서버 실행 창이 끝났습니다. 창을 닫으려면 아무 키나 누르세요.
pause
