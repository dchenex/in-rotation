// Checks how Apple's answers are read, and that requests keep to Apple's limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApple, AppleError } from '../js/services/apple.js';

const saved = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const settle = async () => { for (let i = 0; i < 50; i++) await new Promise(setImmediate); };

// A clock that jumps forward whenever the code asks to wait, so no test really waits.
function setup(answer) {
  const clock = { t: 0 }, asked = [], starts = [], waits = [];
  const api = createApple({
    now: () => clock.t,
    sleep: async ms => { waits.push(ms); const until = clock.t + ms; await settle(); clock.t = Math.max(clock.t, until); },
    fetchFn: async url => { asked.push(url); starts.push(clock.t); return answer(new URL(url), asked.length); },
  });
  return { api, asked, starts, waits, clock };
}
const artist = (id, name = 'A', plays = 5) => ({ key: `k${id}`, name, plays, rank: 1, appleIds: [String(id)] });
const row = id => ({ wrapperType: 'artist', artistId: id });
const album = (id, date, over = {}) => ({ wrapperType: 'collection', collectionId: id, collectionName: `Album ${id}`, artistName: 'Somebody Else', releaseDate: `${date}T08:00:00Z`, artworkUrl100: '', ...over });

test('a release belongs to the artist row it follows', async () => {
  const { api } = setup(() => json({ results: [row(1), album(10, '2026-12-01', { artistName: 'B & A', artistId: 999 }), row(2), album(20, '2026-12-01')] }));
  const { releases: got } = await api.releasesFor([artist(1), artist(2)], '2026-10-01');
  assert.deepEqual(got.map(r => [r.id, r.artistKey]), [['10', 'k1'], ['20', 'k2']]);
});
test('real answers are read', async () => {
  const { api, asked } = setup(() => json(saved('apple-albums.json')));
  const { releases: got } = await api.releasesFor([artist(1171059232, 'Rex Orange County'), artist(1104179033, 'Dominic Fike')], '2026-10-01');
  assert.ok(got.some(r => r.title === 'Dream Fatigue' && r.artistKey === 'k1171059232' && r.date === '2026-11-06'));
  assert.ok(got.every(r => r.date >= '2026-10-01'));
  const q = new URL(asked[0]).searchParams;
  assert.deepEqual([q.get('id'), q.get('entity'), q.get('limit'), q.get('sort')], ['1171059232,1104179033', 'album', '10', 'recent']);
});
test('old releases are dropped, and a newer one after an old one is kept', async () => {
  const { api } = setup(() => json({ results: [row(1), album(1, '2021-01-01'), album(2, '2026-12-01'), album(3, '2026-10-01')] }));
  assert.deepEqual((await api.releasesFor([artist(1)], '2026-10-01')).releases.map(r => r.id), ['2', '3']);
});
for (const old of [0, 2])
  test(`a full answer with ${old} old rows is asked again alone for more`, async () => {
    const ten = Array.from({ length: 10 }, (_, i) => album(i + 1, i < old ? '2021-01-01' : '2026-12-01'));
    const { api, asked } = setup(url => json({ results: url.searchParams.get('limit') === '200' ? [row(1), ...ten, album(11, '2026-11-01')] : [row(1), ...ten, row(2), album(50, '2026-12-01')] }));
    const { releases: got } = await api.releasesFor([artist(1), artist(2)], '2026-10-01');
    assert.deepEqual([asked.length, new URL(asked[1]).searchParams.get('id')], [2, '1']);
    assert.ok(got.some(r => r.id === '11') && got.some(r => r.id === '50'));
    assert.equal(new Set(got.map(r => r.id)).size, got.length);
  });
test('a full answer that is mostly old is not asked again', async () => {
  const ten = Array.from({ length: 10 }, (_, i) => album(i + 1, i < 5 ? '2021-01-01' : '2026-12-01'));
  const { api, asked } = setup(() => json({ results: [row(1), ...ten] }));
  await api.releasesFor([artist(1)], '2026-10-01');
  assert.equal(asked.length, 1);
});
test('a follow-up that fails keeps what was found, and says who is incomplete', async () => {
  const ten = Array.from({ length: 10 }, (_, i) => album(i + 1, '2026-12-01'));
  const { api } = setup(url => url.searchParams.get('limit') === '200' ? json({}, 503) : json({ results: [row(1), ...ten, row(2), album(50, '2026-12-01')] }));
  const { releases, incomplete } = await api.releasesFor([artist(1), artist(2)], '2026-10-01');
  assert.deepEqual([releases.length, incomplete], [11, ['k1']]);
});
test('two artists sharing an Apple id both get its releases', async () => {
  const { api } = setup(() => json({ results: [row(1), album(1, '2026-12-01')] }));
  const { releases } = await api.releasesFor([{ ...artist(1), key: 'x' }, { ...artist(1), key: 'y' }], '2026-10-01');
  assert.deepEqual(releases.map(r => r.artistKey), ['x', 'y']);
});
test('recent requests are remembered across a reload', async () => {
  let kept = null; const starts = [], clock = { t: 100000 };
  const make = () => createApple({ now: () => clock.t, sleep: async ms => { await settle(); clock.t += ms; }, recent: { get: () => kept, set: v => { kept = v; } },
    fetchFn: async () => { starts.push(clock.t); return json({ results: [] }); } });
  for (let reload = 0; reload < 2; reload++) { const api = make(); await Promise.all(Array.from({ length: 15 }, () => api.findArtist('x'))); }
  assert.equal(starts.length, 30);
  starts.forEach((t, i) => { if (i >= 18) assert.ok(t - starts[i - 18] >= 60000); });
});
test('the check leaves room for an album you open', async () => {
  const { api, clock } = setup(() => json({ results: [] }));
  const all = Array.from({ length: 30 }, () => api.findArtist('x'));
  await settle(); await settle();
  const before = clock.t;
  await api.album('1');
  assert.equal(clock.t, before);
  await Promise.all(all);
});
test('songs are sorted by disc then number, with clips', async () => {
  const song = (id, disc, n, over = {}) => ({ wrapperType: 'track', kind: 'song', trackId: id, trackName: `S${id}`, artistId: 4, artistName: 'A', discNumber: disc, trackNumber: n, trackTimeMillis: 174499, previewUrl: 'https://p', ...over });
  const { api } = setup(() => json({ results: [album(7, '2026-12-01'), song(3, 2, 1), song(2, 1, 2, { previewUrl: undefined }), song(1, 1, 1), { wrapperType: 'track', kind: 'music-video', trackId: 9 }] }));
  const got = await api.album('7');
  assert.equal(got.release.id, '7');
  assert.equal(got.artistId, '4');
  assert.deepEqual(got.songs.map(s => s.id), ['1', '2', '3']);
  assert.deepEqual(got.songs[1], { id: '2', name: 'S2', artistName: 'A', number: 2, disc: 1, seconds: 174, previewUrl: null });
  const real = setup(() => json(saved('apple-songs.json')));
  const dream = await real.api.album('6806315557');
  assert.deepEqual([dream.songs.length, dream.songs[0].name], [12, 'Penelope']);
});
test('an artist’s songs are read by name, in Apple’s order', async () => {
  const { api, asked } = setup(() => json({ results: [row(5), { kind: 'song', trackName: 'Hit' }, { kind: 'music-video', trackName: 'Hit video' }, { kind: 'song', trackName: 'Deep cut' }] }));
  assert.deepEqual(await api.artistSongs('5'), ['Hit', 'Deep cut']);
  const q = new URL(asked[0]).searchParams;
  assert.deepEqual([q.get('id'), q.get('entity'), q.get('limit')], ['5', 'song', '200']);
});
test('an album Apple no longer has gives null', async () => {
  assert.equal(await setup(() => json({ resultCount: 0, results: [] })).api.album('1'), null);
});
test('findArtist needs an equal name', async () => {
  const { api } = setup(() => json({ results: [{ artistId: 1, artistName: 'Beyonce Tribute' }, { artistId: 2, artistName: 'BEYONCÉ' }] }));
  assert.equal(await api.findArtist('Beyonce'), '2');
  assert.equal(await api.findArtist('Bey'), null);
});
test('findAlbum needs both names equal', async () => {
  const { api } = setup(() => json({ results: [
    { collectionId: 1, artistName: 'Other', collectionName: 'Raven' }, { collectionId: 2, artistName: 'Kelela', collectionName: 'Raven (Remixes)' },
    { collectionId: 3, artistName: 'KELELA', collectionName: 'RAVEN - EP' }] }));
  assert.equal(await api.findAlbum('Kelela', 'Raven'), '3');
  assert.equal(await api.findAlbum('Kelela', 'Aquaphoria'), null);
});
test('findAlbum reads the artist’s own albums when it can, and only then searches', async () => {
  const { api, asked } = setup(url => json({ results: url.pathname === '/lookup' ? [row(5), album(1, '2025-01-01', { collectionName: 'Blush' }), album(2, '2025-01-01', { collectionName: 'BLUSH', collectionExplicitness: 'explicit' })] : [] }));
  assert.equal(await api.findAlbum('Kevin Abstract', 'Blush', ['5']), '2');
  assert.equal(asked.length, 1);
  assert.equal(await api.findAlbum('Kevin Abstract', 'Other', ['5']), null);
  assert.equal(asked.length, 3);
});
test('albumsById reads several at once', async () => {
  const { api, asked } = setup(() => json({ results: [album(1, '2024-01-01'), album(2, '2023-01-01')] }));
  assert.deepEqual((await api.albumsById(['1', '2'])).map(r => [r.id, r.artistKey]), [['1', null], ['2', null]]);
  assert.equal(new URL(asked[0]).searchParams.get('id'), '1,2');
  assert.deepEqual(await api.albumsById([]), []);
  assert.equal(asked.length, 1);
});
test('no more than 18 requests start in any minute', async () => {
  const { api, starts } = setup(() => json({ results: [] }));
  await Promise.all(Array.from({ length: 40 }, (_, i) => api.findArtist(`n${i}`)));
  assert.equal(starts.length, 40);
  starts.forEach((t, i) => { if (i >= 18) assert.ok(t - starts[i - 18] >= 60000, `request ${i}`); });
});
test('no more than 3 run at once, and an opened album goes ahead of the check', async () => {
  const open = [], order = [];
  const { api } = setup(url => { order.push(url.searchParams.get('id') ?? url.searchParams.get('term')); return new Promise(done => open.push(() => done(json({ results: [] })))); });
  const all = [1, 2, 3, 4, 5].map(i => api.releasesFor([artist(i)], '2026-10-01'));
  await settle();
  assert.equal(open.length, 3);
  all.push(api.album('99'));
  open[0]();
  await settle();
  assert.deepEqual(order, ['1', '2', '3', '99']);
  for (let i = 1; i < 6; i++) { open[i](); await settle(); }
  await Promise.all(all);
});
const failures = { 'status 403': () => json({}, 403), 'status 429': () => json({}, 429), 'a network failure': () => { throw new TypeError('offline'); }, 'an answer that is not JSON': () => new Response('slow down') };
for (const [name, fail] of Object.entries(failures)) {
  test(`${name} is tried again after 5 and 15 seconds, then given up`, async () => {
    const { api, asked, waits } = setup(fail);
    await assert.rejects(api.album('1'), AppleError);
    assert.deepEqual([asked.length, waits], [3, [5000, 15000]]);
  });
  test(`${name} once is recovered from`, async () => {
    const { api } = setup((url, n) => n === 1 ? fail() : json({ results: [album(1, '2024-01-01')] }));
    assert.equal((await api.album('1')).release.id, '1');
  });
}
test('an album search asks once, and gives the shelves what they need', async () => {
  const { api, asked } = setup(() => json({ results: [album(3, '2000-10-02', { collectionName: 'Kid A', artistName: 'Radiohead' }), album(4, '2000-10-02', { collectionName: 'Kid A', artistName: 'Radiohead' })] }));
  assert.deepEqual((await api.searchAlbums('kid a')).map(r => [r.title, r.artistName, r.date, r.artistKey]), [['Kid A', 'Radiohead', '2000-10-02', null]]);
  const q = new URL(asked[0]).searchParams;
  assert.deepEqual([q.get('term'), q.get('entity')], ['kid a', 'album']);
});
test('a refused album search fails at once, so another source can answer', async () => {
  const { api, asked } = setup(() => json({}, 403));
  await assert.rejects(api.searchAlbums('kid a'), AppleError);
  assert.equal(asked.length, 1);
});
test('findAlbum reads the lists of everyone with that name when the search misses an album', async () => {
  const { api, asked } = setup(url => json({ results: url.pathname === '/lookup' ? [row(5), album(1, '2020-01-01'), row(6), album(2, '2026-12-01', { collectionName: 'New One' })]
    : url.searchParams.get('entity') === 'musicArtist' ? [{ artistId: 5, artistName: 'Lloyd Banks' }, { artistId: 6, artistName: 'LLOYD BANKS' }, { artistId: 7, artistName: 'Other' }] : [] }));
  assert.equal(await api.findAlbum('Lloyd Banks', 'New One'), '2');
  assert.equal(new URL(asked[2]).searchParams.get('id'), '5,6');
});
test('findBarcode prefers the copy with the same title', async () => {
  const { api, asked } = setup(() => json({ results: [album(1, '1977-02-04', { collectionName: 'Rumours (Super Deluxe)' }), album(2, '1977-02-04', { collectionName: 'Rumours' })] }));
  assert.equal(await api.findBarcode('6034', 'Rumours'), '2');
  assert.equal(await api.findBarcode('6034', 'Other'), '1');
  assert.equal(new URL(asked[0]).searchParams.get('upc'), '6034');
  assert.equal(await setup(() => json({ results: [] })).api.findBarcode('1', 'X'), null);
});
// Holds every answer back until the test lets it go.
function held() {
  const open = new Map(), order = [];
  const made = setup(url => { const id = url.searchParams.get('id'); order.push(id); return new Promise(done => open.set(id, () => done(json({ results: [] })))); });
  return { ...made, order, let: async id => { open.get(id)(); await settle(); } };
}
test('slow answers to the check don’t hold up an album you open', async () => {
  const { api, order } = held();
  [1, 2, 3, 4].forEach(i => api.releasesFor([artist(i)], '2026-10-01'));
  await settle();
  api.album('99');
  await settle();
  assert.deepEqual(order, ['1', '2', '3', '99']);
});
test('the newest thing opened goes first, and albums you left are dropped', async () => {
  const { api, order, let: finish } = held();
  const dropped = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => api.album(id).catch(error => error));
  const covers = ['h', 'i'].map(id => api.albumsById([id]));
  await settle();
  assert.equal(order.length, 5);
  api.leaveAlbum();
  api.album('open');
  await finish('a');
  await finish('b');
  assert.deepEqual(order.slice(5), ['open', 'i'], 'covers are kept, albums f and g are not');
  assert.ok(await dropped[6] instanceof AppleError);
  await finish('c');
  await Promise.all([finish('h'), covers]);
});
test('an album you left isn’t asked for again after a failure', async () => {
  const { api, asked } = setup((url, n) => { if (n === 1) api.leaveAlbum(); return json({}, 503); });
  await assert.rejects(api.album('1'), AppleError);
  assert.equal(asked.length, 1);
});
test('says how long the limit still lasts', async () => {
  const { api, clock } = setup(() => json({ results: [] }));
  assert.equal(api.wait(), 0);
  await Promise.all(Array.from({ length: 18 }, (_, i) => api.album(String(i))));
  clock.t += 20000;
  assert.equal(api.wait(), 40000);
});
