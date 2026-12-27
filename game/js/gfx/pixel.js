// Pixelbuffert med färg, normal + höjd och ljus. Ren JS utan DOM.
// Världen: u,v i rutor på marken, z i pixlar uppåt. Ljusberäkningen använder normal och höjd per pixel.
export const TW = 64, TH = 32;
export const MAT = { NONE: 0, WATER: 1, ROAD: 2, FOLIAGE: 3, BLINK: 4, NEON: 5 };

export const rgb = (hex) => {
  if (Array.isArray(hex)) return hex;
  const h = hex.length === 4 ? hex.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : hex;
  const v = parseInt(h.slice(1), 16);
  return [v >> 16, (v >> 8) & 255, v & 255];
};
export const shade = (c, f) => rgb(c).map((x) => Math.max(0, Math.min(255, Math.round(f >= 0 ? x + (255 - x) * f : x * (1 + f)))));
export const mix = (a, b, t) => rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t));

// Stabilt brus
export const noise = (x, y, s = 0) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function rng(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5; return ((h >>> 0) % 100000) / 100000; };
}

export const N = { up: [0, 0, 1], left: [0, 1, 0], right: [1, 0, 0], cam: [0.6, 0.6, 0.5] };

export class Pix {
  constructor(w, h, ox, oy) {
    Object.assign(this, { w, h, ox, oy });
    this.col = new Uint8Array(w * h * 4);
    this.nrm = new Uint8Array(w * h * 4);
    this.emi = new Uint8Array(w * h * 4);
    this.lights = [];
    this.solids = [];
  }

  // Skärmkoordinat för en punkt i världen
  P(u, v, z = 0) { return [this.ox + (u - v) * (TW / 2), this.oy + (u + v) * (TH / 2) - z]; }

  set(x, y, color, n = N.up, z = 0, mat = 0) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    const c = rgb(color);
    this.col[i] = c[0]; this.col[i + 1] = c[1]; this.col[i + 2] = c[2]; this.col[i + 3] = 255;
    this.nrm[i] = 128 + n[0] * 127; this.nrm[i + 1] = 128 + n[1] * 127; this.nrm[i + 2] = 128 + n[2] * 127;
    this.nrm[i + 3] = Math.max(0, Math.min(255, Math.round(z)));
    this.emi[i] = this.emi[i + 1] = this.emi[i + 2] = 0; this.emi[i + 3] = mat;
  }

  // Självlysande pixel (ovanpå en redan ritad)
  glow(x, y, color, mat) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (!this.col[i + 3]) return;
    const c = rgb(color);
    this.emi[i] = c[0]; this.emi[i + 1] = c[1]; this.emi[i + 2] = c[2];
    if (mat !== undefined) this.emi[i + 3] = mat;
  }

  paint(x, y, r, n, z, mat) {
    if (!r) return;
    this.set(x, y, r.c, r.n || n, z, r.m ?? mat);
    if (r.e) this.glow(x, y, r.e);
  }

  // Vägg vänd mot +v (vänster på skärmen). fn(a, b, len) där a = px längs väggen, b = höjd.
  faceL(u0, u1, v, z0, z1, fn) {
    const len = Math.round((u1 - u0) * 32);
    for (let a = 0; a < len; a++) {
      const [x, y] = this.P(u0 + (a + 0.5) / 32, v);
      for (let b = 0; b < z1 - z0; b++) this.paint(x, Math.floor(y) - z0 - b - 1, fn(a, b, len), N.left, z0 + b, 0);
    }
  }

  // Vägg vänd mot +u (höger på skärmen)
  faceR(u, v0, v1, z0, z1, fn) {
    const len = Math.round((v1 - v0) * 32);
    for (let a = 0; a < len; a++) {
      const [x, y] = this.P(u, v1 - (a + 0.5) / 32);
      for (let b = 0; b < z1 - z0; b++) this.paint(x, Math.floor(y) - z0 - b - 1, fn(a, b, len), N.right, z0 + b, 0);
    }
  }

  // Plan yta på höjden z. fn(u, v, x, y)
  top(u0, v0, u1, v1, z, fn, mat = 0) {
    const x0 = Math.floor(this.P(u0, v1)[0]), x1 = Math.ceil(this.P(u1, v0)[0]);
    const y0 = Math.floor(this.P(u0, v0, z)[1]), y1 = Math.ceil(this.P(u1, v1, z)[1]);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const X = (x + 0.5 - this.ox) / 32, Y = (y + 0.5 - this.oy + z) / 16;
        const u = (X + Y) / 2, v = (Y - X) / 2;
        if (u < u0 || u >= u1 || v < v0 || v >= v1) continue;
        this.paint(x, y, fn(u, v, x, y), N.up, z, mat);
      }
    }
  }

  // Höjdfält för tak och kupoler. zf(u, v) ger höjden.
  field(u0, v0, u1, v1, zf, fn) {
    const step = 1 / 80, nu = Math.ceil((u1 - u0) / step), nv = Math.ceil((v1 - v0) / step);
    for (let d = 0; d <= nu + nv; d++) {
      for (let i = Math.max(0, d - nv); i <= Math.min(nu, d); i++) {
        const u = Math.min(u1 - 0.001, u0 + i * step), v = Math.min(v1 - 0.001, v0 + (d - i) * step);
        const z = zf(u, v);
        const du = (zf(u + 0.02, v) - zf(u - 0.02, v)) / 0.04, dv = (zf(u, v + 0.02) - zf(u, v - 0.02)) / 0.04;
        const l = Math.hypot(du / 40, dv / 40, 1);
        const n = [-du / 40 / l, -dv / 40 / l, 1 / l];
        const [x, y] = this.P(u, v, z);
        const r = fn(u, v, z);
        this.paint(x, y, r, n, z, 0);
        this.paint(x, y + 1, r, n, z - 1, 0);
      }
    }
  }

  solid(u0, v0, u1, v1, h) { this.solids.push({ u0, v0, u1, v1, h: Math.min(255, h) }); }

  box(u0, v0, u1, v1, z0, z1, { left, right, top }) {
    this.faceL(u0, u1, v1, z0, z1, left);
    this.faceR(u1, v0, v1, z0, z1, right);
    if (top) this.top(u0, v0, u1, v1, z1, top);
    this.solid(u0, v0, u1, v1, z1);
  }

  // Enfärgad låda, för detaljer
  block(u0, v0, u1, v1, z0, z1, color, emit) {
    const l = { c: rgb(color), e: emit }, r = { c: shade(color, -0.18), e: emit }, t = { c: shade(color, 0.15), e: emit };
    this.faceL(u0, u1, v1, z0, z1, () => l);
    this.faceR(u1, v0, v1, z0, z1, () => r);
    this.top(u0, v0, u1, v1, z1, () => t);
  }

  // Figur vänd mot kameran, stående på marken i (u, v). dz uppåt, dx åt höger.
  dot(u, v, dx, dz, color, emit, mat = 0) {
    const [x, y] = this.P(u, v);
    const px = Math.floor(x) + dx, py = Math.floor(y) - dz - 1;
    this.set(px, py, color, N.cam, dz, mat);
    if (emit) this.glow(px, py, emit);
  }

  rect(u, v, dx, dz, w, h, color, emit, mat) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) this.dot(u, v, dx + i, dz + j, color, emit, mat);
  }

  light(u, v, z, color, r, i = 1, kind = 'night') { this.lights.push({ u, v, z, color: rgb(color), r, i, kind }); }
}

// 3x5-font
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101111011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', Å: '010000010101111', Ä: '101000010101111', Ö: '101000111101111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110',
  6: '011100110101010', 7: '111001010010010', 8: '010101010101010', 9: '010101011001110',
  '+': '000010111010000', '!': '010010010000010', '♥': '000101111111010', '♠': '010111111010111', '♣': '010101111010010', '☘': '010101010111010',
  '¤': '101010101010101', '☠': '111101111010111', ' ': '000000000000000',
};
export const textWidth = (t, s = 1) => ([...t].length * 4 - 1) * s;
// Anropar plot(x, y) för varje tänd punkt, y nedåt.
export function eachTextPixel(t, s, plot) {
  [...t].forEach((ch, i) => {
    const bits = FONT[ch];
    if (!bits) return;
    for (let k = 0; k < 15; k++) {
      if (bits[k] !== '1') continue;
      for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) plot(i * 4 * s + (k % 3) * s + a, Math.floor(k / 3) * s + b);
    }
  });
}
