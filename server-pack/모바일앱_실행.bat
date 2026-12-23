@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne v12.3 - Phone Remote Bridge, HTTP 8765 / UDP 8766
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"

rem Phone remote bridge v12.3
rem - Uses ports different from the dashboard viewer.py port 8787, so both can run together.
rem - The security PIN is stored in mobile_config.json and kept across runs.
rem - To issue a new PIN, run this launcher with --reset-pin.

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN
goto :NO_PY

:RUN
if not exist "%~dp0mobile_bridge.py" goto :NO_BRIDGE
echo [v12.3] Starting the phone remote bridge... HTTP 8765 / UDP 8766
%PY_CMD% "%~dp0mobile_bridge.py" %*
echo.
echo [INFO] Bridge closed. Press any key to close this window.
pause
exit /b 0

:NO_BRIDGE
echo [ERROR] mobile_bridge.py was not found.
echo [FIX] Extract the zip file completely into a folder, then run this file again.
pause
exit /b 1

:NO_PY
echo [ERROR] Python 3.8 or newer is required.
echo [FIX] Install from https://www.python.org/downloads/ and check "Add python.exe to PATH".
pause
exit /b 1
