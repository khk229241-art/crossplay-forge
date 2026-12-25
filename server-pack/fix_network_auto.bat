@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Forge - Network Auto Setup (v12.5)
set "SCRIPT_PATH=%~f0"
cd /d "%~dp0"

rem ======================================================================
rem CrossPlay Forge - fix_network_auto.bat (v12.5)
rem   [1] Windows Firewall inbound rules: 19132 TCP + UDP / 25565 TCP
rem   [2] tools\net_autofix.py: UPnP port mapping + CGNAT / double NAT check
rem   [3] Access addresses: same Wi-Fi vs other home friend
rem ======================================================================
rem Request administrator rights with UAC when double-clicked.
net session >nul 2>&1
if %errorlevel% equ 0 goto :ELEVATED
echo ================================================================
echo   CrossPlay Forge - Network Auto Setup - requesting admin
echo   Press Yes in the Windows UAC window...
echo ================================================================
powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
exit /b

:ELEVATED
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"
echo ================================================================
echo   CrossPlay Forge - Network Auto Setup v12.5
echo   Firewall 19132 TCP+UDP / 25565 TCP  +  UPnP  +  CGNAT check
echo ================================================================
echo [%date% %time%] fix_network_auto.bat started>> "%~dp0logs\launcher_log.txt"

set "R1=0"
set "R2=0"
set "R3=0"
set "PY_CMD="

echo.
echo [1/3] Windows Firewall inbound rules
netsh advfirewall firewall delete rule name="CrossPlay Bedrock TCP 19132" >nul 2>nul
netsh advfirewall firewall add rule name="CrossPlay Bedrock TCP 19132" dir=in action=allow protocol=TCP localport=19132 >nul
set "R1=%errorlevel%"
netsh advfirewall firewall delete rule name="CrossPlay Bedrock UDP 19132" >nul 2>nul
netsh advfirewall firewall add rule name="CrossPlay Bedrock UDP 19132" dir=in action=allow protocol=UDP localport=19132 >nul
set "R2=%errorlevel%"
netsh advfirewall firewall delete rule name="CrossPlay Java TCP 25565" >nul 2>nul
netsh advfirewall firewall add rule name="CrossPlay Java TCP 25565" dir=in action=allow protocol=TCP localport=25565 >nul
set "R3=%errorlevel%"
if not "%R1%"=="0" echo [ERROR] TCP 19132 firewall rule failed. code=%R1% - Run as administrator.
if not "%R2%"=="0" echo [ERROR] UDP 19132 firewall rule failed. code=%R2% - Run as administrator.
if not "%R3%"=="0" echo [ERROR] TCP 25565 firewall rule failed. code=%R3% - Run as administrator.
if "%R1%"=="0" if "%R2%"=="0" if "%R3%"=="0" echo [OK] Firewall rules are allowed: 19132 TCP + 19132 UDP + 25565 TCP.

echo.
echo [2/3] Local Python check
where py >nul 2>nul
if %errorlevel% equ 0 goto :USE_PY
where python >nul 2>nul
if %errorlevel% equ 0 goto :USE_PYTHON
echo [WARN] Python was not found. Firewall rules were added, but the UPnP/CGNAT check was skipped.
echo        Install Python 3 from https://www.python.org/downloads/ and run this file again.
goto :SUMMARY

:USE_PY
set "PY_CMD=py -3"
goto :RUN_AUTO

:USE_PYTHON
set "PY_CMD=python"
goto :RUN_AUTO

:RUN_AUTO
echo [3/3] Running tools\net_autofix.py - UPnP + CGNAT + access addresses
echo.
%PY_CMD% "%~dp0tools\net_autofix.py"
echo.
echo -----------------------------------------------------------------
echo  If a friend sees Terracotta InitialConnection-149:
echo   - Open BOTH TCP 19132 and UDP 19132 on the router.
echo   - If CGNAT or double NAT is shown, use Playit.gg or Oracle Cloud.
echo -----------------------------------------------------------------

:SUMMARY
echo [%date% %time%] fix_network_auto.bat result: TCP19132=%R1%, UDP19132=%R2%, Java25565=%R3%>> "%~dp0logs\launcher_log.txt"
echo.
pause
exit /b 0
