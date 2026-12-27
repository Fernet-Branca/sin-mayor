// Kuppmotorn: värva en liga, planera en stöt och fatta beslut medan den pågår.
import { tr } from '../i18n.js';
import { DIFFICULTIES, FIRST_NAMES, LAST_NAMES } from '../data/content.js';
import { rand, pick, addNews } from './state.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const ROLES = {
  driver: { name: tr('Chaufför'), icon: '🏎️' },
  muscle: { name: tr('Muskel'), icon: '💪' },
  hacker: { name: tr('Hackare'), icon: '💻' },
  blaster: { name: tr('Sprängare'), icon: '🧨' },
  insider: { name: tr('Insider'), icon: '🎩' },
  cracker: { name: tr('Kassaskåpsexpert'), icon: '🔐' },
};
const NICKS = [tr('Kniven'), tr('Ankan'), tr('Spöket'), tr('Tummen'), tr('Räven'), tr('Doktorn'), tr('Silke'), tr('Tändstickan'), tr('Flinten'), tr('Mamman'), tr('Professorn'), tr('Katten')];

export const TARGETS = {
  jeweler: { name: tr('Juvelerarbutiken'), roles: ['driver', 'cracker'], diff: 4, take: [5000, 11000], heat: 14, prep: 8, cost: 600 },
  van: { name: tr('Värdetransporten'), roles: ['driver', 'muscle', 'blaster'], diff: 7, take: [11000, 24000], heat: 24, prep: 12, cost: 1800 },
  museum: { name: tr('Konstmuseet'), roles: ['hacker', 'cracker', 'insider'], diff: 9, take: [18000, 34000], heat: 18, prep: 20, cost: 3000 },
  vault: { name: tr('Don Salvatores valv'), roles: ['insider', 'muscle', 'cracker', 'driver'], diff: 11, take: [26000, 52000], heat: 16, prep: 22, cost: 4500, gang: 'moretti' },
  train: { name: tr('Guldtåget'), roles: ['blaster', 'muscle', 'driver', 'hacker'], diff: 13, take: [45000, 80000], heat: 36, prep: 28, cost: 7000 },
  mint: { name: tr('Statens sedeltryckeri'), roles: ['insider', 'hacker', 'cracker', 'blaster', 'driver'], diff: 17, take: [90000, 170000], heat: 45, prep: 40, cost: 15000 },
};

export const APPROACHES = {
  stealth: { name: tr('Smyga'), desc: tr('Lite hetta. Hackare och kassaskåpsexpert glänser.'), best: ['hacker', 'cracker'], heat: 0.5, take: 0.9, odds: 0 },
  loud: { name: tr('Gå in med dunder'), desc: tr('Större byte, mycket hetta. Muskler och sprängämnen hjälper.'), best: ['muscle', 'blaster'], heat: 1.7, take: 1.3, odds: -4 },
  con: { name: tr('Bluffen'), desc: tr('Kräver finess. Insider och chaufför avgör.'), best: ['insider', 'driver'], heat: 0.8, take: 1, odds: 3 },
};

export const GEAR = {
  plans: { name: tr('Stulna ritningar'), cost: 1500, odds: 8 },
  masks: { name: tr('Bra masker'), cost: 500, odds: 2, heat: 0.75 },
  car: { name: tr('Trimmad flyktbil'), cost: 2500, odds: 7 },
  jammer: { name: tr('Störsändare'), cost: 3000, odds: 9 },
};

// Beslut under själva stöten: varje val ändrar chansen, bytet eller hettan.
export const DECISIONS = {
  alarm: { title: tr('🚨 Tyst larm!'), text: tr('En sensor blinkar. Polisen kan vara på väg.'), choices: [
    { label: tr('Fortsätt, fortare'), odds: -9, take: 1 }, { label: tr('Ta det ni har och stick'), odds: 14, take: 0.55 }, { label: tr('Låt hackaren tysta det'), need: 'hacker', odds: 8, take: 1 }] },
  guard: { title: tr('👮 En väktare'), text: tr('Han har inte sett er än.'), choices: [
    { label: tr('Smyg förbi'), odds: -4, take: 1 }, { label: tr('Slå ner honom'), odds: 6, heat: 8 }, { label: tr('Muta honom ($2 000 svart)'), dirty: 2000, odds: 12 }] },
  door: { title: tr('🔐 Valvet är nytt'), text: tr('Ritningarna stämmer inte. En annan dörr, en annan lås.'), choices: [
    { label: tr('Spräng den'), need: 'blaster', odds: 4, heat: 10, take: 1.15 }, { label: tr('Dyrka upp'), odds: -8, take: 1 }, { label: tr('Hoppa över valvet'), odds: 12, take: 0.45 }] },
  greed: { title: tr('💰 Ett extra rum'), text: tr('Bakom en dörr glittrar det mer än väntat.'), choices: [
    { label: tr('Ta allt'), odds: -14, take: 1.6 }, { label: tr('Håll er till planen'), odds: 3, take: 1 }] },
  roadblock: { title: tr('🚧 Vägspärr'), text: tr('Blåljus framför flyktbilen.'), choices: [
    { label: tr('Gasa igenom'), odds: -6, heat: 14 }, { label: tr('Ta bakgatorna'), odds: -2 }, { label: tr('Dumpa halva bytet'), odds: 18, take: 0.5 }] },
  rat: { title: tr('🐀 En tjallare?'), text: tr('Någon i ligan beter sig underligt.'), choices: [
    { label: tr('Lita på dina pojkar och flickor'), odds: -7, loyalty: 8 }, { label: tr('Byt mötesplats'), odds: 5, dirty: 800 }, { label: tr('Sätt press på alla'), odds: 8, loyalty: -18 }] },
};

function recruit(s) {
  const role = pick(s, Object.keys(ROLES));
  const skill = 1 + Math.floor(rand(s) ** 1.6 * 5);
  return { id: s.nextId++, name: `${pick(s, FIRST_NAMES)} "${pick(s, NICKS)}" ${pick(s, LAST_NAMES)}`, role, skill, wage: 100 + skill * skill * 45, hire: skill * skill * 260 + 400, loyalty: 60 + Math.floor(rand(s) * 25), status: 'ready', until: 0 };
}

export function refreshRecruits(s) { s.recruits = Array.from({ length: 5 }, () => recruit(s)); }

export function hire(s, id) {
  const r = s.recruits.find((q) => q.id === id);
  if (!r) return tr('Redan borta.');
  if (s.crew.length >= 8) return tr('Ligan är full (8).');
  if (s.dirty + s.cash < r.hire) return tr('Inte råd.');
  const black = Math.min(s.dirty, r.hire);
  s.dirty -= black;
  s.cash -= r.hire - black;
  s.recruits.splice(s.recruits.indexOf(r), 1);
  s.crew.push(r);
  return null;
}

export function fireMember(s, id) {
  if (s.heist?.crew.includes(id)) return tr('Inte mitt i en kupp.');
  s.crew = s.crew.filter((c) => c.id !== id);
  return null;
}

export function bail(s, id) {
  const c = s.crew.find((q) => q.id === id);
  if (!c || c.status !== 'jail') return tr('Sitter inte inne.');
  const cost = 2000 + c.skill * 1500;
  if (s.cash < cost) return tr`Borgen är $${cost}.`;
  s.cash -= cost;
  c.status = 'ready';
  c.loyalty = clamp(c.loyalty + 15);
  return null;
}

// Vilka i ligan som skulle gå på en stöt: bästa lediga per roll
export function lineup(s, targetId) {
  const free = s.crew.filter((c) => c.status === 'ready');
  const team = [], missing = [];
  for (const role of TARGETS[targetId].roles) {
    const best = free.filter((c) => c.role === role && !team.includes(c)).sort((a, b) => b.skill - a.skill)[0];
    if (best) team.push(best); else missing.push(role);
  }
  return { team, missing };
}

function chance(s, team, targetId, approach, gear) {
  const t = TARGETS[targetId], a = APPROACHES[approach];
  let power = 0;
  for (const c of team) power += c.skill * (a.best.includes(c.role) ? 1.4 : 1) * (0.7 + c.loyalty / 300);
  let p = 45 + (power - t.diff) * 4.5 + a.odds - s.heat * 0.15;
  for (const g of gear) p += GEAR[g].odds;
  return Math.round(clamp(p, 5, 93));
}

export function odds(s, targetId, approach, gear = []) {
  const { team, missing } = lineup(s, targetId);
  return missing.length ? 0 : chance(s, team, targetId, approach, gear);
}

export const heistCost = (targetId, gear = []) => TARGETS[targetId].cost + gear.reduce((a, g) => a + GEAR[g].cost, 0);

export function startHeist(s, targetId, approach, gear = []) {
  if (s.heist) return tr('En kupp är redan igång.');
  if ((s.heistCooldown[targetId] || 0) > s.day) return tr`Målet är bevakat i ${s.heistCooldown[targetId] - s.day} dagar till.`;
  const { team, missing } = lineup(s, targetId);
  if (missing.length) return tr`Saknar: ${missing.map((r) => ROLES[r].name).join(', ')}.`;
  const cost = heistCost(targetId, gear);
  if (s.dirty + s.cash < cost) return tr('Inte råd.');
  const black = Math.min(s.dirty, cost);
  s.dirty -= black;
  s.cash -= cost - black;
  for (const c of team) c.status = 'job';
  const prep = TARGETS[targetId].prep;
  s.heist = { target: targetId, approach, gear: [...gear], crew: team.map((c) => c.id), odds: chance(s, team, targetId, approach, gear), take: APPROACHES[approach].take, extraHeat: 0, start: s.day, phase: 0, next: s.day + prep, end: s.day + prep + 12, decision: null, used: [] };
  addNews(s, tr`🗺️ Ligan börjar förbereda stöten mot ${TARGETS[targetId].name}.`);
  return null;
}

export function decisionChoices(s) {
  const h = s.heist;
  if (!h?.decision) return [];
  const members = s.crew.filter((c) => h.crew.includes(c.id));
  return DECISIONS[h.decision].choices.map((c, i) => ({ ...c, i, ok: (!c.need || members.some((m) => m.role === c.need)) && (!c.dirty || s.dirty >= c.dirty) }));
}

export function decide(s, i) {
  const h = s.heist;
  const c = decisionChoices(s)[i];
  if (!c?.ok) return tr('Det går inte.');
  h.odds = clamp(h.odds + (c.odds || 0), 3, 96);
  h.take *= c.take ?? 1;
  h.extraHeat += c.heat || 0;
  if (c.dirty) s.dirty -= c.dirty;
  if (c.loyalty) for (const m of s.crew) if (h.crew.includes(m.id)) m.loyalty = clamp(m.loyalty + c.loyalty);
  h.decision = null;
  h.next = s.day + 4;
  return null;
}

function resolve(s) {
  const h = s.heist, t = TARGETS[h.target], a = APPROACHES[h.approach];
  const members = s.crew.filter((c) => h.crew.includes(c.id));
  const heatMul = (h.gear.includes('masks') ? GEAR.masks.heat : 1) * DIFFICULTIES[s.difficulty].heat;
  const success = rand(s) * 100 < h.odds;
  let gain = 0;
  const fallen = [];
  if (success) {
    gain = Math.round((t.take[0] + rand(s) * (t.take[1] - t.take[0])) * h.take);
    s.dirty += gain;
    s.totals.dirtyEarned += gain;
    s.totals.heists = (s.totals.heists || 0) + 1;
    s.heat = clamp(s.heat + (t.heat * a.heat + h.extraHeat) * heatMul);
    for (const c of members) { c.status = 'ready'; c.loyalty = clamp(c.loyalty + 6); if (rand(s) < 0.18 && c.skill < 5) c.skill++; }
    if (t.gang) { const g = s.gangs.find((q) => q.id === t.gang); g.relation = clamp(g.relation - 45, -100, 100); }
  } else {
    s.heat = clamp(s.heat + (t.heat * a.heat * 1.3 + h.extraHeat) * heatMul);
    s.approvalMod -= 4;
    for (const c of members) {
      const r = rand(s);
      if (r < 0.35) { c.status = 'jail'; c.until = s.day + 200; fallen.push(tr`${c.name} greps`); }
      else if (r < 0.55) { c.status = 'hurt'; c.until = s.day + 45; fallen.push(tr`${c.name} skadades`); }
      else c.status = 'ready';
      c.loyalty = clamp(c.loyalty - 12);
    }
  }
  s.heistCooldown[h.target] = s.day + 150;
  s.heistResult = { day: s.day, target: h.target, success, gain, fallen };
  addNews(s, success ? tr`💰 Stöten mot ${t.name} lyckades! $${gain} svart.` : tr`🚨 Stöten mot ${t.name} gick åt skogen. ${fallen.join(', ')}`);
  s.heist = null;
}

export function heistsDay(s) {
  if (s.day % 45 === 1 || !s.recruits.length) refreshRecruits(s);
  for (const c of s.crew) if (c.status !== 'ready' && c.status !== 'job' && s.day >= c.until) c.status = 'ready';
  if (s.day % 30 === 0) {
    for (const c of [...s.crew]) {
      if (s.dirty >= c.wage) s.dirty -= c.wage;
      else if (s.cash >= c.wage * 2) s.cash -= c.wage * 2;
      else c.loyalty -= 20;
      if (c.loyalty <= 10 && c.status === 'ready') { s.crew.splice(s.crew.indexOf(c), 1); s.heat = clamp(s.heat + 10); addNews(s, tr`🐀 ${c.name} hoppade av och pratade med polisen.`); }
    }
  }
  const h = s.heist;
  if (!h || h.decision || s.day < h.next) return;
  if (h.phase >= 2) { resolve(s); return; }
  h.phase++;
  const left = Object.keys(DECISIONS).filter((k) => !h.used.includes(k));
  h.decision = pick(s, left);
  h.used.push(h.decision);
}
