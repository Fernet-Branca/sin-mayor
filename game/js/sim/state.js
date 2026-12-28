// Tillstånd, karta, placering och slump. Ingen DOM här: simuleringen kan testas i Node.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { DIFFICULTIES, GANGS, FIRST_NAMES, LAST_NAMES, TRAITS } from '../data/content.js';

export const SIZE = 80;
export const OLD_SIZE = 56;
export const CENTER = { x: 28, y: 36 };
export const SAVE_VERSION = 1;
export const GRASS = 0, WATER = 1, SAND = 2, TREE = 3;

export const idx = (x, y) => y * SIZE + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

// mulberry32 med tillståndet sparat i s.rng
export function rand(s) {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const pick = (s, arr) => arr[Math.floor(rand(s) * arr.length)];

function makeTerrain(s) {
  const t = new Array(SIZE * SIZE).fill(GRASS);
  const phase = rand(s) * 6.28;
  for (let y = 0; y < SIZE; y++) {
    const coast = 8 + Math.round(Math.sin(y / 7 + phase) * 3 + Math.sin(y / 3 + phase) * 1);
    for (let x = 0; x < SIZE; x++) {
      if (x < coast) t[idx(x, y)] = WATER;
      else if (x < coast + 2) t[idx(x, y)] = SAND;
    }
  }
  for (let n = 0; n < 95; n++) {
    const cx = Math.floor(rand(s) * SIZE), cy = Math.floor(rand(s) * SIZE);
    for (let k = 0; k < 7; k++) {
      const x = cx + Math.floor(rand(s) * 5) - 2, y = cy + Math.floor(rand(s) * 5) - 2;
      if (inside(x, y) && t[idx(x, y)] === GRASS) t[idx(x, y)] = TREE;
    }
  }
  return t;
}

export function newGame({ difficulty = 'normal', mode = 'campaign', seed = Date.now() % 1e9, name = tr('Lusthamn') } = {}) {
  const d = DIFFICULTIES[difficulty];
  const s = {
    version: SAVE_VERSION, seed, rng: seed | 0, name, mode, difficulty,
    day: 0, cash: d.cash, dirty: d.dirty, taxRate: 10, rentLevel: 100,
    size: SIZE, terrain: null, roads: new Array(SIZE * SIZE).fill(0),
    incidents: [], returning: [], nextIncident: 50, auto: false, boss: null,
    crew: [], recruits: [], heist: null, heistCooldown: {}, heistResult: null,
    buildings: [], nextId: 1, citizens: [],
    res: { food: 40, goods: 20, booze: 25, weed: 0, pills: 0, dust: 0 },
    policies: {}, council: [], blocked: {}, opposition: null, motion: null, coup: null, heat: 0, approvalMod: 0, moodMod: {},
    gangs: GANGS.map((g) => ({ id: g.id, strength: 25, relation: 0, dead: false, allied: false })),
    scheduled: [], event: null, seenEvents: {}, nextEventDay: 45,
    news: [], history: [], promises: [], opsReady: {}, tourismMods: [],
    election: { day: 540, campaign: 0, rigged: false, result: null },
    chapter: 0, loan: 0, brokeDays: 0, fedDays: 0, gameOver: null, won: false,
    totals: { dirtyEarned: 0, laundered: 0, electionsWon: 0 },
    stats: null,
  };
  s.terrain = makeTerrain(s);
  // Startväg mitt på kartan, med en väg ner till vattnet
  for (let x = 20; x <= 36; x++) setRoad(s, x, CENTER.y);
  for (let y = CENTER.y - 6; y <= CENTER.y + 6; y++) setRoad(s, CENTER.x, y);
  for (let x = 12; x < 20; x++) setRoad(s, x, CENTER.y);
  return s;
}

function setRoad(s, x, y) {
  if (s.terrain[idx(x, y)] === WATER) return;
  s.terrain[idx(x, y)] = GRASS;
  s.roads[idx(x, y)] = 1;
}

// Två plånböcker. Vid makten är stadskassan din att använda; i opposition har du bara dina svarta pengar.
export const funds = (s) => (s.opposition ? s.dirty : s.cash);
export function pay(s, amount) { // negativt belopp = inkomst
  if (s.opposition) s.dirty -= amount; else s.cash -= amount;
}
// Sådant som får betalas svart: svarta pengar först, resten ur kassan om den är din
export const wallet = (s) => (s.opposition ? s.dirty : s.dirty + s.cash);
export function payShady(s, amount) {
  const black = s.opposition ? amount : Math.min(s.dirty, amount);
  s.dirty -= black;
  s.cash -= amount - black;
}
// Sådant bara en regering bygger
const CITY_ONLY = ['cityhall', 'courthouse', 'statue', 'tower', 'police', 'swat', 'jail', 'fire', 'firehq'];

export function occupancy(s) {
  const occ = new Array(SIZE * SIZE).fill(null);
  for (const b of s.buildings) {
    const n = BUILDINGS[b.type].size;
    for (let y = b.y; y < b.y + n; y++) for (let x = b.x; x < b.x + n; x++) occ[idx(x, y)] = b;
  }
  return occ;
}

export function touches(s, b, test) {
  // anropas för varje hus varje bildruta: inga tillfälliga listor
  const n = BUILDINGS[b.type].size;
  const at = (x, y) => inside(x, y) && test(idx(x, y));
  for (let k = 0; k < n; k++) {
    if (at(b.x + k, b.y - 1) || at(b.x + k, b.y + n) || at(b.x - 1, b.y + k) || at(b.x + n, b.y + k)) return true;
  }
  return false;
}

export const hasRoad = (s, b) => BUILDINGS[b.type].noRoad || touches(s, b, (i) => s.roads[i]);

export function buildCost(s, type) {
  const def = BUILDINGS[type];
  if (type === 'road') return def.cost;
  const firms = s.buildings.filter((b) => b.type === 'construction').length;
  return Math.round(def.cost * (1 - Math.min(0.24, firms * 0.06)));
}

// Returnerar null om det går att bygga, annars en förklaring.
export function canPlace(s, type, x, y, occ = occupancy(s)) {
  const def = BUILDINGS[type];
  if (s.gameOver) return tr('Spelet är slut');
  if (s.mode !== 'sandbox' && maxPop(s) < def.unlock) return tr`Låses upp vid ${def.unlock} invånare`;
  if (def.unique && s.buildings.some((b) => b.type === type)) return tr('Kan bara byggas en gång');
  if (s.opposition) {
    if (CITY_ONLY.includes(type)) return tr('Sådant bygger bara den som styr staden.');
    // lagliga verksamheter kräver bygglov; det skumma frågar ingen om lov till
    const bans = s.opposition.bans;
    const lawful = def.license ? s.policies[def.license] : !def.illegal;
    if (lawful && bans && (bans.types.includes(type) || bans.cats.includes(def.cat))) return tr('Borgmästaren ger inget bygglov för det här.');
  }
  for (let yy = y; yy < y + def.size; yy++) {
    for (let xx = x; xx < x + def.size; xx++) {
      if (!inside(xx, yy)) return tr('Utanför kartan');
      const i = idx(xx, yy);
      if (s.terrain[i] === WATER) return tr('Kan inte bygga på vatten');
      if (occ[i] || s.roads[i]) return tr('Upptaget');
    }
  }
  if (def.needsWater) {
    let near = false;
    for (let yy = y - 2; yy < y + def.size + 2; yy++) {
      for (let xx = x - 2; xx < x + def.size + 2; xx++) if (inside(xx, yy) && s.terrain[idx(xx, yy)] === WATER) near = true;
    }
    if (!near) return tr('Måste ligga vid vatten');
  }
  if (funds(s) < buildCost(s, type)) return tr('Inte råd');
  return null;
}

export const maxPop = (s) => Math.max(s.peakPop || 0, s.citizens.length);

export function place(s, type, x, y) {
  if (type === 'road') {
    const i = idx(x, y);
    if (!inside(x, y) || s.roads[i] || s.terrain[i] === WATER || occupancy(s)[i]) return tr('Upptaget');
    if (funds(s) < BUILDINGS.road.cost) return tr('Inte råd');
    pay(s, BUILDINGS.road.cost);
    s.roads[i] = 1;
    s.terrain[i] = GRASS;
    return null;
  }
  const err = canPlace(s, type, x, y);
  if (err) return err;
  pay(s, buildCost(s, type));
  const def = BUILDINGS[type];
  for (let yy = y; yy < y + def.size; yy++) for (let xx = x; xx < x + def.size; xx++) s.terrain[idx(xx, yy)] = GRASS;
  s.buildings.push({ id: s.nextId++, type, x, y, closed: 0, eff: 0, util: 0, ...(s.opposition && { own: true }) });
  return null;
}

// I opposition tillhör allt staden utom det skumma och det du byggt för egna pengar
export const isPublic = (s, b) => !!(s.opposition && !b.own);

export function bulldoze(s, x, y) {
  if (!inside(x, y) || s.gameOver) return false;
  const b = occupancy(s)[idx(x, y)];
  if (b) { if (isPublic(s, b)) return false; removeBuilding(s, b); return true; }
  if (s.roads[idx(x, y)]) { if (s.opposition) return false; s.roads[idx(x, y)] = 0; return true; }
  if (s.terrain[idx(x, y)] === TREE && funds(s) >= 10) { pay(s, 10); s.terrain[idx(x, y)] = GRASS; return true; }
  return false;
}

export const MAX_LEVEL = 3;
export const levelBoost = (b) => 1 + ((b.level || 1) - 1) * 0.4;
export const upgradeCost = (b) => Math.round(BUILDINGS[b.type].cost * 0.7 * (b.level || 1));

export function upgrade(s, b) {
  const d = BUILDINGS[b.type];
  if (!(d.homes || d.jobs || d.cap)) return tr('Kan inte uppgraderas.');
  if ((b.level || 1) >= MAX_LEVEL) return tr('Redan på högsta nivån.');
  const cost = upgradeCost(b);
  if (isPublic(s, b)) return tr('Det är stadens egendom.');
  if (funds(s) < cost) return tr('Inte råd.');
  pay(s, cost);
  b.level = (b.level || 1) + 1;
  return null;
}

export function removeBuilding(s, b) {
  s.buildings.splice(s.buildings.indexOf(b), 1);
  for (const c of s.citizens) {
    if (c.home === b.id) c.home = 0;
    if (c.job === b.id) c.job = 0;
  }
}

export function makeCitizen(s, home) {
  const r = rand(s);
  const trait = r < 0.3 ? 'worker' : r < 0.46 ? 'family' : r < 0.62 ? 'party' : r < 0.74 ? 'hustler' : r < 0.83 ? 'hippie' : r < 0.91 ? 'pious' : 'shady';
  return {
    id: s.nextId++, name: `${pick(s, FIRST_NAMES)} ${pick(s, LAST_NAMES)}`, age: 18 + Math.floor(rand(s) * 50),
    trait, faction: TRAITS[trait].faction, home, job: 0, money: 50 + Math.floor(rand(s) * 200),
    food: 70, fun: 60, vice: 60, health: 90, edu: rand(s) < 0.2 ? 60 : 10,
    happy: 60, addict: 0, sad: 0, works: rand(s) < 0.7,
  };
}

export function addNews(s, text) {
  s.news.unshift({ day: s.day, text });
  if (s.news.length > 60) s.news.pop();
}

export function dateText(day) {
  const months = tr('jan feb mar apr maj jun jul aug sep okt nov dec').split(' ');
  return tr`${(day % 30) + 1} ${months[Math.floor(day / 30) % 12]} år ${Math.floor(day / 360) + 1}`;
}

// Äldre sparningar: större karta och nya fält, utan att något flyttas.
function migrate(s) {
  if (!s.size || s.size < SIZE) {
    const old = s.size || OLD_SIZE;
    const terrain = new Array(SIZE * SIZE).fill(GRASS), roads = new Array(SIZE * SIZE).fill(0);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (x < old && y < old) { terrain[y * SIZE + x] = s.terrain[y * old + x]; roads[y * SIZE + x] = s.roads[y * old + x]; continue; }
      const edge = s.terrain[(old - 1) * old + Math.min(x, old - 1)];
      terrain[y * SIZE + x] = y >= old && x < old && (edge === WATER || edge === SAND) ? edge : ((x * 7 + y * 13) * 31) % 17 === 0 ? TREE : GRASS;
    }
    Object.assign(s, { size: SIZE, terrain, roads });
  }
  const defaults = { incidents: [], returning: [], nextIncident: s.day + 30, auto: false, crew: [], recruits: [], heist: null, heistCooldown: {}, heistResult: null, council: [], blocked: {}, opposition: null, motion: null, coup: null };
  for (const [k, v] of Object.entries(defaults)) if (s[k] === undefined) s[k] = v;
  s.council.length = Math.min(s.council.length, 6); // din egen röst är den sjunde
}

export const serialize = (s) => JSON.stringify(s);

export function deserialize(text) {
  const s = typeof text === 'string' ? JSON.parse(text) : text;
  if (!s || s.version !== SAVE_VERSION || !Array.isArray(s.buildings) || !Array.isArray(s.citizens)) {
    throw new Error(tr('Sparfilen har fel format eller version'));
  }
  migrate(s);
  // Byggnader som tagits bort i en uppdatering rensas bort.
  s.buildings = s.buildings.filter((b) => BUILDINGS[b.type]);
  return s;
}
