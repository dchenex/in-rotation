// Checks how an album's songs popularity is worked out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canCompare, favorites, scoreByName, scoreByPlace } from '../js/rules/songs.js';
const songs = (...names) => names.map((name, i) => ({ id: String(i + 1), name }));

test('three known songs are enough to compare, or all of a shorter release', () => {
  const known = (total, ...ids) => canCompare(songs(...'ABCDEFGH'.slice(0, total)), new Map(ids.map(id => [id, 1])));
  assert.deepEqual([known(4, '1', '2'), known(4, '1', '2', '3'), known(2, '1'), known(2, '1', '2'), known(1, '1'), known(0)], [false, true, false, true, false, false]);
});
test('favorites are the top three, or the top one of a short release', () => {
  const scores = new Map([['1', 5], ['2', 9], ['4', 7], ['5', 8]]);
  assert.deepEqual([...favorites(songs(...'ABCDEF'), scores)], ['2', '5', '4']);
  assert.deepEqual([...favorites(songs(...'ABCDE'), scores)], ['2']);
});
test('names match without guests, marks or capitals, and the best copy counts', () => {
  const album = songs('Tyrants (feat. Omar Apollo)', 'Stay Alive [with B]', 'My Shot', 'My Shot (Live)');
  const scores = scoreByName(album, [{ name: 'TYRANTS', score: 5 }, { name: 'My shot', score: 0 }, { name: 'My Shot', score: 74 }, { name: 'Stay Alive', score: 0 }]);
  assert.deepEqual([...scores], [['1', 5], ['3', 74]]);
});
test('the song Apple lists first scores highest', () => {
  const scores = scoreByPlace(songs('A', 'B', 'C'), ['Other', 'C', 'A (feat. X)', 'C']);
  assert.ok(scores.get('3') > scores.get('1'));
  assert.equal(scores.has('2'), false);
});
