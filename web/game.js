// Swag Rush: Strip Run — top-down open-world swag collector on the Las Vegas Strip.
(() => {
  'use strict';

  // ---------- World layout (north is up) ----------
  const W = 2600, H = 7200;
  const BLVD_X = 1150, BLVD_W = 300;
  const LANES = [BLVD_X + 40, BLVD_X + 110, BLVD_X + 190, BLVD_X + 260];
  const CROSS = [
    { y: 900, name: 'Sands Ave' }, { y: 2350, name: 'Flamingo Rd' },
    { y: 3900, name: 'Harmon Ave' }, { y: 5200, name: 'Tropicana Ave' },
  ];
  const STREET_H = 140;

  const VENUES = [
    { id: 'wynn',     name: 'Wynn',          x: 450,  y: 300,  w: 500, h: 500,  color: '#6a2a5e', neon: '#ff5ad1', swag: 4 },
    { id: 'encore',   name: 'Encore',        x: 1600, y: 150,  w: 520, h: 600,  color: '#7a2b3a', neon: '#ff4d6d', swag: 4 },
    { id: 'venetian', name: 'Venetian Expo', x: 1600, y: 1150, w: 700, h: 1000, color: '#9a6a28', neon: '#ffd166', swag: 7 },
    { id: 'forum',    name: 'Caesars Forum', x: 1600, y: 2600, w: 640, h: 650,  color: '#3f5577', neon: '#7df9ff', swag: 5 },
    { id: 'aria',     name: 'ARIA',          x: 350,  y: 3150, w: 600, h: 650,  color: '#1f5f66', neon: '#5affc8', swag: 5 },
    { id: 'mgm',      name: 'MGM Grand',     x: 1600, y: 4150, w: 700, h: 850,  color: '#22693a', neon: '#7dff6a', swag: 6 },
    { id: 'mandalay', name: 'Mandalay Bay',  x: 350,  y: 5500, w: 650, h: 1000, color: '#8a6a18', neon: '#ffb000', swag: 7 },
  ];
  const FILLER = [
    { name: 'Casino', x: 300, y: 1150, w: 650, h: 900, pool: true }, { name: 'Casino', x: 350, y: 2600, w: 600, h: 400 },
    { name: 'Resort', x: 300, y: 4100, w: 650, h: 900, pool: true }, { name: 'Casino', x: 1600, y: 5450, w: 600, h: 500 },
  ];
  const HOTEL = { name: 'Your Hotel', x: 1600, y: 6150, w: 650, h: 700, color: '#26365a', neon: '#00e07a', pool: true };
  const LOCKER = { x: HOTEL.x + HOTEL.w / 2, y: HOTEL.y + HOTEL.h / 2 };

  for (const b of [...VENUES, HOTEL]) {
    const eastSide = b.x > BLVD_X;
    b.door = { x: eastSide ? b.x : b.x + b.w, y: b.y + b.h / 2 };
  }

  const SHUTTLES = [
    { name: 'North', x: BLVD_X - 60, y: 1000 }, { name: 'Center', x: BLVD_X + BLVD_W + 60, y: 3000 },
    { name: 'South', x: BLVD_X - 60, y: 5300 },
  ];

  const SWAG_TYPES = [
    { name: 'Hoodie',       pts: 50, color: '#ff8c00', draw: 'hoodie' },
    { name: 'Socks',        pts: 20, color: '#ff3b6b', draw: 'socks' },
    { name: 'Sticker',      pts: 5,  color: '#7df9ff', draw: 'sticker' },
    { name: 'Water Bottle', pts: 25, color: '#4aa3ff', draw: 'bottle' },
    { name: 'Plushie',      pts: 40, color: '#b78bff', draw: 'plush' },
    { name: 'T-Shirt',      pts: 30, color: '#ffe066', draw: 'tshirt' },
    { name: 'Credits Card', pts: 75, color: '#00e07a', draw: 'card' },
  ];

  const BAG_MAX = 12;
  const DAY_SECONDS = 300;
  const PLAYER_R = 14;

  // ---------- Sound (all synthesized with WebAudio, no assets) ----------
  const Sound = (() => {
    let ac = null, master = null, sfx = null, music = null, muted = false, musicTimer = null, nseed = 22222;
    function init() {
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
      sfx = ac.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
      music = ac.createGain(); music.gain.value = 0.18; music.connect(master);
    }
    function noiseBuf(dur) {
      const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
      // Audio uses its own PRNG so sound never perturbs gameplay randomness.
      const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { nseed = (nseed * 1664525 + 1013904223) >>> 0; d[i] = nseed / 2147483648 - 1; }
      return b;
    }
    function tone(freq, t0, dur, { type = 'sine', vol = 0.3, to = sfx, attack = 0.005, slideTo = null } = {}) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(to); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    function noise(t0, dur, { vol = 0.3, freq = 2000, q = 1, type = 'bandpass', sweepTo = null } = {}) {
      const s = ac.createBufferSource(); s.buffer = noiseBuf(dur);
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(f).connect(g).connect(sfx); s.start(t0); s.stop(t0 + dur);
    }
    const ok = () => ac && !muted;
    return {
      init,
      toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.7; return muted; },
      get muted() { return muted; },
      // Cash register: mechanical "ka" (drawer/lever clack) + bright "ching" bell with inharmonic partials.
      kaching(pitch = 1) {
        if (!ok()) return; const t = ac.currentTime;
        noise(t, 0.045, { vol: 1.0, freq: 1400, q: 0.6 });             // lever clack
        tone(1800, t, 0.03, { type: 'square', vol: 0.12, attack: 0.001, slideTo: 600 }); // metallic click
        noise(t + 0.045, 0.07, { vol: 0.6, freq: 350, q: 0.7, type: 'lowpass' }); // drawer thunk
        tone(110, t + 0.045, 0.08, { type: 'sine', vol: 0.25, attack: 0.002 });
        const b = 2093 * pitch, t2 = t + 0.08;
        tone(b, t2, 0.9, { type: 'sine', vol: 0.22 });
        tone(b * 1.5, t2, 0.7, { type: 'sine', vol: 0.12 });
        tone(b * 2.76, t2, 0.45, { type: 'sine', vol: 0.07 });
        tone(b * 1.26, t2 + 0.06, 0.8, { type: 'triangle', vol: 0.12 });  // second bell strike
        noise(t2 + 0.1, 0.25, { vol: 0.06, freq: 6000, q: 0.7, type: 'highpass' }); // coin jingle shimmer
      },
      bank(n) {
        if (!ok()) return; const t = ac.currentTime;
        [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.08, 0.35, { type: 'square', vol: 0.08 }));
        for (let i = 0; i < Math.min(n, 6); i++) setTimeout(() => this.kaching(1 + i * 0.04), 420 + i * 110);
      },
      throw() { if (!ok()) return; const t = ac.currentTime; noise(t, 0.22, { vol: 0.35, freq: 400, q: 3, sweepTo: 3000 }); },
      bonk() {
        if (!ok()) return; const t = ac.currentTime;
        tone(300, t, 0.25, { type: 'square', vol: 0.15, slideTo: 90 });
        tone(880, t + 0.05, 0.3, { type: 'triangle', vol: 0.1, slideTo: 1500 });
      },
      honk() {
        if (!ok()) return; const t = ac.currentTime;
        tone(392, t, 0.45, { type: 'sawtooth', vol: 0.12 }); tone(494, t, 0.45, { type: 'sawtooth', vol: 0.1 });
        noise(t, 0.15, { vol: 0.4, freq: 150, type: 'lowpass' });
      },
      grabbed() { if (!ok()) return; const t = ac.currentTime; tone(600, t, 0.3, { type: 'square', vol: 0.12, slideTo: 150 }); },
      alarm() { if (!ok()) return; const t = ac.currentTime; for (let i = 0; i < 3; i++) tone(880, t + i * 0.16, 0.12, { type: 'square', vol: 0.08 }); },
      coffee() { if (!ok()) return; const t = ac.currentTime; tone(300, t, 0.3, { type: 'sine', vol: 0.2, slideTo: 1200 }); },
      door() { if (!ok()) return; const t = ac.currentTime; tone(660, t, 0.12, { vol: 0.12 }); tone(990, t + 0.1, 0.18, { vol: 0.12 }); },
      shuttle() { if (!ok()) return; const t = ac.currentTime; noise(t, 0.6, { vol: 0.3, freq: 200, q: 1, sweepTo: 2500 }); },
      // Low-key lounge loop: bass + hats + stab chords.
      startMusic() {
        if (!ac || musicTimer) return;
        const bass = [110, 110, 131, 147, 98, 98, 131, 123];
        const chords = [[220, 277, 330], [196, 247, 294], [175, 220, 262], [196, 247, 311]];
        let step = 0; const spb = 0.18; let next = ac.currentTime + 0.1;
        musicTimer = setInterval(() => {
          while (next < ac.currentTime + 0.3) {
            if (!muted) {
              if (step % 2 === 0) tone(bass[(step / 2) % 8], next, spb * 1.8, { type: 'triangle', vol: 0.5, to: music });
              const s = ac.createBufferSource(); s.buffer = noiseBuf(0.04);
              const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
              const g = ac.createGain(); g.gain.setValueAtTime(step % 4 === 2 ? 0.25 : 0.1, next); g.gain.exponentialRampToValueAtTime(0.0001, next + 0.04);
              s.connect(f).connect(g).connect(music); s.start(next);
              if (step % 8 === 4) for (const f2 of chords[Math.floor(step / 16) % 4]) tone(f2 * 2, next, 0.25, { type: 'square', vol: 0.05, to: music });
            }
            step++; next += spb;
          }
        }, 100);
      },
      stopMusic() { clearInterval(musicTimer); musicTimer = null; },
      // Render an effect into an OfflineAudioContext and return its samples (used by tests).
      async renderOffline(name, seconds = 1.2, ...args) {
        const saved = [ac, master, sfx, music, muted];
        ac = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
        master = ac.createGain(); master.connect(ac.destination); sfx = ac.createGain(); sfx.connect(master); music = sfx; muted = false;
        try { this[name](...args); const buf = await ac.startRendering(); return Array.from(buf.getChannelData(0)); }
        finally { [ac, master, sfx, music, muted] = saved; }
      },
    };
  })();

  // ---------- Canvas ----------
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const mm = document.getElementById('minimap');
  const mctx = mm.getContext('2d');
  let VW = 0, VH = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    VW = window.innerWidth; VH = window.innerHeight;
    cv.width = VW * DPR; cv.height = VH * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize); resize();

  // ---------- Input ----------
  const keys = new Set();
  let ePressed = false, throwPressed = false;
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === 'e' && !keys.has('e')) ePressed = true;
    if ((k === ' ' || k === 'f') && !keys.has(k)) throwPressed = true;
    if (k === 'm' && !keys.has('m')) { const m = Sound.toggle(); if (S) say(m ? 'Sound off' : 'Sound on', 1); }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  const touch = { x: 0, y: 0, sprint: false };
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch) {
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    const moveStick = (t) => {
      const r = stick.getBoundingClientRect();
      let dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy), m = 50;
      if (d > m) { dx = dx / d * m; dy = dy / d * m; }
      touch.x = dx / m; touch.y = dy / m;
      knob.style.left = (40 + dx) + 'px'; knob.style.top = (40 + dy) + 'px';
    };
    stick.addEventListener('touchstart', (e) => { e.preventDefault(); moveStick(e.targetTouches[0]); });
    stick.addEventListener('touchmove', (e) => { e.preventDefault(); moveStick(e.targetTouches[0]); });
    stick.addEventListener('touchend', () => { touch.x = touch.y = 0; knob.style.left = knob.style.top = '40px'; });
    const sb = document.getElementById('tbtn-sprint');
    sb.addEventListener('touchstart', (e) => { e.preventDefault(); touch.sprint = true; });
    sb.addEventListener('touchend', () => { touch.sprint = false; });
    document.getElementById('tbtn-e').addEventListener('touchstart', (e) => { e.preventDefault(); ePressed = true; });
    document.getElementById('tbtn-throw').addEventListener('touchstart', (e) => { e.preventDefault(); throwPressed = true; });
  }

  // ---------- Helpers ----------
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const inRect = (x, y, r, pad = 0) => x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clampInto = (o, b) => { o.x = clamp(o.x, b.x + 20, b.x + b.w - 20); o.y = clamp(o.y, b.y + 20, b.y + b.h - 20); };

  // ---------- State ----------
  let S = null;
  function newGame() {
    S = {
      t: 0, running: true, shake: 0,
      p: { x: BLVD_X - 50, y: 6000, dir: -Math.PI / 2, boost: 0, stun: 0, inside: null, step: 0, shuttleCd: 0, throwCd: 0 },
      banked: 0, bag: [], hype: 0, hypeDecay: 0, grabTimes: [], thrown: 0, escaped: 0,
      collected: Object.fromEntries(VENUES.map((v) => [v.id, 0])),
      swag: [], coffee: [], cars: [], peds: [], staff: [], floaters: [], particles: [], projectiles: [], timers: [],
      msg: '', msgT: 0, hits: 0,
    };
    for (const v of VENUES) for (let i = 0; i < v.swag; i++) spawnSwagIn(v);
    for (let i = 0; i < 10; i++) spawnCoffee();
    for (let i = 0; i < 18; i++) spawnCar(rand(0, H));
    for (let i = 0; i < 60; i++) spawnPed();
    say('Day 1 kicks off! Hit the venues and grab that swag.');
  }
  // game-time timers (pause-safe, cleared on restart)
  const after = (sec, fn) => S.timers.push({ at: S.t + sec, fn });

  function spawnSwagIn(v) {
    S.swag.push({ venue: v.id, x: rand(v.x + 60, v.x + v.w - 60), y: rand(v.y + 80, v.y + v.h - 60), type: pick(SWAG_TYPES), bob: rand(0, 6) });
  }
  function spawnCoffee() {
    let c;
    for (let tries = 0; tries < 20; tries++) { // keep cups spread out so one step never grabs two
      c = { x: rand(BLVD_X - 90, BLVD_X - 20), y: rand(200, 7000) };
      if (S.coffee.every((o) => dist(o, c) > 80)) break;
    }
    S.coffee.push(c);
  }
  function spawnCar(y) {
    const lane = Math.floor(rand(0, 4));
    const south = lane >= 2;
    const palette = ['#e03a3a', '#f5f5f5', '#2c7be5', '#1d1d24', '#9b59b6', '#1abc9c', '#c0c7cf'];
    const kind = Math.random() < 0.3 ? 'taxi' : Math.random() < 0.12 ? 'limo' : 'car';
    S.cars.push({
      x: LANES[lane], y, vy: (south ? 1 : -1) * rand(180, 320), w: 36, h: kind === 'limo' ? 100 : 64,
      color: kind === 'taxi' ? '#f2c200' : kind === 'limo' ? '#111' : pick(palette), kind,
    });
  }
  function spawnPed() {
    const onLeft = Math.random() < 0.5;
    S.peds.push({
      x: onLeft ? rand(BLVD_X - 110, BLVD_X - 10) : rand(BLVD_X + BLVD_W + 10, BLVD_X + BLVD_W + 110),
      y: rand(0, H), vy: rand(-50, 50),
      skin: pick(['#e0b089', '#8d5524', '#c68642', '#f1c27d', '#ffdbac']),
      shirt: pick(['#232f3e', '#ff9900', '#3b5998', '#2ecc71', '#e74c3c', '#ecf0f1']),
      hair: pick(['#2b1b0e', '#111', '#a0522d', '#e8c26a', '#777']),
      lanyard: Math.random() < 0.7,
    });
  }

  function say(m, t = 3) { S.msg = m; S.msgT = t; }
  function floater(x, y, text, color = '#ffe066', size = 18) { S.floaters.push({ x, y, text, color, t: 1.3, size }); }
  function burst(x, y, color, n = 16, speed = 220) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(speed * 0.3, speed);
      S.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: rand(0.4, 0.9), color, size: rand(2, 5) });
    }
  }

  // ---------- Collision ----------
  const SOLIDS = [...VENUES, ...FILLER, HOTEL];
  function blocked(x, y) {
    if (x < 20 || y < 20 || x > W - 20 || y > H - 20) return true;
    if (S.p.inside) {
      const b = S.p.inside;
      return !inRect(x, y, { x: b.x + PLAYER_R, y: b.y + PLAYER_R, w: b.w - 2 * PLAYER_R, h: b.h - 2 * PLAYER_R });
    }
    for (const b of SOLIDS) if (inRect(x, y, b, PLAYER_R)) return true;
    return false;
  }
  function nearDoor() {
    for (const b of [...VENUES, HOTEL]) if (dist(S.p, b.door) < 70) return b;
    return null;
  }

  // ---------- Update ----------
  function update(dt) {
    S.t += dt;
    if (S.t >= DAY_SECONDS) return endGame();
    const p = S.p;

    for (let i = S.timers.length - 1; i >= 0; i--) if (S.t >= S.timers[i].at) { const tm = S.timers.splice(i, 1)[0]; tm.fn(); }

    // movement
    let ix = 0, iy = 0;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iy += 1;
    ix += touch.x; iy += touch.y;
    const mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }
    const sprint = keys.has('shift') || touch.sprint;
    let speed = (sprint ? 330 : 210) * (p.boost > 0 ? 1.6 : 1);
    if (S.bag.length > 8) speed *= 0.85;
    if (p.stun > 0) { p.stun -= dt; speed *= 0.2; }
    if (p.boost > 0) p.boost -= dt;
    if (p.throwCd > 0) p.throwCd -= dt;

    if (mag > 0.1) {
      p.dir = Math.atan2(iy, ix); p.step += dt * (sprint ? 16 : 10);
      if (sprint && Math.random() < 0.4) S.particles.push({ x: p.x - ix * 12, y: p.y - iy * 12, vx: rand(-20, 20), vy: rand(-20, 20), t: 0.35, color: 'rgba(230,220,200,.6)', size: 4 });
    }
    const nx = p.x + ix * speed * dt, ny = p.y + iy * speed * dt;
    if (!blocked(nx, p.y)) p.x = nx;
    if (!blocked(p.x, ny)) p.y = ny;

    // enter / exit
    if (ePressed) {
      ePressed = false;
      if (p.inside) {
        if (dist(p, p.inside.door) < 110) {
          const b = p.inside; p.inside = null; Sound.door();
          p.x = b.door.x + (b.x > BLVD_X ? -40 : 40); p.y = b.door.y;
          say('Back on the Strip.', 1.5);
        } else say('Find the exit door (gold bar on the wall).', 1.5);
      } else {
        const d = nearDoor();
        if (d) {
          p.inside = d; Sound.door();
          p.x = d.door.x + (d.x > BLVD_X ? 40 : -40); p.y = d.door.y;
          if (d === HOTEL) say('Drop your bag at the LOCKER.', 2); else say(`Welcome to ${d.name}!`, 2);
        }
      }
    }
    if (p.inside === HOTEL && dist(p, LOCKER) < 60 && S.bag.length) bankBag();

    // throw swag at staff
    if (throwPressed) {
      throwPressed = false;
      if (!S.bag.length) say('Bag is empty — nothing to throw!', 1.5);
      else if (p.throwCd <= 0) throwSwag();
    }

    // pick up swag
    if (p.inside && p.inside !== HOTEL) {
      for (let i = S.swag.length - 1; i >= 0; i--) {
        const s = S.swag[i];
        if (s.venue !== p.inside.id || dist(p, s) > 30) continue;
        if (S.bag.length >= BAG_MAX) { const m = 'Bag full! Bank it at your hotel locker (south end).'; if (S.msg !== m || S.msgT <= 0) say(m, 2); break; }
        S.swag.splice(i, 1);
        S.bag.push(s.type);
        S.collected[s.venue]++;
        Sound.kaching(0.92 + s.type.pts / 300);
        floater(s.x, s.y - 10, `+${s.type.name}  $${s.type.pts}`, s.type.color);
        burst(s.x, s.y, s.type.color, 18); burst(s.x, s.y, '#fff7b0', 8, 120);
        S.grabTimes.push(S.t);
        const v = VENUES.find((vv) => vv.id === s.venue);
        after(rand(20, 40), () => spawnSwagIn(v));
        S.grabTimes = S.grabTimes.filter((g) => S.t - g < 8);
        if (S.grabTimes.length >= 4) raiseHype();
      }
    }

    // coffee
    for (let i = S.coffee.length - 1; i >= 0; i--) {
      const c = S.coffee[i];
      if (!p.inside && dist(p, c) < 24) {
        S.coffee.splice(i, 1); p.boost = 6; Sound.coffee();
        floater(c.x, c.y, 'COFFEE! Speed up', '#e0a46a'); burst(c.x, c.y, '#c58b4c', 12);
        after(15, spawnCoffee);
      }
    }

    // shuttles
    if (!p.inside && p.shuttleCd <= 0) {
      for (const sh of SHUTTLES) {
        if (dist(p, sh) < 30) {
          const others = SHUTTLES.filter((o) => o !== sh);
          const to = others[Math.floor(S.t) % others.length];
          burst(p.x, p.y, '#ff9900', 20);
          p.x = to.x + 50 * (to.x < BLVD_X ? -1 : 1); p.y = to.y + 40;
          p.shuttleCd = 3; Sound.shuttle(); say(`Shuttle to ${to.name} stop!`, 2);
          break;
        }
      }
    }
    if (p.shuttleCd > 0) p.shuttleCd -= dt;

    // cars
    for (const c of S.cars) {
      c.y += c.vy * dt;
      if (c.y < -150) c.y = H + 150; if (c.y > H + 150) c.y = -150;
      if (!p.inside && p.stun <= 0 && Math.abs(p.x - c.x) < c.w / 2 + PLAYER_R - 4 && Math.abs(p.y - c.y) < c.h / 2 + PLAYER_R - 4) {
        p.stun = 1.2; S.shake = 0.5;
        p.x += p.x < c.x ? -50 : 50;
        S.hits++; Sound.honk();
        const lost = S.bag.splice(0, Math.min(3, S.bag.length));
        for (const l of lost) burst(p.x, p.y, l.color, 8);
        say(lost.length ? `HONK! You dropped ${lost.length} swag on the Boulevard!` : 'HONK! Watch the traffic!', 2.5);
        floater(p.x, p.y - 30, 'WASTED... some swag', '#ff3b6b', 22);
      }
    }

    // pedestrians
    for (const d of S.peds) {
      d.y += d.vy * dt;
      if (d.y < 0 || d.y > H) d.vy *= -1;
      if (!p.inside && dist(p, d) < 22) { p.x += (p.x - d.x) * 0.15; p.y += (p.y - d.y) * 0.15; }
    }

    // projectiles
    for (const pr of S.projectiles) {
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.t -= dt; pr.spin += dt * 14;
      if (pr.target && !pr.target.daze && pr.target.inside === pr.inside) { // gentle homing
        const a = Math.atan2(pr.target.y - pr.y, pr.target.x - pr.x), sp = Math.hypot(pr.vx, pr.vy);
        const cur = Math.atan2(pr.vy, pr.vx); let da = a - cur; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        const na = cur + clamp(da, -6 * dt, 6 * dt); pr.vx = Math.cos(na) * sp; pr.vy = Math.sin(na) * sp;
      }
      for (const st of S.staff) {
        if (st.daze || st.inside !== pr.inside || dist(st, pr) > 26) continue;
        pr.t = 0; hitStaff(st, pr.type); break;
      }
      if (pr.t <= 0 && !pr.hit) { pr.hit = true; }
    }
    S.projectiles = S.projectiles.filter((pr) => pr.t > 0);

    // hype / staff
    if (S.hype > 0) {
      S.hypeDecay += dt;
      if (S.hypeDecay > 18) { S.hypeDecay = 0; lowerHype(); }
    }
    for (const st of S.staff) {
      if (st.daze) {
        st.daze -= dt; st.spin += dt * 4;
        if (st.daze <= 0) st.gone = true;
        continue;
      }
      if (st.inside !== p.inside) {
        st.wait = (st.wait || 0) + dt;
        if (st.wait > 2.5) { st.inside = p.inside; st.x = p.x + rand(-160, 160); st.y = p.y + rand(-160, 160); st.wait = 0; if (p.inside) clampInto(st, p.inside); }
        continue;
      }
      const a = Math.atan2(p.y - st.y, p.x - st.x);
      st.dir = a; st.step += dt * 12;
      const sp = 170 + S.hype * 25;
      st.x += Math.cos(a) * sp * dt; st.y += Math.sin(a) * sp * dt;
      if (dist(st, p) < 22 && p.stun <= 0) {
        p.stun = 1; S.shake = 0.3; Sound.grabbed();
        const lost = S.bag.splice(0, Math.min(2, S.bag.length));
        say(lost.length ? `Booth Staff: "One per attendee!" (-${lost.length})` : 'Booth Staff scanned your badge.', 2.5);
        st.x -= Math.cos(a) * 120; st.y -= Math.sin(a) * 120;
      }
    }
    const before = S.staff.length;
    S.staff = S.staff.filter((st) => !st.gone);
    if (before && !S.staff.length && S.hype) { S.hype = 0; say('You escaped! Hype cleared.', 2.5); }

    // fx
    for (const f of S.floaters) { f.t -= dt; f.y -= 40 * dt; }
    S.floaters = S.floaters.filter((f) => f.t > 0);
    for (const q of S.particles) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; }
    S.particles = S.particles.filter((q) => q.t > 0);
    if (S.shake > 0) S.shake -= dt;
    if (S.msgT > 0) S.msgT -= dt;
  }

  function throwSwag() {
    const p = S.p;
    // most valuable items are kept: throw the cheapest
    let idx = 0; S.bag.forEach((t, i) => { if (t.pts < S.bag[idx].pts) idx = i; });
    const type = S.bag.splice(idx, 1)[0];
    const targets = S.staff.filter((st) => !st.daze && st.inside === p.inside && dist(st, p) < 520);
    targets.sort((a, b) => dist(a, p) - dist(b, p));
    const target = targets[0] || null;
    const a = target ? Math.atan2(target.y - p.y, target.x - p.x) : p.dir;
    S.projectiles.push({ x: p.x, y: p.y, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, t: 1.1, type, target, inside: p.inside, spin: 0 });
    p.throwCd = 0.35; S.thrown++;
    Sound.throw();
    if (!target) say(`Tossed a ${type.name}. (Aim at Booth Staff!)`, 1.5);
  }

  function hitStaff(st, type) {
    st.daze = 3; st.spin = 0;
    Sound.bonk(); setTimeout(() => Sound.kaching(1.3), 120);
    burst(st.x, st.y, type.color, 24, 260); burst(st.x, st.y, '#fff', 10, 160);
    floater(st.x, st.y - 30, pick([`"Ooh, free ${type.name.toLowerCase()}!"`, '"Is this the new one?!"', '"SWAG!"', '"For me?"']), '#7df9ff', 20);
    S.escaped++; S.hypeDecay = 0;
    lowerHype(true);
    say(S.hype === 0 ? 'Staff distracted — you escaped! Hype cleared.' : `Staff distracted! Hype down to ${'★'.repeat(S.hype)}`, 2.5);
  }

  function raiseHype() {
    S.grabTimes = [];
    if (S.hype >= 5) return;
    S.hype++; S.hypeDecay = 0;
    const p = S.p;
    const st = { x: p.x + rand(-220, 220), y: p.y + rand(-220, 220), inside: p.inside, dir: 0, step: 0, daze: 0, spin: 0 };
    if (p.inside) clampInto(st, p.inside);
    S.staff.push(st);
    Sound.alarm();
    say(`Hype ${'★'.repeat(S.hype)} Booth Staff incoming! [SPACE] throw swag at them!`, 3);
  }
  function lowerHype(silent) {
    if (S.hype <= 0) return;
    S.hype--;
    const active = S.staff.filter((s) => !s.daze);
    while (active.length > S.hype) { const s = active.pop(); if (!s.daze) { s.daze = 3; s.spin = 0; } }
    if (!silent && S.hype === 0) say('Booth Staff lost interest.', 2);
  }

  function bankBag() {
    const n = S.bag.length;
    const pts = S.bag.reduce((a, t) => a + t.pts, 0);
    const bonus = n >= BAG_MAX ? Math.round(pts * 0.5) : 0;
    S.banked += pts + bonus;
    Sound.bank(n);
    burst(LOCKER.x, LOCKER.y, '#00e07a', 40, 300); burst(LOCKER.x, LOCKER.y, '#ffe066', 30, 250);
    floater(S.p.x, S.p.y - 40, `BANKED +${pts + bonus}${bonus ? ' FULL BAG BONUS!' : ''}`, '#00e07a', 26);
    say(`Banked ${n} items for ${pts + bonus} pts.`, 2.5);
    S.bag = [];
  }

  // ---------- Pre-rendered art ----------
  function off(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }

  const groundPat = (() => {
    const c = off(128, 128, (g) => {
      g.fillStyle = '#c9a877'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${pick(['120,90,50', '230,200,150', '150,120,80'])},${rand(0.1, 0.35)})`; g.fillRect(rand(0, 128), rand(0, 128), rand(1, 3), rand(1, 3)); }
    });
    return ctx.createPattern(c, 'repeat');
  })();
  const walkPat = (() => {
    const c = off(40, 40, (g) => {
      g.fillStyle = '#b4b0a8'; g.fillRect(0, 0, 40, 40);
      g.strokeStyle = '#97938b'; g.lineWidth = 2; g.strokeRect(0, 0, 40, 40);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(2, 2, 18, 18);
    });
    return ctx.createPattern(c, 'repeat');
  })();
  const asphaltPat = (() => {
    const c = off(96, 96, (g) => {
      g.fillStyle = '#2a2a31'; g.fillRect(0, 0, 96, 96);
      for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(255,255,255,${rand(0.02, 0.07)})`; g.fillRect(rand(0, 96), rand(0, 96), 1.5, 1.5); }
    });
    return ctx.createPattern(c, 'repeat');
  })();
  const carpetPat = (() => {
    const c = off(60, 60, (g) => {
      g.fillStyle = '#3a1640'; g.fillRect(0, 0, 60, 60);
      g.strokeStyle = '#6b2a5e'; g.lineWidth = 3; g.beginPath(); g.arc(30, 30, 16, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#d4a017'; for (const [x, y] of [[0, 0], [60, 0], [0, 60], [60, 60], [30, 30]]) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = '#2a0e30'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 30); g.lineTo(30, 0); g.lineTo(60, 30); g.lineTo(30, 60); g.closePath(); g.stroke();
    });
    return ctx.createPattern(c, 'repeat');
  })();

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = clamp(Math.round(r * f), 0, 255); g = clamp(Math.round(g * f), 0, 255); b = clamp(Math.round(b * f), 0, 255);
    return `rgb(${r},${g},${b})`;
  }
  function roofArt(b, color, pool) {
    return off(b.w, b.h, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, shade(color, 1.35)); gr.addColorStop(1, shade(color, 0.75));
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      // tower blocks
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.fillRect(w * 0.15, h * 0.12, w * 0.32, h * 0.5);
      g.fillStyle = shade(color, 1.6); g.fillRect(w * 0.15 - 6, h * 0.12 - 6, w * 0.32, h * 0.5);
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.strokeRect(w * 0.15 - 6, h * 0.12 - 6, w * 0.32, h * 0.5);
      // windows rows on tower roof edge
      g.fillStyle = 'rgba(255,240,180,.55)';
      for (let y = h * 0.12; y < h * 0.12 + h * 0.5 - 14; y += 16) g.fillRect(w * 0.15 - 2, y, w * 0.32 - 8, 3);
      // AC units
      g.fillStyle = '#ccc'; for (let i = 0; i < 6; i++) { const x = w * 0.6 + (i % 3) * 36, y = h * 0.15 + Math.floor(i / 3) * 36; g.fillRect(x, y, 26, 26); g.fillStyle = '#888'; g.beginPath(); g.arc(x + 13, y + 13, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ccc'; }
      // helipad
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 4; g.beginPath(); g.arc(w * 0.72, h * 0.72, 40, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.fillText('H', w * 0.72, h * 0.72 + 16);
      if (pool) {
        g.fillStyle = '#e8dcc0'; g.fillRect(w * 0.1, h * 0.7, w * 0.4, h * 0.22);
        const pg = g.createLinearGradient(0, h * 0.72, 0, h * 0.9); pg.addColorStop(0, '#5fe0ff'); pg.addColorStop(1, '#1b8fd6');
        g.fillStyle = pg; g.beginPath(); g.ellipse(w * 0.3, h * 0.81, w * 0.17, h * 0.08, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; for (let i = 0; i < 5; i++) g.fillRect(w * 0.13 + i * 22, h * 0.72, 12, 6);
      }
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    });
  }
  for (const v of VENUES) v.art = roofArt(v, v.color, false);
  for (const f of FILLER) f.art = roofArt(f, '#5a5a66', f.pool);
  HOTEL.art = roofArt(HOTEL, HOTEL.color, true);

  // Booths for expo floors (fixed per venue)
  for (const v of [...VENUES]) {
    v.booths = [];
    const cols = Math.floor((v.w - 120) / 150), rows = Math.floor((v.h - 160) / 170);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (Math.random() < 0.25) continue;
      v.booths.push({ x: v.x + 80 + c * 150, y: v.y + 110 + r * 170, w: 90, h: 50, color: pick(['#ff9900', '#232f3e', '#00a1c9', '#8c4fff', '#e7157b', '#1e8900']) });
    }
  }

  // ---------- Rendering ----------
  function cam() {
    const p = S.p;
    let x = clamp(p.x - VW / 2, 0, Math.max(0, W - VW)), y = clamp(p.y - VH / 2, 0, Math.max(0, H - VH));
    if (S.shake > 0) { x += rand(-8, 8) * S.shake * 2; y += rand(-8, 8) * S.shake * 2; }
    return { x, y };
  }
  const visible = (c, r, pad = 60) => r.x + (r.w || 0) > c.x - pad && r.x < c.x + VW + pad && r.y + (r.h || 0) > c.y - pad && r.y < c.y + VH + pad;

  function draw() {
    const c = cam();
    const night = clamp((S.t / DAY_SECONDS - 0.5) / 0.4, 0, 1);
    ctx.save();
    ctx.translate(-c.x, -c.y);

    ctx.fillStyle = groundPat; ctx.fillRect(c.x, c.y, VW, VH);
    ctx.fillStyle = walkPat;
    ctx.fillRect(BLVD_X - 120, c.y, 120, VH); ctx.fillRect(BLVD_X + BLVD_W, c.y, 120, VH);
    ctx.fillStyle = asphaltPat; ctx.fillRect(BLVD_X, c.y, BLVD_W, VH);
    ctx.fillStyle = '#d9d2c0'; ctx.fillRect(BLVD_X - 4, c.y, 4, VH); ctx.fillRect(BLVD_X + BLVD_W, c.y, 4, VH); // curbs
    ctx.fillStyle = '#3d7a34'; ctx.fillRect(BLVD_X + BLVD_W / 2 - 10, c.y, 20, VH);
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.setLineDash([30, 30]); ctx.lineWidth = 3;
    for (const lx of [BLVD_X + 75, BLVD_X + BLVD_W - 75]) { ctx.beginPath(); ctx.moveTo(lx, c.y - (c.y % 60)); ctx.lineTo(lx, c.y + VH); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.strokeStyle = '#f2c200'; ctx.lineWidth = 2;
    for (const lx of [BLVD_X + BLVD_W / 2 - 13, BLVD_X + BLVD_W / 2 + 13]) { ctx.beginPath(); ctx.moveTo(lx, c.y); ctx.lineTo(lx, c.y + VH); ctx.stroke(); }

    for (const s of CROSS) {
      if (!visible(c, { x: 0, y: s.y, w: W, h: STREET_H })) continue;
      ctx.fillStyle = asphaltPat; ctx.fillRect(c.x, s.y, VW, STREET_H);
      ctx.fillStyle = '#fff';
      for (let x = BLVD_X; x < BLVD_X + BLVD_W; x += 24) { ctx.fillRect(x, s.y + 4, 12, 22); ctx.fillRect(x, s.y + STREET_H - 26, 12, 22); }
      for (let y = s.y + 8; y < s.y + STREET_H - 8; y += 24) { ctx.fillRect(BLVD_X - 110, y, 100, 10); ctx.fillRect(BLVD_X + BLVD_W + 10, y, 100, 10); }
      ctx.fillStyle = '#1b6e1b'; ctx.fillRect(160, s.y + STREET_H / 2 - 14, 170, 28);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(162, s.y + STREET_H / 2 - 12, 166, 24);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.name, 245, s.y + STREET_H / 2 + 5);
    }
    for (let y = 100; y < H; y += 260) if (y > c.y - 40 && y < c.y + VH + 40) palm(BLVD_X + BLVD_W / 2, y);
    // street lamps
    for (let y = 60; y < H; y += 200) if (y > c.y - 80 && y < c.y + VH + 80) { lamp(BLVD_X - 10, y, night); lamp(BLVD_X + BLVD_W + 10, y + 100, night); }

    // "Welcome" sign at south end
    if (visible(c, { x: BLVD_X - 330, y: 6750, w: 200, h: 160 })) welcomeSign(BLVD_X - 230, 6830);

    for (const k of S.coffee) if (visible(c, k)) coffeeCup(k.x, k.y);
    for (const sh of SHUTTLES) if (visible(c, sh)) shuttleStop(sh);

    const inside = S.p.inside;
    for (const b of FILLER) if (visible(c, b)) building(b, false);
    if (visible(c, HOTEL)) building(HOTEL, true);
    for (const v of VENUES) if (visible(c, v)) building(v, true);

    if (inside) {
      for (const s of S.swag) {
        if (s.venue !== inside.id) continue;
        const bob = Math.sin(S.t * 4 + s.bob) * 3;
        const gl = ctx.createRadialGradient(s.x, s.y + bob, 2, s.x, s.y + bob, 30);
        gl.addColorStop(0, s.type.color + 'aa'); gl.addColorStop(1, s.type.color + '00');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(s.x, s.y + bob, 30, 0, Math.PI * 2); ctx.fill();
        swagIcon(s.type, s.x, s.y + bob, 1, Math.sin(S.t * 2 + s.bob) * 0.15);
        if (Math.random() < 0.03) S.particles.push({ x: s.x + rand(-14, 14), y: s.y + rand(-14, 14), vx: 0, vy: -20, t: 0.6, color: '#fff', size: 2, star: true });
      }
      if (inside === HOTEL) {
        const pulse = 1 + Math.sin(S.t * 5) * 0.05;
        ctx.save(); ctx.translate(LOCKER.x, LOCKER.y); ctx.scale(pulse, pulse);
        ctx.shadowColor = '#00e07a'; ctx.shadowBlur = 25;
        ctx.fillStyle = '#0f7a48'; ctx.fillRect(-34, -34, 68, 68); ctx.shadowBlur = 0;
        ctx.fillStyle = '#00e07a'; ctx.fillRect(-30, -30, 60, 60);
        ctx.fillStyle = '#063'; ctx.fillRect(-26, -4, 52, 3); ctx.fillStyle = '#000'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('LOCKER', 0, -10); ctx.fillText('$ $ $', 0, 18);
        ctx.restore();
      }
    }

    if (!inside) {
      for (const d of S.peds) if (visible(c, d)) person(d.x, d.y, d, d.vy > 0 ? Math.PI / 2 : -Math.PI / 2, S.t * 8 + d.y);
      for (const car of S.cars) if (visible(c, { x: car.x - 20, y: car.y - 60, w: 40, h: 120 })) drawCar(car, night);
    }
    for (const st of S.staff) if (st.inside === inside) staff(st);
    for (const pr of S.projectiles) if (pr.inside === inside) {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(pr.x + 6, pr.y + 12, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
      swagIcon(pr.type, pr.x, pr.y - 6, 0.9, pr.spin);
      if (Math.random() < 0.6) S.particles.push({ x: pr.x, y: pr.y - 6, vx: rand(-15, 15), vy: rand(-15, 15), t: 0.3, color: pr.type.color, size: 3 });
    }

    const p = S.p;
    if (p.boost > 0) {
      const gl = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 34);
      gl.addColorStop(0, 'rgba(255,200,0,.5)'); gl.addColorStop(1, 'rgba(255,200,0,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, 34, 0, Math.PI * 2); ctx.fill();
    }
    if (!(p.stun > 0 && Math.floor(S.t * 12) % 2)) {
      ctx.strokeStyle = 'rgba(255,176,0,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 20 + Math.sin(S.t * 6) * 2, 0, Math.PI * 2); ctx.stroke();
      person(p.x, p.y, { skin: '#f1c27d', shirt: '#ff9900', hair: '#2b1b0e', lanyard: true, player: true, bag: S.bag.length }, p.dir, p.step);
    }

    for (const q of S.particles) {
      ctx.globalAlpha = clamp(q.t * 2, 0, 1); ctx.fillStyle = q.color;
      if (q.star) { ctx.fillRect(q.x - 3, q.y - 0.5, 6, 1); ctx.fillRect(q.x - 0.5, q.y - 3, 1, 6); }
      else { ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;

    const door = !inside && nearDoor();
    if (door) prompt(p.x, p.y - 40, `[E] Enter ${door.name}`);
    else if (inside && dist(p, inside.door) < 110) prompt(p.x, p.y - 40, '[E] Exit');

    for (const f of S.floaters) {
      ctx.globalAlpha = clamp(f.t, 0, 1); ctx.font = `900 ${f.size}px sans-serif`; ctx.textAlign = 'center';
      ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // lighting: dusk tint + vignette, light pool around player at night
    if (night > 0 && !inside) {
      const px = p.x - c.x, py = p.y - c.y;
      const g = ctx.createRadialGradient(px, py, 80, px, py, Math.max(VW, VH) * 0.8);
      g.addColorStop(0, `rgba(20,0,50,${night * 0.1})`); g.addColorStop(1, `rgba(10,0,35,${night * 0.6})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
    }
    const vg = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.45, VW / 2, VH / 2, Math.max(VW, VH) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
    if (p.stun > 0) { ctx.fillStyle = `rgba(255,40,80,${Math.min(0.25, p.stun * 0.2)})`; ctx.fillRect(0, 0, VW, VH); }

    drawHud(); drawMinimap();
  }

  function prompt(x, y, text) {
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 18;
    ctx.fillStyle = 'rgba(0,0,0,.7)'; roundRect(x - w / 2, y - 18, w, 26, 6); ctx.fill();
    ctx.strokeStyle = '#ffb000'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function building(b, labeled) {
    const open = S.p.inside === b;
    if (open) {
      ctx.fillStyle = carpetPat; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(b.x, b.y, b.w, 60);
      for (const bo of b.booths || []) {
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(bo.x + 5, bo.y + 5, bo.w, bo.h);
        ctx.fillStyle = bo.color; ctx.fillRect(bo.x, bo.y, bo.w, bo.h);
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(bo.x + 6, bo.y + bo.h - 14, bo.w - 12, 8);
        ctx.fillStyle = '#111'; ctx.fillRect(bo.x + bo.w / 2 - 12, bo.y + 8, 24, 16); // screen
        ctx.fillStyle = `hsl(${(S.t * 60 + bo.x) % 360},80%,60%)`; ctx.fillRect(bo.x + bo.w / 2 - 10, bo.y + 10, 20, 12);
      }
      ctx.strokeStyle = b.neon || '#fff'; ctx.lineWidth = 10; ctx.shadowColor = b.neon || '#fff'; ctx.shadowBlur = 18;
      ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff'; ctx.font = '900 24px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(b.id ? `${b.name.toUpperCase()} — EXPO FLOOR` : 'YOUR HOTEL ROOM', b.x + b.w / 2, b.y + 38);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(b.x + 16, b.y + 16, b.w, b.h);
      ctx.drawImage(b.art, b.x, b.y);
      if (labeled && b.neon) {
        // marquee bulbs chasing around the roof edge
        const per = 2 * (b.w + b.h), n = Math.floor(per / 30), phase = Math.floor(S.t * 8);
        for (let i = 0; i < n; i++) {
          let d = i * 30, x, y;
          if (d < b.w) { x = b.x + d; y = b.y; } else if ((d -= b.w) < b.h) { x = b.x + b.w; y = b.y + d; }
          else if ((d -= b.h) < b.w) { x = b.x + b.w - d; y = b.y + b.h; } else { d -= b.w; x = b.x; y = b.y + b.h - d; }
          ctx.fillStyle = (i + phase) % 3 === 0 ? '#fff6c0' : b.neon; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
        }
        // neon sign
        ctx.save();
        ctx.font = '900 34px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
        const flick = Math.sin(S.t * 30 + b.x) > -0.95 ? 1 : 0.4;
        ctx.globalAlpha = flick;
        ctx.shadowColor = b.neon; ctx.shadowBlur = 20; ctx.fillStyle = b.neon;
        ctx.strokeStyle = '#000'; ctx.lineWidth = 6;
        ctx.strokeText(b.name, b.x + b.w / 2, b.y + b.h / 2 + 12);
        ctx.fillText(b.name, b.x + b.w / 2, b.y + b.h / 2 + 12);
        ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.fillText(b.name, b.x + b.w / 2, b.y + b.h / 2 + 12);
        ctx.restore();
        if (b.id) {
          const left = S.swag.filter((s) => s.venue === b.id).length;
          prompt(b.x + b.w / 2, b.y + b.h / 2 + 50, `${left} swag inside`);
        } else prompt(b.x + b.w / 2, b.y + b.h / 2 + 50, 'Bank your bag here');
      } else if (!labeled) {
        ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(b.name, b.x + b.w / 2, b.y + b.h / 2);
      }
    }
    if (b.door) {
      ctx.fillStyle = '#ffb000'; ctx.shadowColor = '#ffb000'; ctx.shadowBlur = 15 + Math.sin(S.t * 6) * 8;
      ctx.fillRect(b.door.x - 8, b.door.y - 32, 16, 64); ctx.shadowBlur = 0;
      if (!open) { // red carpet
        const dirX = b.x > BLVD_X ? -1 : 1;
        ctx.fillStyle = '#b3122e'; ctx.fillRect(dirX > 0 ? b.door.x + 8 : b.door.x - 58, b.door.y - 18, 50, 36);
      }
    }
  }

  function palm(x, y) {
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x + 10, y + 10, 26, 12, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4a2a'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7 + Math.sin(S.t + y) * 0.05;
      ctx.fillStyle = i % 2 ? '#2e8b3a' : '#3fa34d';
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 16, y + Math.sin(a) * 16, 17, 5, a, 0, Math.PI * 2); ctx.fill();
    }
  }
  function lamp(x, y, night) {
    if (night > 0.05) {
      const g = ctx.createRadialGradient(x, y, 2, x, y, 70);
      g.addColorStop(0, `rgba(255,220,140,${0.45 * night})`); g.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 70, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = night > 0.05 ? '#fff1b0' : '#ddd'; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  function welcomeSign(x, y) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#777'; ctx.fillRect(-4, 30, 8, 40);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-90, -40); ctx.lineTo(90, -40); ctx.lineTo(80, 30); ctx.lineTo(-80, 30); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e01e5a'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#e01e5a'; ctx.font = '900 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('WELCOME TO', 0, -20);
    ctx.fillStyle = '#1a4fd6'; ctx.font = '900 22px sans-serif'; ctx.fillText('SWAG RUSH', 0, 4);
    ctx.fillStyle = '#e01e5a'; ctx.font = '900 13px sans-serif'; ctx.fillText('★ STRIP RUN ★', 0, 22);
    for (let i = 0; i < 12; i++) { ctx.fillStyle = (i + Math.floor(S.t * 6)) % 2 ? '#ffe066' : '#fff'; ctx.beginPath(); ctx.arc(-84 + i * 15.3, -40, 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  function coffeeCup(x, y) {
    const bob = Math.sin(S.t * 3 + y) * 2;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 12, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y + bob);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-8, -10); ctx.lineTo(8, -10); ctx.lineTo(6, 10); ctx.lineTo(-6, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8b5a2b'; ctx.fillRect(-7, -2, 14, 6);
    ctx.fillStyle = '#3a2412'; ctx.fillRect(-9, -13, 18, 4);
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-2, -16); ctx.quadraticCurveTo(-6 + Math.sin(S.t * 4) * 3, -22, -2, -28); ctx.stroke();
    ctx.restore();
  }
  function shuttleStop(sh) {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(sh.x - 34, sh.y - 20, 72, 46);
    ctx.fillStyle = '#232f3e'; roundRect(sh.x - 38, sh.y - 24, 76, 46, 6); ctx.fill();
    ctx.strokeStyle = '#ff9900'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ff9900'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🚌 SHUTTLE', sh.x, sh.y - 4); ctx.fillStyle = '#fff'; ctx.fillText(sh.name.toUpperCase(), sh.x, sh.y + 12);
  }

  function person(x, y, o, dir, step) {
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x + 4, y + 6, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(dir + Math.PI / 2);
    const sw = Math.sin(step) * 6;
    ctx.fillStyle = '#1c1c28'; ctx.fillRect(-8, -2 + sw, 6, 13); ctx.fillRect(2, -2 - sw, 6, 13);
    ctx.fillStyle = '#eee'; ctx.fillRect(-8, 9 + sw, 6, 3); ctx.fillRect(2, 9 - sw, 6, 3);
    ctx.fillStyle = o.skin; ctx.beginPath(); ctx.arc(-13, -sw * 0.6, 3.5, 0, Math.PI * 2); ctx.arc(13, sw * 0.6, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = o.shirt; ctx.beginPath(); ctx.ellipse(0, 0, o.player ? 13 : 11, 8, 0, 0, Math.PI * 2); ctx.fill();
    if (o.player) {
      const bs = 8 + Math.min(o.bag, 12) * 0.6;
      ctx.fillStyle = '#232f3e'; roundRect(-bs / 1.2, 3, bs * 1.66, bs * 0.9, 3); ctx.fill();
      ctx.fillStyle = '#ff9900'; ctx.fillRect(-3, 5, 6, 2);
    }
    ctx.fillStyle = o.skin; ctx.beginPath(); ctx.arc(0, -3, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = o.hair; ctx.beginPath(); ctx.arc(0, -1, 6.5, 0, Math.PI); ctx.fill();
    if (o.cap) { ctx.fillStyle = o.cap; ctx.beginPath(); ctx.arc(0, -2, 7, 0, Math.PI); ctx.fill(); ctx.fillRect(-5, -9, 10, 4); }
    if (o.lanyard) { ctx.fillStyle = '#7df9ff'; ctx.fillRect(-2, -12, 4, 5); }
    ctx.restore();
  }
  function staff(st) {
    if (st.daze) {
      person(st.x, st.y, { skin: '#c68642', shirt: '#e01e5a', hair: '#111', cap: '#111' }, st.spin, 0);
      for (let i = 0; i < 3; i++) { const a = S.t * 5 + i * 2.1; ctx.fillStyle = '#ffe066'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', st.x + Math.cos(a) * 16, st.y - 20 + Math.sin(a) * 5); }
      ctx.globalAlpha = clamp(st.daze, 0, 1);
      ctx.fillStyle = '#7df9ff'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('DISTRACTED', st.x, st.y - 34); ctx.globalAlpha = 1;
      return;
    }
    const pulse = 0.5 + Math.sin(S.t * 10) * 0.5;
    ctx.fillStyle = `rgba(224,30,90,${0.15 + pulse * 0.2})`; ctx.beginPath(); ctx.arc(st.x, st.y, 26, 0, Math.PI * 2); ctx.fill();
    person(st.x, st.y, { skin: '#c68642', shirt: '#e01e5a', hair: '#111', cap: '#111' }, st.dir, st.step);
    ctx.fillStyle = '#fff'; ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#e01e5a'; roundRect(st.x - 20, st.y - 34, 40, 14, 4); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText('STAFF', st.x, st.y - 23);
  }

  function drawCar(c, night) {
    ctx.save(); ctx.translate(c.x, c.y); if (c.vy > 0) ctx.rotate(Math.PI);
    const w = c.w, h = c.h;
    if (night > 0.05) {
      const g = ctx.createLinearGradient(0, -h / 2, 0, -h / 2 - 110);
      g.addColorStop(0, `rgba(255,250,200,${0.5 * night})`); g.addColorStop(1, 'rgba(255,250,200,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-w / 2 + 4, -h / 2); ctx.lineTo(w / 2 - 4, -h / 2); ctx.lineTo(w / 2 + 22, -h / 2 - 110); ctx.lineTo(-w / 2 - 22, -h / 2 - 110); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,.35)'; roundRect(-w / 2 + 5, -h / 2 + 6, w, h, 8); ctx.fill();
    const body = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    body.addColorStop(0, shade(c.color.length === 7 ? c.color : '#888888', 0.75)); body.addColorStop(0.5, c.color); body.addColorStop(1, shade(c.color.length === 7 ? c.color : '#888888', 0.75));
    ctx.fillStyle = body; roundRect(-w / 2, -h / 2, w, h, 8); ctx.fill();
    ctx.fillStyle = '#1e3a52'; roundRect(-w / 2 + 4, -h / 2 + 10, w - 8, 13, 3); ctx.fill();
    ctx.fillStyle = '#1e3a52'; roundRect(-w / 2 + 4, h / 2 - 17, w - 8, 9, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-w / 2 + 7, -h / 2 + 12, 6, 9);
    if (c.kind === 'limo') { ctx.fillStyle = '#1e3a52'; for (let i = 0; i < 3; i++) ctx.fillRect(-w / 2 + 2, -h / 2 + 32 + i * 16, 3, 10), ctx.fillRect(w / 2 - 5, -h / 2 + 32 + i * 16, 3, 10); }
    ctx.fillStyle = '#fffbcc'; ctx.fillRect(-w / 2 + 3, -h / 2, 8, 4); ctx.fillRect(w / 2 - 11, -h / 2, 8, 4);
    ctx.fillStyle = '#ff2a2a'; ctx.fillRect(-w / 2 + 3, h / 2 - 3, 8, 3); ctx.fillRect(w / 2 - 11, h / 2 - 3, 8, 3);
    if (c.kind === 'taxi') { ctx.fillStyle = '#111'; ctx.fillRect(-10, -4, 20, 9); ctx.fillStyle = '#ffe066'; ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('TAXI', 0, 3); }
    ctx.restore();
  }

  // Vector swag icons
  function swagIcon(t, x, y, s = 1, rot = 0) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    ctx.lineWidth = 2; ctx.strokeStyle = '#111'; ctx.fillStyle = t.color;
    const sm = () => { ctx.fillStyle = '#232f3e'; ctx.beginPath(); ctx.moveTo(-5, 2); ctx.quadraticCurveTo(0, 6, 5, 2); ctx.lineWidth = 1.5; ctx.strokeStyle = '#232f3e'; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = '#111'; };
    switch (t.draw) {
      case 'hoodie':
        ctx.beginPath(); ctx.moveTo(-6, -12); ctx.quadraticCurveTo(0, -18, 6, -12); ctx.lineTo(14, -6); ctx.lineTo(18, 8); ctx.lineTo(11, 9); ctx.lineTo(10, 0); ctx.lineTo(10, 14); ctx.lineTo(-10, 14); ctx.lineTo(-10, 0); ctx.lineTo(-11, 9); ctx.lineTo(-18, 8); ctx.lineTo(-14, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = shade(t.color, 0.7); ctx.fillRect(-6, 6, 12, 5); sm(); break;
      case 'tshirt':
        ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(6, -12); ctx.lineTo(16, -6); ctx.lineTo(12, 0); ctx.lineTo(9, -2); ctx.lineTo(9, 13); ctx.lineTo(-9, 13); ctx.lineTo(-9, -2); ctx.lineTo(-12, 0); ctx.lineTo(-16, -6); ctx.closePath(); ctx.fill(); ctx.stroke(); sm(); break;
      case 'socks':
        for (const dx of [-5, 5]) { ctx.beginPath(); ctx.moveTo(dx - 4, -13); ctx.lineTo(dx + 4, -13); ctx.lineTo(dx + 4, 4); ctx.lineTo(dx + 8, 9); ctx.lineTo(dx + 4, 13); ctx.lineTo(dx - 4, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(dx - 4, -10, 8, 3); ctx.fillStyle = t.color; } break;
      case 'sticker':
        ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 6 : 14, a = i * Math.PI / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke(); break;
      case 'bottle':
        ctx.beginPath(); roundRect(-7, -8, 14, 22, 4); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ddd'; ctx.fillRect(-4, -14, 8, 6); ctx.strokeRect(-4, -14, 8, 6);
        ctx.fillStyle = '#ff9900'; ctx.fillRect(-7, 0, 14, 5); break;
      case 'plush':
        for (const dx of [-9, 9]) { ctx.beginPath(); ctx.arc(dx, -9, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-4, -2, 2, 0, Math.PI * 2); ctx.arc(4, -2, 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffc0cb'; ctx.beginPath(); ctx.arc(0, 4, 3, 0, Math.PI * 2); ctx.fill(); break;
      case 'card':
        ctx.beginPath(); roundRect(-15, -10, 30, 20, 3); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e8c547'; ctx.fillRect(-11, -5, 8, 6);
        ctx.fillStyle = '#063'; ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('$100', 5, 6); break;
    }
    ctx.restore();
  }

  // ---------- HUD ----------
  function drawHud() {
    const hrs = 8 + (S.t / DAY_SECONDS) * 10;
    const h = Math.floor(hrs), m = Math.floor((hrs - h) * 60);
    const h12 = ((h + 11) % 12) + 1;
    document.getElementById('clock').textContent = `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    document.getElementById('score').textContent = `$${S.banked}`;
    const bagPts = S.bag.reduce((a, t) => a + t.pts, 0);
    document.getElementById('bag').textContent = `🎒 ${S.bag.length}/${BAG_MAX}  +$${bagPts} unbanked`;
    const hypeEl = document.getElementById('hype');
    hypeEl.textContent = '★'.repeat(S.hype) + '☆'.repeat(5 - S.hype);
    hypeEl.classList.toggle('flash', S.hype > 0);
    document.getElementById('msg').textContent = S.msgT > 0 ? S.msg : '';
    document.getElementById('sound').textContent = Sound.muted ? '🔇 M' : '🔊 M';
  }

  function drawMinimap() {
    const sx = mm.width / W, sy = mm.height / H;
    mctx.clearRect(0, 0, mm.width, mm.height);
    mctx.fillStyle = '#4a3c28'; mctx.fillRect(0, 0, mm.width, mm.height);
    mctx.fillStyle = '#555'; mctx.fillRect(BLVD_X * sx, 0, BLVD_W * sx, mm.height);
    for (const s of CROSS) mctx.fillRect(0, s.y * sy, mm.width, STREET_H * sy);
    for (const f of FILLER) { mctx.fillStyle = '#3a3a44'; mctx.fillRect(f.x * sx, f.y * sy, f.w * sx, f.h * sy); }
    for (const v of VENUES) {
      const left = S.swag.filter((s) => s.venue === v.id).length;
      mctx.fillStyle = left ? v.neon : '#333'; mctx.globalAlpha = left ? 0.85 : 1; mctx.fillRect(v.x * sx, v.y * sy, v.w * sx, v.h * sy); mctx.globalAlpha = 1;
      mctx.fillStyle = '#000'; mctx.font = 'bold 8px sans-serif'; mctx.textAlign = 'center';
      mctx.fillText(v.name.split(' ')[0], (v.x + v.w / 2) * sx, (v.y + v.h / 2) * sy + 3);
    }
    mctx.fillStyle = '#00e07a'; mctx.fillRect(HOTEL.x * sx, HOTEL.y * sy, HOTEL.w * sx, HOTEL.h * sy);
    mctx.fillStyle = '#000'; mctx.font = 'bold 8px sans-serif'; mctx.textAlign = 'center'; mctx.fillText('HOTEL', (HOTEL.x + HOTEL.w / 2) * sx, (HOTEL.y + HOTEL.h / 2) * sy + 3);
    mctx.fillStyle = '#ff9900'; for (const sh of SHUTTLES) mctx.fillRect(sh.x * sx - 2, sh.y * sy - 2, 5, 5);
    mctx.fillStyle = '#e01e5a'; for (const st of S.staff) if (!st.daze) mctx.fillRect(st.x * sx - 2, st.y * sy - 2, 4, 4);
    const blink = Math.floor(S.t * 4) % 2;
    mctx.fillStyle = blink ? '#fff' : '#ffb000'; mctx.beginPath(); mctx.arc(S.p.x * sx, S.p.y * sy, 4, 0, Math.PI * 2); mctx.fill();
  }

  // ---------- Flow ----------
  const overlay = document.getElementById('overlay');
  const hud = document.getElementById('hud');
  const BEST_KEY = 'swagrush.best';
  const showBest = () => { const b = +localStorage.getItem(BEST_KEY) || 0; const el = document.getElementById('best'); if (el) el.textContent = b ? `Best haul: $${b}` : ''; };
  showBest();

  function endGame() {
    S.running = false; Sound.stopMusic();
    const unbanked = S.bag.length;
    const venuesHit = VENUES.filter((v) => S.collected[v.id] > 0).length;
    const tourBonus = venuesHit === VENUES.length ? 500 : 0;
    const final = S.banked + tourBonus;
    const best = Math.max(final, +localStorage.getItem(BEST_KEY) || 0);
    localStorage.setItem(BEST_KEY, best);
    const rows = VENUES.map((v) => `<tr><td>${v.name}</td><td>${S.collected[v.id]} items</td></tr>`).join('');
    overlay.querySelector('.panel').innerHTML = `
      <h1>DAY OVER<span>$${final}</span></h1>
      <p class="tag">Banked $${S.banked}${tourBonus ? ' + $500 Full Campus Tour bonus' : ''}. ${unbanked ? `${unbanked} unbanked items left in your bag.` : ''}
      Hit by traffic ${S.hits}×. Distracted staff ${S.escaped}×.</p>
      <table class="results">${rows}</table>
      <button id="start">RUN IT BACK</button>
      <div id="best">Best haul: $${best}</div>`;
    overlay.classList.remove('hidden'); hud.classList.add('hidden');
    document.getElementById('touch').classList.add('hidden');
    document.getElementById('start').onclick = start;
  }

  function start() {
    Sound.init(); Sound.startMusic(); Sound.kaching();
    overlay.classList.add('hidden'); hud.classList.remove('hidden');
    if (isTouch) document.getElementById('touch').classList.remove('hidden');
    keys.clear(); ePressed = throwPressed = false;
    newGame();
  }
  document.getElementById('start').onclick = start;
  window.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (!S || !S.running)) start(); });

  let last = performance.now(), paused = false;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S && S.running && !paused) { update(dt); if (S.running) draw(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Test/debug hook: lets automated tests pause the real-time loop and step the simulation deterministically.
  window.__swag = {
    get state() { return S; }, VENUES, HOTEL, LOCKER, SHUTTLES, FILLER, CROSS, SWAG_TYPES, Sound,
    BAG_MAX, DAY_SECONDS, W, H, BLVD_X, BLVD_W,
    start, blocked: (x, y) => blocked(x, y), nearDoor: () => nearDoor(),
    pause(v = true) { paused = v; },
    tick(dt = 1 / 60, n = 1, render = true) {
      for (let i = 0; i < n && S && S.running; i++) { update(dt); if (S.running && render) draw(); }
    },
  };
})();
