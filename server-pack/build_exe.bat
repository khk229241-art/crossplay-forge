@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC 올인원 v12.3 - Windows EXE 자동 빌드 (PaperMC_PC_Server_v12.3.exe)
cd /d "%~dp0"

echo ============================================================
echo   PaperMC PC 올인원 v12.3 - Windows EXE 자동 빌드
echo   결과물: PaperMC_PC_Server_v12.3.exe
echo ============================================================
echo.

rem --- 1. Python 3.8+ 확인 (python -> py -3 순서) ---
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :HAS_PYTHON

py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :HAS_PYTHON

goto :NO_PYTHON

:HAS_PYTHON
echo [1/5] Python 확인: %PY_CMD%
%PY_CMD% --version
echo.

if not exist "%~dp0viewer.py" (
  echo [오류] viewer.py 파일이 없습니다. - [해결법] zip을 완전히 압축 해제한 폴더에서 실행하세요.
  goto :FAIL
)

rem --- 2. PyInstaller 확인 및 자동 설치 ---
echo [2/5] PyInstaller 확인...
%PY_CMD% -m PyInstaller --version >nul 2>nul
if %errorlevel% equ 0 goto :HAS_PYINSTALLER

echo PyInstaller가 없어 자동으로 설치합니다. (최초 1회, 인터넷 필요)
%PY_CMD% -m pip install --upgrade pyinstaller
if errorlevel 1 goto :PIP_FAIL
%PY_CMD% -m PyInstaller --version >nul 2>nul
if errorlevel 1 goto :PIP_FAIL
goto :HAS_PYINSTALLER

:PIP_FAIL
echo.
echo [오류] PyInstaller 설치에 실패했습니다.
echo   - 인터넷 연결을 확인한 뒤 다시 실행하세요.
echo   - 수동 설치 명령: %PY_CMD% -m pip install --upgrade pyinstaller
goto :FAIL

:HAS_PYINSTALLER
%PY_CMD% -m PyInstaller --version
echo.

rem --- 선택 기능 패키지 (CPU/RAM 측정, QR 코드). 실패해도 빌드는 계속 ---
%PY_CMD% -c "import psutil, PIL, qrcode" >nul 2>nul
if errorlevel 1 (
  echo [선택] CPU/RAM·QR 기능용 패키지 설치 시도 중...
  %PY_CMD% -m pip install psutil pillow qrcode >nul 2>nul
)
set "QR_OPT="
%PY_CMD% -c "import qrcode" >nul 2>nul
if not errorlevel 1 set "QR_OPT=--collect-submodules qrcode"

rem --- 3. PyInstaller onefile 빌드 (build-exe.yml과 동일 옵션) ---
echo [3/5] PyInstaller로 EXE 빌드 중... (1~3분 정도 걸릴 수 있습니다)
%PY_CMD% -m PyInstaller --noconfirm --clean --onefile --console --name PaperMC_PC_Server_v12.3 --hidden-import error_advisor --hidden-import resource_pack_converter --hidden-import mod_converter %QR_OPT% viewer.py
if errorlevel 1 goto :BUILD_FAIL
if not exist "%~dp0dist\PaperMC_PC_Server_v12.3.exe" goto :BUILD_FAIL

rem --- 4. 빌드 결과 복사 ---
echo.
echo [4/5] 빌드 결과를 현재 폴더로 복사합니다...
copy /Y "%~dp0dist\PaperMC_PC_Server_v12.3.exe" "%~dp0PaperMC_PC_Server_v12.3.exe" >nul
if errorlevel 1 goto :COPY_FAIL
if not exist "%~dp0PaperMC_PC_Server_v12.3.exe" goto :COPY_FAIL

rem --- 5. 임시 빌드 파일 정리 ---
echo [5/5] 임시 파일 정리 중...
if exist "%~dp0build" rmdir /S /Q "%~dp0build" >nul 2>nul
if exist "%~dp0PaperMC_PC_Server_v12.3.spec" del /F /Q "%~dp0PaperMC_PC_Server_v12.3.spec" >nul 2>nul
if exist "%~dp0dist" rmdir /S /Q "%~dp0dist" >nul 2>nul

for %%A in ("%~dp0PaperMC_PC_Server_v12.3.exe") do set "EXE_SIZE=%%~zA"
echo.
echo ============================================================
echo   [성공] EXE 빌드 완료!
echo   파일: %~dp0PaperMC_PC_Server_v12.3.exe
echo   크기: %EXE_SIZE% bytes
echo ============================================================
echo   이제 PaperMC_PC_Server_v12.3.exe 를 더블클릭해 실행하세요.
echo   대시보드가 http://127.0.0.1:8787 로 열립니다. (EXE는 이 폴더 밖으로 옮기지 마세요)
echo.
pause
exit /b 0

:NO_PYTHON
echo [오류] Python 3.8 이상을 찾을 수 없습니다.
echo   - Microsoft Store의 가짜 python 별칭일 수 있습니다.
echo   - https://www.python.org/downloads/ 에서 설치할 때 [Add python.exe to PATH]를 체크하세요.
echo   - Windows 설정 - 앱 - 고급 앱 설정 - 앱 실행 별칭에서 python.exe/python3.exe를 끄세요.
echo.
pause
exit /b 1

:BUILD_FAIL
echo.
echo [오류] PyInstaller 빌드에 실패했습니다. - [해결법] 위 오류 메시지를 확인하세요.
goto :FAIL

:COPY_FAIL
echo.
echo [오류] 빌드된 EXE를 현재 폴더로 복사하지 못했습니다. - [해결법] dist 폴더의 PaperMC_PC_Server_v12.3.exe를 직접 복사해 보세요.
goto :FAIL

:FAIL
echo.
pause
exit /b 1
