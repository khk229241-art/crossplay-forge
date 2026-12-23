@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Resource Pack Auto Converter v12.3 - Geyser sync
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"
if not exist "%~dp0java_packs" mkdir "%~dp0java_packs"
if not exist "%~dp0bedrock_packs" mkdir "%~dp0bedrock_packs"

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN_CONV
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN_CONV
goto :NO_PY

:RUN_CONV
echo ============================================================
echo   Java resource pack .zip to Bedrock .mcpack auto converter v12.3
echo   - Source: java_packs\*.zip   /   Result: bedrock_packs\*.mcpack
echo   - Includes texture, language texts, and sound_definitions drafts
echo   - Generated .mcpack files can be copied to the Geyser packs folder
echo ============================================================
echo.
set "SYNC_ANS="
set "SYNC_ARG="
set /p "SYNC_ANS=Copy results to Geyser packs folder server\plugins\Geyser-Spigot\packs too? Y/N, default N: "
if /i "%SYNC_ANS%"=="Y" set "SYNC_ARG=--sync-geyser"
if /i "%SYNC_ANS%"=="YES" set "SYNC_ARG=--sync-geyser"
echo.
%PY_CMD% "%~dp0resource_pack_converter.py" %SYNC_ARG% --no-prompt
set "RC=%errorlevel%"
echo.
echo [INFO] Geyser config.yml is not modified automatically. Check the conversion report.
echo [INFO] Result report: conversion_report.txt
if not "%RC%"=="0" echo [ERROR] Converter exited with code %RC%. Check the latest report in logs\error_reports\.
echo.
pause
exit /b 0

:NO_PY
echo [%date% %time%] [ERROR] Resource pack converter failed: Python missing>> "%~dp0logs\launcher_log.txt"
echo [ERROR] Python 3.8 or newer is required. Install from python.org and check "Add python.exe to PATH".
pause
exit /b 1
