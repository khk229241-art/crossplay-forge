@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Minecraft Command Assistant (command_block_ai)
cd /d "%~dp0"

rem Menu: [1] Natural language to command  [2] AI API setup  [3] Google search link + extract
rem       [4] Toggle ON/OFF  [5] Command block give command  [6] Quiet server help - Fan noise / Log spam  [0] Exit

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :MAIN
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :MAIN
goto :NOPY

:NOPY
echo ============================================================
echo   Python 3.8+ was not found.
echo   Install Python from https://www.python.org/downloads/
echo   and check "Add python.exe to PATH" during setup.
echo ============================================================
pause
goto :END

:MAIN
cls
%PY_CMD% "%~dp0command_assistant.py" --menu-banner
echo.
echo   [6] Quiet server help - Fan noise / Log spam
echo   [0] Exit
echo.
set "CHOICE="
set /p "CHOICE=Select 1-6 or 0: "
if "%CHOICE%"=="1" goto :CONVERT
if "%CHOICE%"=="2" goto :AISETUP
if "%CHOICE%"=="3" goto :GOOGLE
if "%CHOICE%"=="4" goto :TOGGLE
if "%CHOICE%"=="5" goto :CMDBLOCK
if "%CHOICE%"=="6" goto :QUIET
if "%CHOICE%"=="0" goto :END
echo.
echo Invalid choice. Enter a number from 0 to 6.
pause
goto :MAIN

:CONVERT
echo.
%PY_CMD% "%~dp0command_assistant.py" --interactive
echo.
pause
goto :MAIN

:AISETUP
echo.
%PY_CMD% "%~dp0command_assistant.py" --setup-ai
echo.
pause
goto :MAIN

:GOOGLE
echo.
%PY_CMD% "%~dp0command_assistant.py" --google-menu
echo.
pause
goto :MAIN

:TOGGLE
echo.
%PY_CMD% "%~dp0command_assistant.py" --toggle
echo.
pause
goto :MAIN

:CMDBLOCK
echo.
%PY_CMD% "%~dp0command_assistant.py" --command-block
echo.
pause
goto :MAIN

:QUIET
echo.
%PY_CMD% "%~dp0command_assistant.py" --quiet-help
echo.
echo   Quick notes:
echo   - Fan noise: lower view-distance to 6-8 and simulation-distance to 4-5
echo     in server.properties or the dashboard, or use low-power Eco mode.
echo   - Console log spam: if Can't keep up or Geyser/NetherNet warnings repeat,
echo     send the last 30 lines of server\logs\latest.log or one screenshot.
echo.
pause
goto :MAIN

:END
endlocal
exit /b 0
