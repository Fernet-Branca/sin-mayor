// Grupper, opinion, val, stadsfullmäktige, oppositionstid och vallöften.
import { isIllegal } from './sim.js';
import { tr } from '../i18n.js';
import { FACTIONS, POLICIES, DIFFICULTIES, FIRST_NAMES, LAST_NAMES } from '../data/content.js';
import { rand, pick, addNews } from './state.js';
import { BUILDINGS } from '../data/buildings.js';
import { takeOffice, governmentDay, platforms, platformNames } from './government.js';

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
    const base = s.opposition ? 31 + (60 - c.happy) * 0.3 : c.happy * 0.6;
    const score = base + views[c.faction] * 0.4 + s.approvalMod + s.election.campaign + media * 0.6;
    // Mjuk sannolikhet i stället för hård gräns
    yes += 1 / (1 + Math.exp(-(score - rival) / 6));
  }
  return (yes / s.citizens.length) * 100;
}

// ---------- Stadsfullmäktige ----------
export const SEATS = 6; // plus din egen röst blir det sju
export const LOBBY = {
  dinner: { name: tr('Bjud på middag'), cash: 600, desc: tr('Bättre relation.') },
  bribe: { name: tr('Muta'), dirty: 2000, desc: tr('Röstar som du vill i 60 dagar. Kan avslöjas.') },
  threaten: { name: tr('Hota'), desc: tr('Kräver 5 torpeder. Lyder i 90 dagar. Kan polisanmälas.') },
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

// Ja-röster på ditt eget förslag, din röst inräknad
export const tally = (s, id) => 1 + s.council.filter((m) => memberVote(s, m, id, !s.policies[id])).length;

// Lägg fram ett förslag om att slå på eller av en lag
export function propose(s, id) {
  const pol = POLICIES[id];
  if (pol.secret) { s.policies[id] = !s.policies[id]; return null; }
  if (s.opposition) return tr('Du sitter i opposition och kan inte lägga förslag.');
  if (!s.buildings.some((b) => b.type === 'cityhall')) return tr('Bygg ett Stadshus för att stifta lagar.');
  if (!s.council.length) newCouncil(s);
  if ((s.blocked[id] || 0) > s.day) return tr`Fullmäktige tar inte upp frågan igen förrän om ${s.blocked[id] - s.day} dagar.`;
  const on = !s.policies[id];
  const yes = tally(s, id);
  const result = `${yes}–${s.council.length + 1 - yes}`;
  const what = `${on ? tr('Införa') : tr('Avskaffa')} "${pol.name}"`;
  if (yes * 2 <= s.council.length + 1) {
    s.blocked[id] = s.day + 30;
    addNews(s, tr`🏛️ ${what} röstades ner ${result}.`);
    return tr`Nej i fullmäktige: ${result}.`;
  }
  s.policies[id] = on;
  for (const m of s.council) m.relation = clamp(m.relation + Math.sign((pol.mood[m.faction] || 0) * (on ? 1 : -1)) * 3, -100, 100);
  addNews(s, tr`🏛️ ${what} antogs ${result}.`);
  return tr`Ja i fullmäktige: ${result}.`;
}

export function lobby(s, memberId, action) {
  const m = s.council.find((q) => q.id === memberId);
  if (!m) return tr('Det går inte just nu.');
  if (action === 'dinner') {
    if (s.day - m.dined < 30) return tr`${m.name} har redan ätit på din nota den här månaden.`;
    if (s.cash < LOBBY.dinner.cash) return tr('Inte råd.');
    s.cash -= LOBBY.dinner.cash;
    m.dined = s.day;
    m.relation = clamp(m.relation + 15, -100, 100);
    return tr`${m.name} tackar för maten.`;
  }
  if (m.bought > s.day) return tr`${m.name} gör redan som du säger.`;
  if (action === 'bribe') {
    if (s.dirty < LOBBY.bribe.dirty) return tr('Inte nog med svarta pengar.');
    s.dirty -= LOBBY.bribe.dirty;
    if (rand(s) < 0.15) {
      m.relation = clamp(m.relation - 30, -100, 100);
      s.heat = clamp(s.heat + 10);
      s.approvalMod -= 6;
      addNews(s, tr`🚨 ${m.name} avslöjar ditt muterbjudande.`);
      return tr`${m.name} går till pressen!`;
    }
    m.bought = s.day + 60;
    return tr`${m.name} stoppar kuvertet i fickan.`;
  }
  if (action === 'threaten') {
    if ((s.stats?.thugs || 0) < 5) return tr('Du behöver minst 5 torpeder.');
    m.relation = clamp(m.relation - 40, -100, 100);
    if (rand(s) < 0.2) {
      s.heat = clamp(s.heat + 12);
      s.approvalMod -= 8;
      addNews(s, tr`🚨 ${m.name} polisanmäler dina torpeder.`);
      return tr`${m.name} polisanmäler dig!`;
    }
    m.bought = s.day + 90;
    return tr`${m.name} har förstått allvaret.`;
  }
  return null;
}

// ---------- Borgmästarens förslag, när du sitter i opposition ----------
// likes: vad grupperna tycker om förslaget. gain: hur ditt stöd påverkas om det går igenom
// (plus = borgmästaren gör bort sig eller staden får lida, minus = borgmästaren får beröm).
export const MOTIONS = {
  tax: { name: tr('Höj skatten till 17 %'), desc: tr('Folk kommer att klaga, mest på borgmästaren.'), gain: 4, likes: { workers: -12, business: -14, party: -6 }, run: (s) => { s.taxRate = 17; } },
  office: { name: tr('Lyxrenovera borgmästarkontoret'), desc: tr('Guldkranar för skattepengar. Skandal i vardande.'), gain: 5, likes: { workers: -10, moral: -6, green: -4 } },
  night: { name: tr('Stäng nattklubbarna tidigare'), desc: tr('Vuxennöjena hålls stängda i 20 dagar.'), gain: 1, likes: { moral: 16, party: -18 }, run: (s) => { for (const b of s.buildings) if (BUILDINGS[b.type].cat === 'adult') b.closed = Math.max(b.closed, 20); } },
  police: { name: tr('Fler poliser på gatorna'), desc: tr('Tryggare gator, men hettan stiger för dig.'), gain: -2, likes: { moral: 12, business: 8, party: -8 }, run: (s) => { s.heat = clamp(s.heat + 12); } },
  food: { name: tr('Matstöd till de fattiga'), desc: tr('Borgmästaren får beröm om det går igenom.'), gain: -4, likes: { workers: 14, green: 6, business: -8 } },
  festival: { name: tr('Stadsfest på stadens bekostnad'), desc: tr('Populärt. Borgmästaren vill synas.'), gain: -4, likes: { party: 14, business: 6, moral: -8 } },
  parks: { name: tr('Gröna satsningen'), desc: tr('Parker och strängare utsläppskrav.'), gain: -3, likes: { green: 18, business: -10 } },
};
const MOTION_EVERY = 30, MOTION_OPEN = 10, DEFEAT_GAIN = 2;

// Hur ledamöterna röstar beror på förslaget, din relation till dem och vad du själv röstar (dir: 1, -1 eller 0)
export const motionVote = (s, m, id, dir) => (m.bought > s.day && dir ? dir > 0 : (MOTIONS[id].likes[m.faction] || 0) + (dir * Math.max(0, m.relation)) / 4 >= 0); // bara vänner följer din linje

export function motionTally(s, id, dir) {
  const members = s.council.filter((m) => motionVote(s, m, id, dir)).length;
  const yes = members + (dir > 0 ? 1 : 0);
  const no = s.council.length - members + (dir < 0 ? 1 : 0);
  return { yes, no, passed: yes > no };
}

export function voteMotion(s, dir) {
  const id = s.motion?.id;
  if (!s.opposition || !id) return tr('Det finns inget att rösta om.');
  const def = MOTIONS[id];
  const { yes, no, passed } = motionTally(s, id, dir);
  for (const [f, v] of Object.entries(def.likes)) s.moodMod[f] = (s.moodMod[f] || 0) + dir * v * 0.4; // väljarna minns din röst
  if (passed) { s.approvalMod += def.gain; def.run?.(s); }
  else s.approvalMod += DEFEAT_GAIN; // en borgmästare som förlorar ser svag ut
  s.motion = null;
  const text = `"${def.name}" ${passed ? tr('gick igenom') : tr('fälldes')} ${yes}–${no}`;
  addNews(s, `🏛️ ${text}.`);
  return `${text}.`;
}

function motionDay(s) {
  if (s.motion) { if (s.day >= s.motion.until) voteMotion(s, 0); return; }
  if ((s.day - s.opposition.since) % MOTION_EVERY !== 5) return;
  if (!s.council.length) newCouncil(s);
  const ids = Object.keys(MOTIONS).filter((id) => id !== s.lastMotion);
  s.lastMotion = pick(s, ids);
  s.motion = { id: s.lastMotion, until: s.day + MOTION_OPEN };
  addNews(s, tr`🏛️ Borgmästaren föreslår: "${MOTIONS[s.lastMotion].name}". Rösta under Politik.`);
}

// ---------- Opposition ----------
export const RIVAL = tr('Borgmästare Gunilla Strömsten');
export const RIVAL_MOVES = {
  charity: { name: tr('Skänk till staden'), cash: 3000, desc: tr('+6 i stöd, klingar av med tiden.') },
  smear: { name: tr('Smutskasta borgmästaren'), dirty: 2000, desc: tr('+5 i stöd. Kan slå tillbaka.') },
  pressure: { name: tr('Muta borgmästaren'), dirty: 4000, desc: tr('Ändrar en lag. Kan slå tillbaka.') },
};

function loseOffice(s, program) {
  s.opposition = { since: s.day, tax: ownTax(s), ready: {} };
  s.taxRate = 14;
  for (const id of ['brothel', 'casino', 'weed', 'martial']) s.policies[id] = false;
  s.policies.curfew = true;
  s.motion = null;
  s.coup = null;
  s.promises = [];
  addNews(s, tr`🪧 ${RIVAL} tar över. Skatten blir 14 %, licenserna dras in och utegångsförbud införs.`);
  takeOffice(s, program); // efter licenserna, så att det nu olagliga räknas
}

function regainOffice(s) {
  s.taxRate = s.opposition.tax;
  s.opposition = null;
  s.motion = null;
  for (const b of s.buildings) delete b.public; // stadens byggen blir dina att sköta
  for (const p of s.promises) Object.assign(p, { start: s.day, due: s.day + 300, held: 0, checked: 0 });
  addNews(s, tr('🏛️ Du är tillbaka vid makten.'));
}

export function rivalMove(s, action, law) {
  const move = RIVAL_MOVES[action];
  const o = s.opposition;
  if (!o || !move) return tr('Det går inte just nu.');
  if ((o.ready[action] || 0) > s.day) return tr`Vänta ${o.ready[action] - s.day} dagar till.`;
  if (action === 'pressure' && (!POLICIES[law] || POLICIES[law].secret)) return tr('Välj en lag.');
  if (move.cash && s.cash < move.cash) return tr('Inte råd.');
  if (move.dirty && s.dirty < move.dirty) return tr('Inte nog med svarta pengar.');
  s.cash -= move.cash || 0;
  s.dirty -= move.dirty || 0;
  o.ready[action] = s.day + 45;
  if (action === 'charity') { s.approvalMod += 6; return tr('Folket minns vem som betalade.'); }
  if (rand(s) < 0.25) {
    s.approvalMod -= 8;
    s.heat = clamp(s.heat + 10);
    addNews(s, tr('🚨 Ditt fula spel mot borgmästaren avslöjas.'));
    return tr('Det slog tillbaka!');
  }
  if (action === 'smear') { s.approvalMod += 5; return tr('Rubrikerna är saftiga.'); }
  s.policies[law] = !s.policies[law];
  addNews(s, tr`🤫 ${RIVAL} ändrar sig plötsligt om "${POLICIES[law].name}".`);
  return tr('Borgmästaren har tänkt om.');
}

// ---------- Statskupp ----------
const BACKING_DAYS = 60, COUP_WAIT = 180;
export const backingCost = (s, g) => Math.round((3000 + g.strength * 100) * (g.allied ? 0.5 : 1));
export const backs = (s, g) => !g.dead && (s.coup?.backers?.[g.id] || 0) > s.day;

export function buyBacking(s, gangId) {
  const g = s.gangs.find((q) => q.id === gangId);
  if (!s.opposition || !g || g.dead) return tr('Det går inte just nu.');
  if (backs(s, g)) return tr('De är redan med på det.');
  if (g.relation < -20) return tr('De vill inte ens prata med dig (relation -20 krävs).');
  const cost = backingCost(s, g);
  if (s.dirty < cost) return tr`Kräver $${cost} svart.`;
  s.dirty -= cost;
  s.coup = { ...s.coup, backers: { ...s.coup?.backers, [g.id]: s.day + BACKING_DAYS } };
  return tr`Gänget ställer upp i ${BACKING_DAYS} dagar.`;
}

// Din styrka mot stadens försvar
export function coupOdds(s) {
  const gangs = s.gangs.filter((g) => backs(s, g)).reduce((sum, g) => sum + g.strength, 0);
  const power = Math.round((s.stats?.thugs || 0) + gangs + s.crew.length * 4);
  const police = s.buildings.filter((b) => BUILDINGS[b.type].cover?.police).length;
  const defence = 35 + police * 6;
  return { power, defence, chance: clamp(Math.round(45 + (power - defence) * 1.1), 5, 90) / 100 };
}

export function coup(s) {
  if (!s.opposition) return tr('Du styr redan staden.');
  if ((s.coup?.wait || 0) > s.day) return tr`Folk är på sin vakt i ${s.coup.wait - s.day} dagar till.`;
  if ((s.stats?.thugs || 0) < 10) return tr('Du behöver minst 10 egna torpeder.');
  const { chance } = coupOdds(s);
  const backers = s.gangs.filter((g) => backs(s, g));
  if (rand(s) < chance) {
    regainOffice(s);
    s.heat = clamp(s.heat + 35);
    s.approvalMod -= 20;
    for (const [f, v] of [['moral', -15], ['workers', -8], ['business', -10]]) s.moodMod[f] = (s.moodMod[f] || 0) + v;
    for (const g of backers) g.relation = clamp(g.relation + 15, -100, 100);
    s.coup = null;
    s.election = { day: s.day + 360, campaign: 0, rigged: false, result: s.election.result };
    newCouncil(s);
    for (const m of s.council) m.relation -= 20;
    addNews(s, tr('💥 Kuppen lyckades! Du har tagit stadshuset med våld.'));
    return tr('Staden är din igen.');
  }
  s.coup = { wait: s.day + COUP_WAIT, backers: {} };
  s.heat = clamp(s.heat + 40);
  s.approvalMod -= 15;
  s.dirty = Math.round(s.dirty * 0.5);
  for (const g of backers) { g.strength = Math.max(5, g.strength - 15); g.relation = clamp(g.relation - 25, -100, 100); }
  for (const b of s.buildings) if (isIllegal(s, BUILDINGS[b.type])) b.closed = Math.max(b.closed, 60); // även det som saknar licens
  addNews(s, tr('🚨 Kuppen slogs ner. Polisen stormar dina lokaler.'));
  return tr('Kuppen misslyckades.');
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
    if ((promiseShare(p) ?? (def.check(s) ? 1 : 0)) >= NEEDED) { s.approvalMod += 6; addNews(s, tr`✅ Löftet "${def.text}" infriat.`); }
    else { s.approvalMod -= 14; addNews(s, tr`❌ Du svek löftet "${def.text}". Folket minns.`); }
    s.promises.splice(s.promises.indexOf(p), 1);
  }
}

export const PROMISES = {
  tax: { text: tr('Skatten högst 9 %'), check: (s) => s.taxRate <= 9, cost: 0 },
  jobs: { text: tr('Arbetslösheten under 10 %'), check: (s) => s.stats.unemployment < 0.1 },
  crime: { text: tr('Brottsligheten under 15'), check: (s) => s.stats.crime < 15 },
  health: { text: tr('Bygga ett sjukhus'), check: (s) => (s.stats.count.hospital || 0) > 0 },
  school: { text: tr('Bygga en skola'), check: (s) => (s.stats.count.school || 0) + (s.stats.count.university || 0) > 0 },
  clean: { text: tr('Stänga alla vuxenklubbar'), check: (s) => s.stats.count.adult === 0 },
  fun: { text: tr('Minst 5 vuxennöjen'), check: (s) => s.stats.count.adult >= 5 },
};

export function campaign(s, action, arg) {
  if (s.election.day - s.day > 90) return tr('Valkampanjen har inte börjat (sista 90 dagarna).');
  const e = s.election;
  e.done = e.done || {};
  if (action === 'speech') {
    if (e.done.speech) return tr('Du har redan hållit ditt tal.');
    if (!PROMISES[arg]) return tr('Okänt löfte.');
    e.done.speech = true;
    s.promises.push({ id: arg, start: s.day, due: s.day + 300, held: 0, checked: 0 });
    e.campaign += 8;
    addNews(s, tr`🎤 Du lovar: "${PROMISES[arg].text}".`);
  } else if (action === 'party') {
    const cost = 500 + s.citizens.length * 10;
    if (e.done.party) return tr('Valfesten är redan hållen.');
    if (s.cash < cost) return tr('Inte råd.');
    e.done.party = true;
    s.cash -= cost;
    e.campaign += 6;
    addNews(s, tr('🎉 Valfest med gratis drinkar!'));
  } else if (action === 'buy') {
    const cost = 1000 + s.citizens.length * 15;
    if (e.done.buy) return tr('Rösterna är redan köpta.');
    if (s.dirty < cost) return tr('Inte nog med svarta pengar.');
    e.done.buy = true;
    s.dirty -= cost;
    e.campaign += 9;
    s.heat = clamp(s.heat + 10);
  } else if (action === 'rig') {
    const cost = 3000 + s.citizens.length * 20;
    if (e.rigged) return tr('Valet är redan "förberett".');
    if (s.dirty < cost) return tr('Inte nog med svarta pengar.');
    s.dirty -= cost;
    e.rigged = true;
  }
  return null;
}

export function politicsDay(s) {
  // Tillfälliga effekter klingar av
  s.approvalMod *= 0.993;
  for (const f in s.moodMod) s.moodMod[f] *= 0.993;

  if (s.opposition) { motionDay(s); governmentDay(s); }
  else promiseDay(s); // utan makt kan inga löften hållas

  if (s.election.day - s.day === 90) {
    addNews(s, tr('🗳️ Valrörelsen börjar. 90 dagar kvar.'));
    if (!s.opposition) { // utmanaren lovar något utifrån hur staden ser ut
      s.election.program = platforms(s);
      if (s.election.program.length) addNews(s, tr`📣 ${RIVAL} går till val på: ${platformNames(s.election.program)}.`);
    }
  }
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
      note = tr('Valfusket avslöjades!');
    }
  }
  share = clamp(share);
  const won = share >= 50 || s.citizens.length < 20;
  const program = s.election.program; // det utmanaren lovade i valrörelsen
  s.election = { day: s.day + 360, campaign: 0, rigged: false, result: { share: Math.round(share), won, note, day: s.day } };
  if (won) {
    s.totals.electionsWon++;
    addNews(s, tr`🗳️ Du vann valet med ${Math.round(share)} %.`);
    if (s.opposition) regainOffice(s);
  } else {
    addNews(s, tr`🗳️ Du förlorade valet med ${Math.round(share)} %. ${note}`);
    if (!s.opposition) loseOffice(s, program);
    s.promises = [];
  }
  newCouncil(s);
}
