@echo off
chcp 65001 >nul
setlocal EnableExtensions
title 리소스팩 자동 변환 v12.2 (Geyser 연동)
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
echo   Java 리소스팩(.zip) -^> Bedrock(.mcpack) 자동 변환 v12.2
echo   - 원본: java_packs\*.zip   /   결과: bedrock_packs\*.mcpack
echo   - 텍스처 / 언어(texts) / 사운드(sound_definitions) 초안 포함
echo   - 생성된 .mcpack 을 Geyser packs 폴더로 자동 복사할 수 있습니다.
echo ============================================================
echo.
set "SYNC_ANS="
set "SYNC_ARG="
set /p "SYNC_ANS=Geyser packs 폴더(server\plugins\Geyser-Spigot\packs)로도 복사할까요? (Y/N, 기본 N): "
if /i "%SYNC_ANS%"=="Y" set "SYNC_ARG=--sync-geyser"
if /i "%SYNC_ANS%"=="YES" set "SYNC_ARG=--sync-geyser"
echo.
%PY_CMD% "%~dp0resource_pack_converter.py" %SYNC_ARG% --no-prompt
set "RC=%errorlevel%"
echo.
echo [안내] Geyser config.yml 은 자동으로 수정하지 않고 필요한 항목만 변환 리포트에 점검 결과를 적습니다.
echo [안내] 결과 리포트: conversion_report.txt
if not "%RC%"=="0" echo [오류] 변환기가 코드 %RC% 로 종료되었습니다. - [해결법] logs\error_reports\ 폴더의 최신 리포트를 확인하세요.
echo.
pause
exit /b 0

:NO_PY
echo [%date% %time%] [오류] 리소스팩 변환기 실행 실패: Python 미설치>> "%~dp0logs\launcher_log.txt"
echo [오류] Python 3.8 이상이 필요합니다. - [해결법] python.org 설치 시 'Add python.exe to PATH'를 체크하세요.
pause
exit /b 1
