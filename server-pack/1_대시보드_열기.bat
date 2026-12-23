@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Server - Open Dashboard (v12.5)
cd /d "%~dp0"

echo ================================================================
echo   Open Dashboard - the server does not start automatically
echo ================================================================
echo.
if not exist "%~dp0viewer.py" goto :MISSING

call :FIND_PY
if not defined PY_CMD goto :NO_PY

if not exist "%~dp0logs" mkdir "%~dp0logs"
echo [INFO] Starting the dashboard. If it is already running, the browser is just reopened...
echo [%date% %time%] dashboard launcher bat - viewer.py start>> "%~dp0logs\launcher_log.txt"
%PY_CMD% "%~dp0viewer.py"
echo.
echo [INFO] Dashboard window closed. Press any key to close this window.
pause
exit /b 0

:NO_PY
echo [ERROR] Python 3.8 or newer is required.
echo [FIX] Install from https://www.python.org/downloads/ and check "Add python.exe to PATH".
echo [ALT] To run only the server without the dashboard, double-click the server-only launcher bat.
pause
exit /b 1

:MISSING
echo [ERROR] viewer.py was not found. Check that the zip was fully extracted.
pause
exit /b 1

:FIND_PY
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD exit /b 0
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
exit /b 0
