// Checks how an album's songs popularity is worked out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canCompare, favorites, matchTracks, scoreByName, scoreByPlace } from '../js/rules/songs.js';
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
test('a song spelled differently matches by its place, only if it is as long', () => {
  const album = [{ id: '1', name: 'Same', seconds: 100 }, { id: '2', name: 'Pt. 2', seconds: 200 }, { id: '3', name: 'Other', seconds: 50 }];
  const counted = [{ name: 'Same', score: 5, seconds: 100 }, { name: 'Part Two', score: 6, seconds: 202 }, { name: 'Else', score: 7, seconds: 90 }];
  assert.deepEqual([...scoreByName(album, counted)], [['1', 5], ['2', 6]]);
  assert.deepEqual([...scoreByName(album, counted.slice(0, 2))], [['1', 5]]);
});
test('the song Apple lists first scores highest', () => {
  const scores = scoreByPlace(songs('A', 'B', 'C'), ['Other', 'C', 'A (feat. X)', 'C']);
  assert.ok(scores.get('3') > scores.get('1'));
  assert.equal(scores.has('2'), false);
});
test('songs match Spotify’s by name and place, then name, then place and length', () => {
  const song = (id, name, number, seconds = 100) => ({ id, name, number, disc: 1, seconds });
  const track = (uri, name, number, seconds = 100) => ({ uri, name, number, disc: 1, seconds });
  assert.deepEqual(matchTracks(
    [song('1', 'Skit', 1), song('2', 'Hit (feat. B)', 2), song('3', 'Skit', 3), song('4', '愛', 4), song('5', 'Gone', 5)],
    [track('c', 'Skit', 3), track('b', 'HIT', 4, 200), track('a', 'Skit', 1), track('d', 'Love', 4, 102), track('e', 'Other', 5, 300)]),
  [['1', 'a'], ['2', 'b'], ['3', 'c'], ['4', 'd']]);
});
