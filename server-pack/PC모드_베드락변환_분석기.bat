@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PC Mod .jar Analyzer and Converter v12.3
cd /d "%~dp0"
if not exist "%~dp0logs" mkdir "%~dp0logs"
if not exist "%~dp0java_mods" mkdir "%~dp0java_mods"
if not exist "%~dp0bedrock_addons_out" mkdir "%~dp0bedrock_addons_out"

set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=python"
if defined PY_CMD goto :RUN_MOD
py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)" >nul 2>nul
if %errorlevel% equ 0 set "PY_CMD=py -3"
if defined PY_CMD goto :RUN_MOD
goto :NO_PY

:RUN_MOD
echo ============================================================
echo   PC mod .jar analyzer, asset extract, and compatibility report v12.3
echo   - Input: java_mods\*.jar  - Fabric / Quilt / Forge / NeoForge
echo   - Output: bedrock_addons_out\  - draft mcpack files per mod
echo   - Report: mod_conversion_report.txt / mod_conversion_report.json
echo.
echo   [IMPORTANT] Java code is not converted automatically.
echo   Only texture, language, sound, model mapping, and recipe drafts are extracted.
echo ============================================================
echo.
set "SYNC_ANS="
set "SYNC_ARG="
set /p "SYNC_ANS=Copy draft resource packs to Geyser packs folder? Y/N, default N: "
if /i "%SYNC_ANS%"=="Y" set "SYNC_ARG=--sync-geyser"
if /i "%SYNC_ANS%"=="YES" set "SYNC_ARG=--sync-geyser"
echo.
set "AI_ANS="
set "AI_ARG="
set "NOPROMPT_ARG=--no-prompt"
echo [OPTION] AI API or local LLM can generate a rebuild draft: Paper plugin skeleton and plan.
echo          - Off by default. Nothing is sent outside unless you choose Y.
echo          - Cloud API keys: environment variables GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY
echo          - Local LLM Ollama or LM Studio: provider 4 ollama, no API key required
echo            Example: OLLAMA_BASE_URL=http://localhost:11434/v1
echo            LM Studio: set OLLAMA_BASE_URL=http://localhost:1234/v1
echo          - Result is an AI generated draft. Compile and behavior are not guaranteed.
set /p "AI_ANS=Generate an AI rebuild draft too? Y/N, default N: "
if /i "%AI_ANS%"=="Y" set "AI_ARG=--ai-rebuild"
if /i "%AI_ANS%"=="Y" set "NOPROMPT_ARG="
echo.
if defined AI_ARG goto :MOD_AI
%PY_CMD% "%~dp0mod_converter.py" %SYNC_ARG% %NOPROMPT_ARG%
set "RC=%errorlevel%"
goto :MOD_AFTER
:MOD_AI
%PY_CMD% "%~dp0mod_converter.py" %SYNC_ARG% %AI_ARG% %NOPROMPT_ARG%
set "RC=%errorlevel%"
:MOD_AFTER
echo.
echo [INFO] Behavior Pack drafts are not copied to the Geyser packs folder.
echo [INFO] Geyser mapping drafts must be reviewed and copied to custom_mappings manually.
echo [INFO] If an AI draft was generated, read README notes inside bedrock_addons_out\MODID\ai_rebuild_draft\ first.
if not "%RC%"=="0" echo [ERROR] Analyzer exited with code %RC%. Check the latest report in logs\error_reports\.
echo.
pause
exit /b 0

:NO_PY
echo [%date% %time%] [ERROR] PC mod analyzer failed: Python missing>> "%~dp0logs\launcher_log.txt"
echo [ERROR] Python 3.8 or newer is required. Install from python.org and check "Add python.exe to PATH".
pause
exit /b 1
