// Händelser på kartan som måste hanteras: bränder, olyckor, rån, upplopp med mera.
// Utryckningar kräver lediga enheter från stationer, och restiden beror på avståndet.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { SIZE, rand, pick, addNews, removeBuilding, pay } from './state.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const UNITS = {
  police: { name: tr('Polisbil'), icon: '🚓', from: { police: 2, swat: 3, courthouse: 1 } },
  fire: { name: tr('Brandbil'), icon: '🚒', from: { fire: 2, firehq: 4 } },
  medic: { name: tr('Ambulans'), icon: '🚑', from: { clinic: 1, hospital: 3 } },
  crew: { name: tr('Torpeder'), icon: '🕶️', from: { hideout: 1, mobvilla: 2, boxing: 1, bikerclub: 2 } },
};

export function unitCount(s, kind) {
  let total = 0;
  for (const b of s.buildings) if (b.closed <= 0 && UNITS[kind].from[b.type]) total += UNITS[kind].from[b.type] * (b.level || 1);
  const busy = s.incidents.filter((i) => i.unit === kind).length + s.returning.filter((r) => r.kind === kind && r.until > s.day).length;
  return { total, free: Math.max(0, total - busy) };
}

// Närmaste station med rätt sorts enhet
export function station(s, kind, x, y) {
  let best = null, dist = Infinity;
  for (const b of s.buildings) {
    if (b.closed > 0 || !UNITS[kind].from[b.type]) continue;
    const d = Math.abs(b.x - x) + Math.abs(b.y - y);
    if (d < dist) { best = b; dist = d; }
  }
  return best && { b: best, dist };
}

const def = (b) => BUILDINGS[b.type];
const any = (s, fn) => { const list = s.buildings.filter(fn); return list.length ? pick(s, list) : null; };
const atRoad = (s) => {
  const cells = [];
  for (let i = 0; i < s.roads.length; i++) if (s.roads[i]) cells.push(i);
  if (cells.length < 8) return null;
  const i = pick(s, cells);
  return { x: i % SIZE, y: Math.floor(i / SIZE) };
};

const target = (s, i) => s.buildings.find((b) => b.id === i.bid);
const close = (s, i, days) => { const b = target(s, i); if (b) b.closed = Math.max(b.closed, days); };
const hurt = (s, n) => { for (let k = 0; k < n && s.citizens.length; k++) pick(s, s.citizens).health = 5; };
// i opposition är det borgmästaren som får skulden, och du som vinner på det
const approve = (s, v) => { s.approvalMod += s.opposition ? -v / 2 : v; };
const heat = (s, v) => { s.heat = clamp(s.heat + v); };
const dirty = (s, v) => { s.dirty += v; s.totals.dirtyEarned += v; };

// weight: hur vanlig. days: tid innan det går illa. unit: vilken utryckning som löser det.
export const INCIDENTS = {
  fire: {
    title: tr('Brand'), icon: '🔥', days: 22, unit: 'fire', weight: (s) => 3,
    where: (s) => any(s, (b) => !def(b).noRoad && !def(b).unique && b.type !== 'fire' && b.closed <= 0),
    text: (s, i) => tr`${i.name} står i lågor!`,
    pay: { label: tr('Privata släckare'), cash: (s, i) => Math.round(600 + BUILDINGS[i.type]?.cost * 0.12 || 600) },
    success: (s, i) => { close(s, i, 8); addNews(s, tr`🧯 Branden på ${i.name} är släckt.`); },
    fail: (s, i) => { const b = target(s, i); if (b) { removeBuilding(s, b); addNews(s, tr`🔥 ${i.name} brann ner till grunden.`); approve(s, -5); hurt(s, 3); } },
  },
  explosion: {
    title: tr('Explosion'), icon: '💥', days: 16, unit: 'fire', weight: (s) => (s.buildings.some((b) => def(b).fireRisk || def(b).cat === 'industry') ? 1.2 : 0),
    where: (s) => any(s, (b) => (def(b).fireRisk || ['factory', 'refinery', 'brewery', 'distillery', 'powerplant', 'gasstation'].includes(b.type)) && b.closed <= 0),
    text: (s, i) => tr`Det smäller på ${i.name}. Giftig rök väller ut.`,
    pay: { label: tr('Saneringsfirma'), cash: () => 2500 },
    success: (s, i) => { close(s, i, 25); addNews(s, tr`🧯 Läget vid ${i.name} är under kontroll.`); },
    fail: (s, i) => { const b = target(s, i); if (b) removeBuilding(s, b); hurt(s, 8); approve(s, -8); addNews(s, tr`💥 ${i.name} sprängdes i bitar.`); },
  },
  crash: {
    title: tr('Trafikolycka'), icon: '🚗', days: 14, unit: 'medic', weight: (s) => Math.min(3, s.citizens.length / 80),
    where: atRoad,
    text: () => tr('Seriekrock. Folk sitter fastklämda.'),
    pay: { label: tr('Privat ambulans'), cash: () => 700 },
    success: (s) => { approve(s, 1); addNews(s, tr('🚑 Alla från krocken är omhändertagna.')); },
    fail: (s) => { hurt(s, 4); approve(s, -5); addNews(s, tr('💥 Ingen hjälp kom till olycksplatsen.')); },
  },
  overdose: {
    title: tr('Överdos'), icon: '💊', days: 10, unit: 'medic', weight: (s) => Math.min(2.5, (s.stats?.addicts || 0) / 12),
    where: (s) => any(s, (b) => ['nightclub', 'rooftop', 'afterclub', 'stripclub', 'dealer', 'bar', 'loveshack'].includes(b.type) && b.closed <= 0),
    text: (s, i) => tr`Någon ligger livlös utanför ${i.name}.`,
    pay: { label: tr('Tyst privatläkare'), dirty: () => 900 },
    success: (s) => addNews(s, tr('🚑 Överdosen klarade sig.')),
    fail: (s, i) => { if (s.citizens.length) s.citizens.splice(Math.floor(rand(s) * s.citizens.length), 1); approve(s, -6); heat(s, 8); close(s, i, 10); addNews(s, tr`💀 Dödsfall vid ${i.name}.`); },
  },
  robbery: {
    title: tr('Rån pågår'), icon: '🔫', days: 9, unit: 'police', weight: (s) => Math.min(3, (s.stats?.crime || 0) / 10),
    where: (s) => any(s, (b) => ['bank', 'casino', 'megacasino', 'pawn', 'grocery', 'liquor', 'gunshop', 'gasstation', 'jeweler', 'mall', 'pyramid', 'megaresort'].includes(b.type) && b.closed <= 0),
    text: (s, i) => tr`Maskerade män inne på ${i.name}!`,
    pay: { label: tr('Skicka torpeder'), unit: 'crew' },
    success: (s, i) => { if (i.unit === 'crew') { dirty(s, 1200); heat(s, 5); addNews(s, tr`🕶️ Torpederna "löste" rånet på ${i.name} och behöll bytet.`); } else { s.cash += 500; approve(s, 2); addNews(s, tr`🚓 Rånarna på ${i.name} greps.`); } },
    fail: (s, i) => { const loss = Math.round(1200 + rand(s) * 3000); if (target(s, i)?.own) s.dirty = Math.max(0, s.dirty - loss); else s.cash -= loss; approve(s, -3); addNews(s, tr`💥 Rånarna kom undan med $${loss} från ${i.name}.`); },
  },
  shootout: {
    title: tr('Gängskjutning'), icon: '💢', days: 9, unit: 'police', weight: (s) => (s.gangs.some((g) => !g.dead && !g.allied && g.relation < -10) ? 1.8 : 0.1) * Math.min(1, s.citizens.length / 80),
    where: atRoad,
    text: () => tr('Skottlossning mitt på gatan.'),
    pay: { label: tr('Låt torpederna svara'), unit: 'crew' },
    success: (s, i) => {
      if (i.unit === 'crew') { const g = s.gangs.find((q) => !q.dead && !q.allied); if (g) { g.strength = Math.max(1, g.strength - 7); g.relation = clamp(g.relation - 12, -100, 100); } heat(s, 7); addNews(s, tr('🔫 Dina torpeder vann eldstriden.')); }
      else { approve(s, 2); addNews(s, tr('🚓 Polisen stoppade skjutningen.')); }
    },
    fail: (s) => { hurt(s, 5); approve(s, -7); addNews(s, tr('💀 Skjutningen krävde oskyldiga offer.')); },
  },
  riot: {
    title: tr('Upplopp'), icon: '✊', days: 16, unit: 'police', weight: (s) => (s.citizens.length > 40 ? Math.max(0, (50 - (s.stats?.happiness ?? 60)) / 6) : 0),
    where: (s) => any(s, (b) => ['cityhall', 'police', 'mall', 'bank', 'casino'].includes(b.type)) || any(s, (b) => !def(b).noRoad),
    text: (s, i) => tr`Arga invånare samlas vid ${i.name}.`,
    pay: { label: tr('Bjud på öl och löften'), cash: (s) => 500 + s.citizens.length * 6 },
    success: (s, i) => { if (i.unit === 'police') { s.moodMod.workers = (s.moodMod.workers || 0) - 8; addNews(s, tr('🚓 Upploppet slogs ner med batonger.')); } else { s.moodMod.workers = (s.moodMod.workers || 0) + 6; addNews(s, tr('🍺 Upploppet blev en gatufest.')); } },
    fail: (s, i) => { close(s, i, 30); for (let k = 0; k < 2; k++) { const b = any(s, (q) => !def(q).unique && !def(q).noRoad); if (b) b.closed = Math.max(b.closed, 20); } approve(s, -6); addNews(s, tr('🔥 Upploppet ödelade kvarteret.')); },
  },
  escape: {
    title: tr('Rymning'), icon: '⛓️', days: 12, unit: 'police', weight: (s) => (s.buildings.some((b) => b.type === 'jail') ? 0.5 : 0),
    where: (s) => any(s, (b) => b.type === 'jail'),
    text: () => tr('Fångar har klättrat över muren!'),
    pay: { label: tr('Utlys skottpengar'), cash: () => 1500 },
    success: (s) => { approve(s, 2); addNews(s, tr('🚓 Rymlingarna är tillbaka bakom galler.')); },
    fail: (s) => { approve(s, -5); s.moodMod.moral = (s.moodMod.moral || 0) - 10; heat(s, -3); addNews(s, tr('💥 Rymlingarna är fortfarande lösa.')); },
  },
  blackout: {
    title: tr('Haveri'), icon: '⚡', days: 12, unit: null, weight: (s) => (s.buildings.some((b) => def(b).power) ? 0.5 : 0),
    where: (s) => any(s, (b) => def(b).power && b.closed <= 0),
    text: (s, i) => tr`En turbin skär på ${i.name}.`,
    pay: { label: tr('Akutreparera'), cash: () => 1800 },
    success: (s, i) => addNews(s, tr`🔧 ${i.name} snurrar igen.`),
    fail: (s, i) => { close(s, i, 40); addNews(s, tr`🚨 ${i.name} havererade i 40 dagar.`); },
  },
  inspector: {
    title: tr('Hälsoinspektör'), icon: '📋', days: 14, open: true, unit: null, weight: () => 0.8,
    where: (s) => any(s, (b) => ['diner', 'restaurant', 'hotdog', 'sushi', 'foodtruck', 'massage', 'brothel', 'bathhouse'].includes(b.type) && b.closed <= 0),
    text: (s, i) => tr`En inspektör har hittat råttor på ${i.name}.`,
    pay: { label: tr('Muta inspektören'), dirty: () => 600 },
    alt: { label: tr('Sanera ordentligt'), cash: () => 900 },
    success: (s, i) => addNews(s, tr`📋 ${i.name} klarade inspektionen.`),
    fail: (s, i) => { close(s, i, 30); addNews(s, tr`🚨 ${i.name} stängdes av hälsoskäl.`); },
  },
  highroller: {
    title: tr('Storspelare'), icon: '💎', days: 18, open: true, unit: null, good: true, weight: (s) => (s.buildings.some((b) => ['casino', 'megacasino', 'pyramid', 'megaresort'].includes(b.type)) ? 1 : 0),
    where: (s) => any(s, (b) => ['casino', 'megacasino', 'pyramid', 'megaresort'].includes(b.type) && b.closed <= 0),
    text: (s, i) => tr`En oljeschejk vill ha VIP-bordet på ${i.name}.`,
    pay: { label: tr('Bjud på allt'), cash: () => 1500 },
    success: (s) => { const win = Math.round(1000 + rand(s) * 9000); s.cash += win; addNews(s, tr`💰 Storspelaren lämnade $${win} vid borden.`); },
    fail: () => {},
  },
  star: {
    title: tr('Kändisbesök'), icon: '🌟', days: 18, open: true, unit: null, good: true, weight: (s) => ((s.stats?.tourists || 0) > 10 ? 0.8 : 0),
    where: (s) => any(s, (b) => (def(b).tourism || def(b).hotel) && b.closed <= 0),
    text: (s, i) => tr`Paparazzi belägrar ${i.name}. En världsstjärna är här.`,
    pay: { label: tr('Ordna galakväll'), cash: () => 2000 },
    success: (s) => { s.tourismMods.push({ factor: 1.4, until: s.day + 60 }); approve(s, 3); addNews(s, tr('🌟 Galakvällen sätter staden på kartan.')); },
    fail: () => {},
  },
};

export function spawnIncident(s, type) {
  const d = INCIDENTS[type];
  const at = d.where(s);
  if (!at) return null;
  if (s.incidents.some((i) => i.bid && i.bid === at.id)) return null;
  const size = at.type ? BUILDINGS[at.type].size : 1;
  const inc = {
    id: s.nextId++, kind: type, bid: at.id || 0, type: at.type || null, name: at.type ? BUILDINGS[at.type].name : '',
    x: at.x, y: at.y, size, start: s.day, deadline: s.day + d.days, unit: null, eta: null, from: 0, spread: false,
  };
  s.incidents.push(inc);
  addNews(s, `${d.good ? '✨' : '❗'} ${d.title}: ${d.text(s, inc)}`);
  return inc;
}

export function incidentOptions(s, inc) {
  const d = INCIDENTS[inc.kind];
  const out = [];
  if (inc.eta !== null) return out;
  const send = (unit, label) => {
    const { total, free } = unitCount(s, unit);
    const near = station(s, unit, inc.x, inc.y);
    out.push({ id: unit === d.unit ? 'unit' : 'pay', label: `${label || tr`Skicka ${UNITS[unit].name.toLowerCase()}`} (${free}/${total})`, ok: free > 0 && !!near, unit });
  };
  if (d.unit) send(d.unit);
  for (const key of ['pay', 'alt']) {
    const o = d[key];
    if (!o) continue;
    if (o.unit) { send(o.unit, o.label); continue; }
    const cash = o.cash ? o.cash(s, inc) : 0, black = o.dirty ? o.dirty(s, inc) : 0;
    out.push({ id: key, label: `${o.label} ($${cash || black}${black ? tr(' svart') : ''})`, ok: s.opposition ? s.dirty >= cash + black : s.cash >= cash && s.dirty >= black, cash, dirty: black });
  }
  return out;
}

export function handleIncident(s, incId, optionId) {
  const inc = s.incidents.find((i) => i.id === incId);
  if (!inc) return tr('Det är redan över.');
  const opt = incidentOptions(s, inc).find((o) => o.id === optionId);
  if (!opt) return tr('Hanteras redan.');
  if (!opt.ok) return opt.unit ? tr('Inga lediga enheter.') : tr('Inte råd.');
  if (opt.unit) {
    const near = station(s, opt.unit, inc.x, inc.y);
    inc.unit = opt.unit;
    inc.from = near.b.id;
    inc.sent = s.day;
    inc.eta = s.day + 2 + Math.round(near.dist / 9);
  } else {
    pay(s, opt.cash || 0);
    s.dirty -= opt.dirty || 0;
    inc.eta = s.day + 1;
  }
  return null;
}

function finish(s, inc, ok) {
  const d = INCIDENTS[inc.kind];
  s.incidents.splice(s.incidents.indexOf(inc), 1);
  if (inc.unit) s.returning.push({ kind: inc.unit, until: s.day + 6 });
  (ok ? d.success : d.fail)(s, inc);
  s.totals[ok ? 'handled' : 'missed'] = (s.totals[ok ? 'handled' : 'missed'] || 0) + (d.good ? 0 : 1);
}

export function incidentsDay(s) {
  s.returning = s.returning.filter((r) => r.until > s.day);
  for (const inc of [...s.incidents]) {
    if (inc.bid && !s.buildings.some((b) => b.id === inc.bid)) { s.incidents.splice(s.incidents.indexOf(inc), 1); continue; }
    if (inc.eta !== null && s.day >= inc.eta) { finish(s, inc, true); continue; }
    if (inc.eta === null && s.day >= inc.deadline) { finish(s, inc, false); continue; }
    // obevakade bränder sprider sig till grannen
    if (inc.kind === 'fire' && inc.eta === null && !inc.spread && s.day - inc.start > 12) {
      inc.spread = true;
      const next = s.buildings.find((b) => b.id !== inc.bid && !def(b).noRoad && !def(b).unique && Math.max(Math.abs(b.x - inc.x), Math.abs(b.y - inc.y)) <= inc.size + 1 && !s.incidents.some((i) => i.bid === b.id));
      if (next) {
        s.incidents.push({ ...inc, id: s.nextId++, bid: next.id, type: next.type, name: def(next).name, x: next.x, y: next.y, size: def(next).size, start: s.day, deadline: s.day + 22, spread: false });
        addNews(s, tr`🔥 Branden sprider sig till ${def(next).name}!`);
      }
    }
  }
  if (s.auto) {
    for (const inc of s.incidents) if (inc.eta === null && INCIDENTS[inc.kind].unit) handleIncident(s, inc.id, 'unit');
  }
  // Nya händelser, fler ju större staden är
  if (s.day < 40 || s.day < s.nextIncident || s.incidents.length >= 5) return;
  const size = Math.min(1, s.buildings.length / 90);
  s.nextIncident = s.day + Math.round((26 - size * 16) * (0.6 + rand(s)) * (s.difficulty === 'easy' ? 1.4 : s.difficulty === 'hard' ? 0.75 : 1));
  if (s.buildings.length < 6) return;
  const weighted = Object.entries(INCIDENTS).map(([id, d]) => [id, d.weight(s)]).filter(([, w]) => w > 0);
  let roll = rand(s) * weighted.reduce((a, [, w]) => a + w, 0);
  for (const [id, w] of weighted) { roll -= w; if (roll <= 0) { spawnIncident(s, id); return; } }
}
