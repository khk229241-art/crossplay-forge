@echo off
chcp 65001 >nul
setlocal EnableExtensions
title 마크 서버 - 대시보드 열기 (v12.3)
cd /d "%~dp0"

echo ================================================================
echo   대시보드 열기 (서버는 자동으로 켜지 않습니다)
echo ================================================================
echo.
if not exist "%~dp0viewer.py" goto :MISSING

call :FIND_PY
if not defined PY_CMD goto :NO_PY

if not exist "%~dp0logs" mkdir "%~dp0logs"
echo [안내] 대시보드를 시작합니다. 이미 켜져 있으면 브라우저만 다시 엽니다...
echo [%date% %time%] 1_대시보드_열기.bat → viewer.py 실행>> "%~dp0logs\launcher_log.txt"
%PY_CMD% "%~dp0viewer.py"
echo.
echo [안내] 대시보드 창이 끝났습니다. 창을 닫으려면 아무 키나 누르세요.
pause
exit /b 0

:NO_PY
echo [오류] Python 3.8 이상이 필요합니다.
echo [해결] https://www.python.org/downloads/ 설치 때 "Add python.exe to PATH" 를 체크하세요.
echo [대안] 대시보드 없이 서버만 켜려면 서버실행.bat 을 더블클릭하세요.
pause
exit /b 1

:MISSING
echo [오류] viewer.py 파일을 찾을 수 없습니다. zip 을 완전히 압축 해제했는지 확인하세요.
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
