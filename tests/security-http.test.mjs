import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createDatabase } from '../server/database.mjs';
import { hashPassword, sessionCookie } from '../server/auth.mjs';
import { createHttpServer, validateConfig } from '../server/http-server.mjs';

const PASSWORD = 'Local-test-password-739!';

function summaryFor(userId) {
  return {
    memberLevel: 1, currency: 0, score: 0, campaignId: 'stage-01', fieldIndex: 0,
    leaderIndex: 0, selectedIndex: 0, status: 'paused', completedStages: [],
    characters: ['돌격형', '속사형', '방어형', '지원형'].map((role, index) => ({
      index, role, rank: 1, xp: 0, hp: 100, maxHp: 100, energy: 100,
      alive: true, flightUnlocked: false
    })),
    ownerForTest: userId
  };
}

async function fixture() {
  const directory = await mkdtemp(resolve(tmpdir(), 'iron-http-security-'));
  const publicDir = resolve(directory, 'public');
  await mkdir(resolve(publicDir, 'assets/characters'), { recursive: true });
  await writeFile(resolve(publicDir, 'index.html'), '<!doctype html><title>login</title>');
  await writeFile(resolve(publicDir, 'game.html'), '<!doctype html><title>game</title>');
  await writeFile(resolve(publicDir, 'admin.html'), '<!doctype html><title>admin</title>');
  await writeFile(resolve(publicDir, 'assets/characters/test.json'), '{}');
  await writeFile(resolve(directory, 'private-secret.js'), 'never serve this');
  let symlinkAvailable = true;
  try { await symlink(resolve(directory, 'private-secret.js'), resolve(publicDir, 'escape.js')); }
  catch (error) {
    if (process.platform === 'win32' && error.code === 'EPERM') symlinkAvailable = false;
    else throw error;
  }
  const db = createDatabase({ filePath: resolve(directory, 'private/test.sqlite') });
  const calls = [];
  const runtime = {
    getFrame(userId) { calls.push(['frame', userId]); return { ownerId: userId }; },
    connectUser(userId) { calls.push(['connect', userId]); return { ownerId: userId }; },
    dispatch(userId, action) { calls.push(['action', userId, action]); return { ownerId: userId }; },
    save(userId) {
      calls.push(['save', userId]);
      return db.saveProgress(userId, { checkpoint: { ownerId: userId }, summary: summaryFor(userId), reason: 'security-test' });
    },
    disconnectUser(userId) { calls.push(['disconnect', userId]); },
    adminDetail(userId) { return db.loadProgress(userId); }
  };
  // A temporary socket obtains an unused port; no production server is used.
  const probe = createNetServer();
  await new Promise((ok, no) => { probe.once('error', no); probe.listen(0, '127.0.0.1', ok); });
  const port = probe.address().port;
  await new Promise(ok => probe.close(ok));
  const origin = `http://127.0.0.1:${port}`;
  const server = await createHttpServer({ db, runtime, publicDir, mapProvider: () => ({ stages: ['stage-01'] }), config: { port } });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  const request = (method, path, { data, raw, cookie, csrf, originOverride = origin, headers = {} } = {}) => new Promise((ok, no) => {
    const body = raw !== undefined ? raw : data !== undefined ? JSON.stringify(data) : undefined;
    const requestHeaders = { Connection: 'close', ...headers };
    if (method === 'POST' && originOverride !== null) requestHeaders.Origin = originOverride;
    if (body !== undefined) {
      requestHeaders['Content-Type'] ??= 'application/json';
      requestHeaders['Content-Length'] = Buffer.byteLength(body);
    }
    if (cookie) requestHeaders.Cookie = cookie;
    if (csrf) requestHeaders['X-CSRF-Token'] = csrf;
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers: requestHeaders }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json; try { json = JSON.parse(text); } catch { json = null; }
        ok({ status: res.statusCode, headers: res.headers, json, text });
      });
    });
    req.on('error', no); req.setTimeout(10000, () => req.destroy(new Error('HTTP test timed out')));
    req.end(body);
  });
  return { directory, db, request, calls, runtime, symlinkAvailable, async close() {
    await new Promise(ok => server.close(ok)); db.close(); await rm(directory, { recursive: true, force: true });
  } };
}

test('회원 승인·권한·세션·저장 API의 실제 HTTP 경계를 검사한다', async t => {
  const f = await fixture();
  try {
    const admin = f.db.createUser({ username: 'qa-admin', displayName: '검증 관리자', passwordHash: await hashPassword(PASSWORD), role: 'admin', status: 'approved' });
    let a, b, adminSession, aSession, bSession;
    const login = async username => {
      const r = await f.request('POST', '/api/auth/login', { data: { username, password: PASSWORD } });
      assert.equal(r.status, 200, r.text);
      return { cookie: r.headers['set-cookie'][0].split(';')[0], csrf: r.json.data.csrfToken, rawCookie: r.headers['set-cookie'][0] };
    };
    await t.test('가입 폼의 관리자·승인 상태 주입을 거부한다', async () => {
      const r = await f.request('POST', '/api/auth/register', { data: { username: 'forged-admin', displayName: '부정 신청', password: PASSWORD, role: 'admin', status: 'approved' } });
      assert.equal(r.status, 400);
      assert.equal(f.db.getUserByUsername('forged-admin'), null);
    });
    await t.test('가입 직후에는 승인 대기이며 로그인과 게임 자원을 차단한다', async () => {
      for (const username of ['qa-alpha', 'qa-beta']) {
        const r = await f.request('POST', '/api/auth/register', { data: { username, displayName: username, password: PASSWORD } });
        assert.equal(r.status, 201, r.text);
        assert.equal(r.json.data.user.role, 'user'); assert.equal(r.json.data.user.status, 'pending');
        if (username === 'qa-alpha') a = r.json.data.user; else b = r.json.data.user;
      }
      const pending = await f.request('POST', '/api/auth/login', { data: { username: a.username, password: PASSWORD } });
      assert.equal(pending.status, 403); assert.equal(pending.headers['set-cookie'], undefined);
      assert.equal((await f.request('GET', '/api/game/frame')).status, 401);
      assert.equal((await f.request('GET', '/api/maps')).status, 401);
      assert.equal((await f.request('GET', '/assets/characters/test.json')).status, 401);
      const game = await f.request('GET', '/game.html');
      assert.equal(game.status, 303); assert.equal(game.headers.location, '/index.html');
    });
    await t.test('관리자 승인 후 로그인하며 쿠키와 DB 토큰을 보호한다', async () => {
      adminSession = await login(admin.username);
      assert.match(adminSession.rawCookie, /HttpOnly/); assert.match(adminSession.rawCookie, /SameSite=Strict/);
      assert.match(sessionCookie('test-token', true), /Secure/);
      for (const user of [a, b]) {
        const r = await f.request('POST', `/api/admin/users/${user.id}/status`, { ...adminSession, data: { status: 'approved' } });
        assert.equal(r.status, 200, r.text);
      }
      aSession = await login(a.username); bSession = await login(b.username);
      const token = aSession.cookie.split('=')[1];
      const stored = f.db.connection.prepare('SELECT token_hash FROM sessions WHERE user_id=?').get(a.id);
      assert.notEqual(stored.token_hash, token); assert.match(stored.token_hash, /^[0-9a-f]{64}$/);
      const row = f.db.getUserById(a.id);
      assert.notEqual(row.password_hash, PASSWORD); assert.match(row.password_hash, /^scrypt\$/);
    });
    await t.test('일반 회원은 관리자 목록·상세·상태 변경을 실행할 수 없다', async () => {
      for (const path of ['/api/admin/users', `/api/admin/users/${b.id}`]) {
        assert.equal((await f.request('GET', path, aSession)).status, 403);
      }
      const r = await f.request('POST', `/api/admin/users/${b.id}/status`, { ...aSession, data: { status: 'suspended' } });
      assert.equal(r.status, 403); assert.equal(f.db.getUserById(b.id).status, 'approved');
    });
    await t.test('CSRF 토큰과 동일 출처 검증을 적용한다', async () => {
      assert.equal((await f.request('POST', '/api/game/save', { cookie: aSession.cookie, data: {} })).status, 403);
      assert.equal((await f.request('POST', '/api/game/save', { ...aSession, csrf: 'x'.repeat(43), data: {} })).status, 403);
      assert.equal((await f.request('POST', '/api/game/save', { ...aSession, csrf: 'é'.repeat(43), data: {} })).status, 403);
      assert.equal((await f.request('POST', '/api/game/save', { ...aSession, originOverride: 'https://attacker.example', data: {} })).status, 403);
      assert.equal((await f.request('POST', '/api/game/save', { ...aSession, originOverride: null, data: {} })).status, 403);
    });
    await t.test('돈·레벨·다른 회원 ID를 저장 본문에 주입할 수 없다', async () => {
      const before = f.calls.length;
      assert.equal((await f.request('POST', '/api/game/save', { ...aSession, data: { userId: b.id, currency: 99999999, level: 10, checkpoint: {} } })).status, 400);
      assert.equal((await f.request('POST', '/api/game/connect', { ...aSession, data: { userId: b.id } })).status, 400);
      assert.equal(f.calls.length, before);
      const view = await f.request('GET', `/api/game/frame?userId=${b.id}`, aSession);
      assert.equal(view.status, 200); assert.equal(view.json.data.ownerId, a.id);
      assert.equal((await f.request('POST', '/api/game/save', { ...aSession, data: {} })).status, 200);
      assert.equal(f.db.loadProgress(a.id).summary.ownerForTest, a.id);
      assert.equal(f.db.loadProgress(b.id), null);
    });
    await t.test('관리자는 저장 요약을 조회하고 비밀번호·세션 비밀은 받지 않는다', async () => {
      const detail = await f.request('GET', `/api/admin/users/${a.id}`, adminSession);
      assert.equal(detail.status, 200); assert.equal(detail.json.data.progress.characters.length, 4);
      assert.equal(detail.json.data.progress.currency, 0);
      assert.doesNotMatch(detail.text, /password_hash|passwordHash|token_hash|scrypt\$/);
      const list = await f.request('GET', '/api/admin/users', adminSession);
      assert.equal(list.status, 200); assert.doesNotMatch(list.text, /password_hash|passwordHash|token_hash|scrypt\$/);
    });
    await t.test('로그아웃과 회원 정지는 기존 세션을 즉시 무효화한다', async () => {
      assert.equal((await f.request('POST', '/api/auth/logout', { ...bSession, data: {} })).status, 200);
      assert.equal((await f.request('GET', '/api/game/frame', bSession)).status, 401);
      assert.equal((await f.request('POST', `/api/admin/users/${a.id}/status`, { ...adminSession, data: { status: 'suspended' } })).status, 200);
      assert.equal((await f.request('GET', '/api/game/frame', aSession)).status, 401);
      assert.equal((await f.request('POST', '/api/auth/login', { data: { username: a.username, password: PASSWORD } })).status, 403);
    });
    await t.test('DB·서버 파일·경로 탈출·비허용 Host를 차단한다', async () => {
      const paths = ['/data/private/test.sqlite', '/server/database.mjs', '/.env', '/%2e%2e/private-secret.js', '/%2e%2e%2fprivate-secret.js', '/%5cprivate-secret.js'];
      if (f.symlinkAvailable) paths.push('/escape.js');
      else t.diagnostic('Windows에서 심볼릭 링크 생성 권한이 없어 외부 링크 차단 사례만 생략했습니다.');
      for (const path of paths) {
        const r = await f.request('GET', path, adminSession); assert.equal(r.status, 404, `${path}: ${r.text}`); assert.doesNotMatch(r.text, /never serve this/);
      }
      assert.equal((await f.request('GET', '/index.html', { headers: { Host: 'evil.example' } })).status, 421);
      assert.equal((await f.request('GET', '/api/auth/session', { headers: { Cookie: 'iron_session=forged' } })).json.data.user, null);
    });
    await t.test('JSON 형식·본문 크기·메서드와 보안 응답 헤더를 검사한다', async () => {
      const wrongType = await f.request('POST', '/api/game/save', { ...adminSession, raw: '{}', headers: { 'Content-Type': 'text/plain' } });
      assert.equal(wrongType.status, 415);
      assert.equal((await f.request('POST', '/api/game/save', { ...adminSession, raw: '{broken' })).status, 400);
      assert.equal((await f.request('POST', '/api/game/action', { ...adminSession, raw: JSON.stringify({ payload: 'x'.repeat(5000) }) })).status, 413);
      assert.equal((await f.request('DELETE', '/api/auth/session')).status, 405);
      const index = await f.request('GET', '/index.html');
      assert.equal(index.headers['x-content-type-options'], 'nosniff');
      assert.equal(index.headers['x-frame-options'], 'DENY');
      assert.match(index.headers['content-security-policy'], /script-src 'self'/);
    });
  } finally { await f.close(); }
});

test('원격 접속 설정에는 명시적 허용·HTTPS·보안 쿠키가 모두 필요하다', () => {
  assert.equal(validateConfig().host, '127.0.0.1');
  assert.throws(() => validateConfig({ host: '0.0.0.0' }));
  assert.throws(() => validateConfig({ host: '0.0.0.0', allowRemote: true, publicOrigin: 'http://example.com' }));
  assert.throws(() => validateConfig({ host: '0.0.0.0', allowRemote: true, publicOrigin: 'https://example.com', secureCookies: false }));
  assert.equal(validateConfig({ host: '0.0.0.0', allowRemote: true, publicOrigin: 'https://example.com', secureCookies: true }).secureCookies, true);
});
