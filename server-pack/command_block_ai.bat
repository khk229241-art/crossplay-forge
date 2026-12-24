@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Forge - Command Block AI
cd /d "%~dp0"

rem ======================================================================
rem  CrossPlay Forge - Command Assistant (command_block_ai.bat)
rem  [1] Natural language to command   [2] AI API setup (optional)
rem  [3] Google search link + extract  [4] Toggle feature ON/OFF
rem  [5] Command block give command    [6] Quiet server help - 2 topics
rem  [0] Exit
rem ======================================================================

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
echo   [!] PREREQUISITE MISSING - Python 3.8+ was not found
echo ============================================================
echo.
echo   Install Python from https://www.python.org/downloads/
echo   and check "Add python.exe to PATH" during setup.
echo.
pause
goto :END

:MAIN
cls
%PY_CMD% "%~dp0command_assistant.py" --menu-banner
echo.
echo   ============================================================
echo     QUICK MENU - press 1-6, or 0 to exit
echo   ============================================================
echo.
echo     [RECOMMENDED]  [1] Natural language to command
echo     [RECOMMENDED]  [2] AI API setup - optional, OpenAI or Ollama
echo                    [3] Google search link + extract command
echo.
echo     [SETTINGS]     [4] Toggle feature ON/OFF
echo                    [5] Command block give command
echo.
echo     [HELP]         [6] Quiet server help - 2 topics
echo                          Fan noise / Console log spam
echo.
echo     [EXIT]         [0] Exit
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
echo   Invalid choice. Enter a number from 0 to 6.
pause
goto :MAIN

:CONVERT
echo.
echo   ============================================================
echo     [1] Natural language to command  [RECOMMENDED]
echo   ============================================================
echo.
%PY_CMD% "%~dp0command_assistant.py" --interactive
echo.
echo   Tip: type a request such as - give me speed 2 for 30 seconds
pause
goto :MAIN

:AISETUP
echo.
echo   ============================================================
echo     [2] AI API setup - optional  [RECOMMENDED]
echo   ============================================================
echo.
%PY_CMD% "%~dp0command_assistant.py" --setup-ai
echo.
pause
goto :MAIN

:GOOGLE
echo.
echo   ============================================================
echo     [3] Google search link + extract command
echo   ============================================================
echo.
%PY_CMD% "%~dp0command_assistant.py" --google-menu
echo.
pause
goto :MAIN

:TOGGLE
echo.
echo   ============================================================
echo     [4] Toggle feature ON/OFF
echo   ============================================================
echo.
%PY_CMD% "%~dp0command_assistant.py" --toggle
echo.
pause
goto :MAIN

:CMDBLOCK
echo.
echo   ============================================================
echo     [5] Command block give command
echo   ============================================================
echo.
%PY_CMD% "%~dp0command_assistant.py" --command-block
echo.
pause
goto :MAIN

:QUIET
echo.
echo   ============================================================
echo     [6] Quiet server help - 2 topics only
echo   ============================================================
echo.
%PY_CMD% "%~dp0command_assistant.py" --quiet-help
echo.
echo   ------------------------------------------------------------
echo     QUICK NOTES
echo   ------------------------------------------------------------
echo   [1] Fan noise
echo       Lower view-distance to 6-8 and simulation-distance to 4-5
echo       in server.properties or the dashboard, or use low-power Eco mode.
echo   [2] Console log spam
echo       If Can't keep up or Geyser/NetherNet warnings repeat, send the
echo       last 30 lines of server\logs\latest.log or one screenshot.
echo.
pause
goto :MAIN

:END
endlocal
exit /b 0
