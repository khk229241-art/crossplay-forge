@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC 올인원 v12.2 - 블루투스 리모컨 브리지 (RFCOMM 채널 4)
cd /d "%~dp0"

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN
goto :NO_PY

:RUN
if not exist "%~dp0bluetooth_bridge.py" (
  echo [오류] bluetooth_bridge.py 파일을 찾을 수 없습니다.
  pause
  exit /b 1
)
%PY_CMD% "%~dp0bluetooth_bridge.py"
echo.
pause
exit /b 0

:NO_PY
echo [오류] Python 3.8 이상이 필요합니다.
echo [해결법] https://www.python.org/downloads/ 에서 설치할 때 'Add python.exe to PATH'를 체크하세요.
pause
exit /b 1
