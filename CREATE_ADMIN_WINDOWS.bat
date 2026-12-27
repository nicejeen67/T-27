@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 LTS 이상을 먼저 설치해 주세요.
  echo https://nodejs.org/en/download
  pause
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 (
  echo 관리자 생성에는 Node.js 24 이상이 필요합니다.
  pause
  exit /b 1
)
echo 최초 관리자 계정을 만듭니다. 기본 관리자 비밀번호는 없습니다.
echo 비밀번호는 입력해도 화면에 표시되지 않습니다.
node --env-file-if-exists=.env scripts/create-admin.mjs
pause
endlocal
