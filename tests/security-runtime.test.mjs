import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createDatabase } from '../server/database.mjs';
import { hashPassword } from '../server/auth.mjs';
import { createHttpServer } from '../server/http-server.mjs';
import { createMapRepository } from '../server/maps.mjs';
import { createGameRuntime } from '../server/game-runtime.mjs';
import { createEngine } from '../algorithms/engine.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const maps = createMapRepository(resolve(project, 'mpa'));
const password = 'Runtime-test-password-925!';

async function createFixture() {
  const directory = await mkdtemp(resolve(tmpdir(), 'iron-runtime-security-'));
  const publicDir = resolve(directory, 'public');
  const filePath = resolve(directory, 'private/game.sqlite');
  await mkdir(publicDir);
  await writeFile(resolve(publicDir, 'index.html'), '<!doctype html><title>runtime test</title>');
  const probe = createNetServer();
  await new Promise((ok, no) => { probe.once('error', no); probe.listen(0, '127.0.0.1', ok); });
  const port = probe.address().port;
  await new Promise(ok => probe.close(ok));
  const origin = `http://127.0.0.1:${port}`;
  let db, runtime, server;
  const start = async () => {
    db = createDatabase({ filePath }); runtime = createGameRuntime({ db, maps, autoTick: false });
    server = await createHttpServer({ db, runtime, publicDir, mapProvider: userId => runtime.mapsFor(userId), config: { port } });
    await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  };
  const stop = async () => {
    if (server) { await new Promise(ok => server.close(ok)); server = null; }
    if (runtime) { runtime.shutdown(); runtime = null; }
    if (db) { db.close(); db = null; }
  };
  await start();
  const request = (method, path, { data, cookie, csrf } = {}) => new Promise((ok, no) => {
    const body = data === undefined ? undefined : JSON.stringify(data);
    const headers = { Connection: 'close' };
    if (method === 'POST') headers.Origin = origin;
    if (body !== undefined) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(body); }
    if (cookie) headers.Cookie = cookie;
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json; try { json = JSON.parse(text); } catch { json = null; }
        ok({ status: res.statusCode, headers: res.headers, json, text });
      });
    });
    req.on('error', no); req.setTimeout(15000, () => req.destroy(new Error('runtime HTTP timeout'))); req.end(body);
  });
  return {
    get db() { return db; }, get runtime() { return runtime; }, request,
    async login(username) {
      const r = await request('POST', '/api/auth/login', { data: { username, password } });
      assert.equal(r.status, 200, r.text);
      return { cookie: r.headers['set-cookie'][0].split(';')[0], csrf: r.json.data.csrfToken };
    },
    async restart() { await stop(); await start(); },
    async close() { await stop(); await rm(directory, { recursive: true, force: true }); }
  };
}

// Fixture setup writes directly through the private server DB. No HTTP route can
// accept these checkpoints; only the test constructs a known battle situation.
function seedCheckpoint(db, userId, update) {
  const map = maps.load('stage-01');
  const engine = createEngine({ maps: map.fields, campaign: map.campaign });
  const checkpoint = engine.checkpoint();
  update(checkpoint, map.fields);
  engine.restore(checkpoint);
  db.saveProgress(userId, { checkpoint: engine.checkpoint(), summary: engine.summary(), reason: 'test_fixture' });
  return engine.summary();
}

test('실제 서버 게임 엔진의 명령 검증·회원 격리·저장 복원을 확인한다', async t => {
  const f = await createFixture();
  try {
    const hash = await hashPassword(password);
    const a = f.db.createUser({ username: 'runtime-alpha', displayName: '런타임 하나', passwordHash: hash, role: 'user', status: 'approved' });
    const b = f.db.createUser({ username: 'runtime-beta', displayName: '런타임 둘', passwordHash: hash, role: 'user', status: 'approved' });
    const expected = seedCheckpoint(f.db, a.id, cp => {
      cp.state.status = 'playing'; cp.state.stage = 6; cp.state.money = 27000; cp.state.score = 5489;
      cp.nextWave = 1e8; cp.enemies = []; cp.shots = [];
      for (const site of cp.sites) site.wait = 1e8;
      const values = [{ level: 3.5, xp: 670 }, { level: 3, xp: 520 }, { level: 2.5, xp: 370 }, { level: 2, xp: 220 }];
      cp.tanks.forEach((tank, i) => {
        const value = values[i]; tank.level = value.level; tank.displayedForm = value.level;
        tank.xp = value.xp; tank.fieldStartXp = value.xp; tank.energy = 65 + i;
        tank.maxHp = Math.round(tank.maxHp * (1 + (value.level - 1) * .14)); tank.hp = tank.maxHp;
      });
    });
    let session = await f.login(a.username);
    const otherSession = await f.login(b.username);
    await t.test('DB의 개인 단계와 보유금을 불러오고 다른 회원과 분리한다', async () => {
      const current = await f.request('POST', '/api/game/connect', { ...session, data: {} });
      const other = await f.request('POST', '/api/game/connect', { ...otherSession, data: {} });
      assert.equal(current.status, 200, current.text); assert.equal(other.status, 200, other.text);
      const s = current.json.data.snapshot;
      assert.equal(s.money, 27000); assert.equal(s.stage, 6); assert.equal(s.status, 'paused');
      assert.deepEqual(s.tanks.map(tank => tank.rank), [6, 5, 4, 3]);
      assert.deepEqual(s.tanks.map(tank => tank.xp), [670, 520, 370, 220]);
      assert.equal(other.json.data.snapshot.money, 0); assert.equal(other.json.data.snapshot.stage, 0);
    });
    await t.test('돈·경험치·단계·위치·시간의 임의 변경을 실제 엔진에서 거부한다', async () => {
      const attacks = [
        { type: 'setMoney', value: 99999999 }, { type: 'save', checkpoint: {} },
        { type: 'resume', money: 99999999 }, { type: 'select', index: 0, level: 10, xp: 1150 },
        { type: 'input', key: 'right', pressed: true, dt: 999 },
        { type: 'input', key: 'right', pressed: 'true' }, { type: 'select', index: -1 },
        { type: 'aim', dx: 200, dy: 0 }, { type: 'order', x: -1, y: 1125 },
        { type: 'pointer', x: 999999, y: 1125, firing: true },
        { type: 'viewport', width: 1, height: 1 }, { type: 'buy', service: 'food', price: -5000 },
        { type: 'nextStage', campaignId: 'stage-03' }, { type: 'resume', userId: b.id }
      ];
      for (const payload of attacks) {
        const r = await f.request('POST', '/api/game/action', { ...session, data: payload });
        assert.equal(r.status, 400, JSON.stringify({ payload, response: r.json }));
      }
      const current = (await f.request('GET', '/api/game/frame', session)).json.data.snapshot;
      assert.equal(current.money, expected.currency);
      assert.deepEqual(current.tanks.map(tank => tank.rank), expected.characters.map(tank => tank.rank));
      assert.deepEqual(current.tanks.map(tank => tank.xp), expected.characters.map(tank => Math.floor(tank.xp)));
      assert.equal(current.status, 'paused');
    });
    await t.test('완료하지 않은 스테이지의 다음 단계 요청을 거부한다', async () => {
      const r = await f.request('POST', '/api/game/action', { ...session, data: { type: 'nextStage' } });
      assert.equal(r.status, 409); assert.equal(r.json.error.code, 'STAGE_INCOMPLETE');
    });
    await t.test('저장과 로그아웃 후 같은 회원만 이어 하며 서버 재시작에도 보존한다', async () => {
      assert.equal((await f.request('POST', '/api/game/action', { ...session, data: { type: 'resume' } })).status, 200);
      assert.equal((await f.request('POST', '/api/game/save', { ...session, data: {} })).status, 200);
      assert.equal((await f.request('POST', '/api/auth/logout', { ...session, data: {} })).status, 200);
      assert.equal((await f.request('GET', '/api/game/frame', session)).status, 401);
      await f.restart();
      session = await f.login(a.username);
      const restored = await f.request('POST', '/api/game/connect', { ...session, data: {} });
      assert.equal(restored.status, 200, restored.text);
      const s = restored.json.data.snapshot;
      assert.equal(s.status, 'paused'); assert.equal(s.money, 27000); assert.equal(s.score, 5489); assert.equal(s.stage, 6);
      assert.deepEqual(s.tanks.map(tank => tank.rank), [6, 5, 4, 3]);
      assert.deepEqual(s.tanks.map(tank => tank.energy), [65, 66, 67, 68]);
      assert.equal(f.db.loadProgress(b.id).summary.currency, 0);
    });
  } finally { await f.close(); }
});

test('서버에서 동전 획득·정비 비용을 계산하고 원장과 DB에 저장한다', async () => {
  const f = await createFixture();
  try {
    const hash = await hashPassword(password);
    const picker = f.db.createUser({ username: 'coin-picker', displayName: '동전 검증', passwordHash: hash, status: 'approved' });
    seedCheckpoint(f.db, picker.id, cp => {
      cp.state.status = 'playing'; cp.state.money = 7000; cp.enemies = []; cp.shots = []; cp.nextWave = 1e8;
      for (const site of cp.sites) site.wait = 1e8;
      const lead = cp.tanks[0];
      cp.repairCoins = [{ id: 9990, x: lead.x, y: lead.y, value: 1000 }, { id: 9991, x: lead.x, y: lead.y, value: 5000 }];
    });
    const session = await f.login(picker.username);
    assert.equal((await f.request('POST', '/api/game/connect', { ...session, data: {} })).status, 200);
    assert.equal((await f.request('POST', '/api/game/action', { ...session, data: { type: 'resume' } })).status, 200);
    await delay(45); f.runtime.tick();
    const frame = await f.request('GET', '/api/game/frame', session);
    assert.equal(frame.status, 200, frame.text);
    assert.equal(frame.json.data.snapshot.money, 13000);
    assert.equal(f.db.loadProgress(picker.id).summary.currency, 13000);
    const credit = f.db.listWalletLedger(picker.id)[0];
    assert.equal(credit.amount, 6000); assert.equal(credit.balance, 13000); assert.match(credit.reason, /pickup/);
    const diner = f.db.createUser({ username: 'repair-diner', displayName: '정비 검증', passwordHash: hash, status: 'approved' });
    seedCheckpoint(f.db, diner.id, (cp, fields) => {
      cp.state.status = 'shopping'; cp.state.money = 6000; cp.tanks[0].energy = 40;
      cp.activeShopId = fields[0].shops[0].id;
    });
    const dinerSession = await f.login(diner.username);
    assert.equal((await f.request('POST', '/api/game/connect', { ...dinerSession, data: {} })).status, 200);
    const purchase = await f.request('POST', '/api/game/action', { ...dinerSession, data: { type: 'buy', service: 'food' } });
    assert.equal(purchase.status, 200, purchase.text);
    assert.equal(purchase.json.data.snapshot.money, 5000);
    assert.equal(purchase.json.data.snapshot.tanks[0].energy, 90);
    assert.equal(f.db.loadProgress(diner.id).summary.currency, 5000);
    const debit = f.db.listWalletLedger(diner.id)[0];
    assert.equal(debit.amount, -1000); assert.equal(debit.balance, 5000); assert.match(debit.reason, /service:food/);
  } finally { await f.close(); }
});

test('겨울 마지막 전장 완료를 저장하고 준비 중인 사막·열대 스테이지를 차단한다', async () => {
  const f = await createFixture();
  try {
    const member = f.db.createUser({ username: 'winter-finish', displayName: '겨울 완료', passwordHash: await hashPassword(password), status: 'approved' });
    seedCheckpoint(f.db, member.id, cp => {
      cp.state.status = 'playing'; cp.state.stage = 11; cp.state.money = 271000; cp.state.score = 24500;
      cp.sites = []; cp.enemies = []; cp.shots = []; cp.clearClock = .01; cp.exitOpen = false;
      cp.enemyBudget = cp.enemySpawned; cp.nextWave = 1e8;
    });
    const session = await f.login(member.username);
    await f.request('POST', '/api/game/connect', { ...session, data: {} });
    await f.request('POST', '/api/game/action', { ...session, data: { type: 'resume' } });
    await delay(40); f.runtime.tick();
    const end = (await f.request('GET', '/api/game/frame', session)).json.data;
    assert.equal(end.snapshot.status, 'won'); assert.equal(end.snapshot.stage, 11); assert.equal(end.snapshot.campaign.completed, true);
    assert.equal(end.snapshot.campaign.nextStageId, 'stage-02'); assert.equal(end.snapshot.campaign.nextAvailable, false);
    const stored = f.db.loadProgress(member.id);
    assert.equal(stored.summary.currency, 271000); assert.deepEqual(stored.summary.completedStages, ['stage-01']);
    const denied = await f.request('POST', '/api/game/action', { ...session, data: { type: 'nextStage' } });
    assert.equal(denied.status, 409); assert.equal(denied.json.error.code, 'STAGE_NOT_READY');
    const mapsReply = await f.request('GET', '/api/maps', session);
    assert.equal(mapsReply.status, 200, mapsReply.text);
    assert.equal(mapsReply.json.data.fields.length, 12);
    assert.equal(mapsReply.json.data.catalog.find(stage => stage.id === 'stage-02').status, 'planned');
    assert.equal(mapsReply.json.data.catalog.find(stage => stage.id === 'stage-03').status, 'planned');
    assert.throws(() => maps.load('stage-02'), error => error.code === 'STAGE_NOT_READY');
    assert.throws(() => maps.load('stage-03'), error => error.code === 'STAGE_NOT_READY');
    await f.restart();
    const again = await f.login(member.username);
    const restored = (await f.request('POST', '/api/game/connect', { ...again, data: {} })).json.data;
    assert.equal(restored.snapshot.status, 'won'); assert.equal(restored.snapshot.money, 271000);
  } finally { await f.close(); }
});
