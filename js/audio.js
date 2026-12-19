/* GALAXY ATTACK - 8-bit sound engine (Web Audio API, no audio files).
   All effects and music are synthesized in real time. Music is original. */
'use strict';
const Sound = (() => {
  let ac = null, master, comp, sfxBus, musicBus, noiseBuf;
  const waves = {};
  const SFX_VOL = 0.9, MUSIC_VOL = 0.5;
  let sfxOn = true, bgmOn = true;
  let voices = 0;
  const MAX_VOICES = 48;
  const lastT = {};
  const musicNodes = new Set();

  try {
    const s = JSON.parse(localStorage.getItem('galaxyAttack.audio') || '{}');
    if (typeof s.sfx === 'boolean') sfxOn = s.sfx;
    if (typeof s.bgm === 'boolean') bgmOn = s.bgm;
  } catch (e) { /* ignore */ }
  function saveSettings() {
    try { localStorage.setItem('galaxyAttack.audio', JSON.stringify({ sfx: sfxOn, bgm: bgmOn })); } catch (e) { /* ignore */ }
  }

  // ---------- notes ----------
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NOTE_RE = /^([A-G])(#|b)?(\d)$/;
  function midi(n) {
    const m = NOTE_RE.exec(n);
    if (!m) return null;
    return (parseInt(m[3], 10) + 1) * 12 + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  const mf = m => 440 * Math.pow(2, (m - 69) / 12);
  const N = n => mf(midi(n));

  // ---------- setup ----------
  function makePulse(duty) {
    const n = 40;
    const re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 1; i < n; i++) re[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty);
    return ac.createPeriodicWave(re, im);
  }

  function init() {
    try {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ac = new AC();
        comp = ac.createDynamicsCompressor();
        comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4;
        comp.attack.value = 0.003; comp.release.value = 0.15;
        master = ac.createGain(); master.gain.value = 0.85;
        sfxBus = ac.createGain(); sfxBus.gain.value = sfxOn ? SFX_VOL : 0;
        musicBus = ac.createGain(); musicBus.gain.value = bgmOn ? MUSIC_VOL : 0;
        sfxBus.connect(master); musicBus.connect(master);
        master.connect(comp); comp.connect(ac.destination);
        const len = ac.sampleRate;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        waves.p12 = makePulse(0.125);
        waves.p25 = makePulse(0.25);
        waves.p50 = makePulse(0.5);
        // iOS unlock: play a silent buffer inside the user gesture
        const sb = ac.createBufferSource();
        sb.buffer = ac.createBuffer(1, 1, 22050);
        sb.connect(ac.destination);
        sb.start(0);
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return true;
    } catch (e) {
      console.warn('Audio init failed', e);
      ac = null;
      return false;
    }
  }

  // ---------- voice helpers ----------
  function track(node, bus, cleanup) {
    const isMusic = bus === musicBus;
    if (isMusic) musicNodes.add(node); else voices++;
    node.onended = () => {
      if (isMusic) musicNodes.delete(node); else voices--;
      try { cleanup.forEach(n => n.disconnect()); } catch (e) { /* ignore */ }
    };
  }

  function tone(wave, f0, t, dur, vol, f1, bus, attack) {
    bus = bus || sfxBus;
    if (bus === sfxBus && voices > MAX_VOICES) return null;
    const o = ac.createOscillator();
    if (waves[wave]) o.setPeriodicWave(waves[wave]); else o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ac.createGain();
    const a = attack || 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.03);
    track(o, bus, [o, g]);
    return o;
  }

  function noise(t, dur, vol, ftype, f0, f1, q, bus) {
    bus = bus || sfxBus;
    if (bus === sfxBus && voices > MAX_VOICES) return;
    const s = ac.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    const f = ac.createBiquadFilter();
    f.type = ftype;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q || 1;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.03);
    track(s, bus, [s, f, g]);
  }

  // sustained note (music + jingles)
  function note(wave, freq, t, dur, vol, bus) {
    bus = bus || sfxBus;
    if (bus === sfxBus && voices > MAX_VOICES) return;
    const o = ac.createOscillator();
    if (waves[wave]) o.setPeriodicWave(waves[wave]); else o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.55), t + dur * 0.9);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
    track(o, bus, [o, g]);
  }

  // play a phrase [[note|null, beats], ...]; returns end time
  function phrase(wave, list, t, beat, vol, gate, bus) {
    let tt = t;
    for (const [n, b] of list) {
      if (n) note(wave, N(n), tt, b * beat * (gate || 0.9), vol, bus);
      tt += b * beat;
    }
    return tt;
  }

  // ---------- sound effects ----------
  const FX = {
    shoot(t) {
      tone('p25', 1750, t, 0.085, 0.16, 330);
      tone('square', 3600, t, 0.025, 0.035, 1800);
    },
    hit(t) { // enemy destroyed
      noise(t, 0.32, 0.55, 'bandpass', 3400, 260, 0.9);
      tone('triangle', 880, t, 0.28, 0.42, 55);
      tone('p50', 440, t, 0.12, 0.12, 80);
    },
    explode(t) { // heavy explosion
      noise(t, 1.05, 0.85, 'lowpass', 3800, 55, 0.7);
      noise(t, 0.14, 0.45, 'highpass', 1200, null, 0.7);
      tone('sine', 165, t, 0.85, 0.75, 26);
      tone('p50', 95, t, 0.4, 0.22, 30);
    },
    eshot(t) { tone('p50', 680, t, 0.12, 0.07, 190); },
    bossShot(t) { tone('p25', 300, t, 0.16, 0.12, 120); noise(t, 0.08, 0.1, 'bandpass', 900, 300, 2); },
    dive(t) { // enemy attack swoop
      const o = tone('triangle', 1500, t, 0.85, 0.12, 360);
      if (!o) return;
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = 15; lg.gain.value = 85;
      l.connect(lg); lg.connect(o.frequency);
      l.start(t); l.stop(t + 0.88);
      l.onended = () => { l.disconnect(); lg.disconnect(); };
    },
    armor(t) {
      tone('square', 1600, t, 0.05, 0.1, 900);
      tone('square', 2400, t + 0.03, 0.06, 0.07, 1400);
    },
    bonus(t) {
      ['C6', 'E6', 'G6', 'C7', 'E6', 'G6', 'C7', 'E7'].forEach((n, i) => tone('p25', N(n), t + i * 0.055, 0.09, 0.15));
      tone('triangle', N('C5'), t, 0.5, 0.25);
    },
    extend(t) {
      for (let r = 0; r < 3; r++) {
        ['C6', 'E6', 'G6', 'C7'].forEach((n, i) => tone('p50', N(n) * Math.pow(2, r * 2 / 12), t + r * 0.24 + i * 0.05, 0.08, 0.14));
      }
    },
    coin(t) {
      tone('p50', 988, t, 0.09, 0.2);
      tone('p50', 1319, t + 0.085, 0.45, 0.2);
    },
    menu(t) { tone('p50', 1200, t, 0.045, 0.1); },
    select(t) { tone('p25', 880, t, 0.06, 0.12); tone('p25', 1320, t + 0.06, 0.12, 0.12); },
    pause(t) { tone('p50', 660, t, 0.07, 0.12); tone('p50', 990, t + 0.08, 0.12, 0.12); },
    unpause(t) { tone('p50', 990, t, 0.07, 0.12); tone('p50', 660, t + 0.08, 0.12, 0.12); },
    bossHit(t) {
      tone('square', 190, t, 0.07, 0.14, 90);
      noise(t, 0.05, 0.15, 'highpass', 2500, null, 1);
    },
    bossRoar(t) {
      tone('sawtooth', 110, t, 1.1, 0.25, 55);
      tone('sawtooth', 116, t, 1.1, 0.2, 52);
      noise(t, 1.0, 0.25, 'lowpass', 900, 120, 3);
    },
    warning(t) { // boss approaching siren
      for (let i = 0; i < 8; i++) tone('p50', i % 2 ? 620 : 880, t + i * 0.28, 0.27, 0.15, null, null, 0.01);
      tone('sawtooth', 55, t, 2.3, 0.18, 50, null, 0.2);
    },
    bossDown(t) {
      FX.explode(t);
      FX.explode(t + 0.25);
      noise(t, 2.2, 0.6, 'lowpass', 2000, 40, 0.5);
      tone('sawtooth', 600, t, 1.8, 0.2, 40);
    },
    playerHit(t) {
      tone('sawtooth', 900, t, 1.3, 0.22, 40);
      noise(t, 1.3, 0.5, 'lowpass', 5000, 90, 0.8);
      for (let i = 0; i < 7; i++) tone('p50', 1300 - i * 150, t + i * 0.11, 0.1, 0.13, 300);
    },
    stageStart(t) {
      phrase('p25', [['E5', 1], ['G5', 1], ['B5', 1], ['E6', 3]], t, 0.09, 0.15, 0.95);
      phrase('triangle', [['E3', 3], ['B3', 3]], t, 0.09, 0.3);
    },
    gameStart(t) { // original fanfare
      const b = 0.2;
      phrase('p25', [['C5', 1], ['E5', 1], ['G5', 1], ['C6', 2], ['B5', 1], ['G5', 1], ['A5', 2],
        ['F5', 1], ['A5', 1], ['C6', 1], ['F6', 2], ['E6', 1], ['D6', 1], ['E6', 4]], t, b, 0.14, 0.92);
      phrase('p12', [['G4', 3], ['G4', 2], ['E5', 3], ['A4', 3], ['C5', 2], ['A5', 2], ['G5', 5]], t, b, 0.06, 0.9);
      phrase('triangle', [['C3', 1], ['C4', 1], ['C3', 1], ['C4', 1], ['F3', 1], ['F4', 1], ['F3', 1], ['F4', 1],
        ['G3', 1], ['G4', 1], ['G3', 1], ['G4', 1], ['C3', 1], ['G3', 1], ['C4', 2]], t, b, 0.3, 0.8);
    },
    stageClear(t) {
      const b = 0.11;
      phrase('p25', [['G5', 1], ['C6', 1], ['E6', 1], ['G6', 2], ['E6', 1], ['G6', 4], [null, 1],
        ['A6', 1], ['G6', 1], ['E6', 1], ['C7', 5]], t, b, 0.14, 0.9);
      phrase('triangle', [['C4', 3], ['C4', 3], ['G3', 4], ['F3', 3], ['C4', 5]], t, b, 0.3);
    },
    gameOver(t) {
      const b = 0.26;
      phrase('p25', [['E5', 1], ['D5', 1], ['C5', 1], ['B4', 1], ['A4', 1], ['G#4', 1], ['A4', 4]], t, b, 0.14, 0.9);
      phrase('p12', [['C5', 1], ['B4', 1], ['A4', 1], ['G#4', 1], ['E4', 1], ['E4', 1], ['C#4', 4]], t, b, 0.06, 0.9);
      phrase('triangle', [['A2', 2], ['E2', 2], ['F2', 2], ['A2', 4]], t, b, 0.32, 0.95);
    },
  };

  const MIN_GAP = { shoot: 0.035, hit: 0.03, explode: 0.07, eshot: 0.05, bossShot: 0.06, dive: 0.3, armor: 0.04, bossHit: 0.045, menu: 0.03 };

  function play(name) {
    if (!ac || !sfxOn || ac.state === 'closed') return;
    const fn = FX[name];
    if (!fn) return;
    const now = ac.currentTime;
    const gap = MIN_GAP[name];
    if (gap && lastT[name] !== undefined && now - lastT[name] < gap) return;
    lastT[name] = now;
    try { fn(now + 0.005); } catch (e) { console.warn('sfx error', name, e); }
  }

  // ---------- music ----------
  function parseTrack(str) {
    const tk = str.trim().split(/\s+/);
    const ev = [];
    let last = null;
    tk.forEach((t, i) => {
      if (t === '-') { if (last) last.len++; }
      else if (t === '.') { last = null; }
      else { last = { s: i, m: midi(t), len: 1 }; ev.push(last); }
    });
    return ev;
  }

  const MINOR = [0, 3, 7, 12], MAJOR = [0, 4, 7, 12], PHRY = [0, 1, 4, 7];

  function buildSong(def) {
    const steps = def.bars.length * 16;
    const ev = [];
    for (let i = 0; i < steps; i++) ev.push([]);
    def.bars.forEach((bar, bi) => {
      const base = bi * 16;
      parseTrack(bar.lead).forEach(n => ev[base + n.s].push({ ch: 'lead', m: n.m, len: n.len }));
      const root = bar.root;
      if (def.style === 'boss') {
        const pat = [0, 0, 12, 0, 0, 1, 0, 12, 0, 0, 12, 0, 3, 1, 0, 12];
        for (let i = 0; i < 16; i++) ev[base + i].push({ ch: 'bass', m: root + pat[i], len: 1 });
      } else {
        for (let i = 0; i < 16; i += 2) ev[base + i].push({ ch: 'bass', m: root + (i % 4 === 2 ? 12 : 0), len: 2 });
      }
      if (bar.arp) {
        for (let i = 0; i < 16; i++) ev[base + i].push({ ch: 'arp', m: root + 24 + bar.chord[i % 4], len: 1 });
      }
      const kicks = def.style === 'boss' ? [0, 4, 8, 12, 14] : [0, 6, 8];
      kicks.forEach(k => ev[base + k].push({ ch: 'kick' }));
      [4, 12].forEach(k => ev[base + k].push({ ch: 'snare' }));
      for (let i = 0; i < 16; i += (bar.hat16 ? 1 : 2)) ev[base + i].push({ ch: 'hat', open: i % 4 === 2 });
    });
    return { bpm: def.bpm, steps, ev };
  }

  // Main stage theme (original composition, A minor, fast chiptune)
  const A1 = 'A4 - C5 - E5 - A5 - G5 - E5 - C5 - D5 -';
  const A2 = 'E5 - - - C5 - A4 - F4 - A4 - C5 - F5 -';
  const A3 = 'G5 - - D5 - - B4 - G4 - B4 - D5 - G5 -';
  const A4 = 'G#5 - - - E5 - B4 - G#4 - B4 - E5 - - -';
  const A3b = 'B5 - A5 - G5 - F5 - E5 - D5 - C5 - B4 -';
  const A4b = 'A4 - - - E4 - A4 - B4 - C5 - B4 - G#4 -';
  const B1 = 'D5 . D5 . F5 . A5 - G5 - F5 - E5 - D5 -';
  const B2 = 'C5 . C5 . E5 . A5 - G5 - E5 - C5 - A4 -';
  const B3 = 'F5 - - - A5 - - - C6 - - - A5 - F5 -';
  const B4 = 'E5 - D#5 - E5 - G#5 - B5 - - - - - - -';
  const Am = { root: 45, chord: MINOR }, F = { root: 41, chord: MAJOR }, Gm = { root: 43, chord: MAJOR },
    E = { root: 40, chord: MAJOR }, Dm = { root: 38, chord: MINOR };
  const bar = (lead, c, arp, hat16) => ({ lead, root: c.root, chord: c.chord, arp, hat16 });

  const SONGS = {
    main: buildSong({
      bpm: 150, style: 'main',
      bars: [
        bar(A1, Am, false, false), bar(A2, F, false, false), bar(A3, Gm, false, false), bar(A4, E, false, false),
        bar(A1, Am, true, false), bar(A2, F, true, false), bar(A3b, Gm, true, false), bar(A4b, E, true, false),
        bar(B1, Dm, true, true), bar(B2, Am, true, true), bar(B3, F, true, true), bar(B4, E, true, true),
        bar(A1, Am, true, true), bar(A2, F, true, true), bar(A3b, Gm, true, true), bar(A4b, E, true, true),
      ],
    }),
    // Boss theme (original, E phrygian-dominant, driving 16th bass)
    boss: buildSong({
      bpm: 168, style: 'boss',
      bars: [
        bar('E5 - - - F5 - - - E5 - - - D5 - C5 -', { root: 40, chord: PHRY }, true, true),
        bar('B4 - - - C5 - - - B4 - A4 - G#4 - - -', { root: 40, chord: PHRY }, true, true),
        bar('E5 - E5 - F5 - G5 - A#5 - - - A5 - G5 -', { root: 40, chord: PHRY }, true, true),
        bar('F5 - - - E5 - - - . . . . E4 F4 G4 G#4', { root: 40, chord: PHRY }, true, true),
        bar('A4 - C5 - E5 - A5 - G#5 - - - F5 - E5 -', { root: 45, chord: MINOR }, true, true),
        bar('F5 - E5 - D5 - C5 - B4 - - - G#4 - - -', { root: 41, chord: MAJOR }, true, true),
        bar('E5 . E5 . F5 . E5 . G5 . F5 . E5 . D#5 .', { root: 40, chord: PHRY }, true, true),
        bar('E5 - - - - - - - B4 - - - E4 - - -', { root: 40, chord: PHRY }, true, true),
      ],
    }),
  };

  let song = null, bpm = 150, step = 0, nextTime = 0, timer = null, musicPaused = false;

  function stopMusicNodes() {
    musicNodes.forEach(n => { try { n.stop(); } catch (e) { /* ignore */ } });
    musicNodes.clear();
  }

  function scheduleStep(i, t, spb) {
    const list = song.ev[i];
    for (let j = 0; j < list.length; j++) {
      const e = list[j];
      switch (e.ch) {
        case 'lead':
          note('p25', mf(e.m), t, e.len * spb * 0.92, 0.1, musicBus);
          note('p12', mf(e.m) * 1.004, t + spb * 3, e.len * spb * 0.8, 0.028, musicBus); // echo
          break;
        case 'bass': note('triangle', mf(e.m), t, e.len * spb * 0.88, 0.3, musicBus); break;
        case 'arp': note('p12', mf(e.m), t, spb * 0.7, 0.032, musicBus); break;
        case 'kick': tone('sine', 165, t, 0.16, 0.55, 42, musicBus, 0.002); break;
        case 'snare':
          noise(t, 0.13, 0.22, 'bandpass', 1900, 1200, 0.7, musicBus);
          tone('triangle', 210, t, 0.07, 0.12, 120, musicBus, 0.002);
          break;
        case 'hat': noise(t, e.open ? 0.09 : 0.035, e.open ? 0.05 : 0.04, 'highpass', 7500, null, 1, musicBus); break;
      }
    }
  }

  function tick() {
    if (!ac || !song || musicPaused) return;
    const now = ac.currentTime;
    if (nextTime < now - 0.2) nextTime = now + 0.03;
    const spb = 60 / bpm / 4;
    while (nextTime < now + 0.14) {
      if (bgmOn) scheduleStep(step, nextTime, spb);
      nextTime += spb;
      step = (step + 1) % song.steps;
    }
  }

  function playSong(name, tempo) {
    stopSong();
    if (!ac || !SONGS[name]) return;
    song = SONGS[name];
    bpm = tempo || song.bpm;
    step = 0;
    musicPaused = false;
    nextTime = ac.currentTime + 0.08;
    timer = setInterval(tick, 25);
    tick();
  }

  function stopSong() {
    if (timer) { clearInterval(timer); timer = null; }
    song = null;
    musicPaused = false;
    stopMusicNodes();
  }

  function pauseMusic() {
    if (!song) return;
    musicPaused = true;
    stopMusicNodes();
  }

  function resumeMusic() {
    if (!song || !ac) return;
    musicPaused = false;
    nextTime = ac.currentTime + 0.05;
  }

  function setSfx(on) {
    sfxOn = !!on;
    if (ac) sfxBus.gain.setTargetAtTime(sfxOn ? SFX_VOL : 0, ac.currentTime, 0.02);
    saveSettings();
  }

  function setBgm(on) {
    bgmOn = !!on;
    if (ac) {
      musicBus.gain.setTargetAtTime(bgmOn ? MUSIC_VOL : 0, ac.currentTime, 0.02);
      if (!bgmOn) stopMusicNodes();
    }
    saveSettings();
  }

  return {
    init, play, playSong, stopSong, pauseMusic, resumeMusic, setSfx, setBgm,
    get sfxOn() { return sfxOn; },
    get bgmOn() { return bgmOn; },
    get ready() { return !!ac; },
  };
})();
