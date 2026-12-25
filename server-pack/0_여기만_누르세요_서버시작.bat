@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Server - One-Click Start (v12.5)
cd /d "%~dp0"

set "JAVA_FOUND=0"
set "JAVA_PATH="
set "JAVA_VER="
set "JAVA_MAJOR=0"
set "LOCAL_IP=127.0.0.1"
set "GAME_PORT=25565"
set "BEDROCK_PORT=19132"
set "EULA_ACCEPTED=0"
set "JAR_FOUND=0"
set "GEYSER_FOUND=0"
set "FLOODGATE_FOUND=0"

cls
echo ================================================================
echo   CrossPlay Server - One-Click Start - v12.5
echo   Just double-click this file. That is all.
echo ================================================================
echo.
echo [INFO] Bedrock crossplay supports server plugins, basic resource packs, and Floodgate Forms.
echo [LIMIT] Java client mods - 3D/shaders/engine changes - cannot run on Bedrock.
echo [TIP] For easiest setup, use PaperMC standalone without client mods.
echo [TIP] Friend from another Wi-Fi gets InitialConnection-149? Run fix_network_auto.bat once.
echo.

if not exist "%~dp0viewer.py" goto :MISSING_FILES
if not exist "%~dp0start_server.ps1" goto :MISSING_FILES
if not exist "%~dp0server" mkdir "%~dp0server"
if not exist "%~dp0logs" mkdir "%~dp0logs"
echo [%date% %time%] one-click start bat started>> "%~dp0logs\launcher_log.txt"

call :FIND_PY
if not defined PY_CMD goto :NO_PY

set "PS1=%~dp0tools\oneclick_ctl.ps1"
if exist "%PS1%" goto :DO_PRECHECK
where java >nul 2>nul
if errorlevel 1 goto :PRECHECK_DONE
set "JAVA_FOUND=1"
set "JAVA_MAJOR=21"
for /f "delims=" %%j in ('where java 2^>nul') do if not defined JAVA_PATH set "JAVA_PATH=%%j"
for /f "delims=" %%v in ('java -version 2^>^&1 ^| findstr /i "version"') do if not defined JAVA_VER set "JAVA_VER=%%v"
goto :PRECHECK_DONE

:DO_PRECHECK
for /f "usebackq tokens=1,* delims==" %%a in (`powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Action precheck`) do set "%%a=%%b"

:PRECHECK_DONE
if not defined JAVA_MAJOR set "JAVA_MAJOR=0"
if not defined JAVA_FOUND set "JAVA_FOUND=0"
if "%JAVA_FOUND%"=="1" goto :JAVA_OK

echo [ISSUE] Java is not installed or not found on PATH.
echo         A Minecraft server needs Java 21, 64-bit.
echo.
echo   [Option 1] Auto install: try winget to install Java 21 Eclipse Temurin now.
echo   [Option 2] Manual install: download the Java 21 Windows x64 .msi from the URL below.
echo            https://adoptium.net/temurin/releases/?version=21
echo.
set "JA="
set /p "JA=Try auto install now? Type y and Enter = auto install, just Enter = open download page: "
if /i "%JA%"=="y" goto :JAVA_WINGET
start "" "https://adoptium.net/temurin/releases/?version=21"
echo.
echo [INFO] Install Java 21 in the browser, then double-click this file again.
echo        During setup, keep "Set JAVA_HOME variable" and "Add to PATH" enabled.
pause
exit /b 1

:JAVA_WINGET
where winget >nul 2>nul
if errorlevel 1 goto :JAVA_NO_WINGET
echo.
echo [INFO] Starting the Java 21 Eclipse Temurin auto install. Please wait...
winget install -e --id EclipseAdoptium.Temurin.21.JDK
echo.
echo [INFO] When install finishes, close this window and double-click this file again.
pause
exit /b 0

:JAVA_NO_WINGET
echo.
echo [INFO] winget is not available, so auto install cannot run.
echo        Opening the download page in the browser: https://adoptium.net/temurin/releases/?version=21
start "" "https://adoptium.net/temurin/releases/?version=21"
pause
exit /b 1

:JAVA_OK
if %JAVA_MAJOR% GEQ 21 goto :EULA_STEP
echo [WARN] Detected Java version is %JAVA_MAJOR%. A Minecraft 1.21 server needs Java 21 or newer.
echo        Current version: %JAVA_VER%
echo        You can continue, but the server may not start.
echo.
set "OLDGO="
set /p "OLDGO=Continue anyway? Type y and Enter = continue, just Enter = exit: "
if /i "%OLDGO%"=="y" goto :EULA_STEP
exit /b 0

:EULA_STEP
if "%EULA_ACCEPTED%"=="1" goto :SHOW_STATUS

cls
echo ================================================================
echo   First run only: Minecraft EULA agreement
echo ================================================================
echo.
echo   To run a Minecraft server you must agree to the Mojang
echo   End User License Agreement, the EULA.
echo.
echo   Full terms: https://aka.ms/MinecraftEULA
echo   When you agree, eula=true is saved to server\eula.txt.
echo.
set "EU="
set /p "EU=Type y and Enter to agree, or just Enter to cancel: "
if /i "%EU%"=="y" goto :EULA_WRITE
echo.
echo [CANCELLED] The server cannot start without EULA agreement.
echo             The terms open in the browser. Run again when you agree.
start "" "https://aka.ms/MinecraftEULA"
pause
exit /b 1

:EULA_WRITE
if not exist "%~dp0server" mkdir "%~dp0server"
>"%~dp0server\eula.txt" echo eula=true
echo [DONE] Saved eula=true to server\eula.txt.

:SHOW_STATUS
set "JAR_STATE=Missing - will download automatically on first start"
if "%JAR_FOUND%"=="1" set "JAR_STATE=Ready - server\server.jar"
set "PLUGIN_STATE=Missing - PC Java only for now. Mobile needs Geyser + Floodgate plugins."
if "%GEYSER_FOUND%"=="1" if "%FLOODGATE_FOUND%"=="1" set "PLUGIN_STATE=Geyser + Floodgate ready - mobile can connect too"

cls
echo ================================================================
echo   Ready. Please check the summary below.
echo ================================================================
echo.
echo   [Java]            %JAVA_VER%
echo   [Java path]       %JAVA_PATH%
echo.
echo   [PC address]      %LOCAL_IP%:%GAME_PORT%   TCP Java Edition
echo   [Mobile address]  %LOCAL_IP%  /  port %BEDROCK_PORT%   TCP+UDP NetherNet - Bedrock 26.60+
echo.
echo   [Server file]     %JAR_STATE%
echo   [Mobile plugins]  %PLUGIN_STATE%
echo.
echo   [Dashboard]       Opens automatically at http://127.0.0.1:8787
echo   [Server start]    Starts automatically together with the dashboard
echo.
echo   ----------------------------------------------------------------
echo   * First run may take 1-2 minutes to download server files.
echo   * To stop, use the Safe Stop button on the dashboard, not the X button.
echo   * If mobile plugins are missing, run Auto Diagnose on the dashboard.
echo   ----------------------------------------------------------------
echo.
echo   Starting automatically in 5 seconds... Press any key to start now.
timeout /t 5 >nul 2>nul

echo.
echo [START] Starting dashboard and server. Closing this window stops both.
echo [%date% %time%] viewer.py --auto-start run>> "%~dp0logs\launcher_log.txt"
%PY_CMD% "%~dp0viewer.py" --auto-start
set "EXITCODE=%errorlevel%"
echo.
if not "%EXITCODE%"=="0" goto :PY_CRASH
echo [INFO] Dashboard closed.
echo        If the dashboard is already open in another window, that window stays open.
echo [%date% %time%] viewer.py exited normally>> "%~dp0logs\launcher_log.txt"
pause
exit /b 0

:PY_CRASH
echo [ERROR] The dashboard exited with code %EXITCODE%.
echo         Run the auto-diagnose launcher bat to see the cause and fix.
echo         If the code is 9009, check "Add python.exe to PATH" during Python setup.
echo [%date% %time%] [ERROR] viewer.py exit code=%EXITCODE%>> "%~dp0logs\launcher_log.txt"
pause
exit /b %EXITCODE%

:NO_PY
echo.
echo [INFO] Python 3.8 or newer was not found.
echo        Starting the server console without the dashboard. The server works without Python.
echo        To use the dashboard, install Python from https://www.python.org/downloads/ and
echo        make sure to check "Add python.exe to PATH".
echo.
echo   Starting the server console in 3 seconds...
timeout /t 3 >nul 2>nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_server.ps1"
pause
exit /b 0

:MISSING_FILES
echo [ERROR] Required files were not found: viewer.py / start_server.ps1 / server folder.
echo [FIX] Right-click the zip file, choose Extract All, and extract it fully.
echo       Then double-click the one-click start bat inside that folder.
echo       Running it directly inside the zip will not work.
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
