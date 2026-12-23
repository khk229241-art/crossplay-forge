@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC 올인원 v12.3 - 방화벽 규칙 추가기
set "SCRIPT_PATH=%~f0"

:: 관리자 권한 확인 및 자동 UAC 승격 (더블클릭 실행 대응)
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [안내] 방화벽 규칙 추가를 위해 관리자 권한을 요청합니다. UAC 창에서 [예]를 누르세요...
    powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
    exit /b
)

cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"
echo ============================================================
echo   Windows Defender 방화벽 - 마인크래프트 포트 허용
echo   TCP 25565 · UDP 19132 · TCP 19132 (NetherNet)
echo ============================================================
echo [%date% %time%] firewall.bat 실행 시작>> "%~dp0logs\launcher_log.txt"
set "R1=0"
set "R2=0"
set "R3=0"
netsh advfirewall firewall show rule name="Minecraft Java (TCP 25565)" >nul 2>nul
if %errorlevel% neq 0 goto :ADD_TCP
echo [이미 등록됨] Minecraft Java (TCP 25565)
goto :CHECK_UDP
:ADD_TCP
netsh advfirewall firewall add rule name="Minecraft Java (TCP 25565)" dir=in action=allow protocol=TCP localport=25565
set "R1=%errorlevel%"
:CHECK_UDP
netsh advfirewall firewall show rule name="Minecraft Bedrock (UDP 19132)" >nul 2>nul
if %errorlevel% neq 0 goto :ADD_UDP
echo [이미 등록됨] Minecraft Bedrock (UDP 19132)
goto :CHECK_TCP19132
:ADD_UDP
netsh advfirewall firewall add rule name="Minecraft Bedrock (UDP 19132)" dir=in action=allow protocol=UDP localport=19132
set "R2=%errorlevel%"
:CHECK_TCP19132
netsh advfirewall firewall show rule name="Minecraft Bedrock TCP (TCP 19132)" >nul 2>nul
if %errorlevel% neq 0 goto :ADD_TCP19132
echo [이미 등록됨] Minecraft Bedrock TCP (TCP 19132)
goto :DONE
:ADD_TCP19132
netsh advfirewall firewall add rule name="Minecraft Bedrock TCP (TCP 19132)" dir=in action=allow protocol=TCP localport=19132
set "R3=%errorlevel%"
:DONE
echo [%date% %time%] firewall.bat 결과: TCP=%R1%, UDP=%R2%, TCP19132=%R3%>> "%~dp0logs\launcher_log.txt"
echo.
if not "%R1%"=="0" echo [오류] TCP 25565 추가 실패 ^(코드 %R1%^) - [해결법] firewall.bat을 우클릭 → 관리자 권한으로 실행하세요.
if not "%R2%"=="0" echo [오류] UDP 19132 추가 실패 ^(코드 %R2%^) - [해결법] firewall.bat을 우클릭 → 관리자 권한으로 실행하세요.
if not "%R3%"=="0" echo [오류] TCP 19132 추가 실패 ^(코드 %R3%^) - [해결법] firewall.bat을 우클릭 → 관리자 권한으로 실행하세요.
if "%R1%"=="0" if "%R2%"=="0" if "%R3%"=="0" echo [완료] 마인크래프트 포트 허용이 끝났습니다. (TCP 25565 / UDP 19132 / TCP 19132)
echo [안내] Bedrock 26.60+ NetherNet 은 TCP 19132 와 UDP 19132 를 둘 다 씁니다.
echo [안내] 8765(휴대폰 리모컨)·8787(대시보드)은 외부에 열지 마세요.
echo.
pause
exit /b 0
