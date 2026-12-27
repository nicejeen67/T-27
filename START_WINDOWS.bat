@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js가 설치되지 않았습니다.
  echo https://nodejs.org/en/download 에서 Node.js 24 LTS 이상을 설치해 주세요.
  pause
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 (
  echo Node.js 24 이상이 필요합니다. 현재 버전을 확인합니다.
  node --version
  pause
  exit /b 1
)
echo 아이언 스쿼드 서버를 시작합니다.
node --env-file-if-exists=.env server/index.mjs --open-browser
if not errorlevel 1 exit /b 0
echo 서버가 종료되었습니다.
pause
endlocal
