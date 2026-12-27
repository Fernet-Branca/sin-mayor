// Grupper, opinion, val, stadsfullmäktige, oppositionstid och vallöften.
import { FACTIONS, POLICIES, DIFFICULTIES, FIRST_NAMES, LAST_NAMES } from '../data/content.js';
import { rand, pick, addNews } from './state.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

// I opposition bedöms du för din egen skattepolitik, inte borgmästarens
const ownTax = (s) => s.opposition?.tax ?? s.taxRate;

export function factionMood(s) {
  const st = s.stats;
  const mood = {};
  for (const f in FACTIONS) mood[f] = 50 + (s.moodMod[f] || 0);
  for (const [id, pol] of Object.entries(POLICIES)) {
    if (!s.policies[id]) continue;
    for (const [f, v] of Object.entries(pol.mood)) mood[f] += v;
  }
  if (st) {
    const c = st.count;
    mood.workers += 12 - st.unemployment * 70 - (s.rentLevel - 100) * 0.3 - (ownTax(s) - 10) * 1.2;
    mood.business += (10 - ownTax(s)) * 2.5 - st.crime * 0.3 + Math.min(12, st.tourists / 15);
    mood.moral += 10 - Math.min(35, c.adult * 4) - st.crime * 0.3 - Math.min(15, st.addicts) + Math.min(20, ((c.church || 0) + (c.chapel || 0)) * 7);
    const sum = (...types) => types.reduce((n, t) => n + (c[t] || 0), 0);
    mood.party += Math.min(30, c.adult * 3 + sum('nightclub', 'rooftop', 'afterclub') * 5 + sum('casino', 'megacasino', 'pyramid') * 6) - 10 - (ownTax(s) - 10) * 0.5;
    mood.green += 8 - (c.powerplant || 0) * 8 - (c.factory || 0) * 5 - (c.refinery || 0) * 12 - st.dirtiness * 40 + Math.min(25, ((c.park || 0) + (c.palm || 0) * 0.5) * 1.5) + (c.solar || 0) * 6;
  }
  for (const f in mood) mood[f] = clamp(mood[f]);
  return mood;
}

export function voteShare(s) {
  if (!s.citizens.length) return 50;
  const mood = s.stats ? s.stats.mood : factionMood(s);
  const media = s.stats ? s.stats.media : 0;
  const rival = DIFFICULTIES[s.difficulty].rival;
  // Som utmanare vinner du på missnöje, och borgmästarens lagar räknas inte som dina
  const views = {};
  for (const f in FACTIONS) {
    let v = mood[f];
    if (s.opposition) for (const [id, pol] of Object.entries(POLICIES)) if (s.policies[id]) v -= 2 * (pol.mood[f] || 0);
    views[f] = clamp(v);
  }
  let yes = 0;
  for (const c of s.citizens) {
    const base = s.opposition ? 37 + (60 - c.happy) * 0.3 : c.happy * 0.6;
    const score = base + views[c.faction] * 0.4 + s.approvalMod + s.election.campaign + media * 0.6;
    // Mjuk sannolikhet i stället för hård gräns
    yes += 1 / (1 + Math.exp(-(score - rival) / 6));
  }
  return (yes / s.citizens.length) * 100;
}

// ---------- Stadsfullmäktige ----------
export const SEATS = 7;
export const LOBBY = {
  dinner: { name: 'Bjud på middag', cash: 600, desc: 'Bättre relation.' },
  bribe: { name: 'Muta', dirty: 2000, desc: 'Röstar som du vill i 60 dagar. Kan avslöjas.' },
  threaten: { name: 'Hota', desc: 'Kräver 5 torpeder. Lyder i 90 dagar. Kan polisanmälas.' },
};

// Platserna fördelas efter invånarnas grupper
export function newCouncil(s) {
  const factions = Object.keys(FACTIONS);
  const count = Object.fromEntries(factions.map((f) => [f, 0]));
  for (const c of s.citizens) count[c.faction]++;
  const seats = [];
  const given = Object.fromEntries(factions.map((f) => [f, 0]));
  for (let i = 0; i < SEATS; i++) {
    const f = factions.reduce((best, q) => ((count[q] + 1) / (given[q] + 1) > (count[best] + 1) / (given[best] + 1) ? q : best));
    given[f]++;
    seats.push({ id: s.nextId++, name: `${pick(s, FIRST_NAMES)} ${pick(s, LAST_NAMES)}`, faction: f, relation: Math.round(rand(s) * 40 - 20), bought: 0, dined: -999 });
  }
  s.council = seats;
  s.blocked = {};
}

export function memberVote(s, m, id, on) {
  if (m.bought > s.day) return true;
  const feeling = POLICIES[id].mood[m.faction] || 0;
  return (on ? feeling : -feeling) + m.relation / 4 >= 0;
}

export const tally = (s, id) => s.council.filter((m) => memberVote(s, m, id, !s.policies[id])).length;

// Lägg fram ett förslag om att slå på eller av en lag
export function propose(s, id) {
  const pol = POLICIES[id];
  if (pol.secret) { s.policies[id] = !s.policies[id]; return null; }
  if (s.opposition) return 'Du sitter i opposition och kan inte lägga förslag.';
  if (!s.buildings.some((b) => b.type === 'cityhall')) return 'Bygg ett Stadshus för att stifta lagar.';
  if (!s.council.length) newCouncil(s);
  if ((s.blocked[id] || 0) > s.day) return `Fullmäktige tar inte upp frågan igen förrän om ${s.blocked[id] - s.day} dagar.`;
  const on = !s.policies[id];
  const yes = tally(s, id);
  const result = `${yes}–${s.council.length - yes}`;
  const what = `${on ? 'Införa' : 'Avskaffa'} "${pol.name}"`;
  if (yes * 2 <= s.council.length) {
    s.blocked[id] = s.day + 30;
    addNews(s, `🏛️ ${what} röstades ner ${result}.`);
    return `Nej i fullmäktige: ${result}.`;
  }
  s.policies[id] = on;
  for (const m of s.council) m.relation = clamp(m.relation + Math.sign((pol.mood[m.faction] || 0) * (on ? 1 : -1)) * 3, -100, 100);
  addNews(s, `🏛️ ${what} antogs ${result}.`);
  return `Ja i fullmäktige: ${result}.`;
}

export function lobby(s, memberId, action) {
  const m = s.council.find((q) => q.id === memberId);
  if (!m || s.opposition) return 'Det går inte just nu.';
  if (action === 'dinner') {
    if (s.day - m.dined < 30) return `${m.name} har redan ätit på din nota den här månaden.`;
    if (s.cash < LOBBY.dinner.cash) return 'Inte råd.';
    s.cash -= LOBBY.dinner.cash;
    m.dined = s.day;
    m.relation = clamp(m.relation + 15, -100, 100);
    return `${m.name} tackar för maten.`;
  }
  if (m.bought > s.day) return `${m.name} gör redan som du säger.`;
  if (action === 'bribe') {
    if (s.dirty < LOBBY.bribe.dirty) return 'Inte nog med svarta pengar.';
    s.dirty -= LOBBY.bribe.dirty;
    if (rand(s) < 0.15) {
      m.relation = clamp(m.relation - 30, -100, 100);
      s.heat = clamp(s.heat + 10);
      s.approvalMod -= 6;
      addNews(s, `🚨 ${m.name} avslöjar ditt muterbjudande.`);
      return `${m.name} går till pressen!`;
    }
    m.bought = s.day + 60;
    return `${m.name} stoppar kuvertet i fickan.`;
  }
  if (action === 'threaten') {
    if ((s.stats?.thugs || 0) < 5) return 'Du behöver minst 5 torpeder.';
    m.relation = clamp(m.relation - 40, -100, 100);
    if (rand(s) < 0.2) {
      s.heat = clamp(s.heat + 12);
      s.approvalMod -= 8;
      addNews(s, `🚨 ${m.name} polisanmäler dina torpeder.`);
      return `${m.name} polisanmäler dig!`;
    }
    m.bought = s.day + 90;
    return `${m.name} har förstått allvaret.`;
  }
  return null;
}

// ---------- Opposition ----------
export const RIVAL = 'Borgmästare Gunilla Strömsten';
export const RIVAL_MOVES = {
  charity: { name: 'Skänk till staden', cash: 3000, desc: '+6 i stöd, klingar av med tiden.' },
  smear: { name: 'Smutskasta borgmästaren', dirty: 2000, desc: '+5 i stöd. Kan slå tillbaka.' },
  pressure: { name: 'Muta borgmästaren', dirty: 4000, desc: 'Ändrar en lag. Kan slå tillbaka.' },
};

function loseOffice(s) {
  s.opposition = { since: s.day, tax: ownTax(s), ready: {} };
  s.taxRate = 14;
  for (const id of ['brothel', 'casino', 'weed', 'martial']) s.policies[id] = false;
  s.policies.curfew = true;
  s.promises = [];
  addNews(s, `🪧 ${RIVAL} tar över. Skatten blir 14 %, licenserna dras in och utegångsförbud införs.`);
}

function regainOffice(s) {
  s.taxRate = s.opposition.tax;
  s.opposition = null;
  for (const p of s.promises) Object.assign(p, { start: s.day, due: s.day + 300, held: 0, checked: 0 });
  addNews(s, '🏛️ Du är tillbaka vid makten.');
}

export function rivalMove(s, action, law) {
  const move = RIVAL_MOVES[action];
  const o = s.opposition;
  if (!o || !move) return 'Det går inte just nu.';
  if ((o.ready[action] || 0) > s.day) return `Vänta ${o.ready[action] - s.day} dagar till.`;
  if (action === 'pressure' && (!POLICIES[law] || POLICIES[law].secret)) return 'Välj en lag.';
  if (move.cash && s.cash < move.cash) return 'Inte råd.';
  if (move.dirty && s.dirty < move.dirty) return 'Inte nog med svarta pengar.';
  s.cash -= move.cash || 0;
  s.dirty -= move.dirty || 0;
  o.ready[action] = s.day + 45;
  if (action === 'charity') { s.approvalMod += 6; return 'Folket minns vem som betalade.'; }
  if (rand(s) < 0.25) {
    s.approvalMod -= 8;
    s.heat = clamp(s.heat + 10);
    addNews(s, '🚨 Ditt fula spel mot borgmästaren avslöjas.');
    return 'Det slog tillbaka!';
  }
  if (action === 'smear') { s.approvalMod += 5; return 'Rubrikerna är saftiga.'; }
  s.policies[law] = !s.policies[law];
  addNews(s, `🤫 ${RIVAL} ändrar sig plötsligt om "${POLICIES[law].name}".`);
  return 'Borgmästaren har tänkt om.';
}

// ---------- Vallöften ----------
// Efter en frist på 60 dagar mäts löftet varje dag och ska hållas minst 75 % av tiden
const GRACE = 60, NEEDED = 0.75;
export const promiseShare = (p) => (p.checked ? p.held / p.checked : null);

function promiseDay(s) {
  for (const p of [...s.promises]) {
    const def = PROMISES[p.id];
    p.start ??= p.due - 300;
    if (s.day >= p.start + GRACE) {
      p.checked = (p.checked || 0) + 1;
      p.held = (p.held || 0) + (def.check(s) ? 1 : 0);
    }
    if (s.day < p.due) continue;
    if ((promiseShare(p) ?? (def.check(s) ? 1 : 0)) >= NEEDED) { s.approvalMod += 6; addNews(s, `✅ Löftet "${def.text}" infriat.`); }
    else { s.approvalMod -= 14; addNews(s, `❌ Du svek löftet "${def.text}". Folket minns.`); }
    s.promises.splice(s.promises.indexOf(p), 1);
  }
}

export const PROMISES = {
  tax: { text: 'Skatten högst 9 %', check: (s) => s.taxRate <= 9, cost: 0 },
  jobs: { text: 'Arbetslösheten under 10 %', check: (s) => s.stats.unemployment < 0.1 },
  crime: { text: 'Brottsligheten under 15', check: (s) => s.stats.crime < 15 },
  health: { text: 'Bygga ett sjukhus', check: (s) => (s.stats.count.hospital || 0) > 0 },
  school: { text: 'Bygga en skola', check: (s) => (s.stats.count.school || 0) + (s.stats.count.university || 0) > 0 },
  clean: { text: 'Stänga alla vuxenklubbar', check: (s) => s.stats.count.adult === 0 },
  fun: { text: 'Minst 5 vuxennöjen', check: (s) => s.stats.count.adult >= 5 },
};

export function campaign(s, action, arg) {
  if (s.election.day - s.day > 90) return 'Valkampanjen har inte börjat (sista 90 dagarna).';
  const e = s.election;
  e.done = e.done || {};
  if (action === 'speech') {
    if (e.done.speech) return 'Du har redan hållit ditt tal.';
    if (!PROMISES[arg]) return 'Okänt löfte.';
    e.done.speech = true;
    s.promises.push({ id: arg, start: s.day, due: s.day + 300, held: 0, checked: 0 });
    e.campaign += 8;
    addNews(s, `🎤 Du lovar: "${PROMISES[arg].text}".`);
  } else if (action === 'party') {
    const cost = 500 + s.citizens.length * 10;
    if (e.done.party) return 'Valfesten är redan hållen.';
    if (s.cash < cost) return 'Inte råd.';
    e.done.party = true;
    s.cash -= cost;
    e.campaign += 6;
    addNews(s, '🎉 Valfest med gratis drinkar!');
  } else if (action === 'buy') {
    const cost = 1000 + s.citizens.length * 15;
    if (e.done.buy) return 'Rösterna är redan köpta.';
    if (s.dirty < cost) return 'Inte nog med svarta pengar.';
    e.done.buy = true;
    s.dirty -= cost;
    e.campaign += 9;
    s.heat = clamp(s.heat + 10);
  } else if (action === 'rig') {
    const cost = 3000 + s.citizens.length * 20;
    if (e.rigged) return 'Valet är redan "förberett".';
    if (s.dirty < cost) return 'Inte nog med svarta pengar.';
    s.dirty -= cost;
    e.rigged = true;
  }
  return null;
}

export function politicsDay(s) {
  // Tillfälliga effekter klingar av
  s.approvalMod *= 0.993;
  for (const f in s.moodMod) s.moodMod[f] *= 0.993;

  if (!s.opposition) promiseDay(s); // utan makt kan inga löften hållas

  if (s.election.day - s.day === 90) addNews(s, '🗳️ Valrörelsen börjar. 90 dagar kvar.');
  if (s.day < s.election.day) return;

  let share = voteShare(s) + (rand(s) - 0.5) * 6;
  const rigged = s.election.rigged;
  let note = '';
  if (rigged) {
    share = Math.max(share, 52) + 8;
    const courts = s.stats.count.courthouse ? 0.12 : 0.3;
    if (rand(s) < courts) {
      share = 30;
      s.heat = clamp(s.heat + 35);
      note = 'Valfusket avslöjades!';
    }
  }
  share = clamp(share);
  const won = share >= 50 || s.citizens.length < 20;
  s.election = { day: s.day + 360, campaign: 0, rigged: false, result: { share: Math.round(share), won, note, day: s.day } };
  if (won) {
    s.totals.electionsWon++;
    addNews(s, `🗳️ Du vann valet med ${Math.round(share)} %.`);
    if (s.opposition) regainOffice(s);
  } else {
    addNews(s, `🗳️ Du förlorade valet med ${Math.round(share)} %. ${note}`);
    if (!s.opposition) loseOffice(s);
    s.promises = [];
  }
  newCouncil(s);
}
