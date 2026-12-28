import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../game/js/sim/state.js';
import { day } from '../game/js/sim/sim.js';
import { INCIDENTS, spawnIncident, handleIncident, incidentOptions, unitCount } from '../game/js/sim/incidents.js';
import { TARGETS, refreshRecruits, hire, startHeist, decide, decisionChoices, odds, lineup } from '../game/js/sim/heists.js';

const put = (s, type) => {
  const occ = S.occupancy(s);
  for (let y = 25; y < 50; y++) for (let x = 14; x < 50; x++) {
    if (S.canPlace(s, type, x, y, occ) || !S.touches(s, { type, x, y }, (i) => s.roads[i])) continue;
    assert.equal(S.place(s, type, x, y), null);
    return s.buildings.at(-1);
  }
  throw new Error(`får inte plats: ${type}`);
};
const city = () => {
  const s = S.newGame({ seed: 4, mode: 'sandbox' });
  s.cash = 1e6; s.dirty = 1e6;
  for (let x = 16; x < 46; x++) for (const y of [32, 40]) S.place(s, 'road', x, y);
  return s;
};

test('brandbilen släcker, annars brinner huset ner', () => {
  const s = city();
  const house = put(s, 'house');
  const inc = spawnIncident(s, 'fire');
  assert.equal(inc.bid, house.id);
  assert.equal(handleIncident(s, inc.id, 'unit'), 'Inga lediga enheter.');
  put(s, 'fire');
  s.incidents.length = 0;
  const again = spawnIncident(s, 'fire');
  s.incidents = [{ ...again, bid: house.id, type: 'house', x: house.x, y: house.y }];
  assert.equal(handleIncident(s, s.incidents[0].id, 'unit'), null);
  assert.equal(unitCount(s, 'fire').free, 1);
  for (let i = 0; i < 30; i++) day(s);
  assert.ok(s.buildings.includes(house));

  s.incidents = [];
  const lone = city();
  put(lone, 'house');
  spawnIncident(lone, 'fire');
  lone.nextIncident = 1e9;
  for (let i = 0; i < 25; i++) day(lone);
  assert.equal(lone.buildings.length, 0);
});

test('alla larm kan uppstå och lösas eller missas', () => {
  for (const kind of Object.keys(INCIDENTS)) {
    for (const solve of [true, false]) {
      const s = city();
      for (const t of ['house', 'house', 'bank', 'casino', 'diner', 'jail', 'powerplant', 'factory', 'nightclub', 'cityhall', 'hotel', 'police', 'police', 'fire', 'clinic', 'hideout']) put(s, t);
      for (let i = 0; i < 3; i++) day(s);
      const inc = spawnIncident(s, kind);
      assert.ok(inc, kind);
      s.nextIncident = 1e9;
      if (solve) assert.equal(handleIncident(s, inc.id, incidentOptions(s, inc).find((o) => o.ok).id), null, kind);
      for (let i = 0; i < 40; i++) day(s);
      assert.ok(!s.incidents.some((q) => q.id === inc.id), kind);
      assert.ok(Number.isFinite(s.cash + s.dirty + s.heat));
    }
  }
});

test('värva liga, planera och genomför en kupp', () => {
  const s = city();
  assert.match(startHeist(s, 'jeweler', 'stealth'), /Saknar/);
  for (let n = 0; n < 60 && lineup(s, 'jeweler').missing.length; n++) {
    refreshRecruits(s);
    for (const r of [...s.recruits]) if (lineup(s, 'jeweler').missing.includes(r.role)) hire(s, r.id);
  }
  assert.deepEqual(lineup(s, 'jeweler').missing, []);
  assert.ok(odds(s, 'jeweler', 'stealth', ['plans']) > odds(s, 'jeweler', 'stealth'));
  assert.equal(startHeist(s, 'jeweler', 'stealth', ['plans']), null);
  assert.match(startHeist(s, 'jeweler', 'loud'), /redan igång/);
  let decisions = 0;
  for (let i = 0; i < 80 && s.heist; i++) {
    day(s);
    if (s.heist?.decision) { decisions++; assert.equal(decide(s, decisionChoices(s).find((c) => c.ok).i), null); }
  }
  assert.equal(s.heist, null);
  assert.equal(decisions, 2);
  assert.equal(s.heistResult.target, 'jeweler');
  assert.ok(Object.keys(TARGETS).length >= 6);
});

test('uppgradering ger fler bostäder', () => {
  const s = city();
  const h = put(s, 'house');
  assert.equal(S.upgrade(s, h), null);
  assert.equal(S.upgrade(s, h), null);
  assert.match(S.upgrade(s, h), /högsta/);
  while (s.citizens.length < 30) s.citizens.push(S.makeCitizen(s));
  for (let i = 0; i < 3; i++) day(s);
  assert.ok(h.residents > 4, `${h.residents}`);
});

test('gamla sparningar flyttas till den större kartan', () => {
  const old = S.newGame({ seed: 2 });
  const terrain = [], roads = [];
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) { terrain.push(old.terrain[y * S.SIZE + x]); roads.push(old.roads[y * S.SIZE + x]); }
  Object.assign(old, { terrain, roads, buildings: [{ id: 1, type: 'house', x: 30, y: 30, closed: 0 }] });
  for (const k of ['size', 'incidents', 'returning', 'crew', 'recruits', 'heist', 'heistCooldown']) delete old[k];
  const s = S.deserialize(S.serialize(old));
  assert.equal(s.terrain.length, S.SIZE * S.SIZE);
  assert.equal(s.roads[S.idx(28, S.CENTER.y)], 1);
  assert.equal(s.buildings[0].x, 30);
  day(s);
});

test('bossen bor, går, äter och pratar med folk', async () => {
  const B = await import('../game/js/sim/boss.js');
  const s = city();
  for (const t of ['powerplant', 'watertower', 'house', 'house', 'diner', 'bar', 'clinic']) put(s, t);
  for (let i = 0; i < 60; i++) day(s);
  s.boss.auto = false;
  assert.ok(s.buildings.some((b) => b.id === s.boss.home));
  const diner = s.buildings.find((b) => b.type === 'diner');
  s.boss.hunger = 10;
  assert.equal(B.visit(s, diner), null);
  for (let i = 0; i < 100 && s.boss.path.length; i++) B.moveBoss(s, 1);
  assert.ok(s.boss.hunger > 60);
  const c = s.citizens[0];
  assert.match(B.interact(s, c.id, 'talk'), /gilla/);
  assert.match(B.interact(s, c.id, 'talk'), /fått nog/);
  assert.ok(c.rel > 0 && c.memo.length && c.emotion);
  assert.match(B.interact(s, s.citizens[1].id, 'recruit'), /litar inte/);
  assert.equal(B.protect(s, 'guard'), null);
  assert.equal(B.protect(s, 'vest'), null);
});

test('attentat kan skada men sjukvården räddar bossen', async () => {
  const B = await import('../game/js/sim/boss.js');
  const s = city();
  put(s, 'clinic');
  day(s);
  let hit = false;
  for (let i = 0; i < 40; i++) {
    s.boss.danger = 'bomb';
    B.defend(s, 0);
    if (s.boss.health < 100) hit = true;
    assert.ok(s.boss.health > 0);
  }
  assert.ok(hit);
  assert.equal(s.gameOver, null);
});

test('samma invånare kan bara värvas en gång, och borta partners glöms', async () => {
  const B = await import('../game/js/sim/boss.js');
  const s = city();
  put(s, 'house');
  s.citizens.push(S.makeCitizen(s), S.makeCitizen(s));
  day(s);
  const c = s.citizens[0];
  c.rel = 80;
  assert.match(B.interact(s, c.id, 'recruit'), /går med/);
  s.day++;
  assert.match(B.interact(s, c.id, 'recruit'), /redan/);
  assert.equal(s.crew.filter((m) => m.cid === c.id).length, 1);
  c.partner = 999999;
  day(s);
  assert.notEqual(c.partner, 999999);
});

test('helikopterplattan dämpar hettan', () => {
  const heatAfter = (shield) => {
    const s = city();
    put(s, 'chopshop'); put(s, 'counterfeit');
    if (shield) put(s, 'helipad');
    s.nextIncident = s.nextEventDay = 1e9;
    s.heat = 30;
    s.dirty = 0;
    for (let i = 0; i < 30; i++) day(s);
    return s.heat;
  };
  assert.ok(heatAfter(true) < heatAfter(false));
});

const P = await import('../game/js/sim/politics.js');

test('fullmäktige röstar om lagar och kan köpas', () => {
  const s = city();
  day(s);
  assert.match(P.propose(s, 'casino'), /Stadshus/);
  put(s, 'cityhall');
  P.newCouncil(s);
  assert.equal(s.council.length, P.SEATS);
  for (const m of s.council) m.relation = -100;
  assert.match(P.propose(s, 'casino'), /^Nej/);
  assert.ok(!s.policies.casino);
  assert.match(P.propose(s, 'casino'), /inte upp/);
  s.day += 31;
  for (const m of s.council) m.bought = s.day + 10;
  assert.match(P.propose(s, 'casino'), /^Ja/);
  assert.ok(s.policies.casino);
});

test('förlorat val ger opposition, vunnet val ger makten tillbaka', () => {
  const s = city();
  for (let i = 0; i < 40; i++) s.citizens.push(S.makeCitizen(s));
  day(s);
  for (const c of s.citizens) c.faction = 'moral';
  s.taxRate = 9;
  s.policies.casino = true;
  s.approvalMod = -500;
  s.election.day = s.day;
  P.politicsDay(s);
  assert.ok(s.opposition && !s.gameOver);
  assert.equal(s.policies.casino, false);
  assert.match(P.propose(s, 'casino'), /opposition/);
  s.dirty = 10000;
  assert.ok(P.rivalMove(s, 'pressure', 'casino'));
  s.approvalMod = 500;
  s.election.day = s.day;
  P.politicsDay(s);
  assert.equal(s.opposition, null);
  assert.equal(s.taxRate, 9);
});

test('ett löfte måste hållas över tid', () => {
  const run = (taxOn) => {
    const s = city();
    day(s);
    s.election.day = 10000;
    s.promises = [{ id: 'tax', start: s.day, due: s.day + 300, held: 0, checked: 0 }];
    for (let i = 0; i < 300; i++) { s.day++; s.taxRate = taxOn(i) ? 9 : 20; P.politicsDay(s); }
    assert.equal(s.promises.length, 0);
    return s.news.map((n) => n.text).join(' ');
  };
  assert.match(run(() => true), /infriat/);
  assert.match(run((i) => i > 290), /svek/);
});

test('i opposition röstar du om borgmästarens förslag', () => {
  const s = city();
  day(s);
  s.opposition = { since: s.day, tax: 10, ready: {} };
  s.election.day = 10000;
  for (let i = 0; i < 6; i++) { s.day++; P.politicsDay(s); }
  assert.ok(s.motion, 'ett förslag ska ha lagts');
  assert.equal(s.council.length, 6);
  s.motion.id = 'food';
  for (const m of s.council) m.bought = s.day + 5;
  const before = s.approvalMod;
  assert.match(P.voteMotion(s, -1), /fälldes 0–7/);
  assert.ok(s.approvalMod > before && s.moodMod.workers < 0);
  s.motion = { id: 'tax', until: s.day + 1 };
  s.day++;
  P.politicsDay(s);
  assert.equal(s.motion, null);
});

test('statskupp kräver torpeder och får följder', () => {
  const s = city();
  day(s);
  s.opposition = { since: s.day, tax: 10, ready: {} };
  assert.match(P.coup(s), /torpeder/);
  s.stats.thugs = 500;
  s.dirty = 100000;
  assert.match(P.buyBacking(s, 'vipers'), /ställer upp/);
  const heat = s.heat;
  let result = P.coup(s);
  for (let i = 0; i < 20 && result === 'Kuppen misslyckades.'; i++) { s.day += 200; s.stats.thugs = 500; result = P.coup(s); }
  assert.equal(s.opposition, null);
  assert.ok(s.heat > heat);
});

test('misslyckad kupp stänger även lokaler utan licens', () => {
  const s = city();
  put(s, 'casino');
  put(s, 'chopshop');
  day(s);
  s.opposition = { since: s.day, tax: 10, ready: {} };
  s.policies.casino = false;
  let result = '';
  for (let i = 0; i < 40 && result !== 'Kuppen misslyckades.'; i++) {
    s.opposition ||= { since: s.day, tax: 10, ready: {} };
    s.day += 200;
    for (const b of s.buildings) b.closed = 0;
    s.stats.thugs = 10;
    result = P.coup(s);
  }
  assert.equal(result, 'Kuppen misslyckades.');
  for (const type of ['casino', 'chopshop']) assert.ok(s.buildings.find((b) => b.type === type).closed >= 60, type);
});

const lose = (s) => {
  s.approvalMod = -200;
  s.election = { ...s.election, day: s.day + 1 };
  const house = s.buildings.find((b) => b.type === 'house');
  while (s.citizens.length < 30) s.citizens.push(S.makeCitizen(s, house?.id || 0));
  day(s);
  assert.ok(s.opposition);
};
const govern = (s, days) => {
  for (let i = 0; i < days; i++) {
    s.event = null; s.incidents = []; s.nextIncident = 1e9; s.election.day = s.day + 500;
    day(s);
  }
};

test('den nya borgmästaren avvecklar kärnkraften utan att släcka staden', () => {
  const s = city();
  for (let i = 0; i < 6; i++) put(s, 'house');
  put(s, 'nuclear');
  govern(s, 2);
  lose(s);
  assert.ok(s.opposition.program.includes('nuclear'));
  assert.match(S.canPlace(s, 'nuclear', 1, 1), /bygglov|Upptaget|vatten/);
  const cash = s.cash;
  govern(s, 200);
  assert.ok(!s.buildings.some((b) => b.type === 'nuclear'));
  const solar = s.buildings.filter((b) => b.type === 'solar');
  assert.ok(solar.length && solar.every((b) => !b.own && S.hasRoad(s, b)));
  assert.ok(s.stats.powerSupply >= s.stats.powerUse);
  assert.ok(Number.isFinite(cash + s.cash));
  assert.equal(S.bulldoze(s, solar[0].x, solar[0].y), false);
});

test('soptippen flyttas från skolan och får väg', () => {
  const s = city();
  put(s, 'house'); put(s, 'school');
  const dump = put(s, 'dump');
  const before = [dump.x, dump.y];
  lose(s);
  assert.ok(s.opposition.program.includes('move:dump'));
  govern(s, 150);
  assert.ok(s.buildings.includes(dump));
  assert.notDeepEqual([dump.x, dump.y], before);
  assert.ok(S.hasRoad(s, dump));
});

test('utmanaren presenterar programmet i valrörelsen', () => {
  const s = city();
  put(s, 'house'); put(s, 'nuclear');
  s.election.day = s.day + 91;
  day(s);
  assert.ok(s.election.program.includes('nuclear'));
});

test('borgmästarens byggen får en ny väg när tomten ligger en bit bort', async () => {
  const { roadTo } = await import('../game/js/sim/government.js');
  const { BUILDINGS } = await import('../game/js/data/buildings.js');
  const s = S.newGame({ seed: 4, mode: 'sandbox' });
  s.terrain.fill(0);
  s.roads.fill(0);
  s.roads[S.idx(10, 10)] = 1;
  const path = roadTo(s, BUILDINGS.house, 10, 14, S.occupancy(s));
  assert.equal(path.length, 3);
});

test('programmet följer staden, inte fasta mönster', async () => {
  const G = await import('../game/js/sim/government.js');
  const calm = city();
  put(calm, 'house'); put(calm, 'nuclear');
  govern(calm, 2);
  assert.ok(G.platforms(calm).includes('nuclear'));
  const other = city();
  put(other, 'house'); put(other, 'school'); put(other, 'stripclub');
  govern(other, 2);
  const ids = G.platforms(other);
  assert.ok(!ids.includes('nuclear') && ids.length);
});

test('valkampanjen: tal, angrepp och kampanjarbete flyttar opinionen', async () => {
  const P = await import('../game/js/sim/politics.js');
  const C = await import('../game/js/sim/campaign.js');
  const s = city();
  for (const t of ['house', 'house', 'house', 'nuclear', 'school', 'dump']) put(s, t);
  while (s.citizens.length < 40) s.citizens.push(S.makeCitizen(s, 0));
  govern(s, 2);
  assert.match(P.campaign(s, 'doors'), /inte börjat/);
  s.election.day = s.day + 91;
  day(s);
  assert.ok(C.campaignOpen(s) && C.rivalPledges(s).includes('nuclear'));
  assert.ok(C.promiseChoices(s).includes('keep:nuclear'));
  const green = P.voteShare(s, 'green'), business = P.voteShare(s, 'business');
  P.campaign(s, 'attack', 'nuclear');
  assert.ok(P.voteShare(s, 'green') <= green && P.voteShare(s, 'business') >= business);
  const before = P.voteShare(s);
  P.campaign(s, 'speech', 'keep:nuclear', 'workers');
  P.campaign(s, 'doors'); P.campaign(s, 'posters');
  assert.ok(P.voteShare(s) !== before);
  assert.match(P.campaign(s, 'doors'), /Vänta/);
  assert.equal(s.promises[0].id, 'keep:nuclear');
  assert.equal(C.promiseDef('keep:nuclear').text, 'Behålla kärnkraften');
});

test('maktskiftet och förslagen beror på vilka som bor i staden', async () => {
  const G = await import('../game/js/sim/government.js');
  const run = (faction) => {
    const s = city();
    put(s, 'house'); put(s, 'stripclub');
    while (s.citizens.length < 40) s.citizens.push(S.makeCitizen(s, s.buildings[0].id));
    day(s);
    for (const c of s.citizens) c.faction = faction;
    s.policies.casino = true;
    s.approvalMod = -500;
    s.election.day = s.day;
    P.politicsDay(s);
    const laws = { ...s.policies };
    const motions = new Set();
    for (let i = 0; i < 30; i++) motions.add(G.draftMotion(s, null).id);
    return { tax: s.taxRate, laws, motions: [...motions] };
  };
  const moral = run('moral'), party = run('party'), business = run('business'), workers = run('workers');
  assert.equal(moral.laws.casino, false);
  assert.equal(party.laws.casino, true);
  assert.ok(!party.laws.curfew);
  assert.ok(business.tax < workers.tax);
  assert.notDeepEqual(moral.motions.sort(), workers.motions.sort());
});

test('stadskassan och lånen följer med makten, du har bara svarta pengar', () => {
  const s = city();
  put(s, 'house'); const diner = put(s, 'diner'); const den = put(s, 'dealer');
  govern(s, 2);
  s.cash = 12345; s.loan = 10000; s.dirty = 5000;
  lose(s);
  assert.equal(s.cash > 0 && s.loan >= 0, true);
  assert.equal(S.isPublic(s, diner), true);
  assert.equal(S.isPublic(s, den), false);
  assert.equal(S.bulldoze(s, diner.x, diner.y), false);
  const cash = s.cash, black = s.dirty;
  const shop = put(s, 'grocery');
  assert.ok(shop.own && s.cash === cash && s.dirty < black);
  assert.match(S.canPlace(s, 'police', 1, 1), /styr staden/);
  s.approvalMod = 500; s.election.day = s.day + 1;
  day(s);
  assert.equal(s.opposition, null);
  assert.ok(!s.buildings.some((b) => b.own));
});

test('en rik stad ger borgmästaren fart, en skuldsatt måste låna och sälja av', () => {
  const run = (cash, loan) => {
    const s = city();
    for (const t of ['house', 'house', 'school', 'clinic', 'diner']) put(s, t);
    govern(s, 2);
    lose(s);
    s.cash = cash; s.loan = loan;
    const before = s.buildings.length;
    govern(s, 120);
    return { s, built: s.news.filter((n) => /🏗/.test(n.text)).length, before };
  };
  const rich = run(3e6, 0), poor = run(-4000, 0), broke = run(-50000, 30000);
  assert.ok(rich.built > poor.built + 5, `${rich.built} ${poor.built}`);
  assert.ok(rich.s.cash < 3e6);
  assert.ok(poor.s.loan > 0);
  assert.ok(broke.s.news.some((n) => /säljer av|Skatten höjs/.test(n.text)));
  assert.equal(broke.s.gameOver, undefined || broke.s.gameOver);
  assert.ok(!broke.s.gameOver);
});

test('utan en krona går det alltid att börja om med småfix', async () => {
  const U = await import('../game/js/sim/underworld.js');
  const s = city();
  s.opposition = { since: 0, tax: 10, ready: {} };
  s.dirty = 0; s.cash = 1e6;
  for (let i = 0; i < 20 && !s.dirty; i++) { s.day += 11; U.runOp(s, 'hustle'); }
  assert.ok(s.dirty > 0);
  assert.match(S.canPlace(s, 'grocery', 1, 1), /råd|Upptaget|vatten/);
});
