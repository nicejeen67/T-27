import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../server/database.mjs';
import { hashPassword, verifyPassword, tokenHash, createAuth } from '../server/auth.mjs';

const summary = (currency = 0) => ({ memberLevel:1, currency, score:0, campaignId:'stage-01', fieldIndex:0,
  status:'ready', completedStages:[], leaderIndex:0, selectedIndex:0,
  characters:Array.from({ length:4 }, (_, index) => ({ index, role:['돌격형','속사형','방어형','지원형'][index], rank:1, level:1, xp:0, hp:100, maxHp:100, energy:100, alive:true, flightUnlocked:false })) });
const createUser = (db, username, admin = false) => db.createUser({ username, displayName:username, passwordHash:'test-only', role:admin ? 'admin':'user', status:admin ? 'approved':'pending' });

test('서버 진행 상태, 네 기체, 재화 원장을 원자적으로 저장하고 재시작 후 복원', () => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-db-test-')), filePath = join(dir, 'private', 'game.sqlite');
  let db = createDatabase({ filePath });
  try {
    const admin = createUser(db, 'administrator-test', true), user = createUser(db, 'member-test');
    db.setUserStatus(user.id, 'approved', admin.id);
    const first = db.saveProgress(user.id, { checkpoint:{ state:'first' }, summary:summary(), reason:'initial', expectedRevision:0 });
    assert.equal(first.revision, 1);
    db.saveProgress(user.id, { checkpoint:{ state:'second' }, summary:summary(5000), reason:'pickup', expectedRevision:1 });
    const third = summary(0); third.characters[3].hp = 0; third.characters[3].alive = false;
    db.saveProgress(user.id, { checkpoint:{ state:'third' }, summary:third, reason:'service:repair', expectedRevision:2 });
    db.saveProgress(user.id, { checkpoint:{ state:'fourth' }, summary:third, reason:'autosave', expectedRevision:3 });
    assert.deepEqual(db.listWalletLedger(user.id).map(row => [row.amount,row.balance,row.reason]), [[-5000,0,'service:repair'],[5000,5000,'pickup'],[0,0,'initial']]);
    assert.equal(db.connection.prepare('SELECT COUNT(*) count FROM characters WHERE user_id=?').get(user.id).count, 4);
    assert.equal(db.connection.prepare('SELECT alive FROM characters WHERE user_id=? AND character_index=3').get(user.id).alive, 0);
    assert.throws(() => db.saveProgress(user.id, { checkpoint:{}, summary:summary(10000), expectedRevision:1 }), error => error.code === 'SAVE_CONFLICT');
    assert.equal(db.loadProgress(user.id).revision, 4);
    assert.equal(db.loadProgress(user.id).summary.currency, 0);
    const invalid = summary(1000); invalid.characters[0].rank = 11;
    assert.throws(() => db.saveProgress(user.id, { checkpoint:{}, summary:invalid }));
    assert.equal(db.listWalletLedger(user.id).length, 3);
    const expected = db.loadProgress(user.id);
    db.close(); db = createDatabase({ filePath });
    assert.deepEqual(db.loadProgress(user.id), expected);
    assert.equal(db.listUsers().find(item => item.id === user.id).progress.currency, 0);
    assert.equal(db.listUsers().some(item => Object.hasOwn(item, 'password_hash')), false);
    assert.equal(db.loadProgress(admin.id), null);
  } finally { db.close(); rmSync(dir, { recursive:true, force:true }); }
});

test('관리자 상태 변경, 마지막 관리자 보호 및 회원 세션 무효화', () => {
  const db = createDatabase({ filePath:':memory:' });
  try {
    const admin = createUser(db, 'main-admin', true), user = createUser(db, 'member');
    assert.throws(() => createUser(db, 'MEMBER'), error => error.code === 'USERNAME_TAKEN');
    assert.throws(() => db.setUserStatus(user.id, 'approved', user.id), error => error.code === 'ADMIN_REQUIRED');
    assert.throws(() => db.setUserStatus(admin.id, 'suspended', admin.id), error => error.code === 'SELF_SUSPENSION');
    db.setUserStatus(user.id, 'approved', admin.id);
    db.createSession({ tokenHash:'test-hash', userId:user.id, csrfToken:'test-csrf', expiresAt:new Date(Date.now() + 60000).toISOString() });
    assert.ok(db.getSession('test-hash'));
    db.setUserStatus(user.id, 'suspended', admin.id);
    assert.equal(db.getSession('test-hash'), null);
    assert.equal(db.getUserById(user.id).status, 'suspended');
    assert.equal(db.listAudit(user.id)[0].action, 'member.status_changed');
    assert.equal(db.listAudit(user.id)[0].details.previous, 'approved');
    assert.equal(db.listAudit(user.id)[0].details.status, 'suspended');
  } finally { db.close(); }
});

test('비밀번호 해시, 승인 검사 및 평문 세션 비저장', async () => {
  const db = createDatabase({ filePath:':memory:' });
  try {
    const password = randomBytes(20).toString('base64url'), stored = await hashPassword(password);
    assert.notEqual(stored, password);
    assert.equal(await verifyPassword(password, stored), true);
    assert.equal(await verifyPassword('different-password', stored), false);
    const admin = createUser(db, 'main-admin', true);
    const user = db.createUser({ username:'player', displayName:'시험 사용자', passwordHash:stored });
    const auth = createAuth({ db });
    await assert.rejects(auth.login({ username:'player', password }, 'test'), error => error.code === 'ACCOUNT_NOT_APPROVED');
    db.setUserStatus(user.id, 'approved', admin.id);
    const result = await auth.login({ username:'player', password }, 'test');
    assert.match(result.cookie, /HttpOnly; SameSite=Strict/);
    const token = result.cookie.match(/iron_session=([^;]+)/)[1];
    assert.equal(db.getSession(token), null);
    assert.equal(db.getSession(tokenHash(token)).userId, user.id);
    assert.equal(Object.hasOwn(result.user, 'password_hash'), false);
    assert.throws(() => auth.csrf({ headers:{ 'x-csrf-token':'가'.repeat(43) } }, { csrfToken:result.csrfToken }), error => error.code === 'CSRF_INVALID');
  } finally { db.close(); }
});

test('관리자 CLI는 새 계정만 만들고 비밀번호를 출력하지 않음', () => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-admin-test-')), filePath = join(dir, 'private', 'game.sqlite');
  const projectDir = fileURLToPath(new URL('../', import.meta.url));
  try {
    const password = randomBytes(24).toString('base64url');
    const command = ['scripts/create-admin.mjs','--username','cli-admin','--display-name','관리자 시험'];
    const options = { cwd:projectDir, env:{ ...process.env, IRON_DB_PATH:filePath, IRON_ADMIN_PASSWORD:password }, encoding:'utf8' };
    const result = spawnSync(process.execPath, command, options);
    assert.equal(result.status, 0, result.stderr);
    assert.equal((result.stdout + result.stderr).includes(password), false);
    const db = createDatabase({ filePath });
    const user = db.getUserByUsername('cli-admin');
    assert.equal(user.role, 'admin'); assert.equal(user.status, 'approved'); db.close();
    const second = spawnSync(process.execPath, command, options);
    assert.equal(second.status, 1); assert.match(second.stderr, /이미 존재하는/);
  } finally { rmSync(dir, { recursive:true, force:true }); }
});

test('T-27 restores membership, inventory and progress and refuses conflicting databases',async()=>{
  let remote;
  const request=async(url,opts)=>{
    if(opts.body)remote=JSON.parse(opts.body);
    return Response.json(remote?[remote]:[]);
  };
  const db=createDatabase({filePath:':memory:'});
  const flush=await db.connectCloud('test',request);
  const admin=createUser(db,'admin01',true),user=createUser(db,'player01');
  db.setUserStatus(user.id,'approved',admin.id);
  const checkpoint={tanks:[{items:['repair']}],state:{stage:3}};
  db.saveProgress(user.id,{checkpoint,summary:summary(500),reason:'initial',expectedRevision:0});
  await flush();
  db.close();
  const restored=createDatabase({filePath:':memory:'});
  const stop=await restored.connectCloud('test',request);
  const member=restored.getUserByUsername('player01');
  assert.equal(member.status,'approved');
  assert.deepEqual(restored.loadProgress(member.id).checkpoint,checkpoint);
  assert.equal(restored.loadProgress(member.id).summary.currency,500);
  await stop();restored.close();
  const conflict=createDatabase({filePath:':memory:'});
  createUser(conflict,'another');
  await assert.rejects(conflict.connectCloud('test',request),/T-27/);
  conflict.close();
});
