// Runs one full release check: your artists from stats.fm, then their releases from Apple,
// a hundred at a time, most played first. app.js starts it and draws each update it reports.
import { byPlays, mergeDuplicates, windowStart } from './rules/releases.js';
import { localDate } from './rules/text.js';
import { beginVisit, recordFound } from './rules/visits.js';

const BATCH = 100;
const AT_ONCE = 3;
const FRESH_MS = 60 * 60 * 1000;
const MISS_MS = 30 * 24 * 60 * 60 * 1000;

/** Runs `work` on every item, a few at a time, starting them in order. */
async function each(items, atOnce, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

/** Groups artists so each request holds up to 100 Apple ids. One artist's ids stay together. */
function batchesOf(artists) {
  const batches = [];
  let size = Infinity;
  for (const artist of artists) {
    if (size + artist.appleIds.length > BATCH) { batches.push([]); size = 0; }
    batches.at(-1).push(artist);
    size += artist.appleIds.length;
  }
  return batches;
}

export function createChecker({ statsfm, apple, store, now = () => Date.now(), onUpdate }) {
  let run = null; // the check in progress, or the last one finished

  function begin(username, work) {
    if (run) run.stopped = true;
    const mine = {
      name: username.trim().toLowerCase(), person: store.person(username), stopped: false, busy: true,
      // Artist key -> what Apple lists for them. Kept apart so re-checking an artist replaces their list.
      byArtist: new Map(), unmatched: new Set(), waiting: new Map(), state: null,
    };
    run = mine;
    mine.promise = work(mine).finally(() => { mine.busy = false; });
    return mine.promise;
  }

  function report(mine, patch) {
    if (mine.stopped) return;
    mine.state = { ...mine.state, ...patch };
    onUpdate(mine.state);
  }

  /**
   * How far back to look for one artist: to the day they were last checked, if that's before the three months on the shelves.
   * It's kept per artist, so one who was missed after a long break isn't missed for good.
   * Checking again in the same visit looks just as far back, so nothing disappears.
   */
  function sinceFor(mine, key) {
    const last = mine.checked[key];
    if (last?.visit === mine.visit.id) return last.since;
    return windowStart(mine.today, last?.on ?? null);
  }

  const allReleases = mine => mergeDuplicates([...mine.byArtist.values()].flat()).sort(byPlays);

  function progress(mine, patch = {}) {
    if (mine.stopped) return;
    const today = localDate(new Date(now()));
    const releases = allReleases(mine);
    const found = recordFound(mine.state.found, releases, mine.state.visit.id, today);
    const unchecked = [...mine.waiting.values()].sort((a, b) => a.rank - b.rank);
    const { total } = mine.state;
    const unmatched = [...mine.unmatched];
    // Saved every time, so closing the page midway loses nothing.
    mine.person.set('found', found);
    mine.person.set('results', { at: now(), total, releases, unmatched, unchecked });
    report(mine, { releases, found, unmatched, checked: total - unchecked.length, ...patch });
  }

  async function checkArtists(mine, artists) {
    const checkBatches = list => each(batchesOf(list), AT_ONCE, async batch => {
      if (mine.stopped) return;
      try {
        const { releases, incomplete } = await apple.releasesFor(batch, batch.map(artist => sinceFor(mine, artist.key)).sort()[0]);
        if (mine.stopped) return;
        for (const artist of batch) {
          const since = sinceFor(mine, artist.key);
          mine.byArtist.set(artist.key, releases.filter(release => release.artistKey === artist.key && release.date >= since));
          if (incomplete.includes(artist.key)) continue; // show these, and offer to try again for the rest
          mine.waiting.delete(artist.key);
          mine.checked[artist.key] = { visit: mine.visit.id, since, on: mine.today };
        }
        mine.person.set('checked', mine.checked);
        progress(mine);
      } catch { /* they stay in `waiting`, and the page offers to try again */ }
    });

    // Artists stats.fm has no Apple id for may have been found by name on an earlier check.
    const ids = { ...mine.person.get('artistIds', {}) };
    const withIds = [], toSearch = [];
    for (const artist of artists) {
      const known = ids[artist.key];
      if (artist.appleIds.length) withIds.push(artist);
      else if (known?.id) withIds.push({ ...artist, appleIds: [known.id] });
      else if (known && now() - known.at < MISS_MS) { mine.unmatched.add(artist.name); mine.waiting.delete(artist.key); }
      else toSearch.push(artist);
    }
    await checkBatches(withIds);

    const matched = [];
    let refused = false; // Apple limits searches harder than lookups, so don't push after a refusal
    await each(toSearch, AT_ONCE, async artist => {
      if (mine.stopped || refused) return;
      try {
        const id = await apple.findArtist(artist.name);
        if (mine.stopped) return;
        ids[artist.key] = { id, at: now() };
        mine.person.set('artistIds', ids);
        if (id) matched.push({ ...artist, appleIds: [id] });
        else { mine.unmatched.add(artist.name); mine.waiting.delete(artist.key); progress(mine); }
      } catch { refused = true; /* they stay in `waiting`, and the page offers to try again */ }
    });
    await checkBatches(matched.sort((a, b) => a.rank - b.rank));

    if (!mine.stopped) progress(mine, { status: 'done', unchecked: [...mine.waiting.values()] });
  }

  async function loadArtists(mine, username) {
    try {
      await statsfm.checkUser(username);
      const list = await statsfm.topArtists(username);
      if (!mine.stopped) mine.person.set('artists', { at: now(), list });
      return { list, savedArtistsFrom: null };
    } catch (error) {
      const saved = mine.person.get('artists', null);
      if (error.reason !== 'down' || !saved) throw error;
      return { list: saved.list, savedArtistsFrom: saved.at };
    }
  }

  async function fullCheck(mine, username, force) {
    const { person } = mine;
    mine.visit = beginVisit(person.get('visit', null), now());
    person.set('visit', mine.visit);
    mine.today = localDate(new Date(now()));
    mine.checked = { ...person.get('checked', {}) };

    // Show what's already known straight away. Each artist's list is replaced as they're checked.
    const saved = person.get('results', null);
    for (const release of saved?.releases ?? []) {
      if (release.date < sinceFor(mine, release.artistKey)) continue;
      mine.byArtist.set(release.artistKey, [...(mine.byArtist.get(release.artistKey) ?? []), release]);
    }
    report(mine, {
      status: 'running', checked: 0, total: 0, releases: allReleases(mine), found: person.get('found', {}), visit: mine.visit,
      unchecked: [], unmatched: [], savedArtistsFrom: null, error: null,
    });

    if (!force && saved && now() - saved.at < FRESH_MS) {
      mine.unmatched = new Set(saved.unmatched);
      mine.waiting = new Map(saved.unchecked.map(artist => [artist.key, artist]));
      mine.state.total = saved.total;
      if (!saved.unchecked.length) {
        // Keep the time of the real check, so reloading doesn't make old results look fresh.
        progress(mine, { status: 'done' });
        person.set('results', saved);
        return;
      }
      progress(mine);
      await checkArtists(mine, saved.unchecked);
      return;
    }

    let artists;
    try {
      artists = await loadArtists(mine, username);
    } catch (error) {
      report(mine, { status: 'failed', error });
      return;
    }
    if (mine.stopped) return;
    const { list, savedArtistsFrom } = artists;
    mine.waiting = new Map(list.map(artist => [artist.key, artist]));
    for (const [key, releases] of mine.byArtist) {
      const artist = mine.waiting.get(key);
      if (artist) mine.byArtist.set(key, releases.map(release => ({ ...release, plays: artist.plays, rank: artist.rank })));
      else mine.byArtist.delete(key); // no longer among the 1,000
    }
    mine.state.total = list.length;
    progress(mine, { savedArtistsFrom });
    await checkArtists(mine, list);
  }

  return {
    start({ username, force = false }) {
      if (run?.busy && !run.stopped && run.name === username.trim().toLowerCase()) return run.promise;
      return begin(username, mine => fullCheck(mine, username, force));
    },
    /** Checks only the artists that couldn't be checked. */
    retry() {
      if (!run || run.busy || run.stopped || !run.waiting.size) return run?.promise ?? Promise.resolve();
      const mine = run;
      mine.busy = true;
      report(mine, { status: 'running', unchecked: [] });
      mine.promise = checkArtists(mine, [...mine.waiting.values()]).finally(() => { mine.busy = false; });
      return mine.promise;
    },
    stop() { if (run) run.stopped = true; },
  };
}
