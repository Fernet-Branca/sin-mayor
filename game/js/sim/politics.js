// Grupper, opinion, val och vallöften.
import { FACTIONS, POLICIES, DIFFICULTIES } from '../data/content.js';
import { rand, addNews } from './state.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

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
    mood.workers += 12 - st.unemployment * 70 - (s.rentLevel - 100) * 0.3 - (s.taxRate - 10) * 1.2;
    mood.business += (10 - s.taxRate) * 2.5 - st.crime * 0.3 + Math.min(12, st.tourists / 15);
    mood.moral += 10 - Math.min(35, c.adult * 4) - st.crime * 0.3 - Math.min(15, st.addicts) + Math.min(20, ((c.church || 0) + (c.chapel || 0)) * 7);
    const sum = (...types) => types.reduce((n, t) => n + (c[t] || 0), 0);
    mood.party += Math.min(30, c.adult * 3 + sum('nightclub', 'rooftop', 'afterclub') * 5 + sum('casino', 'megacasino', 'pyramid') * 6) - 10 - (s.taxRate - 10) * 0.5;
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
  let yes = 0;
  for (const c of s.citizens) {
    const score = c.happy * 0.6 + mood[c.faction] * 0.4 + s.approvalMod + s.election.campaign + media * 0.6;
    // Mjuk sannolikhet i stället för hård gräns
    yes += 1 / (1 + Math.exp(-(score - rival) / 6));
  }
  return (yes / s.citizens.length) * 100;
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
    s.promises.push({ id: arg, due: s.day + 300 });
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

  for (const p of [...s.promises]) {
    if (s.day < p.due) continue;
    const def = PROMISES[p.id];
    if (def.check(s)) { s.approvalMod += 6; addNews(s, `✅ Löftet "${def.text}" infriat.`); }
    else { s.approvalMod -= 14; addNews(s, `❌ Du svek löftet "${def.text}". Folket minns.`); }
    s.promises.splice(s.promises.indexOf(p), 1);
  }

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
  } else {
    addNews(s, `🗳️ Du förlorade valet med ${Math.round(share)} %. ${note}`);
    if (s.mode === 'sandbox') { s.approvalMod += 5; }
    else s.gameOver = `Du förlorade valet med ${Math.round(share)} % av rösterna. ${note}`;
  }
}
