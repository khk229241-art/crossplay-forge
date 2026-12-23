@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Server - Safe Stop and Backup (v12.5)
cd /d "%~dp0"

cls
echo ================================================================
echo   CrossPlay Server - Safe Stop and Backup - v12.5
echo ================================================================
echo.
echo   * Saves the world and stops the server safely. Recommended.
echo   * Creates a world backup before stopping.
echo.

set "PS1=%~dp0tools\oneclick_ctl.ps1"
if not exist "%PS1%" goto :NO_PS1
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Action stop-backup
exit /b %errorlevel%

:NO_PS1
echo [ERROR] tools\oneclick_ctl.ps1 was not found.
echo         Check that the zip file was completely extracted.
echo.
echo [Manual steps]
echo    1. On the dashboard Backup tab, press Create Backup Now.
echo    2. On the dashboard first screen, press the Safe Stop button.
echo    3. If only the server console window is open, type stop in that window.
echo    Closing the console window with X may lose unsaved world data.
pause
exit /b 1
