// Checks how Apple's charts are read, merged and split into shelves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GENRES, chartShelves, mergeCharts } from '../js/rules/charts.js';
import { createApple } from '../js/services/apple.js';

const saved = JSON.parse(readFileSync(new URL('./fixtures/chart-hiphop.json', import.meta.url)));
const TODAY = '2026-12-26';
const read = async (body, genre = 18) => { let asked; const api = createApple({ fetchFn: async url => { asked = url; return new Response(JSON.stringify(body)); } }); return { list: await api.chart(genre), asked }; };
const rel = (id, over = {}) => ({ id, title: `T${id}`, artistName: `Artist ${id}`, seenKey: id, date: '2026-12-01', type: 'album', special: false, explicit: false, artistKey: null, plays: 0, rank: null, ...over });
const merge = (overall, genres = {}, artists = []) => mergeCharts({ overall, genres: new Map(Object.entries(genres).map(([k, v]) => [Number(k), v])) }, TODAY, artists);
const ids = list => list.map(r => r.id);

test('a chart entry becomes a release', async () => {
  const { list, asked } = await read(saved);
  const { id, title, artistName, date, trackCount, cover, genre, type, appleUrl, copyright, artistKey } = list[0];
  assert.deepEqual({ id, title, artistName, date, trackCount, genre, type, artistKey }, { id: '6849331106', title: 'Money In The Bank, Pt. 6', artistName: 'Lloyd Banks', date: '2026-12-18', trackCount: 17, genre: 'Hip-Hop/Rap', type: 'album', artistKey: null });
  assert.match(cover, /\/600x600bb\.png$/);
  assert.match(appleUrl, /^https:\/\/music\.apple\.com\/us\/album\/.*6849331106/);
  assert.match(copyright, /Money By Any Means/);
  assert.equal(asked, 'https://itunes.apple.com/us/rss/topalbums/limit=200/genre=18/explicit=true/json');
});
test('one entry, no entries, and the overall chart', async () => {
  assert.equal((await read({ feed: { entry: saved.feed.entry[0] } })).list.length, 1);
  assert.deepEqual((await read({ feed: {} })).list, []);
  assert.equal((await read({ feed: {} }, null)).asked, 'https://itunes.apple.com/us/rss/topalbums/limit=200/explicit=true/json');
});
test('a chart that fails is tried again, then given up', async () => {
  let n = 0;
  const api = createApple({ sleep: async () => {}, fetchFn: async () => { n++; return new Response('busy', { status: 503 }); } });
  await assert.rejects(api.chart(18));
  assert.equal(n, 3);
});
test('fifteen genres', () => { assert.equal(GENRES.length, 15); assert.equal(new Set(GENRES.map(g => g.id)).size, 15); });
test('the overall order first, then the best genre place, newer date, title', () => {
  const list = merge([rel('o1'), rel('o2')], { 14: [rel('o2'), rel('a'), rel('x', { title: 'B' })], 18: [rel('c'), rel('b', { date: '2026-12-20' }), rel('y', { title: 'A' }), rel('c')] });
  assert.deepEqual(ids(list), ['o1', 'o2', 'c', 'b', 'a', 'y', 'x']);
});
test('old, future, short and reissued ones are left out', () => {
  assert.deepEqual(ids(merge([rel('old', { date: '2026-09-26' }), rel('edge', { date: '2026-09-27' }), rel('future', { date: '2026-12-27' }), rel('today', { date: TODAY }),
    rel('ep', { type: 'ep' }), rel('single', { type: 'single' }), rel('live', { special: true })])), ['edge', 'today']);
});
test('your own artists carry their plays, matched by name', () => {
  const [a, b] = merge([rel('1', { artistName: 'BEYONCÉ' }), rel('2')], {}, [{ key: '9', name: 'Beyoncé', plays: 50, rank: 3 }, { key: '10', name: 'beyonce', plays: 1, rank: 900 }]);
  assert.deepEqual([a.artistKey, a.plays, a.rank, b.artistKey], ['9', 50, 3, null]);
});
test('clean and explicit copies count once, explicit kept', () => {
  assert.deepEqual(ids(merge([rel('clean', { seenKey: 's' }), rel('dirty', { seenKey: 's', explicit: true })])), ['dirty']);
});
test('no album is on two shelves', () => {
  const list = [rel('w', { date: '2026-12-20' }), rel('old', { date: '2026-12-19' }), ...Array.from({ length: 12 }, (_, i) => rel(`p${i}`))];
  const { week, popular, more } = chartShelves(list, TODAY);
  assert.deepEqual([ids(week), popular.length, popular[0].id, ids(more)], [['w'], 10, 'old', ['p9', 'p10', 'p11']]);
});
test('every shelf is newest first, and the ten most popular are still the ones on their shelf', () => {
  const list = [rel('w1', { date: '2026-12-21' }), rel('w2', { date: '2026-12-25' }),
    ...Array.from({ length: 12 }, (_, i) => rel(`p${i}`, { date: `2026-11-${10 + i}` }))];
  const { week, popular, more } = chartShelves(list, TODAY);
  assert.deepEqual([ids(week), ids(popular), ids(more)], [['w2', 'w1'], ['p9', 'p8', 'p7', 'p6', 'p5', 'p4', 'p3', 'p2', 'p1', 'p0'], ['p11', 'p10']]);
});
