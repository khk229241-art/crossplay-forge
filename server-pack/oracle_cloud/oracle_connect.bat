@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC 오라클 클라우드 24시간 서버 연결 도우미 (v12.2)
cd /d "%~dp0"

rem ============================================================
rem  oracle_connect.bat - PaperMC PC 올인원 v12.2 [선택] 오라클 클라우드 연결 도우미
rem  - Windows 기본 내장 ssh / scp 만 사용합니다. (추가 프로그램 설치 불필요)
rem  - 연결 설정(IP, 사용자명, 키 경로)은 이 폴더의 oracle_config.bat 에만 저장되며
rem    zip 파일에는 포함되지 않습니다. 비밀키/공인 IP 를 남에게 공유하지 마세요.
rem ============================================================

set "CFG=%~dp0oracle_config.bat"
set "GUIDE=%~dp0오라클_클라우드_24시간_가이드.txt"
set "SETUP=%~dp0setup_oracle_mc.sh"
set "PKG=%~dp0.."

if exist "%CFG%" call "%CFG%"
if not defined ORACLE_USER set "ORACLE_USER=ubuntu"
if not defined ORACLE_PORT set "ORACLE_PORT=22"

where ssh >nul 2>nul
if errorlevel 1 goto :NO_SSH
where scp >nul 2>nul
if errorlevel 1 goto :NO_SSH
goto :MENU

:NO_SSH
cls
echo ============================================================
echo  [오류] Windows 기본 ssh / scp 명령을 찾을 수 없습니다.
echo ============================================================
echo  Windows 10 (1809 이상) / Windows 11 은 OpenSSH 클라이언트가 기본 포함입니다.
echo  설치 방법:
echo    1) 설정 ^> 앱 ^> 선택적 기능 ^> 기능 추가
echo    2) "OpenSSH 클라이언트" 를 찾아 설치
echo    3) 이 창을 닫고 oracle_connect.bat 을 다시 실행
echo  또는 관리자 PowerShell 에서:  Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0
echo.
pause
exit /b 1

:MENU
cls
echo ============================================================
echo   PaperMC 오라클 클라우드 24시간 서버 연결 도우미 (v12.2)
echo ============================================================
echo   호스트 IP   : %ORACLE_IP%
if not defined ORACLE_IP echo   호스트 IP   : (아직 설정 안 됨 - [1] 을 먼저 실행하세요)
echo   SSH 사용자  : %ORACLE_USER%    SSH 포트: %ORACLE_PORT%
echo   키 파일     : %ORACLE_KEY%
if not defined ORACLE_KEY echo   키 파일     : (아직 설정 안 됨 - [1] 을 먼저 실행하세요)
echo.
echo   [1] 연결 설정 저장 (IP, SSH 사용자명, 키 파일 경로)
echo   [2] 오라클 VM에 setup_oracle_mc.sh + mobile_bridge.py 업로드 및 설치 실행 안내
echo   [3] 이 PC의 server\world 월드를 오라클 VM으로 업로드
echo   [4] 오라클 VM 상태 확인 / SSH 접속
echo   [5] 안전한 SSH 포트 포워딩 (휴대폰 브리지 8765 - 오라클 방화벽 개방 불필요)
echo   [6] 오라클 클라우드 24시간 가이드 열기
echo   [0] 종료
echo.
echo   ※ VM 브리지(8765)는 oracle_connect.bat [5] SSH 터널로 안전하게 연결합니다.
echo.
set "MENU="
set /p "MENU=번호를 입력하세요 (0~6): "
if "%MENU%"=="1" goto :SETUP_CFG
if "%MENU%"=="2" goto :UPLOAD_INSTALL
if "%MENU%"=="3" goto :UPLOAD_WORLD
if "%MENU%"=="4" goto :STATUS_SSH
if "%MENU%"=="5" goto :TUNNEL
if "%MENU%"=="6" goto :OPEN_GUIDE
if "%MENU%"=="0" goto :END
echo.
echo [안내] 0~6 사이의 번호를 입력하세요.
timeout /t 1 >nul
goto :MENU

:NEED_CFG
echo.
echo [안내] 먼저 [1] 연결 설정 저장을 실행해 주세요.
pause
goto :MENU

:NEED_KEY
echo.
echo [안내] 키 파일을 찾을 수 없습니다: "%ORACLE_KEY%"
echo        [1] 연결 설정 저장에서 키 파일 경로를 다시 확인하세요.
pause
goto :MENU

:SETUP_CFG
cls
echo ============================================================
echo  [1] 오라클 VM 연결 설정 저장
echo ============================================================
echo  - OCI 콘솔에서 만든 인스턴스의 "공용 IP 주소(Public IP)" 를 입력합니다.
echo  - SSH 키 파일은 인스턴스 생성 시 내려받은 .key 또는 .pem 파일입니다.
echo  - 설정은 이 폴더의 oracle_config.bat 에만 저장됩니다. (zip 에는 없음)
echo.
set "NEW_IP="
set /p "NEW_IP=1) 오라클 VM 공용 IP (예: 168.110.12.34): "
if not defined NEW_IP goto :SETUP_CFG_CANCEL
set "NEW_IP=%NEW_IP: =%"
set "NEW_USER="
set /p "NEW_USER=2) SSH 사용자명 (그냥 Enter = ubuntu): "
if not defined NEW_USER set "NEW_USER=ubuntu"
set "NEW_PORT="
set /p "NEW_PORT=3) SSH 포트 (그냥 Enter = 22): "
if not defined NEW_PORT set "NEW_PORT=22"
echo %NEW_PORT%| findstr /r "^[0-9][0-9]*$" >nul
if errorlevel 1 set "NEW_PORT=22"
set "NEW_KEY="
set /p "NEW_KEY=4) SSH 개인 키 파일 경로 (예: C:\Users\me\Downloads\ssh-key.key): "
if not defined NEW_KEY goto :SETUP_CFG_CANCEL
set "NEW_KEY=%NEW_KEY:"=%"
if exist "%NEW_KEY%" goto :SETUP_CFG_SAVE
echo.
echo [경고] 이 경로에서 키 파일을 찾지 못했습니다: "%NEW_KEY%"
set "GO="
set /p "GO=그래도 이 경로로 저장할까요? (Y/N): "
if /i not "%GO%"=="Y" goto :SETUP_CFG_CANCEL

:SETUP_CFG_SAVE
> "%CFG%" echo rem Oracle Cloud connection config - local only (not included in zip)
>> "%CFG%" echo set "ORACLE_IP=%NEW_IP%"
>> "%CFG%" echo set "ORACLE_USER=%NEW_USER%"
>> "%CFG%" echo set "ORACLE_PORT=%NEW_PORT%"
>> "%CFG%" echo set "ORACLE_KEY=%NEW_KEY%"
set "ORACLE_IP=%NEW_IP%"
set "ORACLE_USER=%NEW_USER%"
set "ORACLE_PORT=%NEW_PORT%"
set "ORACLE_KEY=%NEW_KEY%"
echo.
echo [완료] 연결 설정을 저장했습니다: "%CFG%"
echo        - IP: %ORACLE_IP% / 사용자: %ORACLE_USER% / 포트: %ORACLE_PORT%
echo        - 키: %ORACLE_KEY%
echo.
echo [보안] oracle_config.bat 과 키 파일(.key/.pem)은 다른 사람에게 보내지 마세요.
pause
goto :MENU

:SETUP_CFG_CANCEL
echo.
echo [안내] 설정 저장을 취소했습니다.
pause
goto :MENU

:UPLOAD_INSTALL
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [2] 오라클 VM에 설치 파일 업로드
echo ============================================================
echo  대상: %ORACLE_USER%@%ORACLE_IP%:~/papermc/
echo  - setup_oracle_mc.sh (Linux 설치 스크립트)
echo  - mobile_bridge.py (휴대폰 리모컨 브리지, --no-qr 로 실행)
echo  - mobile_app.html / manifest.json / icon-192.png / icon-512.png (브라우저 리모컨 화면)
echo.
if not exist "%SETUP%" goto :NO_SETUP_FILE
if not exist "%PKG%\mobile_bridge.py" goto :NO_BRIDGE_FILE
echo  [안내] VM 에 ~/papermc 폴더를 만들고 파일을 복사합니다...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "mkdir -p ~/papermc/logs ~/papermc/backups"
if errorlevel 1 goto :SSH_FAIL
set FILES="%SETUP%" "%PKG%\mobile_bridge.py"
if exist "%PKG%\mobile_app.html" set FILES=%FILES% "%PKG%\mobile_app.html"
if exist "%PKG%\manifest.json" set FILES=%FILES% "%PKG%\manifest.json"
if exist "%PKG%\icon-192.png" set FILES=%FILES% "%PKG%\icon-192.png"
if exist "%PKG%\icon-512.png" set FILES=%FILES% "%PKG%\icon-512.png"
scp -i "%ORACLE_KEY%" -P %ORACLE_PORT% -o ConnectTimeout=20 %FILES% %ORACLE_USER%@%ORACLE_IP%:~/papermc/
if errorlevel 1 goto :SCP_FAIL
echo.
echo  [완료] 파일 업로드 성공.
echo.
echo  이제 VM 에서 아래 설치 명령을 실행해야 합니다:
echo    ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% %ORACLE_USER%@%ORACLE_IP% "chmod +x ~/papermc/setup_oracle_mc.sh && bash ~/papermc/setup_oracle_mc.sh --accept-eula --open-ports --install-service"
echo  - Java(21/25) 설치, PaperMC 최신 안정 빌드 다운로드, eula.txt 동의,
echo    방화벽(iptables) 설정, systemd 자동 시작 서비스 생성을 자동으로 진행합니다.
echo  - 먼저 확인만 하려면 --install-service 대신 --dry-run 을 붙이세요.
echo.
set "RUN="
set /p "RUN=지금 바로 위 설치 명령을 실행할까요? (Y/N): "
if /i not "%RUN%"=="Y" goto :UPLOAD_INSTALL_DONE
echo.
echo  [안내] 설치를 실행합니다. 1~3분 이상 걸릴 수 있습니다...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "chmod +x ~/papermc/setup_oracle_mc.sh && bash ~/papermc/setup_oracle_mc.sh --accept-eula --open-ports --install-service"
if errorlevel 1 goto :INSTALL_FAIL
echo.
echo  [완료] 설치 명령이 정상 종료되었습니다.
:UPLOAD_INSTALL_DONE
echo.
echo  다음: 오라클 콘솔 VCN Security List Ingress Rules 에 TCP 25565, UDP 19132, TCP 19132 를 추가하세요.
echo        ([6] 가이드의 'OCI 콘솔 VCN Ingress Rules' 참고)
echo        월드 옮기기는 [3] 을 사용하세요.
pause
goto :MENU

:NO_SETUP_FILE
echo  [오류] setup_oracle_mc.sh 가 없습니다: "%SETUP%"
echo         zip 압축을 완전히 푼 폴더에서 실행하세요.
pause
goto :MENU

:NO_BRIDGE_FILE
echo  [오류] mobile_bridge.py 가 없습니다: "%PKG%\mobile_bridge.py"
echo         zip 압축을 완전히 푼 폴더에서 실행하세요.
pause
goto :MENU

:SSH_FAIL
echo.
echo  [오류] SSH 접속/명령 실행에 실패했습니다.
goto :SSH_TIPS

:SCP_FAIL
echo.
echo  [오류] 파일 업로드(scp)에 실패했습니다.
goto :SSH_TIPS

:INSTALL_FAIL
echo.
echo  [오류] 원격 설치 명령이 실패했습니다. 위에 표시된 오류 메시지를 확인하세요.
goto :SSH_TIPS

:SSH_TIPS
echo  확인할 점:
echo   1) 공용 IP 와 사용자명(ubuntu)이 맞나요?  현재: %ORACLE_USER%@%ORACLE_IP% (포트 %ORACLE_PORT%)
echo   2) 키 파일 경로가 맞나요?  현재: "%ORACLE_KEY%"
echo   3) OCI 콘솔에서 인스턴스가 Running 상태인가요?
echo   4) "UNPROTECTED PRIVATE KEY FILE" 오류가 보이면 키 파일 권한을 좁혀 주세요:
echo        icacls "%ORACLE_KEY%" /inheritance:r /grant:r "%USERNAME%:R"
echo   5) 처음 접속이면 지문(fingerprint) 확인 질문에 yes 를 입력하세요.
pause
goto :MENU

:UPLOAD_WORLD
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [3] 이 PC의 server\world 월드를 오라클 VM으로 업로드
echo ============================================================
set "WORLD=%PKG%\server\world"
if not exist "%WORLD%" goto :NO_WORLD
echo  원본: "%WORLD%"
echo  대상: %ORACLE_USER%@%ORACLE_IP%:~/papermc/world
echo.
echo  [중요] 업로드 전에 두 서버 모두 안전하게 종료하세요.
echo    - PC 대시보드의 [안전 종료(stop)] 또는 서버 콘솔에 stop 입력
echo    - 오라클 VM: sudo systemctl stop papermc
echo  [안내] VM 에 기존 world 가 있으면 world_backup_날짜 로 자동 백업합니다.
echo  [안내] 월드가 크면 업로드에 시간이 걸립니다. 창을 닫지 마세요.
echo.
set "GO="
set /p "GO=서버를 모두 끄고 업로드를 시작할까요? (Y/N): "
if /i not "%GO%"=="Y" goto :UPLOAD_WORLD_CANCEL
echo.
echo  [1/3] VM 쪽 임시 폴더 준비...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "mkdir -p ~/papermc && rm -rf ~/papermc/world_upload_tmp && mkdir -p ~/papermc/world_upload_tmp"
if errorlevel 1 goto :SSH_FAIL
echo  [2/3] server\world 업로드 중...
scp -i "%ORACLE_KEY%" -P %ORACLE_PORT% -o ConnectTimeout=20 -r "%WORLD%" %ORACLE_USER%@%ORACLE_IP%:~/papermc/world_upload_tmp/
if errorlevel 1 goto :WORLD_UPLOAD_FAIL
echo  [3/3] VM 의 world 교체 (기존 world 는 백업)...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "set -e; cd ~/papermc; if [ -d world ]; then mv world world_backup_$(date +%s); echo '[안내] 기존 world 를 world_backup_* 로 백업했습니다.'; fi; mv world_upload_tmp/world ./world; rmdir world_upload_tmp 2>/dev/null || true; du -sh world"
if errorlevel 1 goto :WORLD_UPLOAD_FAIL
echo.
echo  [완료] 월드 업로드가 끝났습니다.
echo  - VM 서버 시작: sudo systemctl start papermc   (또는 VM 에서 ./start.sh)
echo  - 크로스플레이용 플러그인(Geyser/Floodgate)과 server.properties 도 옮기려면 [6] 가이드 참고
pause
goto :MENU

:NO_WORLD
echo  [안내] PC 의 월드 폴더가 없습니다: "%WORLD%"
echo         먼저 PC 서버를 한 번 실행하면 server\world 폴더가 만들어집니다.
echo         다른 PC 의 월드를 옮기려면 그 PC 의 server\world 폴더를 이 패키지의 server\ 안에 복사하세요.
pause
goto :MENU

:UPLOAD_WORLD_CANCEL
echo.
echo  [안내] 월드 업로드를 취소했습니다.
pause
goto :MENU

:WORLD_UPLOAD_FAIL
echo.
echo  [오류] 월드 업로드 중 문제가 발생했습니다. 위 오류 메시지를 확인하세요.
pause
goto :MENU

:STATUS_SSH
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [4] 오라클 VM 상태 확인
echo ============================================================
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "echo '--- 서버 프로세스 ---'; pgrep -af 'java .*server.jar' || echo '(서버 꺼짐)'; echo '--- 브리지 프로세스 ---'; pgrep -af mobile_bridge.py || echo '(브리지 꺼짐)'; echo '--- systemd papermc ---'; systemctl is-active papermc 2>/dev/null || true; echo '--- 열린 포트 (25565/19132/8765) ---'; ss -ltnu 2>/dev/null | grep -E ':(25565|19132|8765) ' || echo '(해당 포트 없음)'; echo '--- 브리지 PIN 설정 ---'; cat ~/papermc/mobile_config.json 2>/dev/null || echo '(브리지를 아직 실행하지 않았습니다)'; echo '--- 최근 서버 로그 ---'; tail -n 12 ~/papermc/logs/latest.log 2>/dev/null || echo '(로그 없음)'"
if errorlevel 1 goto :SSH_FAIL
echo.
echo  - 브리지가 꺼져 있으면 VM 에서:  cd ~/papermc ^&^& ./start_bridge.sh
echo    (백그라운드 유지: screen -dmS bridge ./start_bridge.sh)
echo  - 브리지를 휴대폰에서 쓰려면 [5] SSH 터널을 사용하세요 (8765 는 기본 닫힘).
echo.
set "GO="
set /p "GO=SSH 로 직접 접속할까요? (대화형, exit 로 나오기) (Y/N): "
if /i not "%GO%"=="Y" goto :MENU
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% %ORACLE_USER%@%ORACLE_IP%
goto :MENU

:TUNNEL
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [5] 안전한 SSH 포트 포워딩 (브리지 8765)
echo ============================================================
echo  오라클 방화벽(OCI Security List, iptables)에 8765 를 열지 않고
echo  SSH 터널로 VM 의 브리지(127.0.0.1:8765)에 연결합니다.
echo.
echo  [준비] VM 에서 브리지가 켜져 있어야 합니다. (예: cd ~/papermc ^&^& ./start_bridge.sh)
echo         PIN 은 [4] 상태 확인 또는 VM 의 ~/papermc/mobile_config.json 에서 확인하세요.
echo.
echo  [A] 이 PC에서만 접속 (127.0.0.1:8765)      - PC 브라우저에서 사용
echo  [B] 같은 Wi-Fi 휴대폰도 접속 (이 PC의 LAN IP:8765 로 바인딩)
echo      - 휴대폰 PaperMC_Remote_v12.2.apk 에서 PC의 IPv4, 포트 8765, PIN 입력
echo      - 신뢰할 수 있는 집 Wi-Fi 에서만 사용하세요. (HTTP 평문 + PIN)
echo  [0] 메뉴로 돌아가기
echo.
set "TUN="
set /p "TUN=선택 (A/B/0): "
if /i "%TUN%"=="0" goto :MENU
if /i "%TUN%"=="A" goto :TUNNEL_LOCAL
if /i "%TUN%"=="B" goto :TUNNEL_LAN
echo [안내] A, B, 0 중에서 선택하세요.
timeout /t 1 >nul
goto :TUNNEL

:TUNNEL_LOCAL
echo.
echo  [안내] SSH 터널을 시작합니다: 이 PC의 127.0.0.1:8765 -^> VM 127.0.0.1:8765
echo  - 이 창을 닫거나 Ctrl+C 를 누르면 터널이 끊어집니다.
echo  - PC 브라우저에서 http://127.0.0.1:8765 접속 -^> PIN 입력
echo.
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ExitOnForwardFailure=yes -L 8765:127.0.0.1:8765 -N %ORACLE_USER%@%ORACLE_IP%
echo.
echo  [안내] 터널이 종료되었습니다.
pause
goto :MENU

:TUNNEL_LAN
set "PC_LAN_IP="
set "IPTMP=%TEMP%\papermc_lan_ip.txt"
if exist "%IPTMP%" del /q "%IPTMP%" >nul 2>nul
rem PowerShell 5.1 의 > 리다이렉트는 UTF-16LE 로 저장되어 cmd set /p 가 IP를 깨뜨릴 수 있어 ASCII 로 직접 씁니다.
powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object {$_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up'} | Select-Object -First 1).IPv4Address.IPAddress | Out-File -Encoding ascii -NoNewline -FilePath '%IPTMP%'" 2>nul
if not exist "%IPTMP%" goto :TUNNEL_ASK_IP
set /p PC_LAN_IP=<"%IPTMP%"
if exist "%IPTMP%" del /q "%IPTMP%" >nul 2>nul
if not defined PC_LAN_IP goto :TUNNEL_ASK_IP
echo.
echo  [안내] 이 PC의 같은 Wi-Fi IPv4 주소를 찾았습니다: %PC_LAN_IP%
set "GO="
set /p "GO=이 주소로 휴대폰 접속을 허용할까요? (Y/N): "
if /i "%GO%"=="Y" goto :TUNNEL_LAN_GO
:TUNNEL_ASK_IP
echo.
echo  [안내] PC의 IPv4 주소를 자동으로 찾지 못했습니다.
echo         명령 프롬프트에서 ipconfig 를 실행해 "IPv4 주소" (예: 192.168.0.10) 를 확인하세요.
set "PC_LAN_IP="
set /p "PC_LAN_IP=이 PC의 IPv4 주소 (비우고 Enter = 취소): "
if not defined PC_LAN_IP goto :MENU
:TUNNEL_LAN_GO
echo.
echo  [안내] SSH 터널을 시작합니다: %PC_LAN_IP%:8765 -^> VM 127.0.0.1:8765
echo  - 휴대폰 앱(Wi-Fi 탭)에서 PC IP %PC_LAN_IP% / 포트 8765 / PIN 6자리 입력
echo  - Windows 방화벽 창이 뜨면 '개인 네트워크'만 허용하세요.
echo  - 이 창을 닫거나 Ctrl+C 를 누르면 터널이 끊어집니다.
echo.
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ExitOnForwardFailure=yes -L %PC_LAN_IP%:8765:127.0.0.1:8765 -N %ORACLE_USER%@%ORACLE_IP%
echo.
echo  [안내] 터널이 종료되었습니다.
pause
goto :MENU

:OPEN_GUIDE
if not exist "%GUIDE%" goto :GUIDE_MISSING
start "" "%GUIDE%"
goto :MENU

:GUIDE_MISSING
echo  [안내] 가이드 파일을 찾지 못했습니다: "%GUIDE%"
pause
goto :MENU

:END
endlocal
exit /b 0
