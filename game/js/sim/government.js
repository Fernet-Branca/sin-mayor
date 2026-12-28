// Borgmästaren som tar över när du förlorar: ett valprogram utifrån hur din stad ser ut,
// och ett projekt i taget som river, ersätter, flyttar, bygger och drar nya vägar.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { SIZE, WATER, GRASS, idx, inside, occupancy, removeBuilding, addNews } from './state.js';
import { isIllegal } from './sim.js';

export const FIRST_PROJECT = 10, PROJECT_EVERY = 20;
const COMPENSATION = 0.4; // av byggpriset, för lagliga verksamheter som rivs
const SAFE = 9; // så långt från hem, skolor och vård ska smutsen ligga

const center = (b, def = BUILDINGS[b.type]) => [b.x + (def.size - 1) / 2, b.y + (def.size - 1) / 2];
const gap = (a, b) => { const [x, y] = center(a), [u, v] = center(b); return Math.hypot(x - u, y - v); };
const free = (s, b) => !s.incidents.some((i) => i.bid === b.id); // hus med pågående larm får vänta
const all = (s, test) => s.buildings.filter((b) => test(BUILDINGS[b.type], b) && free(s, b));
const homes = (s) => s.buildings.filter((b) => BUILDINGS[b.type].homes);
const sensitive = (s) => s.buildings.filter((b) => { const d = BUILDINGS[b.type]; return d.homes || d.serves === 'edu' || d.serves === 'health'; });
const dirtyPlants = (s) => all(s, (d, b) => b.type === 'nuclear' || b.type === 'powerplant');
const badNeighbours = (s) => {
  const near = sensitive(s);
  return all(s, (d, b) => (d.pollution || 0) >= 3 && !d.power && !isIllegal(s, d) && near.some((q) => gap(b, q) < SAFE - 3));
};
// Hem som saknar en viss sorts service inom räckhåll
const uncovered = (s, type, key) => {
  const have = s.buildings.filter((b) => BUILDINGS[b.type].cover?.[key]);
  return homes(s).filter((h) => !have.some((b) => gap(h, b) <= BUILDINGS[b.type].cover[key]));
};
const SERVICES = [['school', 'school'], ['clinic', 'health'], ['police', 'police'], ['fire', 'fire']];
const drab = (s) => {
  const green = s.buildings.filter((b) => (BUILDINGS[b.type].beauty || 0) >= 2 && BUILDINGS[b.type].cat === 'deco');
  return homes(s).filter((h) => !green.some((p) => gap(h, p) <= 4));
};

// score: hur angelägen frågan är i just din stad. plan: nästa åtgärd, eller null när inget finns kvar att göra.
export const PLATFORMS = {
  energy: {
    name: tr('Avveckla kärnkraft och kolkraft'), bans: { types: ['nuclear', 'powerplant'] },
    score: (s) => dirtyPlants(s).reduce((n, b) => n + (b.type === 'nuclear' ? 100 : 9), 0),
    plan(s) {
      const plant = dirtyPlants(s).sort((a, b) => (b.type === 'nuclear') - (a.type === 'nuclear'))[0];
      if (!plant) return null;
      const supply = s.buildings.reduce((n, b) => n + (BUILDINGS[b.type].power || 0), 0);
      // ny el först, så att staden inte släcks ner
      if (supply - BUILDINGS[plant.type].power < (s.stats?.powerUse || 0)) return { kind: 'build', type: 'solar', otherwise: plant.id };
      return { kind: 'replace', id: plant.id, type: 'solar' };
    },
  },
  dirty: {
    name: tr('Flytta sopor och smutsig industri från hem och skolor'), bans: {},
    score: (s) => badNeighbours(s).length * 12,
    plan(s) { const b = badNeighbours(s)[0]; return b ? { kind: 'move', id: b.id } : null; },
  },
  adult: {
    name: tr('Städa bort vuxennöjena'), bans: { cats: ['adult'] },
    score: (s) => all(s, (d) => d.cat === 'adult').length * 6,
    plan(s) {
      const b = all(s, (d) => d.cat === 'adult')[0];
      return b ? { kind: 'replace', id: b.id, type: BUILDINGS[b.type].size > 1 ? 'church' : 'park' } : null;
    },
  },
  crime: {
    name: tr('Riv den undre världen'), bans: { illegal: true },
    score: (s) => all(s, (d) => isIllegal(s, d)).length * 7,
    plan(s) { const b = all(s, (d) => isIllegal(s, d))[0]; return b ? { kind: 'demolish', id: b.id } : null; },
  },
  welfare: {
    name: tr('Skola, vård och trygghet åt alla'), bans: {},
    score: (s) => SERVICES.reduce((n, [t, k]) => n + uncovered(s, t, k).length, 0) * 2,
    plan(s) {
      const [type, missing] = SERVICES.map(([t, k]) => [t, uncovered(s, t, k)]).sort((a, b) => b[1].length - a[1].length)[0];
      return missing.length ? { kind: 'build', type, near: missing[0].id } : null;
    },
  },
  housing: {
    name: tr('Tak över huvudet'), bans: {},
    score: (s) => (s.stats?.homeless || 0) * 3,
    plan(s) { return (s.stats?.homeless || 0) > 3 ? { kind: 'build', type: 'apartment' } : null; },
  },
  green: {
    name: tr('En grönare stad'), bans: {},
    score: () => 1, // finns alltid att lova
    plan(s) { const h = drab(s)[0]; return h ? { kind: 'build', type: 'park', near: h.id } : null; },
  },
};

export const platforms = (s) => Object.keys(PLATFORMS)
  .map((id) => [id, PLATFORMS[id].score(s)]).filter(([, score]) => score > 0)
  .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);

export const platformNames = (ids) => ids.map((id) => PLATFORMS[id].name).join(' · ');

// ---------- Mark och vägar ----------
function fits(s, def, x, y, occ) {
  for (let yy = y; yy < y + def.size; yy++) {
    for (let xx = x; xx < x + def.size; xx++) {
      if (!inside(xx, yy)) return false;
      const i = idx(xx, yy);
      if (s.terrain[i] === WATER || s.roads[i] || occ[i]) return false;
    }
  }
  if (!def.needsWater) return true;
  for (let yy = y - 2; yy < y + def.size + 2; yy++) {
    for (let xx = x - 2; xx < x + def.size + 2; xx++) if (inside(xx, yy) && s.terrain[idx(xx, yy)] === WATER) return true;
  }
  return false;
}

// Kortaste vägdragningen från tomten till vägnätet genom ledig mark: [] om tomten redan har väg, null om det inte går
export function roadTo(s, def, x, y, occ, max = 14) {
  if (def.noRoad) return [];
  const own = new Set();
  for (let yy = y; yy < y + def.size; yy++) for (let xx = x; xx < x + def.size; xx++) own.add(idx(xx, yy));
  const sides = [];
  for (let k = 0; k < def.size; k++) sides.push([x + k, y - 1], [x + k, y + def.size], [x - 1, y + k], [x + def.size, y + k]);
  if (sides.some(([u, v]) => inside(u, v) && s.roads[idx(u, v)])) return [];
  const seen = new Set();
  const queue = [];
  const visit = (u, v, path) => {
    if (!inside(u, v)) return;
    const i = idx(u, v);
    if (own.has(i) || seen.has(i) || occ[i] || s.terrain[i] === WATER) return;
    seen.add(i);
    queue.push([u, v, path]);
  };
  for (const [u, v] of sides) visit(u, v, []);
  for (let n = 0; n < queue.length; n++) {
    const [u, v, path] = queue[n];
    if (s.roads[idx(u, v)]) return path;
    if (path.length >= max) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) visit(u + du, v + dv, [...path, idx(u, v)]);
  }
  return null;
}

// Bästa tomten: nära det den ska betjäna, långt från hem om den smutsar ner, och helst intill en väg
function findSite(s, type, { near, away, skip } = {}) {
  const def = BUILDINGS[type];
  const occ = occupancy(s);
  if (skip) for (let i = 0; i < occ.length; i++) if (occ[i] === skip) occ[i] = null;
  const roads = [];
  for (let i = 0; i < s.roads.length; i++) if (s.roads[i]) roads.push([i % SIZE, Math.floor(i / SIZE)]);
  if (!roads.length) return null;
  const protect = away ? sensitive(s) : [];
  const spots = [];
  for (let y = 0; y <= SIZE - def.size; y++) {
    for (let x = 0; x <= SIZE - def.size; x++) {
      if (!fits(s, def, x, y, occ)) continue;
      const here = { x, y, type };
      if (protect.some((b) => gap(here, b) < SAFE)) continue;
      const [cx, cy] = center(here);
      let dist = Infinity;
      for (const [u, v] of roads) dist = Math.min(dist, Math.abs(u - cx) + Math.abs(v - cy));
      spots.push({ x, y, cost: dist * 2 + (near ? gap(here, near) * 3 : 0) });
    }
  }
  spots.sort((a, b) => a.cost - b.cost);
  for (const spot of spots.slice(0, 40)) {
    const path = roadTo(s, def, spot.x, spot.y, occ);
    if (path) return { ...spot, path };
  }
  return null;
}

function lay(s, type, site) {
  const def = BUILDINGS[type];
  for (const i of site.path) { s.roads[i] = 1; s.terrain[i] = GRASS; }
  for (let y = site.y; y < site.y + def.size; y++) for (let x = site.x; x < site.x + def.size; x++) s.terrain[idx(x, y)] = GRASS;
}

function raise(s, type, site) {
  lay(s, type, site);
  // stadens egna byggen: borgmästaren betalar driften så länge de styr
  s.buildings.push({ id: s.nextId++, type, x: site.x, y: site.y, closed: 0, eff: 0, util: 0, public: true });
}

function tearDown(s, b) {
  const def = BUILDINGS[b.type];
  const paid = isIllegal(s, def) || b.public ? 0 : Math.round(def.cost * COMPENSATION);
  removeBuilding(s, b);
  s.cash += paid;
  return paid ? tr` Du får $${paid} i ersättning.` : '';
}

// Utför en åtgärd. Returnerar nyheten, eller null om den inte längre går att genomföra.
export function carryOut(s, plan) {
  const b = plan.id && s.buildings.find((q) => q.id === plan.id);
  if (plan.id && (!b || !free(s, b))) return null;
  if (plan.kind === 'demolish') {
    const name = BUILDINGS[b.type].name;
    const paid = tearDown(s, b);
    return tr`🏗️ Borgmästaren river ${name}.` + paid;
  }
  if (plan.kind === 'replace') {
    const old = BUILDINGS[b.type], next = BUILDINGS[plan.type];
    const site = { x: b.x, y: b.y, path: next.size <= old.size ? roadTo(s, next, b.x, b.y, occupancy(s)) || [] : [] };
    const paid = tearDown(s, b);
    raise(s, plan.type, site);
    return tr`🏗️ Borgmästaren river ${old.name} och bygger ${next.name} på tomten.` + paid;
  }
  if (plan.kind === 'move') {
    const def = BUILDINGS[b.type];
    const site = findSite(s, b.type, { away: true, skip: b });
    if (!site) return null;
    lay(s, b.type, site);
    Object.assign(b, { x: site.x, y: site.y });
    return tr`🚚 Borgmästaren flyttar ${def.name} längre bort från bostäderna.`;
  }
  const def = BUILDINGS[plan.type];
  const near = plan.near && s.buildings.find((q) => q.id === plan.near);
  const site = findSite(s, plan.type, { near, away: (def.pollution || 0) >= 3 });
  if (!site) return plan.otherwise ? carryOut(s, { kind: 'replace', id: plan.otherwise, type: plan.type }) : null;
  raise(s, plan.type, site);
  return tr`🏗️ Borgmästaren bygger ${def.name}.`;
}

// Nästa projekt: frågorna i valprogrammet turas om
function nextPlan(s) {
  const o = s.opposition;
  for (let n = 0; n < o.program.length; n++) {
    const id = o.program[(o.turn + n) % o.program.length];
    const plan = PLATFORMS[id].plan(s);
    if (plan) { o.turn = (o.turn + n + 1) % o.program.length; return plan; }
  }
  return null;
}

export function describePlan(s, plan) {
  const b = plan.id && s.buildings.find((q) => q.id === plan.id);
  if (plan.id && !b) return tr('Planerar om …');
  if (plan.kind === 'demolish') return tr`Riva ${BUILDINGS[b.type].name}`;
  if (plan.kind === 'replace') return tr`Riva ${BUILDINGS[b.type].name} och bygga ${BUILDINGS[plan.type].name}`;
  if (plan.kind === 'move') return tr`Flytta ${BUILDINGS[b.type].name}`;
  return tr`Bygga ${BUILDINGS[plan.type].name}`;
}

// Borgmästaren tillträder med sitt program. Det styr också vad du får bygglov för.
export function takeOffice(s, program) {
  const o = s.opposition;
  o.program = program?.length ? program : platforms(s);
  const bans = o.program.map((id) => PLATFORMS[id].bans);
  o.bans = { types: bans.flatMap((b) => b.types || []), cats: bans.flatMap((b) => b.cats || []), illegal: bans.some((b) => b.illegal) };
  o.turn = 0;
  o.next = null;
  o.wait = s.day + FIRST_PROJECT;
  if (o.program.length) addNews(s, tr`📜 Borgmästarens valprogram: ${platformNames(o.program)}.`);
}

export function governmentDay(s) {
  const o = s.opposition;
  if (!o.program) takeOffice(s); // sparningar från före valprogrammen
  if (!o.next) {
    if (s.day < o.wait - FIRST_PROJECT) return;
    const plan = nextPlan(s);
    if (!plan) { o.wait = s.day + PROJECT_EVERY + FIRST_PROJECT; return; }
    o.next = { day: Math.max(o.wait, s.day + 1), plan };
    addNews(s, tr`📋 Borgmästaren planerar: ${describePlan(s, plan)}.`);
    return;
  }
  if (s.day < o.next.day) return;
  const news = carryOut(s, o.next.plan);
  if (news) addNews(s, news);
  o.next = null;
  o.wait = s.day + PROJECT_EVERY;
}
