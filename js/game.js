/* GALAXY ATTACK - retro arcade space shooter. Main game engine. */
(function () {
  'use strict';

  // ================================================================
  //  Constants & helpers
  // ================================================================
  const W = 240, H = 320, PLAYER_Y = 290;
  const TAU = Math.PI * 2, HALF_PI = Math.PI / 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function turnToward(a, target, step) {
    const d = wrapAngle(target - a);
    if (Math.abs(d) <= step) return target;
    return a + Math.sign(d) * step;
  }

  const HI_KEY = 'galaxyAttack.hiScore';
  function loadHi() {
    try { const v = parseInt(localStorage.getItem(HI_KEY), 10); return isFinite(v) && v > 0 ? v : 10000; }
    catch (e) { return 10000; }
  }
  function saveHi() { try { localStorage.setItem(HI_KEY, String(G.hi)); } catch (e) { /* ignore */ } }

  // ================================================================
  //  Canvas & responsive layout
  // ================================================================
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const crt = document.getElementById('crt');
  const area = document.getElementById('screen-area');
  const bezel = document.getElementById('bezel');
  let SCALE = 3;
  const px = v => Math.round(v * SCALE) / SCALE;

  function layout() {
    const r = area.getBoundingClientRect();
    const cs = getComputedStyle(bezel);
    const pad = (parseFloat(cs.paddingLeft) || 0) * 2 + 4;
    const aw = Math.max(60, r.width - pad), ah = Math.max(80, r.height - pad);
    let w = aw, h = aw * H / W;
    if (h > ah) { h = ah; w = ah * W / H; }
    w = Math.floor(w); h = Math.floor(h);
    crt.style.width = w + 'px';
    crt.style.height = h + 'px';
    crt.style.setProperty('--line', (h / H).toFixed(3) + 'px');
    const dpr = window.devicePixelRatio || 1;
    SCALE = clamp(Math.ceil(h * dpr / H), 1, 8);
    if (canvas.width !== W * SCALE) { canvas.width = W * SCALE; canvas.height = H * SCALE; }
  }

  // ================================================================
  //  Starfield
  // ================================================================
  const STAR_COLORS = ['#ffffff', '#ff2a3d', '#ffe600', '#39ff14', '#00e5ff', '#2f6bff', '#ff3df0'];
  const stars = [];
  for (let i = 0; i < 110; i++) {
    stars.push({ x: rand(0, W), y: rand(0, H), s: rand(6, 38), c: STAR_COLORS[i % 7], p: rand(0, TAU), f: rand(1.5, 5) });
  }
  let starMul = 1;
  function updateStars(dt) {
    for (const s of stars) {
      s.y += s.s * starMul * dt;
      if (s.y > H) { s.y -= H; s.x = rand(0, W); }
      s.p += s.f * dt;
    }
  }
  function drawStars() {
    const len = starMul > 2.5 ? Math.min(10, starMul * 1.1) : 1;
    for (const s of stars) {
      const v = Math.sin(s.p);
      if (v < -0.35 && len === 1) continue;
      ctx.globalAlpha = v > 0.4 ? 1 : 0.45;
      ctx.fillStyle = s.c;
      ctx.fillRect(px(s.x), px(s.y), 1, len);
    }
    ctx.globalAlpha = 1;
  }

  // ================================================================
  //  Object pools (no allocations during play)
  // ================================================================
  function mkPool(n, f) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = f(); return a; }
  const pBullets = mkPool(6, () => ({ active: false, x: 0, y: 0 }));
  const eBullets = mkPool(140, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0 }));
  const parts = mkPool(900, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, c: '#fff', s: 1, drag: 2 }));
  const rings = mkPool(24, () => ({ active: false, x: 0, y: 0, r: 0, vr: 0, life: 0, max: 1, c: '#fff' }));
  const popups = mkPool(24, () => ({ active: false, x: 0, y: 0, text: '', c: '#fff', life: 0 }));
  function getFree(pool) {
    for (let i = 0; i < pool.length; i++) { const o = pool[i]; if (!o.active) { o.active = true; return o; } }
    return null;
  }
  let partIdx = 0;
  function getPart() {
    for (let n = 0; n < parts.length; n++) {
      partIdx = partIdx + 1 >= parts.length ? 0 : partIdx + 1;
      const p = parts[partIdx];
      if (!p.active) { p.active = true; return p; }
    }
    partIdx = partIdx + 1 >= parts.length ? 0 : partIdx + 1;
    const p = parts[partIdx]; p.active = true; return p;
  }
  function clearPool(pool) { for (const o of pool) o.active = false; }

  function explode(x, y, colors, n, spd, ring) {
    for (let i = 0; i < n; i++) {
      const p = getPart();
      const a = Math.random() * TAU, v = spd * (0.2 + Math.random() * 0.8);
      p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
      p.max = p.life = 0.35 + Math.random() * 0.6;
      p.c = colors[i % colors.length];
      p.s = Math.random() < 0.35 ? 2 : 1;
      p.drag = 2.4;
    }
    if (ring) addRing(x, y, colors[0], spd * 0.9, 0.45);
  }
  function sparks(x, y, c, n) {
    for (let i = 0; i < n; i++) {
      const p = getPart();
      const a = Math.random() * TAU, v = rand(30, 90);
      p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
      p.max = p.life = rand(0.15, 0.3); p.c = c; p.s = 1; p.drag = 4;
    }
  }
  function addRing(x, y, c, vr, life) {
    const r = getFree(rings);
    if (!r) return;
    r.x = x; r.y = y; r.r = 2; r.vr = vr; r.life = r.max = life; r.c = c;
  }
  function popup(x, y, text, c) {
    const p = getFree(popups) || popups[0];
    p.active = true;
    const hw = Font.width(text) / 2 + 2;
    p.x = clamp(x, hw, W - hw); p.y = y; p.text = text; p.c = c; p.life = 1.0;
  }

  // ================================================================
  //  Entry paths (Catmull-Rom splines, pre-sampled)
  // ================================================================
  const PATH_DEFS = [
    [[150, -10], [150, 40], [140, 100], [110, 150], [70, 170], [40, 150], [40, 110], [70, 90], [110, 100]],
    [[-10, 250], [40, 235], [90, 210], [120, 170], [115, 120], [85, 95], [55, 110], [60, 150], [90, 160]],
    [[-10, 30], [40, 50], [100, 90], [150, 140], [170, 190], [140, 225], [100, 210], [95, 170], [110, 130]],
    [[100, -10], [100, 60], [80, 140], [50, 210], [60, 255], [100, 262], [130, 230], [125, 180], [110, 130]],
    [[60, -10], [60, 40], [150, 80], [70, 120], [160, 160], [110, 200], [90, 170], [100, 130]],
  ];
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = i => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
      (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3);
    return [f(0), f(1)];
  }
  function buildPath(pts) {
    const P = [pts[0]].concat(pts, [pts[pts.length - 1]]);
    const xs = [], ys = [];
    for (let i = 1; i < P.length - 2; i++) {
      for (let j = 0; j < 12; j++) {
        const q = catmull(P[i - 1], P[i], P[i + 1], P[i + 2], j / 12);
        xs.push(q[0]); ys.push(q[1]);
      }
    }
    const l = pts[pts.length - 1];
    xs.push(l[0]); ys.push(l[1]);
    const ls = [0];
    for (let i = 1; i < xs.length; i++) ls.push(ls[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    return { xs, ys, ls, total: ls[ls.length - 1] };
  }
  const PATHS = PATH_DEFS.map(buildPath);

  function samplePath(P, e) {
    const ls = P.ls;
    while (e.pI < ls.length - 2 && ls[e.pI + 1] < e.pS) e.pI++;
    const i = e.pI;
    const seg = (ls[i + 1] - ls[i]) || 1;
    const f = clamp((e.pS - ls[i]) / seg, 0, 1);
    let x = P.xs[i] + (P.xs[i + 1] - P.xs[i]) * f;
    const y = P.ys[i] + (P.ys[i + 1] - P.ys[i]) * f;
    let a = Math.atan2(P.ys[i + 1] - P.ys[i], P.xs[i + 1] - P.xs[i]);
    if (e.mirror) { x = W - x; a = Math.PI - a; }
    e.x = x - Math.sin(a) * e.laneOff;
    e.y = y + Math.cos(a) * e.laneOff;
    e.heading = a;
  }

  // ================================================================
  //  Enemy types & stage design
  // ================================================================
  const TYPES = {
    grunt: { pts: 100, hp: 1, rx: 6, ry: 5, colors: ['#39ff14', '#ffe600', '#2f6bff', '#ffffff'], pop: '#39ff14' },
    dart: { pts: 200, hp: 1, rx: 6, ry: 5, colors: ['#ff2a3d', '#ffe600', '#ff8c00', '#ffffff'], pop: '#ff8c00' },
    weaver: { pts: 200, hp: 1, rx: 7, ry: 4, colors: ['#b84dff', '#ff3df0', '#ffe600', '#ffffff'], pop: '#ff3df0' },
    commander: { pts: 500, hp: 2, rx: 7, ry: 6, colors: ['#00e5ff', '#2f6bff', '#ffffff', '#ffe600'], pop: '#00e5ff' },
  };
  const ROW_COLS = [[3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]];

  function difficulty(n) {
    const k = ((n - 1) % 5) + 1, loop = Math.floor((n - 1) / 5);
    return {
      speed: 1 + Math.min(0.9, (n - 1) * 0.07) + (k >= 2 ? 0.1 : 0),
      diveInterval: Math.max(0.5, 2.5 - (n - 1) * 0.14 - (k >= 3 ? 0.35 : 0)),
      maxDivers: Math.min(8, 2 + Math.floor(n / 2) + (k >= 4 ? 1 : 0)),
      shots: (k >= 3 ? 2 : 1) + loop,
      bulletSpeed: 105 + Math.min(85, (n - 1) * 6),
      formFire: k >= 3 ? 0.3 + (n - 3) * 0.07 : 0,
      entryFire: n >= 2 ? Math.min(0.5, 0.12 + n * 0.03) : 0,
    };
  }

  function composition(n) {
    const k = ((n - 1) % 5) + 1, loop = n > 5;
    switch (k) {
      case 1: return loop ? { 0: 'commander', 1: 'dart', 2: 'grunt', 3: 'grunt', 4: 'grunt' } : { 2: 'grunt', 3: 'grunt', 4: 'grunt' };
      case 2: return loop ? { 0: 'commander', 1: 'dart', 2: 'weaver', 3: 'grunt', 4: 'grunt' } : { 1: 'dart', 2: 'grunt', 3: 'grunt', 4: 'grunt' };
      case 3: return loop ? { 0: 'commander', 1: 'dart', 2: 'weaver', 3: 'weaver', 4: 'grunt' } : { 1: 'dart', 2: 'weaver', 3: 'grunt', 4: 'grunt' };
      case 4: return { 0: 'commander', 1: 'dart', 2: 'weaver', 3: 'grunt', 4: 'grunt' };
      default: return { 2: 'weaver', 3: 'dart', 4: 'grunt' };
    }
  }
  const PATH_SEQ = { 1: [0, 1, 0, 1], 2: [2, 0, 3, 1], 3: [4, 2, 0, 3], 4: [3, 4, 2, 1, 0], 5: [1, 2, 0] };

  function makeEnemy(type, row, col) {
    return {
      active: true, type, row, col, x: -99, y: -99, heading: HALF_PI, speed: 0, state: 'wait',
      delay: 0, pathId: 0, mirror: false, pS: 0, pI: 0, laneOff: 0, groupId: -1, hp: TYPES[type].hp,
      flash: 0, t: 0, phase: '', side: 1, loopAcc: 0, targetX: 0, shots: 0, nextShot: 0,
      leader: null, offX: 0, offY: 0, noSlot: false, willFire: false, fireAt: 0, sx: 0, sy: 0,
    };
  }

  function buildStage(n) {
    const k = ((n - 1) % 5) + 1;
    const comp = composition(n);
    const rows = Object.keys(comp).map(Number).sort((a, b) => a - b);
    const lists = [];
    const rowSlots = r => ROW_COLS[r].map(c => ({ row: r, col: c, type: comp[r] }));
    for (const r of rows) {
      if (r === 1 && comp[0] !== undefined) continue;
      let s = rowSlots(r);
      if (r === 0 && comp[1] !== undefined) s = s.concat(rowSlots(1));
      lists.push(s);
    }
    const seq = PATH_SEQ[k];
    const simultaneous = k >= 2 || n > 5;
    const lanes = k >= 4;
    let t0 = k === 5 ? 5.2 : 1.8;
    const spacing = 1 / Math.min(1.5, G.diff.speed);
    lists.forEach((slots, ci) => {
      const pid = seq[ci % seq.length];
      const halves = [slots.filter(o => o.col < 5), slots.filter(o => o.col >= 5)];
      halves.forEach((half, si) => {
        if (!half.length) return;
        const gid = G.groups.length;
        G.groups.push({ total: half.length, killed: 0, failed: false, done: false });
        const start = t0 + (simultaneous ? 0 : si * 2.2 * spacing);
        half.forEach((sl, j) => {
          const e = makeEnemy(sl.type, sl.row, sl.col);
          e.pathId = pid;
          e.mirror = si === 1;
          e.groupId = gid;
          if (lanes) { e.laneOff = j % 2 ? 6 : -6; e.delay = start + Math.floor(j / 2) * 0.17 * spacing; }
          else e.delay = start + j * 0.14 * spacing;
          G.enemies.push(e);
        });
      });
      t0 += (simultaneous ? 2.7 : 5.0) * spacing;
    });
  }

  // ================================================================
  //  Game state
  // ================================================================
  const G = {
    state: 'title', paused: false, t: 0, stateT: 0, stageT: 0,
    score: 0, hi: loadHi(), hiAtStart: 0, lives: 3, stage: 1, k: 1, isBoss: false,
    credits: 0, nextExtend: 20000, diff: difficulty(1),
    enemies: [], groups: [], boss: null, entryDone: false,
    diveTimer: 0, formFireT: 0, banner: null, musicT: 0,
    shake: 0, flash: 0, actions: [], menuIdx: 0, startPending: 0,
    stageDeaths: 0, shots: 0, hits: 0, perfectDone: false, pendingBonus: null,
    newRecord: false, readyT: 0, neon: 1, neonT: 0,
    form: { t: 0, bt: 0, offX: 0, spread: 1, baseY: 40 },
  };
  const player = { x: W / 2, y: PLAYER_Y, vx: 0, alive: false, inv: 0, cool: 0 };

  function slotX(e) { const F = G.form; return W / 2 + F.offX + (e.col - 4.5) * 16 * F.spread; }
  function slotY(e) { const F = G.form; return F.baseY + e.row * 15 * (1 + (F.spread - 1) * 0.8); }

  function addScore(v) {
    G.score += v;
    if (G.score > G.hi) G.hi = G.score;
    if (G.score >= G.nextExtend) {
      G.nextExtend += G.nextExtend === 20000 ? 50000 : 70000;
      if (G.lives < 7) {
        G.lives++;
        popup(player.x, PLAYER_Y - 20, '1UP', '#39ff14');
        Sound.play('extend');
      }
    }
  }

  // ================================================================
  //  Flow: title -> intro -> stages -> game over
  // ================================================================
  function resetWorld() {
    clearPool(pBullets); clearPool(eBullets); clearPool(parts); clearPool(rings); clearPool(popups);
    G.enemies = []; G.groups = []; G.boss = null; G.banner = null; G.pendingBonus = null;
    G.shake = 0; G.flash = 0;
  }

  function startGame() {
    G.credits = Math.max(0, G.credits - 1);
    resetWorld();
    G.score = 0; G.lives = 3; G.stage = 1; G.nextExtend = 20000; G.paused = false;
    G.hiAtStart = loadHi(); G.newRecord = false;
    player.x = W / 2; player.vx = 0; player.alive = false; player.inv = 0;
    G.state = 'intro'; G.stateT = 0;
    Sound.stopSong();
    Sound.play('gameStart');
    updateButtons();
  }

  function beginStage(n, first) {
    G.stage = n;
    G.k = ((n - 1) % 5) + 1;
    G.isBoss = G.k === 5;
    G.diff = difficulty(n);
    clearPool(pBullets); clearPool(eBullets);
    G.enemies = []; G.groups = []; G.pendingBonus = null;
    G.form.t = 0; G.form.bt = 0; G.form.offX = 0; G.form.spread = 1;
    G.form.baseY = G.isBoss ? 72 : 40;
    buildStage(n);
    G.boss = G.isBoss ? makeBoss(n) : null;
    G.entryDone = false; G.stageT = 0;
    G.diveTimer = 2.5; G.formFireT = 3;
    G.stageDeaths = 0; G.shots = 0; G.hits = 0; G.perfectDone = false;
    G.state = 'playing'; G.stateT = 0;
    G.banner = { text: 'STAGE ' + n, sub: G.isBoss ? 'BOSS STAGE' : '', t: 2.4 };
    if (!first) Sound.play('stageStart');
    G.musicT = G.isBoss ? 0 : (first ? 0.3 : 1.2);
    player.alive = true; player.x = clamp(player.x, 9, W - 9); player.inv = first ? 1.5 : 0;
    updateButtons();
  }

  function startStageMusic() {
    const b = G.boss;
    if (G.isBoss && b && b.active) {
      if (b.state === 'fight' || b.state === 'dying') Sound.playSong('boss', 168 + Math.min(20, (b.lvl - 1) * 6));
    } else {
      Sound.playSong('main', 146 + Math.min(10, G.stage - 1) * 3);
    }
  }

  function gameOver() {
    G.state = 'gameover'; G.stateT = 0; G.menuIdx = 0;
    G.paused = false;
    Sound.stopSong();
    Sound.play('gameOver');
    G.newRecord = G.score > G.hiAtStart;
    saveHi();
    updateButtons();
  }

  function toTitle() {
    G.paused = false;
    Sound.stopSong();
    saveHi();
    resetWorld();
    player.alive = false;
    G.state = 'title'; G.stateT = 0; G.startPending = 0;
    updateButtons();
  }

  function restartGame() {
    G.paused = false;
    Sound.stopSong();
    saveHi();
    startGame();
  }

  function isActiveGame() { return G.state === 'intro' || G.state === 'playing' || G.state === 'dying' || G.state === 'clear'; }

  function pauseGame() {
    if (!isActiveGame() || G.paused) return;
    G.paused = true; G.menuIdx = 0;
    keys.left = keys.right = keys.fire = false;
    touch.active = false;
    Sound.pauseMusic();
    Sound.play('pause');
    updateButtons();
  }
  function resumeGame() {
    if (!G.paused) return;
    G.paused = false;
    Sound.resumeMusic();
    Sound.play('unpause');
    updateButtons();
  }

  const PAUSE_MENU = [
    { label: 'RESUME', y: 168, fn: resumeGame },
    { label: 'RESTART', y: 192, fn: restartGame },
    { label: 'MAIN MENU', y: 216, fn: toTitle },
  ];
  const OVER_MENU = [
    { label: 'PLAY AGAIN', y: 232, fn: restartGame },
    { label: 'MAIN MENU', y: 256, fn: toTitle },
  ];

  // ================================================================
  //  Player
  // ================================================================
  function updatePlayer(dt) {
    if (!player.alive) return;
    let dir = 0;
    if (keys.left || vbtn.left) dir -= 1;
    if (keys.right || vbtn.right) dir += 1;
    let target = dir * 135;
    if (touch.active && dir === 0) {
      const dx = touch.x - player.x;
      target = Math.abs(dx) < 1 ? 0 : clamp(dx * 10, -175, 175);
    }
    player.vx += (target - player.vx) * Math.min(1, dt * 16);
    player.x += player.vx * dt;
    if (player.x < 9) { player.x = 9; player.vx = 0; }
    if (player.x > W - 9) { player.x = W - 9; player.vx = 0; }
    if (player.inv > 0) player.inv -= dt;
    player.cool -= dt;
    const firing = keys.fire || vbtn.fire || touch.active;
    if (firing && player.cool <= 0 && (G.state === 'playing')) {
      let n = 0;
      for (const b of pBullets) if (b.active) n++;
      if (n < 4) {
        const b = getFree(pBullets);
        if (b) {
          b.x = player.x; b.y = PLAYER_Y - 7;
          player.cool = 0.14;
          G.shots++;
          Sound.play('shoot');
          const p = getPart();
          p.x = player.x; p.y = PLAYER_Y - 8; p.vx = 0; p.vy = -20; p.max = p.life = 0.08; p.c = '#ffffff'; p.s = 2; p.drag = 0;
        }
      }
    }
  }

  function killPlayer() {
    if (!player.alive) return;
    player.alive = false;
    G.lives--;
    G.stageDeaths++;
    explode(player.x, PLAYER_Y, ['#00e5ff', '#ffffff', '#ff2a3d', '#ffe600', '#2f6bff'], 70, 130, true);
    addRing(player.x, PLAYER_Y, '#ffffff', 160, 0.6);
    Sound.play('playerHit');
    Sound.play('explode');
    Sound.stopSong();
    G.shake = 6; G.flash = 0.5;
    clearPool(pBullets);
    G.state = 'dying'; G.stateT = 0;
    keys.fire = false;
  }

  // ================================================================
  //  Enemies
  // ================================================================
  function enemyShot(x, y, a, spd) {
    const b = getFree(eBullets);
    if (!b) return;
    b.x = x; b.y = y; b.vx = Math.cos(a) * spd; b.vy = Math.sin(a) * spd;
  }
  function fireAimed(src, count) {
    count = count || 1;
    let a = Math.atan2(PLAYER_Y - src.y, player.x - src.x);
    a = clamp(a, HALF_PI - 0.75, HALF_PI + 0.75);
    for (let i = 0; i < count; i++) enemyShot(src.x, src.y + 4, a + (i - (count - 1) / 2) * 0.22, G.diff.bulletSpeed);
    Sound.play('eshot');
  }

  function startDive(e, withEscorts) {
    const D = G.diff;
    e.state = 'dive'; e.phase = 'loop'; e.heading = -HALF_PI;
    e.side = e.x < W / 2 ? -1 : 1; e.loopAcc = 0; e.t = 0;
    e.speed = (e.type === 'dart' ? 110 : 95) * D.speed;
    e.shots = D.shots + (e.type === 'commander' ? 1 : 0);
    e.nextShot = rand(0.5, 1.0);
    e.targetX = player.x;
    Sound.play('dive');
    if (withEscorts && e.type === 'commander') {
      const cands = G.enemies.filter(o => o.active && o.state === 'formation' && (o.row === 1 || o.row === 2) && Math.abs(o.col - e.col) <= 2);
      cands.sort((a, b) => Math.abs(a.col - e.col) - Math.abs(b.col - e.col));
      const offs = [-13, 13];
      for (let i = 0; i < Math.min(2, cands.length); i++) {
        const o = cands[i];
        o.state = 'escort'; o.leader = e; o.offX = offs[i]; o.offY = 9; o.t = 0;
      }
    }
  }

  function updateEscort(e) {
    const L = e.leader;
    if (!L || !L.active || L.state !== 'dive') {
      e.state = 'dive'; e.phase = 'attack'; e.leader = null;
      e.targetX = player.x; e.speed = 100 * G.diff.speed;
      e.shots = 1; e.nextShot = e.t + rand(0.2, 0.6);
      return;
    }
    const fx = Math.cos(L.heading), fy = Math.sin(L.heading);
    e.x = L.x - fy * e.offX - fx * e.offY;
    e.y = L.y + fx * e.offX - fy * e.offY;
    e.heading = L.heading;
  }

  function updateDive(e, dt) {
    const D = G.diff;
    if (e.phase === 'loop') {
      const tr = 3.0;
      e.heading += e.side * tr * dt;
      e.loopAcc += tr * dt;
      if (e.loopAcc >= Math.PI) {
        e.phase = 'attack';
        e.targetX = clamp(player.x + rand(-24, 24), 10, W - 10);
      }
    } else {
      let turn = 1.6;
      const tx = (e.type === 'dart' && e.y < PLAYER_Y - 50) ? player.x : e.targetX;
      let desired = Math.atan2(H + 40 - e.y, tx - e.x);
      if (e.type === 'weaver') { desired += Math.sin(e.t * 5.5) * 1.1; turn = 4.2; }
      else if (e.type === 'dart') { e.speed = Math.min(e.speed + 170 * dt, 190 * D.speed); turn = 2.6; }
      else if (e.type === 'commander') turn = 1.9;
      e.heading = turnToward(e.heading, desired, turn * dt);
      if (e.shots > 0 && e.t >= e.nextShot && e.y > 50 && e.y < PLAYER_Y - 60 && player.alive) {
        e.shots--;
        e.nextShot = e.t + rand(0.22, 0.45);
        fireAimed(e, e.type === 'commander' ? 3 : 1);
      }
    }
    e.x += Math.cos(e.heading) * e.speed * dt;
    e.y += Math.sin(e.heading) * e.speed * dt;
    if (e.y > H + 14 || e.x < -30 || e.x > W + 30 || e.y < -40) {
      if (e.noSlot) { e.active = false; return; }
      e.state = 'return'; e.x = e.sx; e.y = -14; e.heading = HALF_PI;
    }
  }

  function homeToSlot(e, dt) {
    const dx = e.sx - e.x, dy = e.sy - e.y;
    const d = Math.hypot(dx, dy);
    const sp = (e.state === 'return' ? 100 : 125) * G.diff.speed;
    if (d <= sp * dt + 0.5) {
      e.state = 'formation'; e.x = e.sx; e.y = e.sy; e.heading = HALF_PI;
      return;
    }
    e.heading = turnToward(e.heading, d < 14 ? HALF_PI : Math.atan2(dy, dx), 7 * dt);
    e.x += dx / d * sp * dt;
    e.y += dy / d * sp * dt;
  }

  function updateFormation(dt) {
    const F = G.form;
    F.t += dt;
    if (!G.entryDone) {
      F.offX = Math.sin(F.t * 0.9) * 12;
      F.spread = 1;
    } else {
      F.bt += dt;
      F.offX *= 1 - Math.min(1, dt * 1.5);
      F.spread = 1 + 0.1 * (0.5 - 0.5 * Math.cos(F.bt * 1.6));
    }
  }

  function updateEnemies(dt) {
    const D = G.diff;
    let entering = false;
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.active) continue;
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      e.sx = slotX(e); e.sy = slotY(e);
      switch (e.state) {
        case 'wait':
          entering = true;
          e.delay -= dt;
          if (e.delay <= 0) {
            e.state = 'path'; e.pS = 0; e.pI = 0; e.t = 0;
            e.willFire = Math.random() < D.entryFire; e.fireAt = rand(0.6, 1.6);
            samplePath(PATHS[e.pathId], e);
          }
          break;
        case 'path': {
          entering = true;
          const P = PATHS[e.pathId];
          e.pS += 125 * D.speed * dt;
          if (e.pS >= P.total) {
            e.state = 'toSlot';
            const g = G.groups[e.groupId];
            if (g) g.failed = true;
          } else samplePath(P, e);
          if (e.willFire && e.t > e.fireAt && e.y > 20 && e.y < PLAYER_Y - 70 && player.alive) {
            e.willFire = false;
            fireAimed(e, 1);
          }
          break;
        }
        case 'toSlot': entering = true; homeToSlot(e, dt); break;
        case 'return': homeToSlot(e, dt); break;
        case 'formation': e.x = e.sx; e.y = e.sy; e.heading = HALF_PI; break;
        case 'dive': updateDive(e, dt); break;
        case 'escort': updateEscort(e); break;
      }
    }
    if (!entering && !G.entryDone) G.entryDone = true;
  }

  function countActive() {
    let n = 0;
    for (const e of G.enemies) if (e.active) n++;
    return n;
  }

  function updateDiveAI(dt) {
    if (!player.alive || G.state !== 'playing') return;
    if (!G.entryDone && G.stageT < 14) return;
    G.diveTimer -= dt;
    if (G.diveTimer > 0) return;
    const D = G.diff;
    const alive = countActive();
    G.diveTimer = D.diveInterval * rand(0.7, 1.2) * (alive <= 6 ? 0.5 : 1);
    let diving = 0;
    const cands = [];
    for (const e of G.enemies) {
      if (!e.active) continue;
      if (e.state === 'dive' || e.state === 'escort') diving++;
      else if (e.state === 'formation') cands.push(e);
    }
    if (diving >= D.maxDivers || !cands.length) return;
    const cmd = cands.filter(o => o.type === 'commander');
    const e = (cmd.length && Math.random() < 0.3) ? pick(cmd) : pick(cands);
    startDive(e, true);
  }

  function updateFormationFire(dt) {
    const D = G.diff;
    if (D.formFire <= 0 || !player.alive || G.state !== 'playing' || !G.entryDone) return;
    G.formFireT -= dt;
    if (G.formFireT > 0) return;
    G.formFireT = rand(0.6, 1.4) / D.formFire;
    const cands = G.enemies.filter(e => e.active && e.state === 'formation' && Math.abs(e.x - player.x) < 60);
    if (cands.length) fireAimed(pick(cands), 1);
  }

  function hitEnemy(e) {
    e.hp--;
    G.hits++;
    if (e.hp > 0) {
      e.flash = 0.12;
      Sound.play('armor');
      sparks(e.x, e.y, '#ffffff', 8);
      return;
    }
    killEnemy(e);
  }

  function killEnemy(e) {
    const T = TYPES[e.type];
    e.active = false;
    addScore(T.pts);
    popup(e.x, e.y - 8, String(T.pts), T.pop);
    explode(e.x, e.y, T.colors, 24, 95, true);
    Sound.play('hit');
    if (e.type === 'commander') { Sound.play('explode'); G.shake = Math.max(G.shake, 2.5); }
    if (e.groupId >= 0) {
      const g = G.groups[e.groupId];
      if (g) {
        if (e.state === 'path') {
          g.killed++;
          if (!g.failed && !g.done && g.killed >= g.total) {
            g.done = true;
            const bonus = 1000;
            addScore(bonus);
            popup(e.x, e.y - 18, 'BONUS ' + bonus, '#ffe600');
            Sound.play('bonus');
          }
        } else g.failed = true;
      }
    }
  }

  // ================================================================
  //  Boss
  // ================================================================
  function makeBoss(n) {
    const lvl = Math.ceil(n / 5);
    const hp = 50 + lvl * 25;
    return {
      active: true, state: 'hidden', st: 0, t: 0, x: W / 2, y: -40, hp, maxHp: hp, lvl,
      flash: 0, atkT: 2.0, atkIdx: 0, burst: 0, burstT: 0, burstSide: 1,
      spiral: 0, spiralT: 0, spiralA: 0, phase2: false, dip: 0, dipT: 6, dyingT: 0, boomT: 0,
    };
  }

  function bossAttack(b) {
    const list = b.phase2 ? ['fan', 'burst', 'summon', 'spiral', 'fan', 'burst'] : ['fan', 'burst', 'spiral'];
    const atk = list[b.atkIdx++ % list.length];
    const bs = G.diff.bulletSpeed;
    switch (atk) {
      case 'fan': {
        const n = b.phase2 ? 9 : 7;
        for (let i = 0; i < n; i++) enemyShot(b.x, b.y + 12, HALF_PI + (i / (n - 1) - 0.5) * 1.8, bs * 0.85);
        Sound.play('bossShot');
        break;
      }
      case 'burst': b.burst = b.phase2 ? 9 : 6; b.burstT = 0; break;
      case 'spiral': b.spiral = b.phase2 ? 36 : 24; b.spiralT = 0; b.spiralA = rand(0, TAU); break;
      case 'summon':
        for (const s of [-1, 1]) {
          const e = makeEnemy('dart', 0, 0);
          e.x = b.x + s * 20; e.y = b.y + 10; e.noSlot = true; e.groupId = -1;
          e.state = 'dive'; e.phase = 'attack'; e.heading = HALF_PI + s * 0.4;
          e.speed = 120 * G.diff.speed; e.targetX = player.x + s * 20; e.shots = 1; e.nextShot = 0.4;
          G.enemies.push(e);
        }
        Sound.play('dive');
        break;
    }
  }

  function bossDie(b) {
    b.state = 'dying'; b.dyingT = 0; b.boomT = 0;
    for (const eb of eBullets) if (eb.active) { sparks(eb.x, eb.y, '#ff2a3d', 2); eb.active = false; }
    Sound.stopSong();
    Sound.play('explode');
    G.shake = 4;
  }

  function updateBoss(dt) {
    const b = G.boss;
    if (!b || !b.active) return;
    b.st += dt;
    if (b.flash > 0) b.flash -= dt;
    switch (b.state) {
      case 'hidden':
        if (G.stageT > 2.3) { b.state = 'warning'; b.st = 0; Sound.play('warning'); }
        break;
      case 'warning':
        if (b.st > 2.4) { b.state = 'enter'; b.st = 0; Sound.play('bossRoar'); G.shake = 3; }
        break;
      case 'enter': {
        const k = Math.min(1, b.st / 2.2);
        const ease = 1 - Math.pow(1 - k, 3);
        b.x = W / 2; b.y = -40 + 102 * ease;
        if (k >= 1) { b.state = 'fight'; b.st = 0; b.t = 0; if (player.alive) startStageMusic(); }
        break;
      }
      case 'fight': {
        b.t += dt;
        const sm = b.phase2 ? 1.5 : 1;
        let dipY = 0;
        if (b.phase2) {
          b.dipT -= dt;
          if (b.dipT <= 0 && b.dip <= 0) { b.dip = 0.001; b.dipT = 7; }
          if (b.dip > 0) {
            b.dip += dt;
            const k = b.dip / 1.8;
            if (k >= 1) b.dip = 0; else dipY = Math.sin(k * Math.PI) * 95;
          }
        }
        b.x = W / 2 + Math.sin(b.t * 0.55 * sm) * 72;
        b.y = 62 + Math.sin(b.t * 1.1 * sm) * 10 + dipY;
        if (player.alive && G.state === 'playing') {
          b.atkT -= dt;
          if (b.atkT <= 0) { bossAttack(b); b.atkT = (b.phase2 ? 1.7 : 2.5) / Math.min(1.6, G.diff.speed); }
        }
        if (b.burst > 0) {
          b.burstT -= dt;
          if (b.burstT <= 0) {
            b.burstT = 0.1; b.burst--; b.burstSide = -b.burstSide;
            const sx = b.x + b.burstSide * 18, sy = b.y + 10;
            const a = clamp(Math.atan2(PLAYER_Y - sy, player.x - sx), HALF_PI - 0.8, HALF_PI + 0.8);
            enemyShot(sx, sy, a, G.diff.bulletSpeed * 1.1);
            Sound.play('eshot');
          }
        }
        if (b.spiral > 0) {
          b.spiralT -= dt;
          if (b.spiralT <= 0) {
            b.spiralT = 0.055; b.spiral--; b.spiralA += 0.42;
            enemyShot(b.x, b.y + 6, b.spiralA, G.diff.bulletSpeed * 0.75);
            enemyShot(b.x, b.y + 6, b.spiralA + Math.PI, G.diff.bulletSpeed * 0.75);
            if (b.spiral % 3 === 0) Sound.play('bossShot');
          }
        }
        break;
      }
      case 'dying': {
        b.dyingT += dt;
        b.boomT -= dt;
        if (b.boomT <= 0) {
          b.boomT = 0.08;
          const x = b.x + rand(-28, 28), y = b.y + rand(-14, 14);
          explode(x, y, ['#ff2a3d', '#ffe600', '#ff8c00', '#ffffff', '#b84dff'], 14, 75, Math.random() < 0.4);
          if (Math.random() < 0.5) Sound.play('hit');
          G.shake = Math.max(G.shake, 3);
        }
        if (b.dyingT >= 2.2) {
          explode(b.x, b.y, ['#ffffff', '#ffe600', '#ff2a3d', '#ff8c00', '#ff3df0', '#00e5ff'], 160, 190, true);
          addRing(b.x, b.y, '#ffe600', 220, 0.7);
          addRing(b.x, b.y, '#ff2a3d', 140, 0.9);
          G.flash = 0.9; G.shake = 9;
          Sound.play('bossDown');
          addScore(1000);
          popup(b.x, b.y, '1000', '#ffffff');
          G.pendingBonus = { t: 1.2, v: 2000 * b.lvl, x: b.x, y: b.y + 14 };
          b.active = false;
          G.banner = { text: 'BOSS DESTROYED!', sub: '', t: 2.6 };
        }
        break;
      }
    }
  }

  // ================================================================
  //  Bullets & collisions
  // ================================================================
  function updatePlayerBullets(dt) {
    const b0 = G.boss;
    for (const b of pBullets) {
      if (!b.active) continue;
      b.y -= 340 * dt;
      if (b.y < -8) { b.active = false; continue; }
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (!e.active || e.state === 'wait') continue;
        const T = TYPES[e.type];
        if (Math.abs(b.x - e.x) < T.rx + 1 && Math.abs(b.y - e.y) < T.ry + 3) {
          b.active = false;
          hitEnemy(e);
          break;
        }
      }
      if (!b.active || !b0 || !b0.active) continue;
      if ((b0.state === 'fight' || b0.state === 'enter') && Math.abs(b.x - b0.x) < 28 && Math.abs(b.y - b0.y) < 15) {
        b.active = false;
        if (b0.state === 'enter') { sparks(b.x, b.y, '#888888', 4); continue; }
        b0.hp--; b0.flash = 0.05; G.hits++;
        sparks(b.x, b.y, '#ffe600', 6);
        Sound.play('bossHit');
        if (!b0.phase2 && b0.hp <= b0.maxHp / 2) {
          b0.phase2 = true; b0.atkT = 0.8;
          Sound.play('bossRoar');
          G.flash = 0.25; G.shake = 3;
          popup(b0.x, b0.y + 22, 'BOSS ANGRY!', '#ff2a3d');
        }
        if (b0.hp <= 0) bossDie(b0);
      }
    }
  }

  function updateEnemyBullets(dt) {
    for (const b of eBullets) {
      if (!b.active) continue;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y > H + 6 || b.y < -10 || b.x < -6 || b.x > W + 6) { b.active = false; continue; }
      if (player.alive && player.inv <= 0 && Math.abs(b.x - player.x) < 4 && Math.abs(b.y - PLAYER_Y) < 6) {
        b.active = false;
        killPlayer();
      }
    }
  }

  function checkBodyCollisions() {
    if (!player.alive || player.inv > 0) return;
    for (const e of G.enemies) {
      if (!e.active || e.state === 'wait' || e.state === 'formation') continue;
      if (Math.abs(e.x - player.x) < 9 && Math.abs(e.y - PLAYER_Y) < 8) {
        killEnemy(e);
        killPlayer();
        return;
      }
    }
    const b = G.boss;
    if (b && b.active && b.state === 'fight' && Math.abs(b.x - player.x) < 28 && Math.abs(b.y - PLAYER_Y) < 16) killPlayer();
  }

  function updateEffects(dt) {
    for (const p of parts) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = 1 - Math.min(1, p.drag * dt);
      p.vx *= k; p.vy *= k;
    }
    for (const r of rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) { r.active = false; continue; }
      r.r += r.vr * dt;
    }
    for (const p of popups) {
      if (!p.active) continue;
      p.life -= dt;
      p.y -= 14 * dt;
      if (p.life <= 0) p.active = false;
    }
  }

  // ================================================================
  //  Main update
  // ================================================================
  function processActions() {
    const acts = G.actions;
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      if (a === 'coin') {
        if (G.state === 'title') { G.credits = Math.min(9, G.credits + 1); Sound.play('coin'); }
        continue;
      }
      if (a === 'pause') {
        if (G.paused) resumeGame(); else pauseGame();
        continue;
      }
      if (G.paused) { menuNav(PAUSE_MENU, a); continue; }
      if (G.state === 'title' && a === 'confirm' && G.startPending <= 0) {
        if (G.credits === 0) { G.credits = 1; Sound.play('coin'); }
        else Sound.play('select');
        G.startPending = 0.75;
      } else if (G.state === 'gameover' && G.stateT > 1.0) {
        menuNav(OVER_MENU, a);
      }
    }
    acts.length = 0;
  }

  function menuNav(menu, a) {
    if (a === 'up') { G.menuIdx = (G.menuIdx + menu.length - 1) % menu.length; Sound.play('menu'); }
    else if (a === 'down') { G.menuIdx = (G.menuIdx + 1) % menu.length; Sound.play('menu'); }
    else if (a === 'confirm') { Sound.play('select'); menu[G.menuIdx].fn(); }
  }

  function update(dt) {
    G.t += dt;
    processActions();
    if (G.paused) return;
    G.stateT += dt;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 14);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 1.8);

    // neon flicker for the title
    G.neonT -= dt;
    if (G.neonT <= 0) { G.neon = Math.random() < 0.12 ? 0.35 : 1; G.neonT = G.neon < 1 ? 0.06 : rand(0.3, 1.6); }

    // star speed
    let targetMul = 1;
    if (G.state === 'intro') targetMul = G.stateT < 2.6 ? 9 : 1;
    else if (G.state === 'title' && G.startPending > 0) targetMul = 6;
    else if (G.boss && G.boss.active && (G.boss.state === 'warning' || G.boss.state === 'enter')) targetMul = 3;
    starMul += (targetMul - starMul) * Math.min(1, dt * 2.5);
    updateStars(dt);

    switch (G.state) {
      case 'title':
        if (G.startPending > 0) {
          G.startPending -= dt;
          if (G.startPending <= 0) startGame();
        }
        break;
      case 'intro':
        if (G.stateT > 2.0 && !player.alive) { player.alive = true; player.x = W / 2; }
        updatePlayer(dt);
        updateEffects(dt);
        if (G.stateT > 4.2) beginStage(1, true);
        break;
      case 'playing':
      case 'dying':
      case 'clear':
        gameUpdate(dt);
        break;
      case 'gameover':
        updateEffects(dt);
        updateEnemyBullets(dt);
        break;
    }
  }

  function gameUpdate(dt) {
    G.stageT += dt;
    if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
    if (G.musicT > 0 && G.state === 'playing') {
      G.musicT -= dt;
      if (G.musicT <= 0) startStageMusic();
    }
    if (G.readyT > 0) G.readyT -= dt;
    updateFormation(dt);
    updatePlayer(dt);
    updatePlayerBullets(dt);
    updateEnemies(dt);
    updateBoss(dt);
    updateDiveAI(dt);
    updateFormationFire(dt);
    updateEnemyBullets(dt);
    checkBodyCollisions();
    updateEffects(dt);

    if (G.pendingBonus) {
      G.pendingBonus.t -= dt;
      if (G.pendingBonus.t <= 0) {
        const pb = G.pendingBonus;
        G.pendingBonus = null;
        addScore(pb.v);
        popup(pb.x, pb.y, 'BOSS BONUS ' + pb.v, '#ffe600');
        Sound.play('bonus');
        if (countActive() > 0 && player.alive) startStageMusic();
      }
    }

    if (G.state === 'dying') {
      let diving = false;
      for (const e of G.enemies) if (e.active && (e.state === 'dive' || e.state === 'escort')) { diving = true; break; }
      if (G.stateT > 2.4 && (!diving || G.stateT > 6)) {
        if (G.lives <= 0) { gameOver(); return; }
        clearPool(eBullets);
        player.alive = true; player.x = W / 2; player.vx = 0; player.inv = 2.5;
        G.readyT = 1.4;
        G.state = 'playing'; G.stateT = 0;
        const b = G.boss;
        if (!(G.isBoss && b && b.active && b.state !== 'fight')) startStageMusic();
      }
    } else if (G.state === 'playing') {
      const bossAlive = G.boss && G.boss.active;
      if (G.stageT > 1 && !bossAlive && !G.pendingBonus && countActive() === 0) {
        G.state = 'clear'; G.stateT = 0; G.perfectDone = false;
        clearPool(eBullets);
        Sound.stopSong();
        Sound.play('stageClear');
        saveHi();
      }
    } else if (G.state === 'clear') {
      if (!G.perfectDone && G.stateT > 1.6) {
        G.perfectDone = true;
        if (G.stageDeaths === 0) {
          const v = 1000 * Math.min(G.stage, 5);
          addScore(v);
          Sound.play('bonus');
        }
      }
      if (G.stateT > 4.4) beginStage(G.stage + 1, false);
    }
  }

  // ================================================================
  //  Rendering
  // ================================================================
  function drawSprite(img, x, y, rot, s) {
    s = s || 1;
    const w = img.width * s, h = img.height * s;
    if (!rot) {
      ctx.drawImage(img, px(x - w / 2), px(y - h / 2), w, h);
    } else {
      ctx.save();
      ctx.translate(px(x), px(y));
      ctx.rotate(rot);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  function glowText(text, x, y, color, size, align, blur) {
    ctx.shadowColor = color;
    ctx.shadowBlur = (blur || 6) * SCALE;
    Font.draw(ctx, text, x, y, color, size, align);
    ctx.shadowBlur = 0;
    Font.draw(ctx, text, x, y, color, size, align);
  }

  function drawPlayer() {
    if (!player.alive) return;
    if (player.inv > 0 && Math.floor(G.t * 16) % 2 === 0) return;
    drawSprite(Sprites.get('player'), player.x, PLAYER_Y, 0, 1);
    // thruster flames
    const f = Math.floor(G.t * 20) % 3;
    ctx.fillStyle = f === 0 ? '#ffe600' : f === 1 ? '#ff8c00' : '#ff2a3d';
    const fx = px(player.x), fy = px(PLAYER_Y + 6);
    ctx.fillRect(fx - 0.5, fy, 1, 2 + f);
    ctx.fillRect(fx - 4.5, fy - 1, 1, 1 + (f % 2));
    ctx.fillRect(fx + 3.5, fy - 1, 1, 1 + (f % 2));
  }

  function drawEnemies() {
    const marchFrame = Math.floor(G.t * 2.8) % 2;
    for (const e of G.enemies) {
      if (!e.active || e.state === 'wait') continue;
      let frame = e.state === 'formation' ? marchFrame : Math.floor(e.t * 8) % 2;
      let variant = 'n';
      if (e.flash > 0) variant = 'w';
      else if (e.type === 'commander' && e.hp < TYPES.commander.hp) variant = 'a';
      let rot = 0;
      if (e.state !== 'formation') {
        rot = wrapAngle(e.heading - HALF_PI);
        rot = Math.round(rot / (Math.PI / 8)) * (Math.PI / 8);
      }
      drawSprite(Sprites.get(e.type, frame, variant), e.x, e.y, rot, 1);
    }
  }

  function drawBoss() {
    const b = G.boss;
    if (!b || !b.active || b.state === 'hidden' || b.state === 'warning') return;
    let variant = Math.floor(G.t * (b.phase2 ? 10 : 3)) % 2 ? 'a' : 'n';
    if (b.flash > 0 || (b.state === 'dying' && Math.floor(G.t * 20) % 2)) variant = 'w';
    let x = b.x, y = b.y;
    if (b.state === 'dying') { x += rand(-1.5, 1.5); y += rand(-1.5, 1.5); }
    // engine glow
    const f = Math.floor(G.t * 18) % 3;
    ctx.fillStyle = f ? '#ff8c00' : '#ffe600';
    ctx.fillRect(px(x - 15), px(y + 16), 2, 3 + f);
    ctx.fillRect(px(x + 13), px(y + 16), 2, 3 + f);
    ctx.fillStyle = '#ff2a3d';
    ctx.fillRect(px(x - 1), px(y + 14), 2, 2 + f);
    drawSprite(Sprites.get('boss', 0, variant), x, y, 0, 2);
  }

  function drawBullets() {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,230,0,0.45)';
    for (const b of pBullets) if (b.active) ctx.fillRect(px(b.x - 1), px(b.y - 3), 2, 6);
    ctx.fillStyle = '#ffffff';
    for (const b of pBullets) if (b.active) ctx.fillRect(px(b.x - 0.5), px(b.y - 3), 1, 6);
    const blink = Math.floor(G.t * 12) % 2;
    ctx.fillStyle = blink ? '#ff2a3d' : '#ff8c00';
    for (const b of eBullets) if (b.active) ctx.fillRect(px(b.x - 1), px(b.y - 2), 2, 4);
    ctx.fillStyle = '#ffffff';
    for (const b of eBullets) if (b.active) ctx.fillRect(px(b.x - 0.5), px(b.y - 1), 1, 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawEffects() {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (!p.active) continue;
      const k = p.life / p.max;
      ctx.globalAlpha = k > 0.5 ? 1 : k * 2;
      ctx.fillStyle = p.c;
      ctx.fillRect(px(p.x), px(p.y), p.s, p.s);
    }
    ctx.lineWidth = 1;
    for (const r of rings) {
      if (!r.active) continue;
      ctx.globalAlpha = r.life / r.max;
      ctx.strokeStyle = r.c;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (const p of popups) {
      if (!p.active) continue;
      if (p.life < 0.25 && Math.floor(G.t * 20) % 2) continue;
      Font.draw(ctx, p.text, p.x, p.y, p.c, 1, 'center');
    }
  }

  function drawHUD() {
    const blink = Math.floor(G.t * 2.5) % 2 === 0;
    Font.draw(ctx, 'PLAYER 1', 4, 3, blink || !isActiveGame() ? '#ff2a3d' : '#7a0010', 1);
    Font.draw(ctx, String(G.score).padStart(2, '0'), 4, 12, '#ffffff', 1);
    Font.draw(ctx, 'HIGH SCORE', W / 2, 3, '#ff2a3d', 1, 'center');
    Font.draw(ctx, String(G.hi), W / 2, 12, '#ffffff', 1, 'center');
    Font.draw(ctx, 'STAGE', W - 4, 3, '#00e5ff', 1, 'right');
    Font.draw(ctx, String(G.stage), W - 4, 12, '#ffffff', 1, 'right');
    // lives
    const life = Sprites.get('life');
    const n = Math.min(G.lives, 7);
    for (let i = 0; i < n; i++) drawSprite(life, 8 + i * 10, H - 7, 0, 1);
    if (G.lives > 0) Font.draw(ctx, 'LIFE', 10 + n * 10, H - 10, '#7c7ca8', 1);
    // stage badges (one flag per stage, every 5th is a big one)
    let bx = W - 6;
    const s = G.stage;
    const big = Math.floor(s / 5), small = s % 5;
    for (let i = 0; i < small; i++) { ctx.fillStyle = '#ffe600'; ctx.fillRect(bx - 1, H - 11, 2, 7); ctx.fillStyle = '#ff2a3d'; ctx.fillRect(bx - 1, H - 11, 3, 3); bx -= 5; }
    for (let i = 0; i < Math.min(big, 6); i++) { ctx.fillStyle = '#00e5ff'; ctx.fillRect(bx - 3, H - 12, 5, 8); ctx.fillStyle = '#ffffff'; ctx.fillRect(bx - 2, H - 11, 3, 2); bx -= 8; }
  }

  function drawBossBar() {
    const b = G.boss;
    if (!b || !b.active || (b.state !== 'fight' && b.state !== 'enter' && b.state !== 'dying')) return;
    const r = Math.max(0, b.hp / b.maxHp);
    Font.draw(ctx, 'BOSS', 30, 23, '#ff2a3d', 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(56, 23, 156, 7);
    ctx.fillStyle = '#000000';
    ctx.fillRect(57, 24, 154, 5);
    const low = r < 0.25 && Math.floor(G.t * 8) % 2;
    ctx.fillStyle = low ? '#ffffff' : (r > 0.5 ? '#ffe600' : r > 0.25 ? '#ff8c00' : '#ff2a3d');
    ctx.fillRect(57, 24, Math.round(154 * r), 5);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 57 + 8; x < 57 + 154; x += 8) ctx.fillRect(x, 24, 1, 5);
  }

  function drawWarning() {
    const b = G.boss;
    if (!b || !b.active || b.state !== 'warning') return;
    const on = Math.floor(b.st * 3.5) % 2 === 0;
    ctx.fillStyle = on ? 'rgba(255,0,30,0.18)' : 'rgba(255,0,30,0.05)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ff2a3d';
    const off = (G.t * 60) % 16;
    for (let x = -16 + off; x < W; x += 16) {
      ctx.fillRect(x, 126, 8, 4);
      ctx.fillRect(W - x - 8, 178, 8, 4);
    }
    if (on) glowText('WARNING', W / 2, 140, '#ff2a3d', 4, 'center', 8);
    Font.draw(ctx, 'HUGE ENEMY APPROACHING', W / 2, 192, '#ffe600', 1, 'center');
  }

  function drawBanner() {
    if (G.state === 'intro') {
      if (G.stateT < 2.0) glowText('PLAYER 1', W / 2, 140, '#ff2a3d', 2, 'center');
      else {
        glowText('STAGE 1', W / 2, 140, '#00e5ff', 2, 'center');
        if (Math.floor(G.t * 3) % 2) Font.draw(ctx, 'GET READY!', W / 2, 165, '#ffe600', 1, 'center');
      }
      return;
    }
    if (G.banner && G.state === 'playing') {
      glowText(G.banner.text, W / 2, 140, G.banner.text.indexOf('BOSS') === 0 ? '#ffe600' : '#00e5ff', 2, 'center');
      if (G.banner.sub && Math.floor(G.t * 4) % 2) Font.draw(ctx, G.banner.sub, W / 2, 162, '#ff2a3d', 1, 'center');
    }
    if (G.readyT > 0 && G.state === 'playing') glowText('READY', W / 2, 180, '#ffe600', 2, 'center');
    if (G.state === 'clear') {
      glowText('STAGE ' + G.stage + ' CLEAR', W / 2, 112, '#39ff14', 2, 'center');
      const ratio = G.shots ? Math.round(G.hits / G.shots * 100) : 0;
      if (G.stateT > 0.5) {
        Font.draw(ctx, 'SHOTS FIRED', 50, 146, '#00e5ff', 1);
        Font.draw(ctx, String(G.shots), 190, 146, '#ffffff', 1, 'right');
        Font.draw(ctx, 'HITS', 50, 160, '#00e5ff', 1);
        Font.draw(ctx, String(G.hits), 190, 160, '#ffffff', 1, 'right');
        Font.draw(ctx, 'HIT RATIO', 50, 174, '#ffe600', 1);
        Font.draw(ctx, ratio + '%', 190, 174, '#ffe600', 1, 'right');
      }
      if (G.perfectDone && G.stageDeaths === 0) {
        if (Math.floor(G.t * 5) % 2) glowText('NO MISS BONUS', W / 2, 198, '#ff3df0', 1, 'center');
        Font.draw(ctx, String(1000 * Math.min(G.stage, 5)) + ' PTS', W / 2, 210, '#ffffff', 1, 'center');
      }
    }
  }

  function drawMenu(menu, yOff) {
    for (let i = 0; i < menu.length; i++) {
      const it = menu[i];
      const sel = i === G.menuIdx;
      const y = it.y + (yOff || 0);
      if (sel) {
        if (Math.floor(G.t * 4) % 2) Font.draw(ctx, '>', W / 2 - Font.width(it.label, 2) / 2 - 16, y, '#ffe600', 2);
        glowText(it.label, W / 2, y, '#ffe600', 2, 'center', 4);
      } else {
        Font.draw(ctx, it.label, W / 2, y, '#ffffff', 2, 'center');
      }
    }
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(0,0,8,0.72)';
    ctx.fillRect(0, 0, W, H);
    glowText('PAUSED', W / 2, 104, '#00e5ff', 3, 'center', 8);
    Font.draw(ctx, 'ESC TO RESUME', W / 2, 136, '#7c7ca8', 1, 'center');
    drawMenu(PAUSE_MENU);
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(0, 0, W, H);
    glowText('GAME OVER', W / 2, 74, '#ff2a3d', 3, 'center', 10);
    Font.draw(ctx, 'FINAL SCORE', W / 2, 120, '#00e5ff', 1, 'center');
    glowText(String(G.score), W / 2, 132, '#ffffff', 2, 'center', 4);
    Font.draw(ctx, 'HIGH SCORE', W / 2, 160, '#ff2a3d', 1, 'center');
    Font.draw(ctx, String(G.hi), W / 2, 172, '#ffffff', 2, 'center');
    Font.draw(ctx, 'STAGE REACHED ' + G.stage, W / 2, 194, '#7c7ca8', 1, 'center');
    if (G.newRecord && Math.floor(G.t * 4) % 2) glowText('NEW RECORD!', W / 2, 208, '#ffe600', 1, 'center');
    if (G.stateT > 1.0) drawMenu(OVER_MENU);
  }

  const TABLE = [
    { s: 'grunt', y: 150, t: '100 PTS', c: '#39ff14', name: 'ZIBBER' },
    { s: 'dart', y: 166, t: '200 PTS', c: '#ff8c00', name: 'STINGER' },
    { s: 'weaver', y: 182, t: '200 PTS', c: '#ff3df0', name: 'SAUCER' },
    { s: 'commander', y: 198, t: '500 PTS', c: '#00e5ff', name: 'WARLORD' },
  ];

  function drawTitle() {
    Font.draw(ctx, 'SCORE', 6, 3, '#ff2a3d', 1);
    Font.draw(ctx, String(G.score).padStart(2, '0'), 6, 12, '#ffffff', 1);
    Font.draw(ctx, 'HIGH SCORE', W / 2, 3, '#ff2a3d', 1, 'center');
    Font.draw(ctx, String(G.hi), W / 2, 12, '#ffffff', 1, 'center');

    // neon title
    const a = G.neon;
    ctx.globalAlpha = a;
    glowText('GALAXY', W / 2, 40, '#00e5ff', 4, 'center', 10);
    glowText('ATTACK', W / 2, 74, '#ff3df0', 4, 'center', 10);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffe600';
    for (let x = 34; x < W - 34; x += 4) if ((x + Math.floor(G.t * 20)) % 8 < 4) ctx.fillRect(x, 106, 2, 1);
    Font.draw(ctx, '- RETRO SPACE SHOOTER -', W / 2, 112, '#00e5ff', 1, 'center');

    Font.draw(ctx, '*SCORE ADVANCE TABLE*', W / 2, 132, '#ffe600', 1, 'center');
    const fr = Math.floor(G.t * 3) % 2;
    for (const r of TABLE) {
      drawSprite(Sprites.get(r.s, fr), 58, r.y + 3, 0, 1);
      Font.draw(ctx, r.name, 74, r.y, '#ffffff', 1);
      Font.draw(ctx, r.t, 196, r.y, r.c, 1, 'right');
    }
    drawSprite(Sprites.get('boss', 0, fr ? 'a' : 'n'), 55, 220, 0, 1);
    Font.draw(ctx, 'MOTHERSHIP', 74, 214, '#ffffff', 1);
    Font.draw(ctx, '1000 PTS', 196, 214, '#ff2a3d', 1, 'right');

    // coin / start
    const fast = G.startPending > 0;
    const blinkOn = Math.floor(G.t * (fast ? 10 : 2)) % 2 === 0;
    if (G.credits === 0) { if (blinkOn) glowText('INSERT COIN', W / 2, 238, '#ffe600', 1, 'center', 5); }
    else if (blinkOn) glowText('PUSH START', W / 2, 238, '#39ff14', 1, 'center', 5);

    // START GAME button
    const pulse = 0.6 + 0.4 * Math.sin(G.t * 5);
    const bw = 104, bh = 16, bx = (W - bw) / 2, by = 251;
    ctx.shadowColor = '#39ff14';
    ctx.shadowBlur = 6 * SCALE * pulse;
    ctx.strokeStyle = '#39ff14';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    ctx.shadowBlur = 0;
    if (fast && blinkOn) { ctx.fillStyle = 'rgba(57,255,20,0.35)'; ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2); }
    Font.draw(ctx, '> START GAME <', W / 2, by + 5, '#39ff14', 1, 'center');
    if (Math.floor(G.t * 2 + 1) % 2 === 0 || fast) Font.draw(ctx, 'PRESS SPACE TO START', W / 2, 276, '#ffffff', 1, 'center');

    Font.draw(ctx, '© 2026 PIXEL ARCADE', W / 2, 296, '#6a6a9a', 1, 'center');
    Font.draw(ctx, 'CREDIT ' + G.credits, W - 6, H - 10, '#ffffff', 1, 'right');
    Font.draw(ctx, 'C:COIN', 6, H - 10, '#4a4a7a', 1);
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let sx = 0, sy = 0;
    if (G.shake > 0 && !G.paused) { sx = rand(-1, 1) * G.shake; sy = rand(-1, 1) * G.shake; }
    ctx.setTransform(SCALE, 0, 0, SCALE, Math.round(sx * SCALE), Math.round(sy * SCALE));
    drawStars();

    if (G.state === 'title') {
      drawTitle();
    } else {
      drawEnemies();
      drawBoss();
      drawPlayer();
      drawBullets();
      drawEffects();
      drawWarning();
      drawBanner();
      drawBossBar();
      drawHUD();
      if (G.state === 'gameover') drawGameOver();
      if (G.paused) drawPause();
    }

    if (G.flash > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.8, G.flash).toFixed(3) + ')';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  // ================================================================
  //  Input
  // ================================================================
  const keys = { left: false, right: false, fire: false };
  const vbtn = { left: false, right: false, fire: false };
  const touch = { active: false, x: W / 2, id: -1 };
  function act(a) { if (G.actions.length < 16) G.actions.push(a); }

  const BLOCK = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Space: 1, Enter: 1 };
  window.addEventListener('keydown', e => {
    Sound.init();
    if (BLOCK[e.code]) e.preventDefault();
    const rep = e.repeat;
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': keys.left = true; break;
      case 'ArrowRight': case 'KeyD': keys.right = true; break;
      case 'Space': case 'KeyZ': keys.fire = true; if (!rep) act('confirm'); break;
      case 'Enter': if (!rep) act('confirm'); break;
      case 'ArrowUp': case 'KeyW': if (!rep) act('up'); break;
      case 'ArrowDown': case 'KeyS': if (!rep) act('down'); break;
      case 'Escape': case 'KeyP': if (!rep) act('pause'); break;
      case 'KeyC': if (!rep) act('coin'); break;
      case 'KeyM': if (!rep) toggleBgm(); break;
      case 'KeyN': if (!rep) toggleSfx(); break;
      case 'KeyF': if (!rep) toggleFullscreen(); break;
    }
  });
  window.addEventListener('keyup', e => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': keys.left = false; break;
      case 'ArrowRight': case 'KeyD': keys.right = false; break;
      case 'Space': case 'KeyZ': keys.fire = false; break;
    }
  });
  window.addEventListener('blur', () => { keys.left = keys.right = keys.fire = false; vbtn.left = vbtn.right = vbtn.fire = false; touch.active = false; });

  function toLogical(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }
  function menuClick(p, menu) {
    for (let i = 0; i < menu.length; i++) {
      const it = menu[i];
      const w = Font.width(it.label, 2) / 2 + 12;
      if (Math.abs(p.y - (it.y + 7)) < 11 && Math.abs(p.x - W / 2) < w) {
        G.menuIdx = i;
        Sound.play('select');
        it.fn();
        return;
      }
    }
  }

  function enableTouchUI() {
    if (!document.body.classList.contains('touch')) {
      document.body.classList.add('touch');
      requestAnimationFrame(layout);
    }
  }

  canvas.addEventListener('pointerdown', e => {
    Sound.init();
    e.preventDefault();
    if (e.pointerType === 'touch') enableTouchUI();
    const p = toLogical(e);
    if (G.paused) { menuClick(p, PAUSE_MENU); return; }
    if (G.state === 'title') { act('confirm'); return; }
    if (G.state === 'gameover') { if (G.stateT > 1.0) menuClick(p, OVER_MENU); return; }
    if (isActiveGame()) {
      touch.active = true; touch.x = p.x; touch.id = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (touch.active && e.pointerId === touch.id) touch.x = toLogical(e).x;
  });
  const endTouch = e => { if (e.pointerId === touch.id) touch.active = false; };
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', endTouch);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  function bindHold(id, key) {
    const el = document.getElementById(id);
    const down = e => {
      e.preventDefault();
      Sound.init();
      enableTouchUI();
      vbtn[key] = true;
      el.classList.add('pressed');
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (key === 'fire') {
        if (G.state === 'title') act('confirm');
        else if (G.state === 'gameover' && G.stateT > 1.0) act('confirm');
      }
    };
    const up = e => { e.preventDefault(); vbtn[key] = false; el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  bindHold('t-left', 'left');
  bindHold('t-right', 'right');
  bindHold('t-fire', 'fire');
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

  // ---------- panel buttons ----------
  const btnSfx = document.getElementById('btn-sfx');
  const btnBgm = document.getElementById('btn-bgm');
  const btnPause = document.getElementById('btn-pause');
  const btnRestart = document.getElementById('btn-restart');
  const btnFull = document.getElementById('btn-full');

  function toggleSfx() { Sound.init(); Sound.setSfx(!Sound.sfxOn); if (Sound.sfxOn) Sound.play('menu'); updateButtons(); }
  function toggleBgm() { Sound.init(); Sound.setBgm(!Sound.bgmOn); updateButtons(); }

  const fsTarget = document.getElementById('cabinet');
  const fsEnabled = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  function toggleFullscreen() {
    if (!fsEnabled) return;
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        const req = fsTarget.requestFullscreen || fsTarget.webkitRequestFullscreen;
        const r = req.call(fsTarget);
        if (r && r.catch) r.catch(() => {});
      }
    } catch (e) { /* ignore */ }
  }
  if (!fsEnabled) btnFull.style.display = 'none';

  function updateButtons() {
    btnSfx.textContent = Sound.sfxOn ? 'SFX ON' : 'SFX OFF';
    btnSfx.classList.toggle('off', !Sound.sfxOn);
    btnBgm.textContent = Sound.bgmOn ? 'BGM ON' : 'BGM OFF';
    btnBgm.classList.toggle('off', !Sound.bgmOn);
    btnPause.textContent = G.paused ? 'RESUME' : 'PAUSE';
    btnPause.classList.toggle('disabled', !isActiveGame());
    btnRestart.textContent = G.state === 'title' ? 'START' : 'RESTART';
  }

  function onButton(el, fn) {
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', e => { e.preventDefault(); Sound.init(); fn(); el.blur(); });
  }
  onButton(btnSfx, toggleSfx);
  onButton(btnBgm, toggleBgm);
  onButton(btnPause, () => { if (G.paused) resumeGame(); else pauseGame(); });
  onButton(btnRestart, () => {
    if (G.state === 'title') { if (G.startPending <= 0) act('confirm'); }
    else restartGame();
  });
  onButton(btnFull, toggleFullscreen);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (isActiveGame()) pauseGame(); saveHi(); }
  });
  window.addEventListener('pagehide', saveHi);
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', () => requestAnimationFrame(layout));
  document.addEventListener('webkitfullscreenchange', () => requestAnimationFrame(layout));
  if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(area);

  // ================================================================
  //  Main loop
  // ================================================================
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    try {
      update(dt);
      render();
    } catch (err) {
      console.error(err);
    }
  }

  layout();
  updateButtons();
  requestAnimationFrame(t => { last = t; frame(t); });

  // debug hook for testing in the console
  window.__GA = {
    G, player, startGame, beginStage, killPlayer, killEnemy,
    step(n, dt) { for (let i = 0; i < n; i++) update(dt || 1 / 60); render(); },
  };
})();
