@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "%~dp0PaperMC_AutoServer_Guide.html" (
  echo [오류] PaperMC_AutoServer_Guide.html 파일을 찾을 수 없습니다.
  echo [해결법] zip 파일을 폴더에 완전히 압축 해제한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
start "" "%~dp0PaperMC_AutoServer_Guide.html"
