import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const script = resolve(project, 'scripts/backup.mjs');
const runBackup = (file, destination) => spawnSync(process.execPath, [script], {
  cwd: project,
  env: { ...process.env, IRON_DB_PATH: file, IRON_BACKUP_DIR: destination },
  encoding: 'utf8',
  timeout: 15000
});

test('실행 중 WAL DB를 일관되게 백업하고 기존 백업을 덮어쓰지 않는다', async () => {
  const folder = await mkdtemp(resolve(tmpdir(), 'iron-backup-test-'));
  const source = resolve(folder, 'source.sqlite');
  const destination = resolve(folder, 'backups');
  const db = new DatabaseSync(source);
  try {
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE example (id INTEGER PRIMARY KEY, amount INTEGER NOT NULL);');
    db.prepare('INSERT INTO example(id, amount) VALUES (?, ?)').run(1, 15000);
    const first = runBackup(source, destination);
    assert.equal(first.status, 0, first.stderr);
    const files = await readdir(destination);
    assert.equal(files.length, 1);
    const backupPath = resolve(destination, files[0], 'iron-squad.sqlite');
    const copied = new DatabaseSync(backupPath, { readOnly: true });
    try {
      assert.equal(copied.prepare('SELECT amount FROM example WHERE id=1').get().amount, 15000);
      assert.equal(copied.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    } finally { copied.close(); }
    const modified = (await stat(backupPath)).mtimeMs;
    db.prepare('UPDATE example SET amount=? WHERE id=?').run(19000, 1);
    const second = runBackup(source, destination);
    assert.equal(second.status, 0, second.stderr);
    assert.equal((await readdir(destination)).length, 2);
    assert.equal((await stat(backupPath)).mtimeMs, modified);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('공개 웹 폴더에는 회원 DB 백업을 저장하지 않는다', async () => {
  const folder = await mkdtemp(resolve(tmpdir(), 'iron-backup-private-'));
  const source = resolve(folder, 'source.sqlite');
  const db = new DatabaseSync(source);
  const target = resolve(project, 'public', 'should-not-create-private-backup');
  try {
    db.exec('CREATE TABLE example (id INTEGER);');
    const outcome = runBackup(source, target);
    assert.equal(outcome.status, 1);
    assert.match(outcome.stderr, /public/);
    assert.equal(existsSync(target), false);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('없는 DB를 백업할 때 빈 DB를 새로 만들지 않는다', async () => {
  const folder = await mkdtemp(resolve(tmpdir(), 'iron-backup-missing-'));
  const source = resolve(folder, 'missing.sqlite');
  try {
    const outcome = runBackup(source, resolve(folder, 'backups'));
    assert.equal(outcome.status, 1);
    assert.equal(existsSync(source), false);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
