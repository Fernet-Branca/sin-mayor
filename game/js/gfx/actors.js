// Mark, träd, folk, bilar, båtar och andra småsaker.
import { Pix, shade, noise, N, MAT } from './pixel.js';
import { tree, pine, palm, lampPost } from './art.js';

function tile(fn) {
  const p = new Pix(64, 32, 32, 0);
  for (let y = 0; y < 32; y++) {
    const hw = y < 16 ? 2 * y + 1 : 2 * (31 - y) + 1;
    for (let x = 32 - hw; x < 32 + hw; x++) {
      const u = ((x + 0.5 - 32) / 32 + (y + 0.5) / 16) / 2, v = ((y + 0.5) / 16 - (x + 0.5 - 32) / 32) / 2;
      const r = fn(u, v, x, y);
      p.set(x, y, r.c, N.up, 0, r.m || 0);
    }
  }
  return p;
}

const grassTile = (k) => tile((u, v, x, y) => {
  const n = noise(x >> 1, y, k), big = noise(x >> 3, y >> 2, k + 20);
  if (n > 0.965) return { c: '#86bd5c' };
  if (k === 3 && noise(x, y, 33) > 0.985) return { c: '#ffe27a' };
  return { c: shade('#579447', (n - 0.5) * 0.17 + (big - 0.5) * 0.12) };
});
const sandTile = (k) => tile((u, v, x, y) => ({ c: shade('#e2c98f', (noise(x, y, k) - 0.5) * 0.13 + (noise(x >> 3, y >> 2, k) - 0.5) * 0.08) }));
const waterTile = () => tile(() => ({ c: '#245a8c', m: MAT.WATER }));

// Väg: bit 1 = norr (v-1), 2 = öst (u+1), 4 = syd (v+1), 8 = väst (u-1)
function roadTile(mask) {
  const W = 0.17;
  return tile((u, v, x, y) => {
    const curbN = !(mask & 1) && v < W, curbS = !(mask & 4) && v > 1 - W, curbW = !(mask & 8) && u < W, curbE = !(mask & 2) && u > 1 - W;
    const corner = (u < W || u > 1 - W) && (v < W || v > 1 - W);
    if (curbN || curbS || curbW || curbE || corner) {
      const joint = (u * 8) % 1 < 0.14 || (v * 8) % 1 < 0.14;
      const edge = (curbN && v > W - 0.035) || (curbS && v < 1 - W + 0.035) || (curbW && u > W - 0.035) || (curbE && u < 1 - W + 0.035);
      return { c: edge ? '#d8d4c8' : shade('#a8a298', (joint ? -0.13 : 0) + (noise(x, y, mask) - 0.5) * 0.08) };
    }
    const links = [mask & 1, mask & 2, mask & 4, mask & 8].filter(Boolean).length;
    let mark = false;
    if (links <= 2) {
      const alongV = (mask & 5) && Math.abs(u - 0.5) < 0.025 && ((mask & 1 && v < 0.55) || (mask & 4 && v > 0.45)) && (v * 4) % 1 < 0.55;
      const alongU = (mask & 10) && Math.abs(v - 0.5) < 0.025 && ((mask & 8 && u < 0.55) || (mask & 2 && u > 0.45)) && (u * 4) % 1 < 0.55;
      mark = alongU || alongV;
    }
    const zebra = links >= 3 && (((v < 0.14 || v > 0.86) && u > W && u < 1 - W && (u * 9) % 1 < 0.5) || ((u < 0.14 || u > 0.86) && v > W && v < 1 - W && (v * 9) % 1 < 0.5));
    if (mark) return { c: '#e8c84c', m: MAT.ROAD };
    if (zebra) return { c: '#d8d8d0', m: MAT.ROAD };
    const n = noise(x, y, 40);
    return { c: shade('#47454f', (n - 0.5) * 0.14 + (noise(x >> 3, y >> 2, mask) - 0.5) * 0.08), m: MAT.ROAD };
  });
}

const SKIN = ['#f0c09a', '#d89a70', '#a8704c', '#7a4a30'];
const HAIR = ['#2a1a10', '#8a5a20', '#e8c050', '#c03828', '#111', '#e060b0'];
const CLOTHES = ['#ff5964', '#5ad1ff', '#ffd23e', '#9dff6b', '#ff7ad9', '#eeeef4', '#7a5acc', '#2a2a34', '#e08030', '#30a080'];
export const PEOPLE = 14;

// 8 × 15 px gubbe, fyra gångrutor
function person(kind, frame) {
  const p = new Pix(12, 22, 6, 18);
  const boss = { 14: ['#f4f0ff', '#2a1a10'], 15: ['#e0103c', '#111'], 16: ['#1c1c24', '#e8c050'] }[kind];
  const top = boss ? boss[0] : kind === 12 ? '#1d2a50' : kind === 13 ? '#16161c' : CLOTHES[kind % CLOTHES.length];
  const skin = SKIN[(kind * 3) % 4], hair = boss ? boss[1] : HAIR[(kind * 5) % 6];
  const legs = kind % 3 === 0 && kind < 12 ? skin : kind === 12 ? '#141c38' : '#2c3050';
  const step = [0, 1, 0, -1][frame];
  const dot = (x, z, c) => p.dot(0, 0, x, z, c);
  for (let z = 0; z < 4; z++) { dot(-2 + (z < 2 ? step : 0), z + (z === 0 && step > 0 ? 1 : 0), z === 0 ? '#1a1420' : legs); dot(1 - (z < 2 ? step : 0), z + (z === 0 && step < 0 ? 1 : 0), z === 0 ? '#1a1420' : legs); }
  for (let z = 4; z < 10; z++) for (let x = -2; x <= 1; x++) dot(x, z, shade(top, x === 1 ? -0.25 : x === -2 ? 0.15 : 0));
  dot(-3, 8, top); dot(2, 8, shade(top, -0.25)); dot(-3, 6 + (step > 0 ? 1 : 0), skin); dot(-3, 7, top); dot(2, 6 + (step < 0 ? 1 : 0), skin); dot(2, 7, shade(top, -0.25));
  for (let z = 10; z < 14; z++) for (let x = -2; x <= 1; x++) dot(x, z, z === 13 ? hair : skin);
  dot(-2, 12, hair); dot(1, 12, hair); dot(-1, 11, '#222'); dot(1, 11, '#222');
  if (kind % 4 === 1) for (let z = 9; z < 13; z++) { dot(-3, z, hair); dot(2, z, hair); }
  if (kind === 12) { dot(-2, 14, '#1d2a50'); dot(-1, 14, '#1d2a50'); dot(0, 14, '#1d2a50'); dot(1, 14, '#1d2a50'); dot(-1, 8, '#ffd23e'); }
  if (boss) {
    // hatt, guldkedja och (för klänningen) utsvängd kjol
    for (let x = -3; x <= 2; x++) dot(x, 14, kind === 15 ? hair : '#f4f0ff');
    if (kind !== 15) { for (let x = -2; x <= 1; x++) dot(x, 15, '#f4f0ff'); for (let x = -2; x <= 1; x++) dot(x, 14, '#c02050'); }
    dot(-1, 8, '#ffd23e'); dot(0, 8, '#ffd23e'); dot(-1, 7, '#ffd23e');
    if (kind === 15) for (let x = -3; x <= 2; x++) { dot(x, 3, top); dot(x, 4, shade(top, -0.15)); }
  }
  return p;
}

export const CAR_KINDS = ['red', 'blue', 'white', 'black', 'purple', 'green', 'taxi', 'police', 'truck', 'limo', 'bus', 'firetruck', 'ambulance'];
const PAINT = { red: '#c4314b', blue: '#3a7ab5', white: '#e4e6ee', black: '#24242c', purple: '#7a3fa0', green: '#3f8a58', taxi: '#f0b820', police: '#eef0f6', truck: '#c8782c', limo: '#14141a', bus: '#d84c8c', firetruck: '#d03020', ambulance: '#f4f4f8' };
export const carLength = (kind) => (kind === 'bus' || kind === 'limo' ? 0.66 : kind === 'truck' || kind === 'firetruck' ? 0.6 : kind === 'ambulance' ? 0.52 : 0.44);

// dir: 0 = +u, 1 = +v, 2 = -u, 3 = -v
function car(kind, dir) {
  const p = new Pix(64, 56, 32, 38);
  const alongU = dir % 2 === 0, sign = dir < 2 ? 1 : -1;
  const L = carLength(kind), W = ['bus', 'truck', 'firetruck', 'ambulance'].includes(kind) ? 0.24 : 0.21;
  const color = PAINT[kind];
  // box i bilens eget koordinatsystem: l = framåt, w = tvärs
  const box = (l0, l1, w0, w1, z0, z1, fn) => {
    const [a, b] = sign > 0 ? [l0, l1] : [-l1, -l0];
    const u0 = alongU ? a : w0, u1 = alongU ? b : w1, v0 = alongU ? w0 : a, v1 = alongU ? w1 : b;
    p.faceL(u0, u1, v1, z0, z1, (x, y, len) => fn('left', x, y, len));
    p.faceR(u1, v0, v1, z0, z1, (x, y, len) => fn('right', x, y, len));
    p.top(u0, v0, u1, v1, z1, () => fn('top', 0, 0, 0));
  };
  const paint = (face) => ({ c: shade(color, face === 'top' ? 0.18 : face === 'right' ? -0.22 : 0) });
  // vilken synlig sida är fronten/aktern
  const endFace = alongU ? 'right' : 'left';
  const visibleIsFront = sign > 0;
  const body = (face, x, y, len) => {
    if (face === endFace && len) {
      const lamp = (x < 2 || x >= len - 2) && y >= 1 && y <= 2;
      if (lamp) return visibleIsFront ? { c: '#fff6c8', e: '#ffe9a0' } : { c: '#ff4040', e: '#c01818' };
    }
    if (face !== 'top' && face !== endFace) {
      if (kind === 'police' && y === 2) return { c: '#2a5ac8' };
      if (kind === 'taxi' && y === 2) return { c: x % 4 < 2 ? '#222' : '#f8f0c0' };
    }
    return paint(face);
  };
  const glass = (face, x, y) => (face === 'top' ? paint(face) : y < 1 || x % 6 === 0 ? paint(face) : { c: face === 'left' ? '#6a9cc0' : '#4a789c', e: kind === 'bus' || kind === 'limo' ? '#5a4a28' : undefined });
  box(-L / 2, L / 2, -W / 2, W / 2, 2, 8, body);
  if (kind === 'truck') {
    box(L / 2 - 0.18, L / 2 - 0.02, -W / 2, W / 2, 8, 15, glass);
    box(-L / 2, L / 2 - 0.22, -W / 2, W / 2, 8, 19, (face, x, y) => ({ c: shade('#d8dce4', face === 'top' ? 0.1 : face === 'right' ? -0.2 : (x % 5 === 0 ? -0.12 : 0)) }));
  } else if (kind === 'firetruck' || kind === 'ambulance') {
    box(L / 2 - 0.17, L / 2 - 0.02, -W / 2, W / 2, 8, 15, glass);
    box(-L / 2, L / 2 - 0.2, -W / 2, W / 2, 8, 15, (face, x, y) => ({ c: shade(kind === 'ambulance' ? (y === 2 ? '#e03040' : color) : (x % 6 === 0 ? '#e8e8f0' : color), face === 'top' ? 0.1 : face === 'right' ? -0.2 : 0) }));
    if (kind === 'firetruck') box(-L / 2 + 0.02, L / 2 - 0.22, -0.03, 0.03, 15, 18, () => ({ c: '#c8ccd4' }));
    box(L / 2 - 0.13, L / 2 - 0.07, -0.08, 0.08, 15, 17, () => ({ c: '#60a0ff', e: kind === 'firetruck' ? '#ff6020' : '#3070ff', m: MAT.BLINK }));
  } else if (kind === 'bus') box(-L / 2 + 0.02, L / 2 - 0.03, -W / 2, W / 2, 8, 17, glass);
  else box(-L / 2 + 0.11, L / 2 - 0.13, -W / 2 + 0.015, W / 2 - 0.015, 8, 13, glass);
  if (kind === 'taxi') box(-0.04, 0.04, -0.04, 0.04, 13, 16, () => ({ c: '#fff2a0', e: '#e0b040' }));
  if (kind === 'police') { box(-0.035, 0.035, -0.08, 0, 13, 15, () => ({ c: '#ff3030', e: '#ff2020', m: MAT.BLINK })); box(-0.035, 0.035, 0, 0.08, 13, 15, () => ({ c: '#3060ff', e: '#2050ff', m: MAT.BLINK })); }
  // hjul
  for (const l of [-L / 2 + 0.09, L / 2 - 0.09]) {
    const at = sign * l;
    const [u, v] = alongU ? [at, W / 2 + 0.01] : [W / 2 + 0.01, at];
    p.rect(u, v, -3, 0, 6, 4, '#16141c'); p.rect(u, v, -1, 1, 2, 2, '#9a9ca8');
  }
  return p;
}

function boat(kind) {
  const p = new Pix(96, 80, 48, 56);
  const hull = kind ? '#b8323c' : '#e8eaf0';
  p.faceL(-0.55, 0.45, 0.2, 1, 9, (x, y) => ({ c: shade(hull, y < 3 ? -0.3 : 0) }));
  p.faceR(0.45, -0.2, 0.2, 1, 9, (x, y) => ({ c: shade(hull, y < 3 ? -0.45 : -0.2) }));
  p.top(-0.55, -0.2, 0.45, 0.2, 9, () => ({ c: '#b89468' }));
  p.field(0.45, -0.2, 0.75, 0.2, (u, v) => 9 - Math.abs(v) * 8, () => ({ c: shade(hull, -0.05) }));
  p.block(-0.4, -0.13, 0, 0.13, 9, 19, kind ? '#e8e0d0' : '#8ac4e0', kind ? undefined : '#2a4a60');
  p.faceL(-0.36, -0.04, 0.131, 13, 16, (x) => (x % 4 < 2 ? { c: '#2a4a6a', e: '#ffc860' } : null));
  p.rect(-0.2, 0, 0, 19, 1, 16, '#888'); p.dot(-0.2, 0, 0, 35, '#ffd23e', '#ffd23e', MAT.BLINK);
  return p;
}

// Allt som inte är byggnader, namn → pixelbuffert
export function smallSprites() {
  const out = {};
  for (let k = 0; k < 4; k++) out[`grass${k}`] = grassTile(k);
  for (let k = 0; k < 2; k++) out[`sand${k}`] = sandTile(k + 5);
  out.water = waterTile();
  for (let m = 0; m < 16; m++) out[`road${m}`] = roadTile(m);
  const prop = (name, fn) => { const p = new Pix(56, 80, 28, 70); fn(p); out[name] = p; };
  prop('pine0', (p) => pine(p, 0, 0, 1, '#2f6e4a', 3));
  prop('pine1', (p) => pine(p, 0, 0, 0.8, '#3a7d46', 8));
  prop('tree0', (p) => tree(p, 0, 0, 1, '#4a9440', 5));
  prop('palm0', (p) => palm(p, 0, 0, 0.9));
  prop('lamp', (p) => lampPost(p, 0, 0));
  for (let k = 0; k < PEOPLE; k++) for (let f = 0; f < 4; f++) out[`person${k}_${f}`] = person(k, f);
  for (const kind of CAR_KINDS) for (let d = 0; d < 4; d++) out[`car_${kind}_${d}`] = car(kind, d);
  out.boat0 = boat(0); out.boat1 = boat(1);
  for (let k = 0; k < 3; k++) for (let f = 0; f < 4; f++) out[`boss${k}_${f}`] = person(14 + k, f);
  prop('bush', (p) => { for (let i = 0; i < 90; i++) { const x = Math.round((noise(i, 1, 4) - 0.5) * 12), z = Math.round(noise(i, 2, 4) * (8 - Math.abs(x) * 0.6)); p.dot(0, 0, x, z, shade('#3f7f3c', (noise(i, 3, 4) - 0.5) * 0.4 + z / 30), undefined, MAT.FOLIAGE); } });
  prop('flowers', (p) => { const c = ['#ff7ad9', '#ffe27a', '#f4f0ff', '#ff5964']; for (let i = 0; i < 16; i++) { const x = Math.round((noise(i, 1, 9) - 0.5) * 22), y = Math.round((noise(i, 2, 9) - 0.5) * 7); p.dot(0, 0, x, y, '#3f8a3c', undefined, MAT.FOLIAGE); p.dot(0, 0, x, y + 1, c[i % 4], undefined, MAT.FOLIAGE); } });
  prop('rock', (p) => { p.rect(0, 0, -4, 0, 8, 3, '#8a8a90'); p.rect(0, 0, -2, 3, 5, 2, '#a4a4ac'); });
  prop('bench', (p) => { p.rect(0, 0, -6, 3, 12, 2, '#9a6a3a'); p.rect(0, 0, -6, 6, 12, 2, '#8a5a30'); p.rect(0, 0, -5, 0, 1, 6, '#333'); p.rect(0, 0, 4, 0, 1, 6, '#333'); });
  prop('hydrant', (p) => { p.rect(0, 0, -2, 0, 4, 6, '#d8382c'); p.rect(0, 0, -3, 3, 6, 2, '#b82820'); p.rect(0, 0, -1, 6, 2, 2, '#e8504a'); });
  prop('bin', (p) => { p.rect(0, 0, -3, 0, 6, 7, '#3a5a4a'); p.rect(0, 0, -4, 7, 8, 1, '#50786a'); });
  prop('wreck', (p) => { p.rect(0, 0, -12, 0, 12, 6, '#8a2030'); p.rect(0, 0, -9, 6, 7, 4, '#4a6a80'); p.rect(0, 0, 1, 1, 11, 6, '#3a5a90'); p.rect(0, 0, 3, 7, 6, 3, '#2a3040'); for (const x of [-11, -3, 2, 10]) p.rect(0, 0, x, -1, 3, 3, '#16141c'); p.dot(0, 0, 0, 5, '#ffd23e', '#ffb000', MAT.BLINK); });
  prop('heli', (p) => {
    p.rect(0, 0, -10, 20, 20, 9, '#2c3650'); p.rect(0, 0, -13, 22, 3, 5, '#3c4868'); p.rect(0, 0, -8, 23, 8, 5, '#8ac4e0', '#2a5a70');
    p.rect(0, 0, 10, 24, 14, 3, '#242c42'); p.rect(0, 0, 22, 24, 2, 8, '#242c42'); p.rect(0, 0, -1, 29, 2, 3, '#555'); p.rect(0, 0, -8, 17, 16, 1, '#777');
    p.dot(0, 0, 23, 33, '#ff3030', '#ff2020', MAT.BLINK); p.rect(0, 0, -5, 19, 3, 2, '#fff8d0', '#ffffff');
  });
  return out;
}
