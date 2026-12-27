// Checks how stats.fm answers are read, using saved real answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStatsfm } from '../js/services/statsfm.js';

const saved = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const serve = answer => { const asked = []; return { asked, api: createStatsfm({ fetchFn: async url => { asked.push(url); return answer(url); } }) }; };
const publicUser = { item: { privacySettings: { profile: true, topArtists: true } } };

test('artists are read, and a short page stops the paging', async () => {
  const { api, asked } = serve(() => json(saved('statsfm-artists.json')));
  const artists = await api.topArtists('dan');
  assert.deepEqual(artists[0], { key: '23626', name: 'John Mayer', plays: 4834, rank: 1, popularity: artists[0].popularity, appleIds: ['79888910', '472054'] });
  assert.equal(artists.length, 10);
  const { api: two } = serve(() => json({ items: [{ position: 1, streams: 2, artist: { id: 1, name: 'A', spotifyPopularity: 88 } }, { position: 2, streams: 1, artist: { id: 2, name: 'B' } }] }));
  assert.deepEqual((await two.topArtists('dan')).map(a => a.popularity), [88, 0]);
  assert.equal(asked.length, 1);
});
test('a full page asks for the next, up to 1,000 artists', async () => {
  const item = n => ({ position: n, streams: 1, artist: { id: n, name: `a${n}` } });
  const { api, asked } = serve(url => {
    const from = Number(new URL(url).searchParams.get('offset'));
    return json({ items: Array.from({ length: 500 }, (_, i) => item(from + i + 1)) });
  });
  const artists = await api.topArtists('dan');
  assert.deepEqual([artists.length, artists.at(-1).rank, asked.length], [1000, 1000, 2]);
});
test('missing Apple ids give an empty list', async () => {
  const { api } = serve(() => json({ items: [{ position: 1, streams: 2, artist: { id: 1, name: 'A' } }, { position: 2, streams: 1, artist: { id: 2, name: 'B', externalIds: { spotify: ['x'] } } }] }));
  assert.deepEqual((await api.topArtists('dan')).map(a => a.appleIds), [[], []]);
});
test('albums are read, with dates in UTC', async () => {
  const { api } = serve(() => json({ items: [{ position: 1, streams: 7, album: { id: 5, name: 'Blonde', image: 'https://i/x.jpg', totalTracks: 17, releaseDate: 1471651200000, artists: [{ name: 'Frank Ocean' }, { name: 'B' }], externalIds: { appleMusic: ['9'] } } }] }));
  assert.deepEqual(await api.topAlbums('dan'), [{ id: '5', title: 'Blonde', artistName: 'Frank Ocean', plays: 7, date: '2016-08-20', cover: 'https://i/x.jpg', appleIds: ['9'], trackCount: 17 }]);
  const real = serve(() => json(saved('statsfm-albums.json')));
  assert.equal((await real.api.topAlbums('dan'))[0].artistName, 'Lin-Manuel Miranda');
});
test('checkUser accepts a public profile and encodes the name', async () => {
  const { api, asked } = serve(() => json(publicUser));
  await api.checkUser('a/b c');
  assert.ok(asked[0].endsWith('/users/a%2Fb%20c'));
});
const reason = async (answer, call = 'checkUser') => { try { await serve(answer).api[call]('dan'); } catch (e) { return e.reason; } };
test('an unknown name', async () => assert.equal(await reason(() => json({}, 404)), 'not-found'));
test('a private profile or artist list', async () => {
  assert.equal(await reason(() => json({ item: { privacySettings: { profile: false, topArtists: true } } })), 'private');
  assert.equal(await reason(() => json({ item: { privacySettings: { profile: true, topArtists: false } } })), 'private');
});
test('errors, network failures and odd answers mean down', async () => {
  for (const call of ['checkUser', 'topArtists', 'topAlbums']) {
    assert.equal(await reason(() => json({}, 500), call), 'down');
    assert.equal(await reason(() => { throw new TypeError('offline'); }, call), 'down');
    assert.equal(await reason(() => new Response('<html>'), call), 'down');
    assert.equal(await reason(() => json({}), call), 'down');
  }
});
const found = (id, name, artist, apple = []) => ({ id, name, artists: [{ name: artist }], externalIds: { appleMusic: apple } });
const popular = (albums, tracks = [{ name: 'X', spotifyPopularity: 60 }]) => serve(url => json(url.includes('/search') ? { items: { albums } } : { items: tracks }));
const record = { id: '77', title: 'BRAT', artistName: 'Charli xcx' };
test('song popularity comes from the album with the same Apple id', async () => {
  const { api, asked } = popular([found(1, 'Brat', 'Charli XCX'), found(2, 'Other name', 'Someone', ['77'])]);
  assert.deepEqual(await api.songPopularity(record), [{ name: 'X', score: 60 }]);
  assert.ok(asked[0].includes('/search?query=BRAT&type=album'));
  assert.ok(asked[1].endsWith('/albums/2/tracks'));
});
test('without the id, the title and artist must both match', async () => {
  const { api, asked } = popular([found(1, 'Brat', 'MoxiFloxi'), found(2, 'brat', 'CHARLI XCX')]);
  await api.songPopularity(record);
  assert.ok(asked[1].endsWith('/albums/2/tracks'));
  assert.deepEqual(await popular([found(1, 'Brat', 'MoxiFloxi')]).api.songPopularity(record), []);
});
test('an odd or failed popularity answer means down', async () => {
  await assert.rejects(serve(() => json({}, 500)).api.songPopularity(record), { reason: 'down' });
  await assert.rejects(serve(() => json({})).api.songPopularity(record), { reason: 'down' });
});
