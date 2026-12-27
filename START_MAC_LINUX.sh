#!/bin/sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Node.js 24 LTS 이상을 먼저 설치하세요: https://nodejs.org/en/download'
  exit 1
fi
if ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"; then
  printf '%s\n' 'Node.js 24 이상이 필요합니다.'
  exit 1
fi
printf '%s\n' '서버가 준비되면 http://127.0.0.1:3000 을 여세요. 종료: Ctrl+C'
exec node --env-file-if-exists=.env server/index.mjs
