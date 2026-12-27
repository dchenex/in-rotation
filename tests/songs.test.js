// Checks how an album's songs are put in order of popularity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankSongs } from '../js/rules/songs.js';
const songs = (...ids) => ids.map(id => ({ id }));

test('most listened songs come first, unmatched ones last in album order', () => {
  const r = rankSongs(songs('a', 'b', 'c', 'd'), new Map([['b', 50], ['c', 200]]));
  assert.deepEqual(r.songs.map(s => [s.id, s.share]), [['c', 1], ['b', 0.25], ['a', null], ['d', null]]);
  assert.deepEqual([r.ranked, r.tooNew], [true, false]);
});
test('under 100 listeners is too new to rank', () => {
  const r = rankSongs(songs('a', 'b'), new Map([['b', 99]]));
  assert.deepEqual([r.tooNew, r.ranked, r.songs[0].id], [true, false, 'a']);
});
test('exactly 100 listeners is ranked', () => {
  const r = rankSongs(songs('a', 'b'), new Map([['b', 100]]));
  assert.deepEqual([r.tooNew, r.ranked, r.songs[0].id], [false, true, 'b']);
});
test('no counts leaves album order', () => {
  const r = rankSongs(songs('b', 'a'), new Map());
  assert.deepEqual([r.tooNew, r.ranked, r.songs.map(s => s.id), r.songs[0].share], [false, false, ['b', 'a'], null]);
});
