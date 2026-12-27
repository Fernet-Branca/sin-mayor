import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, CATEGORIES } from '../game/js/data/buildings.js';
import { EVENTS } from '../game/js/data/events.js';
import * as S from '../game/js/sim/state.js';
import { day } from '../game/js/sim/sim.js';
import { campaign, voteShare } from '../game/js/sim/politics.js';
import { runOp, gangAction, OPS } from '../game/js/sim/underworld.js';
import { choose } from '../game/js/sim/events.js';

// Bygger första lediga plats intill väg
export function auto(s, type) {
  if (S.canPlace(s, type, 0, 0) === 'Inte råd') return false;
  const size = BUILDINGS[type].size;
  const occ = S.occupancy(s);
  const cells = [];
  for (let y = 0; y < S.SIZE; y++) for (let x = 0; x < S.SIZE; x++) cells.push([x, y]);
  cells.sort((a, b) => Math.hypot(a[0] - 28, a[1] - 36) - Math.hypot(b[0] - 28, b[1] - 36));
  for (const [x, y] of cells) {
    if (S.canPlace(s, type, x, y, occ)) continue;
    if (!S.touches(s, { type, x, y }, (i) => s.roads[i]) && !BUILDINGS[type].noRoad) continue;
    // lämna en ruta mellan byggnader
    return S.place(s, type, x, y) === null && size > 0;
  }
  return false;
}

export function town(seed = 7) {
  const s = S.newGame({ seed });
  for (let y = 32; y <= 40; y += 4) for (let x = 20; x <= 40; x++) if (!s.roads[S.idx(x, y)]) S.place(s, 'road', x, y);
  for (let x = 22; x <= 40; x += 6) for (let y = 30; y <= 42; y++) if (!s.roads[S.idx(x, y)]) S.place(s, 'road', x, y);
  return s;
}

const starter = ['powerplant', 'watertower', 'trailer', 'trailer', 'house', 'house', 'farm', 'diner', 'grocery', 'bar', 'clinic', 'police', 'shack', 'park', 'trailer', 'trailer', 'trailer'];

test('många byggnader med giltiga kategorier', () => {
  const list = Object.values(BUILDINGS);
  assert.ok(list.length >= 90, `bara ${list.length}`);
  assert.ok(list.every((b) => CATEGORIES.some((c) => c.id === b.cat)));
  assert.ok(list.filter((b) => b.cat === 'adult').length >= 14);
});

test('en startstad växer och går med vinst', () => {
  const s = town();
  for (const t of starter) assert.ok(auto(s, t), `kunde inte bygga ${t}: cash ${s.cash}`);
  for (let i = 0; i < 180; i++) { day(s); if (s.event) choose(s, EVENTS[s.event].choices.length - 1); }
  assert.ok(s.citizens.length >= 20, `pop ${s.citizens.length}`);
  assert.ok(s.stats.profit > 0, `vinst ${s.stats.profit} ${JSON.stringify(s.stats.money)}`);
  assert.ok(s.citizens.every((c) => c.age >= 18));
  assert.ok(Number.isFinite(s.cash) && Number.isFinite(s.stats.happiness));
});

test('spara och ladda ger samma fortsättning', () => {
  const a = town(3);
  for (const t of starter) auto(a, t);
  for (let i = 0; i < 50; i++) day(a);
  const b = S.deserialize(S.serialize(a));
  for (let i = 0; i < 30; i++) { day(a); day(b); }
  assert.equal(S.serialize(a), S.serialize(b));
  assert.throws(() => S.deserialize('{"version":99}'));
});

test('byggregler', () => {
  const s = S.newGame({ seed: 1 });
  assert.equal(S.place(s, 'house', 0, 0), 'Kan inte bygga på vatten');
  assert.match(S.place(s, 'tower', 30, 30), /Låses upp/);
  assert.ok(auto(s, 'cityhall'));
  assert.equal(S.canPlace(s, 'cityhall', 40, 40), 'Kan bara byggas en gång');
});

test('val, vallöften, kupper och gäng', () => {
  const s = town(5);
  for (const t of [...starter, 'hideout']) auto(s, t);
  s.cash += 100000; s.peakPop = 100; s.mode = 'sandbox';
  auto(s, 'hideout');
  for (let i = 0; i < 470; i++) { day(s); if (s.event) choose(s, EVENTS[s.event].choices.length - 1); }
  assert.equal(campaign(s, 'speech', 'school'), null);
  assert.ok(voteShare(s) >= 0 && voteShare(s) <= 100);
  s.dirty = 50000;
  s.stats.thugs = 40;
  assert.ok(runOp(s, 'heist').msg);
  assert.match(runOp(s, 'heist').msg, /ligger lågt/);
  assert.ok(Object.keys(OPS).length >= 4);
  assert.equal(gangAction(s, 'vipers', 'pay'), null);
  for (let i = 0; i < 90; i++) { day(s); if (s.event) choose(s, EVENTS[s.event].choices.length - 1); }
  assert.ok(s.election.result, 'valet ska ha hållits');
});

test('alla händelseval går att köra', () => {
  for (const [id, e] of Object.entries(EVENTS)) {
    for (let i = 0; i < e.choices.length; i++) {
      const s = town(11);
      for (const t of starter) auto(s, t);
      day(s);
      s.cash = 1e6; s.dirty = 1e6; s.event = id;
      assert.equal(choose(s, i), null, `${id} ${i}`);
    }
  }
});

test('lång körning utan krascher eller NaN', () => {
  const s = town(9);
  s.mode = 'sandbox'; s.cash = 3e6;
  for (const id of Object.keys(BUILDINGS)) if (id !== 'road') auto(s, id);
  for (let i = 0; i < 800; i++) { day(s); if (s.event) choose(s, 0); }
  for (const v of [s.cash, s.dirty, s.heat, s.stats.happiness, s.stats.crime, ...Object.values(s.res)]) assert.ok(Number.isFinite(v));
});
