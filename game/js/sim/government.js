// Borgmästaren och stadens frågor. Inget program är skrivet i förväg: löften och projekt räknas fram
// ur hur just din stad ser ut och vilka som bor i den, och prövas om inför varje projekt.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { SIZE, WATER, GRASS, idx, inside, occupancy, removeBuilding, addNews, rand, levelBoost, upgradeCost, MAX_LEVEL } from './state.js';
import { isIllegal } from './sim.js';
import { POLICIES } from '../data/content.js';

export const FIRST_PROJECT = 10, PROJECT_EVERY = 20;
// Borgmästaren har stadskassan och lånen att röra sig med, varken mer eller mindre.
const LOAN_MAX = 30000, LOAN_STEP = 5000;
const REFORMS = 6; // så många lagar hinner ändras vid tillträdet, resten får röstas om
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

const noticed = (s) => all(s, (d) => isIllegal(s, d));
const watched = (s, b) => (s.buildings.some((p) => BUILDINGS[p.type].cover?.police && gap(p, b) <= BUILDINGS[p.type].cover.police) ? 1 : 0);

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
    sev: (s) => noticed(s).reduce((n, b) => n + (watched(s, b) ? 14 : 5), 0) * (s.policies.bribes ? 0.2 : 1),
    plan: (s) => { const b = noticed(s).sort((a, c) => watched(s, c) - watched(s, a))[0]; return b ? { kind: 'demolish', id: b.id } : null; },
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
  s.buildings.push({ id: s.nextId++, type, x: site.x, y: site.y, closed: 0, eff: 0, util: 0 });
}

// Utför en åtgärd. Returnerar nyheten, eller null om den inte längre går att genomföra.
export function carryOut(s, plan) {
  const b = plan.id && s.buildings.find((q) => q.id === plan.id);
  if (plan.id && (!b || !free(s, b))) return null;
  if (plan.kind === 'demolish') {
    const name = BUILDINGS[b.type].name;
    removeBuilding(s, b);
    return tr`🏗️ Borgmästaren river ${name}.`;
  }
  if (plan.kind === 'replace') {
    const old = BUILDINGS[b.type], next = BUILDINGS[plan.type];
    const site = { x: b.x, y: b.y, path: next.size <= old.size ? roadTo(s, next, b.x, b.y, occupancy(s)) || [] : [] };
    removeBuilding(s, b);
    raise(s, plan.type, site);
    return tr`🏗️ Borgmästaren river ${old.name} och bygger ${next.name} på tomten.`;
  }
  if (plan.kind === 'move') {
    const def = BUILDINGS[b.type];
    const site = findSite(s, b.type, { away: def.cat === 'adult' ? pious : true, skip: b });
    if (!site) return null;
    lay(s, b.type, site);
    Object.assign(b, { x: site.x, y: site.y });
    return tr`🚚 Borgmästaren flyttar ${def.name} längre bort från bostäderna.`;
  }
  if (plan.kind === 'upgrade') {
    b.level = (b.level || 1) + 1;
    return tr`🏗️ Borgmästaren bygger ut ${BUILDINGS[b.type].name}.`;
  }
  const def = BUILDINGS[plan.type];
  const near = plan.near && s.buildings.find((q) => q.id === plan.near);
  const site = findSite(s, plan.type, { near, away: (def.pollution || 0) >= 3 });
  if (!site) return plan.otherwise ? carryOut(s, { kind: 'replace', id: plan.otherwise, type: plan.type }) : null;
  raise(s, plan.type, site);
  return tr`🏗️ Borgmästaren bygger ${def.name}.`;
}

// ---------- Lagar och skatt, avgjorda av hur staden ser ut ----------
const count = (s, ...types) => s.buildings.filter((b) => types.includes(b.type)).length;
const SITUATION = {
  brothel: (s) => count(s, 'brothel', 'escort') * 3,
  casino: (s) => count(s, 'casino', 'megacasino', 'pyramid') * 3,
  weed: (s) => count(s, 'weedfarm', 'coffeeshop', 'weedlounge') * 2,
  curfew: (s) => ((s.stats?.crime || 0) - 18) * 0.5,
  martial: (s) => ((s.stats?.crime || 0) - 35) * 0.5 - 4,
  welfare: (s) => ((s.stats?.unemployment || 0) - 0.1) * 60,
  freecare: (s) => (0.8 - (s.stats?.sat.health ?? 1)) * 30,
  green: (s) => s.buildings.reduce((n, b) => n + (BUILDINGS[b.type].pollution || 0), 0) * 0.3 - 2,
  tourism: (s) => Math.min(8, (s.stats?.tourists || 0) / 25),
  rentcap: (s) => (s.stats?.homeless || 0) * 0.3 + (s.rentLevel - 100) * 0.2 - 2,
  sobriety: (s) => (s.stats?.addicts || 0) - 2,
  subsidy: (s) => ((s.stats?.unemployment || 0) - 0.12) * 30,
};
// Positivt: borgmästaren vill ha lagen. Negativt: vill bli av med den. Nära noll: bryr sig inte.
export function stance(s, id) {
  const pol = POLICIES[id];
  const voters = Object.entries(pol.mood).reduce((n, [f, v]) => n + v * share(s, f), 0);
  return voters + (SITUATION[id]?.(s) || 0) - (pol.cost || 0) / 400;
}
export const wanted = (s) => Object.keys(POLICIES).filter((id) => !POLICIES[id].secret)
  .map((id) => ({ id, score: stance(s, id) }))
  .filter(({ id, score }) => (s.policies[id] ? score < -3 : score > 3))
  .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
  .map(({ id }) => ({ id, on: !s.policies[id] }));

export function idealTax(s) {
  const happy = s.stats?.happiness ?? 60;
  const tax = 11 + (share(s, 'workers') + share(s, 'green')) * 5 - share(s, 'business') * 7 - (happy < 45 ? 2 : 0);
  return Math.round(Math.max(6, Math.min(18, tax)));
}

function reform(s) {
  s.taxRate = idealTax(s);
  const changes = wanted(s).slice(0, REFORMS);
  // det programmet förbjuder dras också in
  if (s.opposition.bans.cats.includes('adult') && s.policies.brothel && !changes.some((c) => c.id === 'brothel')) changes.push({ id: 'brothel', on: false });
  for (const c of changes) s.policies[c.id] = c.on;
  const list = changes.map((c) => `${c.on ? '+' : '−'} ${POLICIES[c.id].name}`).join(', ');
  addNews(s, tr`⚖️ Skatten blir ${s.taxRate} %. ${list || tr('Lagarna får ligga kvar.')}`);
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
  // växer den undre världen nog för att märkas tar hon itu med den, vad hon än lovat
  if (!program.includes('illegal') && severity(s, 'illegal') > 30) { program.push('illegal'); addNews(s, tr`📜 Nytt i borgmästarens program: ${issueTitle('illegal')}.`); }
  for (const i of now) {
    if (program.filter((id) => alive.has(id)).length >= 3) break;
    if (program.includes(i.id)) continue;
    program.push(i.id);
    addNews(s, tr`📜 Nytt i borgmästarens program: ${issueTitle(i.id)}.`);
  }
  setProgram(s, program);
}

// Vad ett projekt kostar stadskassan
export function planCost(s, plan) {
  const b = plan.id && s.buildings.find((q) => q.id === plan.id);
  if (plan.kind === 'demolish') return Math.round((b ? BUILDINGS[b.type].cost : 0) * 0.1);
  if (plan.kind === 'move') return Math.round((b ? BUILDINGS[b.type].cost : 0) * 0.5);
  if (plan.kind === 'upgrade') return b ? upgradeCost(b) : 0;
  return BUILDINGS[plan.type].cost;
}
// Vad hon kan få fram: kassan och det banken ännu lånar ut
const means = (s) => s.cash + Math.max(0, Math.floor((LOAN_MAX - s.loan) / LOAN_STEP)) * LOAN_STEP;
function borrow(s, needed) {
  let taken = 0;
  while (s.cash < needed && s.loan + LOAN_STEP <= LOAN_MAX) { s.loan += LOAN_STEP; s.cash += LOAN_STEP; taken += LOAN_STEP; }
  if (taken) addNews(s, tr`🏦 Borgmästaren lånar $${taken}.`);
}

// Går det inte runt lånar hon, höjer skatten och säljer till sist av det som kostar mest
function balance(s) {
  if (s.cash < 0) borrow(s, 0);
  else if (s.loan && s.cash > 25000) { s.loan -= LOAN_STEP; s.cash -= LOAN_STEP; }
  if (s.cash >= 0 || s.day % 30 !== 0) return;
  if (s.taxRate < 20) { s.taxRate = Math.min(20, s.taxRate + 2); addNews(s, tr`⚖️ Kassan är tom. Skatten höjs till ${s.taxRate} %.`); }
  const costly = all(s, (d, b) => !b.own && !d.homes && !d.power && !d.water && !d.unique && d.upkeep > 100)
    .sort((a, b) => BUILDINGS[b.type].upkeep * levelBoost(b) - BUILDINGS[a.type].upkeep * levelBoost(a))[0];
  if (costly) {
    s.cash += Math.round(BUILDINGS[costly.type].cost * 0.3);
    addNews(s, tr`🏚️ Borgmästaren säljer av ${BUILDINGS[costly.type].name} för att klara ekonomin.`);
    removeBuilding(s, costly);
  }
}

// Gott om pengar och inget akut: bygg ut det staden redan har
function improve(s) {
  if (s.cash < 40000) return null;
  const list = all(s, (d, q) => !q.own && (d.homes || d.cap || d.jobs) && !d.pollution && (q.level || 1) < MAX_LEVEL);
  const b = list[Math.floor(rand(s) * list.length)];
  return b ? { kind: 'upgrade', id: b.id } : null;
}
// Ju fetare kassa, desto högre tempo
const pace = (s) => (s.cash > 200000 ? 4 : s.cash > 60000 ? 10 : PROJECT_EVERY);

// Nästa projekt: kriser först, annars det tyngsta löftet. Borgmästaren är inte ofelbar.
function nextPlan(s) {
  const o = s.opposition;
  // blev folk missnöjdare av det senaste? Då läggs programmet om
  const happy = s.stats?.happiness ?? 60;
  if (o.last && o.mood - happy > 5) {
    addNews(s, tr('📜 Borgmästaren ändrar kurs efter folkets klagomål.'));
    setProgram(s, platforms(s));
  }
  o.mood = happy;
  const now = issues(s);
  revise(s, now);
  const rank = (i) => (parts(i.id)[0].urgent ? 1e6 : 0) + i.weight * (i.id === o.last ? 0.3 : 1);
  const queue = now.filter((i) => parts(i.id)[0].urgent || o.program.includes(i.id)).sort((a, b) => rank(b) - rank(a));
  const plans = queue.map((i) => { const plan = issuePlan(s, i.id); return plan && { ...plan, issue: i.id }; }).filter(Boolean);
  // ibland tar hon fel fråga först
  if (plans.length > 1 && !parts(plans[0].issue)[0].urgent && rand(s) < 0.25) [plans[0], plans[1]] = [plans[1], plans[0]];
  // och ibland blir det ett prestigebygge ingen har bett om
  if (rand(s) < 0.08 && s.cash >= BUILDINGS.plaza.cost && all(s, (d, b) => b.type === 'plaza').length < 3) return { kind: 'build', type: 'plaza' };
  // Räcker inte pengarna hinner hon med något billigare en gång, sedan sparar hon
  const goal = plans.find((p) => p.issue === o.saving) || plans[0];
  if (!goal) return improve(s);
  const affordable = (p) => planCost(s, p) <= means(s);
  let plan = goal;
  if (affordable(goal)) o.saving = null;
  else {
    plan = plans.find((p) => p !== goal && affordable(p) && (!o.saving || parts(p.issue)[0].urgent));
    if (!o.saving) addNews(s, tr`💰 Borgmästaren sparar till: ${describePlan(s, goal)}.`);
    o.saving = goal.issue;
    if (!plan) return null;
  }
  o.last = plan.issue;
  return plan;
}

export function describePlan(s, plan) {
  const b = plan.id && s.buildings.find((q) => q.id === plan.id);
  if (plan.id && !b) return tr('Planerar om …');
  if (plan.kind === 'demolish') return tr`Riva ${BUILDINGS[b.type].name}`;
  if (plan.kind === 'replace') return tr`Riva ${BUILDINGS[b.type].name} och bygga ${BUILDINGS[plan.type].name}`;
  if (plan.kind === 'move') return tr`Flytta ${BUILDINGS[b.type].name}`;
  if (plan.kind === 'upgrade') return tr`Bygga ut ${BUILDINGS[b.type].name}`;
  return tr`Bygga ${BUILDINGS[plan.type].name}`;
}

// Borgmästaren tillträder med det hon lovade, eller med det staden behöver just då
export function takeOffice(s, program) {
  const o = s.opposition;
  setProgram(s, program?.length ? program : platforms(s));
  o.last = null;
  o.next = null;
  o.saving = null;
  o.mood = s.stats?.happiness ?? 60;
  o.wait = s.day + Math.min(FIRST_PROJECT, pace(s));
  if (o.program.length) addNews(s, tr`📜 Borgmästarens valprogram: ${platformNames(o.program)}.`);
}

// Vid maktskiftet delas staden: det skumma är ditt, resten är stadens
function claim(s) {
  for (const b of s.buildings) { delete b.public; if (isIllegal(s, BUILDINGS[b.type])) b.own = true; }
  delete s.opposition.budget;
  s.opposition.owned = true;
}

export function inaugurate(s, program) {
  takeOffice(s, program);
  reform(s);
  claim(s);
}

export function governmentDay(s) {
  const o = s.opposition;
  if (!o.program?.every((id) => parts(id)[0])) takeOffice(s); // sparningar från före valprogrammen
  if (!o.owned) claim(s);
  balance(s);
  if (!o.next) {
    if (s.day < o.wait - Math.min(FIRST_PROJECT, pace(s))) return;
    const plan = nextPlan(s);
    if (!plan) { o.wait = s.day + pace(s) + FIRST_PROJECT; return; }
    o.next = { day: Math.max(o.wait, s.day + 1), plan };
    addNews(s, tr`📋 Borgmästaren planerar: ${describePlan(s, plan)}.`);
    return;
  }
  if (s.day < o.next.day) return;
  const cost = planCost(s, o.next.plan);
  if (cost <= means(s)) borrow(s, cost);
  const news = cost <= s.cash ? carryOut(s, o.next.plan) : null;
  if (news) { s.cash -= cost; addNews(s, news); }
  o.next = null;
  o.wait = s.day + pace(s);
}

// ---------- Förslagen du röstar om ----------
// likes: vad grupperna tycker. Går förslaget igenom och väljarna ogillar det vinner du på det.
const EXTRAS = {
  night: { name: tr('Stäng nattklubbarna tidigare'), desc: tr('Vuxennöjena hålls stängda i 20 dagar.'), likes: { moral: 16, party: -18 },
    weight: (s) => count2(s, 'adult') * share(s, 'moral') * 4 },
  police: { name: tr('Fler poliser på gatorna'), desc: tr('Tryggare gator, men hettan stiger för dig.'), likes: { moral: 12, business: 8, party: -8 },
    weight: (s) => Math.max(0, (s.stats?.crime || 0) - 12) / 4 },
  food: { name: tr('Matstöd till de fattiga'), desc: tr('Borgmästaren får beröm om det går igenom.'), likes: { workers: 14, green: 6, business: -8 },
    weight: (s) => (s.stats?.unemployment || 0) * 20 + (s.stats?.homeless || 0) / 3 },
  festival: { name: tr('Stadsfest på stadens bekostnad'), desc: tr('Populärt. Borgmästaren vill synas.'), likes: { party: 14, business: 6, moral: -8 },
    weight: (s) => Math.max(0, 65 - (s.stats?.happiness ?? 65)) / 5 },
  parks: { name: tr('Gröna satsningen'), desc: tr('Parker och strängare utsläppskrav.'), likes: { green: 18, business: -10 },
    weight: (s) => drab(s).length / 4 + share(s, 'green') * 4 },
  // ett rent självmål: även borgmästare gör dumheter
  office: { name: tr('Lyxrenovera borgmästarkontoret'), desc: tr('Guldkranar för skattepengar. Skandal i vardande.'), likes: { workers: -10, moral: -6, green: -4 },
    weight: () => 0.4 },
};
function count2(s, cat) { return s.buildings.filter((b) => BUILDINGS[b.type].cat === cat).length; }

export function motionDef(s, motion = s.motion) {
  const [kind, law] = motion.id.split(':');
  let def;
  if (kind === 'law') {
    const pol = POLICIES[law];
    const sign = motion.on ? 1 : -1;
    def = { name: `${motion.on ? tr('Införa') : tr('Avskaffa')} "${pol.name}"`, desc: pol.desc,
      likes: Object.fromEntries(Object.entries(pol.mood).map(([f, v]) => [f, v * sign])), run: () => { s.policies[law] = motion.on; } };
  } else if (kind === 'tax') {
    const value = motion.value ?? 17;
    const up = value > s.taxRate;
    def = { name: up ? tr`Höj skatten till ${value} %` : tr`Sänk skatten till ${value} %`,
      desc: up ? tr('Folk kommer att klaga, mest på borgmästaren.') : tr('Plånböckerna jublar. Borgmästaren också.'),
      likes: up ? { workers: -12, business: -14, party: -6 } : { workers: 10, business: 14, party: 4 }, run: () => { s.taxRate = value; } };
  } else {
    const run = {
      night: () => { for (const b of s.buildings) if (BUILDINGS[b.type].cat === 'adult') b.closed = Math.max(b.closed, 20); },
      police: () => { s.heat = Math.min(100, s.heat + 12); },
    }[kind];
    def = { ...EXTRAS[kind], run };
  }
  const liked = Object.entries(def.likes).reduce((n, [f, v]) => n + v * share(s, f), 0);
  return { ...def, gain: Math.round(Math.max(-5, Math.min(5, -liked / 2))) };
}

// Ett förslag ur det som är aktuellt just nu
export function draftMotion(s, last) {
  const options = wanted(s).map(({ id, on }) => ({ id: `law:${id}`, on, weight: Math.abs(stance(s, id)) / 3 }));
  const tax = idealTax(s);
  if (Math.abs(tax - s.taxRate) >= 2) options.push({ id: 'tax', value: tax, weight: Math.abs(tax - s.taxRate) });
  // en tom kassa får borgmästaren att vilja höja skatten
  else if ((s.opposition?.budget ?? 0) < 2000 && s.taxRate < 18) options.push({ id: 'tax', value: Math.min(18, s.taxRate + 3), weight: 4 });
  for (const [id, x] of Object.entries(EXTRAS)) if (x.weight(s) > 0) options.push({ id, weight: x.weight(s) });
  const open = options.filter((o) => o.id !== last);
  let roll = rand(s) * open.reduce((n, o) => n + o.weight, 0);
  const { weight, ...motion } = open.find((o) => (roll -= o.weight) <= 0) || open.at(-1) || { id: 'office' };
  return motion;
}
