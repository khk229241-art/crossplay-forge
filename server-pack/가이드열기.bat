@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
if not exist "%~dp0PaperMC_AutoServer_Guide.html" goto :NO_GUIDE
start "" "%~dp0PaperMC_AutoServer_Guide.html"
exit /b 0

:NO_GUIDE
echo [ERROR] PaperMC_AutoServer_Guide.html was not found.
echo [FIX] Extract the zip file completely into a folder, then run this file again.
pause
exit /b 1
