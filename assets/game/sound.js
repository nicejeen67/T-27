/* Iron Squad 전투 효과음 — 외부 음원 없이 Web Audio로 합성합니다. */
(() => {
  'use strict';

  const MAX_VOICES = 24;
  const MAX_SHOT_HISTORY = 2048;
  const HEARING_RANGE = 920;
  const NEAR_MISS_RADIUS = 92;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const timestamp = () => performance.now();
  let enabled = true, volume = .55;
  try {
    enabled = localStorage.getItem('ironSquadEffects') !== 'off';
    const saved = localStorage.getItem('ironSquadVolume');
    if (saved !== null && saved !== '' && Number.isFinite(Number(saved))) volume = clamp(Number(saved), 0, 1);
  } catch { /* 저장소가 차단되어도 효과음은 사용할 수 있습니다. */ }

  let context = null, master = null, compressor = null, noiseBuffers = null;
  let listener = null, previousListener = null, previousShots = new Map(), fieldKey = null, sceneTime = 0;
  const voices = new Set(), playedShots = new Map(), passedShots = new Map(), cooldowns = new Map(), fireSignatures = new Map();

  function persist() {
    try {
      localStorage.setItem('ironSquadEffects', enabled ? 'on' : 'off');
      localStorage.setItem('ironSquadVolume', String(volume));
    } catch {}
  }

  function setMaster() {
    if (!master || !context) return;
    const at = context.currentTime, target = enabled ? volume * .62 : 0;
    master.gain.cancelScheduledValues(at);
    master.gain.setTargetAtTime(target, at, .025);
  }

  function release(voice) {
    if (!voices.delete(voice)) return;
    clearTimeout(voice.timer);
    voice.source.onended = null;
    try { voice.source.stop(); } catch {}
    for (const node of voice.nodes) { try { node.disconnect(); } catch {} }
  }

  function stopAll() {
    for (const voice of [...voices]) {
      try { voice.source.stop(); } catch {}
      release(voice);
    }
  }

  // 잡음은 처음 소리를 켤 때 두 종류만 만들고, 매 발사마다 재사용합니다.
  function makeNoise() {
    const length = Math.ceil(context.sampleRate * 2), white = context.createBuffer(1, length, context.sampleRate);
    const brown = context.createBuffer(1, length, context.sampleRate), w = white.getChannelData(0), b = brown.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < length; i++) {
      const random = Math.random() * 2 - 1;
      w[i] = random * .78;
      previous = (previous + .02 * random) / 1.02;
      b[i] = clamp(previous * 3.5, -1, 1);
    }
    return { white, brown };
  }

  async function unlock() {
    if (!enabled) return false;
    try {
      const AudioType = window.AudioContext || window.webkitAudioContext;
      if (!AudioType) return false;
      if (!context || context.state === 'closed') {
        stopAll();
        context = new AudioType({ latencyHint:'interactive' });
        master = context.createGain(); master.gain.value = volume * .62;
        if (typeof context.createDynamicsCompressor === 'function') {
          compressor = context.createDynamicsCompressor();
          compressor.threshold.value = -18; compressor.knee.value = 18; compressor.ratio.value = 6;
          compressor.attack.value = .003; compressor.release.value = .18;
          master.connect(compressor); compressor.connect(context.destination);
        } else master.connect(context.destination);
        noiseBuffers = makeNoise();
      }
      if (context.state === 'suspended') await context.resume();
      setMaster();
      return context.state === 'running';
    } catch { return false; }
  }

  const ready = () => enabled && volume > 0 && context?.state === 'running';
  function allow(key, interval) {
    const now = timestamp();
    if (now - (cooldowns.get(key) ?? -Infinity) < interval) return false;
    cooldowns.set(key, now); return true;
  }
  function remember(map, key) {
    map.set(key, timestamp());
    while (map.size > MAX_SHOT_HISTORY) map.delete(map.keys().next().value);
  }
  function prune(map, age = 12000) {
    const before = timestamp() - age;
    for (const [key, at] of map) if (at < before) map.delete(key);
  }

  function spatial(data = {}) {
    if (!listener || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return { pan:0, level:1 };
    const dx = data.x - listener.x, dy = data.y - listener.y, distance = Math.hypot(dx, dy);
    if (distance > HEARING_RANGE) return { pan:0, level:0 };
    return { pan:clamp(dx / 340, -.9, .9), level:1 / (1 + (distance / 260) ** 1.6) };
  }

  // 한 겹의 파형/잡음마다 수명과 연결을 관리하여 최대 동시 음원을 제한합니다.
  function layer({ noise = null, type = 'sine', from = 120, to = from, duration = .15, level = .05,
    delay = 0, pan = 0, panEnd = pan, filter = null, filterFrom = 1800, filterTo = filterFrom,
    q = .7, attack = .004 } = {}) {
    if (!ready() || voices.size >= MAX_VOICES || level <= 0) return false;
    duration = clamp(duration, .025, 2.4); delay = clamp(delay, 0, 2.5);
    const at = context.currentTime + delay, end = at + duration;
    const nodes = [], source = noise ? context.createBufferSource() : context.createOscillator();
    nodes.push(source);
    if (noise) { source.buffer = noiseBuffers[noise] || noiseBuffers.white; source.loop = true; }
    else {
      source.type = type;
      source.frequency.setValueAtTime(Math.max(8, from), at);
      source.frequency.exponentialRampToValueAtTime(Math.max(8, to), end);
    }
    let output = source;
    if (filter) {
      const shaping = context.createBiquadFilter(); shaping.type = filter; shaping.Q.value = q;
      shaping.frequency.setValueAtTime(clamp(filterFrom, 20, 16000), at);
      shaping.frequency.exponentialRampToValueAtTime(clamp(filterTo, 20, 16000), end);
      output.connect(shaping); output = shaping; nodes.push(shaping);
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.linearRampToValueAtTime(clamp(level, .0001, .23), at + Math.min(attack, duration * .5));
    gain.gain.exponentialRampToValueAtTime(.0001, end);
    output.connect(gain); output = gain; nodes.push(gain);
    if (typeof context.createStereoPanner === 'function') {
      const panner = context.createStereoPanner();
      panner.pan.setValueAtTime(clamp(pan, -1, 1), at);
      panner.pan.linearRampToValueAtTime(clamp(panEnd, -1, 1), end);
      output.connect(panner); output = panner; nodes.push(panner);
    }
    output.connect(master);
    const voice = { source, nodes, timer:null };
    voices.add(voice); source.onended = () => release(voice);
    try {
      if (noise) source.start(at, Math.random() * .7); else source.start(at);
      source.stop(end + .025);
      // 탭/오디오 컨텍스트가 중단된 경우에도 오래된 연결을 남겨 두지 않습니다.
      voice.timer = setTimeout(() => release(voice), (duration + delay + .15) * 1000);
      return true;
    } catch { release(voice); return false; }
  }

  // 기존 UI가 호출하던 tone 인수 순서를 유지합니다.
  function tone(freq, end, length, type = 'triangle', level = .025, delay = 0) {
    return layer({ from:freq, to:end, duration:length, type, level, delay });
  }

  function signature(data) {
    const role = data.role ?? data.index ?? data.source ?? 0;
    return `${data.friendly === false || data.source === 'enemy' ? 'enemy' : 'ally'}:${role}:${Math.round((data.x || 0) / 42)}:${Math.round((data.y || 0) / 42)}`;
  }

  function fire(data = {}) {
    const id = data.shotId ?? data.id, key = id === undefined ? null : String(id);
    if (key !== null && playedShots.has(key)) return;
    if (key !== null) remember(playedShots, key);
    const stamp = timestamp(), sign = signature(data), known = fireSignatures.get(sign);
    // shotId가 없는 구버전 이벤트도 방금 감지한 동일 발사음과 중복되지 않습니다.
    if (key === null && known !== undefined && stamp - known < 110) return;
    fireSignatures.set(sign, stamp);
    if (!ready()) return;
    const position = spatial(data); if (position.level < .04) return;
    const role = data.role ?? data.index ?? (Number.isInteger(data.source) ? data.source : 0);
    const weapon = String(data.weapon || '').toLowerCase();
    const rapid = role === 1 || /machine|기관|속사|gunner|\bmg\b/.test(weapon);
    const rifle = /rifle|보병|소총/.test(weapon);
    const enemy = data.friendly === false || data.source === 'enemy';
    const gain = position.level * (enemy ? .77 : 1), pitch = .96 + Math.random() * .08;
    if (!allow(`fire:${enemy ? 'enemy' : 'ally'}:${rapid ? 'rapid' : rifle ? 'rifle' : 'cannon'}`, rapid ? 42 : rifle ? 55 : 65)) return;
    if (rapid || rifle) {
      layer({ type:'triangle', from:(rifle ? 195 : 165) * pitch, to:56, duration:.065, level:.072 * gain, pan:position.pan });
      layer({ noise:'white', duration:rifle ? .095 : .058, level:.063 * gain, filter:'highpass', filterFrom:rifle ? 1550 : 2200, filterTo:700, pan:position.pan });
      layer({ type:'square', from:900 * pitch, to:320, duration:.025, level:.009 * gain, pan:position.pan });
    } else {
      layer({ type:'sine', from:114 * pitch, to:30, duration:.28, level:.14 * gain, pan:position.pan });
      layer({ noise:'brown', duration:.34, level:.12 * gain, filter:'lowpass', filterFrom:1900, filterTo:150, pan:position.pan });
      layer({ noise:'white', duration:.085, level:.075 * gain, filter:'bandpass', filterFrom:1850, filterTo:450, q:.75, pan:position.pan });
    }
  }

  function impact(data = {}) {
    if (!allow('impact', 55)) return;
    const position = spatial(data), gain = position.level;
    layer({ noise:'white', duration:.13, level:.064 * gain, filter:'bandpass', filterFrom:2100, filterTo:680, pan:position.pan });
    layer({ from:125, to:42, duration:.13, type:'triangle', level:.08 * gain, pan:position.pan });
    if (data.material !== 'soft') {
      layer({ from:875, to:660, duration:.18, type:'sine', level:.038 * gain, pan:position.pan });
      layer({ from:1480, to:1180, duration:.12, type:'sine', level:.016 * gain, pan:position.pan });
    }
  }

  function explosion(data = {}) {
    if (!allow('explosion', 90)) return;
    const position = spatial(data), gain = position.level, large = !!data.large;
    layer({ from:large ? 67 : 91, to:23, duration:large ? .9 : .48, level:(large ? .18 : .12) * gain, pan:position.pan });
    layer({ noise:'brown', duration:large ? 1.1 : .57, level:.17 * gain, filter:'lowpass', filterFrom:2100, filterTo:70, pan:position.pan });
    layer({ noise:'white', duration:.26, level:.105 * gain, filter:'bandpass', filterFrom:1500, filterTo:260, pan:position.pan });
    layer({ noise:'white', duration:.46, delay:.08, level:.024 * gain, filter:'highpass', filterFrom:2800, filterTo:1400, pan:position.pan });
  }

  function transformation(data = {}) {
    if (!allow('transform', 160)) return;
    const position = spatial(data), gain = position.level;
    layer({ type:'sawtooth', from:74, to:310, duration:.85, level:.028 * gain, filter:'lowpass', filterFrom:160, filterTo:2100, attack:.18, pan:position.pan });
    layer({ noise:'white', duration:.8, level:.03 * gain, filter:'bandpass', filterFrom:420, filterTo:2700, q:2.8, attack:.25, pan:position.pan });
    [220,330,440,660].forEach((frequency, i) => layer({ from:frequency * .8, to:frequency, duration:.21, delay:.15 + i * .12, level:.029 * gain, type:'triangle', pan:position.pan }));
    layer({ from:120, to:58, duration:.17, delay:.82, level:.08 * gain, type:'triangle', pan:position.pan });
  }

  function playEvent(type, data = {}) {
    if (type === 'shot') { fire(data); return; }
    if (!ready()) return;
    const position = spatial(data), gain = position.level;
    if (type === 'impact' || type === 'hit') impact(data);
    else if (type === 'blast' || type === 'explosion') explosion(data);
    else if (type === 'punch') {
      if (!allow('punch', 105)) return;
      layer({ type:'triangle', from:122, to:32, duration:.16, level:.13 * gain, pan:position.pan });
      layer({ noise:'brown', duration:.11, level:.09 * gain, filter:'lowpass', filterFrom:1700, filterTo:280, pan:position.pan });
      layer({ from:480, to:185, type:'square', duration:.055, level:.012 * gain, pan:position.pan });
    } else if (type === 'upgrade' || type === 'transform') transformation(data);
    else if (type === 'smoke') {
      if (!allow('smoke', 180)) return;
      layer({ from:190, to:68, duration:.13, type:'triangle', level:.075 * gain, pan:position.pan });
      layer({ noise:'white', duration:.7, delay:.12, level:.05 * gain, filter:'bandpass', filterFrom:2700, filterTo:800, attack:.08, pan:position.pan });
    } else if (type === 'ability') {
      if (!allow('ability', 180)) return;
      layer({ from:170, to:740, duration:.28, level:.055 * gain, pan:position.pan });
      layer({ noise:'white', duration:.28, level:.024 * gain, filter:'bandpass', filterFrom:520, filterTo:2200, pan:position.pan });
    } else if (type === 'flight') {
      if (!allow('flight', 180)) return;
      layer({ from:data.airborne === false ? 430 : 120, to:data.airborne === false ? 95 : 520, type:'sawtooth', duration:.5,
        level:.027 * gain, filter:'lowpass', filterFrom:900, filterTo:350, attack:.06, pan:position.pan });
    } else if (type === 'pickup') {
      if (!allow('pickup', 65)) return;
      tone(760,760,.065,'sine',.032); tone(1080,1080,.13,'sine',.034,.045);
    } else if (type === 'purchase') {
      tone(370,490,.11,'triangle',.035); tone(660,660,.13,'sine',.035,.085);
    } else if (type === 'won') {
      if (!allow('won', 1000)) return;
      [330,440,554,660,880].forEach((frequency,i) => tone(frequency,frequency,.28,'triangle',.04,i * .12));
    } else if (type === 'stage' || type === 'clear') {
      if (!allow('stage', 400)) return;
      tone(392,392,.13,'triangle',.032); tone(523,523,.2,'triangle',.036,.12);
    } else if (type === 'lost') {
      tone(220,55,.65,'triangle',.045); layer({ noise:'brown', duration:.6, level:.035, filter:'lowpass', filterFrom:450, filterTo:90 });
    } else if (type === 'switch') tone(420,600,.075,'sine',.025);
  }

  function projectilePoint(shot) { return { x:shot.x, y:shot.y - (shot.z || 0) }; }
  function listenerPoint(tank) { return { x:tank.x, y:tank.y - (tank.altitude || 0) }; }
  function nearMiss(shot, old, oldListener) {
    if (shot.friendly !== false || !listener || passedShots.has(String(shot.id))) return;
    const current = projectilePoint(shot), before = old ? projectilePoint(old) : {
      x:current.x - (shot.vx || 0) * .05, y:current.y - ((shot.vy || 0) - (shot.vz || 0)) * .05
    };
    const origin = oldListener || listener;
    const ax = before.x - origin.x, ay = before.y - origin.y;
    const bx = current.x - listener.x, by = current.y - listener.y;
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
    if (length2 < .01) return;
    const along = -(ax * dx + ay * dy) / length2;
    // 이전·현재 위치 사이에서 실제로 조종 기체 옆을 통과한 순간만 사용합니다.
    if (along < 0 || along > 1) return;
    const x = ax + dx * along, y = ay + dy * along, distance = Math.hypot(x, y);
    if (distance < 13 || distance > NEAR_MISS_RADIUS) return;
    remember(passedShots, String(shot.id));
    if (!ready() || !allow('nearMiss', 130)) return;
    const loudness = .025 + .075 * (1 - distance / NEAR_MISS_RADIUS);
    const fromPan = clamp((x - (shot.vx || 0) * .075) / 115, -.95, .95);
    const toPan = clamp((x + (shot.vx || 0) * .11) / 115, -.95, .95);
    layer({ noise:'white', duration:.26, level:loudness, filter:'bandpass', filterFrom:2400, filterTo:430, q:1.8,
      attack:.025, pan:fromPan, panEnd:toPan });
    layer({ from:710, to:230, duration:.17, type:'sine', level:loudness * .19, pan:fromPan, panEnd:toPan });
  }

  function updateScene(scene) {
    if (!scene || !Array.isArray(scene.tanks) || !Array.isArray(scene.shots)) return;
    const key = `${scene.campaignId || scene.state?.campaignId || 'campaign'}:${scene.state?.stage ?? 0}`;
    const time = Number(scene.state?.time ?? 0);
    if (key !== fieldKey || time < sceneTime - .5) {
      previousShots.clear(); playedShots.clear(); passedShots.clear(); fireSignatures.clear(); previousListener = null;
      fieldKey = key;
    }
    sceneTime = time;
    const tank = scene.tanks[scene.selected ?? 0];
    if (!tank || !Number.isFinite(tank.x) || !Number.isFinite(tank.y)) return;
    listener = listenerPoint(tank);
    const active = scene.state?.status === 'playing', next = new Map();
    for (const shot of scene.shots) {
      if (shot.id === undefined || !Number.isFinite(shot.x) || !Number.isFinite(shot.y)) continue;
      const id = String(shot.id), old = previousShots.get(id);
      if (!playedShots.has(id)) {
        if (active) fire({ ...shot, shotId:shot.id, x:shot.origin?.x ?? shot.x, y:shot.origin?.y ?? shot.y,
          role:Number.isInteger(shot.source) ? shot.source : shot.role, source:shot.friendly ? 'ally' : 'enemy' });
        else remember(playedShots, id);
      }
      if (active) nearMiss(shot, old, previousListener);
      next.set(id, { x:shot.x, y:shot.y, z:shot.z || 0 });
    }
    previousShots = next; previousListener = { ...listener };
    prune(playedShots); prune(passedShots); prune(fireSignatures, 1000);
  }

  function setVolume(value) {
    const number = Number(value); if (!Number.isFinite(number)) return volume;
    volume = clamp(number, 0, 1); setMaster();
    if (volume === 0) stopAll();
    persist(); return volume;
  }
  function toggle() {
    enabled = !enabled;
    if (!enabled) stopAll();
    setMaster(); persist();
    if (enabled) void unlock();
    return enabled;
  }

  window.GameAudio = Object.freeze({ unlock, tone, playEvent, updateScene, setVolume, toggle,
    get enabled() { return enabled; }, get volume() { return volume; }
  });
})();
