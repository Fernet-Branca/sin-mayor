// Pixelkonsten för alla byggnader.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { Pix, rgb, shade, mix, noise, rng, N, MAT, textWidth, eachTextPixel } from './pixel.js';

const WARM = ['#ffd27a', '#ffc25c', '#ffe6a8', '#bfe3ff', '#ffb070'];

// ---------- Väggmaterial ----------
function material(kind, base, seed) {
  const c = rgb(base);
  const jit = (col, a, b, amt = 0.07) => shade(col, (noise(a, b, seed) - 0.5) * amt);
  switch (kind) {
    case 'brick': return (a, b) => {
      const row = Math.floor(b / 3), mortar = b % 3 === 0 || (a + (row % 2) * 3) % 6 === 0;
      return mortar ? shade(c, 0.18) : jit(c, Math.floor((a + (row % 2) * 3) / 6), row, 0.22);
    };
    case 'siding': return (a, b) => (b % 4 === 0 ? shade(c, -0.18) : jit(c, a >> 2, b, 0.05));
    case 'planks': return (a, b) => (a % 5 === 0 ? shade(c, -0.3) : jit(c, a, b >> 3, 0.12));
    case 'metal': return (a, b) => (a % 3 === 0 ? shade(c, -0.15) : a % 3 === 1 ? shade(c, 0.1) : jit(c, a, b >> 2, 0.08));
    case 'stone': return (a, b) => {
      const row = Math.floor(b / 6);
      return b % 6 === 0 || (a + (row % 2) * 5) % 11 === 0 ? shade(c, -0.14) : jit(c, Math.floor((a + (row % 2) * 5) / 11), row, 0.1);
    };
    case 'concrete': return (a, b) => (b % 12 === 0 || a % 14 === 0 ? shade(c, -0.12) : jit(c, a, b, 0.06));
    default: return (a, b) => jit(c, a, b, 0.05);
  }
}

// Vägg med sockel, taklist, fönsterrader och dörr
function facade({ base, mat = 'stucco', height, seed, win = {}, door = false, trim, plinth = true }) {
  const tex = material(mat, base, seed);
  const { w = 4, h = 6, gapX = 4, gapY = 5, start = 5, frame, lit = 0.55, glass = '#22344f', sill = true, none = false } = win;
  const fr = rgb(frame || shade(base, 0.35)), tr = rgb(trim || shade(base, 0.28));
  return (a, b, len) => {
    if (b >= height - 3) return { c: b === height - 1 ? shade(tr, 0.2) : b === height - 3 ? shade(tr, -0.25) : tr };
    if (plinth && b < 3) return { c: shade(base, -0.4 + noise(a, b, seed) * 0.08) };
    // skugga under taklisten och vid marken
    const ao = b >= height - 5 ? -0.22 : b < 6 ? -0.08 : 0;
    if (door) {
      const mid = Math.floor(len / 2), d = a - (mid - 4);
      if (d >= 0 && d < 8 && b >= 0 && b < 14) {
        if (d === 0 || d === 7 || b === 13) return { c: fr };
        const lamp = b === 11 && (d === 3 || d === 4);
        return { c: d === 4 ? '#1c120d' : '#3a2418', e: lamp ? '#ffcf70' : undefined };
      }
      if (b === 15 && d >= -2 && d < 10) return { c: shade(tr, -0.1) };
    }
    if (!none) {
      const count = Math.floor((len - gapX) / (w + gapX));
      const margin = Math.floor((len - count * (w + gapX) + gapX) / 2);
      const xx = a - margin, yy = b - start;
      if (xx >= 0 && yy >= -1) {
        const col = Math.floor(xx / (w + gapX)), row = Math.floor(yy / (h + gapY));
        const lx = xx - col * (w + gapX), ly = yy - row * (h + gapY);
        const fits = col < count && start + row * (h + gapY) + h < height - 4;
        const doorHere = door && row === 0 && Math.abs(a - len / 2) < 8;
        if (fits && !doorHere && lx < w) {
          if (sill && ly === -1) return { c: shade(fr, 0.1) };
          if (ly >= 0 && ly < h) {
            if (ly === h - 1 || (w > 3 && lx === Math.floor(w / 2))) return { c: fr };
            const on = noise(col + seed, row, len) < lit;
            const curtain = noise(row, col, seed + 3) < 0.3 && lx === 0;
            const light = WARM[Math.floor(noise(col, row, seed + 7) * WARM.length)];
            const reflect = (lx + ly) % 5 === 0 ? 0.22 : 0;
            return { c: shade(glass, reflect), e: on ? (curtain ? shade(light, -0.45) : ly < 2 ? shade(light, -0.2) : light) : undefined };
          }
        }
      }
    }
    return { c: shade(tex(a, b), ao) };
  };
}

// Glasfasad
function curtain({ base, height, seed, lit = 0.45, glow = '#cfeaff' }) {
  const c = rgb(base);
  return (a, b) => {
    if (b >= height - 3 || b < 3) return { c: shade(c, b < 3 ? -0.45 : 0.3) };
    if (a % 6 === 0 || b % 7 === 0) return { c: shade(c, -0.35) };
    const cell = noise(Math.floor(a / 6) + seed, Math.floor(b / 7), 5);
    const g = mix(shade(c, -0.25), shade(c, 0.45), (b / height) * 0.7 + (((a + b) % 23) < 4 ? 0.35 : 0));
    return { c: g, e: cell < lit ? shade(cell < lit * 0.2 ? '#ffd890' : glow, -0.32 - noise(a >> 1, b, seed) * 0.18) : undefined };
  };
}

const darker = (fn, f = -0.14) => (a, b, len) => { const r = fn(a, b, len); return r && { ...r, c: shade(r.c, f) }; };

function walls(p, u0, v0, u1, v1, z0, z1, opts, roofFn) {
  const make = opts.glassy ? curtain : facade;
  const left = make({ ...opts, height: z1 - z0 });
  const right = make({ ...opts, height: z1 - z0, seed: opts.seed + 11, door: false });
  p.box(u0, v0, u1, v1, z0, z1, { left, right: darker(right), top: roofFn });
}

// Platt tak med bröstning, grus och prylar
function flatRoof(color, u0, v0, u1, v1, seed) {
  const c = rgb(color);
  return (u, v, x, y) => {
    const edge = Math.min(u - u0, v - v0, u1 - u, v1 - v);
    if (edge < 0.05) return { c: shade(c, 0.35) };
    if (edge < 0.09 && (u - u0 < 0.09 || v - v0 < 0.09)) return { c: shade(c, -0.35) };
    return { c: shade(c, (noise(x, y, seed) - 0.5) * 0.14) };
  };
}

function roofStuff(p, u0, v0, u1, v1, z, r, amount) {
  for (let i = 0; i < amount; i++) {
    const u = u0 + 0.12 + r() * Math.max(0, u1 - u0 - 0.45), v = v0 + 0.12 + r() * Math.max(0, v1 - v0 - 0.45);
    const k = r();
    if (k < 0.5) { p.block(u, v, u + 0.22, v + 0.18, z, z + 5, '#a9adb5'); p.top(u + 0.04, v + 0.04, u + 0.18, v + 0.14, z + 5, (a, b, x) => ({ c: x % 2 ? '#555a63' : '#8a8f98' })); }
    else if (k < 0.75) p.block(u, v, u + 0.3, v + 0.3, z, z + 9, '#8d8a86');
    else if (k < 0.9) { p.rect(u + 0.1, v + 0.1, -1, z, 2, 14, '#777'); p.rect(u + 0.1, v + 0.1, -4, z + 10, 8, 1, '#999'); p.dot(u + 0.1, v + 0.1, 0, z + 15, '#ff4040', '#ff4040'); }
    else { p.block(u, v, u + 0.28, v + 0.28, z + 4, z + 15, '#7a5236'); p.rect(u + 0.05, v + 0.25, 0, z, 1, 5, '#333'); p.rect(u + 0.25, v + 0.25, 0, z, 1, 5, '#333'); }
  }
}

const tiles = (color, seed) => (u, v, z) => {
  const row = Math.floor(z / 3), col = Math.floor((u + v) * 14 + (row % 2) * 0.5) + Math.floor((u - v) * 3);
  return { c: z % 3 < 0.8 ? shade(color, -0.22) : shade(color, (noise(col, row, seed) - 0.5) * 0.22) };
};

// Valmat tak med gavelnock
function hipRoof(p, u0, v0, u1, v1, z, rise, color, seed) {
  const o = 0.06;
  const half = Math.min(u1 - u0, v1 - v0) / 2 + o;
  p.field(u0 - o, v0 - o, u1 + o, v1 + o, (u, v) => z + rise * Math.max(0, Math.min(u - u0 + o, u1 + o - u, v - v0 + o, v1 + o - v, half) / half), tiles(color, seed));
  p.solid(u0, v0, u1, v1, z + rise * 0.6);
}

// ---------- Skyltar ----------
// Skylt målad på vänstra väggen (följer perspektivet). Går texten inte in får den stå på taket.
function wallSign(p, u0, u1, v, height, text, neon, z) {
  const len = Math.round((u1 - u0) * 32);
  const s = textWidth(text, 2) + 6 <= len ? 2 : 1;
  const w = textWidth(text, s) + 6, h = 5 * s + 6;
  if (w > len || height < h + 3) return roofSign(p, (u0 + u1) / 2, v - 0.1, z, text, neon);
  const a0 = Math.floor((len - w) / 2), b0 = height - h - 1;
  const lit = new Set();
  eachTextPixel(text, s, (x, y) => lit.add(`${x + 3},${y + 3}`));
  for (let a = 0; a < w; a++) {
    const [x, y] = p.P(u0 + (a0 + a + 0.5) / 32, v);
    for (let b = 0; b < h; b++) {
      const py = Math.floor(y) - (b0 + b) - 1, row = h - 1 - b;
      const on = lit.has(`${a},${row}`), border = a === 0 || a === w - 1 || b === 0 || b === h - 1;
      p.set(x, py, on ? shade(neon, 0.35) : border ? shade(neon, -0.35) : '#161020', N.left, b0 + b);
      if (on) p.glow(x, py, neon, MAT.NEON);
      else if (border) p.glow(x, py, shade(neon, -0.3), MAT.BLINK);
    }
  }
  p.light((u0 + u1) / 2, v + 0.25, b0 + h / 2, neon, 1.5, 0.8);
}

function roofSign(p, u, v, z, text, neon, scale) {
  const s = scale || (textWidth(text, 2) < 56 ? 2 : 1);
  const w = textWidth(text, s) + 6, h = 5 * s + 6, x0 = -Math.floor(w / 2);
  p.rect(u, v, x0 + 3, z, 1, 5, '#555'); p.rect(u, v, x0 + w - 4, z, 1, 5, '#555');
  p.rect(u, v, x0, z + 4, w, h, '#161020');
  for (let i = 0; i < w; i++) for (const j of [0, h - 1]) p.dot(u, v, x0 + i, z + 4 + j, shade(neon, -0.3), shade(neon, -0.2), MAT.BLINK);
  eachTextPixel(text, s, (x, y) => p.dot(u, v, x0 + 3 + x, z + 4 + h - 4 - y, shade(neon, 0.35), neon, MAT.NEON));
  p.light(u, v + 0.2, z + 4 + h / 2, neon, 1.7, 0.8);
}

// Neonrör längs takkanten
function neonEdge(p, u0, v0, u1, v1, z, color, mat = MAT.NEON) {
  const nl = Math.round((u1 - u0) * 32), nr = Math.round((v1 - v0) * 32);
  for (let a = 0; a < nl; a++) {
    const [x, y] = p.P(u0 + (a + 0.5) / 32, v1);
    for (let b = 1; b <= 2; b++) { p.set(x, y - z - b, shade(color, 0.3), N.left, z + b); p.glow(x, y - z - b, color, mat); }
  }
  for (let a = 0; a < nr; a++) {
    const [x, y] = p.P(u1, v1 - (a + 0.5) / 32);
    for (let b = 1; b <= 2; b++) { p.set(x, y - z - b, shade(color, 0.1), N.right, z + b); p.glow(x, y - z - b, color, mat); }
  }
}

// Markis ovanför bottenvåningen
function awning(p, u0, u1, v, z, c1, c2 = '#f4ecdc') {
  const len = Math.round((u1 - u0) * 32);
  for (let a = 0; a < len; a++) {
    for (let k = 0; k < 6; k++) {
      const [x, y] = p.P(u0 + (a + 0.5) / 32, v + k / 40);
      p.set(x, y - z + k, Math.floor(a / 4) % 2 ? c2 : c1, [0, 0.5, 0.86], z - k);
      if (k === 5) { p.set(x, y - z + k + 1, shade(Math.floor(a / 4) % 2 ? c2 : c1, -0.3), N.left, z - 6); }
    }
  }
}

// Skyltfönster
function storefront(p, u0, u1, v, glow) {
  const len = Math.round((u1 - u0) * 32);
  p.faceL(u0, u1, v + 0.001, 3, 13, (a, b) => {
    if (a < 3 || a > len - 4 || Math.abs(a - len / 2) < 6) return null;
    if (b === 0 || b === 9 || (a - 3) % 9 === 0) return { c: '#d8d2c4' };
    const goods = b < 4 && noise(a >> 1, b >> 1, len) > 0.45;
    return { c: goods ? shade(glow, -0.5) : (a + b) % 11 < 2 ? '#5a7a9a' : '#243a58', e: goods ? shade(glow, -0.35) : shade('#ffdfa0', -0.55) };
  });
  p.light((u0 + u1) / 2, v + 0.3, 8, '#ffdca0', 1.1, 0.55);
}

// ---------- Naturelement ----------
export function tree(p, u, v, size = 1, color = '#3c8a48', seed = 1) {
  p.rect(u, v, -1, 0, 3, Math.round(9 * size), '#5c3d28');
  const blobs = [[0, 17, 9], [-6, 14, 6], [6, 14, 6], [-3, 22, 6], [4, 21, 5]];
  for (const [bx, bz, br] of blobs) {
    const r = br * size;
    for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
      if (x * x + z * z > r * r) continue;
      const lightness = (z - x) / (r * 2.6) + (noise(x + bx, z + bz, seed) - 0.5) * 0.45;
      p.dot(u, v, Math.round(bx * size + x), Math.round(bz * size + z), shade(color, lightness * 0.6 - 0.04), undefined, MAT.FOLIAGE);
    }
  }
}

export function pine(p, u, v, size = 1, color = '#2f6e4a', seed = 1) {
  p.rect(u, v, -1, 0, 3, 5, '#53372a');
  for (let k = 0; k < 4; k++) {
    const base = 4 + k * 6 * size, w = (12 - k * 2.4) * size;
    for (let z = 0; z < 10 * size; z++) {
      const half = Math.round(w * (1 - z / (10 * size)));
      for (let x = -half; x <= half; x++) {
        const l = (x < 0 ? 0.1 : -0.14) + (noise(x, z + k * 9, seed) - 0.5) * 0.25 - (z === 0 ? 0.15 : 0);
        p.dot(u, v, x, Math.round(base + z), shade(color, l), undefined, MAT.FOLIAGE);
      }
    }
  }
}

export function palm(p, u, v, size = 1) {
  const h = Math.round(34 * size);
  let dx = 0;
  for (let z = 0; z < h; z++) {
    dx = Math.round(Math.sin(z / h * 1.7) * 5);
    p.rect(u, v, dx - 1, z, 3, 1, z % 4 === 0 ? '#6b4428' : '#96683c');
  }
  for (const [ax, ay, len] of [[-1, 0.1, 17], [1, 0.1, 17], [-0.8, 0.7, 13], [0.8, 0.7, 13], [0.1, 1, 10], [-0.9, -0.4, 14], [0.9, -0.4, 14]]) {
    for (let i = 0; i < len * size; i++) {
      const x = dx + Math.round(ax * i), z = h + Math.round(ay * i - (i * i) / 16);
      p.rect(u, v, x, z, 2, 2, i < len * 0.55 ? '#35a35c' : '#238048', undefined, MAT.FOLIAGE);
      if (i % 2) p.dot(u, v, x, z - 1, '#1d6b3c', undefined, MAT.FOLIAGE);
    }
  }
  p.rect(u, v, dx - 2, h - 2, 3, 3, '#8a5a24'); p.rect(u, v, dx + 1, h - 3, 3, 3, '#7a4a1c');
}

export function lampPost(p, u, v) {
  p.rect(u, v, 0, 0, 1, 22, '#3a3d48');
  p.rect(u, v, -1, 0, 3, 2, '#2a2c34');
  p.rect(u, v, -2, 22, 5, 2, '#444856');
  p.rect(u, v, -1, 20, 3, 2, '#ffedb0', '#ffdf8a');
}

// ---------- Mark ----------
function paved(p, n, color, seed) {
  p.top(0, 0, n, n, 0, (u, v, x, y) => {
    const tile = (u * 5) % 1 < 0.08 || (v * 5) % 1 < 0.08;
    const edge = u < 0.03 || v < 0.03 || u > n - 0.03 || v > n - 0.03;
    return { c: edge ? shade(color, -0.25) : shade(color, (tile ? -0.12 : 0) + (noise(x, y, seed) - 0.5) * 0.09) };
  });
}
function grass(p, n, color, seed, flowers = 0) {
  p.top(0, 0, n, n, 0, (u, v, x, y) => {
    if (flowers && noise(x, y, seed + 5) < flowers) return { c: ['#ff7ad9', '#ffd23e', '#ffffff'][Math.floor(noise(y, x, seed) * 3)] };
    return { c: shade(color, (noise(x >> 1, y, seed) - 0.5) * 0.2 + (noise(x >> 3, y >> 2, seed) - 0.5) * 0.14) };
  });
}
function water(p, u0, v0, u1, v1, z) {
  p.top(u0, v0, u1, v1, z, (u, v, x, y) => ({ c: noise(x >> 2, y, 3) < 0.15 ? '#5cc4e8' : '#3aa6d6', m: MAT.WATER }));
}
function fence(p, u0, v0, u1, v1, color, h = 9) {
  const post = (a, b) => (a % 6 === 0 || b === h - 2 || b === h - 5 ? { c: color } : null);
  p.faceL(u0, u1, v1, 0, h, post);
  p.faceR(u1, v0, v1, 0, h, post);
}

// ---------- Särskilda byggnader ----------
const SPECIAL = {
  park(p, n, def, r, seed) {
    grass(p, n, '#58a04c', seed, 0.012);
    p.top(0.42 * n, 0, 0.56 * n, n, 0, (u, v, x, y) => ({ c: shade('#cbb892', (noise(x, y, 2) - 0.5) * 0.2) }));
    tree(p, 0.22 * n, 0.32 * n, 0.85, '#3c8a48', seed); tree(p, 0.78 * n, 0.45 * n, 0.95, '#4a9440', seed + 1); tree(p, 0.2 * n, 0.8 * n, 0.65, '#2f7d46', seed + 2);
    p.block(0.62 * n, 0.72 * n, 0.82 * n, 0.76 * n, 3, 5, '#8a5a33');
    lampPost(p, 0.6 * n, 0.2 * n);
    p.light(0.6 * n, 0.2 * n, 20, '#ffdca0', 1.3, 0.7);
  },
  palm(p, n) {
    p.top(0.2, 0.2, 0.8, 0.8, 0, (u, v, x, y) => ({ c: shade('#dcc48c', (noise(x, y, 9) - 0.5) * 0.2) }));
    palm(p, 0.5, 0.52);
  },
  fountain(p, n, def, r, seed) {
    paved(p, n, '#bdb4a5', seed);
    p.box(0.5, 0.5, 1.5, 1.5, 0, 6, { left: facade({ base: '#a49c8e', mat: 'stone', height: 6, seed, win: { none: true }, plinth: false }), right: darker(facade({ base: '#a49c8e', mat: 'stone', height: 6, seed, win: { none: true }, plinth: false })) });
    water(p, 0.55, 0.55, 1.45, 1.45, 6);
    p.block(0.92, 0.92, 1.08, 1.08, 6, 24, '#d8d2c4');
    for (let i = 0; i < 90; i++) {
      const dx = Math.round((r() - 0.5) * 30), z = Math.round(26 - (dx * dx) / 20 - r() * 6);
      p.dot(1, 1, dx, Math.max(7, z), '#dff6ff', '#5fc8ff', MAT.BLINK);
    }
    p.light(1, 1, 14, '#5fc8ff', 2, 0.9);
    lampPost(p, 0.18, 1.8); lampPost(p, 1.8, 0.18);
  },
  pool(p, n, def, r, seed) {
    paved(p, n, '#ddd6c6', seed);
    water(p, 0.45, 0.45, 1.55, 1.55, 1);
    p.light(1, 1, 3, '#3fd0ff', 1.8, 1);
    for (let i = 0; i < 4; i++) { const u = 0.35 + i * 0.4; p.block(u, 1.7, u + 0.24, 1.88, 0, 3, i % 2 ? '#ff5964' : '#ffd23e'); }
    for (const u of [0.55, 1.25]) { p.rect(u, 0.22, 0, 0, 1, 16, '#ddd'); p.field(u - 0.22, 0.02, u + 0.22, 0.44, (a, b) => 20 - Math.hypot(a - u, b - 0.22) * 18, () => ({ c: '#ff5964' })); }
    palm(p, 1.8, 0.25, 0.9);
  },
  beach(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, (u, v, x, y) => ({ c: shade('#ead29a', (noise(x, y, seed) - 0.5) * 0.14) }));
    fence(p, 0.05, 0.05, n - 0.05, n - 0.05, '#a9793f', 11);
    for (let i = 0; i < 5; i++) {
      const u = 0.3 + r() * 1.3, v = 0.3 + r() * 1.3, c = ['#ff5964', '#5ad1ff', '#ffd23e', '#ff7ad9'][i % 4];
      p.rect(u, v, 0, 0, 1, 14, '#8a5a33');
      p.field(u - 0.2, v - 0.2, u + 0.2, v + 0.2, (a, b) => 18 - Math.hypot(a - u, b - v) * 22, (a, b) => ({ c: Math.floor(Math.atan2(b - v, a - u) * 2.5) % 2 ? c : '#fff6e0' }));
      p.block(u + 0.16, v + 0.1, u + 0.42, v + 0.22, 0, 2, shade(c, 0.3));
    }
    walls(p, 1.5, 0.15, 1.9, 0.55, 0, 16, { base: '#b0874c', mat: 'planks', seed, win: { none: true } });
    hipRoof(p, 1.5, 0.15, 1.9, 0.55, 16, 9, '#d8b060', seed);
    palm(p, 0.25, 0.35);
  },
  farm(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, (u, v, x, y) => {
      const row = (v * 7) % 1 < 0.45;
      const half = u > n * 0.55;
      if (row && noise(x, y, seed) > 0.25) return { c: shade(half ? '#e8c34c' : '#64ad3c', (noise(x, y, 3) - 0.5) * 0.35), m: MAT.FOLIAGE };
      return { c: shade('#7a5230', (noise(x, y, seed) - 0.5) * 0.2) };
    });
    walls(p, 0.2, 0.2, 1.2, 1.1, 0, 24, { base: '#b0432f', mat: 'planks', seed, door: true, win: { w: 4, h: 5, lit: 0.3, frame: '#f0e6d0' } });
    hipRoof(p, 0.2, 0.2, 1.2, 1.1, 24, 17, '#6a3a2c', seed);
    p.block(1.45, 0.3, 1.8, 0.65, 0, 34, '#c4c8cc'); p.field(1.45, 0.3, 1.8, 0.65, (u, v) => 34 + Math.max(0, 9 - Math.hypot(u - 1.625, v - 0.475) * 45), () => ({ c: '#a8434a' }));
    p.solid(1.45, 0.3, 1.8, 0.65, 34);
    for (let i = 0; i < 4; i++) p.block(0.3 + i * 0.22, 1.35, 0.46 + i * 0.22, 1.5, 0, 6, '#d8b24a');
    fence(p, 0.03, 0.03, n - 0.03, n - 0.03, '#8a6a44', 7);
  },
  greenhouse(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, (u, v, x, y) => ({ c: shade('#54452f', (noise(x, y, seed) - 0.5) * 0.25) }));
    for (const v of [0.12, 0.75, 1.38]) {
      p.box(0.15, v, 1.85, v + 0.46, 0, 10, {
        left: (a, b) => (a % 9 === 0 || b === 9 ? { c: '#d8ead8' } : b < 6 && noise(a, b, seed) > 0.4 ? { c: '#2f8a38', e: b < 3 ? '#3a1060' : undefined } : { c: '#8fc4a4', e: '#2c0f4a' }),
        right: (a, b) => (a % 9 === 0 || b === 9 ? { c: '#bcd4bc' } : { c: b < 6 ? '#2a7030' : '#70a488', e: '#22083a' }),
      });
      p.field(0.15, v, 1.85, v + 0.46, (u, w) => 10 + Math.sin(((w - v) / 0.46) * Math.PI) * 8, (u, w) => ({ c: (u * 7) % 1 < 0.12 ? '#e8f4e8' : '#a8dcc0', e: (u * 7) % 1 < 0.12 ? undefined : '#3a1468' }));
      p.light(1, v + 0.5, 8, '#b23eff', 1.2, 0.7);
    }
  },
  solar(p, n, def, r, seed) {
    grass(p, n, '#8c8458', seed);
    for (let u = 0.18; u < n - 0.6; u += 0.7) for (let v = 0.18; v < n - 0.4; v += 0.56) {
      p.rect(u + 0.28, v + 0.2, 0, 0, 2, 6, '#666');
      p.field(u, v, u + 0.56, v + 0.38, (a, b) => 12 - ((b - v) / 0.38) * 9, (a, b) => ({ c: ((a - u) * 11) % 1 < 0.12 || ((b - v) * 8) % 1 < 0.14 ? '#c8d4ea' : mix('#1c3468', '#4a76c4', Math.max(0, 1 - Math.abs(a - u - (b - v)) * 4)) }));
    }
    fence(p, 0.03, 0.03, n - 0.03, n - 0.03, '#777', 6);
  },
  trailers(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, (u, v, x, y) => ({ c: shade('#93865f', (noise(x, y, seed) - 0.5) * 0.3) }));
    for (const [u, v, col] of [[0.15, 0.2, '#d9d3c0'], [1.1, 0.18, '#8fb8c4'], [0.18, 1.2, '#d98c7a'], [1.12, 1.18, '#c9c27a']]) {
      walls(p, u, v, u + 0.72, v + 0.42, 3, 18, { base: col, mat: 'metal', seed: seed + u * 10, plinth: false, win: { w: 5, h: 5, start: 5, gapX: 5, lit: 0.6 } }, flatRoof(shade(col, 0.2), u, v, u + 0.72, v + 0.42, 3));
      p.rect(u + 0.12, v + 0.42, 0, 0, 3, 3, '#222'); p.rect(u + 0.6, v + 0.42, 0, 0, 3, 3, '#222');
      p.light(u + 0.36, v + 0.6, 8, '#ffcf70', 0.7, 0.5);
    }
    tree(p, 0.98, 0.92, 0.55, '#5a8a3c', seed);
  },
  dump(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, (u, v, x, y) => ({ c: shade('#6a5a3e', (noise(x, y, seed) - 0.5) * 0.35) }));
    const hills = [[0.6, 0.6, 16], [1.35, 0.8, 22], [0.8, 1.4, 13]];
    for (const [cu, cv, hh] of hills) p.field(cu - 0.45, cv - 0.45, cu + 0.45, cv + 0.45, (u, v) => Math.max(0, hh * (1 - Math.hypot(u - cu, v - cv) / 0.45)), (u, v) => {
      const k = noise(Math.floor(u * 22), Math.floor(v * 22), seed);
      return { c: ['#4a4a4a', '#8a7a5a', '#b05a3c', '#5a7a8a', '#d8d4cc', '#3f6b3f', '#5c4a36', '#6b5a40'][Math.floor(k * 8)] };
    });
    fence(p, 0.03, 0.03, n - 0.03, n - 0.03, '#7a7a70', 10);
  },
  statue(p, n, def, r, seed) {
    paved(p, n, '#bdb4a5', seed);
    p.block(0.22, 0.22, 0.78, 0.78, 0, 5, '#8f8a80'); p.block(0.32, 0.32, 0.68, 0.68, 5, 18, '#b4ae a2'.replace(' ', ''));
    const g = '#e0b03e', d = '#a87c22', l = '#fff0a0';
    p.rect(0.5, 0.5, -4, 18, 3, 12, d); p.rect(0.5, 0.5, 1, 18, 3, 12, g);
    p.rect(0.5, 0.5, -5, 30, 11, 13, g); p.rect(0.5, 0.5, -5, 30, 3, 13, l);
    p.rect(0.5, 0.5, -3, 43, 7, 7, g); p.rect(0.5, 0.5, -3, 48, 7, 2, d);
    p.rect(0.5, 0.5, 6, 38, 3, 13, g); p.rect(0.5, 0.5, 6, 51, 3, 4, l, '#ffe060');
    p.rect(0.5, 0.5, -8, 32, 3, 9, d);
    p.light(0.5, 0.95, 8, '#ffd870', 1.6, 1.1);
  },
  sign(p, n, def) {
    p.top(0.25, 0.25, 0.75, 0.75, 0, () => ({ c: '#8d8a80' }));
    p.rect(0.5, 0.5, -1, 0, 3, 24, '#555');
    roofSign(p, 0.5, 0.5, 22, def.look.sign, def.look.neon, 2);
    for (let z = 8; z < 22; z += 4) p.dot(0.5, 0.5, 3, z, '#fff', def.look.neon, MAT.BLINK);
  },
  billboard(p, n) {
    p.top(0.2, 0.2, 0.8, 0.8, 0, () => ({ c: '#8d8a80' }));
    const u = 0.5, v = 0.5;
    p.rect(u, v, -22, 0, 3, 24, '#555'); p.rect(u, v, 20, 0, 3, 24, '#555');
    p.rect(u, v, -30, 22, 61, 30, '#333'); p.rect(u, v, -28, 24, 57, 26, '#f0e8d2');
    p.rect(u, v, -25, 27, 16, 19, '#e8a888'); p.rect(u, v, -26, 42, 18, 6, '#4a2a18'); p.rect(u, v, -22, 39, 3, 2, '#222'); p.rect(u, v, -15, 39, 3, 2, '#222'); p.rect(u, v, -22, 31, 10, 3, '#b3263c'); p.rect(u, v, -20, 31, 6, 1, '#fff');
    eachTextPixel(tr('VÄLJ'), 2, (x, y) => p.dot(u, v, -4 + x, 46 - y, '#b3263c', '#c02038'));
    eachTextPixel(tr('MIG!'), 2, (x, y) => p.dot(u, v, -4 + x, 35 - y, '#1f4a8a', '#2060c0'));
    for (const dx of [-24, -8, 8, 24]) { p.rect(u, v, dx, 52, 1, 3, '#555'); p.rect(u, v, dx - 1, 55, 3, 2, '#ffe9a0', '#ffe080'); }
    p.light(0.5, 0.7, 40, '#ffe6b0', 1.3, 0.8);
  },
  spire(p, n, def, r, seed) {
    paved(p, n, '#5a5266', seed);
    const tiers = [[0.2, 0, 70], [0.55, 70, 130], [0.95, 130, 176], [1.25, 176, 202]];
    for (const [i, [ins, z0, z1]] of tiers.entries()) {
      walls(p, ins, ins, n - ins, n - ins, z0, z1, { base: '#4a3478', glassy: true, seed: seed + i, lit: 0.55, glow: '#ff8ad8' }, flatRoof('#2a1a48', ins, ins, n - ins, n - ins, seed));
      neonEdge(p, ins, ins, n - ins, n - ins, z1 - 3, i % 2 ? '#5ad1ff' : '#ff3ea5');
      p.light(n - ins, n - ins, z1, i % 2 ? '#5ad1ff' : '#ff3ea5', 3, 1);
    }
    p.rect(1.5, 1.5, -1, 202, 3, 30, '#ddd');
    p.rect(1.5, 1.5, -3, 232, 7, 7, '#ff3ea5', '#ff3ea5', MAT.BLINK);
    roofSign(p, 1.5, 2.5, 70, def.look.sign, def.look.neon, 2);
    for (const [u, v] of [[0.15, 2.85], [2.85, 0.15], [2.85, 2.85]]) palm(p, u, v);
  },
  ferris(p, n, def, r, seed) {
    paved(p, n, '#c9a878', seed);
    for (const [u, v, col] of [[0.3, 2.0, '#e55c8a'], [1.9, 2.25, '#3aa6c9'], [2.25, 0.5, '#ffd23e'], [0.35, 0.4, '#9dff6b']]) {
      walls(p, u, v, u + 0.5, v + 0.45, 0, 12, { base: '#f4ecd8', mat: 'planks', seed, win: { none: true } });
      p.field(u - 0.05, v - 0.05, u + 0.55, v + 0.5, (a, b) => 24 - Math.max(Math.abs(a - u - 0.25) * 40, Math.abs(b - v - 0.22) * 44), (a, b) => ({ c: Math.floor(Math.atan2(b - v - 0.22, a - u - 0.25) * 3) % 2 ? col : '#fff6e0' }));
      p.light(u + 0.25, v + 0.6, 10, col, 1.2, 0.7);
    }
    // Hjulets ställning; själva hjulet snurrar och ritas av renderaren
    for (const s of [-1, 1]) for (let z = 0; z < 72; z++) p.rect(1.2, 1.2, Math.round(s * (20 - z / 3.6)) - 1, z, 3, 1, '#b8bcc8');
    p.rect(1.2, 1.2, -3, 70, 7, 6, '#e8e8f0');
    roofSign(p, 2.8, 2.85, 6, def.look.sign, def.look.neon, 1);
  },
  stadium(p, n, def, r, seed) {
    paved(p, n, '#9a968c', seed);
    walls(p, 0.1, 0.1, 2.9, 2.9, 0, 40, { base: '#b8bcc8', mat: 'concrete', seed, door: true, win: { w: 6, h: 10, gapX: 5, gapY: 8, lit: 0.7 } });
    p.top(0.1, 0.1, 2.9, 2.9, 40, (u, v, x, y) => {
      const d = Math.min(u - 0.1, v - 0.1, 2.9 - u, 2.9 - v);
      if (d < 0.5) return { c: noise(x, y, 4) > 0.55 ? ['#ff5964', '#5ad1ff', '#ffd23e', '#eee'][Math.floor(noise(y, x, 8) * 4)] : shade('#6a7084', ((d * 9) % 1) * 0.3) };
      const line = Math.abs(u - 1.5) < 0.025 || Math.abs(Math.hypot(u - 1.5, v - 1.5) - 0.3) < 0.025 || d < 0.56;
      return { c: line ? '#f4f4ea' : shade('#3f9a52', Math.floor(u * 5) % 2 ? 0.06 : -0.04), e: line ? '#304030' : '#0c2412' };
    });
    for (const [u, v] of [[0.15, 2.85], [2.85, 0.15], [0.15, 0.15], [2.85, 2.85]]) {
      p.rect(u, v, -1, 40, 2, 34, '#666'); p.rect(u, v, -6, 74, 13, 7, '#eee', '#fffbe8');
      p.light(u, v, 72, '#f4f8ff', 3.2, 0.7);
    }
    roofSign(p, 1.5, 2.95, 30, def.look.sign, def.look.neon, 2);
  },
  harbor(p, n, def, r, seed) {
    p.box(0.05, 0.05, n - 0.05, n - 0.05, 0, 5, { left: (a, b) => ({ c: a % 12 < 3 ? '#3a2c1c' : '#59432c' }), right: (a, b) => ({ c: a % 12 < 3 ? '#2c2014' : '#453322' }), top: (u, v, x, y) => ({ c: shade('#96785a', ((v * 9) % 1 < 0.12 ? -0.3 : (noise(Math.floor(v * 9), x >> 3, seed) - 0.5) * 0.2)) }) });
    const u1 = n * 0.62;
    walls(p, 0.2, 0.2, u1, u1 * 0.85, 5, 30, { base: def.look.wall, mat: 'metal', seed, door: true, win: { w: 5, h: 5, lit: 0.4 } });
    hipRoof(p, 0.2, 0.2, u1, u1 * 0.85, 30, 10, def.look.roof, seed);
    for (let i = 0; i < 7; i++) {
      const u = 0.2 + r() * (n - 0.8), v = n * 0.68 + r() * (n * 0.18);
      p.block(u, v, u + 0.32, v + 0.2, 5, 14, ['#b5433f', '#3a7a9a', '#c9a13b', '#4a8a50'][i % 4]);
    }
    const cu = n - 0.3, cv = 0.35;
    p.rect(cu, cv, -2, 5, 4, 52, '#d9a13b'); for (let z = 8; z < 56; z += 6) p.rect(cu, cv, -2, z, 4, 1, '#8a6420');
    p.rect(cu, cv, -34, 56, 40, 3, '#d9a13b'); p.rect(cu, cv, -28, 36, 1, 20, '#222'); p.rect(cu, cv, -32, 30, 9, 7, '#b5433f');
    p.dot(cu, cv, 0, 59, '#ff4040', '#ff4040', MAT.BLINK);
    p.light(n / 2, n - 0.2, 16, '#ffcf80', 1.8, 0.7);
    if (def.look.sign) roofSign(p, u1 / 2, u1 * 0.85, 30, def.look.sign, def.look.neon, 1);
  },
  airport(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, (u, v, x, y) => {
      if (v > 2.2 && v < 2.8) return { c: Math.abs(v - 2.5) < 0.02 && (u * 4) % 1 < 0.5 ? '#f4f4ea' : shade('#3c3e46', (noise(x, y, 1) - 0.5) * 0.15), m: MAT.ROAD };
      return { c: shade('#63666e', (noise(x, y, seed) - 0.5) * 0.1) };
    });
    for (let u = 0.2; u < n; u += 0.35) { p.dot(u, 2.82, 0, 1, '#ffd23e', '#ffc020', MAT.BLINK); p.dot(u, 2.18, 0, 1, '#5ad1ff', '#30a0ff', MAT.BLINK); }
    walls(p, 0.15, 0.15, 2.45, 1.05, 0, 28, { base: '#b9bcc6', glassy: true, seed, lit: 0.8 }, flatRoof('#777c8c', 0.15, 0.15, 2.45, 1.05, seed));
    roofStuff(p, 0.15, 0.15, 2.45, 1.05, 28, r, 4);
    p.block(2.55, 0.2, 2.8, 0.45, 0, 58, '#c4c6ce'); walls(p, 2.45, 0.1, 2.9, 0.55, 58, 74, { base: '#5a8ab0', glassy: true, seed: seed + 2, lit: 1 }, flatRoof('#444', 2.45, 0.1, 2.9, 0.55, 1));
    p.dot(2.67, 0.32, 0, 80, '#ff4040', '#ff4040', MAT.BLINK); p.rect(2.67, 0.32, 0, 74, 1, 6, '#999');
    // Flygplan på plattan
    p.block(0.6, 1.55, 1.9, 1.75, 6, 14, '#eef0f8'); p.block(1.05, 1.15, 1.35, 2.15, 8, 10, '#d4d8e4'); p.block(0.6, 1.58, 0.78, 1.72, 14, 28, '#c4283c');
    p.faceL(0.9, 1.8, 1.751, 9, 12, (a) => (a % 4 < 2 ? { c: '#2d5a7a', e: '#8ad0ff' } : null));
    roofSign(p, 1.3, 1.05, 28, def.look.sign, def.look.neon, 2);
    p.light(1.3, 1.4, 20, '#e0f0ff', 2.6, 0.7);
  },
  nuclear(p, n, def, r, seed) {
    paved(p, n, '#9d998e', seed);
    for (const [cu, cv] of [[0.75, 0.75], [2.2, 0.8]]) {
      for (let z = 0; z < 74; z++) {
        const t = z / 74, rad = 25 * (1 - 0.55 * t + 0.42 * t * t);
        for (let x = -Math.round(rad); x <= rad; x++) {
          const s = x / rad;
          p.dot(cu, cv, x, z, shade('#cfccc4', -s * 0.3 - 0.05 + (noise(x >> 2, z >> 3, seed) - 0.5) * 0.1 - (z > 68 ? 0.35 : z % 16 === 0 ? 0.1 : 0)));
        }
      }
      p.dot(cu, cv, 0, 76, '#ff4040', '#ff4040', MAT.BLINK);
      p.solid(cu - 0.3, cv - 0.3, cu + 0.3, cv + 0.3, 70);
    }
    walls(p, 0.5, 1.7, 2.5, 2.75, 0, 26, { base: '#c9c6c0', mat: 'concrete', seed, door: true }, flatRoof('#8a8880', 0.5, 1.7, 2.5, 2.75, seed));
    p.faceL(0.6, 2.4, 2.751, 18, 21, (a) => (Math.floor(a / 3) % 2 ? { c: '#e8c020' } : { c: '#222' }));
    p.light(1.5, 2.9, 12, '#ffdf90', 1.8, 0.6);
    fence(p, 0.03, 0.03, n - 0.03, n - 0.03, '#888', 9);
  },
  tower(p, n, def, r, seed) {
    p.top(0.2, 0.2, 0.8, 0.8, 0, (u, v, x, y) => ({ c: shade('#77746c', (noise(x, y, seed) - 0.5) * 0.2) }));
    for (let z = 0; z < 42; z++) { const s = Math.round(11 - z / 9); p.rect(0.5, 0.5, -s, z, 2, 1, '#565a66'); p.rect(0.5, 0.5, s - 1, z, 2, 1, '#3e424c'); if (z % 9 === 0) p.rect(0.5, 0.5, -s, z, s * 2, 1, '#666a76'); }
    for (let z = 42; z < 62; z++) for (let x = -14; x <= 14; x++) p.dot(0.5, 0.5, x, z, shade(def.look.wall, -x / 40 + (z % 7 === 0 ? -0.2 : (x % 5 === 0 ? -0.08 : 0))));
    for (let z = 62; z < 72; z++) { const s = Math.round(16 - (z - 62) * 1.6); for (let x = -s; x <= s; x++) p.dot(0.5, 0.5, x, z, shade(def.look.roof, -x / 40)); }
    p.dot(0.5, 0.5, 0, 73, '#ff4040', '#ff4040', MAT.BLINK);
    p.solid(0.3, 0.3, 0.7, 0.7, 60);
  },
  tank(p, n, def, r, seed) {
    p.top(0.1, 0.1, 0.9, 0.9, 0, () => ({ c: '#8d8a80' }));
    walls(p, 0.18, 0.18, 0.82, 0.82, 0, 18, { base: def.look.wall, mat: 'metal', seed, door: true, win: { none: true } }, flatRoof(def.look.roof, 0.18, 0.18, 0.82, 0.82, seed));
    p.block(0.3, 0.3, 0.55, 0.55, 18, 26, '#2b6aa0'); p.block(0.62, 0.25, 0.72, 0.35, 18, 34, '#888');
    p.faceL(0.2, 0.8, 0.821, 13, 15, () => ({ c: '#5ad1ff', e: '#206a90' }));
  },
};

// ---------- Fler specialbyggnader ----------
Object.assign(SPECIAL, {
  gas(p, n, def, r, seed) {
    paved(p, n, '#77757c', seed);
    walls(p, 0.15, 0.15, 1.85, 0.75, 0, 20, { base: def.look.wall, mat: 'stucco', seed, door: true, win: { w: 7, h: 9, lit: 0.9 } }, flatRoof(def.look.roof, 0.15, 0.15, 1.85, 0.75, seed));
    for (const u of [0.45, 1.55]) p.block(u - 0.04, 1.32, u + 0.04, 1.4, 0, 24, '#c8ccd4');
    p.block(0.25, 1.05, 1.75, 1.7, 24, 29, def.look.roof, '#601810');
    for (const u of [0.75, 1.2]) { p.block(u, 1.3, u + 0.16, 1.44, 0, 13, '#e8e8ee'); p.faceL(u + 0.03, u + 0.13, 1.441, 7, 11, () => ({ c: '#1c2c44', e: '#40c070' })); }
    p.light(1, 1.4, 22, '#fff0d0', 2.4, 1.3);
    roofSign(p, 1, 0.75, 20, def.look.sign, def.look.neon);
  },
  refinery(p, n, def, r, seed) {
    paved(p, n, '#6e6a66', seed);
    const tank = (u, v, rad, h, col) => p.field(u - rad, v - rad, u + rad, v + rad, (a, b) => (Math.hypot(a - u, b - v) < rad ? h + Math.sqrt(1 - (Math.hypot(a - u, b - v) / rad) ** 2) * 7 : 0), (a, b, z) => (z ? { c: shade(col, (z % 9) < 1 ? -0.25 : (a - u) * -0.25) } : { c: '#5e5a58' }));
    const column = (u, v, h, w) => { for (let z = 0; z < h; z++) for (let x = -w; x <= w; x++) p.dot(u, v, x, z, shade(z % 14 < 2 ? '#d85040' : def.look.wall, -x / (w * 3))); p.dot(u, v, 0, h + 1, '#ff4040', '#ff4040', MAT.BLINK); p.light(u, v, h, '#ff8030', 1.4, 0.8); p.solid(u - 0.12, v - 0.12, u + 0.12, v + 0.12, h); };
    column(0.5, 0.5, 76, 5); column(1.05, 0.35, 56, 4);
    tank(2.2, 0.7, 0.55, 22, '#d8d4c8'); tank(2.2, 2.1, 0.55, 22, '#c8c4b8'); tank(0.85, 2.15, 0.5, 18, '#b8bcc4');
    for (const z of [10, 14]) { p.faceL(0.3, 2.3, 1.45, z, z + 2, () => ({ c: '#9aa0a8' })); p.faceR(1.4, 0.4, 2.4, z, z + 2, () => ({ c: '#7a8088' })); }
    column(2.6, 1.4, 44, 3);
  },
  stalls(p, n, def, r, seed) {
    paved(p, n, '#8a8478', seed);
    const cols = ['#ff5964', '#ffd23e', '#5ad1ff', '#9dff6b', '#ff7ad9'];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const u = i + 0.18, v = j + 0.2, c = cols[(i * 2 + j * 3 + seed) % 5];
      walls(p, u + 0.06, v + 0.06, u + 0.58, v + 0.4, 0, 9, { base: '#8a6a45', mat: 'planks', seed, plinth: false, win: { none: true } });
      for (const du of [0.08, 0.56]) p.rect(u + du, v + 0.52, 0, 0, 1, 17, '#554');
      p.field(u, v, u + 0.66, v + 0.56, (a, b) => 22 - (b - v) * 10, (a) => ({ c: Math.floor(a * 11) % 2 ? c : '#fff4e0' }));
      for (let k = 0; k < 6; k++) p.dot(u + 0.1 + k * 0.09, v + 0.57, 0, 15, '#ffe9a0', '#ffc040', MAT.BLINK);
      p.light(u + 0.33, v + 0.6, 12, c, 1.2, 0.8);
    }
  },
  cemetery(p, n, def, r, seed) {
    grass(p, n, '#4a7a48', seed, 0.004);
    fence(p, 0.03, 0.03, n - 0.03, n - 0.03, '#2a2c34', 9);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const u = 0.28 + i * 0.44, v = 0.3 + j * 0.44;
      if (r() < 0.2) continue;
      p.block(u, v, u + 0.14, v + 0.06, 0, 7 + (r() * 4 | 0), '#a8aca8');
      p.top(u - 0.02, v + 0.07, u + 0.16, v + 0.3, 0, () => ({ c: r() < 0.5 ? '#6a5a40' : '#5a8a50' }));
    }
    tree(p, 0.14, 0.14, 0.7, '#2f5d40', seed); tree(p, 1.86, 0.2, 0.55, '#35603c', seed + 1);
    lampPost(p, 1.85, 1.85);
    p.light(1.85, 1.85, 22, '#a0c0ff', 1.8, 0.8);
  },
  marina(p, n, def, r, seed) {
    p.top(0, 0, n, n, 0, () => ({ c: '#245a8c', m: MAT.WATER }));
    p.top(0.85, 0, 1.15, n, 1, (u, v) => ({ c: (v * 9) % 1 < 0.12 ? '#6a4c30' : '#9a7448' }));
    const cols = [def.look.wall, '#c8626a', '#e8e0d0', '#6aa0a8'];
    [[0.15, 0.2], [1.25, 0.2], [0.15, 1.15], [1.25, 1.15]].forEach(([u, v], i) => {
      p.block(u, v, u + 0.6, v + 0.55, 0, 4, '#4a3628');
      walls(p, u + 0.06, v + 0.06, u + 0.5, v + 0.45, 4, 18, { base: cols[i], mat: 'planks', seed: seed + i, plinth: false, win: { w: 4, h: 5, start: 8, lit: 0.6 } }, flatRoof(def.look.roof, u + 0.06, v + 0.06, u + 0.5, v + 0.45, seed));
    });
    lampPost(p, 1, 1);
  },
  zoo(p, n, def, r, seed) {
    grass(p, n, '#5a9e48', seed, 0.012);
    p.top(1.35, 0, 1.6, n, 0, () => ({ c: '#cbb892' })); p.top(0, 1.4, n, 1.65, 0, () => ({ c: '#cbb892' }));
    water(p, 0.2, 0.2, 1.1, 1.1, 0);
    for (let i = 0; i < 7; i++) { const u = 0.35 + r() * 0.6, v = 0.35 + r() * 0.6; p.rect(u, v, 0, 0, 1, 5, '#c05070'); p.rect(u, v, -1, 5, 4, 3, '#ff8ab0'); p.rect(u, v, 2, 8, 1, 3, '#ff8ab0'); p.dot(u, v, 3, 10, '#222'); }
    fence(p, 1.75, 0.2, 2.8, 1.2, def.look.wall, 10);
    p.rect(2.25, 0.7, -8, 3, 16, 7, '#e8902c'); p.rect(2.25, 0.7, 6, 7, 7, 6, '#f0a040'); for (const x of [-5, -1, 3]) p.rect(2.25, 0.7, x, 3, 1, 7, '#2a1a10'); for (const x of [-7, 5]) p.rect(2.25, 0.7, x, 0, 2, 3, '#c07020');
    fence(p, 0.2, 1.85, 1.2, 2.8, def.look.wall, 10);
    p.rect(0.7, 2.3, -7, 4, 14, 9, '#8a8c96'); p.rect(0.7, 2.3, 6, 8, 7, 7, '#9a9ca6'); p.rect(0.7, 2.3, 11, 1, 2, 9, '#8a8c96'); for (const x of [-6, 3]) p.rect(0.7, 2.3, x, 0, 3, 4, '#6a6c76');
    tree(p, 2.6, 2.5, 0.9, '#3c8a48', seed); tree(p, 1.9, 2.3, 0.7, '#4a9440', seed + 1); palm(p, 2.6, 1.9, 0.8);
    roofSign(p, 1.5, 2.94, 14, 'ZOO', '#9dff6b');
  },
  drivein(p, n, def, r, seed) {
    paved(p, n, def.look.roof, seed);
    for (const u of [0.35, 2.6]) p.block(u, 0.18, u + 0.07, 0.25, 0, 30, '#555');
    p.faceL(0.3, 2.7, 0.26, 22, 62, (a, b, len) => {
      if (a < 2 || a > len - 3 || b < 2 || b > 37) return { c: '#333' };
      const d = Math.hypot(a - len * 0.62, b - 24);
      const col = d < 9 ? '#ffc8a0' : b < 12 ? '#2a3a6a' : mix('#ff7a9a', '#3a2a7a', b / 38);
      return { c: col, e: col };
    });
    p.solid(0.3, 0.2, 2.7, 0.26, 62);
    p.light(1.5, 0.8, 30, '#c0a0ff', 3, 1.1);
    const cols = ['#c4314b', '#3a7ab5', '#e4e6ee', '#7a3fa0', '#f0b820'];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
      if (r() < 0.25) continue;
      const u = 0.35 + i * 0.62, v = 0.95 + j * 0.62, c = cols[r() * 5 | 0];
      p.block(u, v, u + 0.34, v + 0.42, 1, 7, c); p.block(u + 0.05, v + 0.1, u + 0.29, v + 0.28, 7, 11, '#6a9cc0');
    }
  },
  pyramid(p, n, def, r, seed) {
    paved(p, n, '#cbb487', seed);
    const c = n / 2, H = 96;
    p.field(0.15, 0.15, n - 0.15, n - 0.15, (u, v) => Math.max(0, H * (1 - Math.max(Math.abs(u - c), Math.abs(v - c)) / (c - 0.15))), (u, v, z) => {
      const line = z % 8 < 1.3, gold = z > H - 14;
      return { c: gold ? '#ffe27a' : shade(def.look.wall, line ? -0.3 : (noise(Math.floor(u * 9), Math.floor(v * 9), seed) - 0.5) * 0.15), e: gold ? '#c89a20' : line && noise(Math.floor(u * 7), Math.floor(v * 7), seed + 1) < 0.35 ? '#ffc860' : undefined };
    });
    p.solid(0.7, 0.7, n - 0.7, n - 0.7, H / 2);
    p.rect(c, c, 0, H, 1, 24, '#bfe8ff', '#7fd0ff');
    p.light(c, c, H + 20, '#7fd0ff', 3, 1.4);
    p.light(c, n - 0.1, 16, '#ffd23e', 2.6, 1.1);
    palm(p, 0.15, n - 0.15); palm(p, n - 0.15, 0.15); palm(p, n - 0.15, n - 0.15);
    roofSign(p, c, n - 0.02, 6, def.look.sign, def.look.neon);
  },
  helipad(p, n, def, r, seed) {
    paved(p, n, def.look.wall, seed);
    p.top(0.2, 0.2, 1.8, 1.8, 2, (u, v) => { const d = Math.hypot(u - 1, v - 1); const h = (Math.abs(u - 0.75) < 0.07 || Math.abs(u - 1.25) < 0.07 ? Math.abs(v - 1) < 0.4 : Math.abs(v - 1) < 0.07 && Math.abs(u - 1) < 0.25); return { c: h || (d > 0.68 && d < 0.76) ? def.look.roof : '#44464e' }; });
    for (const [u, v] of [[0.2, 0.2], [1.8, 0.2], [0.2, 1.8], [1.8, 1.8]]) { p.rect(u, v, 0, 0, 2, 4, '#ff4040', '#ff2020', MAT.BLINK); p.light(u, v, 6, '#ff4040', 0.9, 0.9); }
  },
  flamingo(p, n, def, r, seed) {
    grass(p, n, '#58a04c', seed, 0.012);
    water(p, 0.15, 0.15, 0.85, 0.85, 1);
    for (const [u, v] of [[0.38, 0.45], [0.62, 0.62], [0.55, 0.32]]) { p.rect(u, v, 0, 1, 1, 6, '#c05070'); p.rect(u, v, -2, 7, 5, 4, def.look.roof); p.rect(u, v, 2, 11, 1, 3, def.look.roof); p.dot(u, v, 3, 13, '#222'); }
    palm(p, 0.12, 0.2, 0.7);
    p.light(0.5, 0.5, 8, '#ff7ad9', 1, 0.7);
  },
});

// ---------- Vanliga hus ----------
const MATERIAL = {
  shack: 'planks', house: 'siding', mansion: 'stucco', block: 'brick', shop: 'stucco', factory: 'brick', civic: 'stone', church: 'stone', club: 'concrete',
  casino: 'stucco', bordello: 'brick', dome: 'stone', columns: 'stone', jail: 'concrete', antenna: 'concrete', market: 'brick', motel: 'siding', kiosk: 'planks',
};
const BY_ID = { condo: 'stucco', loft: 'brick', hotel: 'stucco', hospital: 'concrete', lovehotel: 'stucco', escort: 'concrete', pilllab: 'metal', powderlab: 'metal', chopshop: 'metal', counterfeit: 'concrete', studio: 'concrete', recycle: 'metal', brewery: 'brick', solar: 'metal', adultcinema: 'brick', pawn: 'brick' };

function standard(p, n, def, r, seed) {
  const { style, wall, roof, neon, sign } = def.look;
  const h = Math.max(20, Math.round(def.look.h * 1.7));
  const inset = { shack: 0.2, house: 0.2, mansion: 0.24, kiosk: 0.2, church: 0.2 }[style] ?? (n === 1 ? 0.1 : 0.12);
  const a = inset, b = n - inset;
  const mat = BY_ID[def.id] || MATERIAL[style] || 'stucco';
  const yard = style === 'house' || style === 'mansion' || style === 'church';
  if (yard) grass(p, n, '#5c9e4a', seed, 0.008); else paved(p, n, style === 'factory' || style === 'shack' ? '#8a857a' : '#aaa498', seed);
  if (yard) p.top(n / 2 - 0.09, b, n / 2 + 0.09, n, 0, () => ({ c: '#cbb892' }));

  const win = {
    shack: { w: 4, h: 5, lit: 0.45 },
    house: { w: 5, h: 6, gapX: 5, lit: 0.55, frame: '#f4efe2' },
    block: { w: 4, h: 7, gapX: 3, gapY: 6 },
    jail: { w: 3, h: 4, gapX: 6, gapY: 8, lit: 0.35, frame: '#444', sill: false },
    club: { w: 3, h: 9, gapX: 9, gapY: 8, lit: 0.8, frame: shade(neon, -0.3), glass: '#3a1030' },
    bordello: { w: 5, h: 8, gapX: 5, lit: 0.8, frame: '#e8c060', glass: '#4a0a14' },
    casino: { w: 3, h: 8, gapX: 3, gapY: 4, lit: 0.75, frame: '#e8c060' },
    factory: { w: 6, h: 6, gapX: 4, gapY: 8, lit: 0.5 },
    columns: { w: 4, h: 10, gapX: 7, gapY: 6, lit: 0.6, frame: '#f4efe2' },
    church: { w: 4, h: 11, gapX: 6, glass: '#6a3a8a', lit: 0.7 },
    mansion: { w: 4, h: 9, gapX: 6, frame: '#fff', lit: 0.65 },
    civic: { w: 4, h: 7, gapX: 4, frame: '#f0ead8' },
  }[style] || {};
  if (style === 'club') win.none = h < 30;
  const hasDoor = style !== 'jail';
  const roofColor = style === 'block' || style === 'glass' ? shade(roof, 0.05) : roof;
  const opts = { base: wall, mat, seed, door: hasDoor, win, glassy: style === 'glass' };
  if (style === 'glass') Object.assign(opts, { lit: 0.5 });
  if (style === 'bordello') Object.assign(win, { glow: true });

  walls(p, a, a, b, b, 0, h, opts, flatRoof(roofColor, a, a, b, b, seed));
  p.light(n / 2, b + 0.25, 10, '#ffd090', 1.1, 0.45);

  let top = h;
  if (style === 'house' || style === 'shack' || style === 'mansion' || style === 'bordello') {
    const rise = style === 'shack' ? 10 : 14 + n * 6;
    if (style === 'shack') p.field(a - 0.05, a - 0.05, b + 0.05, b + 0.05, (u, v) => h + 9 - ((v - a) / (b - a)) * 8, (u, v) => ({ c: shade(roof, ((u * 12) % 1 < 0.3 ? -0.2 : 0) + (noise(Math.floor(u * 4), Math.floor(v * 4), seed) - 0.5) * 0.3) }));
    else hipRoof(p, a, a, b, b, h, rise, roof, seed);
    top = h + rise;
    if (style !== 'shack') p.block(n / 2 + 0.12 * n, a + 0.08, n / 2 + 0.12 * n + 0.14, a + 0.22, h, top + 4, '#8a4a3a');
    if (style === 'house' && n === 1) { tree(p, 0.12, 0.88, 0.5, '#3c8a48', seed); fence(p, 0.03, 0.03, 0.4, 0.97, '#f0ead8', 5); }
    if (style === 'house' && n === 2) { tree(p, 0.14, 1.86, 0.65, '#3c8a48', seed); tree(p, 1.86, 0.14, 0.65, '#4a9440', seed); }
    if (style === 'mansion') {
      for (let u = a + 0.1; u < b; u += 0.28) p.block(u, b, u + 0.07, b + 0.07, 0, h - 3, '#fbf6e8');
      p.block(a, b, b, b + 0.1, h - 4, h, '#f4efe2');
      palm(p, 0.14, n - 0.14); palm(p, n - 0.14, 0.14);
      p.light(n / 2, n - 0.05, 8, '#ffe0b0', 1.4, 0.8);
    }
  }
  if (style === 'block') {
    storefront(p, a, b, b, '#ffd23e');
    // balkonger
    for (let z = 28; z < h - 12; z += 13) for (let u = a + 0.14; u < b - 0.3; u += 0.56) { p.block(u, b, u + 0.28, b + 0.08, z - 2, z, '#d8d2c4'); p.faceL(u, u + 0.28, b + 0.081, z, z + 5, (x, y) => (x % 3 === 0 || y === 4 ? { c: '#2a2a30' } : null)); }
    if (h > 54) { const s = n * 0.28; walls(p, s, s, n - s, n - s, h, h + 14, { ...opts, door: false }, flatRoof(shade(roofColor, 0.1), s, s, n - s, n - s, seed)); roofStuff(p, s, s, n - s, n - s, h + 14, r, 2); top = h + 14; }
    roofStuff(p, a, a, b, b, h, r, n + 1);
  }
  if (style === 'glass') {
    const s = n * 0.26;
    walls(p, s, s, n - s, n - s, h, h + 16, { ...opts, door: false, seed: seed + 3 }, flatRoof(roofColor, s, s, n - s, n - s, seed));
    top = h + 16;
    neonEdge(p, a, a, b, b, h - 3, def.look.neon === '#ff3ea5' ? '#5ad1ff' : neon);
    roofStuff(p, s, s, n - s, n - s, top, r, 3);
    p.rect(n / 2, n / 2, 0, top, 1, 20, '#ccc'); p.dot(n / 2, n / 2, 0, top + 20, '#ff4040', '#ff4040', MAT.BLINK);
    p.faceL(a, b, b + 0.002, 3, 16, (x, y, len) => (Math.abs(x - len / 2) < 10 ? { c: y === 12 ? '#ddd' : '#1c2c44', e: y < 10 ? '#8a7a50' : undefined } : null));
  }
  if (style === 'shop' || style === 'market' || style === 'motel') {
    storefront(p, a, b, b, neon);
    awning(p, a, b, b, 19, style === 'market' ? '#3f7d5c' : shade(neon, -0.35));
    if (style === 'market') { hipRoof(p, a, a, b, b, h, 16, roof, seed); top = h + 16; for (let i = 0; i < 4; i++) { const u = a + 0.15 + i * 0.4; p.block(u, b + 0.02, u + 0.2, n - 0.02, 0, 6, ['#e0574a', '#f0b040', '#6ab04a', '#c060a0'][i]); } }
    else roofStuff(p, a, a, b, b, h, r, n);
  }
  if (style === 'kiosk') {
    awning(p, a, b, b, h - 3, '#d0402c');
    p.faceL(a, b, b + 0.001, 9, 18, (x, y, len) => (x > 2 && x < len - 3 ? (y === 0 ? { c: '#f4ecd8' } : { c: '#2a1a14', e: '#a06a20' }) : null));
    p.rect(n / 2, n / 2, -6, h, 12, 4, '#d89048'); p.rect(n / 2, n / 2, -5, h + 4, 10, 3, '#b0402c'); p.rect(n / 2, n / 2, -4, h + 7, 8, 2, '#d89048');
  }
  if (style === 'club') {
    neonEdge(p, a, a, b, b, h - 2, neon);
    neonEdge(p, a, a, b, b, 18, neon, MAT.BLINK);
    // entré med draperi och rep
    p.faceL(a, b, b + 0.002, 0, 17, (x, y, len) => {
      const d = x - Math.floor(len / 2);
      if (d < -7 || d > 7) return null;
      if (Math.abs(d) === 7 || y === 16) return { c: '#e8c060', e: shade(neon, -0.4) };
      return { c: x % 3 ? '#8a1030' : '#5a0820', e: y < 3 ? shade(neon, -0.5) : undefined };
    });
    for (const du of [-0.3, 0.3]) { p.rect(n / 2 + du, b + 0.09, 0, 0, 1, 7, '#e8c060'); }
    p.rect(n / 2, b + 0.09, -7, 4, 15, 1, '#c02040');
    roofStuff(p, a, a, b, b, h, r, n);
    p.light(n / 2, b + 0.4, 14, neon, 2.2, 1.2);
    p.light(n - 0.1, n / 2, h, neon, 2, 0.7);
  }
  if (style === 'casino') {
    const s = n * 0.2;
    walls(p, s, s, n - s, n - s, h, h + 26, { base: roof, mat: 'stucco', seed: seed + 1, win: { ...win, lit: 0.85 } }, flatRoof(shade(wall, 0.15), s, s, n - s, n - s, seed));
    neonEdge(p, a, a, b, b, h - 2, '#ffd23e', MAT.BLINK);
    neonEdge(p, s, s, n - s, n - s, h + 24, '#ff3ea5', MAT.BLINK);
    p.field(s + 0.2, s + 0.2, n - s - 0.2, n - s - 0.2, (u, v) => h + 26 + Math.max(0, 30 - Math.max(Math.abs(u - n / 2), Math.abs(v - n / 2)) * 40), (u, v, z) => ({ c: shade('#e8b83c', ((z % 5) < 1 ? -0.25 : 0)), e: (z % 10) < 1 ? '#7a5a10' : undefined }));
    top = h + 56;
    awning(p, n / 2 - 0.5, n / 2 + 0.5, b, 22, '#a01838', '#e8c060');
    palm(p, 0.12, n - 0.12); palm(p, n - 0.12, 0.12);
    p.light(n / 2, b + 0.5, 20, '#ffd23e', 3, 1.2);
    p.light(n - 0.2, n / 2, h, '#ff3ea5', 3, 1);
    p.light(n / 2, n / 2, h + 40, '#ffd23e', 2.5, 0.8);
  }
  if (style === 'bordello') {
    for (let u = a + 0.15; u < b; u += 0.45) {
      p.rect(u, b + 0.02, -2, 17, 5, 6, '#ff3030', '#ff2020', MAT.NEON);
      p.rect(u, b + 0.02, -1, 23, 3, 1, '#2a0a0a');
    }
    p.light(n / 2, b + 0.4, 16, '#ff2a2a', 2.4, 1.3);
    p.light(b + 0.3, n / 2, 20, '#ff2a2a', 1.8, 0.9);
  }
  if (style === 'church') {
    hipRoof(p, a, a, b, b, h, 26, roof, seed);
    const u0 = a, u1 = a + 0.45, v0 = b - 0.45;
    walls(p, u0, v0, u1, b, 0, h + 34, { base: wall, mat, seed: seed + 2, win: { w: 4, h: 9, gapY: 10, glass: '#6a3a8a', lit: 0.8 } });
    p.field(u0 - 0.03, v0 - 0.03, u1 + 0.03, b + 0.03, (u, v) => h + 34 + Math.max(0, 30 - Math.max(Math.abs(u - (u0 + u1) / 2), Math.abs(v - (v0 + b) / 2)) * 120), tiles(roof, seed));
    const cu = (u0 + u1) / 2, cv = (v0 + b) / 2;
    p.rect(cu, cv, -1, h + 63, 3, 15, '#ffd23e', neon, MAT.NEON); p.rect(cu, cv, -5, h + 70, 11, 3, '#ffd23e', neon, MAT.NEON);
    p.light(cu, cv, h + 70, neon, 2, 0.7);
    top = h + 26;
  }
  if (style === 'factory') {
    for (let i = 0; i < n * 2; i++) {
      const v0 = a + (i * (b - a)) / (n * 2), v1 = a + ((i + 1) * (b - a)) / (n * 2);
      p.field(a, v0, b, v1, (u, v) => h + ((v - v0) / (v1 - v0)) * 11, (u, v) => ({ c: shade(roof, (u * 9) % 1 < 0.15 ? -0.15 : 0.08) }));
      p.faceL(a, b, v1 - 0.001, h, h + 11, (x, y) => (x % 8 === 0 || y > 9 ? { c: shade(roof, -0.2) } : { c: '#2a3c56', e: noise(x >> 3, i, seed) < 0.4 ? '#c8a860' : undefined }));
    }
    for (let i = 0; i < n - 1; i++) {
      const u = a + 0.25 + i * 0.6, v = a + 0.25;
      for (let z = h; z < h + 46; z++) for (let x = -5; x <= 5; x++) p.dot(u, v, x, z, shade(z > h + 40 ? '#3a3236' : (z % 8 < 2 ? '#d8d2c8' : '#a05a48'), -x / 14));
      p.dot(u, v, 0, h + 47, '#ff4040', '#ff4040', MAT.BLINK);
    }
    // portar och rör
    p.faceL(a + 0.2, a + 0.8, b + 0.002, 0, 20, (x, y) => (y % 3 === 0 ? { c: '#4a4e58' } : { c: '#6a707c' }));
    p.faceL(a, b, b + 0.003, 24, 27, () => ({ c: '#7a8490' }));
    top = h + 11;
  }
  if (style === 'dome') {
    const s = n * 0.24;
    walls(p, s, s, n - s, n - s, h, h + 18, { base: wall, mat, seed: seed + 1, win }, flatRoof(shade(wall, -0.1), s, s, n - s, n - s, seed));
    for (let u = a + 0.12; u < b; u += 0.3) p.block(u, b, u + 0.08, b + 0.08, 0, h - 8, '#f4efe2');
    p.field(n / 2 - 0.62, n / 2 - 0.62, n / 2 + 0.62, n / 2 + 0.62, (u, v) => { const d = Math.hypot(u - n / 2, v - n / 2) / 0.62; return h + 18 + (d < 1 ? Math.sqrt(1 - d * d) * 30 : 0); }, (u, v) => ({ c: shade(roof, Math.floor(Math.atan2(v - n / 2, u - n / 2) * 6) % 2 ? 0.1 : -0.05) }));
    p.rect(n / 2, n / 2, -1, h + 47, 3, 18, '#ddd'); p.rect(n / 2, n / 2, 2, h + 55, 16, 10, '#ff3ea5', '#801850');
    p.light(n / 2, b + 0.3, 14, '#ffe6b0', 2.6, 0.9);
    top = h + 48;
  }
  if (style === 'columns') {
    for (let u = a + 0.08; u < b - 0.05; u += 0.24) p.block(u, b, u + 0.08, b + 0.08, 3, h - 6, '#f6f0e0');
    for (let v = a + 0.08; v < b - 0.05; v += 0.24) p.block(b, v, b + 0.08, v + 0.08, 3, h - 6, '#cfc8b8');
    p.block(a, b, b, b + 0.1, h - 6, h - 1, '#ede6d4'); p.block(a, b, b, b + 0.14, 0, 3, '#cfc8b8');
    hipRoof(p, a, a, b, b, h, 18, roof, seed);
    top = h + 18;
    p.light(n / 2, b + 0.4, 12, sign ? neon : '#ffe6b0', 2, 0.9);
  }
  if (style === 'civic') {
    const s = n * 0.26;
    walls(p, s, s, n - s, n - s, h, h + 15, { ...opts, door: false, seed: seed + 1 }, flatRoof(roof, s, s, n - s, n - s, seed));
    top = h + 15;
    p.rect(n / 2, n / 2, -1, top, 2, 16, '#bbb'); p.rect(n / 2, n / 2, -3, top + 16, 7, 6, neon, neon, MAT.BLINK);
    p.light(n / 2, n / 2, top + 18, neon, 2.4, 1);
    awning(p, n / 2 - 0.3, n / 2 + 0.3, b, 19, shade(neon, -0.4), shade(neon, -0.4));
  }
  if (style === 'jail') {
    fence(p, 0.03, 0.03, n - 0.03, n - 0.03, '#55585f', 16);
    for (let u = 0.05; u < n; u += 0.09) p.dot(u, n - 0.03, 0, 17, '#c8ccd4');
    for (const [u, v] of [[0.12, n - 0.12], [n - 0.12, 0.12], [n - 0.12, n - 0.12]]) {
      p.block(u - 0.09, v - 0.09, u + 0.09, v + 0.09, 0, h + 16, '#77777c'); p.block(u - 0.14, v - 0.14, u + 0.14, v + 0.14, h + 16, h + 26, '#44464e', '#605830');
      p.light(u, v, h + 20, '#fff4d0', 2.4, 0.9);
    }
    roofStuff(p, a, a, b, b, h, r, 3);
  }
  if (style === 'antenna') {
    roofStuff(p, a, a, b, b, h, r, 3);
    const u = n / 2, v = n / 2;
    for (let z = 0; z < 66; z++) { const w = Math.round((66 - z) / 9); p.dot(u, v, -w, h + z, '#d83838'); p.dot(u, v, w, h + z, '#b02828'); if (z % 6 === 0) p.rect(u, v, -w, h + z, w * 2 + 1, 1, '#e8e8e8'); }
    p.dot(u, v, 0, h + 67, '#ff4040', '#ff4040', MAT.BLINK);
    p.block(u - 0.5, v + 0.2, u - 0.2, v + 0.5, h, h + 6, '#dde');
    p.light(u, v, h + 66, '#ff4040', 1.6, 1);
    top = h + 66;
  }
  if (yard && style !== 'church' && n > 1) lampPost(p, n - 0.1, n - 0.1);

  if (sign) {
    const front = style === 'motel' ? null : true;
    if (!front) {
      p.rect(n - 0.1, n * 0.5, 0, 0, 3, h + 18, '#666');
      roofSign(p, n - 0.1, n * 0.5, h + 16, sign, neon);
    } else if (['house', 'shack', 'bordello', 'church', 'dome'].includes(style)) roofSign(p, n / 2, b + 0.02, h - 2, sign, neon);
    else if (style === 'glass' || style === 'casino') roofSign(p, n / 2, b, h - 2, sign, neon, 2);
    else if (style === 'block') roofSign(p, n / 2, b, top, sign, neon, 2);
    else if (style === 'kiosk') roofSign(p, n / 2, n / 2 + 0.2, h + 8, sign, neon, 1);
    else wallSign(p, a, b, b + 0.004, h, sign, neon, h);
  }
}

export const spriteHeight = (def) => Math.round(def.look.h * 1.9) + 100;

export function buildingSprite(type) {
  const def = BUILDINGS[type];
  const n = def.size;
  const H = spriteHeight(def);
  const p = new Pix(n * 64 + 8, H + n * 32 + 4, n * 32 + 4, H);
  const r = rng(type);
  const seed = Math.floor(r() * 1000);
  const special = SPECIAL[def.look.style];
  if (special) special(p, n, def, r, seed);
  else standard(p, n, def, r, seed);
  return p;
}
