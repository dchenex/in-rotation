// Checks where songs sit on the record and that the needle reaches them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armAngle, PLAYER, rings, songStarts } from '../js/rules/grooves.js';

const songs = (...seconds) => seconds.map(one => ({ seconds: one }));

test('songs run from the outside in, and long songs take more room', () => {
  assert.deepEqual(songStarts(songs(100, 300)), [143, 143 - 79 / 4]);
});
test('a song with no length still gets a place', () => {
  assert.ok(songStarts(songs(0, undefined, 200)).every(Number.isFinite));
});
test('rings mark each song, and never touch on a very long album', () => {
  assert.deepEqual(rings(songs(100, 100)), [64, 103.5, 143]);
  assert.deepEqual(rings([]), []);
  const many = rings(songs(...Array(100).fill(60)));
  assert.ok(many.every((ring, i) => i === 0 || ring - many[i - 1] >= 2.4));
});
test('turning the arm puts the needle that far from the middle', () => {
  const { pivot, hub, reach } = PLAYER;
  for (const far of [64, 100, 143]) {
    const turn = armAngle(far) * Math.PI / 180;
    const needle = [pivot[0] - reach * Math.sin(turn), pivot[1] + reach * Math.cos(turn)];
    assert.ok(Math.abs(Math.hypot(needle[0] - hub[0], needle[1] - hub[1]) - far) < 0.001);
  }
});
