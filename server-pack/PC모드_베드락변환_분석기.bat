@echo off
chcp 65001 >nul
setlocal EnableExtensions
title PC 모드(.jar) 분석·자산 추출·호환 리포트 v12.3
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
echo   PC 모드(.jar) 분석·자산 추출·호환 리포트 v12.3
echo   - 입력: java_mods\*.jar  (Fabric / Quilt / Forge / NeoForge)
echo   - 출력: bedrock_addons_out\  (모드별 초안 + *_RP_draft.mcpack / *_BP_draft.mcpack)
echo   - 리포트: mod_conversion_report.txt / mod_conversion_report.json
echo.
echo   [중요] Java 코드(*.class, Mixin, AI/GUI/월드젠/셰이더)는 자동 변환되지 않습니다.
echo          텍스처·언어·사운드·모델 매핑·레시피 7종 초안만 추출합니다. (blockstates는 참고용 파싱)
echo ============================================================
echo.
set "SYNC_ANS="
set "SYNC_ARG="
set /p "SYNC_ANS=생성된 리소스팩 초안(*_RP_draft.mcpack)을 Geyser packs 폴더로 복사할까요? (Y/N, 기본 N): "
if /i "%SYNC_ANS%"=="Y" set "SYNC_ARG=--sync-geyser"
if /i "%SYNC_ANS%"=="YES" set "SYNC_ARG=--sync-geyser"
echo.
set "AI_ANS="
set "AI_ARG="
set "NOPROMPT_ARG=--no-prompt"
echo [선택] AI API(또는 로컬 LLM)로 재구현 초안(Paper 플러그인 뼈대·계획)을 생성할 수 있습니다.
echo        - 기본은 꺼짐(아무것도 외부로 보내지 않음)이며, Y 를 고른 경우에만 실행됩니다.
echo        - 클라우드 API 키: 환경변수 GEMINI_API_KEY / DEEPSEEK_API_KEY / OPENAI_API_KEY 또는 실행 중 입력
echo        - 로컬 LLM(Ollama/LM Studio): 제공자 선택에서 [4] ollama, API 키 불필요
echo          예) OLLAMA_BASE_URL=http://localhost:11434/v1 (기본), OLLAMA_MODEL=qwen2.5-coder:7b (기본)
echo          모델을 지정하지 않으면 실행 중(/api/ps) -^> 설치됨(/api/tags) -^> /v1/models 순으로 자동 감지합니다.
echo          LM Studio 사용 시 OLLAMA_BASE_URL=http://localhost:1234/v1 로 설정하세요.
echo        - 결과는 AI 생성 "초안"이며 컴파일·동작·원본 모드 100% 동일성을 보장하지 않습니다.
set /p "AI_ANS=AI API로 재구현 초안도 생성할까요? (Y/N, 기본 N): "
if /i "%AI_ANS%"=="Y" set "AI_ARG=--ai-rebuild"
if /i "%AI_ANS%"=="Y" set "NOPROMPT_ARG="
echo.
if defined AI_ARG (
  %PY_CMD% "%~dp0mod_converter.py" %SYNC_ARG% %AI_ARG% %NOPROMPT_ARG%
) else (
  %PY_CMD% "%~dp0mod_converter.py" %SYNC_ARG% %NOPROMPT_ARG%
)
set "RC=%errorlevel%"
echo.
echo [안내] Behavior Pack 초안(*_BP_draft.mcpack)은 서버용이 아니므로 Geyser packs 폴더로 복사되지 않습니다.
echo [안내] Geyser 매핑 초안(geyser_custom_mappings_draft.json)은 검토 후 custom_mappings 폴더에 직접 넣어야 합니다.
echo [안내] AI 초안을 생성했다면 bedrock_addons_out\<모드ID>\ai_rebuild_draft\README_주의사항.txt 를 먼저 읽어주세요.
if not "%RC%"=="0" echo [오류] 분석기가 코드 %RC% 로 종료되었습니다. - [해결법] logs\error_reports\ 폴더의 최신 리포트를 확인하세요.
echo.
pause
exit /b 0

:NO_PY
echo [%date% %time%] [오류] PC 모드 분석기 실행 실패: Python 미설치>> "%~dp0logs\launcher_log.txt"
echo [오류] Python 3.8 이상이 필요합니다. - [해결법] python.org 설치 시 'Add python.exe to PATH'를 체크하세요.
pause
exit /b 1
