@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC 올인원 v12.3 - 방화벽 규칙 삭제기
set "SCRIPT_PATH=%~f0"

:: 관리자 권한 확인 및 자동 UAC 승격 (더블클릭 실행 대응)
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [안내] 방화벽 규칙 삭제를 위해 관리자 권한을 요청합니다. UAC 창에서 [예]를 누르세요...
    powershell -NoProfile -Command "Start-Process -FilePath $env:SCRIPT_PATH -Verb RunAs"
    exit /b
)

cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"

echo ============================================================
echo   Windows Defender 방화벽 - 마인크래프트 규칙 삭제
echo ============================================================
echo [%date% %time%] remove_firewall.bat 실행 시작>> "%~dp0logs\launcher_log.txt"
set "R1=0"
set "R2=0"
set "R3=0"

netsh advfirewall firewall show rule name="Minecraft Java (TCP 25565)" >nul 2>nul
if %errorlevel% equ 0 (
    netsh advfirewall firewall delete rule name="Minecraft Java (TCP 25565)"
    set "R1=%errorlevel%"
) else (
    echo [안내] Minecraft Java ^(TCP 25565^) 규칙이 이미 없습니다.
)

netsh advfirewall firewall show rule name="Minecraft Bedrock (UDP 19132)" >nul 2>nul
if %errorlevel% equ 0 (
    netsh advfirewall firewall delete rule name="Minecraft Bedrock (UDP 19132)"
    set "R2=%errorlevel%"
) else (
    echo [안내] Minecraft Bedrock ^(UDP 19132^) 규칙이 이미 없습니다.
)

netsh advfirewall firewall show rule name="Minecraft Bedrock TCP (TCP 19132)" >nul 2>nul
if %errorlevel% equ 0 (
    netsh advfirewall firewall delete rule name="Minecraft Bedrock TCP (TCP 19132)"
    set "R3=%errorlevel%"
) else (
    echo [안내] Minecraft Bedrock TCP ^(TCP 19132^) 규칙이 이미 없습니다.
)

echo [%date% %time%] remove_firewall.bat 결과: TCP=%R1%, UDP=%R2%, TCP19132=%R3%>> "%~dp0logs\launcher_log.txt"
echo.
if "%R1%"=="0" if "%R2%"=="0" if "%R3%"=="0" (
    echo [완료] 방화벽 규칙 정리가 끝났습니다.
) else (
    echo [오류] 일부 규칙 삭제에 실패했습니다. ^(TCP=%R1%, UDP=%R2%, TCP19132=%R3%^) - 관리자 권한으로 다시 실행하세요.
)
echo.
pause
exit /b 0
