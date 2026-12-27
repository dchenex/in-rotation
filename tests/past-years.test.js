// Checks the rules behind Best of past years.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myRanking, playedToRelease, playsFor, yearsOffered } from '../js/rules/past-years.js';

const played = (title, plays, over = {}) => ({ id: title, title, artistName: 'A', plays, date: '2024-05-01', cover: 'c', appleIds: ['7'], trackCount: 9, ...over });
test('years run from last year back to 2015', () => {
  const years = yearsOffered('2026-12-26');
  assert.deepEqual([years[0], years.at(-1), years.length], [2025, 2015, 11]);
});
test('only that year, copies added up, most played first, ten at most', () => {
  const list = myRanking([played('Blonde', 5), played('BLONDE', 6, { id: 'copy' }), played('Other', 10), played('Old', 99, { date: '2023-12-31' }), ...Array.from({ length: 12 }, (_, i) => played(`t${i}`, 1))], 2024);
  assert.deepEqual(list.slice(0, 2).map(a => [a.title, a.plays]), [['BLONDE', 11], ['Other', 10]]);
  assert.equal(list.length, 10);
});
test('plays for an album by name', () => {
  const albums = [played('Raven', 5), played('RAVEN', 2)];
  assert.equal(playsFor(albums, 'a', 'Raven'), 7);
  assert.equal(playsFor(albums, 'B', 'Raven'), 0);
  assert.equal(playsFor(albums, 'A & The Others', 'Raven'), 7);
  assert.equal(playsFor(albums, 'Ab', 'Raven'), 0);
});
test('a played album can go on the turntable', () => {
  const r = playedToRelease(played('Raven', 5));
  assert.deepEqual([r.id, r.title, r.artistName, r.artistKey, r.trackCount, r.cover, r.date], ['7', 'Raven', 'A', null, 9, 'c', '2024-05-01']);
  assert.equal(playedToRelease(played('Raven', 5, { appleIds: [] })).id, 'statsfm-Raven');
});
