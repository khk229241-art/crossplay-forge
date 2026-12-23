@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne v12.5 - Firewall Rule Remover
set "SCRIPT_PATH=%~f0"

rem Check administrator rights and auto-elevate with UAC when double-clicked.
net session >nul 2>&1
if %errorlevel% equ 0 goto :ELEVATED
echo [INFO] Requesting administrator rights to remove firewall rules. Press Yes in the UAC window...
powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
exit /b
:ELEVATED

cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"

echo ============================================================
echo   Windows Defender Firewall - Remove Minecraft rules
echo ============================================================
echo [%date% %time%] remove_firewall.bat started>> "%~dp0logs\launcher_log.txt"
set "R1=0"
set "R2=0"
set "R3=0"

netsh advfirewall firewall show rule name="Minecraft Java (TCP 25565)" >nul 2>nul
if %errorlevel% neq 0 goto :NO_R1
netsh advfirewall firewall delete rule name="Minecraft Java (TCP 25565)"
set "R1=%errorlevel%"
goto :CHK_R2
:NO_R1
echo [INFO] Rule already missing: Minecraft Java TCP 25565
:CHK_R2
netsh advfirewall firewall show rule name="Minecraft Bedrock (UDP 19132)" >nul 2>nul
if %errorlevel% neq 0 goto :NO_R2
netsh advfirewall firewall delete rule name="Minecraft Bedrock (UDP 19132)"
set "R2=%errorlevel%"
goto :CHK_R3
:NO_R2
echo [INFO] Rule already missing: Minecraft Bedrock UDP 19132
:CHK_R3
netsh advfirewall firewall show rule name="Minecraft Bedrock TCP (TCP 19132)" >nul 2>nul
if %errorlevel% neq 0 goto :NO_R3
netsh advfirewall firewall delete rule name="Minecraft Bedrock TCP (TCP 19132)"
set "R3=%errorlevel%"
goto :R_DONE
:NO_R3
echo [INFO] Rule already missing: Minecraft Bedrock TCP 19132
:R_DONE
echo [%date% %time%] remove_firewall.bat result: TCP=%R1%, UDP=%R2%, TCP19132=%R3%>> "%~dp0logs\launcher_log.txt"
echo.
if "%R1%"=="0" if "%R2%"=="0" if "%R3%"=="0" goto :ALL_OK
echo [ERROR] Some rules failed to delete. TCP=%R1% UDP=%R2% TCP19132=%R3% - Run again as administrator.
goto :END
:ALL_OK
echo [DONE] Firewall rules were removed.
:END
echo.
pause
exit /b 0
