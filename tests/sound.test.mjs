import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/assets/game/sound.js', import.meta.url), 'utf8');

function fixture({ stereo = true, available = true } = {}) {
  let clock = 0, timerId = 0;
  const contexts = [], timers = new Map(), storage = new Map();
  class Param {
    value = 0; calls = [];
    setValueAtTime(...args) { this.calls.push(['set',...args]); this.value = args[0]; }
    exponentialRampToValueAtTime(...args) { this.calls.push(['exponential',...args]); this.value = args[0]; }
    linearRampToValueAtTime(...args) { this.calls.push(['linear',...args]); this.value = args[0]; }
    setTargetAtTime(...args) { this.calls.push(['target',...args]); this.value = args[0]; }
    cancelScheduledValues(...args) { this.calls.push(['cancel',...args]); }
  }
  class Node {
    constructor(kind, owner) { this.kind = kind; this.owner = owner; this.connected = false; this.disconnected = false; owner.nodes.push(this); }
    connect(node) { assert.ok(node); this.connected = true; return node; }
    disconnect() { this.disconnected = true; this.connected = false; }
    start(...args) { this.started = true; this.startArgs = args; }
    stop(...args) { this.stopArgs = args; }
  }
  class AudioContext {
    constructor() { this.state = 'running'; this.sampleRate = 8000; this.nodes = []; this.buffers = []; this.destination = {}; contexts.push(this); if (!stereo) this.createStereoPanner = undefined; }
    get currentTime() { return clock / 1000; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createGain() { const node = new Node('gain', this); node.gain = new Param(); return node; }
    createDynamicsCompressor() { const node = new Node('compressor', this); for (const property of ['threshold','knee','ratio','attack','release']) node[property] = new Param(); return node; }
    createOscillator() { const node = new Node('oscillator', this); node.frequency = new Param(); return node; }
    createBufferSource() { return new Node('bufferSource', this); }
    createBiquadFilter() { const node = new Node('filter', this); node.frequency = new Param(); node.Q = new Param(); return node; }
    createStereoPanner() { const node = new Node('panner', this); node.pan = new Param(); return node; }
    createBuffer(_channels, length) { const data = new Float32Array(length), buffer = { getChannelData:() => data }; this.buffers.push(buffer); return buffer; }
  }
  const sandbox = { window:{ AudioContext:available ? AudioContext : undefined }, performance:{ now:() => clock },
    localStorage:{ getItem:key => storage.has(key) ? storage.get(key) : null, setItem:(key,value) => storage.set(key,value) },
    setTimeout:callback => { const id = ++timerId; timers.set(id, callback); return id; }, clearTimeout:id => timers.delete(id), console };
  vm.runInNewContext(source, sandbox);
  const sources = () => contexts.flatMap(context => context.nodes).filter(node => ['oscillator','bufferSource'].includes(node.kind));
  return { api:sandbox.window.GameAudio, contexts, timers, storage, sources, tick(ms = 200) { clock += ms; },
    finish() { for (const node of sources()) node.onended?.(); },
    activeSources() { return sources().filter(node => node.started && !node.disconnected); }
  };
}

const scene = (shots = [], time = 1) => ({ state:{ stage:0, time, status:'playing' }, selected:0,
  tanks:[{ x:100,y:100,altitude:0 }], shots, enemies:[], sites:[] });

test('효과음은 사용자 unlock 이후만 생성하며 잡음 버퍼를 재사용하고 음원을 해제', async () => {
  const f = fixture();
  f.api.playEvent('blast', { large:true });
  assert.equal(f.contexts.length, 0);
  assert.equal(await f.api.unlock(), true);
  assert.equal(f.contexts[0].buffers.length, 2);
  for (const event of ['shot','impact','blast','punch','upgrade','smoke','ability','flight','pickup','purchase','won','stage','lost','switch']) {
    f.tick(2000);
    f.api.playEvent(event, { x:160,y:110,weapon:'cannon',shotId:event,material:'armor',large:true });
    assert.ok(f.activeSources().length > 0, event);
    assert.ok(f.activeSources().length <= 24);
    f.finish(); assert.equal(f.activeSources().length, 0);
  }
  assert.equal(f.contexts[0].buffers.length, 2);
  assert.equal(f.timers.size, 0);
});

test('동시 음원 24개 상한, 음량 조절·0·음소거 및 종료 콜백 대체 정리', async () => {
  const f = fixture(); await f.api.unlock();
  for (let i = 0; i < 80; i++) f.api.tone(200,100,.2);
  assert.equal(f.activeSources().length, 24);
  assert.equal(f.api.setVolume(10), 1); assert.equal(f.api.volume, 1);
  assert.equal(f.api.setVolume(-1), 0); assert.equal(f.activeSources().length, 0);
  f.api.playEvent('blast'); assert.equal(f.activeSources().length, 0);
  f.api.setVolume(.35); f.tick(); f.api.playEvent('punch'); assert.ok(f.activeSources().length > 0);
  assert.equal(f.api.toggle(), false); assert.equal(f.activeSources().length, 0); assert.equal(f.api.enabled, false);
  f.tick(); f.api.playEvent('punch'); assert.equal(f.activeSources().length, 0);
  assert.equal(f.api.toggle(), true); f.tick(); f.api.playEvent('punch'); assert.ok(f.activeSources().length > 0);
  for (const callback of [...f.timers.values()]) callback();
  assert.equal(f.activeSources().length, 0); assert.equal(f.timers.size, 0);
  assert.equal(f.storage.get('ironSquadVolume'), '0.35');
  assert.equal(f.storage.get('ironSquadEffects'), 'on');
});

test('같은 shotId의 장면·이벤트 발사음을 중복 재생하지 않음', async () => {
  const f = fixture(); await f.api.unlock();
  const shot = { id:1, x:120,y:100,z:0,origin:{ x:100,y:100 },source:0,friendly:true,weapon:'cannon',vx:500,vy:0 };
  f.api.updateScene(scene([shot]));
  const count = f.sources().length; assert.equal(count, 3);
  f.api.playEvent('shot', { shotId:1,x:100,y:100,role:0,source:'ally',weapon:'cannon' });
  f.api.updateScene(scene([{ ...shot,x:145 }], 1.05));
  assert.equal(f.sources().length, count);
  f.finish(); f.tick(150);
  f.api.updateScene(scene([{ ...shot,id:2,weapon:'machine',source:1 }], 1.2));
  assert.equal(f.sources().length, count + 3);
  const recent = f.sources().slice(-3); assert.ok(recent.some(node => node.type === 'square'));
  f.finish();
});

test('적탄이 기체 옆을 지나갈 때만 바람 소리를 id당 한 번 재생하고 좌우 이동 반영', async () => {
  const f = fixture(); await f.api.unlock();
  const shot = { id:100, x:60,y:130,z:0,origin:{ x:-300,y:130 },source:4,friendly:false,weapon:'cannon',vx:800,vy:0 };
  f.api.updateScene(scene([shot])); const firing = f.sources().length; f.finish();
  f.tick(150); f.api.updateScene(scene([{ ...shot,x:140 }], 1.1));
  assert.equal(f.sources().length, firing + 2);
  const panner = f.contexts[0].nodes.filter(node => node.kind === 'panner').at(-1);
  assert.ok(panner.pan.calls[0][1] < panner.pan.calls[1][1]);
  f.finish(); f.tick(150);
  f.api.updateScene(scene([{ ...shot,x:60 }], 1.2)); f.api.updateScene(scene([{ ...shot,x:140 }], 1.3));
  assert.equal(f.sources().length, firing + 2);
  f.tick(150);
  const direct = { ...shot,id:101,y:100 };
  f.api.updateScene(scene([direct], 1.4)); const beforeDirect = f.sources().length; f.finish();
  f.tick(150); f.api.updateScene(scene([{ ...direct,x:140 }], 1.5));
  assert.equal(f.sources().length, beforeDirect);
});

test('StereoPanner 미지원은 모노로 동작하고 Web Audio 미지원도 게임을 중단하지 않음', async () => {
  const mono = fixture({ stereo:false }); await mono.api.unlock();
  mono.api.playEvent('smoke'); assert.ok(mono.activeSources().length > 0);
  assert.equal(mono.contexts[0].nodes.some(node => node.kind === 'panner'), false); mono.finish();
  const absent = fixture({ available:false }); assert.equal(await absent.api.unlock(), false);
  assert.doesNotThrow(() => absent.api.playEvent('shot')); assert.doesNotThrow(() => absent.api.updateScene(scene()));
  assert.equal(absent.sources().length, 0);
});
