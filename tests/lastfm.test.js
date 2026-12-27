// Checks how song listener counts are read from Last.fm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLastfm } from '../js/services/lastfm.js';

const song = (id, name = id) => ({ id, name, artistName: 'A' });
const counted = n => new Response(JSON.stringify({ track: { listeners: String(n) } }));
const failed = error => new Response(JSON.stringify({ error, message: '' }), { status: error === 10 ? 403 : 200 });
const memory = () => { const m = new Map(); return { get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
function setup(answer, cache = memory()) {
  const asked = [];
  return { asked, cache, api: createLastfm({ cache, fetchFn: async url => { const q = new URL(url).searchParams; asked.push(q); return answer(q, asked.length); } }) };
}
test('counts are numbers, and guests are left out of the name', async () => {
  const { api, asked } = setup(() => counted(1234));
  const got = await api.listeners([song('1', 'Tyrants (feat. Omar Apollo) [Live]'), song('2', 'So [feat. B]')], 'KEY');
  assert.deepEqual([...got], [['1', 1234], ['2', 1234]]);
  assert.deepEqual(asked.map(q => q.get('track')), ['Tyrants [Live]', 'So']);
  assert.deepEqual(['method', 'artist', 'api_key', 'autocorrect', 'format'].map(k => asked[0].get(k)), ['track.getInfo', 'A', 'KEY', '1', 'json']);
});
test('five at a time', async () => {
  let now = 0, most = 0;
  const { api } = setup(async () => { most = Math.max(most, ++now); await new Promise(setImmediate); now--; return counted(1); });
  await api.listeners(Array.from({ length: 12 }, (_, i) => song(String(i))), 'K');
  assert.equal(most, 5);
});
test('a song Last.fm does not know is left out', async () => {
  const { api } = setup(q => q.get('track') === 'x' ? failed(6) : counted(5));
  assert.deepEqual([...await api.listeners([song('x'), song('y')], 'K')], [['y', 5]]);
  assert.equal((await setup(() => failed(6)).api.listeners([song('x')], 'K')).size, 0);
});
test('a wrong key says so', async () => {
  await assert.rejects(setup(() => failed(10)).api.listeners([song('x')], 'K'), { reason: 'bad-key' });
});
test('every request failing means down, some failing does not', async () => {
  await assert.rejects(setup(() => { throw new TypeError('offline'); }).api.listeners([song('x'), song('y')], 'K'), { reason: 'down' });
  await assert.rejects(setup(() => failed(29)).api.listeners([song('x')], 'K'), { reason: 'down' });
  assert.deepEqual([...await setup(q => q.get('track') === 'x' ? new Response('?') : counted(5)).api.listeners([song('x'), song('y')], 'K')], [['y', 5]]);
});
test('saved counts are used again, without the key being saved', async () => {
  const saved = new Map();
  const cache = { get: k => saved.get(k) ?? null, set: (k, v) => saved.set(k, v) };
  const { api, asked } = setup(q => q.get('track') === 'x' ? failed(6) : counted(5), cache);
  await api.listeners([song('x'), song('y')], 'SECRET');
  assert.deepEqual([...await api.listeners([song('x'), song('y')], 'SECRET')], [['y', 5]]);
  assert.equal(asked.length, 2);
  assert.ok(!JSON.stringify([...saved]).includes('SECRET'));
});
