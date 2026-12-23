@echo off
chcp 65001 >nul
setlocal EnableExtensions
title 마크 서버 - 안전하게 종료 및 백업 (v12.3)
cd /d "%~dp0"

cls
echo ================================================================
echo   마크 서버 - 안전하게 종료 및 백업 (v12.3)
echo ================================================================
echo.
echo   * 월드를 저장한 뒤 서버를 안전하게 끕니다. (권장)
echo   * 끄기 전에 월드 백업도 함께 만듭니다.
echo.

set "PS1=%~dp0tools\oneclick_ctl.ps1"
if not exist "%PS1%" goto :NO_PS1
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Action stop-backup
exit /b %errorlevel%

:NO_PS1
echo [오류] tools\oneclick_ctl.ps1 파일을 찾을 수 없습니다.
echo        zip 파일을 완전히 압축 해제했는지 확인하세요.
echo.
echo [직접 하는 방법]
echo    1. 대시보드의 [백업] 탭에서 [지금 즉시 백업 생성]을 누릅니다.
echo    2. 대시보드 첫 화면의 [안전하게 끄기] 버튼을 누릅니다.
echo    3. 대시보드 없이 서버 콘솔 창만 켜 두셨다면, 그 창에 stop 이라고 입력합니다.
echo    검은 창의 X 로 끄면 월드가 저장되지 않을 수 있습니다.
pause
exit /b 1
