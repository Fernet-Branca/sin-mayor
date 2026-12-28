// Gäng, kupper, hetta och razzior.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { GANGS, DIFFICULTIES } from '../data/content.js';
import { idx, rand, pick, addNews, removeBuilding, wallet, payShady } from './state.js';
import { isIllegal } from './sim.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
export const stars = (s) => Math.min(5, Math.floor(s.heat / 18));

export const OPS = {
  // finns alltid, så att ingen blir stående utan en krona
  hustle: { name: tr('Småfix på gatan'), desc: tr('Fickstölder, falska klockor, hatt och tre kort. Lite pengar, liten risk.'), thugs: 0, cost: 0, base: 0.9, reward: [150, 600], heat: 3, fail: 4, cool: 10 },
  heist: { name: tr('Råna värdetransporten'), desc: tr('Stora pengar, stor uppmärksamhet.'), thugs: 10, cost: 500, base: 0.45, reward: [6000, 14000], heat: 22, fail: 30, cool: 90 },
  shipment: { name: tr('Smuggla in en last'), desc: tr('Säkrare affär från hamnen.'), thugs: 5, cost: 1000, base: 0.7, reward: [2000, 4500], heat: 8, fail: 15, cool: 40 },
  extort: { name: tr('Beskyddarpengar'), desc: tr('Butikerna betalar. Invånarna gillar det inte.'), thugs: 4, cost: 0, base: 0.85, reward: [800, 2500], heat: 6, fail: 10, cool: 30, mood: -6 },
  jewel: { name: tr('Juvelkuppen'), desc: tr('En kupp att skriva sånger om.'), thugs: 25, cost: 3000, base: 0.3, reward: [20000, 45000], heat: 35, fail: 45, cool: 200 },
};

export const opChance = (s, op) => clamp(op.base * 100 + ((s.stats?.thugs || 0) - op.thugs) * 1.5 - stars(s) * 5, 5, 95) / 100;

export function runOp(s, id) {
  const op = OPS[id];
  if ((s.opsReady[id] || 0) > s.day) return { ok: false, msg: tr`Gänget ligger lågt i ${s.opsReady[id] - s.day} dagar till.` };
  if ((s.stats?.thugs || 0) < op.thugs) return { ok: false, msg: tr`Kräver ${op.thugs} torpeder (boxningsklubb, gänghögkvarter, villa).` };
  if (wallet(s) < op.cost) return { ok: false, msg: tr('Inte råd med förberedelserna.') };
  payShady(s, op.cost);
  s.opsReady[id] = s.day + op.cool;
  if (op.mood) s.moodMod.workers = (s.moodMod.workers || 0) + op.mood;
  if (rand(s) < opChance(s, op)) {
    const gain = Math.round(op.reward[0] + rand(s) * (op.reward[1] - op.reward[0]));
    s.dirty += gain;
    s.totals.dirtyEarned += gain;
    s.heat = clamp(s.heat + op.heat * DIFFICULTIES[s.difficulty].heat);
    addNews(s, tr`💰 ${op.name}: lyckades! $${gain} svart.`);
    return { ok: true, msg: tr`Kuppen lyckades! +$${gain} i svarta pengar.` };
  }
  s.heat = clamp(s.heat + op.fail * DIFFICULTIES[s.difficulty].heat);
  s.approvalMod -= 4;
  addNews(s, tr`🚨 ${op.name}: allt gick åt skogen.`);
  return { ok: false, msg: tr('Kuppen misslyckades. Sirenerna tjuter.') };
}

export function gangAction(s, gangId, action) {
  const g = s.gangs.find((q) => q.id === gangId);
  const info = GANGS.find((q) => q.id === gangId);
  if (!g || g.dead) return tr('Gänget finns inte längre.');
  if (action === 'pay') {
    const cost = Math.round(500 + g.strength * 25);
    if (s.dirty >= cost) s.dirty -= cost;
    else if (!s.opposition && s.cash >= cost) s.cash -= cost;
    else return tr('Inte råd.');
    g.relation = clamp(g.relation + 20, -100, 100);
    g.strength += 3;
  } else if (action === 'ally') {
    if (g.relation < 40) return tr('De litar inte på dig än (relation 40 krävs).');
    const cost = 6000;
    if (s.dirty < cost) return tr`Kräver $${cost} svart.`;
    s.dirty -= cost;
    g.allied = true;
    g.relation = 100;
    addNews(s, tr`🤝 Allians med ${info.name}.`);
  } else if (action === 'attack') {
    const thugs = s.stats?.thugs || 0;
    if (thugs < 8) return tr('Du behöver minst 8 torpeder.');
    if ((s.opsReady.war || 0) > s.day) return tr`Gänget slickar såren i ${s.opsReady.war - s.day} dagar.`;
    s.opsReady.war = s.day + 20;
    g.allied = false;
    g.relation = clamp(g.relation - 40, -100, 100);
    s.heat = clamp(s.heat + 10);
    if (rand(s) < thugs / (thugs + g.strength * 0.8)) {
      g.strength -= 12;
      addNews(s, tr`🔫 Dina torpeder slog till mot ${info.name}.`);
      if (g.strength <= 0) {
        g.dead = true;
        g.strength = 0;
        s.dirty += 7000;
        s.totals.dirtyEarned += 7000;
        addNews(s, tr`💀 ${info.name} är utplånade. Du tog deras kassaskåp.`);
      }
    } else {
      damage(s, info, 30);
    }
  }
  return null;
}

function damage(s, info, days) {
  const targets = s.buildings.filter((b) => !BUILDINGS[b.type].noRoad && !BUILDINGS[b.type].unique && BUILDINGS[b.type].jobs);
  if (!targets.length) return;
  const b = pick(s, targets);
  b.closed = Math.max(b.closed, days);
  addNews(s, tr`💥 ${info.name} slog sönder din ${BUILDINGS[b.type].name}.`);
}

export function underworldDay(s) {
  const diff = DIFFICULTIES[s.difficulty];
  // Gängen växer och stör
  for (const g of s.gangs) {
    if (g.dead || g.allied) continue;
    const info = GANGS.find((q) => q.id === g.id);
    if (s.day % 30 === 0) g.strength = Math.min(90, g.strength + (s.citizens.length > 100 ? 2 : 1));
    if (s.stats.count.dealer && s.day % 10 === 0) g.relation = clamp(g.relation - 1, -100, 100);
    if (s.day > 90 && g.relation < -20 && rand(s) < (-g.relation) / 6000) damage(s, info, 20);
  }

  // Hetta
  let gain = 0;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (!isIllegal(s, def) || b.closed > 0) continue;
    const watched = s.maps.police[idx(b.x, b.y)] > 0 ? 2 : 1;
    gain += 0.035 * watched * (def.heatExtra || 1);
  }
  gain += Math.max(0, s.dirty - 15000) / 120000;
  // varje byggnad med skydd dämpar hettan en bit (villan, helikopterplattan)
  let shield = s.buildings.reduce((v, b) => (BUILDINGS[b.type].heatShield ? v * 0.8 : v), 1);
  if (s.policies.bribes) shield *= 0.2;
  s.heat = clamp(s.heat + gain * shield * diff.heat - 0.12 - (s.stats.count.courthouse ? 0.03 : 0));

  // Razzia
  if (s.heat >= 54 && !s.policies.bribes && rand(s) < (s.heat - 40) / 2500) {
    const illegal = s.buildings.filter((b) => isIllegal(s, BUILDINGS[b.type]) && b.closed <= 0);
    const seized = Math.round(s.dirty * 0.35);
    s.dirty -= seized;
    for (const r of ['weed', 'pills', 'dust']) s.res[r] *= 0.3;
    if (illegal.length) {
      const b = pick(s, illegal);
      if (rand(s) < 0.3) { removeBuilding(s, b); addNews(s, tr`🚔 Razzia! ${BUILDINGS[b.type].name} jämnas med marken. $${seized} beslagtogs.`); }
      else { b.closed = 60; addNews(s, tr`🚔 Razzia mot ${BUILDINGS[b.type].name}. $${seized} beslagtogs.`); }
    } else addNews(s, tr`🚔 Polisen beslagtog $${seized} i kontanter.`);
    s.heat = clamp(s.heat - 20);
  }

  // Federalt åtal
  s.fedDays = s.heat >= 90 ? s.fedDays + 1 : Math.max(0, s.fedDays - 2);
  if (s.fedDays === 1) addNews(s, tr('🕵️ Federala utredare samlar bevis! Få ner hettan.'));
  if (s.fedDays > 60 && s.mode !== 'sandbox') s.gameOver = tr('Federala åtalet fälldes. Du får 25 år på anstalt.');
}
