@echo off
chcp 65001 >nul
setlocal EnableExtensions
title 마크 서버 - 한 번에 시작 (v12.3)
cd /d "%~dp0"

set "JAVA_FOUND=0"
set "JAVA_PATH="
set "JAVA_VER="
set "JAVA_MAJOR=0"
set "LOCAL_IP=127.0.0.1"
set "GAME_PORT=25565"
set "BEDROCK_PORT=19132"
set "EULA_ACCEPTED=0"
set "JAR_FOUND=0"
set "GEYSER_FOUND=0"
set "FLOODGATE_FOUND=0"

cls
echo ================================================================
echo   마크 서버 - 한 번에 시작 (v12.3)
echo   이 파일 하나만 더블클릭하면 됩니다!
echo ================================================================
echo.

if not exist "%~dp0viewer.py" goto :MISSING_FILES
if not exist "%~dp0start_server.ps1" goto :MISSING_FILES
if not exist "%~dp0server" mkdir "%~dp0server"
if not exist "%~dp0logs" mkdir "%~dp0logs"
echo [%date% %time%] 0_여기만_누르세요_서버시작.bat 시작>> "%~dp0logs\launcher_log.txt"

call :FIND_PY
if not defined PY_CMD goto :NO_PY

set "PS1=%~dp0tools\oneclick_ctl.ps1"
if exist "%PS1%" goto :DO_PRECHECK
where java >nul 2>nul
if errorlevel 1 goto :PRECHECK_DONE
set "JAVA_FOUND=1"
set "JAVA_MAJOR=21"
for /f "delims=" %%j in ('where java 2^>nul') do if not defined JAVA_PATH set "JAVA_PATH=%%j"
for /f "delims=" %%v in ('java -version 2^>^&1 ^| findstr /i "version"') do if not defined JAVA_VER set "JAVA_VER=%%v"
goto :PRECHECK_DONE

:DO_PRECHECK
for /f "usebackq tokens=1,* delims==" %%a in (`powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Action precheck`) do set "%%a=%%b"

:PRECHECK_DONE
if not defined JAVA_MAJOR set "JAVA_MAJOR=0"
if not defined JAVA_FOUND set "JAVA_FOUND=0"
if "%JAVA_FOUND%"=="1" goto :JAVA_OK

echo [문제] Java 가 설치되어 있지 않거나 PATH 에 없습니다.
echo        마크 서버는 Java 21 (64비트) 이 필요합니다.
echo.
echo   [방법 1] 자동 설치: 지금 winget 으로 Java 21 (Eclipse Temurin) 설치를 시도합니다.
echo   [방법 2] 직접 설치: 아래 주소에서 Java 21 Windows x64 .msi 를 받아 설치합니다.
echo            https://adoptium.net/temurin/releases/?version=21
echo.
set "JA="
set /p "JA=자동 설치를 지금 시도할까요? y 입력 = 자동 설치, 그냥 Enter = 다운로드 페이지 열기 : "
if /i "%JA%"=="y" goto :JAVA_WINGET
start "" "https://adoptium.net/temurin/releases/?version=21"
echo.
echo [안내] 브라우저에서 Java 21 을 설치한 뒤 이 파일을 다시 더블클릭하세요.
echo        설치할 때 "Set JAVA_HOME variable" 과 "Add to PATH" 를 켜 두면 좋습니다.
pause
exit /b 1

:JAVA_WINGET
where winget >nul 2>nul
if errorlevel 1 goto :JAVA_NO_WINGET
echo.
echo [안내] Java 21 (Eclipse Temurin) 자동 설치를 시작합니다. 잠시만 기다려 주세요...
winget install -e --id EclipseAdoptium.Temurin.21.JDK
echo.
echo [안내] 설치가 끝났으면 이 창을 닫고 0_여기만_누르세요_서버시작.bat 을 다시 더블클릭하세요.
pause
exit /b 0

:JAVA_NO_WINGET
echo.
echo [안내] winget 이 없어 자동 설치를 할 수 없습니다.
echo        브라우저로 다운로드 페이지를 엽니다: https://adoptium.net/temurin/releases/?version=21
start "" "https://adoptium.net/temurin/releases/?version=21"
pause
exit /b 1

:JAVA_OK
if %JAVA_MAJOR% GEQ 21 goto :EULA_STEP
echo [주의] 감지된 Java 버전이 %JAVA_MAJOR% 입니다. 마크 1.21 서버는 Java 21 이상이 필요합니다.
echo        지금 버전: %JAVA_VER%
echo        계속 진행할 수는 있지만 서버가 안 켜질 수 있습니다.
echo.
set "OLDGO="
set /p "OLDGO=계속 진행할까요? y 입력 = 계속, 그냥 Enter = 종료 : "
if /i "%OLDGO%"=="y" goto :EULA_STEP
exit /b 0

:EULA_STEP
if "%EULA_ACCEPTED%"=="1" goto :SHOW_STATUS

cls
echo ================================================================
echo   처음 한 번만: 마인크래프트 EULA 동의
echo ================================================================
echo.
echo   마크 서버를 켜려면 Mojang 의 최종 사용자 라이선스 계약(EULA)에
echo   동의해야 합니다.
echo.
echo   약관 전문: https://aka.ms/MinecraftEULA
echo   동의하면 server\eula.txt 파일에 eula=true 가 저장됩니다.
echo.
set "EU="
set /p "EU=동의하시면 y 를 입력하고 Enter, 동의하지 않으면 그냥 Enter : "
if /i "%EU%"=="y" goto :EULA_WRITE
echo.
echo [취소] EULA 에 동의하지 않으면 마크 서버를 켤 수 없습니다.
echo        브라우저로 약관 전문을 엽니다. 동의한다면 다시 실행해 주세요.
start "" "https://aka.ms/MinecraftEULA"
pause
exit /b 1

:EULA_WRITE
if not exist "%~dp0server" mkdir "%~dp0server"
>"%~dp0server\eula.txt" echo eula=true
echo [완료] server\eula.txt 에 동의(eula=true)를 저장했습니다.

:SHOW_STATUS
set "JAR_STATE=없음 → 첫 시작 때 자동으로 받습니다"
if "%JAR_FOUND%"=="1" set "JAR_STATE=준비됨 (server\server.jar)"
set "PLUGIN_STATE=없음 → 지금은 PC(Java) 접속만 됩니다. 모바일은 Geyser + Floodgate 플러그인이 필요합니다"
if "%GEYSER_FOUND%"=="1" if "%FLOODGATE_FOUND%"=="1" set "PLUGIN_STATE=Geyser + Floodgate 준비됨 → 모바일 접속도 됩니다"

cls
echo ================================================================
echo   준비 완료! 아래 내용만 잠깐 확인해 주세요.
echo ================================================================
echo.
echo   [Java]          %JAVA_VER%
echo   [Java 경로]     %JAVA_PATH%
echo.
echo   [PC 주소]       %LOCAL_IP%:%GAME_PORT%   (TCP, Java 에디션)
echo   [모바일 주소]   %LOCAL_IP%  /  포트 %BEDROCK_PORT%   (TCP+UDP · NetherNet, Bedrock 26.60+)
echo.
echo   [서버 파일]     %JAR_STATE%
echo   [모바일 플러그인] %PLUGIN_STATE%
echo.
echo   [대시보드]      자동으로 열립니다 → http://127.0.0.1:8787
echo   [서버 시작]     대시보드가 열리면서 서버도 자동으로 켜집니다
echo.
echo   ----------------------------------------------------------------
echo   * 처음 실행이면 서버 파일 다운로드 때문에 1~2분 걸릴 수 있습니다.
echo   * 끌 때는 검은 창의 X 가 아니라 대시보드의 [안전하게 끄기] 버튼을 누르세요.
echo   * 모바일 플러그인이 없다면 대시보드의 [문제 자동 진단] 을 눌러 안내를 보세요.
echo   ----------------------------------------------------------------
echo.
echo   5초 뒤 자동으로 시작합니다... 바로 시작하려면 아무 키나 누르세요
timeout /t 5 >nul 2>nul

echo.
echo [시작] 대시보드와 서버를 켭니다. 이 창을 닫으면 서버와 대시보드가 함께 꺼집니다.
echo [%date% %time%] viewer.py --auto-start 실행>> "%~dp0logs\launcher_log.txt"
%PY_CMD% "%~dp0viewer.py" --auto-start
set "EXITCODE=%errorlevel%"
echo.
if not "%EXITCODE%"=="0" goto :PY_CRASH
echo [안내] 대시보드가 종료되었습니다.
echo        이미 다른 창에서 대시보드를 켜 두었다면 그 창은 그대로 유지됩니다.
echo [%date% %time%] viewer.py 정상 종료>> "%~dp0logs\launcher_log.txt"
pause
exit /b 0

:PY_CRASH
echo [오류] 제어 패널이 비정상으로 끝났습니다. 종료 코드: %EXITCODE%
echo        자동진단_실행.bat 을 더블클릭하면 원인과 해결법을 확인할 수 있습니다.
echo        코드 9009 라면 Python 설치 때 "Add python.exe to PATH" 를 체크했는지 확인하세요.
echo [%date% %time%] [오류] viewer.py 비정상 종료 코드=%EXITCODE%>> "%~dp0logs\launcher_log.txt"
pause
exit /b %EXITCODE%

:NO_PY
echo.
echo [안내] Python 3.8 이상을 찾지 못했습니다.
echo        대시보드 없이 서버 콘솔만 바로 켭니다. 마크 서버는 Python 없이도 동작합니다.
echo        대시보드를 쓰려면 https://www.python.org/downloads/ 에서 설치할 때
echo        "Add python.exe to PATH" 를 꼭 체크하세요.
echo.
echo   3초 뒤 서버 콘솔을 시작합니다...
timeout /t 3 >nul 2>nul
if exist "%~dp0서버실행.bat" call "%~dp0서버실행.bat"
if exist "%~dp0서버실행.bat" exit /b 0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_server.ps1"
pause
exit /b 0

:MISSING_FILES
echo [오류] 필수 파일을 찾을 수 없습니다. viewer.py / start_server.ps1 / server 폴더가 있어야 합니다.
echo [해결] zip 파일을 마우스 오른쪽 → "압축 풀기" 로 폴더에 완전히 푼 뒤,
echo        그 폴더 안의 0_여기만_누르세요_서버시작.bat 을 더블클릭하세요.
echo        zip 파일 안에서 바로 실행하면 동작하지 않습니다.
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
