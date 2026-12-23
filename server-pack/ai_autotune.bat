@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Forge - Adaptive Auto Tuner
set "BASE=%~dp0"
set "TOOL=%BASE%tools\adaptive_tuner.py"
if exist "%TOOL%" goto TOOL_OK
set "TOOL=%BASE%adaptive_tuner.py"
:TOOL_OK
if exist "%TOOL%" goto TOOL_FOUND
echo [ERROR] adaptive_tuner.py was not found next to this launcher or in the tools folder.
pause
exit /b 1
:TOOL_FOUND
set "PY_CMD="
where python >nul 2>nul
if not errorlevel 1 set "PY_CMD=python"
if not "%PY_CMD%"=="" goto PY_OK
where py >nul 2>nul
if not errorlevel 1 set "PY_CMD=py -3"
if not "%PY_CMD%"=="" goto PY_OK
echo [ERROR] Python 3 was not found. Install Python 3.10 or newer from python.org.
pause
exit /b 1
:PY_OK
set "SERVER_DIR=%BASE%server"
if exist "%BASE%server\server.properties" goto SERVER_OK
if exist "%BASE%server\plugins" goto SERVER_OK
set "SERVER_DIR=%BASE%."
:SERVER_OK
set "RAM_GB=4"
set "CORES=4"
set "PLAYERS=6"
:MENU
echo.
echo ============================================================
echo   CrossPlay Forge - Smart Adaptive Auto Tuner
echo   Tool: %TOOL%
echo   Server folder: %SERVER_DIR%
echo   Profile: %RAM_GB% GB RAM / %CORES% cores / %PLAYERS% players
echo ============================================================
echo   [1] rule        - deterministic rules, no API key, dry-run preview
echo   [2] hybrid      - rules plus optional AI assist, fallback to rule
echo   [3] ai_delegate - AI delegated plan, explicit opt-in and guardrails, dry-run
echo   [4] rollback    - restore the latest timestamped backup
echo   [5] edit profile values
echo   [6] fix all warnings - rule engine, applies with timestamped backup
echo   [7] fix one warning key - apply one key with timestamped backup
echo   [0] exit
echo.
set "CHOICE="
set /p "CHOICE=Select 0-7 and press Enter: "
if "%CHOICE%"=="0" goto END
if "%CHOICE%"=="1" goto RULE
if "%CHOICE%"=="2" goto HYBRID
if "%CHOICE%"=="3" goto DELEGATE
if "%CHOICE%"=="4" goto ROLLBACK
if "%CHOICE%"=="5" goto EDIT
if "%CHOICE%"=="6" goto FIXALL
if "%CHOICE%"=="7" goto FIXONE
echo Invalid choice. Try again.
goto MENU
:EDIT
set /p "RAM_GB=RAM in GB [4]: "
set /p "CORES=CPU cores [4]: "
set /p "PLAYERS=Expected players [6]: "
goto MENU
:RULE
echo.
echo [rule] Dry-run preview - nothing will be changed.
%PY_CMD% "%TOOL%" --mode rule --total-ram-gb %RAM_GB% --cpu-cores %CORES% --players %PLAYERS% --client-mix java_bedrock --server-dir "%SERVER_DIR%" --dry-run
echo.
pause
goto MENU
:HYBRID
echo.
echo [hybrid] Rules first, AI assist is optional. Falls back to rule if AI is unavailable.
%PY_CMD% "%TOOL%" --mode hybrid --provider auto --total-ram-gb %RAM_GB% --cpu-cores %CORES% --players %PLAYERS% --client-mix java_bedrock --server-dir "%SERVER_DIR%" --dry-run
echo.
pause
goto MENU
:DELEGATE
echo.
echo [ai_delegate] The AI may propose allowlisted tuning keys only.
echo Firewall, Defender, file deletion, billing, and secret exposure are blocked in code.
set "AGREE="
set /p "AGREE=Type YES to enable AI delegation dry-run: "
if /i not "%AGREE%"=="YES" goto MENU
%PY_CMD% "%TOOL%" --mode ai_delegate --provider auto --ai-delegate-opt-in --total-ram-gb %RAM_GB% --cpu-cores %CORES% --players %PLAYERS% --client-mix java_bedrock --server-dir "%SERVER_DIR%" --dry-run
echo.
pause
goto MENU
:ROLLBACK
echo.
echo [rollback] Restoring the latest backup...
%PY_CMD% "%TOOL%" --rollback --server-dir "%SERVER_DIR%"
echo.
pause
goto MENU
:FIXALL
echo.
echo [fix-all] Fixing every auto-fixable warning with the rule engine.
echo Hard guardrails and a timestamped backup are applied first.
%PY_CMD% "%TOOL%" --fix-all --apply --total-ram-gb %RAM_GB% --cpu-cores %CORES% --players %PLAYERS% --client-mix java_bedrock --server-dir "%SERVER_DIR%"
echo.
pause
goto MENU
:FIXONE
echo.
echo [fix-one] Fix ONE warning key with the rule engine.
echo Example keys: geyser_transport bedrock_port view-distance simulation-distance max-players jvm_ram_mb
set "FIXKEY="
set /p "FIXKEY=Warning key to fix: "
if "%FIXKEY%"=="" goto MENU
%PY_CMD% "%TOOL%" --fix "%FIXKEY%" --apply --total-ram-gb %RAM_GB% --cpu-cores %CORES% --players %PLAYERS% --client-mix java_bedrock --server-dir "%SERVER_DIR%"
echo.
pause
goto MENU
:END
endlocal
exit /b 0
