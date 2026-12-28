// Syntar, bakgrundsljud och effekter. Allt genereras i webbläsaren.
import { STYLES, composeBar, freq, moodFor } from './music.js';

const DEFAULTS = { master: 0.8, music: 0.6, sfx: 0.8, ambience: 0.6, muted: false };

export function createAudio({ context, settings } = {}) {
  let ctx = context || null;
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem('sinmayor:audio')) || {}; } catch { /* saknas eller trasig */ }
  const cfg = { ...DEFAULTS, ...stored, ...settings };
  let out, buses, noise, reverb, ambient;
  let mood = null, wanted = 'menu', bar = 0, nextBar = 0, seed = 7, timer = null;
  const last = {};

  // ---------- Grund ----------
  function setup() {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.005;
    comp.connect(ctx.destination);
    out = ctx.createGain();
    out.connect(comp);
    buses = {};
    for (const name of ['music', 'sfx', 'ambience']) { buses[name] = ctx.createGain(); buses[name].connect(out); }
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0, brown = 0; i < d.length; i++) { const white = Math.random() * 2 - 1; brown = (brown + white * 0.02) / 1.02; d[i] = white * 0.8 + brown * 0.7; }
    // rumsklang av avklingande brus
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3; }
    reverb = ctx.createConvolver();
    reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    reverb.connect(wet).connect(buses.music);
    applyVolumes();
    ambient = makeAmbience();
  }

  function applyVolumes() {
    if (!out) return;
    const t = ctx.currentTime;
    out.gain.setTargetAtTime(cfg.muted ? 0 : cfg.master, t, 0.03);
    buses.music.gain.setTargetAtTime(cfg.music * 0.55, t, 0.05);
    buses.sfx.gain.setTargetAtTime(cfg.sfx * 0.8, t, 0.03);
    buses.ambience.gain.setTargetAtTime(cfg.ambience * 0.7, t, 0.05);
  }

  function set(key, value) {
    cfg[key] = value;
    if (typeof localStorage !== 'undefined') localStorage.setItem('sinmayor:audio', JSON.stringify(cfg));
    applyVolumes();
  }

  // Ton med enkel envelope
  function tone(bus, { t, type = 'sine', f, to, dur, vel = 0.3, attack = 0.005, release = 0.08, cutoff, q = 0.7, detune = 0, send = 0, vibrato = 0 }) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.detune.value = detune;
    if (vibrato) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 5.2; depth.gain.value = f * vibrato;
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + release + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + attack);
    g.gain.setValueAtTime(vel, t + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    let node = o;
    if (cutoff) {
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass'; fl.frequency.value = cutoff; fl.Q.value = q;
      node = o.connect(fl);
    }
    node.connect(g).connect(bus);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(reverb); }
    o.start(t); o.stop(t + dur + release + 0.05);
  }

  function burst(bus, { t, dur, vel = 0.3, type = 'bandpass', f = 1000, to, q = 1, attack = 0.002, send = 0 }) {
    const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(bus);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(reverb); }
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  // ---------- Instrument ----------
  const INSTRUMENTS = {
    upright: (b, t, f, d, v) => { tone(b, { t, type: 'triangle', f, dur: d, vel: v * 0.55, release: 0.12, cutoff: 700 }); tone(b, { t, f, dur: d * 0.6, vel: v * 0.25 }); },
    synthbass: (b, t, f, d, v) => { tone(b, { t, type: 'sawtooth', f, dur: d, vel: v * 0.3, cutoff: 520, q: 4 }); tone(b, { t, type: 'square', f: f / 2, dur: d, vel: v * 0.12, cutoff: 300 }); },
    rhodes: (b, t, f, d, v) => { tone(b, { t, f, dur: d, vel: v * 0.3, release: 0.3, send: 0.6 }); tone(b, { t, f: f * 2, dur: d * 0.4, vel: v * 0.08 }); },
    vibes: (b, t, f, d, v) => { tone(b, { t, f, dur: d, vel: v * 0.4, release: 0.5, send: 1, vibrato: 0.004 }); tone(b, { t, f: f * 4, dur: 0.08, vel: v * 0.06 }); },
    pad: (b, t, f, d, v) => { for (const detune of [-9, 9]) tone(b, { t, type: 'sawtooth', f, dur: d, vel: v * 0.16, attack: 0.5, release: 0.7, cutoff: 1100, detune, send: 0.8 }); },
    pluck: (b, t, f, d, v) => tone(b, { t, type: 'square', f, dur: d * 0.7, vel: v * 0.2, release: 0.1, cutoff: 2400, send: 0.7 }),
    lead: (b, t, f, d, v) => tone(b, { t, type: 'sawtooth', f, dur: d, vel: v * 0.3, attack: 0.04, release: 0.25, cutoff: 2600, q: 2, send: 1, vibrato: 0.006 }),
    trumpet: (b, t, f, d, v) => tone(b, { t, type: 'sawtooth', f, dur: d, vel: v * 0.34, attack: 0.09, release: 0.3, cutoff: 1300, q: 5, send: 1.2, vibrato: 0.008 }),
    kick: (b, t, f, d, v) => tone(b, { t, f: 130, to: 42, dur: 0.14, vel: v * 0.8, release: 0.05 }),
    clap: (b, t, f, d, v) => { for (const k of [0, 0.012, 0.024]) burst(b, { t: t + k, dur: 0.11, vel: v * 0.3, f: 1600, q: 1.2, send: 0.5 }); },
    hat: (b, t, f, d, v) => burst(b, { t, dur: 0.045, vel: v * 0.35, type: 'highpass', f: 7500 }),
    ride: (b, t, f, d, v) => burst(b, { t, dur: 0.22, vel: v * 0.16, type: 'highpass', f: 6000 }),
    brush: (b, t, f, d, v) => burst(b, { t, dur: 0.18, vel: v * 0.3, f: 2600, q: 0.6, attack: 0.02, send: 0.4 }),
  };

  // ---------- Sekvenserare ----------
  function scheduleBar(name, index, at) {
    const style = STYLES[name], step = 60 / style.bpm / 4;
    for (const n of composeBar(name, index, seed)) {
      const swung = n.step % 4 === 2 ? style.swing * step : 0;
      INSTRUMENTS[n.inst](buses.music, at + n.step * step + swung, freq(n.midi), n.len * step, n.vel);
    }
    return step * 16;
  }

  // Lägger ut takter fram till tidpunkten `until`
  function schedule(until) {
    if (nextBar < ctx.currentTime) nextBar = ctx.currentTime + 0.05;
    while (nextBar < until) {
      if (wanted !== mood) { mood = wanted; bar = 0; seed = (seed * 31 + 17) % 9973; }
      nextBar += scheduleBar(mood, bar++, nextBar);
    }
  }

  // ---------- Bakgrundsljud ----------
  function makeAmbience() {
    const layer = (type, f, q, lfoRate = 0, lfoDepth = 0) => {
      const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), mod = ctx.createGain(), g = ctx.createGain();
      src.buffer = noise; src.loop = true;
      fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      g.gain.value = 0;
      mod.gain.value = 1;
      if (lfoRate) {
        const lfo = ctx.createOscillator(), depth = ctx.createGain();
        lfo.frequency.value = lfoRate; depth.gain.value = lfoDepth;
        lfo.connect(depth).connect(mod.gain);
        lfo.start();
      }
      src.connect(fl).connect(mod).connect(g).connect(buses.ambience);
      src.start(0, Math.random() * 2);
      return g;
    };
    return {
      traffic: layer('lowpass', 260, 0.5, 0.21, 0.35),
      crowd: layer('bandpass', 620, 1.4, 3.1, 0.55),
      rain: layer('highpass', 2200, 0.4),
      sea: layer('lowpass', 480, 0.7, 0.13, 0.8),
      heli: layer('lowpass', 340, 1.5, 17, 0.95),
      fire: layer('bandpass', 900, 0.6, 11, 0.8),
    };
  }

  // Anropas regelbundet med hur det ser ut på skärmen just nu.
  function update(scene) {
    if (!ctx || !buses) return;
    wanted = moodFor(scene);
    const t = ctx.currentTime, set1 = (name, v) => ambient[name].gain.setTargetAtTime(v, t, 0.4);
    const inGame = !scene.menu;
    set1('traffic', inGame ? Math.min(0.5, scene.cars * 0.014) : 0);
    set1('crowd', inGame ? Math.min(0.22, scene.walkers * 0.0016 * (0.4 + scene.night)) : 0);
    set1('rain', inGame ? scene.rain * 0.3 : 0);
    set1('sea', inGame ? scene.water * 0.55 : 0);
    set1('heli', inGame ? scene.heli * 0.6 : 0);
    set1('fire', inGame ? Math.min(0.35, scene.fires * 0.2) : 0);
    if (!inGame) return;
    // enstaka ljud: fåglar på dagen, syrsor på natten, sirener vid hög hetta
    if (scene.night < 0.3 && scene.rain < 0.2 && Math.random() < 0.035) {
      const f = 2400 + Math.random() * 1800;
      for (let i = 0; i < 2 + Math.random() * 3; i++) tone(buses.ambience, { t: t + i * 0.09, f, to: f * (1.15 + Math.random() * 0.2), dur: 0.05, vel: 0.07 });
    } else if (scene.night > 0.7 && scene.rain < 0.2 && Math.random() < 0.06) {
      for (let i = 0; i < 4; i++) tone(buses.ambience, { t: t + i * 0.045, f: 4300, dur: 0.018, vel: 0.022 });
    }
    if (scene.stars >= 1 && scene.cars > 0 && Math.random() < 0.004 * scene.stars) play('siren');
    if (scene.night > 0.6 && scene.cars > 6 && Math.random() < 0.006) play('horn');
  }

  // ---------- Effekter ----------
  const seq = (t, notes, o) => notes.forEach((m, i) => tone(buses.sfx, { t: t + i * o.gap, f: freq(m), dur: o.dur, vel: o.vel, type: o.type || 'square', cutoff: 3500, release: o.release || 0.1 }));
  const EFFECTS = {
    click: (t) => tone(buses.sfx, { t, type: 'square', f: 880, to: 1320, dur: 0.035, vel: 0.08, release: 0.02, cutoff: 3000 }),
    build: (t) => { tone(buses.sfx, { t, f: 180, to: 60, dur: 0.16, vel: 0.55 }); burst(buses.sfx, { t, dur: 0.18, vel: 0.3, type: 'lowpass', f: 900 }); seq(t + 0.12, [83, 88], { gap: 0.07, dur: 0.08, vel: 0.12 }); },
    road: (t) => burst(buses.sfx, { t, dur: 0.1, vel: 0.8, f: 500, q: 1 }),
    demolish: (t) => { burst(buses.sfx, { t, dur: 0.6, vel: 0.55, type: 'lowpass', f: 1800, to: 120 }); tone(buses.sfx, { t, f: 90, to: 35, dur: 0.4, vel: 0.4 }); },
    error: (t) => seq(t, [50, 45], { gap: 0.1, dur: 0.09, vel: 0.2, type: 'sawtooth' }),
    cash: (t) => { burst(buses.sfx, { t, dur: 0.06, vel: 0.25, type: 'highpass', f: 4000 }); seq(t + 0.05, [88, 95], { gap: 0.08, dur: 0.22, vel: 0.14, type: 'triangle', release: 0.3 }); },
    event: (t) => seq(t, [62, 68, 74], { gap: 0.14, dur: 0.2, vel: 0.18, type: 'sawtooth' }),
    goal: (t) => seq(t, [72, 76, 79, 84, 79, 84], { gap: 0.1, dur: 0.14, vel: 0.17 }),
    win: (t) => seq(t, [67, 72, 76, 79, 84, 88], { gap: 0.13, dur: 0.3, vel: 0.2, release: 0.4 }),
    lose: (t) => seq(t, [64, 63, 62, 57], { gap: 0.32, dur: 0.4, vel: 0.22, type: 'sawtooth', release: 0.3 }),
    siren: (t) => { for (let i = 0; i < 4; i++) tone(buses.sfx, { t: t + i * 0.55, type: 'triangle', f: i % 2 ? 960 : 700, to: i % 2 ? 700 : 960, dur: 0.5, vel: 0.07, attack: 0.05, send: 0.5 }); },
    horn: (t) => { for (const f of [370, 466]) tone(buses.sfx, { t, type: 'square', f, dur: 0.18, vel: 0.035, cutoff: 1800 }); },
    alarm: (t) => { for (let i = 0; i < 6; i++) tone(buses.sfx, { t: t + i * 0.16, type: 'square', f: i % 2 ? 620 : 830, dur: 0.12, vel: 0.12, cutoff: 2500 }); },
    crash: (t) => { burst(buses.sfx, { t, dur: 0.5, vel: 0.6, f: 2500, to: 300, q: 0.5 }); for (let i = 0; i < 5; i++) burst(buses.sfx, { t: t + 0.04 * i, dur: 0.07, vel: 0.3, type: 'highpass', f: 3000 + i * 700 }); },
    gunshot: (t) => { for (const k of [0, 0.13, 0.2]) burst(buses.sfx, { t: t + k, dur: 0.14, vel: 0.5, type: 'lowpass', f: 3500, to: 300, send: 0.6 }); },
    firework: (t) => { burst(buses.sfx, { t, dur: 0.7, vel: 0.35, type: 'lowpass', f: 700, to: 90, send: 1 }); for (let i = 0; i < 14; i++) burst(buses.sfx, { t: t + 0.15 + Math.random() * 0.6, dur: 0.03, vel: 0.12, type: 'highpass', f: 3500 + Math.random() * 3000 }); },
  };

  function play(name) {
    if (!ctx || !buses || cfg.muted || !EFFECTS[name]) return;
    const t = ctx.currentTime;
    if (last[name] !== undefined && t - last[name] < (name === 'siren' ? 3 : 0.06)) return;
    last[name] = t;
    EFFECTS[name](t + 0.01);
  }

  // Webbläsare kräver ett klick eller en tangent innan ljud får spelas.
  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      setup();
      timer = setInterval(() => { if (ctx.state === 'running' && !cfg.muted) schedule(ctx.currentTime + 1.2); }, 200);
    }
    if (ctx.state === 'suspended' && !document.hidden && !cfg.muted) ctx.resume();
  }

  if (context) setup();

  return {
    unlock, play, update, set, settings: cfg,
    suspend: () => ctx?.suspend(),
    resume: () => ctx?.resume(),
    // för test och förhandslyssning
    schedule, setMood: (name) => { wanted = name; },
    get context() { return ctx; },
    get mood() { return mood; },
    stop: () => clearInterval(timer),
  };
}
