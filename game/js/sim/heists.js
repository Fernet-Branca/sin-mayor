// Kuppmotorn: värva en liga, planera en stöt och fatta beslut medan den pågår.
import { DIFFICULTIES, FIRST_NAMES, LAST_NAMES } from '../data/content.js';
import { rand, pick, addNews } from './state.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const ROLES = {
  driver: { name: 'Chaufför', icon: '🏎️' },
  muscle: { name: 'Muskel', icon: '💪' },
  hacker: { name: 'Hackare', icon: '💻' },
  blaster: { name: 'Sprängare', icon: '🧨' },
  insider: { name: 'Insider', icon: '🎩' },
  cracker: { name: 'Kassaskåpsexpert', icon: '🔐' },
};
const NICKS = ['Kniven', 'Ankan', 'Spöket', 'Tummen', 'Räven', 'Doktorn', 'Silke', 'Tändstickan', 'Flinten', 'Mamman', 'Professorn', 'Katten'];

export const TARGETS = {
  jeweler: { name: 'Juvelerarbutiken', roles: ['driver', 'cracker'], diff: 4, take: [5000, 11000], heat: 14, prep: 8, cost: 600 },
  van: { name: 'Värdetransporten', roles: ['driver', 'muscle', 'blaster'], diff: 7, take: [11000, 24000], heat: 24, prep: 12, cost: 1800 },
  museum: { name: 'Konstmuseet', roles: ['hacker', 'cracker', 'insider'], diff: 9, take: [18000, 34000], heat: 18, prep: 20, cost: 3000 },
  vault: { name: 'Don Salvatores valv', roles: ['insider', 'muscle', 'cracker', 'driver'], diff: 11, take: [26000, 52000], heat: 16, prep: 22, cost: 4500, gang: 'moretti' },
  train: { name: 'Guldtåget', roles: ['blaster', 'muscle', 'driver', 'hacker'], diff: 13, take: [45000, 80000], heat: 36, prep: 28, cost: 7000 },
  mint: { name: 'Statens sedeltryckeri', roles: ['insider', 'hacker', 'cracker', 'blaster', 'driver'], diff: 17, take: [90000, 170000], heat: 45, prep: 40, cost: 15000 },
};

export const APPROACHES = {
  stealth: { name: 'Smyga', desc: 'Lite hetta. Hackare och kassaskåpsexpert glänser.', best: ['hacker', 'cracker'], heat: 0.5, take: 0.9, odds: 0 },
  loud: { name: 'Gå in med dunder', desc: 'Större byte, mycket hetta. Muskler och sprängämnen hjälper.', best: ['muscle', 'blaster'], heat: 1.7, take: 1.3, odds: -4 },
  con: { name: 'Bluffen', desc: 'Kräver finess. Insider och chaufför avgör.', best: ['insider', 'driver'], heat: 0.8, take: 1, odds: 3 },
};

export const GEAR = {
  plans: { name: 'Stulna ritningar', cost: 1500, odds: 8 },
  masks: { name: 'Bra masker', cost: 500, odds: 2, heat: 0.75 },
  car: { name: 'Trimmad flyktbil', cost: 2500, odds: 7 },
  jammer: { name: 'Störsändare', cost: 3000, odds: 9 },
};

// Beslut under själva stöten: varje val ändrar chansen, bytet eller hettan.
export const DECISIONS = {
  alarm: { title: '🚨 Tyst larm!', text: 'En sensor blinkar. Polisen kan vara på väg.', choices: [
    { label: 'Fortsätt, fortare', odds: -9, take: 1 }, { label: 'Ta det ni har och stick', odds: 14, take: 0.55 }, { label: 'Låt hackaren tysta det', need: 'hacker', odds: 8, take: 1 }] },
  guard: { title: '👮 En väktare', text: 'Han har inte sett er än.', choices: [
    { label: 'Smyg förbi', odds: -4, take: 1 }, { label: 'Slå ner honom', odds: 6, heat: 8 }, { label: 'Muta honom ($2 000 svart)', dirty: 2000, odds: 12 }] },
  door: { title: '🔐 Valvet är nytt', text: 'Ritningarna stämmer inte. En annan dörr, en annan lås.', choices: [
    { label: 'Spräng den', need: 'blaster', odds: 4, heat: 10, take: 1.15 }, { label: 'Dyrka upp', odds: -8, take: 1 }, { label: 'Hoppa över valvet', odds: 12, take: 0.45 }] },
  greed: { title: '💰 Ett extra rum', text: 'Bakom en dörr glittrar det mer än väntat.', choices: [
    { label: 'Ta allt', odds: -14, take: 1.6 }, { label: 'Håll er till planen', odds: 3, take: 1 }] },
  roadblock: { title: '🚧 Vägspärr', text: 'Blåljus framför flyktbilen.', choices: [
    { label: 'Gasa igenom', odds: -6, heat: 14 }, { label: 'Ta bakgatorna', odds: -2 }, { label: 'Dumpa halva bytet', odds: 18, take: 0.5 }] },
  rat: { title: '🐀 En tjallare?', text: 'Någon i ligan beter sig underligt.', choices: [
    { label: 'Lita på dina pojkar och flickor', odds: -7, loyalty: 8 }, { label: 'Byt mötesplats', odds: 5, dirty: 800 }, { label: 'Sätt press på alla', odds: 8, loyalty: -18 }] },
};

function recruit(s) {
  const role = pick(s, Object.keys(ROLES));
  const skill = 1 + Math.floor(rand(s) ** 1.6 * 5);
  return { id: s.nextId++, name: `${pick(s, FIRST_NAMES)} "${pick(s, NICKS)}" ${pick(s, LAST_NAMES)}`, role, skill, wage: 100 + skill * skill * 45, hire: skill * skill * 260 + 400, loyalty: 60 + Math.floor(rand(s) * 25), status: 'ready', until: 0 };
}

export function refreshRecruits(s) { s.recruits = Array.from({ length: 5 }, () => recruit(s)); }

export function hire(s, id) {
  const r = s.recruits.find((q) => q.id === id);
  if (!r) return 'Redan borta.';
  if (s.crew.length >= 8) return 'Ligan är full (8).';
  if (s.dirty + s.cash < r.hire) return 'Inte råd.';
  const black = Math.min(s.dirty, r.hire);
  s.dirty -= black;
  s.cash -= r.hire - black;
  s.recruits.splice(s.recruits.indexOf(r), 1);
  s.crew.push(r);
  return null;
}

export function fireMember(s, id) {
  if (s.heist?.crew.includes(id)) return 'Inte mitt i en kupp.';
  s.crew = s.crew.filter((c) => c.id !== id);
  return null;
}

export function bail(s, id) {
  const c = s.crew.find((q) => q.id === id);
  if (!c || c.status !== 'jail') return 'Sitter inte inne.';
  const cost = 2000 + c.skill * 1500;
  if (s.cash < cost) return `Borgen är $${cost}.`;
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
  if (s.heist) return 'En kupp är redan igång.';
  if ((s.heistCooldown[targetId] || 0) > s.day) return `Målet är bevakat i ${s.heistCooldown[targetId] - s.day} dagar till.`;
  const { team, missing } = lineup(s, targetId);
  if (missing.length) return `Saknar: ${missing.map((r) => ROLES[r].name).join(', ')}.`;
  const cost = heistCost(targetId, gear);
  if (s.dirty + s.cash < cost) return 'Inte råd.';
  const black = Math.min(s.dirty, cost);
  s.dirty -= black;
  s.cash -= cost - black;
  for (const c of team) c.status = 'job';
  const prep = TARGETS[targetId].prep;
  s.heist = { target: targetId, approach, gear: [...gear], crew: team.map((c) => c.id), odds: chance(s, team, targetId, approach, gear), take: APPROACHES[approach].take, extraHeat: 0, start: s.day, phase: 0, next: s.day + prep, end: s.day + prep + 12, decision: null, used: [] };
  addNews(s, `🗺️ Ligan börjar förbereda stöten mot ${TARGETS[targetId].name}.`);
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
  if (!c?.ok) return 'Det går inte.';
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
      if (r < 0.35) { c.status = 'jail'; c.until = s.day + 200; fallen.push(`${c.name} greps`); }
      else if (r < 0.55) { c.status = 'hurt'; c.until = s.day + 45; fallen.push(`${c.name} skadades`); }
      else c.status = 'ready';
      c.loyalty = clamp(c.loyalty - 12);
    }
  }
  s.heistCooldown[h.target] = s.day + 150;
  s.heistResult = { day: s.day, target: h.target, success, gain, fallen };
  addNews(s, success ? `💰 Stöten mot ${t.name} lyckades! $${gain} svart.` : `🚨 Stöten mot ${t.name} gick åt skogen. ${fallen.join(', ')}`);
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
      if (c.loyalty <= 10 && c.status === 'ready') { s.crew.splice(s.crew.indexOf(c), 1); s.heat = clamp(s.heat + 10); addNews(s, `🐀 ${c.name} hoppade av och pratade med polisen.`); }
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
