// En dag i staden: ström, jobb, behov, ekonomi, droger, brott, hetta och inflyttning.
import { tr } from '../i18n.js';
import { BUILDINGS } from '../data/buildings.js';
import { RESOURCES, POLICIES, DIFFICULTIES, TRAITS, CHAPTERS } from '../data/content.js';
import { SIZE, idx, inside, rand, hasRoad, makeCitizen, addNews, levelBoost } from './state.js';
import { incidentsDay, INCIDENTS } from './incidents.js';
import { heistsDay } from './heists.js';
import { innerLife } from './people.js';
import { bossDay, newBoss } from './boss.js';
import { factionMood, politicsDay } from './politics.js';
import { underworldDay } from './underworld.js';
import { eventsDay } from './events.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const isIllegal = (s, def) => {
  if (def.license) return !s.policies[def.license];
  return !!def.illegal;
};
// Ett larm stänger huset tills det är löst. Glada besök gör det inte.
export const isOpen = (s, b) => b.closed <= 0 && hasRoad(s, b) && !s.incidents.some((i) => i.bid === b.id && !INCIDENTS[i.kind].open);

function spread(map, b, def, radius, amount) {
  const cx = b.x + (def.size - 1) / 2, cy = b.y + (def.size - 1) / 2;
  const r = Math.ceil(radius);
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (!inside(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d <= radius) map[idx(x, y)] += amount * (1 - d / (radius + 1));
    }
  }
}

export function computeMaps(s) {
  const n = SIZE * SIZE;
  const maps = {};
  for (const k of ['police', 'fire', 'health', 'school', 'beauty', 'pollution', 'vice', 'crime']) maps[k] = new Float32Array(n);
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (def.beauty) spread(maps.beauty, b, def, 5, def.beauty * 4);
    if (def.pollution) spread(maps.pollution, b, def, 7, def.pollution * 6 * (s.policies.green ? 0.5 : 1));
    if (!isOpen(s, b)) continue;
    if (def.cover) for (const [k, r] of Object.entries(def.cover)) spread(maps[k], b, def, r, 100 * Math.max(0.3, b.eff));
    if (def.crimeAdd) spread(maps.vice, b, def, 6, def.crimeAdd * 3);
  }
  return maps;
}

function power(s) {
  let supply = 0, water = 0, use = 0, clean = 100;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (!isOpen(s, b)) continue;
    if (def.power) supply += def.power;
    else if (!def.noRoad) use += def.size * def.size + (def.homes || 0) / 8;
    if (def.water) water += def.water;
    if (def.clean) clean += def.clean;
  }
  return { supply, use: Math.round(use), water, clean };
}

export function day(s) {
  if (s.gameOver) return;
  s.boss ||= newBoss();
  s.day++;
  const diff = DIFFICULTIES[s.difficulty];
  const byId = new Map(s.buildings.map((b) => [b.id, b]));
  for (const b of s.buildings) if (b.closed > 0) b.closed--;
  s.tourismMods = s.tourismMods.filter((m) => m.until > s.day);

  const p = power(s);
  const powerRatio = p.use ? Math.min(1, p.supply / p.use) : 1;
  const waterRatio = p.use ? Math.min(1, p.water / p.use) : 1;
  const utility = 0.35 + 0.65 * Math.min(powerRatio, waterRatio);
  const pop = s.citizens.length;
  const dirtiness = pop ? clamp((pop - p.clean) / pop, 0, 1) : 0;

  // --- Bostäder och jobb ---
  const homeCount = new Map(), jobCount = new Map();
  for (const c of s.citizens) {
    if (c.home && !byId.has(c.home)) c.home = 0;
    if (c.home) homeCount.set(c.home, (homeCount.get(c.home) || 0) + 1);
    const job = c.job && byId.get(c.job);
    if (!job || !isOpen(s, job)) c.job = 0;
    else jobCount.set(c.job, (jobCount.get(c.job) || 0) + 1);
  }
  const vacancies = [];
  let jobs = 0;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (!def.jobs || !isOpen(s, b)) continue;
    const slots = Math.round(def.jobs * levelBoost(b));
    jobs += slots;
    const free = slots - (jobCount.get(b.id) || 0);
    if (free > 0) vacancies.push({ b, def, free });
  }
  for (const c of s.citizens) {
    if (c.job || !c.works || !vacancies.length) continue;
    const v = vacancies.find((q) => q.free > 0 && (!q.def.needsEdu || c.edu >= 50));
    if (!v) continue;
    c.job = v.b.id;
    v.free--;
    jobCount.set(v.b.id, (jobCount.get(v.b.id) || 0) + 1);
  }
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    const staff = def.jobs ? Math.min(1, (jobCount.get(b.id) || 0) / Math.round(def.jobs * levelBoost(b))) : 1;
    b.staff = jobCount.get(b.id) || 0;
    b.residents = homeCount.get(b.id) || 0;
    // Även utan egna anställda rullar verksamheten lite (inhyrt folk).
    b.eff = isOpen(s, b) ? (0.25 + 0.75 * staff) * (def.power || def.water ? 1 : utility) : 0;
  }

  // --- Turister ---
  let attraction = 0, hotel = 20;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (def.tourism) attraction += def.tourism * (def.jobs ? b.eff : 1);
    if (def.hotel) hotel += def.hotel * b.eff;
  }
  if (s.policies.tourism) attraction *= 1.5;
  for (const m of s.tourismMods) attraction *= m.factor;
  const crimeNow = s.stats ? s.stats.crime : 0;
  attraction *= 1 - Math.min(0.5, crimeNow / 150);
  const tourists = Math.min(attraction, hotel * 1.5);

  // --- Efterfrågan och utbud ---
  const demand = { food: tourists, goods: tourists * 0.4, fun: tourists * 0.9, vice: tourists * 0.5, health: 0, edu: 0, faith: 0 };
  for (const c of s.citizens) {
    const t = TRAITS[c.trait];
    demand.food += 1;
    demand.goods += 0.35;
    demand.fun += 0.6 * t.fun;
    demand.vice += 0.45 * t.vice;
    demand.health += c.health < 70 ? 1 : 0.2;
    demand.edu += c.edu < 60 ? 0.6 : 0;
    demand.faith += t.faction === 'moral' ? 0.8 : 0.1;
  }
  if (s.policies.curfew) { demand.fun *= 0.65; demand.vice *= 0.65; }
  const supply = {};
  for (const k in demand) supply[k] = 0;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (def.serves && b.eff) supply[def.serves] += def.cap * levelBoost(b) * b.eff;
  }
  const sat = {};
  for (const k in demand) sat[k] = demand[k] > 0 ? Math.min(1, supply[k] / demand[k]) : 1;

  // --- Produktion och försäljning (belopp per dag) ---
  const money = { rent: 0, tax: 0, sales: 0, other: 0, export: 0, upkeep: 0, imports: 0, policy: 0, loan: 0 };
  let myCost = 0; // vad dina egna verksamheter kostar när du sitter i opposition
  let dirtyDay = 0, launderCap = 0, thugs = 2, media = 0, rehab = 0, exportCap = 0, smuggleCap = 0, dealers = 0, weedDealers = 0;
  const made = { food: 0, goods: 0, booze: 0, weed: 0, pills: 0, dust: 0 };
  const boost = s.policies.subsidy ? 1.15 : 1;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    const lv = levelBoost(b);
    // det som blir olagligt går under jorden, och är ditt
    if (s.opposition && isIllegal(s, def)) b.own = true;
    const mine = !!(s.opposition && b.own); // allt annat drivs av stadskassan
    const running = (def.upkeep * diff.upkeep * 1.15 * lv) / 30;
    if (mine) myCost += running; else money.upkeep += running;
    b.profit = -(def.upkeep * diff.upkeep * lv);
    if (def.homes && b.residents) {
      const rent = b.residents * def.rent * 9 * (s.rentLevel / 100) * (s.policies.rentcap ? 0.7 : 1) / 30;
      if (mine) dirtyDay += rent; else money.rent += rent;
      b.profit += rent * 30;
    }
    if (!b.eff) { b.util = 0; continue; }
    thugs += (def.thugs || 0) * (def.jobs ? b.eff * lv : 1);
    media += (def.media || 0) * b.eff;
    rehab += (def.rehab || 0) * b.eff;
    exportCap += (def.export || 0) * b.eff;
    smuggleCap += (def.smuggle || 0) * b.eff;
    launderCap += (def.launder || 0) * b.eff * lv;
    if (def.dealer) { if (def.onlyWeed) weedDealers += def.dealer * b.eff; else dealers += def.dealer * b.eff; }

    // Råvaror: importeras automatiskt om lagret är slut.
    let inputCost = 0;
    let scale = b.eff * lv;
    if (def.serves) scale *= demand[def.serves] ? Math.min(1, demand[def.serves] / supply[def.serves]) : 0;
    b.util = def.serves ? Math.min(1, demand[def.serves] / Math.max(1, supply[def.serves])) : b.eff;
    for (const [r, amt] of Object.entries(def.uses || {})) {
      const need = amt * scale;
      const own = Math.min(need, s.res[r]);
      s.res[r] -= own;
      inputCost += (need - own) * RESOURCES[r].import;
    }
    if (mine) myCost += inputCost; else money.imports += inputCost;
    b.profit -= inputCost * 30;
    for (const [r, amt] of Object.entries(def.produces || {})) made[r] += amt * b.eff * lv * (RESOURCES[r].legal ? boost : 1);

    let earn = 0;
    if (def.serves && def.price) earn += def.cap * scale * def.price * 0.07 * boost;
    if (def.income) earn += (def.income / 30) * b.eff * lv;
    let dirtyEarn = def.dirtyIncome ? (def.dirtyIncome / 30) * b.eff * lv : 0;
    if (isIllegal(s, def)) { dirtyEarn += earn * 1.25; earn = 0; }
    if (mine) { dirtyEarn += earn; earn = 0; }
    money.sales += earn;
    dirtyDay += dirtyEarn;
    b.profit += (earn + dirtyEarn) * 30;
  }
  for (const r in made) s.res[r] += made[r];

  // Export av lagligt överskott
  for (const r of ['booze', 'goods', 'food']) {
    const surplus = Math.max(0, s.res[r] - 60);
    const sell = Math.min(surplus, exportCap);
    s.res[r] -= sell;
    exportCap -= sell;
    money.export += sell * RESOURCES[r].export;
    s.res[r] = Math.min(s.res[r], 400);
  }

  // --- Droger ---
  let users = tourists * 0.15, addicts = 0;
  for (const c of s.citizens) { users += TRAITS[c.trait].drug * 0.5 + (c.addict > 30 ? 1 : 0); if (c.addict > 30) addicts++; }
  if (s.policies.sobriety) users *= 0.7;
  let drugsSold = 0;
  const sell = (r, cap) => {
    const amount = Math.min(s.res[r], cap, Math.max(0, users - drugsSold));
    if (amount <= 0) return 0;
    s.res[r] -= amount;
    drugsSold += amount;
    const value = amount * RESOURCES[r].street;
    if (r === 'weed' && s.policies.weed && !s.opposition) money.sales += value * 0.8; else dirtyDay += value;
    return amount;
  };
  let street = dealers;
  for (const r of ['dust', 'pills', 'weed']) street -= sell(r, street);
  sell('weed', weedDealers);
  let smug = smuggleCap;
  for (const r of ['dust', 'pills', 'weed']) {
    const amt = Math.min(Math.max(0, s.res[r] - 10), smug);
    s.res[r] -= amt;
    smug -= amt;
    dirtyDay += amt * RESOURCES[r].smuggle;
    s.res[r] = Math.min(s.res[r], 250);
  }
  const drugTrade = drugsSold ? 3 : 0;

  // --- Skatt, lagar, lån ---
  let employed = 0, workforce = 0;
  for (const c of s.citizens) {
    if (c.works) workforce++;
    if (!c.job) continue;
    employed++;
    const wage = c.edu >= 50 ? 100 : 65;
    money.tax += (wage * s.taxRate) / 100 / 30 * 2;
    c.money = Math.min(5000, c.money + wage / 30);
  }
  for (const [id, pol] of Object.entries(POLICIES)) {
    if (!s.policies[id]) continue;
    money.policy += (pol.cost + (pol.perCap || 0) * pop) / 30;
    if (pol.dirtyCost) {
      const c = pol.dirtyCost / 30;
      if (s.dirty >= c) s.dirty -= c;
      else { s.policies[id] = false; addNews(s, tr('Polischefen fick inga pengar. Mutorna upphör.')); }
    }
  }
  money.loan = (s.loan * 0.012) / 30;

  // --- Svarta pengar och tvätt ---
  s.dirty += dirtyDay;
  s.totals.dirtyEarned += dirtyDay;
  // Utan makten går dina svarta pengar inte att tvätta in i stadskassan
  s.dirty -= myCost;
  if (s.dirty < 0) {
    s.dirty = 0;
    for (const b of s.buildings) if (b.own && BUILDINGS[b.type].jobs) b.closed = Math.max(b.closed, 3);
    if (s.day % 30 === 0) addNews(s, tr('💸 Du har inte råd att hålla dina lokaler öppna.'));
  }
  const washed = s.opposition ? 0 : Math.min(s.dirty, launderCap / 8);
  s.dirty -= washed;
  s.totals.laundered += washed;
  money.other = washed * 0.85;

  const income = money.rent + money.tax + money.sales + money.other + money.export;
  const expense = money.upkeep + money.imports + money.policy + money.loan;
  s.cash += income - expense;

  // --- Invånarnas liv ---
  const maps = computeMaps(s);
  const unemployment = workforce ? (workforce - employed) / workforce : 0;
  const jail = s.buildings.some((b) => BUILDINGS[b.type].jail && b.eff) ? 0.8 : 1;
  const courts = s.buildings.some((b) => BUILDINGS[b.type].courts && b.eff) ? 0.9 : 1;
  let gangCrime = 0;
  for (const g of s.gangs) if (!g.dead && !g.allied) gangCrime += g.strength / 12 + Math.max(0, -g.relation) / 12;
  const baseCrime = (4 + unemployment * (s.policies.welfare ? 20 : 45) + Math.min(20, addicts * 100 / Math.max(20, pop) * 0.6) + gangCrime + drugTrade) * jail * courts
    * (s.policies.curfew ? 0.75 : 1) * (s.policies.martial ? 0.45 : 1) * Math.min(1, pop / 60);
  for (let i = 0; i < maps.crime.length; i++) {
    maps.crime[i] = clamp((baseCrime + maps.vice[i] * Math.min(1, pop / 40)) * (1 - Math.min(0.85, maps.police[i] / 110)));
  }

  const mood = factionMood(s);
  const trouble = s.incidents.filter((i) => !INCIDENTS[i.kind].good);
  const residents = new Set(s.citizens.map((c) => c.id));
  const drugsAvailable = drugsSold > 0;
  let happySum = 0, crimeSum = 0, homeless = 0;
  const leaving = [];
  for (const c of s.citizens) {
    const home = c.home && byId.get(c.home);
    const t = TRAITS[c.trait];
    const hi = home ? idx(home.x, home.y) : -1;
    const toward = (v, target, k = 0.08) => v + (target - v) * k;
    c.food = toward(c.food, 20 + 80 * sat.food);
    c.fun = toward(c.fun, 100 - 75 * Math.min(1, t.fun) * (1 - (sat.fun * 0.85 + sat.goods * 0.15)));
    c.vice = toward(c.vice, 100 - 70 * Math.min(1, t.vice) * (1 - sat.vice));
    c.health = clamp(toward(c.health, 45 + 45 * sat.health + (s.policies.freecare ? 10 : 0) + (maps.health[hi] > 0 ? 5 : 0), 0.04)
      - (hi >= 0 ? maps.pollution[hi] * 0.02 : 0.3) - dirtiness * 0.8 - c.addict * 0.006 - (waterRatio < 1 ? (1 - waterRatio) : 0));
    if (hi >= 0 && maps.school[hi] > 0 && c.edu < 100) c.edu = Math.min(100, c.edu + 0.35 * sat.edu);
    if (drugsAvailable && rand(s) < t.drug * 0.02 * (s.policies.sobriety ? 0.4 : 1) * (c.happy < 45 ? 2 : 1)) c.addict = Math.min(100, c.addict + 14);
    else if (c.addict > 0) c.addict = Math.max(0, c.addict - 0.12 - (rehab ? Math.min(1.5, rehab / Math.max(1, addicts) ) : 0));

    const localCrime = hi >= 0 ? maps.crime[hi] : baseCrime;
    crimeSum += localCrime;
    let h = 8 + c.food * 0.2 + c.fun * 0.14 + c.vice * (0.04 + 0.08 * Math.min(1, t.vice)) + c.health * 0.14;
    if (home) h += BUILDINGS[home.type].quality * 0.16;
    else { h -= 15; homeless++; }
    h += c.job || !c.works ? 8 : s.policies.welfare ? -3 : -10;
    h -= localCrime * 0.25 + (hi >= 0 ? maps.pollution[hi] * 0.15 : 0) + dirtiness * 10;
    h += hi >= 0 ? Math.min(12, maps.beauty[hi] * 0.25) : 0;
    h -= (s.taxRate - 10) * 0.9 + (s.rentLevel - 100) * 0.12;
    h -= (1 - powerRatio) * 25;
    if (t.faction === 'moral') h += sat.faith * 6 - 3 - (hi >= 0 ? maps.vice[hi] * 0.15 : 0);
    h += (mood[c.faction] - 50) * 0.12;
    const near = home && trouble.some((i) => Math.abs(i.x - home.x) + Math.abs(i.y - home.y) < 6) ? 1 : 0;
    if (c.partner && !residents.has(c.partner)) c.partner = 0; // partnern har lämnat staden
    h += innerLife(s, c, { home: !!home, quality: home ? BUILDINGS[home.type].quality : 0, crime: localCrime, incidentNear: near, pollution: hi >= 0 ? maps.pollution[hi] : 0, night: false, fun: sat.fun, vice: sat.vice });
    c.happy = clamp(toward(c.happy, h, 0.12));
    happySum += c.happy;
    c.sad = c.happy < 32 || !home ? c.sad + 1 : 0;
    if ((c.sad > 40 && rand(s) < 0.06) || (c.health < 8 && rand(s) < 0.05)) leaving.push(c);
  }
  if (leaving.length) {
    const gone = new Set(leaving);
    s.citizens = s.citizens.filter((c) => !gone.has(c));
    if (rand(s) < 0.25) addNews(s, tr`${leaving[0].name} har fått nog och lämnar staden.`);
  }

  // --- Inflyttning ---
  const happiness = s.citizens.length ? happySum / s.citizens.length : 60;
  const free = [];
  const unhoused = s.citizens.filter((c) => !c.home);
  let next = 0;
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    if (!def.homes || !isOpen(s, b)) continue;
    let room = Math.round(def.homes * levelBoost(b)) - (homeCount.get(b.id) || 0);
    while (room > 0 && next < unhoused.length) { unhoused[next++].home = b.id; room--; }
    for (let k = 0; k < room; k++) free.push(b.id);
  }
  if (free.length && happiness > 38) {
    // Hög arbetslöshet bromsar inflyttningen
    const work = jobs > employed ? 2 : unemployment > 0.2 ? -2 : 0;
    const arrivals = Math.max(0, Math.min(free.length, Math.floor((happiness - 38) / 9 + work + rand(s) * 2)));
    for (let k = 0; k < arrivals; k++) s.citizens.push(makeCitizen(s, free[k]));
  }
  s.peakPop = Math.max(s.peakPop || 0, s.citizens.length);

  // --- Statistik ---
  const count = { shopFood: 0, adult: 0 };
  for (const b of s.buildings) {
    const def = BUILDINGS[b.type];
    count[b.type] = (count[b.type] || 0) + 1;
    if (def.cat === 'adult') count.adult++;
    if (def.serves === 'food') count.shopFood++;
  }
  const monthly = Object.fromEntries(Object.entries(money).map(([k, v]) => [k, v * 30]));
  s.stats = {
    money: monthly, profit: (income - expense) * 30, dirtyFlow: (dirtyDay - myCost - washed) * 30, dirtyIn: dirtyDay * 30,
    powerSupply: p.supply, powerUse: p.use, water: p.water, dirtiness, jobs, employed, unemployment, homeless,
    tourists, happiness, crime: s.citizens.length ? crimeSum / Math.max(1, pop) : 0, addicts, thugs: Math.round(thugs),
    media, sat, demand, supply, mood, count, launderCap: (launderCap / 8) * 30,
  };
  s.maps = undefined;
  Object.defineProperty(s, 'maps', { value: maps, writable: true, configurable: true, enumerable: false });

  incidentsDay(s);
  heistsDay(s);
  bossDay(s);
  underworldDay(s);
  politicsDay(s);
  eventsDay(s);

  if (s.day % 10 === 0) {
    s.history.push({ day: s.day, cash: Math.round(s.cash), pop: s.citizens.length, happy: Math.round(happiness), crime: Math.round(s.stats.crime) });
    if (s.history.length > 180) s.history.shift();
  }
  checkGoals(s);
  checkDefeat(s);
}

function checkGoals(s) {
  if (s.mode !== 'campaign' || s.won || s.opposition) return;
  const ch = CHAPTERS[s.chapter];
  if (!ch || !ch.goals.every((g) => g.now(s) >= g.target)) return;
  s.cash += ch.reward;
  addNews(s, tr`🏆 ${ch.title} klart! Belöning $${ch.reward}.`);
  s.chapter++;
  if (s.chapter >= CHAPTERS.length) s.won = true;
}

function checkDefeat(s) {
  if (s.opposition) { s.brokeDays = 0; return; } // stadens skulder är borgmästarens bekymmer
  s.brokeDays = s.cash < 0 ? s.brokeDays + 1 : 0;
  if (s.brokeDays === 1) addNews(s, tr('⚠️ Kassan är tom! Du har 120 dagar på dig.'));
  if (s.mode === 'sandbox') return;
  if (s.brokeDays > 120 || s.cash < -25000) s.gameOver = tr('Konkurs. Fordringsägarna har tagit allt, inklusive dina skor.');
}
