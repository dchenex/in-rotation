// Reads albums and songs from Apple's public catalog. No key or sign-in needed.
// Every lookup goes through one queue, because Apple allows only about 20 a minute.
import { cleanTitle, mergeDuplicates, toRelease } from '../rules/releases.js';
import { normalize } from '../rules/text.js';

const BASE = 'https://itunes.apple.com/';
const MINUTE = 60000;
const PER_MINUTE = 18;
const SPARE = 5; // kept free for what you open during a check
const AT_ONCE = 3;
const EXTRA = 2; // more at once for what you're looking at, so slow answers to the check can't hold it up
const RETRY_AFTER = [5000, 15000];
const TIMEOUT_MS = 45000;
const URGENT_TIMEOUT_MS = 15000; // a small question, so a late answer is a lost one

export class AppleError extends Error {}

export function createApple({
  fetchFn = (...args) => fetch(...args),
  sleep = ms => new Promise(done => setTimeout(done, ms)),
  now = () => Date.now(),
  recent = { get: () => null, set: () => {} }, // remembers request times, so a reload keeps to the limit too
} = {}) {
  // --- The queue ---
  const urgent = []; // someone is waiting for this on screen
  const usual = [];  // part of the release check
  let running = 0;
  let started = []; // when recent requests began
  let waiting = false;
  let visit = 0; // goes up each time an album is left

  /** When the last minute's requests began, oldest first. */
  const lastMinute = time => (recent.get() ?? started).filter(start => start <= time && time - start < MINUTE);

  function pump() {
    while (running < AT_ONCE || (urgent.length && running < AT_ONCE + EXTRA)) {
      if (!urgent.length && !usual.length) return;
      const time = now();
      const starts = lastMinute(time);
      const line = urgent.length && starts.length < PER_MINUTE ? urgent
        : usual.length && running < AT_ONCE && starts.length < PER_MINUTE - SPARE ? usual : null;
      if (!line) {
        if (waiting || running >= AT_ONCE && !urgent.length) return;
        waiting = true;
        sleep(starts[0] + MINUTE - time).then(() => { waiting = false; pump(); });
        return;
      }
      started = [...starts, time];
      recent.set(started);
      run(line === urgent ? urgent.pop() : usual.shift()); // the newest thing you opened goes first
    }
  }

  async function run(job) {
    running += 1;
    try {
      job.done(await fetchJson(job.url, job.line === urgent ? URGENT_TIMEOUT_MS : TIMEOUT_MS));
    } catch {
      const delay = RETRY_AFTER[job.tries++];
      if (delay === undefined) job.fail(new AppleError("Apple's catalog didn't answer"));
      else sleep(delay).then(() => {
        if (job.album && job.visit !== visit) { job.fail(left()); return; }
        if (job.line === urgent) urgent.push(job); else usual.unshift(job);
        pump();
      });
    }
    running -= 1;
    pump();
  }

  const left = () => new AppleError('You left this album before its turn came');

  async function fetchJson(url, patience = TIMEOUT_MS) {
    const response = await fetchFn(url, { signal: AbortSignal.timeout(patience) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.json(); // when Apple is overloaded it answers with something that isn't JSON
  }

  function ask(path, params, line = usual, extra = {}) {
    return new Promise((done, fail) => {
      line.push({ url: `${BASE}${path}?${new URLSearchParams(params)}`, done, fail, tries: 0, line, visit, ...extra });
      pump();
    }).then(answer => answer?.results ?? []);
  }

  /** For the open album. These are dropped when you leave it. */
  const askForAlbum = (path, params) => ask(path, params, urgent, { album: true });

  // --- Reading the answers ---
  const isAlbum = row => row.wrapperType === 'collection';

  /** Albums come after the artist they belong to. The album's own artist can be a joint one. */
  function byAppleArtist(rows) {
    const lists = new Map();
    let current = null;
    for (const row of rows) {
      if (row.wrapperType === 'artist') {
        current = String(row.artistId);
        if (!lists.has(current)) lists.set(current, []);
      } else if (isAlbum(row) && current) lists.get(current).push(row);
    }
    return lists;
  }

  /** Rewrites a chart entry with the names Apple's catalog uses. */
  const chartRow = entry => ({
    collectionId: entry.id.attributes['im:id'], collectionName: entry['im:name'].label, artistName: entry['im:artist'].label,
    releaseDate: entry['im:releaseDate']?.label, trackCount: Number(entry['im:itemCount']?.label ?? 0),
    primaryGenreName: entry.category?.attributes.label, copyright: entry.rights?.label, collectionViewUrl: entry.id.label,
    artworkUrl100: [entry['im:image'] ?? []].flat().at(-1)?.label.replace(/\/\d+x\d+bb/, '/100x100bb'),
  });

  const recentAlbums = (ids, limit) => ask('lookup', { id: ids.join(','), entity: 'album', limit, sort: 'recent' });

  return {
    /** Drops what's still in line for the album you just left, so the next one doesn't wait behind it. */
    leaveAlbum() {
      visit += 1;
      for (const job of urgent.filter(one => one.album)) {
        urgent.splice(urgent.indexOf(job), 1);
        job.fail(left());
      }
    },

    /** How long, in milliseconds, before Apple's limit lets the next request go. */
    wait() {
      const time = now(), starts = lastMinute(time);
      return starts.length < PER_MINUTE ? 0 : starts[starts.length - PER_MINUTE] + MINUTE - time;
    },

    /**
     * Everything these artists released on or after `since`, upcoming releases included.
     * `incomplete` lists the keys of artists who may have more that Apple didn't give us.
     */
    async releasesFor(artists, since) {
      const owners = new Map(); // Apple id -> artists. stats.fm can give two artists one id.
      for (const artist of artists) for (const id of artist.appleIds) owners.set(id, [...(owners.get(id) ?? []), artist]);
      const lists = byAppleArtist(await recentAlbums([...owners.keys()], 10));
      const isRecent = row => (row.releaseDate ?? '').slice(0, 10) >= since;

      // Ten recent albums may mean there are more. Apple's order isn't strict, so allow two strays.
      const maybeMore = [...lists].filter(([id, rows]) => owners.has(id) && rows.length >= 10 && rows.filter(isRecent).length >= 8);
      const incomplete = [];
      await Promise.all(maybeMore.map(async ([id]) => {
        try {
          lists.set(id, byAppleArtist(await recentAlbums([id], 200)).get(id) ?? lists.get(id));
        } catch { incomplete.push(...owners.get(id).map(artist => artist.key)); }
      }));

      const releases = [...lists].flatMap(([id, rows]) =>
        (owners.get(id) ?? []).flatMap(artist => rows.filter(isRecent).map(row => toRelease(row, artist))));
      return { releases, incomplete };
    },

    /** Apple's id for an artist, by exact name, or null. */
    async findArtist(name) {
      const rows = await ask('search', { term: name, entity: 'musicArtist', limit: 10 });
      const match = rows.find(row => normalize(row.artistName ?? '') === normalize(name));
      return match ? String(match.artistId) : null;
    },

    /** The names of an artist's songs, up to 200. Apple puts the well-known ones first, though it doesn't promise to. */
    async artistSongs(artistId) {
      const rows = await askForAlbum('lookup', { id: artistId, entity: 'song', limit: 200 });
      return rows.filter(row => row.kind === 'song').map(row => row.trackName ?? '');
    },

    /** One album with its songs and Apple's id for its artist, or null if Apple doesn't have it. */
    async album(id) {
      const rows = await askForAlbum('lookup', { id, entity: 'song', limit: 200 });
      const album = rows.find(isAlbum);
      if (!album) return null;
      const songs = rows.filter(row => row.kind === 'song').map(row => ({
        id: String(row.trackId), name: row.trackName ?? '', artistName: row.artistName ?? '',
        number: row.trackNumber ?? 0, disc: row.discNumber ?? 1,
        seconds: Math.round((row.trackTimeMillis ?? 0) / 1000), previewUrl: row.previewUrl ?? null,
      }));
      const artistId = album.artistId ?? rows.find(row => row.kind === 'song')?.artistId;
      return { release: toRelease(album, null), artistId: artistId ? String(artistId) : null, songs: songs.sort((a, b) => a.disc - b.disc || a.number - b.number) };
    },

    async albumsById(ids) {
      if (!ids.length) return [];
      return (await ask('lookup', { id: ids.join(',') }, urgent)).filter(isAlbum).map(row => toRelease(row, null));
    },

    /**
     * Apple's id for an album, when both the artist and the title match, or null.
     * With the artist's own ids it reads their list of albums, because Apple often refuses searches.
     * `except` is an id that's known not to work.
     */
    async findAlbum(artistName, title, artistIds = [], except = null) {
      const same = (a, b) => normalize(cleanTitle(a)) === normalize(cleanTitle(b));
      const fromArtists = async ids => {
        const own = (await askForAlbum('lookup', { id: ids.join(','), entity: 'album', limit: 200 }))
          .filter(row => isAlbum(row) && String(row.collectionId) !== except && same(row.collectionName ?? '', title));
        const best = own.find(row => row.collectionExplicitness === 'explicit') ?? own[0];
        return best ? String(best.collectionId) : null;
      };
      const known = artistIds.length ? await fromArtists(artistIds) : null;
      if (known) return known;
      const rows = await askForAlbum('search', { term: `${artistName} ${title}`, entity: 'album', limit: 25 });
      const match = rows.find(row => same(row.artistName ?? '', artistName) && same(row.collectionName ?? '', title));
      if (match) return String(match.collectionId);
      if (artistIds.length) return null;
      // The search misses many new albums, but the artist's own list has them. Several artists can share a name.
      const people = (await askForAlbum('search', { term: artistName, entity: 'musicArtist', limit: 10 })).filter(row => normalize(row.artistName ?? '') === normalize(artistName));
      return people.length ? fromArtists(people.map(row => row.artistId)) : null;
    },

    /** Apple's id for the album with this barcode number, or null. Several copies can share one, so the same title wins. */
    async findBarcode(barcode, title) {
      const rows = (await askForAlbum('lookup', { upc: barcode })).filter(isAlbum);
      const match = rows.find(row => normalize(cleanTitle(row.collectionName ?? '')) === normalize(title)) ?? rows[0];
      return match ? String(match.collectionId) : null;
    },

    /**
     * Albums from all of Apple's catalog that match some words, best match first.
     * Apple refuses searches easily, so this tries once. A newer search replaces one still waiting its turn.
     */
    async searchAlbums(text) {
      const waitingAt = urgent.findIndex(job => job.search);
      if (waitingAt >= 0) urgent.splice(waitingAt, 1)[0].fail(new AppleError('A newer search took its place'));
      const rows = await ask('search', { term: text, media: 'music', entity: 'album', limit: 50 }, urgent, { search: true, tries: RETRY_AFTER.length });
      return mergeDuplicates(rows.filter(isAlbum).map(row => toRelease(row, null)));
    },

    /** One of Apple's charts of popular albums. No genre means the overall chart. */
    async chart(genreId) {
      // Charts come from a different address without the 20-a-minute limit, so they skip the queue.
      const url = `${BASE}us/rss/topalbums/limit=200/${genreId === null ? '' : `genre=${genreId}/`}explicit=true/json`;
      for (let tries = 0; ; tries++) {
        try {
          const entry = (await fetchJson(url)).feed?.entry ?? [];
          // With a single album Apple sends it bare, not in a list.
          return [entry].flat().map(chartRow).map(row => toRelease(row, null));
        } catch {
          if (tries >= RETRY_AFTER.length) throw new AppleError("Apple's chart didn't answer");
          await sleep(RETRY_AFTER[tries]);
        }
      }
    },
  };
}
