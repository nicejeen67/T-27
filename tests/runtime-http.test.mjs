import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createDatabase } from '../server/database.mjs';
import { createMapRepository } from '../server/maps.mjs';
import { createGameRuntime } from '../server/game-runtime.mjs';
import { createHttpServer } from '../server/http-server.mjs';
import { tokenHash } from '../server/auth.mjs';

test('실제 게임 엔진의 HTTP 연결·맵·이미지 권한과 클라이언트 진행값 조작 차단', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const db = createDatabase({ filePath:':memory:' });
  const runtime = createGameRuntime({ db, maps:createMapRepository(resolve(root, 'mpa')), autoTick:false });
  const makeMember = username => {
    const user = db.createUser({ username, displayName:username, passwordHash:'test-only', role:'user', status:'approved' });
    const token = randomBytes(32).toString('base64url'), csrf = randomBytes(32).toString('base64url');
    db.createSession({ tokenHash:tokenHash(token), userId:user.id, csrfToken:csrf, expiresAt:new Date(Date.now() + 60000).toISOString() });
    return { user, cookie:`iron_session=${token}`, csrf };
  };
  const alice = makeMember('runtime-alice'), bob = makeMember('runtime-bob');
  const probe = createNetServer();
  await new Promise(ok => probe.listen(0, '127.0.0.1', ok));
  const port = probe.address().port; await new Promise(ok => probe.close(ok));
  const origin = `http://127.0.0.1:${port}`;
  const server = await createHttpServer({ db, runtime, publicDir:resolve(root, 'public'), mapProvider:userId => runtime.mapsFor(userId), config:{ port } });
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  const request = (method, path, session, data) => new Promise((ok, no) => {
    const body = data === undefined ? null : JSON.stringify(data), headers = { Connection:'close' };
    if (session) { headers.Cookie = session.cookie; headers['X-CSRF-Token'] = session.csrf; }
    if (method === 'POST') headers.Origin = origin;
    if (body !== null) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(body); }
    const req = httpRequest({ host:'127.0.0.1', port, method, path, headers }, res => {
      const buffers = []; res.on('data', chunk => buffers.push(chunk));
      res.on('end', () => {
        const bytes = Buffer.concat(buffers), text = bytes.toString('utf8'); let json;
        try { json = JSON.parse(text); } catch {}
        ok({ status:res.statusCode, bytes:bytes.length, json, text, headers:res.headers });
      });
    });
    req.on('error', no); req.end(body);
  });
  try {
    const unauthMap = await request('GET', '/api/maps'); assert.equal(unauthMap.status, 401);
    const map = await request('GET', '/api/maps', alice); assert.equal(map.status, 200, map.text);
    assert.equal(map.json.data.campaign.id, 'stage-01'); assert.equal(map.json.data.fields.length, 12);
    assert.equal(map.json.data.catalog.find(item => item.id === 'stage-02').status, 'planned');
    const imagePath = '/assets/characters/form-01/photo.webp';
    assert.equal((await request('GET', imagePath)).status, 401);
    const image = await request('GET', imagePath, alice); assert.equal(image.status, 200); assert.ok(image.bytes > 1000);
    assert.equal(image.headers['content-type'], 'image/webp');
    for (const path of ['/algorithms/engine.mjs','/server/database.mjs','/mpa/stage-01/field-01.json','/data/private/iron-squad.sqlite']) assert.equal((await request('GET', path, alice)).status, 404);
    for (const session of [alice,bob]) {
      const result = await request('POST', '/api/game/connect', session, {});
      assert.equal(result.status, 200, result.text); assert.equal(result.json.data.snapshot.status, 'ready');
    }
    const before = db.loadProgress(alice.user.id);
    const invalid = [
      { type:'grantMoney', amount:999999 }, { type:'start', money:999999 },
      { type:'select', index:0, level:10 }, { type:'input', key:'right', pressed:true, dt:10000 },
      { type:'buy', service:'food', price:0 }, { type:'nextStage', campaignId:'stage-02' },
      { type:'order', x:-1, y:100 }, { type:'select', index:0, userId:bob.user.id }
    ];
    for (const action of invalid) {
      const result = await request('POST', '/api/game/action', alice, action);
      assert.equal(result.status, 400, JSON.stringify(action) + ': ' + result.text);
    }
    const forge = await request('POST', '/api/game/save', alice, { currency:999999, level:10, checkpoint:{}, userId:bob.user.id });
    assert.equal(forge.status, 400);
    assert.deepEqual(db.loadProgress(alice.user.id), before);
    const bobSelect = await request('POST', '/api/game/action', bob, { type:'select', index:2 });
    assert.equal(bobSelect.status, 200); assert.equal(bobSelect.json.data.snapshot.selected, 2);
    const frame = await request('GET', `/api/game/frame?userId=${bob.user.id}`, alice);
    assert.equal(frame.status, 200); assert.equal(frame.json.data.snapshot.selected, 0);
    const start = await request('POST', '/api/game/action', alice, { type:'start' });
    assert.equal(start.status, 200); assert.equal(start.json.data.snapshot.status, 'playing');
    const save = await request('POST', '/api/game/save', alice, {});
    assert.equal(save.status, 200); assert.equal(save.json.data.summary.currency, 0);
    assert.equal(save.json.data.summary.characters.length, 4);
    const premature = await request('POST', '/api/game/action', alice, { type:'nextStage' });
    assert.equal(premature.status, 409); assert.equal(premature.json.error.code, 'STAGE_INCOMPLETE');
    const logout = await request('POST', '/api/auth/logout', alice, {});
    assert.equal(logout.status, 200); assert.equal(db.loadProgress(alice.user.id).summary.status, 'paused');
    assert.equal((await request('GET', '/api/game/frame', alice)).status, 401);
  } finally {
    await new Promise(ok => server.close(ok)); runtime.shutdown(); db.close();
  }
});
