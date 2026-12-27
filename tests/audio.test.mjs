import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, composeBar, moodFor, freq } from '../game/js/audio/music.js';

test('varje stil ger rimliga takter som varierar', () => {
  for (const name of Object.keys(STYLES)) {
    const bars = Array.from({ length: 64 }, (_, i) => composeBar(name, i, 5));
    for (const n of bars.flat()) {
      assert.ok(n.step >= 0 && n.step < 16, `${name}: steg ${n.step}`);
      assert.ok(Number.isFinite(n.midi) && n.midi >= 0 && n.midi < 100, `${name}: ton ${n.midi}`);
      assert.ok(n.len > 0 && n.vel > 0 && n.vel <= 1.2);
    }
    assert.ok(new Set(bars.map((b) => JSON.stringify(b))).size > 8, `${name} upprepar sig för mycket`);
    assert.deepEqual(composeBar(name, 3, 5), composeBar(name, 3, 5));
  }
  assert.equal(freq(69), 440);
});

test('musiken följer läget', () => {
  assert.equal(moodFor({ menu: true, stars: 5, night: 1 }), 'menu');
  assert.equal(moodFor({ menu: false, stars: 3, night: 0 }), 'noir');
  assert.equal(moodFor({ menu: false, stars: 0, night: 0.9 }), 'neon');
  assert.equal(moodFor({ menu: false, stars: 0, night: 0.1 }), 'lounge');
});
