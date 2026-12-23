@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne v12.5 - Bluetooth Remote Bridge, RFCOMM channel 4
cd /d "%~dp0"

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN
goto :NO_PY

:RUN
if not exist "%~dp0bluetooth_bridge.py" goto :NO_BRIDGE
%PY_CMD% "%~dp0bluetooth_bridge.py"
echo.
pause
exit /b 0

:NO_BRIDGE
echo [ERROR] bluetooth_bridge.py was not found.
pause
exit /b 1

:NO_PY
echo [ERROR] Python 3.8 or newer is required.
echo [FIX] Install from https://www.python.org/downloads/ and check "Add python.exe to PATH".
pause
exit /b 1
