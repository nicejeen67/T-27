import { DatabaseSync, backup } from 'node:sqlite';
import { access, chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(project, process.env.IRON_DB_PATH || 'data/private/iron-squad.sqlite');
const directory = resolve(project, process.env.IRON_BACKUP_DIR || 'data/backups');
const publicDirectory = resolve(project, 'public');
const relativeToPublic = relative(publicDirectory, directory);

if (process.argv.slice(2).includes('--help')) {
  console.log('사용법: node --env-file-if-exists=.env scripts/backup.mjs');
  console.log('IRON_DB_PATH의 DB를 IRON_BACKUP_DIR 아래 고유 폴더에 안전하게 백업합니다.');
  process.exit(0);
}
if (process.argv.length > 2) {
  console.error('지원하지 않는 인수입니다. --help를 확인하세요.');
  process.exit(1);
}
if (relativeToPublic === '' || (!relativeToPublic.startsWith('..') && !isAbsolute(relativeToPublic))) {
  console.error('백업은 public 폴더 밖에 저장해야 합니다.');
  process.exit(1);
}

let database;
let output;
try {
  await access(source, constants.R_OK);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  const folder = await mkdtemp(resolve(directory, `iron-squad-${stamp}-`));
  await chmod(folder, 0o700);
  output = resolve(folder, 'iron-squad.sqlite');
  database = new DatabaseSync(source, { readOnly: true, timeout: 5000 });
  const pages = await backup(database, output);
  database.close();
  database = undefined;
  await chmod(output, 0o600);
  const check = new DatabaseSync(output, { readOnly: true });
  let healthy;
  try { healthy = check.prepare('PRAGMA integrity_check').get().integrity_check === 'ok'; }
  finally { check.close(); }
  if (!healthy) throw new Error('생성한 백업의 무결성 검사가 실패했습니다.');
  console.log(`백업 완료 (${pages} 페이지): ${output}`);
  console.log('회원 정보가 포함된 파일입니다. 공개 웹 폴더에 올리지 마세요.');
} catch (error) {
  try { database?.close(); } catch {}
  if (output) await rm(output, { force: true }).catch(() => {});
  console.error(`백업 실패: ${error.code === 'ENOENT' ? 'DB 파일이 없습니다. 먼저 관리자 계정을 생성하세요.' : error.message}`);
  process.exitCode = 1;
}
