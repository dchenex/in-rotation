// Checks how Deezer's answers are read: song popularity, and the spare album search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeezer, DeezerError } from '../js/services/deezer.js';

const found = (id, title, artist, tracks = 2) => ({ id, title, nb_tracks: tracks, record_type: 'album', artist: { name: artist }, cover_xl: `https://cdn/${id}.jpg`, explicit_lyrics: false });
const track = (title, rank, duration = 100) => ({ title, rank, duration });
const serve = (albums, tracks = {}) => {
  const asked = [];
  const api = createDeezer({ ask: async path => { asked.push(path); return { data: path.startsWith('search') ? albums : tracks[path.match(/album\/(\d+)/)[1]] }; } });
  return { api, asked };
};
const record = { title: 'BRAT', artistName: 'Charli xcx' };

test('a rank out of a million becomes a score out of 100', async () => {
  const { api, asked } = serve([found(1, 'Brat', 'Someone Else'), found(2, 'brat', 'Charli XCX')], { 2: [track('360', 812345, 133), track('Rewind', 1200, 168)] });
  assert.deepEqual(await api.songPopularity(record), [{ name: '360', score: 81, seconds: 133 }, { name: 'Rewind', score: 1, seconds: 168 }]);
  assert.equal(asked[0], 'search/album?q=Charli+xcx+BRAT&limit=25');
  assert.equal(asked[1], 'album/2/tracks?limit=300');
  assert.equal(asked.length, 2);
});
test('with several copies of an album, the one people play counts', async () => {
  const { api } = serve([found(1, 'Brat', 'Charli xcx'), found(2, 'Brat', 'Charli xcx')], { 1: [track('360', 200000)], 2: [track('360', 900000)] });
  assert.equal((await api.songPopularity(record))[0].score, 90);
});
test('a joint artist matches when Deezer names only one of them', async () => {
  const { api } = serve([found(1, 'Drummer Boy', 'for KING & COUNTRY')], { 1: [track('A', 500000), track('B', 400000)] });
  assert.equal((await api.songPopularity({ title: 'Drummer Boy', artistName: 'for KING & COUNTRY & Angel' })).length, 2);
});
test('the number Deezer gives songs it has not counted yet is no score', async () => {
  const { api } = serve([found(1, 'Brat', 'Charli xcx')], { 1: [track('A', 100000), track('B', 100000)] });
  assert.deepEqual((await api.songPopularity(record)).map(one => one.score), [0, 0]);
});
test('an album Deezer does not have gives an empty list', async () => {
  assert.deepEqual(await serve([]).api.songPopularity(record), []);
});
test('an error or an odd answer means it did not load', async () => {
  for (const answer of [{ error: { code: 4 } }, {}, null]) await assert.rejects(createDeezer({ ask: async () => answer }).songPopularity(record), DeezerError);
});
test('album search gives releases the shelves can show, with ids that aren’t Apple’s', async () => {
  const { api, asked } = serve([{ ...found(5, 'Kid A', 'Radiohead', 10) }, { ...found(6, 'Creep', 'Radiohead'), record_type: 'single' }]);
  const [first, second] = await api.searchAlbums('kid a');
  assert.deepEqual([first.id, first.title, first.artistName, first.type, first.trackCount, first.cover, first.date], ['deezer-5', 'Kid A', 'Radiohead', 'album', 10, 'https://cdn/5.jpg', '']);
  assert.equal(second.type, 'single');
  assert.equal(asked[0], 'search/album?q=kid+a&limit=50');
});
test('an album’s barcode is asked for by Deezer’s own id', async () => {
  const asked = [];
  const api = createDeezer({ ask: async path => { asked.push(path); return { upc: '6034' }; } });
  assert.deepEqual([await api.barcode('deezer-5'), asked[0]], ['6034', 'album/5?']);
});
