// Scenen: statisk geometri, liv på gatorna, väder, dygn och kamera.
import { BUILDINGS } from '../data/buildings.js';
import { SIZE, CENTER, idx, inside, WATER, SAND, TREE } from '../sim/state.js';
import { findPath, doorsOf } from '../sim/boss.js';
import { isIllegal } from '../sim/sim.js';
import { stars } from '../sim/underworld.js';
import { buildAtlas } from './atlas.js';
import { createPipeline, OX, OY } from './gl.js';
import { CAR_KINDS, PEOPLE, carLength } from './actors.js';
import { noise } from './pixel.js';

let atlas = null;
export const getAtlas = () => (atlas ||= buildAtlas());

// Ikon till byggmenyn, beskuren och med ljusen påslagna
export function thumbnail(type) {
  const e = getAtlas().entries[type === 'road' ? 'road10' : type];
  const p = e.src;
  let x0 = p.w, x1 = 0, y0 = p.h, y1 = 0;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.col[(y * p.w + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const c = document.createElement('canvas');
  c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
  const g = c.getContext('2d'), img = g.createImageData(c.width, c.height);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * p.w + x) * 4, o = ((y - y0) * c.width + x - x0) * 4;
    const face = p.nrm[i + 2] > 200 ? 1.05 : p.nrm[i] > 200 ? 0.8 : 1;
    for (let k = 0; k < 3; k++) img.data[o + k] = p.col[i + k] * face + p.emi[i + k] * 0.45;
    img.data[o + 3] = p.col[i + 3];
  }
  g.putImageData(img, 0, 0);
  return c;
}

export const worldPos = (u, v, z = 0) => [OX + (u - v) * 32, OY + (u + v) * 16 - z];
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = (c) => [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const NIGHTLIFE = ['nightclub', 'stripclub', 'casino', 'megacasino', 'brothel', 'boysclub', 'bar', 'pub', 'burlesque', 'leather', 'cinema', 'rooftop', 'afterclub', 'pyramid'];

export const ZOOMS = [0.5, 1, 2, 3, 4];

export function createRenderer(el) {
  const at = getAtlas();
  const gfx = createPipeline(el, at);
  const E = at.entries;
  const cam = { x: worldPos(CENTER.x, CENTER.y)[0], y: worldPos(CENTER.x, CENTER.y)[1], zoom: 1, scale: 1 };
  const HS = SIZE * 8;
  const routes = new Map(); // utryckningsvägar per händelse
  let viewW = 0, viewH = 0, overlayKey = '';
  let maxHeight = 0;
  let bossAt = [CENTER.x + 0.5, CENTER.y + 0.5];
  let signature = '';
  let roadCells = [], waterCells = [], staticLights = [], emitters = [], wheels = [], queues = [], fires = [];
  let cars = [], walkers = [], particles = [], birds = [], boats = [], rockets = [];
  let heli = null, rain = 0, smokeClock = 0, boatsSeen = 0;
  let sounds = [], scene = { night: 0, rain: 0, cars: 0, walkers: 0, water: 0, heli: 0, fires: 0, stars: 0 };

  // ---------- Statisk scen ----------
  function sprite(list, name, u, v, { z = 0, tint = [1, 1, 1], emit = 1, phase = 0 } = {}) {
    const e = E[name];
    const [x, y] = worldPos(u, v, z);
    list.push(Math.round(x) - e.ox, Math.round(y) - e.oy, e.w, e.h, e.x, e.y, z, phase, tint[0], tint[1], tint[2], emit);
    return e;
  }

  function stamp(height, u0, v0, u1, v1, h) {
    for (let y = Math.max(0, Math.round(v0 * 8)); y < Math.min(HS, Math.round(v1 * 8)); y++) {
      for (let x = Math.max(0, Math.round(u0 * 8)); x < Math.min(HS, Math.round(u1 * 8)); x++) height[y * HS + x] = Math.max(height[y * HS + x], h);
    }
  }

  function rebuild(s) {
    const list = [], height = new Uint8Array(HS * HS);
    routes.clear();
    roadCells = []; waterCells = []; staticLights = []; emitters = []; wheels = []; queues = [];
    const occupied = new Set();
    for (const b of s.buildings) for (let y = 0; y < BUILDINGS[b.type].size; y++) for (let x = 0; x < BUILDINGS[b.type].size; x++) occupied.add(idx(b.x + x, b.y + y));
    const road = (x, y) => inside(x, y) && s.roads[idx(x, y)];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = idx(x, y), t = s.terrain[i], n = noise(x, y, 7);
      if (t === WATER) { sprite(list, 'water', x, y); if (x > 1) waterCells.push([x, y]); continue; }
      if (s.roads[i]) {
        const mask = (road(x, y - 1) ? 1 : 0) | (road(x + 1, y) ? 2 : 0) | (road(x, y + 1) ? 4 : 0) | (road(x - 1, y) ? 8 : 0);
        sprite(list, `road${mask}`, x, y);
        roadCells.push([x, y]);
        if ((x * 3 + y * 5) % 4 === 0) {
          const u = x + (mask & 5 ? 0.09 : 0.5), v = y + (mask & 5 ? 0.5 : 0.09);
          sprite(list, 'lamp', u, v);
          staticLights.push({ u, v, z: 22, color: [1, 0.78, 0.45], r: 2, i: 1.05, kind: 'night' });
        } else if (n < 0.16 && (mask === 5 || mask === 10)) {
          // möbler på trottoaren
          const kind = n < 0.05 ? 'bench' : n < 0.1 ? 'hydrant' : 'bin';
          sprite(list, kind, x + (mask === 5 ? 0.92 : 0.3 + noise(x, y, 4) * 0.4), y + (mask === 10 ? 0.92 : 0.3 + noise(x, y, 5) * 0.4));
        }
        continue;
      }
      sprite(list, t === SAND ? `sand${n < 0.5 ? 0 : 1}` : `grass${Math.floor(n * 4)}`, x, y);
      if (t !== TREE && t !== SAND && !occupied.has(i)) {
        const d = noise(x, y, 11);
        if (d < 0.2) sprite(list, d < 0.08 ? 'flowers' : d < 0.17 ? 'bush' : 'rock', x + 0.2 + noise(x, y, 12) * 0.6, y + 0.2 + noise(x, y, 13) * 0.6, { phase: n * 30 });
      }
      if (t === TREE) {
        const u = x + 0.3 + noise(x, y, 1) * 0.4, v = y + 0.3 + noise(x, y, 2) * 0.4;
        sprite(list, ['pine0', 'pine1', 'tree0', 'pine0'][Math.floor(noise(x, y, 3) * 4)], u, v, { phase: n * 30 });
        stamp(height, u - 0.18, v - 0.18, u + 0.18, v + 0.18, 24);
      }
    }
    for (const b of s.buildings) {
      const def = BUILDINGS[b.type];
      const closed = b.closed > 0, powered = !closed && b.roadOk !== false;
      const e = sprite(list, b.type, b.x, b.y, { tint: closed ? [0.55, 0.52, 0.55] : [1, 1, 1], emit: powered ? 1 : 0, phase: (b.id * 7.3) % 40 });
      for (const q of e.solids) stamp(height, b.x + q.u0, b.y + q.v0, b.x + q.u1, b.y + q.v1, q.h);
      if (powered) for (const l of e.lights) staticLights.push({ u: b.x + l.u, v: b.y + l.v, z: l.z, color: l.color.map((c) => c / 255), r: l.r * 1.15, i: l.i, kind: l.kind });
      const n = def.size;
      if (!powered) continue;
      const h = Math.max(20, Math.round(def.look.h * 1.7));
      if (def.look.style === 'factory' && b.eff !== 0) for (let i = 0; i < n - 1; i++) emitters.push({ u: b.x + 0.37 + i * 0.6, v: b.y + 0.37, z: h + 48, color: def.pollution > 2 ? [0.42, 0.4, 0.42] : [0.82, 0.82, 0.86], rate: 1 });
      if (def.look.style === 'nuclear') for (const [du, dv] of [[0.75, 0.75], [2.2, 0.8]]) emitters.push({ u: b.x + du, v: b.y + dv, z: 78, color: [0.93, 0.94, 0.97], rate: 2.5 });
      if (['diner', 'hotdog', 'restaurant'].includes(b.type)) emitters.push({ u: b.x + n * 0.3, v: b.y + n * 0.3, z: h + 8, color: [0.85, 0.85, 0.85], rate: 0.4 });
      if (def.look.style === 'ferris') wheels.push({ b });
      if (NIGHTLIFE.includes(b.type)) queues.push({ b, n });
    }
    gfx.batches.static.upload(list);
    gfx.setHeight(height);
    maxHeight = height.reduce((a, b) => (b > a ? b : a), 0);
    overlayKey = '';
  }

  // ---------- Liv ----------
  const randomRoad = () => roadCells[Math.floor(Math.random() * roadCells.length)];
  const spawn = () => { const [x, y] = randomRoad(); const a = { x, y, px: x, py: y, t: Math.random(), dir: 0 }; advance(a); return a; };

  function advance(a) {
    const options = DIRS.map(([dx, dy], dir) => ({ x: a.x + dx, y: a.y + dy, dir })).filter((o) => inside(o.x, o.y));
    const open = options.filter((o) => roadSet.has(idx(o.x, o.y)));
    const forward = open.filter((o) => !(o.x === a.px && o.y === a.py));
    const straight = forward.find((o) => o.dir === a.dir);
    const pick = straight && Math.random() < 0.65 ? straight : forward[Math.floor(Math.random() * forward.length)] || open[0];
    a.px = a.x; a.py = a.y;
    if (pick) { a.x = pick.x; a.y = pick.y; a.dir = pick.dir; }
  }

  let roadSet = new Set();
  const alive = (a) => roadSet.has(idx(a.x, a.y)) && roadSet.has(idx(a.px, a.py));

  function sync(s) {
    if (!roadCells.length) { cars = []; walkers = []; return; }
    cars = cars.filter(alive);
    walkers = walkers.filter(alive);
    const wantCars = Math.min(150, Math.floor(s.citizens.length / 7) + Math.floor(roadCells.length / 25) + 2);
    const wantWalk = Math.min(460, Math.floor(s.citizens.length * 0.9) + Math.floor((s.stats?.tourists || 0) / 2));
    while (cars.length < wantCars) {
      const r = Math.random();
      const kind = r < 0.1 ? 'taxi' : r < 0.14 ? 'truck' : r < 0.17 ? 'limo' : r < 0.2 ? 'bus' : CAR_KINDS[Math.floor(Math.random() * 6)];
      cars.push({ ...spawn(), kind, speed: (kind === 'bus' || kind === 'truck' ? 1.1 : 1.6) + Math.random() * 0.5 });
    }
    cars.length = Math.min(cars.length, wantCars);
    while (walkers.length < wantWalk) walkers.push({ ...spawn(), kind: Math.floor(Math.random() * 12), speed: 0.28 + Math.random() * 0.3, side: Math.random() < 0.5 ? -1 : 1 });
    walkers.length = Math.min(walkers.length, wantWalk);
    walkers.forEach((w, i) => { w.cid = s.citizens[i]?.id; });
    const police = Math.min(cars.length, (s.stats?.count.police || 0) + stars(s) * 2);
    cars.forEach((c, i) => { c.police = i < police; });
  }

  function move(a, dt) {
    a.t += dt * a.speed;
    while (a.t >= 1) { a.t -= 1; advance(a); }
  }

  // Position i rutkoordinater, med sidledsförskjutning till fil eller trottoar
  function actorPos(a, offset) {
    const dx = a.x - a.px, dy = a.y - a.py;
    return [lerp(a.px, a.x, a.t) + 0.5 - dy * offset, lerp(a.py, a.y, a.t) + 0.5 + dx * offset];
  }

  function particle(u, v, z, o) { particles.push({ u, v, z, du: 0, dv: 0, dz: 0, life: 1, max: 1, size: 3, grow: 0, color: [1, 1, 1], a: 1, add: 0, g: 0, ...o }); }

  function effects(s, dt, time, night) {
    smokeClock += dt;
    while (smokeClock > 0.18) {
      smokeClock -= 0.18;
      for (const e of emitters) if (Math.random() < e.rate * 0.7) particle(e.u, e.v, e.z, { dz: 13 + Math.random() * 8, du: 0.12 + Math.random() * 0.08, dv: -0.05, life: 3.2, max: 3.2, size: 5, grow: 4, color: e.color, a: 0.6 });
      for (const f of fires) for (let i = 0; i < 5; i++) {
        const u = f.b.x + 0.2 + Math.random() * (f.n - 0.4), v = f.b.y + 0.2 + Math.random() * (f.n - 0.4);
        particle(u, v, f.h * Math.random(), { dz: 30, life: 0.7, max: 0.7, size: 6, grow: -6, color: [1, 0.35 + Math.random() * 0.45, 0.08], a: 0.95, add: 0.8, depth: f.b.x + f.b.y + f.n * 2 });
        if (i < 2) particle(u, v, f.h + 10, { dz: 22, du: 0.2, life: 2.6, max: 2.6, size: 6, grow: 5, color: [0.18, 0.16, 0.18], a: 0.65 });
      }
    }
    // fyrverkerier efter vunnet val och för syndatornet
    const party = (s.election.result?.won && s.day - s.election.result.day < 6) || s.won;
    if (night > 0.4 && Math.random() < dt * (party ? 2.5 : s.stats?.count.megacasino ? 0.08 : 0)) {
      const b = s.buildings.find((q) => q.type === 'cityhall' || q.type === 'megacasino');
      if (b) rockets.push({ u: b.x + 1 + (Math.random() - 0.5) * 6, v: b.y + 1 + (Math.random() - 0.5) * 6, z: 20, top: 190 + Math.random() * 90, color: hex(['#ff3ea5', '#5ad1ff', '#ffd23e', '#9dff6b', '#c07aff'][Math.floor(Math.random() * 5)]) });
    }
    rockets = rockets.filter((r) => {
      r.z += 190 * dt;
      particle(r.u, r.v, r.z, { life: 0.3, max: 0.3, size: 2, color: [1, 0.9, 0.6], add: 1, depth: 999 });
      if (r.z < r.top) return true;
      sounds.push('firework');
      for (let i = 0; i < 70; i++) {
        const t = Math.random() * 6.283, p = Math.acos(Math.random() * 2 - 1), sp = 1.1 + Math.random() * 0.4;
        particle(r.u, r.v, r.z, { du: Math.sin(p) * Math.cos(t) * sp, dv: Math.sin(p) * Math.sin(t) * sp, dz: Math.cos(p) * sp * 42, g: 30, life: 1.4, max: 1.4, size: 2, color: r.color, add: 1, depth: 999 });
      }
      return false;
    });
    particles = particles.filter((p) => {
      p.life -= dt;
      p.u += p.du * dt; p.v += p.dv * dt; p.z += p.dz * dt; p.dz -= p.g * dt; p.size += p.grow * dt;
      return p.life > 0;
    });
    if (particles.length > 2500) particles.splice(0, particles.length - 2500);

    // fåglar på dagen
    if (birds.length < 3 && night < 0.3 && Math.random() < dt * 0.2) {
      const u = -4, v = 8 + Math.random() * (SIZE - 16);
      birds.push({ u, v, z: 110 + Math.random() * 60, n: 3 + Math.floor(Math.random() * 6) });
    }
    birds = birds.filter((b) => { b.u += dt * 2.2; b.v -= dt * 0.5; return b.u < SIZE + 6; });
    // båtar
    if (boats.length < 3 && waterCells.length > 40 && (boatsSeen < 3 || Math.random() < dt * 0.15)) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      // första båtarna finns redan ute på vattnet, senare seglar in från kanten
      const v = boatsSeen < 3 ? CENTER.y - 18 + Math.random() * 34 : dir > 0 ? -2 : SIZE + 2;
      boatsSeen++;
      boats.push({ u: 1.5 + Math.random() * 3, v, dir, kind: Math.floor(Math.random() * 2), speed: 0.45 + Math.random() * 0.5 });
    }
    boats = boats.filter((b) => {
      b.v += b.dir * b.speed * dt;
      if (Math.random() < dt * 9) particle(b.u + (Math.random() - 0.5) * 0.3, b.v - b.dir * 0.7, 1, { life: 1.6, max: 1.6, size: 4, grow: 5, color: [0.8, 0.92, 1], a: 0.4 });
      return b.v > -3 && b.v < SIZE + 3;
    });
    // polishelikopter när hettan stiger
    if (stars(s) >= 2) {
      heli ||= { u: -5, v: 20 };
      const targets = s.buildings.filter((b) => isIllegal(s, BUILDINGS[b.type]));
      const target = targets.length ? targets[Math.floor(time / 9) % targets.length] : s.buildings[0];
      if (target) {
        const tu = target.x + Math.cos(time * 0.5) * 2.5, tv = target.y + Math.sin(time * 0.5) * 2.5;
        heli.u += Math.max(-4, Math.min(4, tu - heli.u)) * dt * 0.7;
        heli.v += Math.max(-4, Math.min(4, tv - heli.v)) * dt * 0.7;
        heli.tu = target.x + 0.8 + Math.sin(time * 1.3) * 0.9; heli.tv = target.y + 0.8 + Math.cos(time * 1.1) * 0.9;
      }
    } else heli = null;
  }

  // ---------- Bildruta ----------
  function draw(s, ui, dt, time) {
    const dpr = window.devicePixelRatio || 1;
    viewW = el.clientWidth; viewH = el.clientHeight;
    const cw = Math.max(1, Math.floor(viewW * dpr)), ch = Math.max(1, Math.floor(viewH * dpr));
    if (el.width !== cw || el.height !== ch) { el.width = cw; el.height = ch; }
    const scale = cam.zoom < 1 ? Math.max(0.5, cam.zoom * dpr) : Math.max(1, Math.round(cam.zoom * dpr));
    cam.scale = scale / dpr;
    const vw = Math.min(gfx.maxSize, Math.ceil(cw / scale)), vh = Math.min(gfx.maxSize, Math.ceil(ch / scale));
    gfx.resize(vw, vh);
    const ox = Math.round(cam.x - cw / scale / 2), oy = Math.round(cam.y - ch / scale / 2);

    let h = 0;
    for (let i = 0; i < s.roads.length; i++) h = (Math.imul(h, 31) + s.roads[i] * 4 + s.terrain[i]) | 0;
    let bh = s.buildings.length;
    for (const b of s.buildings) bh = (Math.imul(bh, 31) + b.id * 8 + (b.closed > 0 ? 1 : 0) + (b.roadOk === false ? 2 : 0) + (b.fire > s.day ? 4 : 0) + b.x + b.y * 57) | 0;
    const sig = `${h}:${bh}:${s.seed}`;
    if (sig !== signature) {
      signature = sig;
      rebuild(s);
      roadSet = new Set(roadCells.map(([x, y]) => idx(x, y)));
    }
    sync(s);

    // dygn: clock 0 = mitt på dagen, 0.5 = midnatt
    const clock = ui.daytime === 'day' ? 0.03 : ui.daytime === 'night' ? 0.5 : s.clock ?? 0.05;
    const elevation = Math.cos(clock * Math.PI * 2);
    const night = 1 - smooth(-0.3, 0.25, elevation);
    const dusk = Math.max(0, 1 - Math.abs(elevation - 0.08) / 0.45);
    const az = Math.PI / 4 + Math.sin(clock * Math.PI * 2) * 1.0;
    let sunDir, sunColor;
    if (elevation > -0.05) {
      const el2 = 0.28 + Math.max(0, elevation) * 0.72;
      sunDir = [Math.cos(az) * Math.cos(el2), Math.sin(az) * Math.cos(el2), Math.sin(el2)];
      sunColor = mix3([0.66, 0.6, 0.5], [1.05, 0.5, 0.16], dusk).map((c) => c * smooth(-0.05, 0.2, elevation));
    } else {
      sunDir = [0.45, 0.62, 0.64];
      sunColor = [0.09, 0.13, 0.27].map((c) => c * smooth(0.05, 0.4, -elevation));
    }
    const wet = noise(Math.floor(s.day / 3), s.seed % 997, 13) < 0.14 ? 1 : 0;
    const target = ui.weather === 'rain' ? 1 : ui.weather === 'clear' ? 0 : wet;
    rain += Math.max(-dt * 0.4, Math.min(dt * 0.4, target - rain));
    let ambient = mix3(mix3([0.6, 0.63, 0.72], [0.17, 0.15, 0.34], night), [0.68, 0.43, 0.48], dusk * 0.8);
    ambient = mix3(ambient, [ambient[2] * 0.7, ambient[2] * 0.75, ambient[2] * 0.85], rain * 0.6);
    sunColor = sunColor.map((c) => c * (1 - rain * 0.8));

    fires = s.incidents.filter((i) => i.kind === 'fire' || i.kind === 'explosion').map((i) => ({ b: { x: i.x, y: i.y }, n: i.size, h: (BUILDINGS[i.type]?.look.h || 16) * 1.4 }));

    const moving = !ui.paused;
    if (moving) {
      for (const c of cars) move(c, dt);
      for (const w of walkers) move(w, dt);
      effects(s, dt, time, night);
    }

    const dyn = [], lights = [], parts = [];
    const margin = 300;
    const visible = (u, v) => { const [x, y] = worldPos(u, v); return x > ox - margin && x < ox + vw + margin && y > oy - margin && y < oy + vh + margin; };
    const lamp = (u, v, z, color, r, i) => { if (visible(u, v)) lights.push(u, v, z, r, color[0], color[1], color[2], i); };
    const glowFactor = Math.max(night, rain * 0.5);
    for (const l of staticLights) {
      const k = l.i * (0.12 + 0.88 * glowFactor) * 1.25;
      lamp(l.u, l.v, l.z, l.color, l.r, k);
    }

    for (const c of cars) {
      const [u, v] = actorPos(c, 0.18);
      if (!visible(u, v)) continue;
      const kind = c.police ? 'police' : c.kind;
      sprite(dyn, `car_${kind}_${c.dir}`, u, v, { phase: c.speed * 20 });
      const [dx, dy] = DIRS[c.dir];
      if (night > 0.25 || rain > 0.5) {
        const nose = carLength(kind) / 2;
        lamp(u + dx * (nose + 0.35), v + dy * (nose + 0.35), 8, [1, 0.93, 0.7], 1.05, 0.9 * glowFactor);
        lamp(u - dx * (nose + 0.12), v - dy * (nose + 0.12), 6, [1, 0.1, 0.1], 0.45, 0.9 * glowFactor);
      }
      if (c.police && stars(s) > 0) {
        const red = Math.floor(time * 5 + c.speed * 9) % 2;
        lamp(u, v, 18, red ? [1, 0.1, 0.1] : [0.15, 0.3, 1], 1.8, 1.6);
      }
    }
    for (const w of walkers) {
      const [u, v] = actorPos(w, w.side * 0.4);
      if (!visible(u, v)) continue;
      const frame = moving ? Math.floor(w.t * 14) % 4 : 0;
      sprite(dyn, `person${w.kind}_${frame}`, u, v);
      if (w.cid && w.cid === ui.selectedCitizen) {
        const [x, y] = worldPos(u, v, 30 + Math.sin(time * 6) * 2);
        for (let k = 0; k < 4; k++) parts.push(x - 4 + k, y + k, 9 - k * 2, 1, 1, 1, 1, 1, 9999, 0);
      }
    }
    drawIncidents(s, time, dyn, lamp, parts);
    drawBoss(s, time, dyn, lamp, parts);
    // köer och dörrvakter på kvällen
    if (night > 0.45) {
      for (const q of queues) {
        const count = Math.min(7, 2 + Math.floor((q.b.util || 0.3) * 5));
        for (let k = 0; k < count; k++) {
          const u = q.b.x + q.n / 2 + 0.3 + k * 0.14, v = q.b.y + q.n - 0.03 + (k % 2) * 0.05;
          if (u < q.b.x + q.n - 0.02 && visible(u, v)) sprite(dyn, `person${(q.b.id * 3 + k * 5) % 12}_${Math.floor(time * 1.3 + k) % 6 === 0 ? 1 : 0}`, u, v);
        }
        sprite(dyn, `person${PEOPLE - 1}_0`, q.b.x + q.n / 2 - 0.34, q.b.y + q.n - 0.04);
      }
    }
    for (const b of boats) {
      sprite(dyn, `boat${b.kind}`, b.u, b.v + Math.sin(time + b.u) * 0.02, { z: Math.round(Math.sin(time * 2 + b.u * 3)), phase: b.u });
      lamp(b.u, b.v, 20, [1, 0.75, 0.4], 1.7, glowFactor);
    }
    if (heli) {
      const z = 190 + Math.sin(time * 2) * 3;
      sprite(dyn, 'heli', heli.u, heli.v, { z });
      const [x, y] = worldPos(heli.u, heli.v, z + 31);
      const blade = 30 * Math.abs(Math.cos(time * 23)) + 4;
      parts.push(x - blade, y, blade * 2, 1, 0.75, 0.78, 0.85, 0.85, 9999, 0);
      if (heli.tu !== undefined && night > 0.2) {
        lamp(heli.tu, heli.tv, 40, [0.85, 0.92, 1], 2.4, 2.4);
        for (let k = 1; k < 14; k++) {
          const t = k / 14, [bx, by] = worldPos(lerp(heli.u, heli.tu, t), lerp(heli.v, heli.tv, t), lerp(z + 18, 0, t));
          parts.push(bx - k * 1.5, by, k * 3, 7, 0.75, 0.85, 1, 0.055, 9999, 1);
        }
      }
    }

    // pariserhjul
    for (const { b } of wheels) {
      const [cx, cy] = worldPos(b.x + 1.2, b.y + 1.2, 73);
      const depth = OY + (b.x + b.y + 2.6) * 16;
      const R = 58, turn = time * 0.35;
      const dot = (x, y, w, hh, c, a, add) => parts.push(x, y, w, hh, c[0], c[1], c[2], a, depth, add);
      for (let i = 0; i < 90; i++) {
        const t = (i / 90) * 6.283 + turn;
        dot(cx + Math.cos(t) * R, cy + Math.sin(t) * R, 2, 2, [0.92, 0.92, 0.96], 1, 0);
        if (i % 5 === 0) dot(cx + Math.cos(t) * (R + 3), cy + Math.sin(t) * (R + 3), 2, 2, hex(['#ff3ea5', '#5ad1ff', '#ffd23e'][(i / 5 + Math.floor(time * 4)) % 3]), 1, 0.6);
      }
      for (let k = 0; k < 10; k++) {
        const t = (k / 10) * 6.283 + turn;
        for (let j = 6; j < R; j += 3) dot(cx + Math.cos(t) * j, cy + Math.sin(t) * j, 1, 1, [0.7, 0.72, 0.8], 1, 0);
        const gx = cx + Math.cos(t) * R, gy = cy + Math.sin(t) * R;
        dot(gx - 4, gy, 9, 7, hex(['#ff5964', '#5ad1ff', '#ffd23e', '#9dff6b', '#c07aff'][k % 5]), 1, 0);
        dot(gx - 2, gy + 2, 5, 2, [0.15, 0.1, 0.2], 1, 0);
      }
      lamp(b.x + 1.4, b.y + 1.4, 70, [1, 0.45, 0.75], 3, 0.3 + glowFactor * 0.9);
    }
    for (const f of fires) lamp(f.b.x + f.n / 2, f.b.y + f.n, 20, [1, 0.45, 0.1], f.n + 1.5, 1.4 + Math.random() * 0.5);
    for (const f of birds) for (let i = 0; i < f.n; i++) {
      const [x, y] = worldPos(f.u - (i % 3) * 0.35 - i * 0.12, f.v + i * 0.33, f.z + (i % 2) * 6);
      const flap = Math.sin(time * 9 + i) > 0 ? -1 : 1;
      for (const [dx, dy] of [[0, 0], [-2, flap], [2, flap], [-1, 0], [1, 0]]) parts.push(x + dx, y + dy, 1, 1, 0.08, 0.07, 0.12, 1, 9999, 0);
    }
    for (const p of particles) {
      const [x, y] = worldPos(p.u, p.v, p.z);
      const fade = Math.min(1, (p.life / p.max) * 1.6);
      parts.push(x - p.size / 2, y - p.size / 2, p.size, p.size, p.color[0], p.color[1], p.color[2], p.a * fade, p.depth ? (p.depth === 999 ? 9999 : OY + p.depth * 16) : OY + (p.u + p.v) * 16 + 24, p.add);
      if (p.add === 1 && p.depth === 999 && p.life > 1) lamp(p.u, p.v, Math.min(255, p.z), p.color, 2, 0.05);
    }

    // markör och spökbyggnad
    const ghost = [];
    let cursor = [0, 0, 0, 0], cursorColor = [1, 1, 1, 0.35];
    if (ui.hover && !ui.menu) {
      const type = ui.tool;
      const n = type && type !== 'road' && type !== 'bulldoze' ? BUILDINGS[type].size : 1;
      cursor = [ui.hover.x, ui.hover.y, n, 1];
      cursorColor = ui.hoverError ? [1, 0.2, 0.2, 0.5] : type === 'bulldoze' ? [1, 0.55, 0.15, 0.55] : type ? [0.4, 1, 0.6, 0.4] : [1, 1, 1, 0.22];
      if (type && type !== 'road' && type !== 'bulldoze') sprite(ghost, type, ui.hover.x, ui.hover.y, { tint: ui.hoverError ? [1, 0.45, 0.45] : [1, 1, 1], emit: 0.62 });
    }
    // uppgraderade byggnader får guldmärken
    for (const b of s.buildings) {
      if (!(b.level > 1) || !visible(b.x, b.y)) continue;
      const def = BUILDINGS[b.type];
      const [x, y] = worldPos(b.x + def.size - 0.05, b.y + def.size - 0.05, 6);
      for (let k = 0; k < b.level - 1; k++) for (const [dx, dy, w] of [[1, 0, 1], [0, 1, 3], [1, 2, 1]]) parts.push(x - 8 + k * 6 + dx, y + dy, w, 1, 1, 0.82, 0.25, 1, 9999, 0);
    }
    // varningsmarkörer
    if (Math.floor(time * 2) % 2 === 0) {
      for (const b of s.buildings) {
        const closed = b.closed > 0;
        if (!closed && b.roadOk !== false) continue;
        const def = BUILDINGS[b.type], [x, y] = worldPos(b.x + def.size / 2, b.y + def.size / 2, def.look.h * 1.7 + 46);
        parts.push(x - 7, y - 2, 15, 17, 0.08, 0.05, 0.12, 0.9, 9999, 0);
        if (closed) for (let i = 0; i < 9; i++) parts.push(x - 4 + i, y + 2 + i, 2, 2, 1, 0.35, 0.4, 1, 9999, 0, x + 4 - i, y + 2 + i, 2, 2, 1, 0.35, 0.4, 1, 9999, 0);
        else parts.push(x - 1, y + 1, 3, 8, 1, 0.82, 0.25, 1, 9999, 0, x - 1, y + 11, 3, 3, 1, 0.82, 0.25, 1, 9999, 0);
      }
    }

    // vad som syns och hörs just nu, för ljudet
    const near = (u, v) => { const [x, y] = worldPos(u, v); return x > ox && x < ox + vw && y > oy && y < oy + vh; };
    let water = 0;
    for (let k = 0; k < 48; k++) {
      const X = (ox + ((k % 8) + 0.5) * vw / 8 - OX) / 32, Y = (oy + (Math.floor(k / 8) + 0.5) * vh / 6 - OY) / 16;
      const tx = Math.floor((X + Y) / 2), ty = Math.floor((Y - X) / 2);
      if (!inside(tx, ty) || s.terrain[idx(tx, ty)] === WATER) water++;
    }
    const zoomed = Math.min(1, cam.zoom);
    scene = {
      night, rain, stars: stars(s), water: water / 48,
      cars: cars.filter((c) => near(c.x, c.y)).length * zoomed, walkers: walkers.filter((w) => near(w.x, w.y)).length * zoomed,
      heli: heli ? (near(heli.u, heli.v) ? 1 : 0.35) : 0, fires: fires.filter((q) => near(q.b.x, q.b.y)).length,
    };

    // kartlagret ändras bara när en dag går eller staden byggs om
    const key = ui.overlay && s.maps ? `${ui.overlay}:${s.day}` : '';
    if (key && key !== overlayKey) { setOverlay(s, ui.overlay); overlayKey = key; }
    gfx.batches.dynamic.upload(dyn);
    gfx.batches.lights.upload(lights);
    gfx.batches.particles.upload(parts);
    gfx.batches.ghost.upload(ghost);
    gfx.render({
      x: ox, y: oy, scale, time, night, rain, ambient, sunColor, sunDir, quality: ui.quality === 'low' ? 0 : 1,
      overlay: !!(ui.overlay && s.maps), cursor, cursorColor, maxHeight,
    });
  }

  // Utryckningar, vrak, bråk och upplopp
  function drawIncidents(s, time, dyn, lamp, parts) {
    for (const inc of s.incidents) {
      const u = inc.x + inc.size / 2, v = inc.y + inc.size / 2;
      if (inc.kind === 'crash') {
        sprite(dyn, 'wreck', u, v);
        if (Math.random() < 0.08) particle(u, v, 8, { dz: 16, life: 1.6, max: 1.6, size: 4, grow: 5, color: [0.3, 0.28, 0.3], a: 0.6 });
      }
      if (inc.kind === 'riot') {
        for (let k = 0; k < 14; k++) {
          const a = k * 2.4 + time * 0.3, r = 0.3 + (k % 4) * 0.22;
          const du = u + Math.cos(a) * r, dv = inc.y + inc.size + 0.3 + Math.sin(a) * r * 0.5;
          sprite(dyn, `person${(k * 5) % 12}_${Math.floor(time * 8 + k) % 4}`, du, dv, { z: Math.abs(Math.sin(time * 7 + k)) * 3 | 0 });
          if (k % 4 === 0) { const [x, y] = worldPos(du, dv, 24); parts.push(x - 6, y - 4, 12, 7, 0.95, 0.9, 0.8, 1, 9999, 0, x - 4, y - 2, 8, 1, 0.8, 0.1, 0.2, 1, 9999, 0); }
        }
        lamp(u, inc.y + inc.size, 20, [1, 0.4, 0.15], 2.5, 1 + Math.random() * 0.6);
      }
      if ((inc.kind === 'shootout' || inc.kind === 'robbery') && Math.random() < 0.12) lamp(u + Math.random() - 0.5, v + Math.random() - 0.5, 12, [1, 0.9, 0.5], 1.6, 2.6);
      if (inc.kind === 'blackout' && Math.random() < 0.2) particle(u + Math.random() - 0.5, v, 30, { dz: -20, life: 0.4, max: 0.4, size: 2, color: [0.6, 0.85, 1], add: 1, depth: 999 });
      if (inc.kind === 'overdose') sprite(dyn, 'person3_0', u, inc.y + inc.size - 0.05);
      if (inc.kind === 'star' || inc.kind === 'highroller') {
        sprite(dyn, 'car_limo_0', u, inc.y + inc.size + 0.32);
        if (Math.random() < 0.06) lamp(u + Math.random() * 2 - 1, inc.y + inc.size + 0.2, 16, [1, 1, 1], 1.2, 2.4);
      }
      if (inc.eta !== null && inc.from && inc.unit !== 'crew') drawResponder(s, inc, dyn, lamp, time);
    }
  }

  function drawResponder(s, inc, dyn, lamp, time) {
    let route = routes.get(inc.id);
    if (!route) {
      const from = s.buildings.find((b) => b.id === inc.from);
      const starts = from ? doorsOf(s, from) : [];
      const at = s.buildings.find((b) => b.id === inc.bid);
      const goals = at ? doorsOf(s, at) : [[inc.x, inc.y]];
      const path = starts.length && goals.length ? findPath(s, { x: starts[0][0], y: starts[0][1] }, goals) : null;
      route = { path: path ? [starts[0], ...path] : [] };
      routes.set(inc.id, route);
    }
    const p = route.path;
    if (p.length < 2) return;
    const since = inc.sent ?? inc.eta - 2;
    const span = Math.max(1, inc.eta - since);
    const t = Math.max(0, Math.min(1, (s.day - since + (s.frac || 0)) / span)) * (p.length - 1);
    const i = Math.min(p.length - 2, Math.floor(t)), f = t - i;
    const [ax, ay] = p[i], [bx, by] = p[i + 1];
    const dir = bx > ax ? 0 : by > ay ? 1 : bx < ax ? 2 : 3;
    const u = lerp(ax, bx, f) + 0.5, v = lerp(ay, by, f) + 0.5;
    const kind = { police: 'police', fire: 'firetruck', medic: 'ambulance' }[inc.unit];
    sprite(dyn, `car_${kind}_${dir}`, u, v);
    lamp(u, v, 20, Math.floor(time * 6) % 2 ? [1, 0.1, 0.1] : [0.2, 0.35, 1], 2.4, 2);
  }

  function drawBoss(s, time, dyn, lamp, parts) {
    const b = s.boss;
    if (!b) return;
    const next = b.path[0];
    const u = (next ? lerp(b.x, next[0], b.step) : b.x) + 0.5, v = (next ? lerp(b.y, next[1], b.step) : b.y) + 0.5;
    const within = b.inside && s.buildings.find((q) => q.id === b.inside);
    if (within) {
      const n = BUILDINGS[within.type].size;
      bossAt = [within.x + n / 2, within.y + n / 2];
      return;
    }
    bossAt = [u, v];
    const frame = next ? Math.floor(time * 9) % 4 : 0;
    const dx = next ? next[0] - b.x : 0, dy = next ? next[1] - b.y : 1;
    for (let g = 0; g < b.guards; g++) {
      const back = 0.28 + g * 0.18, side = g % 2 ? 0.2 : -0.2;
      sprite(dyn, `person13_${frame}`, u - dx * back + side * Math.abs(dy), v - dy * back + side * Math.abs(dx));
    }
    sprite(dyn, `boss${{ suit: 0, queen: 1, leather: 2 }[b.look] || 0}_${frame}`, u, v);
    lamp(u, v, 14, [1, 0.8, 0.45], 0.9, 0.7);
    const [x, y] = worldPos(u, v, 1);
    for (let a = 0; a < 20; a++) { const t = (a / 20) * 6.283 + time; parts.push(x + Math.cos(t) * 8, y + Math.sin(t) * 4, 2, 1, 1, 0.82, 0.25, 1, OY + (u + v) * 16 - 2, 0.3); }
  }

  function setOverlay(s, key) {
    const data = new Uint8Array(SIZE * SIZE * 4);
    const illegal = new Set();
    if (key === 'illegal') for (const b of s.buildings) if (isIllegal(s, BUILDINGS[b.type])) for (let y = 0; y < BUILDINGS[b.type].size; y++) for (let x = 0; x < BUILDINGS[b.type].size; x++) illegal.add(idx(b.x + x, b.y + y));
    const good = ['police', 'fire', 'beauty', 'health', 'school'].includes(key);
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (s.terrain[i] === WATER) continue;
      const v = key === 'illegal' ? (illegal.has(i) ? 100 : 0) : s.maps[key][i];
      if (v < 2) continue;
      const t = Math.min(1, v / (key === 'beauty' ? 60 : 80));
      data.set(good ? [60, 200, 255, 50 + t * 160] : [255, 40, 70, 50 + t * 160], i * 4);
    }
    gfx.setOverlay(data);
  }

  // ---------- Kamera och träffar ----------
  const toWorld = (mx, my) => [(mx - el.clientWidth / 2) / cam.scale + cam.x, (my - el.clientHeight / 2) / cam.scale + cam.y];
  function toTile(mx, my) {
    const [wx, wy] = toWorld(mx, my);
    const X = (wx - OX) / 32, Y = (wy - OY) / 16;
    return { x: Math.floor((X + Y) / 2), y: Math.floor((Y - X) / 2) };
  }
  function citizenAt(mx, my) {
    const [wx, wy] = toWorld(mx, my);
    for (const w of walkers) {
      const [x, y] = worldPos(...actorPos(w, w.side * 0.4));
      if (w.cid && Math.abs(x - wx) < 6 && wy < y + 2 && wy > y - 17) return w.cid;
    }
    return null;
  }
  function pan(dx, dy) {
    cam.x = Math.max(OX - SIZE * 32, Math.min(OX + SIZE * 32, cam.x + dx));
    cam.y = Math.max(OY, Math.min(OY + SIZE * 32, cam.y + dy));
  }
  function zoomBy(step) {
    const i = ZOOMS.indexOf(cam.zoom);
    cam.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + step))];
  }
  function center() { [cam.x, cam.y] = worldPos(CENTER.x, CENTER.y); }
  // Skärmkoordinat (css-pixlar) för en punkt i världen, för ikoner ovanpå kartan
  function toScreen(u, v, z = 0) {
    const [x, y] = worldPos(u, v, z);
    return [(x - cam.x) * cam.scale + viewW / 2, (y - cam.y) * cam.scale + viewH / 2];
  }
  const citizenPositions = () => walkers.filter((w) => w.cid).map((w) => [w.cid, ...actorPos(w, w.side * 0.4)]);
  function follow(k) { const [x, y] = worldPos(...bossAt); cam.x += (x - cam.x) * k; cam.y += (y - cam.y) * k; }

  return { draw, toTile, citizenAt, pan, zoomBy, center, cam, toScreen, citizenPositions, follow, bossPos: () => bossAt, soundscape: () => scene, takeSounds: () => sounds.splice(0), invalidate() { signature = ''; }, stats: () => ({ cars: cars.length, walkers: walkers.length, particles: particles.length }) };
}
