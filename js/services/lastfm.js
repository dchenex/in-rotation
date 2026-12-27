// Asks Last.fm how many people have listened to each song. Needs Daniel's free key,
// which is passed in from the page and never written down here. Used by the turntable.
import { normalize } from '../rules/text.js';

const BASE = 'https://ws.audioscrobbler.com/2.0/';
const AT_ONCE = 5;
const TIMEOUT_MS = 15000;
const UNKNOWN_SONG = 6;
const BAD_KEYS = [10, 26]; // wrong, or switched off by Last.fm

/** reason is 'bad-key' or 'down'. */
export class LastfmError extends Error {
  constructor(reason) { super(`Last.fm: ${reason}`); this.reason = reason; }
}

const withoutGuests = name => name.replace(/\s*[([](feat\.|ft\.|featuring)[^)\]]*[)\]]/gi, '').trim() || name;

export function createLastfm({ fetchFn = (...args) => fetch(...args), cache }) {
  /** Listeners for one song, or null when Last.fm doesn't know it. */
  async function count(song, key) {
    const track = withoutGuests(song.name);
    const saveAs = `${normalize(song.artistName)}|${normalize(track)}`;
    const saved = cache.get(saveAs);
    if (saved) return saved.listeners;
    const query = new URLSearchParams({ method: 'track.getInfo', format: 'json', autocorrect: '1', artist: song.artistName, track, api_key: key });
    let answer;
    try {
      const response = await fetchFn(`${BASE}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      answer = await response.json();
    } catch { throw new LastfmError('down'); }
    if (BAD_KEYS.includes(answer?.error)) throw new LastfmError('bad-key');
    const listeners = answer?.error === UNKNOWN_SONG ? null : Number(answer?.track?.listeners ?? NaN);
    if (Number.isNaN(listeners)) throw new LastfmError('down');
    cache.set(saveAs, { listeners });
    return listeners;
  }

  return {
    /** A Map of song id to listeners. Songs Last.fm doesn't know are left out. */
    async listeners(songs, key) {
      const counts = new Map();
      const queue = [...songs];
      let failures = 0, badKey = null;
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        while (queue.length && !badKey) {
          const song = queue.shift();
          try {
            const listeners = await count(song, key);
            if (listeners !== null) counts.set(song.id, listeners);
          } catch (error) {
            failures += 1;
            if (error.reason === 'bad-key') badKey = error;
          }
        }
      }));
      if (badKey) throw badKey;
      if (songs.length && failures === songs.length) throw new LastfmError('down');
      return counts;
    },
  };
}
