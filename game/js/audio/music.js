// Musiken komponeras i koden. Ren data utan WebAudio, så att den kan testas.
// En takt = 16 sextondelssteg. Varje not: { step, len, midi, inst, vel }.

import { tr } from '../i18n.js';

export const STYLES = {
  menu: {
    name: tr('Neonintro'), bpm: 82, swing: 0,
    chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 64]],
    scale: [69, 72, 74, 76, 79, 81, 84],
  },
  lounge: {
    name: tr('Eftermiddag i Lusthamn'), bpm: 104, swing: 0.3,
    chords: [[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [57, 61, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65], [52, 55, 59, 62], [57, 61, 64, 67]],
    scale: [72, 74, 76, 77, 79, 81, 83, 84],
  },
  neon: {
    name: tr('Syndens timmar'), bpm: 112, swing: 0,
    chords: [[57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67], [52, 55, 59, 64]],
    scale: [69, 72, 74, 76, 79, 81],
  },
  noir: {
    name: tr('Hetta'), bpm: 76, swing: 0.18,
    chords: [[50, 53, 57, 61], [50, 53, 57, 60], [46, 50, 53, 57], [45, 49, 52, 55]],
    scale: [62, 65, 68, 69, 70, 73, 74, 77],
  },
};

const hash = (a, b, c = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Melodin bygger på ett motiv som upprepas och varieras, så att den går att nynna.
function melody(style, bar, seed, { rhythm, len, inst, vel, restEvery = 4 }) {
  const out = [];
  const phrase = Math.floor(bar / 8);
  const motif = bar % 2;
  if (bar % restEvery === restEvery - 1 && hash(seed, bar, 9) < 0.7) return out;
  const { scale, chords } = style;
  const chord = chords[bar % chords.length];
  let at = Math.floor(hash(seed + phrase, motif, 1) * (scale.length - 2));
  rhythm[Math.floor(hash(seed + phrase, motif, 2) * rhythm.length)].forEach((step, i) => {
    at = Math.max(0, Math.min(scale.length - 1, at + Math.floor(hash(seed + phrase, motif * 17 + i, 3) * 5) - 2));
    let midi = scale[at];
    // betonade toner landar på ackordet
    if (step % 8 === 0) midi = chord.map((n) => n + 12 + (n + 12 < scale[0] - 2 ? 12 : 0)).reduce((a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a));
    out.push({ step, len, midi, inst, vel: vel * (0.85 + hash(seed, bar, i) * 0.3) });
  });
  return out;
}

const hit = (inst, steps, vel) => steps.map((step) => ({ step, len: 1, midi: 0, inst, vel }));

export function composeBar(name, bar, seed = 1) {
  const s = STYLES[name];
  const chord = s.chords[bar % s.chords.length];
  const next = s.chords[(bar + 1) % s.chords.length];
  const root = chord[0] - 12;
  const notes = [];
  const add = (step, len, midi, inst, vel) => notes.push({ step, len, midi, inst, vel });
  const section = Math.floor(bar / 8) % 4; // arrangemanget byter var åttonde takt

  if (name === 'lounge') {
    // gående bas
    const walk = [root, root + (chord[1] - chord[0]), root + (chord[2] - chord[0]), next[0] - 12 + (hash(seed, bar) < 0.5 ? 1 : -1)];
    walk.forEach((m, i) => add(i * 4, 3, m, 'upright', 0.8));
    for (const [step, len] of hash(seed, bar, 4) < 0.5 ? [[0, 6], [10, 3]] : [[2, 3], [8, 5]]) for (const m of chord) add(step, len, m + 12, 'rhodes', 0.3);
    notes.push(...hit('ride', [0, 4, 6, 8, 12, 14], 0.35), ...hit('brush', [4, 12], 0.5), ...hit('kick', [0], 0.3));
    if (section > 0) notes.push(...melody(s, bar, seed, { rhythm: [[0, 3, 6, 8], [2, 6, 10], [0, 6, 8, 11, 14], [4, 7, 10]], len: 3, inst: 'vibes', vel: 0.42 }));
  } else if (name === 'neon') {
    for (let i = 0; i < 16; i += 2) add(i, 1.6, root - (i % 8 === 6 ? -12 : 0), 'synthbass', i % 4 === 0 ? 0.75 : 0.55);
    for (const m of chord) add(0, 16, m, 'pad', 0.2);
    notes.push(...hit('kick', [0, 4, 8, 12], 0.95), ...hit('clap', [4, 12], 0.5), ...hit('hat', [2, 6, 10, 14], 0.35));
    if (section >= 1) for (let i = 0; i < 16; i++) add(i, 0.8, chord[[0, 1, 2, 3, 2, 1][i % 6]] + 12, 'pluck', i % 4 === 0 ? 0.3 : 0.18);
    if (section >= 2) notes.push(...melody(s, bar, seed, { rhythm: [[0, 6, 8], [0, 3, 6, 12], [4, 8, 10, 14]], len: 4, inst: 'lead', vel: 0.3 }));
    if (bar % 8 === 7) notes.push(...hit('clap', [13, 14, 15], 0.35));
  } else if (name === 'noir') {
    add(0, 6, root, 'upright', 0.9); add(8, 3, root + 7, 'upright', 0.6); add(12, 3, next[0] - 13, 'upright', 0.55);
    for (const m of chord) add(0, 14, m + 12, 'pad', 0.17);
    notes.push(...hit('kick', [0, 3], 0.55), ...hit('brush', [8], 0.45), ...hit('ride', [0, 4, 8, 11, 12], 0.22));
    if (bar % 4 !== 0) notes.push(...melody(s, bar, seed, { rhythm: [[2, 8], [4, 10, 12], [0, 11]], len: 5, inst: 'trumpet', vel: 0.34, restEvery: 3 }));
  } else {
    for (const m of chord) add(0, 16, m, 'pad', 0.26);
    add(0, 7, root, 'synthbass', 0.45); add(10, 5, root, 'synthbass', 0.35);
    for (let i = 0; i < 8; i++) add(i * 2, 1.5, chord[[0, 2, 3, 1][i % 4]] + 12, 'pluck', 0.22);
    if (bar % 8 >= 4) notes.push(...melody(s, bar, seed, { rhythm: [[0, 8], [0, 6, 12]], len: 6, inst: 'vibes', vel: 0.35 }));
  }
  return notes;
}

// Vilken musik passar läget?
export function moodFor({ menu, stars, night }) {
  if (menu) return 'menu';
  if (stars >= 3) return 'noir';
  return night > 0.5 ? 'neon' : 'lounge';
}
