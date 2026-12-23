@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne v12.5 - Firewall Rule Adder
set "SCRIPT_PATH=%~f0"

rem Check administrator rights and auto-elevate with UAC when double-clicked.
net session >nul 2>&1
if %errorlevel% equ 0 goto :ELEVATED
echo [INFO] Requesting administrator rights for firewall rules. Press Yes in the UAC window...
powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
exit /b
:ELEVATED

cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"
echo ============================================================
echo   Windows Defender Firewall - Allow Minecraft ports
echo   TCP 25565 / UDP 19132 / TCP 19132 NetherNet
echo ============================================================
echo [%date% %time%] firewall.bat started>> "%~dp0logs\launcher_log.txt"
set "R1=0"
set "R2=0"
set "R3=0"
netsh advfirewall firewall show rule name="Minecraft Java (TCP 25565)" >nul 2>nul
if %errorlevel% neq 0 goto :ADD_TCP
echo [ALREADY EXISTS] Rule: Minecraft Java TCP 25565
goto :CHECK_UDP
:ADD_TCP
netsh advfirewall firewall add rule name="Minecraft Java (TCP 25565)" dir=in action=allow protocol=TCP localport=25565
set "R1=%errorlevel%"
:CHECK_UDP
netsh advfirewall firewall show rule name="Minecraft Bedrock (UDP 19132)" >nul 2>nul
if %errorlevel% neq 0 goto :ADD_UDP
echo [ALREADY EXISTS] Rule: Minecraft Bedrock UDP 19132
goto :CHECK_TCP19132
:ADD_UDP
netsh advfirewall firewall add rule name="Minecraft Bedrock (UDP 19132)" dir=in action=allow protocol=UDP localport=19132
set "R2=%errorlevel%"
:CHECK_TCP19132
netsh advfirewall firewall show rule name="Minecraft Bedrock TCP (TCP 19132)" >nul 2>nul
if %errorlevel% neq 0 goto :ADD_TCP19132
echo [ALREADY EXISTS] Rule: Minecraft Bedrock TCP 19132
goto :DONE
:ADD_TCP19132
netsh advfirewall firewall add rule name="Minecraft Bedrock TCP (TCP 19132)" dir=in action=allow protocol=TCP localport=19132
set "R3=%errorlevel%"
:DONE
echo [%date% %time%] firewall.bat result: TCP=%R1%, UDP=%R2%, TCP19132=%R3%>> "%~dp0logs\launcher_log.txt"
echo.
if not "%R1%"=="0" echo [ERROR] TCP 25565 rule failed. code=%R1% - Right-click firewall.bat and Run as administrator.
if not "%R2%"=="0" echo [ERROR] UDP 19132 rule failed. code=%R2% - Right-click firewall.bat and Run as administrator.
if not "%R3%"=="0" echo [ERROR] TCP 19132 rule failed. code=%R3% - Right-click firewall.bat and Run as administrator.
if "%R1%"=="0" if "%R2%"=="0" if "%R3%"=="0" echo [DONE] Minecraft port rules are allowed. TCP 25565 / UDP 19132 / TCP 19132
echo [INFO] Bedrock 26.60+ NetherNet uses both TCP 19132 and UDP 19132.
echo [INFO] Do not expose 8765 phone remote or 8787 dashboard to the internet.
echo.
pause
exit /b 0
