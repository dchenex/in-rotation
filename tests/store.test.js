// Checks saving in the browser, including when saving is full, blocked or damaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../js/services/store.js';

const fake = (limit = Infinity) => {
  const map = new Map();
  return { map, get length() { return map.size; }, key: i => [...map.keys()][i] ?? null, getItem: k => map.get(k) ?? null,
    removeItem: k => map.delete(k),
    setItem(k, v) {
      const size = [...map].reduce((n, [a, b]) => n + (a === k ? 0 : b.length), v.length);
      if (size > limit) throw new Error('QuotaExceededError');
      map.set(k, String(v));
    } };
};
test('settings survive', () => {
  const s = fake();
  const one = createStore(s);
  assert.deepEqual(one.settings, { username: '', lastfmKey: '', show: { album: true, ep: true, single: true } });
  one.saveSettings({ username: 'dan', show: { ...one.settings.show, ep: false } });
  const two = createStore(s);
  assert.equal(two.settings.username, 'dan');
  assert.deepEqual(two.settings.show, { album: true, ep: false, single: true });
  assert.ok([...s.map.keys()].every(k => k.startsWith('in-rotation:')));
});
test('people never share data, and case is ignored', () => {
  const store = createStore(fake());
  store.person('Dan').set('hidden', ['1']);
  assert.deepEqual(store.person('dan').get('hidden', []), ['1']);
  assert.deepEqual(store.person('eve').get('hidden', []), []);
});
test('damaged data gives the fallback', () => {
  const s = fake();
  createStore(s).person('dan').set('found', { a: 1 });
  for (const k of s.map.keys()) s.map.set(k, '{oops');
  s.map.set('in-rotation:settings', '{oops');
  const store = createStore(s);
  assert.deepEqual(store.person('dan').get('found', {}), {});
  assert.equal(store.settings.username, '');
  s.map.set('in-rotation:settings', 'null');
  assert.equal(createStore(s).settings.show.album, true);
});
test('when saving throws, values last until the page closes', () => {
  const store = createStore(fake(0));
  store.saveSettings({ username: 'dan' });
  store.person('dan').set('visit', { id: 1 });
  assert.deepEqual([store.settings.username, store.person('dan').get('visit', null), store.working()], ['dan', { id: 1 }, false]);
});
test('a small save working does not hide that history is not saved', () => {
  const store = createStore(fake(200));
  store.person('dan').set('found', 'y'.repeat(300));
  store.person('dan').set('visit', 1);
  assert.equal(store.working(), false);
  store.person('dan').set('found', {});
  assert.equal(store.working(), true);
});
test('when storage itself is blocked, the same', () => {
  const blocked = new Proxy({}, { get() { throw new Error('SecurityError'); } });
  for (const s of [blocked, null]) {
    const store = createStore(s);
    store.person('dan').set('visit', 5);
    assert.deepEqual([store.person('dan').get('visit', null), store.working()], [5, false]);
  }
});
test('cache expires', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const c = createStore(fake()).cache('songs', 500);
  c.set('x', { n: 3 });
  assert.deepEqual(c.get('x'), { n: 3 });
  t.mock.timers.tick(501);
  assert.equal(c.get('x'), null);
  assert.equal(c.get('never'), null);
});
test('a full store drops its caches before giving up', () => {
  const s = fake(260);
  const store = createStore(s);
  store.cache('charts', 1e9).set('pop', 'x'.repeat(150));
  store.person('dan').set('found', 'y'.repeat(150));
  assert.equal(store.working(), true);
  assert.equal(createStore(s).person('dan').get('found', ''), 'y'.repeat(150));
});
