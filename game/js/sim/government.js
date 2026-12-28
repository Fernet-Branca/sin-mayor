// Borgmästaren och stadens frågor. Inget program är skrivet i förväg: löften och projekt räknas fram
// ur hur just din stad ser ut och vilka som bor i den, och prövas om inför varje projekt.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { SIZE, WATER, GRASS, idx, inside, occupancy, removeBuilding, addNews, rand } from './state.js';
import { isIllegal } from './sim.js';

export const FIRST_PROJECT = 10, PROJECT_EVERY = 20;
const COMPENSATION = 0.4; // av byggpriset, för lagliga verksamheter som rivs
const SAFE = 9; // så långt från hem, skolor och vård ska smutsen ligga

const center = (b, def = BUILDINGS[b.type]) => [b.x + (def.size - 1) / 2, b.y + (def.size - 1) / 2];
const gap = (a, b) => { const [x, y] = center(a), [u, v] = center(b); return Math.hypot(x - u, y - v); };
const free = (s, b) => !s.incidents.some((i) => i.bid === b.id); // hus med pågående larm får vänta
const all = (s, test) => s.buildings.filter((b) => test(BUILDINGS[b.type], b) && free(s, b));
const homes = (s) => s.buildings.filter((b) => BUILDINGS[b.type].homes);
const isSensitive = (d) => d.homes || d.serves === 'edu' || d.serves === 'health';
const sensitive = (s) => s.buildings.filter((b) => isSensitive(BUILDINGS[b.type]));
const pious = (d) => d.serves === 'edu' || d.serves === 'faith';
const share = (s, f) => (s.citizens.length ? s.citizens.filter((c) => c.faction === f).length / s.citizens.length : 0.2);

// Smutsiga verksamheter av en sort som ligger för nära hem, skolor eller vård
const badNeighbours = (s, type) => {
  const near = sensitive(s);
  return all(s, (d, b) => b.type === type && near.some((q) => gap(b, q) < SAFE - 3));
};
const dirtyTypes = (s) => [...new Set(s.buildings.map((b) => b.type))]
  .filter((t) => { const d = BUILDINGS[t]; return (d.pollution || 0) >= 3 && !d.power && !isIllegal(s, d); });
// Vuxennöjen intill en skola eller kyrka
const badVice = (s) => {
  const near = s.buildings.filter((b) => pious(BUILDINGS[b.type]));
  return all(s, (d, b) => d.cat === 'adult' && near.some((q) => gap(b, q) < 6));
};
// Hem som saknar en viss sorts service inom räckhåll
const uncovered = (s, key) => {
  const have = s.buildings.filter((b) => BUILDINGS[b.type].cover?.[key]);
  return homes(s).filter((h) => !have.some((b) => gap(h, b) <= BUILDINGS[b.type].cover[key]));
};
const drab = (s) => {
  const green = s.buildings.filter((b) => (BUILDINGS[b.type].beauty || 0) >= 2 && BUILDINGS[b.type].cat === 'deco');
  return homes(s).filter((h) => !green.some((p) => gap(h, p) <= 4));
};
const shortage = (s, what) => (s.stats && s.stats.powerUse > s.stats[what] ? 100 : 0);
const lacking = (s, key, below, weight) => (s.stats && s.citizens.length > 10 && s.stats.sat[key] < below ? (1 - s.stats.sat[key]) * weight : 0);
const supply = (s) => s.buildings.reduce((n, b) => n + (BUILDINGS[b.type].power || 0), 0);

// Ta bort ett smutsigt kraftverk, men ordna ny el först så att staden inte släcks ner
function retire(s, type) {
  const plant = all(s, (d, b) => b.type === type)[0];
  if (!plant) return null;
  if (supply(s) - BUILDINGS[type].power < (s.stats?.powerUse || 0)) return { kind: 'build', type: 'solar', otherwise: plant.id };
  return { kind: 'replace', id: plant.id, type: 'solar' };
}
const service = (type, key, title, likes, weight) => ({
  title, likes, sev: (s) => uncovered(s, key).length * weight,
  plan: (s) => { const h = uncovered(s, key)[0]; return h ? { kind: 'build', type, near: h.id } : null; },
});
const build = (type, sev) => (s) => (sev(s) ? { kind: 'build', type: typeof type === 'function' ? type(s) : type } : null);

// En sorts fråga per rad. sev: hur stort problemet är just nu (0 = finns inte).
// likes: vad grupperna tycker om att det åtgärdas. ban: vad som inte längre får bygglov.
const KINDS = {
  nuclear: {
    title: () => tr('Avveckla kärnkraften'), likes: { green: 20, moral: 6, business: -12, workers: -4 }, ban: { types: ['nuclear'] },
    sev: (s) => all(s, (d, b) => b.type === 'nuclear').length * 70, plan: (s) => retire(s, 'nuclear'),
  },
  coal: {
    title: () => tr('Stäng kolkraften'), likes: { green: 18, business: -8, workers: -6 }, ban: { types: ['powerplant'] },
    sev: (s) => all(s, (d, b) => b.type === 'powerplant').length * 8, plan: (s) => retire(s, 'powerplant'),
  },
  move: {
    title: (type) => tr`${BUILDINGS[type].name}: bort från hem och skolor`, likes: { green: 14, workers: 6, business: -4 },
    sev: (s, type) => { const near = sensitive(s); return badNeighbours(s, type).reduce((n, b) => n + 30 + 10 * near.filter((q) => gap(b, q) < SAFE - 3).length, 0); },
    plan: (s, type) => { const b = badNeighbours(s, type)[0]; return b ? { kind: 'move', id: b.id } : null; },
  },
  vicenear: {
    title: () => tr('Flytta vuxennöjena bort från skolor och kyrkor'), likes: { moral: 18, party: -8 },
    sev: (s) => badVice(s).length * 12, plan: (s) => { const b = badVice(s)[0]; return b ? { kind: 'move', id: b.id } : null; },
  },
  adult: {
    title: () => tr('Städa bort vuxennöjena'), likes: { moral: 20, party: -20, business: -4 }, ban: { cats: ['adult'] },
    sev: (s) => (share(s, 'moral') > 0.2 ? all(s, (d) => d.cat === 'adult').length * share(s, 'moral') * 25 : 0),
    plan: (s) => { const b = all(s, (d) => d.cat === 'adult')[0]; return b ? { kind: 'replace', id: b.id, type: BUILDINGS[b.type].size > 1 ? 'church' : 'park' } : null; },
  },
  illegal: {
    title: () => tr('Riv den undre världen'), likes: { moral: 12, business: 8, party: -6 }, ban: { illegal: true },
    sev: (s) => all(s, (d) => isIllegal(s, d)).length * 7,
    plan: (s) => { const b = all(s, (d) => isIllegal(s, d))[0]; return b ? { kind: 'demolish', id: b.id } : null; },
  },
  school: service('school', 'school', () => tr('Skola nära alla hem'), { workers: 10, green: 4 }, 2),
  clinic: service('clinic', 'health', () => tr('Vård nära alla hem'), { workers: 12, moral: 4 }, 2.5),
  fire: service('fire', 'fire', () => tr('Brandskydd i hela staden'), { business: 6, workers: 4 }, 1.5),
  police: {
    ...service('police', 'police', () => tr('Poliser i varje kvarter'), { moral: 10, business: 12, party: -6 }, 1),
    sev: (s) => uncovered(s, 'police').length * (1 + (s.stats?.crime || 0) / 10),
  },
  housing: {
    title: () => tr('Tak över huvudet åt alla'), likes: { workers: 14, green: 4 },
    sev: (s) => ((s.stats?.homeless || 0) > 3 ? s.stats.homeless * 3 : 0),
    plan: build('apartment', (s) => (s.stats?.homeless || 0) > 3),
  },
  jobs: {
    title: () => tr('Jobb åt alla'), likes: { workers: 16, business: 8, green: -4 },
    sev: (s) => (s.stats && s.citizens.length > 20 && s.stats.unemployment > 0.15 ? s.stats.unemployment * 120 : 0),
    plan: build((s) => (share(s, 'green') > 0.25 ? 'farm' : 'factory'), (s) => s.stats?.unemployment > 0.15),
  },
  food: {
    title: () => tr('Mat på alla bord'), likes: { workers: 10 }, sev: (s) => lacking(s, 'food', 0.8, 80),
    plan: build('diner', (s) => lacking(s, 'food', 0.8, 1)),
  },
  fun: {
    title: () => tr('Mer att göra på kvällarna'), likes: { party: 14, moral: -4 }, sev: (s) => lacking(s, 'fun', 0.6, 40),
    plan: build((s) => (share(s, 'moral') > 0.3 ? 'cinema' : 'bar'), (s) => lacking(s, 'fun', 0.6, 1)),
  },
  faith: {
    title: () => tr('En kyrka för församlingen'), likes: { moral: 14, party: -4 },
    sev: (s) => (share(s, 'moral') > 0.25 ? lacking(s, 'faith', 0.5, 40) : 0),
    plan: build('church', (s) => lacking(s, 'faith', 0.5, 1)),
  },
  green: {
    title: () => tr('En grönare stad'), likes: { green: 14, workers: 4 }, sev: (s) => drab(s).length * 1.5,
    plan: (s) => { const h = drab(s)[0]; return h ? { kind: 'build', type: 'park', near: h.id } : null; },
  },
  garbage: {
    title: () => tr('Få bort soporna från gatorna'), likes: { green: 8, workers: 8, business: 6 },
    sev: (s) => ((s.stats?.dirtiness || 0) > 0.1 ? s.stats.dirtiness * 100 : 0),
    plan: build('recycle', (s) => (s.stats?.dirtiness || 0) > 0.1),
  },
  power: {
    title: () => tr('Slut på strömavbrotten'), likes: { business: 12, workers: 6 }, urgent: true, sev: (s) => shortage(s, 'powerSupply'),
    plan: build((s) => (share(s, 'green') > 0.25 || s.opposition?.bans?.types.includes('powerplant') ? 'solar' : 'powerplant'), (s) => shortage(s, 'powerSupply')),
  },
  water: {
    title: () => tr('Rent vatten i alla kranar'), likes: { workers: 8, green: 4 }, urgent: true, sev: (s) => shortage(s, 'water'),
    plan: build('watertower', (s) => shortage(s, 'water')),
  },
};

// En fråga har ett id som "nuclear" eller "move:dump"
const parts = (id) => { const [kind, arg] = id.split(':'); return [KINDS[kind], arg]; };
export const issueTitle = (id) => { const [k, arg] = parts(id); return k.title(arg); };
export const issueLikes = (id) => parts(id)[0].likes;
export const issueBan = (id) => parts(id)[0].ban || null;
export const severity = (s, id) => { const [k, arg] = parts(id); return k.sev(s, arg); };
const issuePlan = (s, id) => { const [k, arg] = parts(id); return k.plan(s, arg); };
export const platformNames = (ids) => ids.map(issueTitle).join(' · ');

// Frågans vikt: hur stort problemet är, och hur många väljare som vill ha det löst
const appeal = (s, likes) => Math.max(0.3, 1 + Object.entries(likes).reduce((n, [f, v]) => n + v * share(s, f), 0) / 10);
export function issues(s) {
  const ids = [...Object.keys(KINDS).filter((k) => k !== 'move'), ...dirtyTypes(s).map((t) => `move:${t}`)];
  return ids.map((id) => ({ id, severity: severity(s, id), weight: severity(s, id) * appeal(s, issueLikes(id)) }))
    .filter((i) => i.severity > 0).sort((a, b) => b.weight - a.weight);
}

// Tre löften ur det som faktiskt är fel, med lite slump så att två val inte blir likadana
export const platforms = (s) => issues(s).filter((i) => !parts(i.id)[0].urgent) // akuta kriser löser vem som än styr
  .map((i) => [i.id, i.weight * (0.8 + rand(s) * 0.4)])
  .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);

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
  const protect = typeof away === 'function' ? s.buildings.filter((b) => away(BUILDINGS[b.type])) : away ? sensitive(s) : [];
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
    const site = findSite(s, b.type, { away: def.cat === 'adult' ? pious : true, skip: b });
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

// Vad som inte får byggas följer av programmet
function setProgram(s, program) {
  const o = s.opposition;
  o.program = program;
  const bans = program.map(issueBan).filter(Boolean);
  o.bans = { types: bans.flatMap((b) => b.types || []), cats: bans.flatMap((b) => b.cats || []), illegal: bans.some((b) => b.illegal) };
}

// Löften som är infriade byts mot det som nu är viktigast. Förbud ligger kvar.
function revise(s, now) {
  const o = s.opposition;
  const alive = new Set(now.map((i) => i.id));
  const program = o.program.filter((id) => alive.has(id) || issueBan(id));
  for (const i of now) {
    if (program.filter((id) => alive.has(id)).length >= 3) break;
    if (program.includes(i.id)) continue;
    program.push(i.id);
    addNews(s, tr`📜 Nytt i borgmästarens program: ${issueTitle(i.id)}.`);
  }
  setProgram(s, program);
}

// Nästa projekt: akuta kriser först, annars det tyngsta löftet (helst inte samma sak två gånger i rad)
function nextPlan(s) {
  const o = s.opposition;
  const now = issues(s);
  revise(s, now);
  const rank = (i) => (parts(i.id)[0].urgent ? 1e6 : 0) + i.weight * (i.id === o.last ? 0.3 : 1);
  const queue = now.filter((i) => parts(i.id)[0].urgent || o.program.includes(i.id)).sort((a, b) => rank(b) - rank(a));
  for (const i of queue) {
    const plan = issuePlan(s, i.id);
    if (plan) { o.last = i.id; return { ...plan, issue: i.id }; }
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

// Borgmästaren tillträder med det hon lovade, eller med det staden behöver just då
export function takeOffice(s, program) {
  const o = s.opposition;
  setProgram(s, program?.length ? program : platforms(s));
  o.last = null;
  o.next = null;
  o.wait = s.day + FIRST_PROJECT;
  if (o.program.length) addNews(s, tr`📜 Borgmästarens valprogram: ${platformNames(o.program)}.`);
}

export function governmentDay(s) {
  const o = s.opposition;
  if (!o.program?.every((id) => parts(id)[0])) takeOffice(s); // sparningar från före valprogrammen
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
