// Checks one full release check, from the artist list to what is saved, with stand-in services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChecker } from '../js/check.js';
import { createStore } from '../js/services/store.js';

const HOUR = 3600000, NOW = new Date(2026, 11, 26, 12).getTime();
const memory = () => { const m = new Map(); return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const artist = (n, ids = [`id${n}`]) => ({ key: `k${n}`, name: `Artist ${n}`, plays: 1000 - n, rank: n, appleIds: ids });
const release = (a, over = {}) => ({ id: `r-${a.key}`, seenKey: `${a.key}|t|album`, artistKey: a.key, title: 't', date: '2026-12-01', type: 'album', special: false, explicit: false, plays: a.plays, rank: a.rank, ...over });
const later = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate); };
const down = reason => Object.assign(new Error(reason), { reason });

function setup({ artists = [artist(1), artist(2)], releasesFor, findArtist = async () => null } = {}) {
  const t = { now: NOW, updates: [], batches: [], searches: [], since: [], artists, userError: null, artistsError: null, listCalls: 0,
    releasesFor: releasesFor ?? (async list => list.map(a => release(a))), findArtist };
  t.store = createStore(memory());
  const statsfm = {
    checkUser: async () => { t.listCalls++; if (t.userError) throw t.userError; },
    topArtists: async name => { if (t.artistsError) throw t.artistsError; return typeof t.artists === 'function' ? t.artists(name) : t.artists; },
  };
  const apple = {
    releasesFor: async (list, since) => { t.batches.push(list); t.since.push(since); const got = await t.releasesFor(list, since); return Array.isArray(got) ? { releases: got, incomplete: [] } : got; },
    findArtist: async name => { t.searches.push(name); return t.findArtist(name); },
  };
  t.checker = createChecker({ statsfm, apple, store: t.store, now: () => t.now, onUpdate: s => t.updates.push(s) });
  t.last = () => t.updates.at(-1);
  t.saved = (name, what) => t.store.person(name).get(what, null);
  return t;
}

test('ids go out in batches of 100, most played first', async () => {
  const t = setup({ artists: Array.from({ length: 250 }, (_, i) => artist(i + 1)) });
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.batches.map(b => [b.length, b[0].rank]), [[100, 1], [100, 101], [50, 201]]);
  assert.deepEqual([t.last().status, t.last().checked, t.last().total, t.last().releases.length], ['done', 250, 250, 250]);
});
test("one artist's ids stay in one batch", async () => {
  const t = setup({ artists: [...Array.from({ length: 99 }, (_, i) => artist(i + 1)), artist(100, ['x', 'y'])] });
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.batches.map(b => b.length), [99, 1]);
});
test('each batch reports the releases so far', async () => {
  const gates = [later(), later()];
  let n = 0;
  const t = setup({ artists: Array.from({ length: 200 }, (_, i) => artist(i + 1)), releasesFor: async list => { await gates[n++].promise; return [release(list[0])]; } });
  const done = t.checker.start({ username: 'dan' });
  await settle();
  gates[1].resolve(); await settle();
  assert.deepEqual([t.last().status, t.last().checked, t.last().releases.length], ['running', 100, 1]);
  assert.equal(t.saved('dan', 'results').releases.length, 1, 'saved midway');
  gates[0].resolve(); await done;
  assert.deepEqual([t.last().checked, t.last().releases.length], [200, 2]);
});
test('artists with no Apple id are searched by name last, and answers are kept', async () => {
  const t = setup({ artists: [artist(1), artist(2, []), artist(3, [])], findArtist: async name => name === 'Artist 2' ? 'found2' : null });
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.searches, ['Artist 2', 'Artist 3']);
  assert.deepEqual(t.batches.map(b => b.map(a => a.appleIds)), [[['id1']], [['found2']]]);
  assert.deepEqual([t.last().unmatched, t.last().checked], [['Artist 3'], 3]);
  await t.checker.start({ username: 'dan', force: true });
  assert.equal(t.searches.length, 2, 'both answers remembered');
  assert.deepEqual(t.last().unmatched, ['Artist 3']);
  t.now += 31 * 24 * HOUR;
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.searches.slice(2), ['Artist 3'], 'a miss is tried again after 30 days');
});
test('a failed batch is left unchecked, and retry asks only for it', async () => {
  let broken = true;
  const t = setup({ artists: Array.from({ length: 150 }, (_, i) => artist(i + 1)), releasesFor: async list => { if (broken && list[0].rank === 1) throw new Error('apple'); return [release(list[0])]; } });
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.last().status, t.last().unchecked.length, t.last().checked, t.last().releases.length], ['done', 100, 50, 1]);
  broken = false; t.batches.length = 0;
  await t.checker.retry();
  assert.deepEqual(t.batches.map(b => b.length), [100]);
  assert.deepEqual([t.last().unchecked.length, t.last().checked, t.last().releases.length], [0, 150, 2]);
});
test('an artist first checked in visit 2 has new albums in visit 2', async () => {
  let broken = true;
  const t = setup({ artists: Array.from({ length: 101 }, (_, i) => artist(i + 1)), releasesFor: async list => { if (broken && list.length === 1) throw new Error('apple'); return [release(list[0])]; } });
  await t.checker.start({ username: 'dan' });
  broken = false; t.now += 7 * HOUR;
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.last().visit.id, t.last().found['k1|t|album'].visit, t.last().found['k101|t|album'].visit], [2, 1, 2]);
});
test('a long break stretches how far back it looks', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  t.now += 200 * 24 * HOUR;
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.since, ['2026-09-27', '2026-12-26']);
});
test('stats.fm down uses the saved artists and says how old they are', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  assert.equal(t.last().savedArtistsFrom, null);
  t.now += 2 * HOUR; t.userError = down('down');
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.last().status, t.last().savedArtistsFrom, t.last().releases.length], ['done', NOW, 2]);
});
test('stats.fm down with nothing saved fails', async () => {
  const t = setup(); t.artistsError = down('down');
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.last().status, t.last().error.reason], ['failed', 'down']);
});
test('an unknown or private name never uses the saved list', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  for (const reason of ['not-found', 'private']) {
    t.userError = down(reason); t.batches.length = 0;
    await t.checker.start({ username: 'dan', force: true });
    assert.deepEqual([t.last().status, t.last().error.reason, t.batches.length], ['failed', reason, 0]);
  }
});
test('results under an hour old are reused, unless forced', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  t.batches.length = 0; t.listCalls = 0; t.now += 0.9 * HOUR;
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.batches.length, t.listCalls, t.last().status, t.last().releases.length], [0, 0, 'done', 2]);
  await t.checker.start({ username: 'dan', force: true });
  assert.equal(t.batches.length, 1);
  t.now += 1.1 * HOUR;
  await t.checker.start({ username: 'dan' });
  assert.equal(t.batches.length, 2);
});
test('a recent but unfinished check carries on with the artists left', async () => {
  let broken = true;
  const t = setup({ artists: Array.from({ length: 101 }, (_, i) => artist(i + 1)), releasesFor: async list => { if (broken && list.length === 1) throw new Error('apple'); return [release(list[0])]; } });
  await t.checker.start({ username: 'dan' });
  broken = false; t.batches.length = 0;
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.batches.map(b => b.map(a => a.rank)), [[101]]);
  assert.deepEqual([t.last().releases.length, t.last().checked, t.last().unchecked.length], [2, 101, 0]);
});
test('closing the page midway loses nothing and skips nobody', async () => {
  const never = later();
  const t = setup({ artists: [...Array.from({ length: 101 }, (_, i) => artist(i + 1)), artist(102, [])], releasesFor: async list => { if (list.length === 1) await never.promise; return [release(list[0])]; } });
  t.checker.start({ username: 'dan' });
  await settle();
  const saved = t.saved('dan', 'results');
  assert.deepEqual([saved.releases.length, saved.unchecked.map(a => a.rank)], [1, [101, 102]]);
});
test('releases already known stay up while an artist waits to be checked again', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  t.now += 2 * HOUR; t.releasesFor = async () => { throw new Error('apple'); };
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.last().releases.length, t.last().unchecked.length], [2, 2]);
  t.releasesFor = async list => [release(list[0])];
  await t.checker.retry();
  assert.equal(t.last().releases.length, 1, 'a checked artist shows only what Apple has now');
});
test('an artist missed after a long break is still looked at that far back', async () => {
  const t = setup({ artists: Array.from({ length: 101 }, (_, i) => artist(i + 1)) });
  await t.checker.start({ username: 'dan' });
  t.now += 150 * 24 * HOUR; t.since.length = 0;
  t.releasesFor = async list => { if (list.length === 1) throw new Error('apple'); return [release(list[0], { date: '2027-01-20' })]; };
  await t.checker.start({ username: 'dan' });
  t.now += 24 * HOUR; t.since.length = 0; t.releasesFor = async () => [];
  await t.checker.start({ username: 'dan' });
  assert.deepEqual(t.since, ['2027-02-25', '2026-12-26']);
});
test('checking again in the same visit looks just as far back', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  t.now += 200 * 24 * HOUR;
  await t.checker.start({ username: 'dan' });
  await t.checker.start({ username: 'dan', force: true });
  assert.deepEqual(t.since, ['2026-09-27', '2026-12-26', '2026-12-26']);
});
test('an artist whose releases came only in part stays unchecked', async () => {
  const t = setup({ releasesFor: async list => ({ releases: list.map(a => release(a)), incomplete: ['k1'] }) });
  await t.checker.start({ username: 'dan' });
  assert.deepEqual([t.last().releases.length, t.last().unchecked.map(a => a.key)], [2, ['k1']]);
});
test('saved releases show before stats.fm answers, and stay if it refuses', async () => {
  const t = setup();
  await t.checker.start({ username: 'dan' });
  t.now += 2 * HOUR; t.updates.length = 0; t.userError = down('private');
  await t.checker.start({ username: 'dan' });
  assert.equal(t.updates[0].releases.length, 2);
  assert.deepEqual([t.last().status, t.last().releases.length], ['failed', 2]);
});
test('when Apple refuses a name search, the rest wait for next time', async () => {
  const t = setup({ artists: [artist(1), ...Array.from({ length: 20 }, (_, i) => artist(i + 2, []))], findArtist: async () => { throw new Error('refused'); } });
  await t.checker.start({ username: 'dan' });
  assert.ok(t.searches.length <= 3, `${t.searches.length} searches`);
  assert.deepEqual([t.last().status, t.last().unchecked.length], ['done', 20]);
});
test('a second start for the same name joins the first', async () => {
  const t = setup();
  await Promise.all([t.checker.start({ username: 'dan' }), t.checker.start({ username: 'DAN', force: true })]);
  assert.equal(t.batches.length, 1);
});
test('late answers for an old name are dropped', async () => {
  const slow = later();
  const t = setup({ artists: async name => [artist(name === 'dan' ? 1 : 2)], releasesFor: async list => { if (list[0].rank === 1) await slow.promise; return list.map(a => release(a)); } });
  const first = t.checker.start({ username: 'dan' });
  await settle();
  const eve = t.checker.start({ username: 'eve' });
  await eve;
  const count = t.updates.length;
  slow.resolve(); await first; await settle();
  assert.equal(t.updates.length, count);
  assert.deepEqual(t.last().releases.map(r => r.artistKey), ['k2']);
  assert.deepEqual(t.saved('eve', 'results').releases.map(r => r.artistKey), ['k2']);
  assert.equal(t.saved('dan', 'results')?.releases.length ?? 0, 0);
  assert.deepEqual(t.saved('dan', 'found'), {});
});
