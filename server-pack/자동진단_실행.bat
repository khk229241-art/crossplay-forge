@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC 올인원 v12.2 - 자동 오류·환경 진단기
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN_DIAG
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN_DIAG
goto :NO_PY

:RUN_DIAG
if not exist "%~dp0error_advisor.py" (
  echo [오류] error_advisor.py 파일을 찾을 수 없습니다.
  echo [해결법] zip 파일을 폴더에 완전히 압축 해제한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
echo [v12.2] 환경과 설정을 자동 점검합니다. 잠시만 기다려 주세요...
echo.
%PY_CMD% "%~dp0error_advisor.py" %*
echo.
pause
exit /b 0

:NO_PY
echo [오류] 실제 Python 3.8 이상이 설치되어 있지 않거나 PATH에 없습니다.
echo [해결법] https://www.python.org/downloads/ 에서 설치할 때 'Add python.exe to PATH'를 체크하세요.
echo [참고] 자세한 준비물은 필수_준비물_및_유의점_가이드.txt 를 확인하세요.
pause
exit /b 1
