@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne v12.3 - Auto Diagnostic
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN_DIAG
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN_DIAG
goto :NO_PY

:RUN_DIAG
if not exist "%~dp0error_advisor.py" goto :NO_DIAG_FILE
echo [v12.3] Checking environment and settings automatically. Please wait...
echo.
%PY_CMD% "%~dp0error_advisor.py" %*
echo.
pause
exit /b 0

:NO_DIAG_FILE
echo [ERROR] error_advisor.py was not found.
echo [FIX] Extract the zip file completely into a folder, then run this file again.
pause
exit /b 1

:NO_PY
echo [ERROR] Real Python 3.8 or newer is not installed or not on PATH.
echo [FIX] Install from https://www.python.org/downloads/ and check "Add python.exe to PATH".
echo [NOTE] See the required items and notes guide txt for details.
pause
exit /b 1
