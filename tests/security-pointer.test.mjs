import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMapRepository } from '../server/maps.mjs';
import { createEngine } from '../algorithms/engine.mjs';

test('서버는 마우스의 전장 좌표를 브라우저 좌표로 다시 변환하지 않는다', () => {
  const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const map = createMapRepository(resolve(project, 'mpa')).load('stage-01');
  const engine = createEngine({ maps: map.fields, campaign: map.campaign });
  engine.dispatch({ type: 'start' });
  const lead = engine.scene().tanks[0];
  const point = { x: lead.x + 100, y: lead.y + 20 };
  engine.dispatch({ type: 'pointer', ...point, firing: true });
  assert.doesNotThrow(() => engine.advance(.1));
  assert.equal(engine.scene().mouseFiring, true);
  assert.equal(engine.scene().pointer.x, point.x);
  assert.equal(engine.scene().pointer.y, point.y);
  engine.dispatch({ type: 'pointer', ...point, firing: false });
  assert.doesNotThrow(() => engine.advance(.1));
  assert.equal(engine.scene().mouseFiring, false);
  assert.equal(engine.snapshot().status, 'playing');
});
