@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC PC AllInOne v12.3 - Windows EXE Auto Build (PaperMC_PC_Server_v12.3.exe)
cd /d "%~dp0"

echo ============================================================
echo   PaperMC PC AllInOne v12.3 - Windows EXE Auto Build
echo   Output: PaperMC_PC_Server_v12.3.exe
echo ============================================================
echo.

rem --- 1. Check Python 3.8+, python then py -3 ---
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :HAS_PYTHON

py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :HAS_PYTHON

goto :NO_PYTHON

:HAS_PYTHON
echo [1/5] Python found: %PY_CMD%
%PY_CMD% --version
echo.

if not exist "%~dp0viewer.py" goto :NO_VIEWER

rem --- 2. Check PyInstaller and auto install ---
echo [2/5] Checking PyInstaller...
%PY_CMD% -m PyInstaller --version >nul 2>nul
if %errorlevel% equ 0 goto :HAS_PYINSTALLER

echo PyInstaller is missing. Installing it automatically. First run only, internet needed.
%PY_CMD% -m pip install --upgrade pyinstaller
if errorlevel 1 goto :PIP_FAIL
%PY_CMD% -m PyInstaller --version >nul 2>nul
if errorlevel 1 goto :PIP_FAIL
goto :HAS_PYINSTALLER

:PIP_FAIL
echo.
echo [ERROR] PyInstaller install failed.
echo   - Check the internet connection and run again.
echo   - Manual install command: %PY_CMD% -m pip install --upgrade pyinstaller
goto :FAIL

:HAS_PYINSTALLER
%PY_CMD% -m PyInstaller --version
echo.

rem --- Optional packages for CPU/RAM and QR. Build continues even if this fails. ---
%PY_CMD% -c "import psutil, PIL, qrcode" >nul 2>nul
if not errorlevel 1 goto :QR_CHECK
echo [OPTIONAL] Trying to install packages for CPU/RAM and QR features...
%PY_CMD% -m pip install psutil pillow qrcode >nul 2>nul
:QR_CHECK
set "QR_OPT="
%PY_CMD% -c "import qrcode" >nul 2>nul
if not errorlevel 1 set "QR_OPT=--collect-submodules qrcode"

rem --- 3. PyInstaller onefile build, same options as build-exe.yml ---
echo [3/5] Building EXE with PyInstaller... This can take 1-3 minutes.
%PY_CMD% -m PyInstaller --noconfirm --clean --onefile --console --name PaperMC_PC_Server_v12.3 --hidden-import error_advisor --hidden-import resource_pack_converter --hidden-import mod_converter %QR_OPT% viewer.py
if errorlevel 1 goto :BUILD_FAIL
if not exist "%~dp0dist\PaperMC_PC_Server_v12.3.exe" goto :BUILD_FAIL

rem --- 4. Copy the build result ---
echo.
echo [4/5] Copying the build result to this folder...
copy /Y "%~dp0dist\PaperMC_PC_Server_v12.3.exe" "%~dp0PaperMC_PC_Server_v12.3.exe" >nul
if errorlevel 1 goto :COPY_FAIL
if not exist "%~dp0PaperMC_PC_Server_v12.3.exe" goto :COPY_FAIL

rem --- 5. Clean temporary build files ---
echo [5/5] Cleaning temporary files...
if exist "%~dp0build" rmdir /S /Q "%~dp0build" >nul 2>nul
if exist "%~dp0PaperMC_PC_Server_v12.3.spec" del /F /Q "%~dp0PaperMC_PC_Server_v12.3.spec" >nul 2>nul
if exist "%~dp0dist" rmdir /S /Q "%~dp0dist" >nul 2>nul

for %%A in ("%~dp0PaperMC_PC_Server_v12.3.exe") do set "EXE_SIZE=%%~zA"
echo.
echo ============================================================
echo   [SUCCESS] EXE build complete.
echo   File: %~dp0PaperMC_PC_Server_v12.3.exe
echo   Size: %EXE_SIZE% bytes
echo ============================================================
echo   Double-click PaperMC_PC_Server_v12.3.exe to run it.
echo   The dashboard opens at http://127.0.0.1:8787 . Do not move the EXE out of this folder.
echo.
pause
exit /b 0

:NO_VIEWER
echo [ERROR] viewer.py was not found. Extract the zip fully and run from that folder.
goto :FAIL

:NO_PYTHON
echo [ERROR] Python 3.8 or newer was not found.
echo   - The Microsoft Store python alias may be a fake stub.
echo   - Install from https://www.python.org/downloads/ and check Add python.exe to PATH.
echo   - In Windows Settings - Apps - Advanced app settings - App execution aliases, turn off python.exe and python3.exe.
echo.
pause
exit /b 1

:BUILD_FAIL
echo.
echo [ERROR] PyInstaller build failed. Check the error message above.
goto :FAIL

:COPY_FAIL
echo.
echo [ERROR] Could not copy the built EXE to this folder. Copy dist\PaperMC_PC_Server_v12.3.exe manually.
goto :FAIL

:FAIL
echo.
pause
exit /b 1
