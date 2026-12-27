import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from '../game/js/data/buildings.js';
import { buildAtlas } from '../game/js/gfx/atlas.js';
import { CAR_KINDS, PEOPLE } from '../game/js/gfx/actors.js';

const atlas = buildAtlas();

test('alla byggnader har en sprite som får plats', () => {
  for (const id of Object.keys(BUILDINGS)) {
    if (id === 'road') continue;
    const e = atlas.entries[id];
    assert.ok(e, id);
    assert.ok(e.src.col.some((v, i) => i % 4 === 3 && v), `${id} är tom`);
    // inget får klippas mot överkanten
    assert.ok(!e.src.col.subarray(0, e.w * 4).some((v, i) => i % 4 === 3 && v), `${id} klipps upptill`);
  }
  assert.ok(atlas.height <= 4096, `atlasen är ${atlas.height} px hög`);
});

test('småsprites finns för allt som rör sig', () => {
  for (const k of CAR_KINDS) for (let d = 0; d < 4; d++) assert.ok(atlas.entries[`car_${k}_${d}`]);
  for (let p = 0; p < PEOPLE; p++) for (let f = 0; f < 4; f++) assert.ok(atlas.entries[`person${p}_${f}`]);
  for (let m = 0; m < 16; m++) assert.ok(atlas.entries[`road${m}`]);
});
