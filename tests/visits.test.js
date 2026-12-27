// Checks what counts as a visit, what counts as new, and how releases are grouped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginVisit, recordFound, groupReleases } from '../js/rules/visits.js';

const HOUR = 3600000, T = 1_800_000_000_000, TODAY = '2026-12-26';
const rel = (id, over = {}) => ({ id, seenKey: id, title: id, date: '2026-12-01', type: 'album', special: false, plays: 1, ...over });
const album = rel('album');
const ids = list => list.map(r => r.id);

test('a visit lasts until six hours without use', () => {
  const first = beginVisit(null, T);
  assert.deepEqual(first, { id: 1, lastUsed: T, previousEnd: null });
  assert.equal(beginVisit(first, T + 5.9 * HOUR).id, 1);
  assert.deepEqual(beginVisit(first, T + 6 * HOUR), { id: 2, lastUsed: T + 6 * HOUR, previousEnd: T });
});
test('an album is new only in the visit that found it', () => {
  let found = recordFound({}, [album], 1, TODAY);
  found = recordFound(found, [album], 2, TODAY);
  assert.equal(found[album.seenKey].visit, 1);
});
test('an upcoming album becomes new again once it is out', () => {
  let found = recordFound({}, [{ ...album, date: '2026-12-30' }], 1, '2026-12-26');
  found = recordFound(found, [{ ...album, date: '2026-12-30' }], 2, '2026-12-30');
  assert.deepEqual(found[album.seenKey], { visit: 2, out: true, date: '2026-12-30' });
});
test('a release of the same name long after is new', () => {
  let found = recordFound({}, [album], 1, TODAY);
  found = recordFound(found, [{ ...album, date: '2026-12-20' }], 2, TODAY);
  assert.equal(found[album.seenKey].visit, 1);
  found = recordFound(found, [{ ...album, date: '2027-12-01' }, album], 3, '2027-12-02');
  assert.equal(found[album.seenKey].visit, 3);
});
test('recordFound returns a new object', () => {
  const before = {};
  assert.notEqual(recordFound(before, [album], 1, TODAY), before);
  assert.deepEqual(before, {});
});
const group = (releases, seen = {}, type = 'all') => {
  let found = recordFound({}, releases.filter(r => seen[r.id]), 1, TODAY);
  found = recordFound(found, releases, 2, TODAY);
  return groupReleases(releases, found, 2, TODAY, type);
};
test('future dates go to coming, soonest first, whatever their type', () => {
  const g = group([rel('later', { date: '2027-02-01', plays: 9 }), rel('soon', { date: '2026-12-27', type: 'single' }), rel('today', { date: TODAY })]);
  assert.deepEqual(ids(g.coming), ['soon', 'later']);
  assert.deepEqual(ids(g.fresh), ['today']);
});
test('other groups sort by date, newest first, then by plays on the same day', () => {
  const on = (id, date, plays, over) => rel(id, { date, plays, ...over });
  const g = group([on('old', '2026-11-01', 99), on('new', '2026-12-20', 1), on('newToo', '2026-12-20', 5), on('c', '2026-11-02', 9), on('d', '2026-11-03', 1),
    on('s1', '2026-11-01', 9, { type: 'single' }), on('s2', '2026-12-01', 1, { type: 'ep' }), on('r1', '2026-11-01', 9, { special: true }), on('r2', '2026-12-01', 1, { special: true })], { c: 1, d: 1 });
  assert.deepEqual([ids(g.fresh), ids(g.earlier), ids(g.singles.fresh), ids(g.special.items)], [['newToo', 'new', 'old'], ['d', 'c'], ['s2', 's1'], ['r2', 'r1']]);
});
test('groups follow the sort they are given, except coming ones', () => {
  const byName = (a, b) => a.id.localeCompare(b.id);
  const g = groupReleases([rel('b', { date: '2026-12-20' }), rel('a'), rel('d', { date: '2027-01-01' }), rel('c', { date: '2027-02-01' })], {}, 2, TODAY, 'all', byName);
  assert.deepEqual([ids(g.earlier), ids(g.coming)], [['a', 'b'], ['d', 'c']]);
});
test('EPs and singles go to their own shelves', () => {
  const g = group([rel('ep', { type: 'ep' }), rel('one', { type: 'single' })], { one: 1 });
  assert.deepEqual([ids(g.singles.fresh), ids(g.singles.earlier), g.fresh.length], [['ep'], ['one'], 0]);
});
test('a special release of any type goes only to special', () => {
  const g = group([rel('s', { special: true, type: 'single' }), rel('t', { special: true }), rel('u', { special: true, date: '2027-01-01' })], { t: 1 });
  assert.equal(g.special.items.length, 3);
  assert.equal(g.special.newCount, 2);
  assert.equal(g.fresh.length + g.earlier.length + g.coming.length + g.singles.fresh.length + g.singles.earlier.length, 0);
});
test('picking one type leaves the others out, on every shelf but special', () => {
  const g = group([rel('album'), rel('one', { type: 'single' }), rel('soon', { type: 'ep', date: '2027-01-01' }), rel('s', { special: true })], {}, 'single');
  assert.deepEqual([ids(g.fresh), g.coming.length, g.singles.fresh.length, g.special.items.length], [['one'], 0, 0, 1]);
});
test('picking singles or EPs puts them on the main shelves, old ones under earlier', () => {
  const g = group([rel('old', { type: 'single' }), rel('new', { type: 'single' })], { old: 1 }, 'single');
  assert.deepEqual([ids(g.fresh), ids(g.earlier), g.singles.earlier.length], [['new'], ['old'], 0]);
});
test('counts cover every type whatever is picked, with coming ones apart, but not special ones', () => {
  const g = group([rel('a'), rel('b', { type: 'single' }), rel('c', { type: 'single', date: '2027-01-01' }), rel('s', { special: true })], { a: 1 }, 'ep');
  assert.deepEqual(g.counts, { all: 2, album: 1, ep: 0, single: 1 });
  assert.deepEqual(g.comingCounts, { all: 1, album: 0, ep: 0, single: 1 });
  assert.equal(g.anyNew, true);
  assert.equal(group([rel('a')], { a: 1 }).anyNew, false);
});
