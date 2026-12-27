// Checks playing through your Spotify app: which device, one song at a time, and keeping up with what's on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, pickDevice } from '../js/services/player.js';

const PC = { id: 'pc', name: 'PC', type: 'computer', active: false, private: false };
const TV = { id: 'tv', name: 'TV', type: 'tv', active: false, private: false };
const songs = ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase() }));
const record = { album: 'album:1', songs, uris: new Map([['a', 'uri:a'], ['b', 'uri:b']]) };
const settle = () => new Promise(done => setImmediate(() => setImmediate(done)));

function setup(over = {}) {
  let time = 0, tick = null;
  const told = [], said = [];
  const world = { on: null };
  const spotify = {
    devices: async () => [TV, PC],
    play: async (device, album, uri) => { told.push(`play ${device} ${album} ${uri}`); world.on = { uri, name: '' }; },
    pause: async device => { told.push(`pause ${device}`); world.on = null; },
    nowPlaying: async () => world.on, ...over,
  };
  const player = createPlayer({ spotify, now: () => time, later: fn => { tick = fn; return 1; }, cancel: () => { tick = null; } });
  player.onChange(news => said.push(news));
  return { player, told, said, world, last: () => said.at(-1), watching: () => Boolean(tick),
    async pass() { time += 5000; const run = tick; tick = null; await run?.(); await settle(); } };
}

test('it plays where Spotify is on, or this kind of device, and never picks a TV', () => {
  assert.equal(pickDevice([PC, { ...TV, active: true }], false).id, 'tv');
  assert.equal(pickDevice([TV, PC], false).id, 'pc');
  assert.equal(pickDevice([TV, PC, { ...PC, id: 'phone', type: 'smartphone' }], true).id, 'phone');
  assert.equal(pickDevice([TV], false), null);
});
test('play, then the same song again to stop', async () => {
  const { player, told, last } = setup();
  await player.toggle(songs[0], record);
  assert.deepEqual(last(), { songId: 'a', device: 'PC', secret: false, problem: null });
  player.toggle(songs[0], record); await settle();
  assert.deepEqual(told, ['play pc album:1 uri:a', 'pause pc']);
  assert.equal(last().songId, null);
});
test('two quick presses leave only the second playing', async () => {
  const { player, told, last } = setup();
  player.toggle(songs[0], record);
  await player.toggle(songs[1], record);
  assert.deepEqual(told, ['play pc album:1 uri:b']);
  assert.equal(last().songId, 'b');
});
test('stopping while a play is on its way pauses after it, not before', async () => {
  let arrive;
  const { player, told, last } = setup({ play: () => new Promise(done => { arrive = () => { told.push('played'); done(); }; }) });
  player.toggle(songs[0], record); await settle();
  player.stop(); await settle();
  assert.deepEqual(told, []);
  arrive(); await settle();
  assert.deepEqual(told, ['played', 'pause pc']);
  assert.equal(last().songId, null);
});
test('stopping before anything was sent leaves Spotify alone', async () => {
  const { player, told } = setup();
  player.toggle(songs[0], record); player.stop(); await settle();
  assert.deepEqual(told, []);
});
test('no open Spotify, or a refusal, is said out loud', async () => {
  const none = setup({ devices: async () => [TV] });
  await none.player.toggle(songs[0], record);
  assert.deepEqual([none.last().songId, none.last().problem], [null, 'no-device']);
  const refused = setup({ play: async () => { throw Object.assign(new Error(), { reason: 'refused' }); } });
  await refused.player.toggle(songs[0], record);
  assert.deepEqual([refused.last().songId, refused.last().problem], [null, 'refused']);
});
test('it follows Spotify to the next song, and stops when something else is on', async () => {
  const { player, world, last, pass, watching } = setup();
  await player.toggle(songs[0], record);
  world.on = { uri: 'other:b', name: 'B' }; // Spotify can swap in another copy of a song, with its own address
  await pass(); assert.equal(last().songId, 'a', 'too soon to believe it');
  await pass(); assert.equal(last().songId, 'b');
  world.on = { uri: 'uri:z', name: 'Z' };
  await pass(); await pass();
  assert.equal(last().songId, null);
  assert.equal(watching(), false);
});
test('one missed answer does not stop the record', async () => {
  let fail = false;
  const { player, last, pass, watching } = setup({ nowPlaying: async () => { if (fail) throw new Error('down'); return { uri: 'uri:a', name: 'A' }; } });
  await player.toggle(songs[0], record);
  fail = true; await pass(); await pass();
  assert.equal(last().songId, 'a');
  assert.equal(watching(), true);
});
test('a song Spotify does not have is ignored', async () => {
  const { player, said } = setup();
  await player.toggle(songs[2], record);
  assert.deepEqual(said, []);
});
