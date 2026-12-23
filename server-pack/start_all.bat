@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne Launcher v12.5
cd /d "%~dp0"

if not exist "%~dp0logs" mkdir "%~dp0logs"
if not exist "%~dp0logs\error_reports" mkdir "%~dp0logs\error_reports"

:MENU
cls
echo ============================================================
echo   PaperMC PC AllInOne Launcher v12.5
echo   Start and manage your Minecraft crossplay server easily.
echo ============================================================
echo.
echo   [1] [Recommended] Start Dashboard   - PC control panel, http://127.0.0.1:8787
echo   [2] Start server only               - start_server.ps1 console
echo   [3] Mobile remote bridge            - Wi-Fi, HTTP 8765 / UDP 8766
echo   [4] Bluetooth remote bridge         - RFCOMM channel 4
echo   [5] Auto error and environment check - error_advisor.py
echo   [6] Resource pack auto converter    - java_packs to bedrock_packs
echo   [7] PC mod .jar analyzer            - asset extract / AI rebuild draft
echo   [8] Firewall rules: add             - TCP 25565 / UDP+TCP 19132
echo   [9] Firewall rules: remove
echo   [10] Open guides                    - starter guide / topic html / PaperMC guide
echo   [0] Exit
echo.
echo   * Dashboard 8787 and mobile remote 8765 use different ports and can run together.
echo.
set "MENU="
set /p "MENU=Enter a number and press Enter. Empty = 1: "
if not defined MENU set "MENU=1"

if "%MENU%"=="1" goto :DASHBOARD
if "%MENU%"=="2" goto :SERVER_ONLY
if "%MENU%"=="3" goto :MOBILE_BRIDGE
if "%MENU%"=="4" goto :BT_BRIDGE
if "%MENU%"=="5" goto :DIAG
if "%MENU%"=="6" goto :PACK_CONV
if "%MENU%"=="7" goto :MOD_CONV
if "%MENU%"=="8" goto :FIREWALL_ADD
if "%MENU%"=="9" goto :FIREWALL_DEL
if "%MENU%"=="10" goto :DOCS
if "%MENU%"=="0" goto :END
echo.
echo [INFO] Enter a number between 0 and 10.
pause
goto :MENU

:DASHBOARD
call :FIND_PY
if not defined PY_CMD goto :NO_PY_DASH
echo [%date% %time%] start_all.bat - dashboard start %PY_CMD%>> "%~dp0logs\launcher_log.txt"
echo.
echo [v12.5] Starting Python control panel, auto log saving, and auto error diagnosis...
echo        Use the browser page that opens. Closing this window stops the dashboard.
echo.
%PY_CMD% "%~dp0viewer.py"
set "EXITCODE=%errorlevel%"
if not "%EXITCODE%"=="0" goto :PY_CRASH
echo [%date% %time%] viewer.py exited normally>> "%~dp0logs\launcher_log.txt"
pause
goto :MENU

:NO_PY_DASH
echo [%date% %time%] Python 3.8+ not found - opening static HTML mode>> "%~dp0logs\launcher_log.txt"
echo.
echo [WARN] Real Python 3.8 or newer was not found. Auto server control and log saving are limited.
echo [FIX] Install from https://www.python.org/downloads/ and check "Add python.exe to PATH".
echo       Turning off python.exe and python3.exe app execution aliases may also help.
echo [INFO] Opening dashboard.html preview and the starter guide now.
start "" "%~dp0dashboard.html"
for %%F in ("%~dp01*.txt") do start "" "%%~fF"
pause
goto :MENU

:PY_CRASH
echo [%date% %time%] [ERROR] viewer.py abnormal exit code=%EXITCODE%>> "%~dp0logs\launcher_log.txt"
echo [AUTO ERROR LOG] time: %date% %time%>> "%~dp0logs\error_reports\error_launcher_exit.txt"
echo [AUTO ERROR LOG] viewer.py exit code: %EXITCODE%>> "%~dp0logs\error_reports\error_launcher_exit.txt"
echo.
echo [ERROR] Control panel exited abnormally. Code %EXITCODE%
if "%EXITCODE%"=="9009" echo [FIX] Code 9009 means Python is missing from PATH or a Microsoft Store alias issue.
echo [AUTO] Running error_advisor.py to find the cause and fix...
echo.
if exist "%~dp0error_advisor.py" call :RUN_DIAG_EXIT %EXITCODE%
echo.
echo Error details and fixes were saved in logs\error_reports\.
pause
goto :MENU

:SERVER_ONLY
if not exist "%~dp0start_server.ps1" goto :NO_SERVER_PS1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_server.ps1"
goto :MENU
:NO_SERVER_PS1
echo [ERROR] start_server.ps1 was not found. Check that the zip was fully extracted.
pause
goto :MENU

:MOBILE_BRIDGE
call :FIND_PY
if not defined PY_CMD goto :NO_PY_TOOL
if not exist "%~dp0mobile_bridge.py" goto :NO_MOBILE_PY
echo [v12.5] Starting the phone remote bridge... HTTP 8765 / UDP 8766
%PY_CMD% "%~dp0mobile_bridge.py" %*
echo.
echo [INFO] Bridge closed. Press any key to close this window.
pause
goto :MENU
:NO_MOBILE_PY
echo [ERROR] mobile_bridge.py was not found.
pause
goto :MENU

:BT_BRIDGE
call :FIND_PY
if not defined PY_CMD goto :NO_PY_TOOL
if not exist "%~dp0bluetooth_bridge.py" goto :NO_BT_PY
%PY_CMD% "%~dp0bluetooth_bridge.py"
echo.
pause
goto :MENU
:NO_BT_PY
echo [ERROR] bluetooth_bridge.py was not found.
pause
goto :MENU

:DIAG
call :FIND_PY
if not defined PY_CMD goto :NO_PY_TOOL
if not exist "%~dp0error_advisor.py" goto :NO_DIAG_PY
echo [v12.5] Checking environment and settings automatically. Please wait...
echo.
%PY_CMD% "%~dp0error_advisor.py" %*
echo.
pause
goto :MENU
:NO_DIAG_PY
echo [ERROR] error_advisor.py was not found.
pause
goto :MENU

:PACK_CONV
call :FIND_PY
if not defined PY_CMD goto :NO_PY_TOOL
if not exist "%~dp0resource_pack_converter.py" goto :NO_RP_PY
echo ============================================================
echo   Java resource pack .zip to Bedrock .mcpack auto converter v12.5
echo   - Input: java_packs\*.zip   /   Output: bedrock_packs\*.mcpack
echo   - Extracts texture, language texts, and sound_definitions drafts
echo   - Generated .mcpack files can be copied to the Geyser packs folder
echo ============================================================
echo.
set "SYNC_ANS="
set "SYNC_ARG="
set /p "SYNC_ANS=Copy results to Geyser packs folder too? Y/N, default N: "
if /i "%SYNC_ANS%"=="Y" set "SYNC_ARG=--sync-geyser"
if /i "%SYNC_ANS%"=="YES" set "SYNC_ARG=--sync-geyser"
echo.
%PY_CMD% "%~dp0resource_pack_converter.py" %SYNC_ARG% --no-prompt
set "RC=%errorlevel%"
echo.
echo [INFO] Geyser config.yml is not modified automatically. Check the conversion report.
echo [INFO] Result report: conversion_report.txt
if not "%RC%"=="0" echo [ERROR] Converter exited with code %RC%. Check the latest report in logs\error_reports\.
echo.
pause
goto :MENU
:NO_RP_PY
echo [ERROR] resource_pack_converter.py was not found.
pause
goto :MENU

:MOD_CONV
call :FIND_PY
if not defined PY_CMD goto :NO_PY_TOOL
if not exist "%~dp0mod_converter.py" goto :NO_MOD_PY
echo ============================================================
echo   PC mod .jar analyzer and converter v12.5
echo   - Input: java_mods\*.jar  - Fabric / Quilt / Forge / NeoForge
echo   - Output: bedrock_addons_out\  - draft mcpack files per mod
echo   - Report: mod_conversion_report.txt / mod_conversion_report.json
echo.
echo   [IMPORTANT] Java code is not converted automatically.
echo   Only texture, language, sound, model mapping, and recipe drafts are extracted.
echo ============================================================
echo.
set "SYNC_ANS="
set "SYNC_ARG="
set /p "SYNC_ANS=Copy draft resource packs to Geyser packs folder? Y/N, default N: "
if /i "%SYNC_ANS%"=="Y" set "SYNC_ARG=--sync-geyser"
if /i "%SYNC_ANS%"=="YES" set "SYNC_ARG=--sync-geyser"
echo.
set "AI_ANS="
set "AI_ARG="
set "NOPROMPT_ARG=--no-prompt"
echo [OPTION] AI API or local LLM can generate a rebuild draft: Paper plugin skeleton and plan.
echo          - Off by default. Nothing is sent outside unless you choose Y.
echo          - Cloud API keys: environment variables GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY
echo          - Local LLM Ollama or LM Studio: provider 4 ollama, no API key required
echo            Example: OLLAMA_BASE_URL=http://localhost:11434/v1
echo          - Result is an AI generated draft. Compile and behavior are not guaranteed.
set /p "AI_ANS=Generate an AI rebuild draft too? Y/N, default N: "
if /i "%AI_ANS%"=="Y" set "AI_ARG=--ai-rebuild"
if /i "%AI_ANS%"=="Y" set "NOPROMPT_ARG="
echo.
if defined AI_ARG goto :MOD_AI
%PY_CMD% "%~dp0mod_converter.py" %SYNC_ARG% %NOPROMPT_ARG%
set "RC=%errorlevel%"
goto :MOD_AFTER
:MOD_AI
%PY_CMD% "%~dp0mod_converter.py" %SYNC_ARG% %AI_ARG% %NOPROMPT_ARG%
set "RC=%errorlevel%"
:MOD_AFTER
echo.
echo [INFO] Behavior Pack drafts are not copied to the Geyser packs folder.
echo [INFO] Geyser mapping drafts must be reviewed and copied to custom_mappings manually.
if not "%RC%"=="0" echo [ERROR] Analyzer exited with code %RC%. Check the latest report in logs\error_reports\.
echo.
pause
goto :MENU
:NO_MOD_PY
echo [ERROR] mod_converter.py was not found.
pause
goto :MENU

:FIREWALL_ADD
if not exist "%~dp0firewall.bat" goto :NO_FW
call "%~dp0firewall.bat"
goto :MENU
:NO_FW
echo [ERROR] firewall.bat was not found.
pause
goto :MENU

:FIREWALL_DEL
if not exist "%~dp0remove_firewall.bat" goto :NO_RMFW
call "%~dp0remove_firewall.bat"
goto :MENU
:NO_RMFW
echo [ERROR] remove_firewall.bat was not found.
pause
goto :MENU

:DOCS
cls
echo ============================================================
echo   Open guides
echo ============================================================
echo   [1] [Recommended] Starter guide txt        - read this first
echo   [2] Topic guide html                       - detailed browser manual
echo   [3] PaperMC_AutoServer_Guide.html          - PaperMC concepts and scripts
echo   [4] Required items and notes guide txt
echo   [0] Back to menu
echo.
set "DOC="
set /p "DOC=Choose a number: "
if "%DOC%"=="1" goto :DOC1
if "%DOC%"=="2" goto :DOC2
if "%DOC%"=="3" goto :DOC3
if "%DOC%"=="4" goto :DOC4
if "%DOC%"=="0" goto :MENU
timeout /t 1 >nul
goto :MENU
:DOC1
for %%F in ("%~dp01*.txt") do start "" "%%~fF"
goto :DOC_DONE
:DOC2
for %%F in ("%~dp0??? ??.html") do start "" "%%~fF"
goto :DOC_DONE
:DOC3
if exist "%~dp0PaperMC_AutoServer_Guide.html" start "" "%~dp0PaperMC_AutoServer_Guide.html"
goto :DOC_DONE
:DOC4
for %%F in ("%~dp0????????????????.txt") do start "" "%%~fF"
goto :DOC_DONE
:DOC_DONE
timeout /t 1 >nul
goto :MENU

:NO_PY_TOOL
echo [ERROR] Python 3.8 or newer is required for this tool.
echo [FIX] Install from https://www.python.org/downloads/ and check "Add python.exe to PATH".
pause
goto :MENU

:FIND_PY
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD exit /b 0
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
exit /b 0

:RUN_DIAG_EXIT
if exist "%~dp0error_advisor.py" %PY_CMD% "%~dp0error_advisor.py" --exit-code %1
exit /b 0

:END
exit /b 0
