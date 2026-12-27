// Händelsemotorn: väljer händelser, kör val och schemalägger följder.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { EVENTS } from '../data/events.js';
import { rand, pick, addNews, removeBuilding } from './state.js';
import { spawnIncident } from './incidents.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const FOLLOWUPS = ['journalist_back', 'strike_revenge', 'moretti_favor', 'overdose_leak'];

export function eventsDay(s) {
  if (s.event) return;
  const dueIdx = s.scheduled.findIndex((q) => q.day <= s.day);
  if (dueIdx >= 0) { s.event = s.scheduled.splice(dueIdx, 1)[0].id; return; }
  if (s.day < s.nextEventDay) return;
  const options = Object.entries(EVENTS).filter(([id, e]) => !FOLLOWUPS.includes(id)
    && (!e.when || e.when(s)) && s.day - (s.seenEvents[id] ?? -999) > 400);
  s.nextEventDay = s.day + 30 + Math.floor(rand(s) * 35);
  if (options.length) s.event = pick(s, options)[0];
}

export function choiceCost(s, choice) {
  return { cash: choice.cashFn ? choice.cashFn(s) : choice.cash || 0, dirty: choice.dirty || 0 };
}

export function choose(s, i) {
  const ev = EVENTS[s.event];
  if (!ev) { s.event = null; return null; }
  const ch = ev.choices[i];
  const cost = choiceCost(s, ch);
  if (cost.cash && s.cash < cost.cash) return tr('Inte råd.');
  if (cost.dirty && s.dirty < cost.dirty) return tr('Inte nog med svarta pengar.');
  s.cash -= cost.cash;
  s.dirty -= cost.dirty;
  s.seenEvents[s.event] = s.day;
  s.event = null;
  ch.run(api(s));
  return null;
}

function api(s) {
  const close = (list, days) => { for (const b of list) b.closed = Math.max(b.closed, days); };
  return {
    news: (t) => addNews(s, t),
    chance: (p) => rand(s) < p,
    later: (id, days, p = 1) => { if (rand(s) < p) s.scheduled.push({ id, day: s.day + days }); },
    heat: (v) => { s.heat = clamp(s.heat + v); },
    approval: (v) => { s.approvalMod += v; },
    mood: (f, v) => { s.moodMod[f] = (s.moodMod[f] || 0) + v; },
    relation: (id, v) => { const g = s.gangs.find((q) => q.id === id); g.relation = clamp(g.relation + v, -100, 100); },
    dirtyGain: (v) => { s.dirty += v; s.totals.dirtyEarned += v; },
    cashGain: (v) => { s.cash += v; },
    setTax: (v) => { if (!s.opposition) s.taxRate = v; },
    tourismBoost: (factor, days) => s.tourismMods.push({ factor, until: s.day + days }),
    sick: (share) => { for (const c of s.citizens) if (rand(s) < share) c.health = Math.max(5, c.health - 45); },
    closeCategory: (cat, days) => close(s.buildings.filter((b) => BUILDINGS[b.type].cat === cat), days),
    closeType: (type, days) => close(s.buildings.filter((b) => b.type === type), days),
    closeRandom: (types, n, days) => close(s.buildings.filter((b) => types.includes(b.type)).slice(0, n), days),
    burnRandom: () => {
      const list = s.buildings.filter((b) => !BUILDINGS[b.type].unique && !BUILDINGS[b.type].noRoad);
      if (!list.length) return;
      spawnIncident(s, 'fire');
    },
    destroyType: (type) => { const b = s.buildings.find((q) => q.type === type); if (b) removeBuilding(s, b); },
  };
}
