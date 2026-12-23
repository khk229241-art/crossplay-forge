@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PaperMC Oracle Cloud 24h Server Connection Helper (v12.5)
cd /d "%~dp0"

rem ============================================================
rem  oracle_connect.bat - PaperMC PC AllInOne v12.5 [Optional] Oracle Cloud helper
rem  - Uses only the built-in Windows ssh / scp commands. No extra install needed.
rem  - Connection settings (IP, user, key path) are stored only in oracle_config.bat
rem    in this folder and are not included in the zip. Do not share keys or public IPs.
rem ============================================================

set "CFG=%~dp0oracle_config.bat"
set "GUIDE="
for %%F in ("%~dp0*.txt") do set "GUIDE=%%~fF"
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
echo  [ERROR] Windows built-in ssh / scp commands were not found.
echo ============================================================
echo  Windows 10 1809+ and Windows 11 include the OpenSSH client by default.
echo  How to install:
echo    1. Settings - Apps - Optional features - Add a feature
echo    2. Find "OpenSSH Client" and install it
echo    3. Close this window and run this launcher again
echo  Or run this in an Administrator PowerShell:
echo    Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0
echo.
pause
exit /b 1

:MENU
cls
echo ============================================================
echo   PaperMC Oracle Cloud 24h Server Connection Helper - v12.5
echo ============================================================
echo   Host IP     : %ORACLE_IP%
if not defined ORACLE_IP echo   Host IP     : not set yet - run [1] first
echo   SSH user    : %ORACLE_USER%    SSH port: %ORACLE_PORT%
echo   Key file    : %ORACLE_KEY%
if not defined ORACLE_KEY echo   Key file    : not set yet - run [1] first
echo.
echo   [1] Save connection settings - IP, SSH user, key file path
echo   [2] Upload setup_oracle_mc.sh + mobile_bridge.py to the VM and run install
echo   [3] Upload this PC server\world to the Oracle VM
echo   [4] Check Oracle VM status / open SSH
echo   [5] Safe SSH port forwarding - phone bridge 8765, no Oracle firewall opening needed
echo   [6] Open the Oracle Cloud 24h guide
echo   [0] Exit
echo.
echo   * The VM bridge 8765 is reached safely through the [5] SSH tunnel.
echo.
set "MENU="
set /p "MENU=Enter a number, 0-6: "
if "%MENU%"=="1" goto :SETUP_CFG
if "%MENU%"=="2" goto :UPLOAD_INSTALL
if "%MENU%"=="3" goto :UPLOAD_WORLD
if "%MENU%"=="4" goto :STATUS_SSH
if "%MENU%"=="5" goto :TUNNEL
if "%MENU%"=="6" goto :OPEN_GUIDE
if "%MENU%"=="0" goto :END
echo.
echo [INFO] Enter a number between 0 and 6.
timeout /t 1 >nul
goto :MENU

:NEED_CFG
echo.
echo [INFO] Run [1] Save connection settings first.
pause
goto :MENU

:NEED_KEY
echo.
echo [INFO] Key file not found: "%ORACLE_KEY%"
echo        Check the key file path in [1] Save connection settings.
pause
goto :MENU

:SETUP_CFG
cls
echo ============================================================
echo  [1] Save Oracle VM connection settings
echo ============================================================
echo  - Enter the Public IP address of the instance from the OCI console.
echo  - The SSH key file is the .key or .pem file downloaded when the instance was created.
echo  - Settings are stored only in oracle_config.bat in this folder. It is not in the zip.
echo.
set "NEW_IP="
set /p "NEW_IP=1) Oracle VM public IP - example 168.110.12.34: "
if not defined NEW_IP goto :SETUP_CFG_CANCEL
set "NEW_IP=%NEW_IP: =%"
set "NEW_USER="
set /p "NEW_USER=2) SSH user name - Enter = ubuntu: "
if not defined NEW_USER set "NEW_USER=ubuntu"
set "NEW_PORT="
set /p "NEW_PORT=3) SSH port - Enter = 22: "
if not defined NEW_PORT set "NEW_PORT=22"
echo %NEW_PORT%| findstr /r "^[0-9][0-9]*$" >nul
if errorlevel 1 set "NEW_PORT=22"
set "NEW_KEY="
set /p "NEW_KEY=4) SSH private key file path - example C:\Users\me\Downloads\ssh-key.key: "
if not defined NEW_KEY goto :SETUP_CFG_CANCEL
set "NEW_KEY=%NEW_KEY:"=%"
if exist "%NEW_KEY%" goto :SETUP_CFG_SAVE
echo.
echo [WARN] Key file not found at this path: "%NEW_KEY%"
set "GO="
set /p "GO=Save this path anyway? Y/N: "
if /i not "%GO%"=="Y" goto :SETUP_CFG_CANCEL

:SETUP_CFG_SAVE
> "%CFG%" echo rem Oracle Cloud connection config - local only, not included in zip
>> "%CFG%" echo set "ORACLE_IP=%NEW_IP%"
>> "%CFG%" echo set "ORACLE_USER=%NEW_USER%"
>> "%CFG%" echo set "ORACLE_PORT=%NEW_PORT%"
>> "%CFG%" echo set "ORACLE_KEY=%NEW_KEY%"
set "ORACLE_IP=%NEW_IP%"
set "ORACLE_USER=%NEW_USER%"
set "ORACLE_PORT=%NEW_PORT%"
set "ORACLE_KEY=%NEW_KEY%"
echo.
echo [DONE] Connection settings saved: "%CFG%"
echo        - IP: %ORACLE_IP% / user: %ORACLE_USER% / port: %ORACLE_PORT%
echo        - key: %ORACLE_KEY%
echo.
echo [SECURITY] Never share oracle_config.bat or the .key / .pem key file with anyone.
pause
goto :MENU

:SETUP_CFG_CANCEL
echo.
echo [INFO] Saving settings cancelled.
pause
goto :MENU

:UPLOAD_INSTALL
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [2] Upload install files to the Oracle VM
echo ============================================================
echo  Target: %ORACLE_USER%@%ORACLE_IP%:~/papermc/
echo  - setup_oracle_mc.sh - Linux install script
echo  - mobile_bridge.py - phone remote bridge, run with --no-qr
echo  - mobile_app.html / manifest.json / icon-192.png / icon-512.png - browser remote UI
echo.
if not exist "%SETUP%" goto :NO_SETUP_FILE
if not exist "%PKG%\mobile_bridge.py" goto :NO_BRIDGE_FILE
echo  [INFO] Creating ~/papermc on the VM and copying files...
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
echo  [DONE] File upload succeeded.
echo.
echo  Now run the install command on the VM:
echo    ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% %ORACLE_USER%@%ORACLE_IP% "chmod +x ~/papermc/setup_oracle_mc.sh && bash ~/papermc/setup_oracle_mc.sh --accept-eula --open-ports --install-service"
echo  - Installs Java 21/25, downloads the latest stable PaperMC build, accepts eula.txt,
echo    sets iptables firewall rules, and creates the systemd auto start service.
echo  - To only check first, use --dry-run instead of --install-service.
echo.
set "RUN="
set /p "RUN=Run the install command now? Y/N: "
if /i not "%RUN%"=="Y" goto :UPLOAD_INSTALL_DONE
echo.
echo  [INFO] Running install. This can take 1-3 minutes or more...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "chmod +x ~/papermc/setup_oracle_mc.sh && bash ~/papermc/setup_oracle_mc.sh --accept-eula --open-ports --install-service"
if errorlevel 1 goto :INSTALL_FAIL
echo.
echo  [DONE] Install command finished normally.
:UPLOAD_INSTALL_DONE
echo.
echo  Next: add TCP 25565, UDP 19132, and TCP 19132 to the OCI VCN Security List Ingress Rules.
echo        See the OCI VCN Ingress Rules section in guide [6].
echo        Use [3] to move the world.
pause
goto :MENU

:NO_SETUP_FILE
echo  [ERROR] setup_oracle_mc.sh was not found: "%SETUP%"
echo         Run this from the fully extracted zip folder.
pause
goto :MENU

:NO_BRIDGE_FILE
echo  [ERROR] mobile_bridge.py was not found: "%PKG%\mobile_bridge.py"
echo         Run this from the fully extracted zip folder.
pause
goto :MENU

:SSH_FAIL
echo.
echo  [ERROR] SSH connection or command failed.
goto :SSH_TIPS

:SCP_FAIL
echo.
echo  [ERROR] File upload with scp failed.
goto :SSH_TIPS

:INSTALL_FAIL
echo.
echo  [ERROR] The remote install command failed. Check the error message above.
goto :SSH_TIPS

:SSH_TIPS
echo  Things to check:
echo   1. Is the public IP and user name ubuntu correct?  Current: %ORACLE_USER%@%ORACLE_IP% port %ORACLE_PORT%
echo   2. Is the key file path correct?  Current: "%ORACLE_KEY%"
echo   3. Is the instance Running in the OCI console?
echo   4. If you see UNPROTECTED PRIVATE KEY FILE, tighten key file permissions:
echo        icacls "%ORACLE_KEY%" /inheritance:r /grant:r "%USERNAME%:R"
echo   5. On first connect, type yes when asked to confirm the fingerprint.
pause
goto :MENU

:UPLOAD_WORLD
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [3] Upload this PC server\world to the Oracle VM
echo ============================================================
set "WORLD=%PKG%\server\world"
if not exist "%WORLD%" goto :NO_WORLD
echo  Source: "%WORLD%"
echo  Target: %ORACLE_USER%@%ORACLE_IP%:~/papermc/world
echo.
echo  [IMPORTANT] Stop both servers safely before uploading.
echo    - PC dashboard Safe Stop button, or type stop in the server console
echo    - Oracle VM: sudo systemctl stop papermc
echo  [INFO] An existing VM world is backed up to world_backup_DATE automatically.
echo  [INFO] A large world takes time to upload. Do not close this window.
echo.
set "GO="
set /p "GO=Stop both servers and start the upload? Y/N: "
if /i not "%GO%"=="Y" goto :UPLOAD_WORLD_CANCEL
echo.
echo  [1/3] Preparing the temporary folder on the VM...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "mkdir -p ~/papermc && rm -rf ~/papermc/world_upload_tmp && mkdir -p ~/papermc/world_upload_tmp"
if errorlevel 1 goto :SSH_FAIL
echo  [2/3] Uploading server\world...
scp -i "%ORACLE_KEY%" -P %ORACLE_PORT% -o ConnectTimeout=20 -r "%WORLD%" %ORACLE_USER%@%ORACLE_IP%:~/papermc/world_upload_tmp/
if errorlevel 1 goto :WORLD_UPLOAD_FAIL
echo  [3/3] Replacing the VM world, previous world is backed up...
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "set -e; cd ~/papermc; if [ -d world ]; then mv world world_backup_$(date +%s); echo '[INFO] Previous world backed up to world_backup_*.'; fi; mv world_upload_tmp/world ./world; rmdir world_upload_tmp 2>/dev/null || true; du -sh world"
if errorlevel 1 goto :WORLD_UPLOAD_FAIL
echo.
echo  [DONE] World upload finished.
echo  - Start the VM server: sudo systemctl start papermc   or ./start.sh on the VM
echo  - To move crossplay plugins Geyser and Floodgate and server.properties, see guide [6]
pause
goto :MENU

:NO_WORLD
echo  [INFO] The PC world folder was not found: "%WORLD%"
echo         Run the PC server once first to create server\world.
echo         To move a world from another PC, copy its server\world into this package's server\ folder.
pause
goto :MENU

:UPLOAD_WORLD_CANCEL
echo.
echo  [INFO] World upload cancelled.
pause
goto :MENU

:WORLD_UPLOAD_FAIL
echo.
echo  [ERROR] A problem occurred during world upload. Check the error message above.
pause
goto :MENU

:STATUS_SSH
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [4] Check Oracle VM status
echo ============================================================
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ConnectTimeout=20 %ORACLE_USER%@%ORACLE_IP% "echo '--- server process ---'; pgrep -af 'java .*server.jar' || echo '(server stopped)'; echo '--- bridge process ---'; pgrep -af mobile_bridge.py || echo '(bridge stopped)'; echo '--- systemd papermc ---'; systemctl is-active papermc 2>/dev/null || true; echo '--- open ports 25565/19132/8765 ---'; ss -ltnu 2>/dev/null | grep -E ':(25565|19132|8765) ' || echo '(no matching port)'; echo '--- bridge PIN config ---'; cat ~/papermc/mobile_config.json 2>/dev/null || echo '(bridge has not run yet)'; echo '--- recent server log ---'; tail -n 12 ~/papermc/logs/latest.log 2>/dev/null || echo '(no log)'"
if errorlevel 1 goto :SSH_FAIL
echo.
echo  - If the bridge is stopped, on the VM run: cd ~/papermc then ./start_bridge.sh
echo    Keep in background: screen -dmS bridge ./start_bridge.sh
echo  - To use the bridge from a phone, use the [5] SSH tunnel. 8765 is closed by default.
echo.
set "GO="
set /p "GO=Open an interactive SSH session? Type Y/N, exit to leave: "
if /i not "%GO%"=="Y" goto :MENU
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% %ORACLE_USER%@%ORACLE_IP%
goto :MENU

:TUNNEL
if not defined ORACLE_IP goto :NEED_CFG
if not defined ORACLE_KEY goto :NEED_CFG
if not exist "%ORACLE_KEY%" goto :NEED_KEY
cls
echo ============================================================
echo  [5] Safe SSH port forwarding - bridge 8765
echo ============================================================
echo  Without opening 8765 on the Oracle firewall or OCI Security List,
echo  connect to the VM bridge 127.0.0.1:8765 through an SSH tunnel.
echo.
echo  [PREP] The bridge must be running on the VM. Example: cd ~/papermc then ./start_bridge.sh
echo         Get the PIN from [4] status or from ~/papermc/mobile_config.json on the VM.
echo.
echo  [A] This PC only - 127.0.0.1:8765      - use in the PC browser
echo  [B] Same Wi-Fi phone too - bind this PC LAN IP:8765
echo      - In the phone PaperMC_Remote_v12.5.apk enter the PC IPv4, port 8765, and PIN
echo      - Use only on trusted home Wi-Fi. HTTP plain text plus PIN.
echo  [0] Back to menu
echo.
set "TUN="
set /p "TUN=Choose A/B/0: "
if /i "%TUN%"=="0" goto :MENU
if /i "%TUN%"=="A" goto :TUNNEL_LOCAL
if /i "%TUN%"=="B" goto :TUNNEL_LAN
echo [INFO] Choose A, B, or 0.
timeout /t 1 >nul
goto :TUNNEL

:TUNNEL_LOCAL
echo.
echo  [INFO] Starting SSH tunnel: this PC 127.0.0.1:8765 to VM 127.0.0.1:8765
echo  - Close this window or press Ctrl+C to end the tunnel.
echo  - In the PC browser open http://127.0.0.1:8765 and enter the PIN.
echo.
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ExitOnForwardFailure=yes -L 8765:127.0.0.1:8765 -N %ORACLE_USER%@%ORACLE_IP%
echo.
echo  [INFO] Tunnel closed.
pause
goto :MENU

:TUNNEL_LAN
set "PC_LAN_IP="
set "IPTMP=%TEMP%\papermc_lan_ip.txt"
if exist "%IPTMP%" del /q "%IPTMP%" >nul 2>nul
rem PowerShell 5.1 redirects to UTF-16LE, which breaks cmd set /p, so write ASCII directly.
powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object {$_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up'} | Select-Object -First 1).IPv4Address.IPAddress | Out-File -Encoding ascii -NoNewline -FilePath '%IPTMP%'" 2>nul
if not exist "%IPTMP%" goto :TUNNEL_ASK_IP
set /p PC_LAN_IP=<"%IPTMP%"
if exist "%IPTMP%" del /q "%IPTMP%" >nul 2>nul
if not defined PC_LAN_IP goto :TUNNEL_ASK_IP
echo.
echo  [INFO] Found this PC same Wi-Fi IPv4 address: %PC_LAN_IP%
set "GO="
set /p "GO=Allow phone access on this address? Y/N: "
if /i "%GO%"=="Y" goto :TUNNEL_LAN_GO
:TUNNEL_ASK_IP
echo.
echo  [INFO] Could not find this PC IPv4 address automatically.
echo         Run ipconfig in Command Prompt and find the IPv4 address, example 192.168.0.10.
set "PC_LAN_IP="
set /p "PC_LAN_IP=This PC IPv4 address, empty and Enter = cancel: "
if not defined PC_LAN_IP goto :MENU
:TUNNEL_LAN_GO
echo.
echo  [INFO] Starting SSH tunnel: %PC_LAN_IP%:8765 to VM 127.0.0.1:8765
echo  - In the phone app Wi-Fi tab enter PC IP %PC_LAN_IP% / port 8765 / 6 digit PIN
echo  - If the Windows firewall prompt appears, allow Private networks only.
echo  - Close this window or press Ctrl+C to end the tunnel.
echo.
ssh -i "%ORACLE_KEY%" -p %ORACLE_PORT% -o ExitOnForwardFailure=yes -L %PC_LAN_IP%:8765:127.0.0.1:8765 -N %ORACLE_USER%@%ORACLE_IP%
echo.
echo  [INFO] Tunnel closed.
pause
goto :MENU

:OPEN_GUIDE
if not defined GUIDE goto :GUIDE_MISSING
if not exist "%GUIDE%" goto :GUIDE_MISSING
start "" "%GUIDE%"
goto :MENU

:GUIDE_MISSING
echo  [INFO] Guide file not found in oracle_cloud folder.
pause
goto :MENU

:END
endlocal
exit /b 0
