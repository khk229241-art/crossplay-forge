@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "%~dp01순위 설명서.txt" (
  echo [오류] 1순위 설명서.txt 파일을 찾을 수 없습니다.
  echo [해결법] zip 파일을 폴더에 완전히 압축 해제한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
start "" "%~dp01순위 설명서.txt"
