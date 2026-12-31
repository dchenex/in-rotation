// Checks signing in to Spotify, finding albums there, and what each refusal means. Never touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpotify, returnAddress } from '../js/services/spotify.js';

const reply = (status, body) => ({ status, ok: status < 300, json: async () => { if (body === undefined) throw new Error('empty'); return body; } });
const PASS = { access: 'old', refresh: 'r1', until: 3600000 };
const address = text => new URL(text);

function setup(answer, { kept = PASS, place = address('https://in-rotation.onrender.com/') } = {}) {
  const asked = [], went = [];
  let value = kept;
  const saved = { get: () => value, set: next => { value = next; } };
  const api = createSpotify({ clientId: 'app', saved, place, go: url => went.push(url), now: () => 0,
    fetchFn: async (url, options) => { asked.push({ url, ...options }); return answer(url, options, asked.length); } });
  return { api, asked, went, saved };
}

test('Spotify is never sent the word localhost', () => {
  assert.equal(returnAddress(address('http://localhost:4173/')), 'http://127.0.0.1:4173/');
  assert.equal(returnAddress(address('https://in-rotation.onrender.com/')), 'https://in-rotation.onrender.com/');
});
test('signing in shows a scrambled secret first, and the real one after', async () => {
  const start = setup(() => assert.fail(), { kept: null });
  await start.api.connect();
  const out = address(start.went[0]).searchParams, { secret, state } = start.saved.get();
  assert.equal(out.get('code_challenge'), Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(secret))).toString('base64url'));
  assert.ok(secret.length >= 43 && !start.went[0].includes(secret));
  const { api, asked, saved } = setup(() => reply(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 }), { kept: { secret, state }, place: address(`https://in-rotation.onrender.com/?code=c&state=${state}`) });
  assert.equal(await api.finishConnecting(), 'connected');
  assert.deepEqual(Object.fromEntries(asked[0].body), { client_id: 'app', grant_type: 'authorization_code', code: 'c', redirect_uri: 'https://in-rotation.onrender.com/', code_verifier: secret });
  assert.deepEqual(saved.get(), { access: 'a', refresh: 'r', until: 3600000 });
});
test('an answer nobody asked for, or a no, never signs in', async () => {
  for (const query of ['code=c&state=wrong', 'error=access_denied&state=s']) {
    const { api, asked } = setup(() => assert.fail(), { kept: { secret: 'x', state: 's' }, place: address(`https://in-rotation.onrender.com/?${query}`) });
    assert.equal(await api.finishConnecting(), 'failed');
    assert.equal(asked.length, 0);
    assert.equal(api.connected(), false);
  }
});
test('coming back to 127.0.0.1 goes on to localhost, where the secret is', async () => {
  const { api, went } = setup(() => assert.fail(), { kept: null, place: address('http://127.0.0.1:4173/?code=c&state=s') });
  assert.equal(await api.finishConnecting(), 'moved');
  assert.deepEqual(went, ['http://localhost:4173/?code=c&state=s']);
});
test('an old pass is renewed once, even for two requests, and the new sign-in is kept', async () => {
  const { api, asked, saved } = setup(url => url.includes('token') ? reply(200, { access_token: 'new', refresh_token: 'r2', expires_in: 3600 }) : reply(200, { devices: [] }), { kept: { ...PASS, until: 0 } });
  await Promise.all([api.devices(), api.devices()]);
  assert.equal(asked.filter(one => one.url.includes('token')).length, 1);
  assert.equal(asked.at(-1).headers.authorization, 'Bearer new');
  assert.equal(saved.get().refresh, 'r2');
});
test('a sign-in that ran out is forgotten, but an outage keeps it', async () => {
  const over = setup(() => reply(400, { error: 'invalid_grant' }), { kept: { ...PASS, until: 0 } });
  await assert.rejects(over.api.devices(), { reason: 'off' });
  assert.equal(over.api.connected(), false);
  const down = setup(() => { throw new Error('offline'); }, { kept: { ...PASS, until: 0 } });
  await assert.rejects(down.api.devices(), { reason: 'down' });
  assert.equal(down.api.connected(), true);
});
test('each refusal has its own reason', async () => {
  for (const [status, reason] of [[403, 'refused'], [404, 'no-device'], [429, 'busy'], [500, 'down']]) {
    await assert.rejects(setup(() => reply(status, {})).api.play('pc', 'album:1', 'uri:a'), { reason });
  }
});
test('play names the album and the song', async () => {
  const { api, asked } = setup(() => reply(204));
  await api.play('pc', 'spotify:album:1', 'spotify:track:2');
  assert.equal(asked[0].url, 'https://api.spotify.com/v1/me/player/play?device_id=pc');
  assert.deepEqual(JSON.parse(asked[0].body), { context_uri: 'spotify:album:1', offset: { uri: 'spotify:track:2' }, position_ms: 0 });
});
test('nothing on gives null', async () => {
  assert.equal(await setup(() => reply(204)).api.nowPlaying(), null);
  assert.equal(await setup(() => reply(200, { is_playing: false, item: { uri: 'u' } })).api.nowPlaying(), null);
});

const songs = ['One', 'Two', 'Three'].map((name, i) => ({ id: String(i), name, seconds: 100, disc: 1, number: i + 1 }));
const copy = (id, name, artist, total = 3) => ({ id, uri: `spotify:album:${id}`, name, total_tracks: total, artists: [{ name: artist }] });
const track = (album, name, number, over = {}) => ({ uri: `${album}:${name}`, name, duration_ms: 100000, disc_number: 1, track_number: number, explicit: false, ...over });
const catalog = (albums, tracks) => setup(url => url.includes('/search') ? reply(200, { albums: { items: albums } }) : reply(200, { items: tracks[url.match(/albums\/(\w+)/)[1]], next: null }));
const wanted = { title: 'Brat', artistName: 'Charli xcx', explicit: true };

test('the copy with the most songs wins, then the explicit one, and others are not asked about', async () => {
  const all = (id, explicit) => songs.map((song, i) => track(id, song.name, i + 1, { explicit }));
  const { api, asked } = catalog([copy('z', 'Brat', 'Somebody'), copy('y', 'Crash', 'Charli xcx'), copy('a', 'BRAT', 'Charli XCX'), copy('b', 'Brat', 'Charli xcx'), null],
    { a: all('a', false), b: all('b', true) });
  const found = await api.findAlbum(wanted, songs);
  assert.equal(found.album, 'spotify:album:b');
  assert.deepEqual(found.uris, [['0', 'b:One'], ['1', 'b:Two'], ['2', 'b:Three']]);
  assert.equal(asked.length, 3);
  assert.equal(new URL(asked[0].url).searchParams.get('limit'), '10', 'Spotify allows no more');
});
test('a song that can’t be played where you are is left out', async () => {
  const { api } = catalog([copy('a', 'Brat', 'Charli xcx')], { a: [track('a', 'One', 1), track('a', 'Two', 2, { is_playable: false })] });
  assert.deepEqual((await api.findAlbum(wanted, songs)).uris, [['0', 'a:One']]);
});
test('an album Spotify does not have gives null', async () => {
  assert.equal(await catalog([copy('y', 'Crash', 'Charli xcx')], {}).api.findAlbum(wanted, songs), null);
});
