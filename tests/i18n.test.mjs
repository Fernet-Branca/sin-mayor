import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.SINMAYOR_LANG = 'en';
const { tr } = await import('../game/js/i18n.js');
const { EN } = await import('../game/js/lang/en.js');
const { BUILDINGS_EN } = await import('../game/js/lang/buildings.en.js');
const modules = await Promise.all(['data/buildings', 'data/content', 'data/events', 'sim/state', 'sim/sim', 'sim/politics', 'sim/underworld', 'sim/incidents', 'sim/heists', 'sim/boss', 'sim/people', 'audio/music']
  .map((m) => import(`../game/js/${m}.js`)));

test('varje byggnad har engelskt namn', () => {
  for (const id of Object.keys(modules[0].BUILDINGS)) assert.ok(BUILDINGS_EN[id], id);
});

test('värden sätts in i översättningar', () => {
  assert.equal(tr`Låses upp vid ${40} invånare`, 'Unlocks at 40 residents');
});

test('översättningarna behåller alla värden', () => {
  for (const [sv, en] of Object.entries(EN)) {
    const n = (sv.match(/\{\}/g) || []).length;
    if (!n) continue;
    const used = new Set([...en.matchAll(/\{(\d*)\}/g)].map((m, i) => (m[1] === '' ? i : Number(m[1]))));
    for (const i of used) assert.ok(i < n, `${sv} → ${en}`);
  }
});

test('inga svenska texter kvar i spelets data', () => {
  const left = [];
  const seen = new Set();
  const walk = (v, path) => {
    if (typeof v === 'string') { if (/[åäöÅÄÖ]/.test(v) && !/(Nyström|Östberg)/.test(v)) left.push(`${path}: ${v}`); return; }
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  for (const m of modules) walk({ ...m }, '');
  assert.deepEqual(left, []);
});
