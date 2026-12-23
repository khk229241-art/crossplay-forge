@echo off
chcp 65001 >nul
title PaperMC PC 올인원 통합 런처 v12.3
cd /d "%~dp0"

if not exist "%~dp0logs" mkdir "%~dp0logs"
if not exist "%~dp0logs\error_reports" mkdir "%~dp0logs\error_reports"

:MENU
cls
echo ============================================================
echo   PaperMC PC 올인원 통합 런처 v12.3
echo   마크 크로스플레이 서버를 쉽고 편하게 켜고 관리하세요.
echo ============================================================
echo.
echo   [1] [추천·기본] 대시보드 시작  (PC 제어 패널, http://127.0.0.1:8787)
echo   [2] 서버만 바로 실행          (start_server.ps1 콘솔)
echo   [3] 휴대폰 리모컨 브리지      (Wi-Fi, HTTP 8765 / UDP 8766)
echo   [4] 블루투스 리모컨 브리지    (RFCOMM 채널 4)
echo   [5] 자동 오류·환경 진단       (error_advisor.py)
echo   [6] 리소스팩 자동 변환        (java_packs -^> bedrock_packs)
echo   [7] PC 모드(.jar) 분석기      (자산 추출 / AI 재구현 초안)
echo   [8] 방화벽 규칙 추가          (TCP 25565 / UDP·TCP 19132)
echo   [9] 방화벽 규칙 삭제
echo   [10] 설명서 열기              (1순위 설명서.txt / 주제별 정리.html / PaperMC 가이드)
echo   [0] 종료
echo.
echo   ※ 대시보드(8787)와 휴대폰 리모컨(8765)은 포트가 달라 동시에 켜도 됩니다.
echo.
set "MENU="
set /p "MENU=번호를 입력하세요 (Enter = 1): "
if not defined MENU set "MENU=1"

if "%MENU%"=="1" goto :DASHBOARD
if "%MENU%"=="2" goto :SERVER_ONLY
if "%MENU%"=="3" goto :MOBILE_BRIDGE
if "%MENU%"=="4" goto :BT_BRIDGE
if "%MENU%"=="5" goto :DIAG
if "%MENU%"=="6" goto :PACK_CONV
if "%MENU%"=="7" goto :MOD_CONV
if "%MENU%"=="8" goto :FIREWALL_ADD
if "%MENU%"=="9" goto :FIREWALL_DEL
if "%MENU%"=="10" goto :DOCS
if "%MENU%"=="0" goto :END
echo.
echo [안내] 0~10 사이의 번호를 입력하세요.
pause
goto :MENU

:DASHBOARD
call :FIND_PY
if not defined PY_CMD goto :NO_PY_DASH
echo [%date% %time%] start_all.bat -> 대시보드 시작 (%PY_CMD%)>> "%~dp0logs\launcher_log.txt"
echo.
echo [v12.3] Python(%PY_CMD%) 제어 패널 + 자동 로그 저장 + 자동 오류 진단을 시작합니다...
echo       브라우저가 열리면 그대로 사용하세요. 이 창을 닫으면 대시보드가 꺼집니다.
echo.
%PY_CMD% "%~dp0viewer.py"
set "EXITCODE=%errorlevel%"
if not "%EXITCODE%"=="0" goto :PY_CRASH
echo [%date% %time%] viewer.py 정상 종료>> "%~dp0logs\launcher_log.txt"
pause
goto :MENU

:NO_PY_DASH
echo [%date% %time%] Python 3.8+ 미감지 - 정적 HTML 모드로 엽니다>> "%~dp0logs\launcher_log.txt"
echo.
echo [주의] 실제 Python 3.8 이상을 찾지 못해 자동 서버 제어·로그 저장이 제한됩니다.
echo [해결법] https://www.python.org/downloads/ 에서 설치할 때 'Add python.exe to PATH'를 체크하세요.
echo          Windows 설정 - 앱 - 고급 앱 설정 - 앱 실행 별칭에서 python.exe/python3.exe 를 끄면 도움이 됩니다.
echo [안내] 지금은 dashboard.html(미리보기)과 1순위 설명서를 엽니다.
start "" "%~dp0dashboard.html"
if exist "%~dp01순위 설명서.txt" start "" "%~dp01순위 설명서.txt"
pause
goto :MENU

:PY_CRASH
echo [%date% %time%] [오류] viewer.py 비정상 종료 코드=%EXITCODE%>> "%~dp0logs\launcher_log.txt"
echo [자동 오류 기록] 실행 시각: %date% %time%>> "%~dp0logs\error_reports\error_launcher_exit.txt"
echo [자동 오류 기록] viewer.py 종료 코드: %EXITCODE%>> "%~dp0logs\error_reports\error_launcher_exit.txt"
echo.
echo [오류] 제어 패널이 비정상 종료되었습니다. (코드 %EXITCODE%)
if "%EXITCODE%"=="9009" echo [해결법] 코드 9009는 Python이 PATH에 없거나 Microsoft Store 별칭 오류입니다. python.org에서 Add to PATH로 설치하세요.
echo [자동 진단] error_advisor.py 로 원인과 해결법을 확인합니다...
echo.
if exist "%~dp0error_advisor.py" call :RUN_DIAG_EXIT %EXITCODE%
echo.
echo 오류 내용과 해결법이 logs\error_reports\ 폴더에 저장되었습니다.
pause
goto :MENU

:SERVER_ONLY
if exist "%~dp0서버실행.bat" ( call "%~dp0서버실행.bat" ) else ( echo [오류] 서버실행.bat 파일이 없습니다. zip을 완전히 압축 해제했는지 확인하세요. & pause )
goto :MENU

:MOBILE_BRIDGE
if exist "%~dp0모바일앱_실행.bat" ( call "%~dp0모바일앱_실행.bat" ) else ( echo [오류] 모바일앱_실행.bat 파일이 없습니다. & pause )
goto :MENU

:BT_BRIDGE
if exist "%~dp0블루투스_실행.bat" ( call "%~dp0블루투스_실행.bat" ) else ( echo [오류] 블루투스_실행.bat 파일이 없습니다. & pause )
goto :MENU

:DIAG
if exist "%~dp0자동진단_실행.bat" ( call "%~dp0자동진단_실행.bat" ) else ( echo [오류] 자동진단_실행.bat 파일이 없습니다. & pause )
goto :MENU

:PACK_CONV
if exist "%~dp0리소스팩_자동변환.bat" ( call "%~dp0리소스팩_자동변환.bat" ) else ( echo [오류] 리소스팩_자동변환.bat 파일이 없습니다. & pause )
goto :MENU

:MOD_CONV
if exist "%~dp0PC모드_베드락변환_분석기.bat" ( call "%~dp0PC모드_베드락변환_분석기.bat" ) else ( echo [오류] PC모드_베드락변환_분석기.bat 파일이 없습니다. & pause )
goto :MENU

:FIREWALL_ADD
if exist "%~dp0firewall.bat" ( call "%~dp0firewall.bat" ) else ( echo [오류] firewall.bat 파일이 없습니다. & pause )
goto :MENU

:FIREWALL_DEL
if exist "%~dp0remove_firewall.bat" ( call "%~dp0remove_firewall.bat" ) else ( echo [오류] remove_firewall.bat 파일이 없습니다. & pause )
goto :MENU

:DOCS
cls
echo ============================================================
echo   설명서 열기
echo ============================================================
echo   [1] [추천] 1순위 설명서.txt          (메모장, 처음이면 여기부터)
echo   [2] 주제별 정리.html              (브라우저용 상세 매뉴얼)
echo   [3] PaperMC_AutoServer_Guide.html  (PaperMC 개념·스크립트 안내)
echo   [4] 필수_준비물_및_유의점_가이드.txt
echo   [0] 메뉴로 돌아가기
echo.
set "DOC="
set /p "DOC=번호를 선택하세요: "
if "%DOC%"=="1" if exist "%~dp01순위 설명서.txt" start "" "%~dp01순위 설명서.txt"
if "%DOC%"=="2" if exist "%~dp0주제별 정리.html" start "" "%~dp0주제별 정리.html"
if "%DOC%"=="3" if exist "%~dp0PaperMC_AutoServer_Guide.html" start "" "%~dp0PaperMC_AutoServer_Guide.html"
if "%DOC%"=="4" if exist "%~dp0필수_준비물_및_유의점_가이드.txt" start "" "%~dp0필수_준비물_및_유의점_가이드.txt"
if "%DOC%"=="0" goto :MENU
if not "%DOC%"=="0" timeout /t 1 >nul
goto :MENU

:FIND_PY
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD exit /b 0
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
exit /b 0

:RUN_DIAG_EXIT
if exist "%~dp0error_advisor.py" %PY_CMD% "%~dp0error_advisor.py" --exit-code %1
exit /b 0

:END
exit /b 0
