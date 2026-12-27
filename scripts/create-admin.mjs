import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createDatabase } from '../server/database.mjs';
import { hashPassword, validateIdentity } from '../server/auth.mjs';

const projectDir = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2), values = {};
let db, terminal;
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--help') {
      console.log('관리자 계정 만들기\n  node scripts/create-admin.mjs\n  node scripts/create-admin.mjs --username admin-id --display-name 관리자\n\n비대화형 실행 시 IRON_ADMIN_PASSWORD 환경변수로 비밀번호를 전달하세요.\n비밀번호를 명령행 인수나 배포 ZIP에 기록하지 마세요. 기존 계정은 덮어쓰지 않습니다.');
      process.exit(0);
    }
    if (!['--username','--display-name'].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error('지원하지 않는 인수입니다. --help를 확인하세요.');
    values[args[i]] = args[++i];
  }
  let username = values['--username'], displayName = values['--display-name'], password = process.env.IRON_ADMIN_PASSWORD;
  // The environment is never written to config or a log file.
  delete process.env.IRON_ADMIN_PASSWORD;
  if (!username || !displayName || !password) {
    if (!process.stdin.isTTY) throw new Error('대화형 터미널에서 실행하거나 --username, --display-name, IRON_ADMIN_PASSWORD를 지정하세요.');
    let muted = false;
    const output = new Writable({ write(chunk, _encoding, callback) { if (!muted) process.stdout.write(chunk); callback(); } });
    output.isTTY = process.stdout.isTTY;
    terminal = createInterface({ input:process.stdin, output, terminal:true });
    terminal.on('SIGINT', () => { terminal.close(); process.exitCode = 130; });
    username ||= (await terminal.question('관리자 아이디 (영문·숫자 등 3~32자): ')).trim();
    displayName ||= (await terminal.question('관리자 표시 이름 (2~40자): ')).trim();
    if (!password) {
      const first = terminal.question('관리자 비밀번호 (12~128자, 입력 내용 숨김): '); muted = true;
      password = await first; muted = false; process.stdout.write('\n');
      const second = terminal.question('비밀번호 다시 입력: '); muted = true;
      const repeated = await second; muted = false; process.stdout.write('\n');
      if (password !== repeated) throw new Error('입력한 비밀번호가 일치하지 않습니다.');
    }
    terminal.close(); terminal = null;
  }
  const identity = validateIdentity({ username, displayName, password }, { admin:true });
  db = createDatabase({ filePath:resolve(projectDir, process.env.IRON_DB_PATH || 'data/private/iron-squad.sqlite') });
  if (db.getUserByUsername(identity.username)) throw new Error('이미 존재하는 아이디입니다. 기존 계정은 변경하지 않았습니다.');
  const passwordHash = await hashPassword(identity.password);
  const user = db.createUser({ username:identity.username, displayName:identity.displayName, passwordHash, role:'admin', status:'approved' });
  password = ''; identity.password = '';
  console.log(`관리자 계정이 생성되었습니다: ${user.username}\n서버를 실행한 뒤 이 계정으로 로그인해 회원을 승인하세요.`);
} catch (error) {
  console.error(`관리자 생성 실패: ${error.message}`); process.exitCode = 1;
} finally { terminal?.close(); db?.close(); }
