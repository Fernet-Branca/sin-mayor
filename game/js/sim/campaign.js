// Valkampanjen, de sista 90 dagarna före varje val: tal, löften, angrepp på motståndaren och kampanjarbete.
import { tr } from '../i18n.js';
import { FACTIONS } from '../data/content.js';
import { rand, addNews, funds, pay } from './state.js';
import { issues, issueTitle, issueLikes, issueBan, severity, platforms, platformNames, takeOffice } from './government.js';

export const CAMPAIGN_DAYS = 90;
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
export const campaignOpen = (s) => s.election.day - s.day <= CAMPAIGN_DAYS;

export const PROMISES = {
  tax: { text: tr('Skatten högst 9 %'), check: (s) => s.taxRate <= 9, likes: { business: 14, workers: 6 } },
  jobs: { text: tr('Arbetslösheten under 10 %'), check: (s) => s.stats.unemployment < 0.1, likes: { workers: 14 } },
  crime: { text: tr('Brottsligheten under 15'), check: (s) => s.stats.crime < 15, likes: { moral: 10, business: 10 } },
  health: { text: tr('Bygga ett sjukhus'), check: (s) => (s.stats.count.hospital || 0) > 0, likes: { workers: 12 } },
  school: { text: tr('Bygga en skola'), check: (s) => (s.stats.count.school || 0) + (s.stats.count.university || 0) > 0, likes: { workers: 8, green: 6 } },
  clean: { text: tr('Stänga alla vuxenklubbar'), check: (s) => s.stats.count.adult === 0, likes: { moral: 18, party: -18 } },
  fun: { text: tr('Minst 5 vuxennöjen'), check: (s) => s.stats.count.adult >= 5, likes: { party: 16, moral: -12 } },
};

// Det du kan lova att försvara när motståndaren vill ta bort det
const KEEP = {
  nuclear: { text: tr('Behålla kärnkraften'), check: (s) => s.buildings.some((b) => b.type === 'nuclear') },
  coal: { text: tr('Behålla kolkraften'), check: (s) => s.buildings.some((b) => b.type === 'powerplant') },
  adult: { text: tr('Försvara vuxennöjena'), check: (s) => s.stats.count.adult > 0 },
  illegal: { text: tr('Leva och låta leva i skuggorna'), check: (s) => (s.stats.count.dealer || 0) + (s.stats.count.gambling || 0) + (s.stats.count.hideout || 0) > 0 },
};
const flip = (likes) => Object.fromEntries(Object.entries(likes).map(([f, v]) => [f, -v]));

// Löften om stadens egna frågor har id "fix:<fråga>" eller "keep:<fråga>"
export function promiseDef(id) {
  if (PROMISES[id]) return PROMISES[id];
  const at = id.indexOf(':');
  const how = id.slice(0, at), issue = id.slice(at + 1);
  if (how === 'keep' && KEEP[issue]) return { ...KEEP[issue], likes: flip(issueLikes(issue)) };
  if (how === 'fix') return { text: issueTitle(issue), check: (s) => severity(s, issue) === 0, likes: issueLikes(issue) };
  return null;
}

// Motståndarens löften: borgmästarens program när du är i opposition, annars utmanarens
export const rivalPledges = (s) => (s.opposition ? s.opposition.program : s.election.program) || [];
export const worries = (s) => issues(s).slice(0, 5);

// Det går att lova: allmänna löften, stadens aktuella problem och att försvara det motståndaren vill ta bort
export function promiseChoices(s) {
  const keep = rivalPledges(s).filter((id) => KEEP[id]).map((id) => `keep:${id}`);
  const fix = worries(s).filter((i) => !issueBan(i.id)).map((i) => `fix:${i.id}`);
  const made = new Set(s.promises.map((p) => p.id));
  return [...keep, ...fix, ...Object.keys(PROMISES)].filter((id) => !made.has(id));
}

export function campaignStart(s, rival) {
  addNews(s, tr('🗳️ Valrörelsen börjar. 90 dagar kvar.'));
  if (s.opposition) { // den sittande borgmästaren går till omval på det som behövs nu
    const { next, wait, saving } = s.opposition;
    takeOffice(s, platforms(s));
    Object.assign(s.opposition, { next, wait, saving });
    return;
  }
  s.election.program = platforms(s);
  if (s.election.program.length) addNews(s, tr`📣 ${rival} går till val på: ${platformNames(s.election.program)}.`);
}

// Motståndaren kampanjar också: mot den grupp där du har mest att förlora, om hon läser läget rätt
export function rivalCampaign(s, rival, support) {
  const left = s.election.day - s.day;
  if (left !== 60 && left !== 30) return;
  const factions = Object.keys(FACTIONS);
  const size = (f) => s.citizens.filter((c) => c.faction === f).length;
  let target = factions.reduce((best, f) => (size(f) * support(f) > size(best) * support(best) ? f : best));
  if (rand(s) < 0.25) target = factions[Math.floor(rand(s) * factions.length)];
  sway(s, { [target]: -6 }, 1);
  const pledge = rivalPledges(s).reduce((best, id) => ((issueLikes(id)[target] || 0) > (issueLikes(best)?.[target] || 0) ? id : best), rivalPledges(s)[0]);
  const who = FACTIONS[target].name;
  addNews(s, pledge ? tr`📣 ${rival} vänder sig till ${who}: "${issueTitle(pledge)}!"` : tr`📣 ${rival} uppvaktar ${who}.`);
}

// Stödet hos varje grupp flyttas av hur de gillar det du säger
function sway(s, likes, factor) {
  s.election.sway ||= {};
  for (const [f, v] of Object.entries(likes)) s.election.sway[f] = (s.election.sway[f] || 0) + v * factor;
}

export const COSTS = {
  posters: (s) => ({ cash: 300 + s.citizens.length * 3 }),
  broadcast: () => ({ cash: 1500 }),
  party: (s) => ({ cash: 500 + s.citizens.length * 10 }),
  buy: (s) => ({ dirty: 1000 + s.citizens.length * 15 }),
  rig: (s) => ({ dirty: 3000 + s.citizens.length * 20 }),
  doors: () => ({}),
};
const EVERY = { doors: 20, posters: 30, broadcast: 30 }; // det går att göra om efter så här många dagar

export const waitDays = (s, action) => Math.max(0, (s.election.ready?.[action] || 0) - s.day);

export function campaign(s, action, arg, praise) {
  if (!campaignOpen(s)) return tr('Valkampanjen har inte börjat (sista 90 dagarna).');
  const e = s.election;
  e.done ||= {};
  e.ready ||= {};
  if (action === 'speech') {
    if (e.done.speech) return tr('Du har redan hållit ditt tal.');
    const def = arg && promiseDef(arg);
    if (!def) return tr('Okänt löfte.');
    e.done.speech = true;
    s.promises.push({ id: arg, start: s.day, due: s.day + 300, held: 0, checked: 0 });
    e.campaign += 6;
    sway(s, def.likes, 0.4);
    if (FACTIONS[praise]) sway(s, Object.fromEntries(Object.keys(FACTIONS).map((f) => [f, f === praise ? 9 : -1.5])), 1);
    addNews(s, tr`🎤 Du lovar: "${def.text}".`);
    return null;
  }
  if (action === 'attack') {
    if (e.done.attack) return tr('Du har redan gått till angrepp.');
    if (!rivalPledges(s).includes(arg)) return tr('Välj ett av motståndarens löften.');
    e.done.attack = true;
    sway(s, issueLikes(arg), -0.5); // de som ogillar löftet går över till dig, de som gillar det blir arga
    addNews(s, tr`🗯️ Du går till angrepp mot löftet "${issueTitle(arg)}".`);
    return null;
  }
  if (!COSTS[action]) return null;
  if (e.done[action]) return tr('Det är redan gjort.');
  if (action === 'rig' && e.rigged) return tr('Valet är redan "förberett".');
  if (waitDays(s, action)) return tr`Vänta ${waitDays(s, action)} dagar till.`;
  if (action === 'broadcast' && !s.stats?.media) return tr('Du behöver en tidning, radio eller TV-station.');
  const { cash = 0, dirty = 0 } = COSTS[action](s);
  if (s.dirty < dirty + (s.opposition ? cash : 0)) return tr('Inte nog med svarta pengar.');
  if (funds(s) < cash) return tr('Inte råd.');
  pay(s, cash);
  s.dirty -= dirty;
  if (EVERY[action]) e.ready[action] = s.day + EVERY[action];
  else if (action !== 'rig') e.done[action] = true;

  if (action === 'doors') {
    if (rand(s) < 0.1) { e.campaign -= 1; return tr('En hund jagade dig nerför gatan. Det blev löpsedel.'); }
    e.campaign += 2;
    return tr('Du skakar hand tills handen domnar.');
  }
  if (action === 'posters') { e.campaign += 2; return tr('Ditt leende sitter på varje lyktstolpe.'); }
  if (action === 'broadcast') { e.campaign += clamp(s.stats.media, 2, 8); return tr('Du är i varje vardagsrum.'); }
  if (action === 'party') { e.campaign += 6; addNews(s, tr('🎉 Valfest med gratis drinkar!')); }
  if (action === 'buy') { e.campaign += 9; s.heat = clamp(s.heat + 10); }
  if (action === 'rig') e.rigged = true;
  return null;
}
