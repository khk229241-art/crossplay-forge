@echo off
chcp 65001 >nul
setlocal EnableExtensions
title CrossPlay Local AI Setup - Ollama
set "BASE=%~dp0"
set "HELPER=%BASE%ollama_vram_helper.py"
if exist "%HELPER%" goto HELPER_PATH_OK
if exist "%BASE%tools\ollama_vram_helper.py" set "HELPER=%BASE%tools\ollama_vram_helper.py"
:HELPER_PATH_OK
set "MODELFILE=%BASE%Modelfile.crossplay"
set "MODEL_NAME=crossplay-admin"
set "PY_CMD="
set "PY_MISSING=0"
set "SUGGESTED="
set "VRAM_TEXT=not detected"
set "GPU_TEXT=unknown"
set "SETUP_DETECTED=0"
set "SETUP_GPU="
set "SETUP_VRAM_MB=0"
set "SETUP_VRAM_GB=0.0"
set "SETUP_TIER=0"
set "SETUP_SUGGESTED_CHOICE=0"
set "SETUP_MODEL="
set "SETUP_CTX=0"
set "SETUP_REASON="

if exist "%HELPER%" goto HELPER_OK
echo [ERROR] ollama_vram_helper.py was not found next to this .bat file or in the tools folder.
echo         Keep ollama_setup_ai.bat, Modelfile.crossplay and tools\ollama_vram_helper.py together.
pause
exit /b 1
:HELPER_OK

where python >nul 2>nul
if errorlevel 1 goto TRY_PY
python --version >nul 2>nul
if not errorlevel 1 set "PY_CMD=python"
:TRY_PY
if not "%PY_CMD%"=="" goto PY_OK
where py >nul 2>nul
if errorlevel 1 goto PY_OK
py -3 --version >nul 2>nul
if not errorlevel 1 set "PY_CMD=py -3"
:PY_OK
if "%PY_CMD%"=="" set "PY_MISSING=1"

call :FIND_OLLAMA
if not errorlevel 1 goto OLLAMA_OK
echo.
echo [WARN] Ollama was not found on this PC.
echo   This script can install Ollama for you with winget.
echo   Or download the installer from https://ollama.com/download
echo.
where winget >nul 2>nul
if errorlevel 1 goto OLLAMA_NO_WINGET
set "ANS="
set /p "ANS=Install Ollama now with winget? Type Y to install, N to cancel: "
if /i "%ANS%"=="Y" goto OLLAMA_WINGET
echo.
echo Cancelled. Install Ollama from https://ollama.com/download and run this file again.
pause
exit /b 1

:OLLAMA_WINGET
echo.
echo Installing Ollama with winget. This can take a few minutes and may ask for permission.
winget install -e --id Ollama.Ollama --accept-package-agreements --accept-source-agreements
call :FIND_OLLAMA
if not errorlevel 1 goto OLLAMA_OK
echo.
echo [WARN] winget finished but ollama is still not on PATH in this window.
echo   Close this window, open a new one, and run ollama_setup_ai.bat again.
pause
exit /b 1

:OLLAMA_NO_WINGET
echo winget is not available on this PC.
echo Opening the Ollama download page in your browser...
start "" "https://ollama.com/download"
pause
exit /b 1

:OLLAMA_OK
if "%PY_MISSING%"=="1" goto DETECT_SKIP
for /f "usebackq tokens=1,* delims==" %%A in (`%PY_CMD% "%HELPER%" --detect --quiet`) do set "%%A=%%B"
if not "%SETUP_DETECTED%"=="1" goto DETECT_NONE
set "VRAM_TEXT=%SETUP_VRAM_GB% GB"
set "GPU_TEXT=%SETUP_GPU%"
set "SUGGESTED=%SETUP_SUGGESTED_CHOICE%"
goto DETECT_DONE

:DETECT_SKIP
echo.
echo [INFO] Python was not found, so automatic VRAM detection is skipped.
goto DETECT_DONE

:DETECT_NONE
echo.
echo [INFO] NVIDIA GPU was not detected. nvidia-smi is missing or there is no NVIDIA card.
echo [INFO] AMD, Intel and CPU-only PCs: choose a tier manually below. Tier 1 is safest.

:DETECT_DONE
if "%PY_MISSING%"=="1" goto MENU_NO_PY
goto MENU

:MENU
echo.
echo ============================================================
echo   CrossPlay Local AI Setup - Ollama - %MODEL_NAME%
echo ============================================================
echo   GPU  : %GPU_TEXT%
echo   VRAM : %VRAM_TEXT%
if "%SUGGESTED%"=="" goto MENU_PROMPT
echo   Suggested choice for this PC: [%SUGGESTED%]
:MENU_PROMPT
echo.
echo   [1] Tier 1 - 4GB or CPU : qwen3:1.7b         light, num_ctx 4096
echo   [2] Tier 1 - 4GB or CPU : qwen3:4b           tight, num_ctx 2048
echo   [3] Tier 2 - 6GB VRAM   : qwen3:4b           recommended, num_ctx 4096
echo   [4] Tier 2 - 6GB VRAM   : qwen3.5:4b-q4_K_M  num_ctx 4096
echo   [5] Tier 3 - 8GB VRAM   : qwen2.5-coder:7b   recommended, num_ctx 8192
echo   [6] Tier 3 - 8GB VRAM   : qwen3:8b           num_ctx 4096
echo   [7] Tier 4 - 12GB+ VRAM : qwen2.5-coder:14b  recommended, num_ctx 8192
echo   [8] Tier 4 - 12GB+ VRAM : qwen3:14b          num_ctx 8192
echo   [0] Exit
echo.
set "CHOICE="
set /p "CHOICE=Select 0-8 and press Enter: "
if "%CHOICE%"=="0" goto END
if "%CHOICE%"=="1" goto CH_1
if "%CHOICE%"=="2" goto CH_2
if "%CHOICE%"=="3" goto CH_3
if "%CHOICE%"=="4" goto CH_4
if "%CHOICE%"=="5" goto CH_5
if "%CHOICE%"=="6" goto CH_6
if "%CHOICE%"=="7" goto CH_7
if "%CHOICE%"=="8" goto CH_8
echo Invalid choice. Type a number from 0 to 8.
goto MENU

:CH_1
call :INSTALL 1 qwen3:1.7b
goto MENU

:CH_2
call :INSTALL 1 qwen3:4b
goto MENU

:CH_3
call :INSTALL 2 qwen3:4b
goto MENU

:CH_4
call :INSTALL 2 qwen3.5:4b-q4_K_M
goto MENU

:CH_5
call :INSTALL 3 qwen2.5-coder:7b
goto MENU

:CH_6
call :INSTALL 3 qwen3:8b
goto MENU

:CH_7
call :INSTALL 4 qwen2.5-coder:14b
goto MENU

:CH_8
call :INSTALL 4 qwen3:14b
goto MENU

:MENU_NO_PY
echo.
echo ============================================================
echo   CrossPlay Local AI Setup - Ollama - %MODEL_NAME%
echo ============================================================
echo   Python 3 was not found on this PC, so automatic VRAM detection and
echo   custom Modelfile generation are skipped.
echo   You can still install the bundled default preset:
echo     Tier 3 - 8GB VRAM - qwen2.5-coder:7b - num_ctx 8192
echo   For the other tiers install Python 3 from https://www.python.org/downloads/
echo.
echo   [1] Install bundled preset - Tier 3 - qwen2.5-coder:7b
echo   [0] Exit
echo.
set "CHOICE="
set /p "CHOICE=Select 0-1 and press Enter: "
if "%CHOICE%"=="0" goto END
if "%CHOICE%"=="1" goto CH_BUNDLED
echo Invalid choice. Type 0 or 1.
goto MENU_NO_PY

:CH_BUNDLED
call :INSTALL 3 qwen2.5-coder:7b
goto MENU_NO_PY

:END
echo.
echo Bye. Run this file again anytime to install another model tier.
endlocal
exit /b 0

:FIND_OLLAMA
where ollama >nul 2>nul
if not errorlevel 1 exit /b 0
if exist "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" set "PATH=%LOCALAPPDATA%\Programs\Ollama;%PATH%"
if exist "%ProgramFiles%\Ollama\ollama.exe" set "PATH=%ProgramFiles%\Ollama;%PATH%"
where ollama >nul 2>nul
if not errorlevel 1 exit /b 0
exit /b 1

:INSTALL
set "TIER=%~1"
set "TAG=%~2"
echo.
echo [1/4] Pulling model %TAG% with Ollama...
echo       Large models can take several minutes. Keep this window open.
ollama pull %TAG%
if errorlevel 1 goto PULL_FAIL
echo.
echo [2/4] Preparing Modelfile.crossplay for tier %TIER% - %TAG%
if "%PY_MISSING%"=="1" goto USE_BUNDLED
%PY_CMD% "%HELPER%" --tier %TIER% --model %TAG% --out "%MODELFILE%"
if errorlevel 1 goto GEN_FAIL
goto DO_CREATE

:USE_BUNDLED
if not exist "%MODELFILE%" goto NEED_PY
echo       Using the bundled Modelfile.crossplay - Tier 3 - qwen2.5-coder:7b
goto DO_CREATE

:DO_CREATE
echo.
echo [3/4] Creating the %MODEL_NAME% model from Modelfile.crossplay...
ollama create %MODEL_NAME% -f "%MODELFILE%"
if errorlevel 1 goto CREATE_FAIL
echo.
echo [4/4] Running ollama ps to check VRAM use...
ollama ps
echo.
echo ============================================================
echo   [OK] %MODEL_NAME% is ready on this PC.
echo ============================================================
echo   In ollama ps: PROCESSOR should show GPU and SIZE near the model size.
echo   If PROCESSOR shows 100%% CPU, pick a smaller tier from this menu.
echo   In the CrossPlay AI panel: choose Ollama and model %MODEL_NAME%.
echo   Quick test: ollama run %MODEL_NAME% "Return JSON only."
echo.
pause
exit /b 0

:PULL_FAIL
echo.
echo [ERROR] ollama pull %TAG% failed.
echo   Check your internet connection and that the Ollama app is running,
echo   then choose the same option again. A smaller tier may also help.
echo.
pause
exit /b 1

:GEN_FAIL
echo.
echo [ERROR] Could not generate Modelfile.crossplay.
echo   Run the helper manually to see the error: %HELPER% --tier %TIER% --model %TAG%
echo.
pause
exit /b 1

:NEED_PY
echo.
echo [ERROR] The bundled Modelfile.crossplay was not found.
echo   Install Python 3 from https://www.python.org/downloads/ and run this file again.
echo.
pause
exit /b 1

:CREATE_FAIL
echo.
echo [ERROR] ollama create %MODEL_NAME% failed.
echo   Make sure the model pull finished and Modelfile.crossplay is in this folder.
echo.
pause
exit /b 1
