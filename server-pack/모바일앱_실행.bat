@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC 올인원 v12.3 - 휴대폰 리모컨 브리지 (HTTP 8765 / UDP 8766)
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"

:: 휴대폰 리모컨 브리지 v12.3
:: - 지금 실행 중인 PC 대시보드(viewer.py, 포트 8787)와 포트가 달라 동시에 켜도 충돌하지 않습니다.
:: - 보안 PIN은 mobile_config.json 에 저장되어 다음 실행 때도 그대로 유지됩니다.
:: - PIN을 새로 발급하려면: 모바일앱_실행.bat --reset-pin

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN
goto :NO_PY

:RUN
if not exist "%~dp0mobile_bridge.py" (
  echo [오류] mobile_bridge.py 파일을 찾을 수 없습니다.
  echo [해결법] zip 파일을 폴더에 완전히 압축 해제한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
echo [v12.3] 휴대폰 리모컨 브리지를 시작합니다... (HTTP 8765 / UDP 8766)
%PY_CMD% "%~dp0mobile_bridge.py" %*
echo.
echo [안내] 브리지가 종료되었습니다. 창을 닫으려면 아무 키나 누르세요.
pause
exit /b 0

:NO_PY
echo [오류] Python 3.8 이상이 필요합니다.
echo [해결법] https://www.python.org/downloads/ 에서 설치할 때 'Add python.exe to PATH'를 체크하세요.
pause
exit /b 1
