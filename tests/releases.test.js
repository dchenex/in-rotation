// Checks the release rules: types, reissues, duplicates, dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate, addDays, normalize } from '../js/rules/text.js';
import { bestMatches, releaseType, cleanTitle, isSpecial, toRelease, mergeDuplicates, windowStart, byMonth, byPlays, byPopularity, withoutHidden } from '../js/rules/releases.js';
import { monthName } from '../js/rules/text.js';

const make = (over = {}) => ({ id: '1', seenKey: 'x|y|album', artistKey: 'a', artistName: 'X', title: 'Y', date: '2026-12-01',
  type: 'album', special: false, trackCount: 10, genre: 'Pop', explicit: false, cover: '', appleUrl: '', copyright: '', plays: 1, rank: 1, ...over });
const artist = { key: '7', name: 'Rex Orange County', plays: 1470, rank: 26, appleIds: ['1'] };
const apple = { wrapperType: 'collection', collectionId: 55, artistName: 'Rex Orange County', collectionName: 'Dream Fatigue - EP',
  releaseDate: '2026-11-06T08:00:00Z', trackCount: 12, primaryGenreName: 'Alternative', collectionExplicitness: 'explicit',
  artworkUrl100: 'https://x/100x100bb.jpg', collectionViewUrl: 'https://music.apple.com/a', copyright: '(P) 2026' };

test('the local day decides the date', { skip: process.env.TZ !== 'America/Los_Angeles' && 'needs TZ=America/Los_Angeles' }, () => {
  assert.equal(localDate(new Date('2026-12-27T02:00:00Z')), '2026-12-26');
});
test('addDays crosses months, years and clock changes', () => {
  assert.equal(addDays('2026-12-26', 7), '2027-01-02');
  assert.equal(addDays('2026-03-09', -2), '2026-03-07');
});
test('normalize', () => {
  assert.equal(normalize('Beyoncé  & JAY-Z!'), 'beyonce and jay z');
  assert.equal(normalize('Don’t'), normalize("Don't"));
  assert.notEqual(normalize('米津玄師'), '');
  assert.notEqual(normalize('CHROMAKOPIA +'), normalize('CHROMAKOPIA'));
  assert.notEqual(normalize('÷'), normalize('×'));
});
test('type comes from the end of the name', () => {
  assert.equal(releaseType('Tom and Jerry - Single'), 'single');
  assert.equal(releaseType('Blue - EP'), 'ep');
  assert.equal(releaseType('Dream Fatigue'), 'album');
  assert.equal(cleanTitle('Tom and Jerry - Single'), 'Tom and Jerry');
});
for (const title of ['Stoney (10 Year Anniversary)', 'Christmas in the City (Deluxe)', 'Live From The Great Divide',
  'the eternal sunshine tour live', 'The Divine Feminine Live', 'ODYSSEY (Remixes)', 'Head Trip (DJ Mix)',
  'Abbey Road (Remastered)', 'Supercycle (Live)', 'Hits [Live at Wembley]'])
  test(`special: ${title}`, () => assert.equal(isSpecial(title), true));
for (const title of ['Dream Fatigue', 'Live Forever', 'Long Live', 'Alive', 'Olive', 'How to Live'])
  test(`not special: ${title}`, () => assert.equal(isSpecial(title), false));
test('clean and explicit copies merge, keeping explicit', () => {
  for (const flip of [false, true]) {
    const merged = mergeDuplicates([make({ id: '1', explicit: flip }), make({ id: '2', explicit: !flip })]);
    assert.deepEqual(merged.map(r => r.id), [flip ? '1' : '2']);
  }
});
test('one album listed twice, days apart, shows once with the date Apple listed first', () => {
  const pirouette = [make({ id: '6831824191', date: '2026-11-09', explicit: true }), make({ id: '6812861964', date: '2026-11-11', explicit: true })];
  for (const list of [pirouette, [...pirouette].reverse()]) assert.deepEqual(mergeDuplicates(list).map(r => [r.id, r.date]), [['6812861964', '2026-11-11']]);
  assert.equal(mergeDuplicates([make({ id: '1' }), make({ id: '2', date: '2026-12-31' })]).length, 1);
});
test('same title over 30 days apart, or of another type, stays separate', () => {
  assert.equal(mergeDuplicates([make({ id: '1' }), make({ id: '2', date: '2027-01-01' })]).length, 2);
  assert.equal(mergeDuplicates([make({ id: '1' }), make({ id: '2', seenKey: 'x|y|single' })]).length, 2);
});
test('one album under two artists goes to the one with more plays', () => {
  const merged = mergeDuplicates([make({ id: '1', artistKey: 'b', plays: 5 }), make({ id: '1', artistKey: 'a', plays: 90 })]);
  assert.deepEqual(merged.map(r => r.artistKey), ['a']);
});
test('the explicit copy still goes to the artist with more plays', () => {
  const [one, ...none] = mergeDuplicates([make({ id: '1', artistKey: 'a', plays: 90, rank: 2 }), make({ id: '2', artistKey: 'b', plays: 5, rank: 80, explicit: true })]);
  assert.deepEqual([one.id, one.artistKey, one.plays, one.rank, none.length], ['2', 'a', 90, 2, 0]);
});
test('hiding one artist keeps a joint album for the other', () => {
  const joint = mergeDuplicates([make({ artistKey: 'a', plays: 90, rank: 1 }), make({ artistKey: 'b', plays: 50, rank: 9 })]);
  const again = mergeDuplicates(JSON.parse(JSON.stringify(joint)));
  const [left] = withoutHidden(again, new Set(['a']));
  assert.deepEqual([left.artistKey, left.plays, left.rank], ['b', 50, 9]);
  assert.equal(withoutHidden(again, new Set(['a', 'b'])).length, 0);
  assert.equal(withoutHidden([make()], new Set(['z'])).length, 1);
});
test('the window is three calendar months, stretches to the last visit, and stops at a year', () => {
  assert.equal(windowStart('2026-12-26', null), '2026-10-01');
  assert.equal(windowStart('2026-12-26', '2026-12-20'), '2026-10-01');
  assert.equal(windowStart('2027-01-03', null), '2026-11-01');
  assert.equal(windowStart('2026-12-26', '2026-06-01'), '2026-06-01');
  assert.equal(windowStart('2026-12-26', '2024-01-01'), '2025-12-26');
});
test('Apple dates are not shifted', () => {
  assert.equal(toRelease({ ...apple, releaseDate: '2027-02-19T08:00:00Z' }, artist).date, '2027-02-19');
});
test('an Apple album becomes a release', () => {
  assert.deepEqual(toRelease(apple, artist), { id: '55', seenKey: 'rex orange county|dream fatigue|ep', artistKey: '7',
    artistName: 'Rex Orange County', title: 'Dream Fatigue', date: '2026-11-06', type: 'ep', special: false, trackCount: 12,
    genre: 'Alternative', explicit: true, cover: 'https://x/600x600bb.jpg', appleUrl: 'https://music.apple.com/a',
    copyright: '(P) 2026', plays: 1470, rank: 26 });
  const nobody = toRelease(apple, null);
  assert.deepEqual([nobody.artistKey, nobody.plays, nobody.rank], [null, 0, null]);
});
test('byPlays puts the most played first, then the newest', () => {
  const list = [make({ id: 'a', plays: 1 }), make({ id: 'b', plays: 9, date: '2026-01-01' }), make({ id: 'c', plays: 9 })];
  assert.deepEqual(list.sort(byPlays).map(r => r.id), ['c', 'b', 'a']);
});
test('byPopularity puts the best known artists first, then the newest', () => {
  const sort = byPopularity([{ key: 'big', popularity: 90 }, { key: 'small', popularity: 20 }, { key: 'old copy' }]);
  const list = [make({ id: 'a', artistKey: 'small', plays: 999 }), make({ id: 'b', artistKey: 'big', date: '2026-01-01' }), make({ id: 'c', artistKey: 'big' }), make({ id: 'd', artistKey: 'old copy' })];
  assert.deepEqual(list.sort(sort).map(r => r.id), ['c', 'b', 'a', 'd']);
});
test('byPopularity goes by the best known of a joint release’s artists', () => {
  const [joint] = mergeDuplicates([make({ id: 'j', artistKey: 'small', plays: 90 }), make({ id: 'j', artistKey: 'big', plays: 5 })]);
  const list = [make({ id: 'm', artistKey: 'middle' }), joint];
  assert.deepEqual(list.sort(byPopularity([{ key: 'big', popularity: 90 }, { key: 'middle', popularity: 50 }, { key: 'small', popularity: 20 }])).map(r => r.id), ['j', 'm']);
});
test('byPopularity puts albums on the charts first, in chart order, whichever copy the chart has', () => {
  const chart = [make({ id: 'x', seenKey: 'second' }), make({ id: 'f' })];
  const list = [make({ id: 'a', seenKey: 'a', artistKey: 'big' }), make({ id: 'f', seenKey: 'first' }), make({ id: 's', seenKey: 'second' })];
  assert.deepEqual(list.sort(byPopularity([{ key: 'big', popularity: 90 }], chart)).map(r => r.id), ['s', 'f', 'a']);
});
test('byMonth keeps the order inside each month, newest month first or soonest first', () => {
  const list = [make({ id: 'a', date: '2026-12-01' }), make({ id: 'b', date: '2027-01-09' }), make({ id: 'c', date: '2026-12-30' })];
  const show = months => months.map(one => [one.month, one.releases.map(r => r.id).join('')]);
  assert.deepEqual(show(byMonth(list)), [['2027-01', 'b'], ['2026-12', 'ac']]);
  assert.deepEqual(show(byMonth(list, true)), [['2026-12', 'ac'], ['2027-01', 'b']]);
});
test('monthName writes a month in full', () => assert.equal(monthName('2026-12'), 'December 2026'));
test('search results holding every word come first', () => {
  const list = [['Lloyd Banks', 'H.F.M. 2'], ['Beyoncé', 'Lemonade'], ['Lloyd Banks', 'Money In The Bank, Pt. 6']].map(([artistName, title]) => ({ artistName, title }));
  const got = bestMatches('money bank  pt. 6', list);
  assert.deepEqual([got.releases[0].title, got.releases.length, got.exact], ['Money In The Bank, Pt. 6', 3, 1]);
  assert.equal(bestMatches('beyonce', list).releases[0].title, 'Lemonade');
  assert.equal(bestMatches('radiohed', list).exact, 0);
});
