@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Safe Pack Updater
rem CrossPlay Safe Pack Updater - pure ASCII, CRLF only, no delayed expansion.
rem Menu: 1 dry-run preview, 2 safe update with backup, 3 rollback last update, 0 exit.
rem Calls tools\safe_updater.py if present, otherwise sibling safe_updater.py.

set "ROOTDIR=%~dp0"
if "%ROOTDIR:~-1%"=="\" set "ROOTDIR=%ROOTDIR:~0,-1%"
set "UPD=%ROOTDIR%\tools\safe_updater.py"
if not exist "%UPD%" set "UPD=%ROOTDIR%\safe_updater.py"
if not exist "%UPD%" goto :noscript

set "PY="
where py >nul 2>&1
if not errorlevel 1 set "PY=py -3"
if defined PY goto :detect_done
where python >nul 2>&1
if not errorlevel 1 set "PY=python"
if defined PY goto :detect_done
where python3 >nul 2>&1
if not errorlevel 1 set "PY=python3"
:detect_done
if defined PY goto :menu
echo.
echo Python 3 was not found. Install Python 3.10 or newer from python.org and run again.
echo Tip: run this file by double-click. Do not copy it into another folder.
pause
exit /b 1

:noscript
echo.
echo [ERROR] safe_updater.py was not found.
echo Put this file next to safe_updater.py, or put safe_updater.py in the tools folder.
pause
exit /b 1

:menu
echo.
echo ============================================================
echo   CrossPlay Safe Pack Updater  v12.5
echo   Updates only safe script and guide files.
echo   World, plugins, server.properties and configs stay intact.
echo ============================================================
echo   [1] Check and preview update - dry run
echo   [2] Safe update - backup and keep world/config
echo   [3] Rollback last update
echo   [0] Exit
echo.
set "SEL="
set /p "SEL=Select 0, 1, 2 or 3: "
set "SEL=%SEL:"=%"
if "%SEL%"=="1" goto :do_dry
if "%SEL%"=="2" goto :do_apply
if "%SEL%"=="3" goto :do_rollback
if "%SEL%"=="0" goto :done
echo Invalid choice. Enter 0, 1, 2 or 3.
goto :menu

:do_dry
call :run_updater --dry-run
goto :menu

:do_apply
call :run_updater --apply
goto :menu

:do_rollback
call :run_updater --rollback
goto :menu

:run_updater
set "PYTHONUTF8=1"
%PY% "%UPD%" --server-dir "%ROOTDIR%" %*
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" echo Done. Exit code: 0
if not "%RC%"=="0" echo Finished with problems. Exit code: %RC%
pause
exit /b %RC%

:done
echo.
echo Bye.
exit /b 0
