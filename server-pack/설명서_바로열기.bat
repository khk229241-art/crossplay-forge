@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
if not exist "%~dp01*.txt" goto :NO_GUIDE
for %%F in ("%~dp01*.txt") do start "" "%%~fF"
exit /b 0

:NO_GUIDE
echo [ERROR] The starter guide txt file was not found.
echo [FIX] Extract the zip file completely into a folder, then run this file again.
pause
exit /b 1
