// Reads listening history and song popularity from stats.fm. The only file that knows how stats.fm works,
// because it has no official interface and could change. Used by the release check, Best by year and the turntable.
import { normalize } from '../rules/text.js';

const BASE = 'https://api.stats.fm/api/v1/';
const PAGE = 500;
const TIMEOUT_MS = 30000;

/** reason is 'not-found', 'private' or 'down'. */
export class StatsfmError extends Error {
  constructor(reason) { super(`stats.fm: ${reason}`); this.reason = reason; }
}

export function createStatsfm({ fetchFn = (...args) => fetch(...args) } = {}) {
  const ask = (username, path = '') => read(`users/${encodeURIComponent(username.trim())}${path}`);

  async function read(path) {
    let response;
    try {
      response = await fetchFn(BASE + path, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch { throw new StatsfmError('down'); }
    if (response.status === 404) throw new StatsfmError('not-found');
    if (response.status === 403) throw new StatsfmError('private');
    if (!response.ok) throw new StatsfmError('down');
    try { return await response.json(); } catch { throw new StatsfmError('down'); }
  }

  // stats.fm gives lists 500 at a time, so keep asking until a page comes back short.
  async function top(username, kind, most) {
    const items = [];
    for (let offset = 0; offset < most; offset += PAGE) {
      const page = (await ask(username, `/top/${kind}?range=lifetime&limit=${PAGE}&offset=${offset}`))?.items;
      if (!Array.isArray(page)) throw new StatsfmError('down');
      items.push(...page);
      if (page.length < PAGE) break;
    }
    return items;
  }

  const appleIds = thing => (thing.externalIds?.appleMusic ?? []).map(String);

  return {
    /** Does nothing if the profile can be read. Otherwise throws, saying why. */
    async checkUser(username) {
      const user = (await ask(username))?.item;
      if (!user) throw new StatsfmError('down');
      const { profile, topArtists } = user.privacySettings ?? {};
      if (profile === false || topArtists === false) throw new StatsfmError('private');
    },

    /** The 1,000 most played artists, most played first. `popularity` is Spotify's, from 0 to 100, for everyone's listening. */
    async topArtists(username) {
      return (await top(username, 'artists', 1000)).map(({ artist, streams, position }) => ({
        key: String(artist.id), name: artist.name, plays: streams ?? 0, rank: position, popularity: artist.spotifyPopularity ?? 0, appleIds: appleIds(artist),
      }));
    },

    /** The 2,000 most played albums, most played first. */
    async topAlbums(username) {
      return (await top(username, 'albums', 2000)).map(({ album, streams }) => ({
        id: String(album.id), title: album.name, artistName: album.artists?.[0]?.name ?? '', plays: streams ?? 0,
        date: album.releaseDate == null ? '' : new Date(album.releaseDate).toISOString().slice(0, 10),
        cover: album.image ?? '', appleIds: appleIds(album), trackCount: album.totalTracks ?? 0,
      }));
    },

    /**
     * How popular each song on an album is on Spotify, from 0 to 100, as a list of { name, score }.
     * Empty when stats.fm doesn't have the album. It has no scores for most albums from 2026 on.
     */
    async songPopularity({ id, title, artistName }) {
      const albums = (await read(`search?query=${encodeURIComponent(title)}&type=album&limit=50`))?.items?.albums;
      if (!Array.isArray(albums)) throw new StatsfmError('down');
      const same = (a, b) => normalize(a ?? '') === normalize(b ?? '');
      const album = albums.find(one => appleIds(one).includes(id))
        ?? albums.find(one => same(one.name, title) && one.artists?.some(artist => same(artist.name, artistName)));
      if (!album) return [];
      const tracks = (await read(`albums/${album.id}/tracks`))?.items;
      if (!Array.isArray(tracks)) throw new StatsfmError('down');
      return tracks.map(track => ({ name: track.name ?? '', score: track.spotifyPopularity ?? 0 }));
    },
  };
}
