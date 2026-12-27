// Packar alla sprites i tre stora texturer (färg, normal+höjd, ljus).
import { BUILDINGS } from '../data/buildings.js';
import { buildingSprite } from './art.js';
import { smallSprites } from './actors.js';

export const ATLAS_W = 2048;

export function buildAtlas() {
  const all = smallSprites();
  for (const id of Object.keys(BUILDINGS)) if (id !== 'road') all[id] = buildingSprite(id);
  const names = Object.keys(all).sort((a, b) => all[b].h - all[a].h);
  const pad = 3;
  let x = pad, y = pad, row = 0;
  const entries = {};
  for (const name of names) {
    const p = all[name];
    if (x + p.w + pad > ATLAS_W) { x = pad; y += row + pad; row = 0; }
    entries[name] = { x, y, w: p.w, h: p.h, ox: p.ox, oy: p.oy, lights: p.lights, solids: p.solids, pix: p };
    x += p.w + pad;
    row = Math.max(row, p.h);
  }
  const height = y + row + pad;
  const col = new Uint8Array(ATLAS_W * height * 4), nrm = new Uint8Array(ATLAS_W * height * 4), emi = new Uint8Array(ATLAS_W * height * 4);
  for (const e of Object.values(entries)) {
    const p = e.pix;
    for (let r = 0; r < p.h; r++) {
      const to = ((e.y + r) * ATLAS_W + e.x) * 4, from = r * p.w * 4, end = from + p.w * 4;
      col.set(p.col.subarray(from, end), to);
      nrm.set(p.nrm.subarray(from, end), to);
      emi.set(p.emi.subarray(from, end), to);
    }
    delete e.pix;
    // kvar för byggmenyns ikoner
    e.src = p;
  }
  return { width: ATLAS_W, height, col, nrm, emi, entries };
}
