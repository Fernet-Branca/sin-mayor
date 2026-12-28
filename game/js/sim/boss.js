// Bossen: din egen figur med hem, behov, relationer och fiender.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { SIZE, idx, inside, rand, addNews, CENTER, hasRoad, levelBoost, funds, pay, wallet, payShady } from './state.js';
import { fill, remember } from './people.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const LOOKS = { suit: tr('Vit kostym'), queen: tr('Röd klänning'), leather: tr('Skinnjacka') };
export const BOSS_NEEDS = [['health', tr('Hälsa')], ['energy', tr('Energi')], ['hunger', tr('Mätthet')], ['fun', tr('Nöje')], ['social', tr('Sällskap')], ['respect', tr('Respekt')]];
export const PROTECTION = {
  guard: { name: tr('Livvakt'), cost: 1500, wage: 300, max: 4 },
  vest: { name: tr('Skottsäker väst'), cost: 2000, max: 1 },
  car: { name: tr('Pansarbil'), cost: 8000, max: 1 },
};

export function newBoss() {
  return { name: tr('Bossen'), look: 'suit', x: CENTER.x, y: CENTER.y, path: [], step: 0, home: 0, goal: 0, health: 100, energy: 85, hunger: 75, fun: 60, social: 55, respect: 35, guards: 0, vest: 0, car: 0, auto: true, inside: 0, busyUntil: 0, danger: null, nextAttempt: 120, attempts: 0, collected: {} };
}

// Kortaste vägen längs gatorna (bredden först)
export function findPath(s, from, to) {
  const start = idx(from.x, from.y);
  const goals = new Set(to.map(([x, y]) => idx(x, y)));
  const prev = new Map([[start, -1]]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (goals.has(i)) {
      const path = [];
      for (let n = i; n !== start; n = prev.get(n)) path.unshift([n % SIZE, Math.floor(n / SIZE)]);
      return path;
    }
    const x = i % SIZE, y = Math.floor(i / SIZE);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const n = idx(nx, ny);
      if (!inside(nx, ny) || prev.has(n) || !s.roads[n]) continue;
      prev.set(n, i);
      queue.push(n);
    }
  }
  return null;
}

export function doorsOf(s, b) {
  const n = BUILDINGS[b.type].size, out = [];
  for (let k = 0; k < n; k++) for (const [x, y] of [[b.x + k, b.y + n], [b.x + n, b.y + k], [b.x + k, b.y - 1], [b.x - 1, b.y + k]]) if (inside(x, y) && s.roads[idx(x, y)]) out.push([x, y]);
  return out;
}

function start(s) {
  const b = s.boss;
  if (s.roads[idx(b.x, b.y)]) return true;
  // vägen under fötterna revs: flytta till närmaste gata
  let best = null, dist = Infinity;
  s.roads.forEach((r, i) => { if (!r) return; const d = Math.abs((i % SIZE) - b.x) + Math.abs(Math.floor(i / SIZE) - b.y); if (d < dist) { dist = d; best = i; } });
  if (best === null) return false;
  b.x = best % SIZE; b.y = Math.floor(best / SIZE); b.path = []; b.step = 0;
  return true;
}

export function walkTo(s, x, y) {
  const b = s.boss;
  if (!start(s)) return tr('Det finns ingen väg att gå på.');
  const path = findPath(s, b, [[x, y]]);
  if (!path) return tr('Hittar ingen väg dit.');
  Object.assign(b, { path, step: 0, goal: 0, inside: 0, busyUntil: 0 });
  return null;
}

export function visit(s, building) {
  const b = s.boss;
  if (!start(s)) return tr('Det finns ingen väg att gå på.');
  const doors = doorsOf(s, building);
  const path = doors.length && findPath(s, b, doors);
  if (!path) return tr('Hittar ingen väg dit.');
  Object.assign(b, { path, step: 0, goal: building.id, inside: 0, busyUntil: 0 });
  if (!path.length) arrive(s);
  return null;
}

// Vad man kan göra i en byggnad
export function venue(s, building) {
  if (!building) return null;
  const d = BUILDINGS[building.type];
  if (building.id === s.boss.home) return { verb: tr('vilar hemma'), gain: { energy: 60, health: 12 } };
  if (d.serves === 'food') return { verb: tr('äter'), gain: { hunger: 65, social: 8 }, cost: d.price };
  if (d.serves === 'fun') return { verb: tr('roar sig'), gain: { fun: 45, social: 25 }, cost: d.price };
  if (d.serves === 'vice') return { verb: tr('ser showen'), gain: { fun: 50, social: 15, energy: -5 }, cost: d.price };
  if (d.serves === 'health') return { verb: tr('blir omplåstrad'), gain: { health: 50 }, cost: 200 };
  if (d.serves === 'faith') return { verb: tr('biktar sig'), gain: { social: 20, respect: 6 }, cost: 100 };
  if (d.homes) return { verb: tr('hälsar på grannarna'), gain: { social: 25, respect: 3 } };
  if (d.jobs) return { verb: tr('inspekterar'), gain: { respect: 5, social: 8 } };
  return { verb: tr('strosar'), gain: { fun: 12, energy: -3 } };
}

function arrive(s) {
  const b = s.boss;
  const building = s.buildings.find((q) => q.id === b.goal);
  b.goal = 0;
  if (!building) return;
  const v = venue(s, building);
  if (v.cost) pay(s, v.cost);
  for (const [k, n] of Object.entries(v.gain)) b[k] = clamp(b[k] + n);
  b.inside = building.id;
  b.busyUntil = s.day + (building.id === b.home ? 4 : 2);
  // eget ställe: hämta kuvertet en gång i månaden
  const d = BUILDINGS[building.type];
  if (d.jobs && (d.illegal || d.launder || d.serves === 'vice') && (b.collected[building.id] ?? -99) <= s.day - 30) {
    const envelope = Math.round((150 + d.cost * 0.04) * levelBoost(building));
    b.collected[building.id] = s.day;
    s.dirty += envelope;
    s.totals.dirtyEarned += envelope;
    addNews(s, tr`💰 ${b.name} hämtade ett kuvert med $${envelope} på ${d.name}.`);
  }
}

// Förflyttning i realtid: `steps` är antal rutor.
export function moveBoss(s, steps) {
  const b = s.boss;
  if (!b?.path.length) return;
  b.step += steps;
  while (b.step >= 1 && b.path.length) {
    const [x, y] = b.path.shift();
    if (!s.roads[idx(x, y)]) { b.path = []; b.step = 0; return; }
    b.x = x; b.y = y; b.step -= 1;
  }
  if (!b.path.length) { b.step = 0; arrive(s); }
}

export function setHome(s, building) {
  if (!BUILDINGS[building.type].homes) return tr('Där går det inte att bo.');
  s.boss.home = building.id;
  addNews(s, tr`🏠 ${s.boss.name} flyttar in på ${BUILDINGS[building.type].name}.`);
  return null;
}

export function protect(s, kind) {
  const p = PROTECTION[kind], key = kind === 'guard' ? 'guards' : kind;
  if (s.boss[key] >= p.max) return tr('Du har redan det.');
  if (wallet(s) < p.cost) return tr('Inte råd.');
  payShady(s, p.cost);
  s.boss[key]++;
  return null;
}

export const SOCIAL = {
  talk: { label: tr('💬 Prata'), rel: 8, happy: 3, social: 15 },
  drink: { label: tr('🍸 Bjud på drink'), cost: 50, rel: 14, happy: 6, social: 20, fun: 10 },
  gift: { label: tr('🎁 Ge en gåva'), cost: 400, rel: 25, happy: 12, social: 8, respect: 2 },
  flirt: { label: tr('😘 Flörta'), social: 20, fun: 15 },
  threaten: { label: tr('👊 Hota'), rel: -35, happy: -15, respect: 7 },
  recruit: { label: tr('🤝 Värva till ligan'), need: 45 },
  guard: { label: tr('🛡️ Anlita som livvakt'), need: 35 },
};

export function interact(s, citizenId, action) {
  const c = s.citizens.find((q) => q.id === citizenId), a = SOCIAL[action], b = s.boss;
  if (!c || !a) return tr('Personen är borta.');
  fill(c);
  if ((c.talked ?? -9) >= s.day) return tr`${c.name} har fått nog av dig för idag.`;
  if (a.need && c.rel < a.need) return tr`${c.name} litar inte tillräckligt på dig (${a.need} krävs).`;
  if (a.cost && funds(s) < a.cost) return tr('Inte råd.');
  if (action === 'recruit' && s.crew.some((m) => m.cid === c.id)) return tr`${c.name} är redan med i ligan.`;
  if (action === 'guard' && c.guard) return tr`${c.name} vaktar redan din rygg.`;
  if (action === 'recruit' && s.crew.length >= 8) return tr('Ligan är full.');
  if (action === 'guard' && b.guards >= PROTECTION.guard.max) return tr('Du har nog med livvakter.');
  c.talked = s.day;
  if (a.cost) pay(s, a.cost);
  for (const k of ['social', 'fun', 'respect']) if (a[k]) b[k] = clamp(b[k] + a[k]);
  if (action === 'recruit') {
    const role = ['driver', 'muscle', 'hacker', 'blaster', 'insider', 'cracker'][c.id % 6];
    s.crew.push({ id: s.nextId++, cid: c.id, name: c.name, role, skill: 1 + (c.id % 3), wage: 200, hire: 0, loyalty: clamp(c.rel + 20), status: 'ready', until: 0 });
    remember(s, c, tr('Gick med i ligan'));
    return tr`${c.name} går med i ligan.`;
  }
  if (action === 'guard') {
    b.guards++;
    c.guard = true;
    remember(s, c, tr`Blev livvakt åt ${b.name}`);
    return tr`${c.name} vaktar din rygg.`;
  }
  if (action === 'flirt') {
    if (rand(s) < 0.25 + c.rel / 150 + b.respect / 400) {
      c.rel = clamp(c.rel + 18, -100, 100); c.love = clamp(c.love + 30); c.happy = clamp(c.happy + 8);
      remember(s, c, tr`Flörtade med ${b.name}`);
      return c.rel > 70 ? tr`${c.name} är helt såld. Ni ses i kväll. 💕` : tr`${c.name} rodnar och ler. 💕`;
    }
    c.rel = clamp(c.rel - 8, -100, 100);
    return tr`${c.name} himlar med ögonen.`;
  }
  c.rel = clamp(c.rel + a.rel, -100, 100);
  c.happy = clamp(c.happy + a.happy);
  if (action === 'threaten') { c.shock = 30; c.safety = clamp(c.safety - 30); s.heat = clamp(s.heat + 3); remember(s, c, tr`Hotades av ${b.name}`); return tr`${c.name} darrar. Ryktet sprider sig.`; }
  s.approvalMod += 0.3;
  remember(s, c, action === 'talk' ? tr`Pratade med ${b.name}` : tr`${b.name} var generös`);
  return tr`${c.name} verkar gilla dig mer.`;
}

export const ATTACKS = {
  driveby: { title: tr('🚗 Drive-by!'), text: tr('En svart bil saktar in. Rutan vevas ner.'), dmg: 55 },
  sniper: { title: tr('🎯 Prickskytt'), text: tr('Något glimmar på ett tak tvärs över gatan.'), dmg: 70 },
  bomb: { title: tr('💣 Bilbomb'), text: tr('Det tickar under bilen.'), dmg: 80 },
  poison: { title: tr('☠️ Förgiftad drink'), text: tr('Bartendern du aldrig sett förut ler lite för brett.'), dmg: 50 },
  knife: { title: tr('🔪 Knivman'), text: tr('En man med huva går rakt emot dig.'), dmg: 45 },
};

export const DEFENCES = [
  { id: 'duck', label: tr('Kasta dig i skydd'), base: 0.55 },
  { id: 'guards', label: tr('Låt livvakterna ta det'), base: 0.3, perGuard: 0.18, need: 'guards' },
  { id: 'fight', label: tr('Dra pistolen och skjut först'), base: 0.38, heat: 10, respect: 15 },
  { id: 'car', label: tr('Kasta dig in i pansarbilen'), base: 0.85, need: 'car' },
];

export const defenceChoices = (s) => DEFENCES.map((d, i) => ({ ...d, i, ok: !d.need || s.boss[d.need] > 0 }));

export function defend(s, i) {
  const b = s.boss, d = defenceChoices(s)[i], a = ATTACKS[b.danger];
  if (!a || !d?.ok) return tr('Det går inte.');
  const chance = Math.min(0.96, d.base + (d.perGuard || 0) * b.guards + (b.health > 70 ? 0.05 : -0.05) + (b.energy > 40 ? 0.05 : -0.1));
  b.danger = null;
  b.attempts++;
  if (d.heat) s.heat = clamp(s.heat + d.heat);
  if (rand(s) < chance) {
    b.respect = clamp(b.respect + (d.respect || 6));
    addNews(s, tr`🔫 Attentat mot ${b.name} misslyckades.`);
    return tr('Du klarade dig utan en skråma.');
  }
  const dmg = Math.round(a.dmg * (b.vest ? 0.55 : 1) * (0.8 + rand(s) * 0.5));
  b.health = clamp(b.health - dmg);
  if (d.id === 'guards' && b.guards > 0 && rand(s) < 0.5) { b.guards--; addNews(s, tr('💀 En av dina livvakter stupade.')); }
  if (b.health <= 0) return die(s);
  b.path = []; b.goal = 0;
  addNews(s, tr`💥 ${b.name} skadades i ett attentat!`);
  return tr`Du träffades. −${dmg} hälsa.`;
}

function die(s) {
  const b = s.boss;
  const hospital = s.buildings.find((q) => ['hospital', 'clinic'].includes(q.type) && q.closed <= 0);
  if (hospital) {
    const bill = Math.round(Math.min(15000, Math.max(2000, funds(s) * 0.2)));
    pay(s, Math.min(bill, s.opposition ? s.dirty : bill));
    b.health = 30; b.inside = hospital.id; b.busyUntil = s.day + 20; b.path = [];
    addNews(s, tr`🚑 ${b.name} vaknar upp på ${BUILDINGS[hospital.type].name}. Notan: $${bill}.`);
    return tr('Du var nära döden. Läkarna räddade dig.');
  }
  if (s.mode === 'sandbox') { b.health = 30; return tr('Du överlevde mot alla odds.'); }
  s.gameOver = tr`${b.name} dog efter ett attentat. Utan sjukvård i staden fanns ingen räddning.`;
  return tr('Allt blir svart.');
}

// Autopiloten sköter det nödvändigaste
function autopilot(s) {
  const b = s.boss;
  const need = b.health < 55 ? 'health' : b.energy < 35 ? 'home' : b.hunger < 40 ? 'food' : b.fun < 35 ? 'fun' : b.social < 35 ? 'social' : null;
  let options = [];
  if (need === 'home') options = s.buildings.filter((q) => q.id === b.home);
  else if (need) options = s.buildings.filter((q) => { const d = BUILDINGS[q.type]; return need === 'social' ? d.serves === 'fun' || d.homes : d.serves === need; });
  else if (rand(s) < 0.25) options = s.buildings.filter((q) => BUILDINGS[q.type].jobs);
  options = options.filter((q) => q.closed <= 0 && hasRoad(s, q));
  if (!options.length) return;
  options.sort((p, q) => Math.abs(p.x - b.x) + Math.abs(p.y - b.y) - Math.abs(q.x - b.x) - Math.abs(q.y - b.y));
  visit(s, options[need ? 0 : Math.floor(rand(s) * options.length)]);
}

export function bossDay(s) {
  const b = s.boss;
  if (!b.home || !s.buildings.some((q) => q.id === b.home)) {
    b.home = s.buildings.find((q) => ['mansion', 'mobvilla', 'poolvilla'].includes(q.type))?.id || s.buildings.find((q) => BUILDINGS[q.type].homes)?.id || 0;
  }
  const home = s.buildings.find((q) => q.id === b.home);
  const quality = home ? BUILDINGS[home.type].quality : 0;
  b.energy = clamp(b.energy - 2.2 + (b.inside === b.home && home ? 12 + quality / 12 : 0));
  b.hunger = clamp(b.hunger - 2.6);
  b.fun = clamp(b.fun - 1.4);
  b.social = clamp(b.social - 1.6);
  b.respect = clamp(b.respect - 0.15);
  // vanvård gör bossen svag men dödar inte, det gör bara attentat
  if (b.hunger < 8 || b.energy < 8) b.health = Math.max(Math.min(b.health, 25), b.health - 2);
  else b.health = clamp(b.health + 0.5 + quality / 200);
  // en vantrivd boss märks på opinionen
  const wellbeing = (b.health + b.energy + b.hunger + b.fun + b.social) / 5;
  s.approvalMod += (wellbeing - 55) * 0.0008 + (b.respect - 40) * 0.0006;
  for (const c of s.citizens) if (c.rel) c.rel *= 0.998;

  if (b.inside && s.day >= b.busyUntil) b.inside = 0;
  if (b.guards && s.day % 30 === 0) {
    const wage = b.guards * PROTECTION.guard.wage;
    if (s.dirty >= wage) s.dirty -= wage;
    else if (!s.opposition && s.cash >= wage) s.cash -= wage;
    else { b.guards = 0; addNews(s, tr('🚨 Livvakterna fick ingen lön och gick.')); }
  }
  if (b.auto && !b.path.length && !b.inside && !b.danger) autopilot(s);

  // attentat
  if (s.day >= b.nextAttempt && !b.danger) {
    const hostility = s.gangs.reduce((a, g) => a + (!g.dead && !g.allied ? Math.max(0, -g.relation + 8) : 0), 0);
    const risk = hostility / 100 + s.heat / 500 + (s.citizens.length > 200 ? 0.08 : 0);
    b.nextAttempt = s.day + 25 + Math.floor(rand(s) * 30);
    const shielded = b.inside && b.inside === b.home && b.guards >= 2;
    if (rand(s) < risk * (shielded ? 0.3 : 1) * (s.difficulty === 'easy' ? 0.5 : s.difficulty === 'hard' ? 1.4 : 1)) {
      const keys = Object.keys(ATTACKS);
      b.danger = keys[Math.floor(rand(s) * keys.length)];
    }
  }
}
