@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Velocity Dual-Server Starter - Auto Hardware Tune
cd /d "%~dp0"

set "ARG1=%~1"
set "ARG2=%~2"
set "REQUESTED=auto"
if "%ARG1%"=="--profile" set "REQUESTED=%ARG2%"
if not "%ARG1%"=="" if not "%ARG1%"=="--profile" set "REQUESTED=%ARG1%"

echo [INFO] Velocity Dual-Server Starter: zero-config hardware detection
echo [INFO] Optional override: start_velocity_all.bat --profile low
echo [INFO] Profiles: auto, low, balanced_gaming, dedicated_16g, high, 1, 2, 3, --max-mods
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\apply_profile.ps1" -Root "%CD%" -Requested "%REQUESTED%"
if errorlevel 1 goto :profile_failed
if not exist "logs\profile.env" goto :profile_failed
for /f "usebackq tokens=1,* delims==" %%A in ("logs\profile.env") do set "%%A=%%B"
if exist "logs\profile_banner.txt" type "logs\profile_banner.txt"
echo [INFO] Profile: %PROFILE_ID% - RAM Velocity %RAM_VELOCITY% + NeoForge %RAM_NEOFORGE% + Paper %RAM_PAPER%
echo [INFO] view-distance %VIEW_DISTANCE% / simulation-distance %SIM_DISTANCE% / max-players %MAX_PLAYERS%
echo [INFO] Public ports: Java 25565 TCP, Bedrock 19132 TCP+UDP nethernet
echo [INFO] Loopback only: Paper 127.0.0.1:25566, NeoForge 127.0.0.1:25567

java -version >nul 2>nul
if errorlevel 1 goto :no_java

rem --- Paper lobby backend: 127.0.0.1:25566 ---
set "PAPER_JAR="
if exist "lobby_backend\paper-26.3-277.jar" set "PAPER_JAR=paper-26.3-277.jar"
if not defined PAPER_JAR if exist "lobby_backend\paper-26.3.jar" set "PAPER_JAR=paper-26.3.jar"
if not defined PAPER_JAR if exist "lobby_backend\paper.jar" set "PAPER_JAR=paper.jar"
if not defined PAPER_JAR goto :missing_paper
echo [INFO] Starting Paper lobby on 127.0.0.1:25566 ...
start "Paper Lobby 25566" cmd /k "cd /d lobby_backend && java -Xms512M -Xmx%PAPER_MB%M -jar %PAPER_JAR% nogui"
timeout /t 2 /nobreak >nul
goto :launch_neoforge
:missing_paper
echo [WARN] Paper jar not found in lobby_backend. Expected paper-26.3-277.jar, paper-26.3.jar or paper.jar
echo [WARN] Download: https://papermc.io/downloads/paper
:launch_neoforge
rem --- NeoForge mods backend: 127.0.0.1:25567 ---
if not exist "mods_backend\run.bat" goto :no_neoforge
echo [INFO] Starting NeoForge mods server on 127.0.0.1:25567 ...
start "NeoForge Mods 25567" cmd /k "cd /d mods_backend && call run.bat nogui"
goto :launch_proxy
:no_neoforge
echo [WARN] mods_backend\run.bat not found. Install NeoForge 26.3 server files into mods_backend first.
echo [WARN] Continuing without mods backend. Lobby still works.
:launch_proxy
timeout /t 3 /nobreak >nul
rem --- Velocity front proxy: 0.0.0.0:25565 TCP + Geyser Bedrock 19132 TCP+UDP ---
if not exist "proxy\velocity-4.4.1-1.jar" goto :missing_velocity
echo [INFO] Starting Velocity proxy on 0.0.0.0:25565 TCP + Bedrock 19132 TCP+UDP ...
start "Velocity Proxy 25565" cmd /k "cd /d proxy && java -Xms128M -Xmx%VELOCITY_MB%M -jar velocity-4.4.1-1.jar"
echo [INFO] All processes launched.
echo [INFO] Java: connect to this PC IP port 25565
echo [INFO] Bedrock: connect to this PC IP port 19132 - TCP+UDP - NetherNet
echo [INFO] In game: /server mods  or  /server lobby
echo [INFO] Keep 25566 and 25567 loopback only. Do not port-forward them.
goto :end
:missing_velocity
echo [ERROR] proxy\velocity-4.4.1-1.jar not found. See proxy\VELOCITY_PINS.txt
goto :end
:profile_failed
echo [ERROR] tools\apply_profile.ps1 failed. Check PowerShell and tools\apply_profile.ps1
goto :end
:no_java
echo [ERROR] Java was not found in PATH. Install Java 25 or newer.
:end
echo [INFO] Velocity starter finished.
endlocal
pause
